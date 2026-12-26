import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AIInsight, BeforeYouBuyResult } from '../shared/types.ts';
import { evaluatePurchaseMath, formatMoney } from '../shared/finance.ts';
import {
  AiUnavailableError,
  cleanReply,
  generateWithFallback,
  parseJsonReply,
  sanitizeSnapshot,
  summarizeSnapshot,
  type AiMessage,
  type AiProvider,
} from './ai.ts';
import { requireUser, type VerifyToken } from './auth.ts';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const MAX_PRICE = 100_000_000;
const MAX_HISTORY_TURNS = 10;

const GROUND_RULES = [
  'Use ONLY the exact numbers provided. Do not calculate new totals.',
  'Never invent transactions, amounts or bank activity.',
  'Never claim to move money or change an account.',
  'Explain the figures and options. The user makes every decision.',
].join(' ');

export interface AppOptions {
  verifyToken: VerifyToken;
  providers: AiProvider[];
  limits?: { perMinute: number; perDay: number };
}

type BeforeYouBuyReply = Omit<BeforeYouBuyResult, 'item'>;

function sendAiError(res: Response, err: unknown): void {
  if (err instanceof AiUnavailableError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('Unexpected API error:', err instanceof Error ? err.name : 'unknown');
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

function parseInsights(raw: string): AIInsight[] | null {
  const parsed = parseJsonReply(raw, '[');
  if (!Array.isArray(parsed)) return null;
  const insights = parsed
    .filter((item) => typeof item?.title === 'string' && typeof item?.body === 'string')
    .slice(0, 3)
    .map(
      (item): AIInsight => ({
        title: item.title.slice(0, 80),
        body: item.body.slice(0, 260),
        tone: item.tone === 'positive' || item.tone === 'caution' ? item.tone : 'tip',
      })
    );
  return insights.length > 0 ? insights : null;
}

interface PurchaseText {
  explanation: string;
  savingsPlan: string;
}

function parsePurchaseText(raw: string): PurchaseText | null {
  const parsed = parseJsonReply(raw, '{') as Partial<Record<keyof PurchaseText, unknown>> | null;
  const field = (key: keyof PurchaseText, max: number) => {
    const value = parsed?.[key];
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  };
  const result = {
    explanation: field('explanation', 320),
    savingsPlan: field('savingsPlan', 320),
  };
  return result.explanation && result.savingsPlan ? result : null;
}

/** Returns history with alternating roles that starts with the user and ends with the assistant. */
export function normalizeHistory(raw: unknown): AiMessage[] {
  const turns = (Array.isArray(raw) ? raw.slice(-MAX_HISTORY_TURNS) : []).flatMap((turn): AiMessage[] => {
    const content = typeof turn?.text === 'string' ? turn.text.trim().slice(0, 1500) : '';
    const isKnownRole = turn?.role === 'user' || turn?.role === 'assistant';
    return content && isKnownRole ? [{ role: turn.role, content }] : [];
  });
  const merged = turns.reduce<AiMessage[]>((acc, turn) => {
    const prev = acc.at(-1);
    if (!prev && turn.role === 'assistant') return acc;
    if (prev?.role !== turn.role) return [...acc, turn];
    return [...acc.slice(0, -1), { ...prev, content: `${prev.content}\n\n${turn.content}`.slice(0, 2000) }];
  }, []);
  return merged.at(-1)?.role === 'user' ? merged.slice(0, -1) : merged;
}

export function createApp({
  verifyToken,
  providers,
  limits = { perMinute: 15, perDay: 200 },
}: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiProviders: providers.map((p) => p.name) });
  });

  const limitPerUser = (windowMs: number, limit: number, error: string) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (_req, res) => String(res.locals.uid),
      message: { error },
    });

  // Sign-in is checked before the body is read, so strangers cannot make the server do work.
  app.use(
    '/api',
    requireUser(verifyToken),
    limitPerUser(MINUTE_MS, limits.perMinute, 'Too many requests. Please wait a minute and try again.'),
    limitPerUser(DAY_MS, limits.perDay, 'You have reached today’s AI limit. Please try again tomorrow.'),
    express.json({ limit: '64kb' })
  );

  app.post('/api/insights', async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    if (!snapshot) {
      res.status(400).json({ error: 'Missing financial snapshot.' });
      return;
    }
    try {
      const { value } = await generateWithFallback(
        providers,
        [
          {
            role: 'system',
            content: [
              'You are PAUSE, a personal finance assistant for users in India and Mauritius.',
              GROUND_RULES,
              'Return ONLY a valid JSON array with exactly 3 objects, each having keys: "title" (short 3-6 word headline), "body" (1-2 concise sentences referencing exact figures), and "tone" (one of "positive", "caution", or "tip").',
              'No markdown fences, no commentary outside the JSON array.',
            ].join(' '),
          },
          {
            role: 'user',
            content: `Here is my current financial snapshot:\n${summarizeSnapshot(snapshot)}\n\nReturn the JSON array of 3 concise insights about these exact figures.`,
          },
        ],
        parseInsights
      );
      res.json({ insights: value });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/coach', async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const question = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!snapshot) {
      res.status(400).json({ error: 'Missing financial snapshot.' });
      return;
    }
    if (!question || question.length > 800) {
      res.status(400).json({ error: 'Enter a question between 1 and 800 characters.' });
      return;
    }
    const system = [
      'You are the PAUSE AI Financial Coach: calm, sharp and supportive, for students, young adults, professionals and irregular earners in India and Mauritius.',
      GROUND_RULES,
      'You can see categories but not merchant, goal or subscription names. If asked about one, say so and answer by category.',
      'FORMATTING RULES (always follow these):',
      '- Never write one big dense paragraph.',
      '- Start with a crisp 1-sentence direct takeaway.',
      '- Use short section headings (### Heading) where helpful, followed by concise bullet points (- **Label:** detail) or numbered steps (1. **Step:** detail).',
      '- Bold key amounts and percentages (e.g. **Rs 2,500**, **20%**).',
      '- End with a short **Next step:** line when suggesting an option.',
      '- Keep replies scannable, practical, and easy to read on mobile.',
      'When asked about buying something, compare it with the remaining personal spending budget, upcoming subscriptions and savings goals.',
      '',
      'USER FINANCIAL SNAPSHOT:',
      summarizeSnapshot(snapshot),
    ].join('\n');

    try {
      const { value } = await generateWithFallback(
        providers,
        [
          { role: 'system', content: system },
          ...normalizeHistory(req.body?.history),
          { role: 'user', content: question },
        ],
        (raw) => cleanReply(raw) || null
      );
      res.json({ reply: value });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/before-you-buy', async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const price = Number(req.body?.price);
    const essential = Boolean(req.body?.essential);
    if (!snapshot) {
      res.status(400).json({ error: 'Missing financial snapshot.' });
      return;
    }
    if (!Number.isFinite(price) || price <= 0 || price > MAX_PRICE) {
      res.status(400).json({ error: 'Enter a valid price greater than zero.' });
      return;
    }

    const math = evaluatePurchaseMath(snapshot, price, essential);
    const money = (n: number) => formatMoney(n, snapshot.currency);
    const weeks = `${math.weeksToSave} week${math.weeksToSave === 1 ? '' : 's'}`;
    const verdictLabel = {
      affordable: 'Affordable right now',
      wait: 'Consider waiting',
      not_recommended: 'Not recommended right now',
    }[math.verdict];

    const local: BeforeYouBuyReply = {
      price,
      essential,
      ...math,
      headline: verdictLabel,
      explanation: {
        not_recommended: `Spending ${money(price)} leaves ${money(math.remainingPersonalAfter)} in your personal budget and ${money(math.remainingBalanceAfter)} in available balance while ${money(snapshot.upcomingSubscriptionsTotal)} in subscriptions renew soon.`,
        wait: `This equals ${math.daysOfAllowance} days of your daily allowance (${money(snapshot.dailyAllowance)}/day). A 24-hour pause helps confirm it beats your existing goals.`,
        affordable: `This fits inside your remaining personal budget (${money(snapshot.budget.personal - snapshot.actualByBucket.personal)}) without disrupting your savings goals.`,
      }[math.verdict],
      savingsPlan: `Set aside ${money(math.suggestedWeeklySave)} per week to afford this in about ${weeks} without touching your emergency fund or monthly savings target.`,
      impactNote:
        math.remainingPersonalAfter < 0
          ? `Exceeds remaining personal budget by ${money(Math.abs(math.remainingPersonalAfter))}.`
          : `Leaves ${money(math.remainingPersonalAfter)} in personal budget this month.`,
      source: 'local',
    };

    try {
      const { value, source } = await generateWithFallback(
        providers,
        [
          {
            role: 'system',
            content: [
              "You are PAUSE's Before You Buy explainer.",
              GROUND_RULES,
              'The verdict is already decided. Never change or contradict it.',
              'Be calm, direct, practical, and encouraging.',
              'Return ONLY a valid JSON object with keys: "explanation" (2 concise sentences explaining why using the exact figures), and "savingsPlan" (1-2 practical sentences describing the supplied savings plan).',
              'No markdown fences, no commentary outside the JSON object.',
            ].join(' '),
          },
          {
            role: 'user',
            content: [
              `Price: ${money(price)} (${essential ? 'Essential' : 'Non-essential'})`,
              `Verdict (already decided): ${verdictLabel}`,
              `Days of daily allowance: ${math.daysOfAllowance}`,
              `Remaining personal budget after purchase: ${money(math.remainingPersonalAfter)}`,
              `Remaining available balance after purchase: ${money(math.remainingBalanceAfter)}`,
              `Savings plan: ${money(math.suggestedWeeklySave)}/week for about ${weeks}`,
              '',
              'Financial snapshot:',
              summarizeSnapshot(snapshot),
            ].join('\n'),
          },
        ],
        parsePurchaseText
      );
      res.json({ ...local, ...value, source } satisfies BeforeYouBuyReply);
    } catch (err) {
      // The app's own math is complete without AI, so the check still works.
      if (err instanceof AiUnavailableError) res.json(local);
      else sendAiError(res, err);
    }
  });

  // Express's default handler would log the request body and can reveal file paths.
  app.use('/api', (err: { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const isClientError = err.status !== undefined && err.status >= 400 && err.status < 500;
    res.status(isClientError ? err.status! : 500).json({
      error: isClientError ? 'The request could not be read.' : 'Something went wrong. Please try again.',
    });
  });

  return app;
}
