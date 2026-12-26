import { GoogleGenAI } from '@google/genai';
import { SarvamAIClient } from 'sarvamai';
import type { FinancialSnapshotPayload } from '../shared/types.ts';
import { formatMoney } from '../shared/finance.ts';

const SARVAM_MODEL = 'sarvam-105b';
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
// Both attempts together must finish inside the app's 45-second request timeout.
const PROVIDER_TIMEOUT_MS = 20_000;
const MAX_OUTPUT_TOKENS = 2048;
// Gemini counts its internal reasoning towards the output limit.
const GEMINI_MAX_OUTPUT_TOKENS = 4096;

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiProvider {
  name: 'sarvam' | 'gemini';
  generate: (messages: AiMessage[]) => Promise<string>;
}

export class AiUnavailableError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AiUnavailableError';
    this.status = status;
  }
}

function createSarvamProvider(apiKey: string): AiProvider {
  const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
  return {
    name: 'sarvam',
    async generate(messages) {
      const response = await client.chat.completions(
        {
          model: SARVAM_MODEL,
          reasoning_effort: null as unknown as 'low',
          max_tokens: MAX_OUTPUT_TOKENS,
          messages,
        },
        { timeoutInSeconds: PROVIDER_TIMEOUT_MS / 1000, maxRetries: 0 }
      );
      return response.choices?.[0]?.message?.content ?? '';
    },
  };
}

function createGeminiProvider(apiKey: string, model: string): AiProvider {
  const client = new GoogleGenAI({ apiKey });
  return {
    name: 'gemini',
    async generate(messages) {
      const response = await client.models.generateContent({
        model,
        contents: messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        config: {
          systemInstruction: messages
            .filter((m) => m.role === 'system')
            .map((m) => m.content)
            .join('\n\n'),
          maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
          abortSignal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        },
      });
      return response.text ?? '';
    },
  };
}

/** Sarvam first, Gemini as backup. Providers without a key are left out. */
export function createProviders(env: NodeJS.ProcessEnv): AiProvider[] {
  const sarvamKey = env.SARVAM_API_KEY?.trim();
  const geminiKey = env.GEMINI_API_KEY?.trim();
  return [
    ...(sarvamKey ? [createSarvamProvider(sarvamKey)] : []),
    ...(geminiKey
      ? [createGeminiProvider(geminiKey, env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL)]
      : []),
  ];
}

function getStatusCode(err: unknown): number | undefined {
  const { statusCode, status } = (err ?? {}) as { statusCode?: unknown; status?: unknown };
  if (typeof statusCode === 'number') return statusCode;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Tries each provider in order. `parse` returns null when a reply is unusable,
 * which moves on to the next provider in the same way as an error.
 */
export async function generateWithFallback<T>(
  providers: AiProvider[],
  messages: AiMessage[],
  parse: (raw: string) => T | null
): Promise<{ value: T; source: AiProvider['name'] }> {
  if (providers.length === 0) {
    throw new AiUnavailableError(503, 'AI is not set up on the server yet.');
  }

  let sawRateLimit = false;
  for (const provider of providers) {
    try {
      const value = parse(await provider.generate(messages));
      if (value !== null) return { value, source: provider.name };
      console.error(`AI provider ${provider.name} returned an unusable reply.`);
    } catch (err) {
      const status = getStatusCode(err);
      sawRateLimit ||= status === 429;
      // Provider errors can echo the prompt, so log only the status code.
      console.error(`AI provider ${provider.name} failed. Status: ${status ?? 'none'}`);
    }
  }
  throw sawRateLimit
    ? new AiUnavailableError(429, 'AI is busy right now. Please try again in a moment.')
    : new AiUnavailableError(502, 'Unable to reach AI right now. Please try again.');
}

export function cleanReply(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, '$1')
    .trim();
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Parses a JSON reply, allowing for stray text around it. Returns null if there is none. */
export function parseJsonReply(raw: string, open: '[' | '{'): unknown {
  const cleaned = cleanReply(raw);
  const start = cleaned.indexOf(open);
  const end = cleaned.lastIndexOf(open === '[' ? ']' : '}');
  return tryParse(cleaned) ?? (end > start && start !== -1 ? tryParse(cleaned.slice(start, end + 1)) : null);
}

const CURRENCIES = ['MUR', 'USD', 'EUR', 'GBP', 'INR', 'ZAR'];

type Fields = Record<string, unknown>;

function toFields(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function text(value: unknown, max: number, fallback = ''): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : fallback;
}

function list(value: unknown, max: number): Fields[] {
  return Array.isArray(value) ? value.slice(0, max).map(toFields) : [];
}

/** Keeps only the fields AI may see: names and descriptions are dropped even if a client sends them. */
export function sanitizeSnapshot(raw: unknown): FinancialSnapshotPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Fields;
  const budget = toFields(r.budget);
  const actual = toFields(r.actualByBucket);
  const currency = CURRENCIES.includes(String(r.currency)) ? String(r.currency) : 'MUR';

  return {
    currency: currency as FinancialSnapshotPayload['currency'],
    totalBalance: num(r.totalBalance),
    monthlyIncome: num(r.monthlyIncome),
    monthlyExpenses: num(r.monthlyExpenses),
    monthlySavings: num(r.monthlySavings),
    monthlySavingsRate: num(r.monthlySavingsRate),
    plannedIncome: num(r.plannedIncome),
    budget: {
      savings: num(budget.savings),
      essentials: num(budget.essentials),
      personal: num(budget.personal),
      emergency: num(budget.emergency),
    },
    actualByBucket: { essentials: num(actual.essentials), personal: num(actual.personal) },
    dailyAllowance: num(r.dailyAllowance),
    spentToday: num(r.spentToday),
    remainingDailyAllowance: num(r.remainingDailyAllowance),
    daysRemaining: Math.max(1, num(r.daysRemaining, 1)),
    topCategories: list(r.topCategories, 8).map((c) => ({
      category: text(c.category, 40, 'Other'),
      amount: num(c.amount),
    })),
    recentTransactions: list(r.recentTransactions, 12).map((t) => ({
      date: text(t.date, 10),
      type: t.type === 'income' ? 'income' : 'expense',
      category: text(t.category, 40, 'Other'),
      amount: num(t.amount),
    })),
    goals: list(r.goals, 10).map((g) => ({
      category: text(g.category, 40, 'Other'),
      currentAmount: num(g.currentAmount),
      targetAmount: num(g.targetAmount),
      targetDate: text(g.targetDate, 10),
    })),
    subscriptions: list(r.subscriptions, 15).map((s) => ({
      category: text(s.category, 40, 'Other'),
      monthlyCost: num(s.monthlyCost),
      active: Boolean(s.active),
      usageRating: text(s.usageRating, 20, 'occasional'),
    })),
    upcomingSubscriptionsTotal: num(r.upcomingSubscriptionsTotal),
    monthlySubscriptionsTotal: num(r.monthlySubscriptionsTotal),
    skippedSavingsTotal: num(r.skippedSavingsTotal),
  };
}

export function summarizeSnapshot(s: FinancialSnapshotPayload): string {
  const money = (n: number) => formatMoney(n, s.currency);
  const categories = s.topCategories.map((c) => `${c.category}: ${money(c.amount)}`).join(', ');
  const goals = s.goals
    .map((g) => {
      const remaining = Math.max(0, g.targetAmount - g.currentAmount);
      return `${g.category} goal (${money(g.currentAmount)} saved of ${money(g.targetAmount)}, ${money(remaining)} remaining, due ${g.targetDate})`;
    })
    .join('; ');
  const subscriptions = s.subscriptions
    .filter((x) => x.active)
    .map((x) => `${x.category}: ${money(x.monthlyCost)}/mo (usage: ${x.usageRating})`)
    .join('; ');
  const recent = s.recentTransactions
    .map((t) => `${t.date} | ${t.category} | ${t.type === 'income' ? '+' : '-'}${money(t.amount)}`)
    .join('\n');

  return [
    `Currency: ${s.currency}`,
    `Total available balance: ${money(s.totalBalance)}`,
    `Planned monthly income: ${money(s.plannedIncome)}`,
    `This month's income, received plus still expected: ${money(s.monthlyIncome)}`,
    `Actual monthly expenses so far: ${money(s.monthlyExpenses)}`,
    `Net savings this month: ${money(s.monthlySavings)} (${s.monthlySavingsRate}% rate)`,
    `Budget plan: Savings ${money(s.budget.savings)}, Personal spending ${money(s.budget.personal)}, Emergency funds ${money(s.budget.emergency)}`,
    `Actual spent from Personal spending: ${money(s.actualByBucket.personal)} (remaining ${money(s.budget.personal - s.actualByBucket.personal)})`,
    `Daily spending allowance: ${money(s.dailyAllowance)} | Spent today: ${money(s.spentToday)} | Remaining today: ${money(s.remainingDailyAllowance)} | Days left in month: ${s.daysRemaining}`,
    `Top spending categories: ${categories || 'No expenses recorded this month'}`,
    `Savings goals: ${goals || 'None'}`,
    `Active subscriptions (${money(s.monthlySubscriptionsTotal)}/mo total): ${subscriptions || 'None'}`,
    `Skipped-purchase savings recorded: ${money(s.skippedSavingsTotal)}`,
    'Recent transactions:',
    recent || 'No transactions recorded yet.',
  ].join('\n');
}
