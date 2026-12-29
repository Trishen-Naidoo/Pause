import dotenv from "dotenv";
import express from "express";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { SarvamAIClient, type SarvamAI } from "sarvamai";
import { evaluatePurchaseMath, formatMoney } from "./shared/finance.ts";
import { buildPurchaseReply } from "./shared/purchase.ts";
import { computePauseDecisionBaseline, normalizeProbabilities } from "./shared/purchase.ts";
import { APP_LANGUAGES, normalizeAppLanguage } from "./shared/languages.ts";
import { APP_ROLES, createFirebaseVerifier, requireUser } from "./server/auth.ts";
import { limitSignInAttempts, logFailedSignIn, requireRole } from "./server/authGuard.ts";
import { hideServerFiles } from "./server/staticGuard.ts";
import { issueJudgeToken, verifyJudgeCredentials, verifyJudgeToken } from "./server/judgeAuth.ts";
import { createBankProvider, createBankRouter } from "./server/bank.ts";
import { generateWithGemini, getGeminiModel, isGeminiConfigured, extractReceiptWithGemini } from "./server/ai.ts";
import {
  buildCoworkCheckupBaseline,
  buildDemoCoachReply,
  buildDemoCoolerScript,
  buildDemoInsights,
  buildLanguageSystemInstruction,
  cleanTextForSpeech,
  extractDecisionProbabilities,
  normalizeDictateLanguage,
  normalizeSaarasLanguage,
  normalizeScannedReceipt,
  normalizeTokenFactoryModel,
  normalizeTtsLanguage,
  normalizeTtsSpeaker,
  normalizeVoiceCloningLanguage,
  RECEIPT_DOCAI_SCHEMA,
  resolveSafeModelId,
  SARVAM_DICTATE_MODEL,
  SARVAM_PRISM_MODEL,
  SARVAM_TOKEN_FACTORY_MODEL,
  SARVAM_TOKEN_FACTORY_MODELS,
  SARVAM_TRANSLATE_MODEL,
  SARVAM_TTS_MODEL,
  SARVAM_VOICE_AGENT_MODEL,
} from "./server/sarvam.ts";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type AIInsight,
  type BeforeYouBuyResult,
  type CoachAction,
  type DebitAccount,
  type FinancialSnapshotPayload,
  type PaymentMethod,
  type TransactionCategory,
} from "./shared/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebaseProjectId(): string {
  const candidates = [
    path.resolve(__dirname, "firebase-applet-config.json"),
    path.resolve(__dirname, "../firebase-applet-config.json"),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as { projectId?: string };
        if (parsed.projectId) return parsed.projectId;
      } catch {
        // continue
      }
    }
  }
  return process.env.FIREBASE_PROJECT_ID?.trim() || "eternal-ring-75v9p";
}

// Load .env from project root in both dev (tsx server.ts) and bundled prod (node dist/server.mjs)
dotenv.config();
if (!process.env.SARVAM_API_KEY) {
  const parentEnv = path.resolve(__dirname, "../.env");
  if (fs.existsSync(parentEnv)) {
    dotenv.config({ path: parentEnv });
  }
}

const PORT = Number(process.env.PORT) || 3000;

const ENV_SECRETS = [process.env.SARVAM_API_KEY, process.env.GEMINI_API_KEY];
const SARVAM_MODEL = resolveSafeModelId(process.env.SARVAM_MODEL, "sarvam-105b", ENV_SECRETS) as SarvamAI.SarvamModelIds;
const ACTIVE_SARVAM_PRISM_MODEL = resolveSafeModelId(process.env.SARVAM_PRISM_MODEL, SARVAM_PRISM_MODEL, ENV_SECRETS);
const SARVAM_STT_MODEL = resolveSafeModelId(process.env.SARVAM_STT_MODEL, "saaras:v4", ENV_SECRETS) as SarvamAI.SpeechToTextModel;
const ACTIVE_SARVAM_DICTATE_MODEL = resolveSafeModelId(process.env.SARVAM_DICTATE_MODEL, SARVAM_DICTATE_MODEL, ENV_SECRETS);
const ACTIVE_SARVAM_TTS_MODEL = resolveSafeModelId(process.env.SARVAM_TTS_MODEL, SARVAM_TTS_MODEL, ENV_SECRETS) as SarvamAI.TextToSpeechRequest["model"];
const ACTIVE_SARVAM_VOICE_AGENT_MODEL = resolveSafeModelId(
  process.env.SARVAM_VOICE_AGENT_MODEL,
  SARVAM_VOICE_AGENT_MODEL,
  ENV_SECRETS
) as SarvamAI.SarvamModelIds;
const ACTIVE_SARVAM_TOKEN_FACTORY_MODEL = normalizeTokenFactoryModel(
  resolveSafeModelId(process.env.SARVAM_TOKEN_FACTORY_MODEL, SARVAM_TOKEN_FACTORY_MODEL, ENV_SECRETS)
);
const MAX_VOICE_BYTES = 18 * 1024 * 1024;
const MAX_DICTATE_SYNC_BYTES = 9_500_000;
const MAX_RECEIPT_BYTES = 7 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES: Record<string, string> = {
  "audio/webm": "voice.webm",
  "audio/ogg": "voice.ogg",
  "audio/mp4": "voice.m4a",
  "audio/x-m4a": "voice.m4a",
  "audio/m4a": "voice.m4a",
  "audio/mpeg": "voice.mp3",
  "audio/mp3": "voice.mp3",
  "audio/wav": "voice.wav",
  "audio/x-wav": "voice.wav",
  "audio/flac": "voice.flac",
  "audio/aac": "voice.aac",
};
const ALLOWED_IMAGE_MIMES: Record<string, { ext: string; geminiMime: "image/jpeg" | "image/png" | "image/webp" }> = {
  "image/jpeg": { ext: "receipt.jpg", geminiMime: "image/jpeg" },
  "image/jpg": { ext: "receipt.jpg", geminiMime: "image/jpeg" },
  "image/png": { ext: "receipt.png", geminiMime: "image/png" },
  "image/webp": { ext: "receipt.webp", geminiMime: "image/webp" },
};

function getSarvamClient(): SarvamAIClient | null {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = process.env.SARVAM_API_BASE?.trim();
  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    ...(baseUrl ? { baseUrl } : {}),
  });
}

function stripThinkAndFences(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, "$1")
    .trim();
}

/**
 * Stateful streaming filter that removes any <think>...</think> segments on the fly
 * so hidden reasoning tags never flash to the user during SSE streaming.
 */
function createThinkStripper() {
  let buffer = "";
  let inThink = false;

  return {
    push(chunk: string): string {
      if (!chunk) return "";
      buffer += chunk;
      let out = "";

      while (buffer.length > 0) {
        if (inThink) {
          const closeIdx = buffer.toLowerCase().indexOf("</think>");
          if (closeIdx === -1) {
            // Keep only tail that could match partial </think>
            if (buffer.length > 8) {
              buffer = buffer.slice(-8);
            }
            break;
          }
          buffer = buffer.slice(closeIdx + 8);
          inThink = false;
        } else {
          const openIdx = buffer.toLowerCase().indexOf("<think>");
          if (openIdx === -1) {
            // Flush safe prefix while holding back up to 6 chars in case "<think" spans chunks
            const safeLen = Math.max(0, buffer.length - 6);
            if (safeLen > 0) {
              out += buffer.slice(0, safeLen);
              buffer = buffer.slice(safeLen);
            }
            break;
          }
          out += buffer.slice(0, openIdx);
          buffer = buffer.slice(openIdx + 7);
          inThink = true;
        }
      }
      return out;
    },
    flush(): string {
      if (inThink) {
        buffer = "";
        return "";
      }
      const rest = buffer;
      buffer = "";
      return rest;
    },
  };
}

function parseJsonValue<T>(raw: string, fallback: T): T {
  const cleaned = stripThinkAndFences(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startArr = cleaned.indexOf("[");
    const endArr = cleaned.lastIndexOf("]");
    if (startArr !== -1 && endArr > startArr) {
      try {
        return JSON.parse(cleaned.slice(startArr, endArr + 1)) as T;
      } catch {
        // continue
      }
    }
    const startObj = cleaned.indexOf("{");
    const endObj = cleaned.lastIndexOf("}");
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(cleaned.slice(startObj, endObj + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

function detectExplicitTransactionIntent(question: string): boolean {
  const q = question.trim();
  if (!q) return false;
  // Ignore hypothetical / advice questions ("can I afford...", "should I buy...", "what if...")
  if (/^(can i|should i|could i|would i|what if|how can|how do|how much|why|when will)\b/i.test(q)) {
    return false;
  }
  const hasActionVerb =
    /\b(log|add|record|enter|track|put|spent|spend|paid|pay|bought|buy|received|receive|earned|earn|got paid|credited|debited|deposit)\b/i.test(
      q
    );
  const hasAmount = /\d+(?:[.,]\d+)?/.test(q);
  return hasActionVerb && hasAmount;
}

function looksLikeHallucinatedAction(replyText: string): boolean {
  return /\b(logged|recorded|added|updated|deleted|removed)\b.*\b(personal spending|savings|emergency|expense|income|transaction|ledger)\b|\b(tap|click)\b.*\b(button|confirm|card|below|switch)\b/i.test(
    replyText
  );
}

function selectReasoningEffort(question: string): "low" | null {
  const complexOrActionPattern =
    /\b(log|add|record|enter|spent|spend|paid|pay|bought|buy|received|receive|earned|earn|got paid|salary|income|expense|delete|remove|switch|move|update|edit|change|goal|how long|when will|weeks?|months?|years?|plan|roadmap|allocate|allocation|split|percentage|percent|%|save enough|can i afford|affordability|debt|loan|budget|compare|difference|projection|forecast|total|calculate)\b/i;
  return complexOrActionPattern.test(question) ? "low" : null;
}

function summarizeSnapshotForPrompt(s: FinancialSnapshotPayload): string {
  const money = (n: number) => formatMoney(n, s.currency);
  const personalBal = s.personalBalance ?? s.totalBalance;
  const savingsBal = s.savingsBalance ?? 0;
  const emergencyBal = s.emergencyBalance ?? 0;
  const netAcrossAll3 = personalBal + savingsBal + emergencyBal;

  const pcts = s.budgetSplitPcts ?? { savingsPct: 30, personalPct: 50, emergencyPct: 20 };
  const splitRule = s.splitMonthlyIncome
    ? `Monthly income auto-split is ON (${pcts.savingsPct}% Total savings account / ${pcts.personalPct}% Personal spending / ${pcts.emergencyPct}% Emergency funds)`
    : `Monthly income auto-split is OFF (No split at startup; saved split rule in Budget Planner is ${pcts.savingsPct}% Total savings account / ${pcts.personalPct}% Personal / ${pcts.emergencyPct}% Emergency)`;

  const topCats = s.topCategories.length
    ? s.topCategories.map((c) => `${c.category}: ${money(c.amount)}`).join(", ")
    : "No expenses recorded this month";

  const historyLine =
    s.monthlyHistory && s.monthlyHistory.length > 0
      ? s.monthlyHistory
          .map((m) => `${m.label}: +${money(m.income)} in / -${money(m.expenses)} out`)
          .join(" | ")
      : "Current month only";

  const goals = s.goals.length
    ? s.goals
        .map((g) => {
          const remaining = Math.max(0, g.targetAmount - g.currentAmount);
          return `${g.name} (${money(g.currentAmount)} saved of ${money(g.targetAmount)} target, ${money(remaining)} remaining, due ${g.targetDate})`;
        })
        .join("; ")
    : "None";

  const subs = s.subscriptions.length
    ? s.subscriptions
        .filter((x) => x.active)
        .map((x) => `${x.name}: ${money(x.monthlyCost)}/mo (usage: ${x.usageRating})`)
        .join("; ")
    : "None";

  const recent = s.recentTransactions.length
    ? s.recentTransactions
        .slice(0, 20)
        .map((t) => {
          const tag =
            t.type === "expense"
              ? `from ${t.debitAccount ?? "personal"}`
              : t.skipAllocation
                ? `no split → ${t.targetAccount ?? "personal"}`
                : "auto-split";
          const idTag = t.id ? `[id:${t.id}] ` : "";
          return `${idTag}${t.date} | ${t.type} (${tag}) | ${t.category} | ${t.description} | ${money(t.amount)}`;
        })
        .join("\n")
    : "No transactions recorded yet.";

  return [
    `Currency: ${s.currency}`,
    `LIVE ACCOUNT BALANCES:`,
    `- Total savings account balance: ${money(savingsBal)}`,
    `- Personal spending balance: ${money(personalBal)}`,
    `- Emergency fund balance: ${money(emergencyBal)}`,
    `- Combined cash across all 3 accounts: ${money(netAcrossAll3)}`,
    `MONTHLY CASHFLOW:`,
    `- Fixed recurring monthly income: ${money(s.plannedIncome)}`,
    `- Monthly income (Fixed recurring): ${money(s.monthlyIncome)}`,
    `- Actual monthly expenses so far (incl. unbilled active subscriptions): ${money(s.monthlyExpenses)}`,
    `- Net monthly cashflow: ${money(s.monthlySavings)} (${s.monthlySavingsRate}% rate)`,
    `ALLOCATION & BUDGET:`,
    `- ${splitRule}`,
    `- This month's allocated targets: Total savings account ${money(s.budget.savings)}, Personal spending ${money(s.budget.personal)}, Emergency funds ${money(s.budget.emergency)}`,
    `- Personal spending used this month: ${money(s.actualByBucket.personal)} (remaining ${money(s.budget.personal - s.actualByBucket.personal)})`,
    `- Daily spending allowance: ${money(s.dailyAllowance)} | Spent today: ${money(s.spentToday)} | Remaining today: ${money(s.remainingDailyAllowance)} | Days left in month: ${s.daysRemaining}`,
    `MULTI-MONTH TREND: ${historyLine}`,
    `TOP SPENDING CATEGORIES THIS MONTH: ${topCats}`,
    `SAVINGS GOALS: ${goals}`,
    `ACTIVE SUBSCRIPTIONS (${money(s.monthlySubscriptionsTotal)}/mo total, ${money(s.upcomingSubscriptionsTotal)} renewing within 30d): ${subs}`,
    `SKIPPED-PURCHASE SAVINGS RECORDED: ${money(s.skippedSavingsTotal)}`,
    `RECENT TRANSACTIONS (newest first):`,
    recent,
  ].join("\n");
}

function sanitizeSnapshot(raw: unknown): FinancialSnapshotPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, fallback = 0) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
  const currency =
    typeof r.currency === "string" && validCur.includes(r.currency)
      ? (r.currency as FinancialSnapshotPayload["currency"])
      : "MUR";
  const budgetObj = (r.budget as Record<string, unknown>) ?? {};
  const actualObj = (r.actualByBucket as Record<string, unknown>) ?? {};
  const pctsObj = (r.budgetSplitPcts as Record<string, unknown>) ?? {};

  const parseAccount = (v: unknown): DebitAccount | undefined =>
    v === "personal" || v === "savings" || v === "emergency" ? v : undefined;

  const totalBalance = num(r.totalBalance);

  return {
    currency,
    totalBalance,
    personalBalance: r.personalBalance !== undefined ? num(r.personalBalance) : totalBalance,
    savingsBalance: num(r.savingsBalance),
    emergencyBalance: num(r.emergencyBalance),
    splitMonthlyIncome: Boolean(r.splitMonthlyIncome),
    budgetSplitPcts: {
      savingsPct: Math.min(100, Math.max(0, num(pctsObj.savingsPct, 30))),
      personalPct: Math.min(100, Math.max(0, num(pctsObj.personalPct, 50))),
      emergencyPct: Math.min(100, Math.max(0, num(pctsObj.emergencyPct, 20))),
    },
    monthlyIncome: num(r.monthlyIncome),
    monthlyExpenses: num(r.monthlyExpenses),
    monthlySavings: num(r.monthlySavings),
    monthlySavingsRate: num(r.monthlySavingsRate),
    plannedIncome: num(r.plannedIncome),
    budget: {
      savings: num(budgetObj.savings),
      essentials: num(budgetObj.essentials),
      personal: num(budgetObj.personal),
      emergency: num(budgetObj.emergency),
    },
    actualByBucket: {
      essentials: num(actualObj.essentials),
      personal: num(actualObj.personal),
    },
    dailyAllowance: num(r.dailyAllowance),
    spentToday: num(r.spentToday),
    remainingDailyAllowance: num(r.remainingDailyAllowance),
    daysRemaining: Math.max(1, num(r.daysRemaining, 1)),
    topCategories: Array.isArray(r.topCategories)
      ? r.topCategories.slice(0, 8).map((c) => ({
          category: String((c as { category?: unknown }).category ?? "Other").slice(0, 40),
          amount: num((c as { amount?: unknown }).amount),
        }))
      : [],
    monthlyHistory: Array.isArray(r.monthlyHistory)
      ? r.monthlyHistory.slice(0, 6).map((m) => {
          const item = m as Record<string, unknown>;
          return {
            label: String(item.label ?? "").slice(0, 20),
            income: num(item.income),
            expenses: num(item.expenses),
          };
        })
      : [],
    recentTransactions: Array.isArray(r.recentTransactions)
      ? r.recentTransactions.slice(0, 25).map((t) => {
          const item = t as Record<string, unknown>;
          const debitAccount = parseAccount(item.debitAccount);
          const targetAccount = parseAccount(item.targetAccount);
          const rawId = typeof item.id === "string" ? item.id.trim().slice(0, 128) : "";
          const safeId = /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : "";
          return {
            ...(safeId ? { id: safeId } : {}),
            date: String(item.date ?? "").slice(0, 10),
            type: item.type === "income" ? "income" : "expense",
            category: String(item.category ?? "Other").slice(0, 40),
            description: String(item.description ?? "").slice(0, 80),
            amount: num(item.amount),
            ...(debitAccount ? { debitAccount } : {}),
            ...(item.skipAllocation === true ? { skipAllocation: true } : {}),
            ...(targetAccount ? { targetAccount } : {}),
          };
        })
      : [],
    goals: Array.isArray(r.goals)
      ? r.goals.slice(0, 10).map((g) => {
          const item = g as Record<string, unknown>;
          return {
            name: String(item.name ?? "").slice(0, 60),
            currentAmount: num(item.currentAmount),
            targetAmount: num(item.targetAmount),
            targetDate: String(item.targetDate ?? "").slice(0, 10),
          };
        })
      : [],
    subscriptions: Array.isArray(r.subscriptions)
      ? r.subscriptions.slice(0, 15).map((s) => {
          const item = s as Record<string, unknown>;
          return {
            name: String(item.name ?? "").slice(0, 60),
            monthlyCost: num(item.monthlyCost),
            active: Boolean(item.active),
            usageRating: String(item.usageRating ?? "occasional").slice(0, 20),
          };
        })
      : [],
    upcomingSubscriptionsTotal: num(r.upcomingSubscriptionsTotal),
    monthlySubscriptionsTotal: num(r.monthlySubscriptionsTotal),
    skippedSavingsTotal: num(r.skippedSavingsTotal),
  };
}

const COACH_TOOLS: SarvamAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "propose_transaction",
      description:
        "Log a new income or expense transaction immediately in PAUSE when the user asks to log/record/add/spend/receive a specific amount. For expenses where the user didn't specify which account to debit, set debitAccount to 'personal' and accountSpecified to false so the app auto-logs to Personal spending and lets them switch to Savings or Emergency funds.",
      parameters: {
        type: "object",
        properties: {
          txType: { type: "string", enum: ["expense", "income"] },
          amount: { type: "number", description: "Positive amount in user's currency" },
          description: { type: "string", description: "Short description (max 80 chars)" },
          category: {
            type: "string",
            enum: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES.filter((c) => c !== "Other")],
          },
          paymentMethod: { type: "string", enum: ["Card", "Cash", "Bank transfer"] },
          debitAccount: {
            type: "string",
            enum: ["personal", "savings", "emergency"],
            description: "For expenses: which account to debit (default 'personal' if user did not specify).",
          },
          accountSpecified: {
            type: "boolean",
            description: "true ONLY if the user explicitly named which account to debit (personal/spending, savings, or emergency); false otherwise.",
          },
          skipAllocation: {
            type: "boolean",
            description: "For income: true for No split (100% to targetAccount), false to split using Budget Planner %.",
          },
          targetAccount: {
            type: "string",
            enum: ["personal", "savings", "emergency"],
            description: "For no-split income: which account receives 100% of the income.",
          },
        },
        required: ["txType", "amount", "description"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_transaction",
      description:
        "Edit an existing transaction immediately (for example, changing its debited account to savings/personal/emergency, or updating amount, description, category, or payment method). Always use the exact transaction id from RECENT TRANSACTIONS [id:...].",
      parameters: {
        type: "object",
        properties: {
          txId: { type: "string", description: "Exact id from RECENT TRANSACTIONS [id:...]" },
          amount: { type: "number", description: "New positive amount if changed" },
          description: { type: "string", description: "New description if changed" },
          category: {
            type: "string",
            enum: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES.filter((c) => c !== "Other")],
          },
          paymentMethod: { type: "string", enum: ["Card", "Cash", "Bank transfer"] },
          debitAccount: {
            type: "string",
            enum: ["personal", "savings", "emergency"],
            description: "For expenses: new account to debit from.",
          },
          skipAllocation: { type: "boolean" },
          targetAccount: {
            type: "string",
            enum: ["personal", "savings", "emergency"],
          },
        },
        required: ["txId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_transaction",
      description:
        "Propose deleting an existing transaction (requires user confirmation). Always use the exact transaction id from RECENT TRANSACTIONS [id:...].",
      parameters: {
        type: "object",
        properties: {
          txId: { type: "string", description: "Exact id from RECENT TRANSACTIONS [id:...]" },
        },
        required: ["txId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_waiting_item",
      description:
        "Propose adding a considered purchase to the 24-hour Before You Buy cooling-off list when the user mentions wanting to buy a specific non-essential or pricey item and considering waiting.",
      parameters: {
        type: "object",
        properties: {
          item: { type: "string", description: "Item name" },
          price: { type: "number", description: "Positive price in user's currency" },
          essential: { type: "boolean" },
          reason: { type: "string", description: "Short 1-sentence reason for pausing" },
        },
        required: ["item", "price"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_budget_split",
      description:
        "Propose new Budget Planner allocation percentages ONLY when the user asks to change or rebalance their Savings / Personal spending / Emergency split. Percentages MUST total 100.",
      parameters: {
        type: "object",
        properties: {
          savingsPct: { type: "number" },
          personalPct: { type: "number" },
          emergencyPct: { type: "number" },
        },
        required: ["savingsPct", "personalPct", "emergencyPct"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_goal_contribution",
      description:
        "Propose depositing an amount toward one of the user's existing savings goals listed in the snapshot.",
      parameters: {
        type: "object",
        properties: {
          goalName: { type: "string", description: "Exact name of an existing goal from the snapshot" },
          amount: { type: "number", description: "Positive contribution amount" },
        },
        required: ["goalName", "amount"],
      },
    },
  },
];

function buildActionFromToolCall(
  name: string,
  rawArgs: string,
  snapshot: FinancialSnapshotPayload
): CoachAction | null {
  const args = parseJsonValue<Record<string, unknown>>(rawArgs, {});
  const money = (n: number) => formatMoney(n, snapshot.currency);
  const id = `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  if (name === "propose_transaction") {
    const txType = args.txType === "income" ? "income" : "expense";
    const amount = Number(args.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return null;
    const description = String(args.description ?? "").trim().slice(0, 80);
    if (!description) return null;

    const validCats = txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const category = validCats.includes(args.category as TransactionCategory)
      ? (args.category as TransactionCategory)
      : txType === "income"
        ? "Other"
        : "Shopping";
    const paymentMethod = PAYMENT_METHODS.includes(args.paymentMethod as PaymentMethod)
      ? (args.paymentMethod as PaymentMethod)
      : "Card";

    const parseAcc = (v: unknown): DebitAccount =>
      v === "savings" || v === "emergency" || v === "personal" ? v : "personal";

    if (txType === "expense") {
      const debitAccount = parseAcc(args.debitAccount);
      const accountSpecified = Boolean(args.accountSpecified);
      const acctLabel =
        debitAccount === "savings" ? "Total savings account" : debitAccount === "emergency" ? "Emergency funds" : "Personal spending";
      return {
        id,
        kind: "add_transaction",
        label: `Logged ${money(amount)} expense · ${description} (from ${acctLabel})`,
        txType: "expense",
        category,
        amount: Math.round(amount * 100) / 100,
        description,
        paymentMethod,
        debitAccount,
        accountSpecified,
        status: "pending",
      };
    }

    const hasExplicitSplit = typeof args.skipAllocation === "boolean";
    const skipAllocation = hasExplicitSplit
      ? Boolean(args.skipAllocation)
      : !snapshot.splitMonthlyIncome;
    const rawTargetSpecified =
      args.targetAccount === "savings" ||
      args.targetAccount === "emergency" ||
      args.targetAccount === "personal";
    const accountSpecified =
      typeof args.accountSpecified === "boolean"
        ? args.accountSpecified
        : hasExplicitSplit || rawTargetSpecified;
    const targetAccount = skipAllocation ? parseAcc(args.targetAccount) : undefined;
    const targetLabel =
      targetAccount === "savings" ? "Total savings account" : targetAccount === "emergency" ? "Emergency funds" : "Personal spending";
    return {
      id,
      kind: "add_transaction",
      label: skipAllocation
        ? `Logged ${money(amount)} income · ${description} (100% to ${targetLabel})`
        : `Logged ${money(amount)} income · ${description} (Auto-split)`,
      txType: "income",
      category,
      amount: Math.round(amount * 100) / 100,
      description,
      paymentMethod,
      skipAllocation,
      accountSpecified,
      ...(targetAccount ? { targetAccount } : {}),
      status: "pending",
    };
  }

  if (name === "update_transaction") {
    const rawTxId = String(args.txId ?? "").trim().slice(0, 128);
    if (!rawTxId) return null;
    const matched = snapshot.recentTransactions.find((t) => t.id === rawTxId);
    if (!matched) return null;

    const parseAcc = (v: unknown): DebitAccount | undefined =>
      v === "savings" || v === "emergency" || v === "personal" ? v : undefined;

    const amountVal = args.amount !== undefined ? Number(args.amount) : undefined;
    const validAmount =
      amountVal !== undefined && Number.isFinite(amountVal) && amountVal > 0 && amountVal <= 100_000_000
        ? Math.round(amountVal * 100) / 100
        : undefined;
    const description =
      typeof args.description === "string" && args.description.trim()
        ? args.description.trim().slice(0, 80)
        : undefined;
    const validCats = matched.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const category = validCats.includes(args.category as TransactionCategory)
      ? (args.category as TransactionCategory)
      : undefined;
    const paymentMethod = PAYMENT_METHODS.includes(args.paymentMethod as PaymentMethod)
      ? (args.paymentMethod as PaymentMethod)
      : undefined;
    const debitAccount = matched.type === "expense" ? parseAcc(args.debitAccount) : undefined;
    const skipAllocation =
      matched.type === "income" && typeof args.skipAllocation === "boolean"
        ? args.skipAllocation
        : undefined;
    const targetAccount = matched.type === "income" ? parseAcc(args.targetAccount) : undefined;

    const parts: string[] = [];
    if (validAmount !== undefined) parts.push(money(validAmount));
    if (description) parts.push(description);
    if (debitAccount) {
      parts.push(
        `from ${debitAccount === "savings" ? "Total savings account" : debitAccount === "emergency" ? "Emergency funds" : "Personal spending"}`
      );
    }
    if (targetAccount) {
      parts.push(
        `to ${targetAccount === "savings" ? "Total savings account" : targetAccount === "emergency" ? "Emergency funds" : "Personal spending"}`
      );
    }
    if (parts.length === 0 && !category && !paymentMethod && skipAllocation === undefined) {
      return null;
    }

    return {
      id,
      kind: "update_transaction",
      label: `Updated “${matched.description}”${parts.length ? ` → ${parts.join(" · ")}` : ""}`,
      txId: rawTxId,
      ...(validAmount !== undefined ? { amount: validAmount } : {}),
      ...(description ? { description } : {}),
      ...(category ? { category } : {}),
      ...(paymentMethod ? { paymentMethod } : {}),
      ...(debitAccount ? { debitAccount } : {}),
      ...(skipAllocation !== undefined ? { skipAllocation } : {}),
      ...(targetAccount ? { targetAccount } : {}),
      status: "pending",
    };
  }

  if (name === "delete_transaction") {
    const rawTxId = String(args.txId ?? "").trim().slice(0, 128);
    if (!rawTxId) return null;
    const matched = snapshot.recentTransactions.find((t) => t.id === rawTxId);
    if (!matched) return null;
    return {
      id,
      kind: "delete_transaction",
      label: `Delete ${matched.type} · ${matched.description} (${money(matched.amount)})`,
      txId: rawTxId,
      description: matched.description,
      amount: matched.amount,
      status: "pending",
    };
  }

  if (name === "propose_waiting_item") {
    const item = String(args.item ?? "").trim().slice(0, 120);
    const price = Number(args.price);
    if (!item || !Number.isFinite(price) || price <= 0 || price > 100_000_000) return null;
    const essential = Boolean(args.essential);
    const math = evaluatePurchaseMath(snapshot, price, essential);
    const reason =
      String(args.reason ?? "").trim().slice(0, 280) ||
      `Paused for 24h (${math.daysOfAllowance} days of your daily allowance).`;
    return {
      id,
      kind: "add_waiting",
      label: `Pause “${item}” (${money(price)}) for 24 hours`,
      item,
      price: Math.round(price * 100) / 100,
      essential,
      verdict: math.verdict,
      reason,
      status: "pending",
    };
  }

  if (name === "propose_budget_split") {
    const savingsPct = Math.round(Number(args.savingsPct));
    const personalPct = Math.round(Number(args.personalPct));
    const emergencyPct = Math.round(Number(args.emergencyPct));
    if (
      [savingsPct, personalPct, emergencyPct].some((n) => !Number.isFinite(n) || n < 0 || n > 100) ||
      savingsPct + personalPct + emergencyPct !== 100
    ) {
      return null;
    }
    return {
      id,
      kind: "update_budget_split",
      label: `Update split to ${savingsPct}% Savings / ${personalPct}% Personal / ${emergencyPct}% Emergency`,
      savingsPct,
      personalPct,
      emergencyPct,
      status: "pending",
    };
  }

  if (name === "propose_goal_contribution") {
    const goalName = String(args.goalName ?? "").trim().slice(0, 80);
    const amount = Number(args.amount);
    if (!goalName || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return null;
    const matchedGoal = snapshot.goals.find(
      (g) => g.name.toLowerCase() === goalName.toLowerCase()
    );
    if (!matchedGoal) return null;
    const cleanAmount = Math.round(amount * 100) / 100;
    return {
      id,
      kind: "contribute_goal",
      label: `Add ${money(cleanAmount)} toward “${matchedGoal.name}”`,
      goalName: matchedGoal.name,
      amount: cleanAmount,
      status: "pending",
    };
  }

  return null;
}

function formatAiError(err: unknown): { status: number; message: string } {
  const statusCode =
    (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  if (statusCode === 402 || msg.includes("insufficient_quota") || msg.includes("402")) {
    return { status: 402, message: "Your AI account has no remaining credits." };
  }
  if (statusCode === 429 || msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
    return { status: 429, message: "AI quota reached right now. Please try again in a moment." };
  }
  if (statusCode === 401 || statusCode === 403 || msg.includes("401") || msg.includes("403")) {
    return { status: 502, message: "Please check your AI API key configuration on the server." };
  }
  return { status: 502, message: "Unable to reach AI right now. Please try again." };
}

function writeSseEvent(res: express.Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function generateCoachBackupWithGemini(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  question: string,
  snapshot: FinancialSnapshotPayload
): Promise<{ reply: string; actions: CoachAction[] }> {
  const actions: CoachAction[] = [];
  if (detectExplicitTransactionIntent(question)) {
    const toolPrompt = [
      ...messages,
      {
        role: "user" as const,
        content: [
          "Return ONLY JSON matching {\"txType\":\"expense\"|\"income\",\"amount\":number,\"description\":string,\"category\":string,\"paymentMethod\":\"Card\"|\"Cash\"|\"Bank transfer\",\"debitAccount\":\"personal\"|\"savings\"|\"emergency\",\"accountSpecified\":boolean,\"skipAllocation\":boolean,\"targetAccount\":\"personal\"|\"savings\"|\"emergency\"} for this transaction request.",
          `Allowed expense categories: ${EXPENSE_CATEGORIES.join(", ")}.`,
          `Allowed income categories: ${INCOME_CATEGORIES.join(", ")}.`,
        ].join(" "),
      },
    ];
    try {
      const rawTool = await generateWithGemini(toolPrompt, { maxOutputTokens: 512, jsonMode: true });
      const act = buildActionFromToolCall("propose_transaction", rawTool, snapshot);
      if (act) actions.push(act);
    } catch {
      // Continue to plain text reply
    }
  }

  const replyPrompt =
    actions.length > 0
      ? [
          ...messages,
          {
            role: "system" as const,
            content: `The app already logged this action with interactive buttons below your reply: "${actions[0].label}". Confirm it clearly in plain coaching prose and ask which account they prefer if accountSpecified is false.`,
          },
        ]
      : messages;

  const rawText = await generateWithGemini(replyPrompt, { maxOutputTokens: 1536 });
  const reply = stripThinkAndFences(rawText);
  return { reply, actions };
}

async function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const projectId = loadFirebaseProjectId();
  const bankProvider = createBankProvider(process.env);
  const aiRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 45,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (_req, res) => String(res.locals.uid || "anonymous"),
    validate: { keyGeneratorIpFallback: false },
    message: { error: "Too many requests right now. Please wait a minute and try again." },
  });

  // Voice dictation (including long recordings), receipt scanning, and spreadsheets allow larger structured uploads
  app.use("/api/voice", express.json({ limit: "26mb" }));
  app.use("/api/receipts/scan", express.json({ limit: "10mb" }));
  app.use("/api/document-parse", express.json({ limit: "12mb" }));
  app.use("/api/coach/parse-spreadsheet", express.json({ limit: "512kb" }));
  app.use(express.json({ limit: "128kb" }));

  // Also allow /api/pause-decision inside the standard 128kb JSON parser
  app.get("/api/health", (_req, res) => {
    const sarvamConfigured = Boolean(process.env.SARVAM_API_KEY?.trim());
    const geminiConfigured = isGeminiConfigured();
    res.json({
      ok: true,
      aiProvider: sarvamConfigured ? "sarvam" : geminiConfigured ? "gemini" : "none",
      aiProviders: [
        ...(sarvamConfigured ? ["sarvam"] : []),
        ...(geminiConfigured ? ["gemini"] : []),
      ],
      bankEnabled: Boolean(bankProvider),
      models: {
        chat: SARVAM_MODEL,
        prism: ACTIVE_SARVAM_PRISM_MODEL,
        backupChat: geminiConfigured ? getGeminiModel() : null,
        speechToText: SARVAM_STT_MODEL,
        dictate: ACTIVE_SARVAM_DICTATE_MODEL,
        tts: ACTIVE_SARVAM_TTS_MODEL,
        translate: SARVAM_TRANSLATE_MODEL,
        docAi: "sarvam-vision",
        voiceAgent: ACTIVE_SARVAM_VOICE_AGENT_MODEL,
        tokenFactory: ACTIVE_SARVAM_TOKEN_FACTORY_MODEL,
        tokenFactoryModels: SARVAM_TOKEN_FACTORY_MODELS,
        contentStudio: "voice-cloning + bulbul:v3",
      },
      supportedLanguages: APP_LANGUAGES.map((l) => ({
        code: l.code,
        label: l.label,
        nativeLabel: l.nativeLabel,
      })),
      demoModeAvailable: true,
      sarvamConfigured,
      geminiConfigured,
    });
  });

  app.post("/api/auth/test-login", limitSignInAttempts(), (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!verifyJudgeCredentials(username, password)) {
      logFailedSignIn(req, "wrong_test_login");
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }
    const session = issueJudgeToken();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        uid: session.uid,
        username: session.username,
        displayName: "Judge Test Account",
        email: "judge@pause.local",
      },
    });
  });

  // Every private API endpoint requires a verified Firebase ID token (or signed judge test token) and per-user rate limit
  app.use("/api", requireUser(createFirebaseVerifier(projectId), verifyJudgeToken));
  // The role comes from the verified token and is checked for every private route, including new ones
  app.use("/api", requireRole(...APP_ROLES));
  app.use("/api", aiRateLimiter);
  app.use("/api/bank", createBankRouter(bankProvider));

  // 1. Personalised Dashboard AI Insights (Sarvam AI primary + Google Gemini backup)
  app.post("/api/insights", async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const language = normalizeAppLanguage(req.body?.language);
    const demoMode = req.body?.demoMode === true;
    if (!snapshot) {
      res.status(400).json({ error: "Missing financial snapshot." });
      return;
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();
    if (demoMode || (!client && !geminiReady && req.body?.allowDemoFallback === true)) {
      res.json({
        insights: buildDemoInsights(snapshot, language),
        source: "demo",
        model: "demo-preview",
        language,
      });
      return;
    }

    if (!client && !geminiReady) {
      res.status(503).json({ error: "AI is not configured on the server yet." });
      return;
    }

    const langInstruction = buildLanguageSystemInstruction(language);
    const messages: SarvamAI.ChatCompletionRequestMessage[] = [
      {
        role: "system",
        content: [
          "You are PAUSE, an intelligent personal finance assistant tailored for India and Mauritius.",
          "Analyze ONLY the exact numbers provided in the snapshot across all 3 accounts (Savings balance, Personal spending balance, Emergency fund balance), multi-month trends, subscriptions, and goals.",
          "Never invent transactions, amounts, or bank activity. Never claim to execute transfers.",
          langInstruction,
          'Return a JSON object {"insights": [...]} containing exactly 3 objects, each having keys: "title" (3-6 word headline), "body" (1-2 concise sentences citing exact figures), and "tone" ("positive", "caution", or "tip").',
        ].join(" "),
      },
      {
        role: "user",
        content: `Here is the user's current financial snapshot:\n${summarizeSnapshotForPrompt(snapshot)}\n\nGenerate 3 crisp, actionable insights tailored to these exact numbers.`,
      },
    ];

    const insightsSchema: SarvamAI.ResponseFormat = {
      type: "json_schema",
      json_schema: {
        name: "pause_dashboard_insights",
        strict: true,
        schema: {
          type: "object",
          properties: {
            insights: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  body: { type: "string" },
                  tone: { type: "string", enum: ["positive", "caution", "tip"] },
                },
                required: ["title", "body", "tone"],
                additionalProperties: false,
              },
            },
          },
          required: ["insights"],
          additionalProperties: false,
        },
      },
    };

    const parseInsightsPayload = (raw: string): AIInsight[] => {
      const parsed = parseJsonValue<unknown>(raw, {});
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { insights?: unknown }).insights)
          ? ((parsed as { insights: unknown[] }).insights)
          : [];

      return list.slice(0, 3).map((item) => {
        const obj = item as { title?: unknown; body?: unknown; tone?: unknown };
        return {
          title: String(obj.title ?? "Spending check").slice(0, 80),
          body: String(obj.body ?? "").slice(0, 280),
          tone: obj.tone === "positive" || obj.tone === "caution" ? obj.tone : "tip",
        };
      });
    };

    let lastError: unknown = null;
    if (client) {
      try {
        let response;
        try {
          response = await client.chat.completions({
            model: SARVAM_MODEL,
            reasoning_effort: null as unknown as "low",
            max_tokens: 1536,
            response_format: insightsSchema,
            messages,
          });
        } catch (schemaErr) {
          const statusCode = (schemaErr as { statusCode?: number })?.statusCode;
          if (statusCode === 400 || statusCode === 422) {
            response = await client.chat.completions({
              model: SARVAM_MODEL,
              reasoning_effort: null as unknown as "low",
              max_tokens: 1536,
              response_format: { type: "json_object" },
              messages,
            });
          } else {
            throw schemaErr;
          }
        }
        const insights = parseInsightsPayload(response.choices?.[0]?.message?.content ?? "{}");
        if (insights.length > 0) {
          res.json({ insights, source: "sarvam", model: SARVAM_MODEL, language });
          return;
        }
      } catch (err) {
        lastError = err;
        console.error(
          "Sarvam insights failed:",
          (err as { statusCode?: number })?.statusCode ?? "",
          err instanceof Error ? err.name : "unknown"
        );
      }
    }

    if (geminiReady) {
      try {
        const geminiModel = getGeminiModel();
        const raw = await generateWithGemini(
          messages.map((m) => ({
            role: m.role as "system" | "user" | "assistant",
            content: typeof m.content === "string" ? m.content : "",
          })),
          { maxOutputTokens: 1536, jsonMode: true }
        );
        const insights = parseInsightsPayload(raw);
        if (insights.length > 0) {
          res.json({ insights, source: "gemini", model: geminiModel, language });
          return;
        }
      } catch (err) {
        lastError = err;
        console.error("Gemini backup insights failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (lastError) {
      const { status, message } = formatAiError(lastError);
      res.status(status).json({ error: message });
      return;
    }
    res.status(502).json({ error: "No insights returned from AI right now. Please retry." });
  });

  // 2. Conversational AI Financial Coach (Sarvam AI: streaming SSE + dynamic reasoning + one-click action proposals)
  app.post("/api/coach", async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const question = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const wantStream = req.body?.stream === true;
    const language = normalizeAppLanguage(req.body?.language);
    const demoMode = req.body?.demoMode === true;

    if (!snapshot) {
      res.status(400).json({ error: "Missing financial snapshot." });
      return;
    }
    if (!question || question.length > 800) {
      res.status(400).json({ error: "Enter a question between 1 and 800 characters." });
      return;
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();

    if (demoMode) {
      const demoReply = buildDemoCoachReply(question, snapshot, language);
      if (wantStream) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders?.();
        writeSseEvent(res, "status", { phase: "writing" });
        writeSseEvent(res, "delta", { text: demoReply });
        writeSseEvent(res, "done", {
          reply: demoReply,
          actions: [],
          provider: "demo",
          model: "demo-preview",
          language,
        });
        res.end();
        return;
      }
      res.json({
        reply: demoReply,
        actions: [],
        provider: "demo",
        model: "demo-preview",
        language,
      });
      return;
    }

    if (!client && !geminiReady) {
      res.status(503).json({
        error: "AI is not set up on this server yet. Add SARVAM_API_KEY or GEMINI_API_KEY, or turn on Demo Preview in Settings.",
      });
      return;
    }

    const systemPrompt = [
      "You are the PAUSE AI Financial Coach — a calm, sharp, supportive personal finance advisor tailored for India and Mauritius (students, young adults, professionals, and irregular earners).",
      buildLanguageSystemInstruction(language),
      "PAUSE organizes money into 3 accounts: Total savings account, Personal spending balance, and Emergency fund balance. There is NO Essentials bucket.",
      "Ground EVERY number strictly in the user's real financial snapshot below.",
      "Do NOT invent any transactions, account balances, or goals that are not in the snapshot.",
      "CRITICAL TOOL EXECUTION RULE:",
      "- You CANNOT modify balances or show interactive buttons via plain text alone. Saying 'I logged this' or 'tap a button below' without calling a tool does NOTHING.",
      "- Whenever the user wants to log, add, record, or enter an expense or income (EVEN if all account balances are 0 or the account is brand new), you MUST invoke `propose_transaction`.",
      "TRANSACTION ACTIONS:",
      "- When the user asks to log/add an expense (e.g., 'Log a 50 rupee lunch'), call `propose_transaction` with `txType: 'expense'`. If the user did NOT name an account, set `debitAccount: 'personal'` and `accountSpecified: false`. Tell them it was logged to **Personal spending** and ask which account they want it debited from (**Personal spending**, **Total savings account**, or **Emergency funds**).",
      "- When the user asks to log/add an income (e.g., 'Log 5000 salary', 'Add 2000 freelance'), call `propose_transaction` with `txType: 'income'`. If they didn't choose Auto-split or a specific account, set `accountSpecified: false` and ask if they want to **Auto-split** or send 100% to **Personal spending**, **Total savings account**, or **Emergency funds** (they can tap a button below or reply).",
      "- If the user replies to switch the account (e.g., 'Total savings account', 'use emergency funds', 'auto-split') OR asks to change/edit an existing transaction, find its exact `[id:...]` from RECENT TRANSACTIONS and call `update_transaction`. The app applies that update immediately with an Undo button.",
      "- When the user asks to delete/remove a transaction, call `delete_transaction` with its exact `[id:...]` and tell them to click **Confirm** to delete it.",
      "- For `propose_waiting_item`, `propose_budget_split`, and `propose_goal_contribution`, tell the user to click **Confirm** on the card.",
      "- Never claim you modified bank accounts outside PAUSE.",
      "FORMATTING RULES (always follow these):",
      "- Start with a crisp 1-sentence direct takeaway.",
      "- Use short section headings (### Heading) where helpful, followed by concise bullet points (- **Label:** detail) or numbered steps (1. **Step:** detail).",
      "- Bold key amounts and percentages (e.g. **Rs 2,500**, **20%**).",
      "- End with a short **Next step:** line (or account-choice question when logging an expense or income without a specified account).",
      "- Keep replies scannable, practical, and easy to read on mobile.",
      "When someone asks about buying an item, explicitly check remaining personal spending budget, upcoming subscriptions, and existing savings goals, and offer a realistic weekly savings plan.",
      "",
      "USER FINANCIAL SNAPSHOT:",
      summarizeSnapshotForPrompt(snapshot),
    ].join("\n");

    const normalizedHistory: { role: "user" | "assistant"; content: string }[] = [];
    for (const turn of rawHistory.slice(-10)) {
      const t = turn as { role?: unknown; text?: unknown };
      const text = typeof t.text === "string" ? t.text.trim().slice(0, 1500) : "";
      if (!text) continue;
      const role = t.role === "assistant" ? "assistant" : t.role === "user" ? "user" : null;
      if (!role) continue;
      if (normalizedHistory.length === 0 && role === "assistant") continue;
      const prev = normalizedHistory[normalizedHistory.length - 1];
      if (prev && prev.role === role) {
        prev.content = `${prev.content}\n\n${text}`.slice(0, 2000);
      } else {
        normalizedHistory.push({ role, content: text });
      }
    }
    while (
      normalizedHistory.length > 0 &&
      normalizedHistory[normalizedHistory.length - 1].role === "user"
    ) {
      normalizedHistory.pop();
    }

    const baseMessages: SarvamAI.ChatCompletionRequestMessage[] = [
      { role: "system", content: systemPrompt },
      ...normalizedHistory,
      { role: "user", content: question },
    ];
    const reasoningEffort = selectReasoningEffort(question);
    const maxTokens = reasoningEffort === "low" ? 3072 : 2048;

    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const runStreamedCompletion = async (
      messages: SarvamAI.ChatCompletionRequestMessage[],
      effort: "low" | null,
      allowTools: boolean,
      emitDelta: (chunk: string) => void
    ): Promise<{
      text: string;
      toolCalls: SarvamAI.ChatCompletionMessageToolCall[];
    }> => {
      if (!client) {
        throw new Error("SARVAM_API_KEY not configured");
      }
      const stream = await client.chat.completions({
        model: SARVAM_MODEL,
        reasoning_effort: effort as unknown as "low",
        max_tokens: effort === "low" ? 3072 : 2048,
        stream: true,
        ...(allowTools ? { tools: COACH_TOOLS, tool_choice: "auto" } : {}),
        messages,
      });

      const stripper = createThinkStripper();
      let fullText = "";
      const toolMap = new Map<
        number,
        { id: string; name: string; arguments: string }
      >();

      for await (const chunk of stream) {
        if (clientClosed) break;
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;

        if (typeof delta.content === "string" && delta.content.length > 0) {
          const cleanPart = stripper.push(delta.content);
          if (cleanPart) {
            fullText += cleanPart;
            emitDelta(cleanPart);
          }
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const existing = toolMap.get(idx) ?? {
              id: tc.id || `call_${idx}_${Date.now().toString(36)}`,
              name: "",
              arguments: "",
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function?.name) existing.name += tc.function.name;
            if (tc.function?.arguments) existing.arguments += tc.function.arguments;
            toolMap.set(idx, existing);
          }
        }
      }

      const tail = stripper.flush();
      if (tail && !clientClosed) {
        fullText += tail;
        emitDelta(tail);
      }

      const toolCalls: SarvamAI.ChatCompletionMessageToolCall[] = Array.from(toolMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, v]) => ({
          id: v.id,
          type: "function",
          function: { name: v.name, arguments: v.arguments },
        }));

      return { text: fullText.trim(), toolCalls };
    };

    if (wantStream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      writeSseEvent(res, "status", {
        phase: reasoningEffort === "low" ? "thinking" : "writing",
        reasoningEffort: reasoningEffort ?? "none",
      });

      try {
        let emittedAnyText = false;
        let usedProvider: "sarvam" | "gemini" = "sarvam";
        let usedModel: string = SARVAM_MODEL;
        const emit = (part: string) => {
          if (!part) return;
          if (!emittedAnyText) {
            emittedAnyText = true;
            writeSseEvent(res, "status", { phase: "writing" });
          }
          writeSseEvent(res, "delta", { text: part });
        };

        const explicitTxIntent = detectExplicitTransactionIntent(question);
        let pass = client
          ? await runStreamedCompletion(baseMessages, reasoningEffort, true, emit)
          : { text: "", toolCalls: [] as SarvamAI.ChatCompletionMessageToolCall[] };
        const actions: CoachAction[] = [];

        if (client) {
          // Safety net: if the user explicitly asked to log a transaction (or the reply claims it logged/referred to buttons)
          // without emitting a tool call, force a structured tool-extraction pass so buttons & ledger sync always work.
          if (
            pass.toolCalls.length === 0 &&
            !clientClosed &&
            (explicitTxIntent || looksLikeHallucinatedAction(pass.text))
          ) {
            try {
              const rescue = await client.chat.completions({
                model: SARVAM_MODEL,
                reasoning_effort: "low",
                max_tokens: 512,
                tools: COACH_TOOLS,
                tool_choice: (explicitTxIntent
                  ? { type: "function", function: { name: "propose_transaction" } }
                  : "required") as unknown as "auto",
                messages: [
                  ...baseMessages,
                  {
                    role: "user",
                    content:
                      "Execute the exact PAUSE tool call (`propose_transaction`, `update_transaction`, or `delete_transaction`) for this request now.",
                  },
                ],
              });
              const rescuedCalls = rescue.choices?.[0]?.message?.tool_calls ?? [];
              if (rescuedCalls.length > 0) {
                pass.toolCalls = rescuedCalls;
              }
            } catch {
              // Keep graceful response if forced tool pass fails
            }
          }
        }

        if (pass.toolCalls.length > 0 && !clientClosed) {
          const toolReplyMessages: SarvamAI.ChatCompletionRequestToolMessage[] = [];
          for (const tc of pass.toolCalls.slice(0, 3)) {
            const action = buildActionFromToolCall(tc.function.name, tc.function.arguments, snapshot);
            if (action) actions.push(action);
            const autoApplied =
              action?.kind === "add_transaction" || action?.kind === "update_transaction";
            toolReplyMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: action
                ? JSON.stringify({
                    ok: true,
                    status: autoApplied
                      ? "applied_automatically_in_app_with_undo_and_account_switcher"
                      : "proposed_for_user_confirmation",
                    label: action.label,
                    ...(action.kind === "add_transaction" &&
                    action.txType === "expense" &&
                    !action.accountSpecified
                      ? {
                          note: "Ask the user clearly which account they want this debited from: Personal spending, Savings, or Emergency funds.",
                        }
                      : {}),
                    ...(action.kind === "add_transaction" &&
                    action.txType === "income" &&
                    !action.accountSpecified
                      ? {
                          note: "Ask the user clearly whether to Auto-split or credit 100% to Personal spending, Savings, or Emergency funds using the buttons below.",
                        }
                      : {}),
                  })
                : JSON.stringify({
                    ok: false,
                    error: "Parameters were incomplete or invalid; explain what is missing instead.",
                  }),
            });
          }

          if (actions.length > 0) {
            writeSseEvent(res, "actions", { actions });
          }

          const followUpMessages: SarvamAI.ChatCompletionRequestMessage[] = [
            ...baseMessages,
            {
              role: "assistant",
              ...(pass.text ? { content: pass.text } : {}),
              tool_calls: pass.toolCalls,
            },
            ...toolReplyMessages,
          ];

          if (!pass.text && !clientClosed) {
            try {
              const pass2 = await runStreamedCompletion(followUpMessages, null, true, emit);
              pass.text = pass2.text;
            } catch {
              if (actions.length > 0) {
                const summary = `Logged! Use the buttons below to choose an account or Undo.`;
                emit(summary);
                pass.text = summary;
              }
            }
          }
        }

        // Resilience fallback: if "low" reasoning returned empty text, retry swiftly with reasoning off
        if (!pass.text && client && reasoningEffort === "low" && !clientClosed) {
          const fallbackPass = await runStreamedCompletion(baseMessages, null, false, emit);
          pass.text = fallbackPass.text;
        }

        // If Sarvam is unconfigured or returned nothing, try Google Gemini backup in SSE mode
        if (!stripThinkAndFences(pass.text) && actions.length === 0 && geminiReady && !clientClosed) {
          try {
            const backup = await generateCoachBackupWithGemini(
              baseMessages.map((m) => ({
                role: m.role as "system" | "user" | "assistant",
                content: typeof m.content === "string" ? m.content : "",
              })),
              question,
              snapshot
            );
            if (backup.actions.length > 0) {
              actions.push(...backup.actions);
              writeSseEvent(res, "actions", { actions });
            }
            if (backup.reply) {
              emit(backup.reply);
              pass.text = backup.reply;
            }
            if (backup.reply || backup.actions.length > 0) {
              usedProvider = "gemini";
              usedModel = getGeminiModel();
            }
          } catch (backupErr) {
            console.error("Gemini backup coach stream failed:", backupErr instanceof Error ? backupErr.name : "unknown");
          }
        }

        const finalReply = stripThinkAndFences(pass.text);
        if (!finalReply && actions.length === 0) {
          writeSseEvent(res, "error", {
            error: "No response returned from the AI coach. Please retry.",
          });
          res.end();
          return;
        }

        writeSseEvent(res, "done", {
          reply: finalReply || "Here is a ready-to-confirm action card based on your request.",
          actions,
          provider: usedProvider,
          model: usedModel,
          language,
        });
        res.end();
      } catch (err) {
        console.error(
          "Sarvam coach stream error:",
          (err as { statusCode?: number })?.statusCode ?? "",
          err instanceof Error ? err.name : "unknown"
        );
        if (geminiReady && !clientClosed) {
          try {
            const backup = await generateCoachBackupWithGemini(
              baseMessages.map((m) => ({
                role: m.role as "system" | "user" | "assistant",
                content: typeof m.content === "string" ? m.content : "",
              })),
              question,
              snapshot
            );
            if (backup.actions.length > 0) {
              writeSseEvent(res, "actions", { actions: backup.actions });
            }
            if (backup.reply) {
              writeSseEvent(res, "delta", { text: backup.reply });
            }
            if (backup.reply || backup.actions.length > 0) {
              writeSseEvent(res, "done", {
                reply: backup.reply || "Here is a ready-to-confirm action card based on your request.",
                actions: backup.actions,
                provider: "gemini",
                model: getGeminiModel(),
                language,
              });
              res.end();
              return;
            }
          } catch (backupErr) {
            console.error("Gemini backup coach fallback failed:", backupErr instanceof Error ? backupErr.name : "unknown");
          }
        }
        const { message } = formatAiError(err);
        writeSseEvent(res, "error", { error: message });
        res.end();
      }
      return;
    }

    // Non-streaming JSON mode (kept for backward compatibility)
    try {
      const actions: CoachAction[] = [];
      let reply = "";
      let usedProvider: "sarvam" | "gemini" = "sarvam";
      let usedModel: string = SARVAM_MODEL;

      if (client) {
        const response = await client.chat.completions({
          model: SARVAM_MODEL,
          reasoning_effort: reasoningEffort as unknown as "low",
          max_tokens: maxTokens,
          tools: COACH_TOOLS,
          tool_choice: "auto",
          messages: baseMessages,
        });

        const explicitTxIntent = detectExplicitTransactionIntent(question);
        const msg = response.choices?.[0]?.message;
        let toolCalls = msg?.tool_calls ?? [];
        reply = stripThinkAndFences(msg?.content ?? "");

        if (toolCalls.length === 0 && (explicitTxIntent || looksLikeHallucinatedAction(reply))) {
          try {
            const rescue = await client.chat.completions({
              model: SARVAM_MODEL,
              reasoning_effort: "low",
              max_tokens: 512,
              tools: COACH_TOOLS,
              tool_choice: (explicitTxIntent
                ? { type: "function", function: { name: "propose_transaction" } }
                : "required") as unknown as "auto",
              messages: [
                ...baseMessages,
                {
                  role: "user",
                  content:
                    "Execute the exact PAUSE tool call (`propose_transaction`, `update_transaction`, or `delete_transaction`) for this request now.",
                },
              ],
            });
            toolCalls = rescue.choices?.[0]?.message?.tool_calls ?? [];
          } catch {
            // ignore
          }
        }

        if (toolCalls.length > 0) {
          const toolMsgs: SarvamAI.ChatCompletionRequestToolMessage[] = [];
          for (const tc of toolCalls.slice(0, 3)) {
            const act = buildActionFromToolCall(tc.function.name, tc.function.arguments, snapshot);
            if (act) actions.push(act);
            const autoApplied =
              act?.kind === "add_transaction" || act?.kind === "update_transaction";
            toolMsgs.push({
              role: "tool",
              tool_call_id: tc.id,
              content: act
                ? JSON.stringify({
                    ok: true,
                    status: autoApplied
                      ? "applied_automatically_in_app_with_undo_and_account_switcher"
                      : "proposed_for_user_confirmation",
                    label: act.label,
                  })
                : JSON.stringify({ ok: false, error: "Invalid parameters" }),
            });
          }
          if (!reply) {
            try {
              const followUp = await client.chat.completions({
                model: SARVAM_MODEL,
                reasoning_effort: null as unknown as "low",
                max_tokens: 1536,
                tools: COACH_TOOLS,
                tool_choice: "auto",
                messages: [
                  ...baseMessages,
                  {
                    role: "assistant",
                    tool_calls: toolCalls,
                  },
                  ...toolMsgs,
                ],
              });
              reply = stripThinkAndFences(followUp.choices?.[0]?.message?.content ?? "");
            } catch {
              if (actions.length > 0) {
                reply = "Prepared your action card below — click **Confirm** to save it to PAUSE.";
              }
            }
          }
        }
      } else if (geminiReady) {
        const backup = await generateCoachBackupWithGemini(
          baseMessages.map((m) => ({
            role: m.role as "system" | "user" | "assistant",
            content: typeof m.content === "string" ? m.content : "",
          })),
          question,
          snapshot
        );
        reply = backup.reply;
        actions.push(...backup.actions);
        usedProvider = "gemini";
        usedModel = getGeminiModel();
      }

      if (!reply && actions.length === 0) {
        res.status(502).json({ error: "No response returned from the AI coach. Please retry." });
        return;
      }

      res.json({
        reply: reply || "Here is a ready-to-confirm action card based on your request.",
        actions,
        provider: usedProvider,
        model: usedModel,
        language,
      });
    } catch (err) {
      console.error(
        "Sarvam coach error:",
        (err as { statusCode?: number })?.statusCode ?? "",
        err instanceof Error ? err.name : "unknown"
      );
      if (geminiReady) {
        try {
          const backup = await generateCoachBackupWithGemini(
            baseMessages.map((m) => ({
              role: m.role as "system" | "user" | "assistant",
              content: typeof m.content === "string" ? m.content : "",
            })),
            question,
            snapshot
          );
          if (backup.reply || backup.actions.length > 0) {
            res.json({
              reply: backup.reply || "Here is a ready-to-confirm action card based on your request.",
              actions: backup.actions,
              provider: "gemini",
              model: getGeminiModel(),
              language,
            });
            return;
          }
        } catch (backupErr) {
          console.error("Gemini backup coach error:", backupErr instanceof Error ? backupErr.name : "unknown");
        }
      }
      const { status, message } = formatAiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Before You Buy & Sarvam Prism Decision-Probability Engine (/api/pause-decision + /api/before-you-buy)
  const handlePauseDecision = async (req: express.Request, res: express.Response) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const item = typeof req.body?.item === "string" ? req.body.item.trim() : "";
    const price = Number(req.body?.price);
    const essential = Boolean(req.body?.essential);
    const language = normalizeAppLanguage(req.body?.language);
    const demoMode = req.body?.demoMode === true;

    if (!snapshot) {
      res.status(400).json({ error: "Missing financial snapshot." });
      return;
    }
    if (!item || item.length > 140) {
      res.status(400).json({ error: "Enter a short item name (1 to 140 characters)." });
      return;
    }
    if (!Number.isFinite(price) || price <= 0 || price > 100_000_000) {
      res.status(400).json({ error: "Enter a valid price greater than zero." });
      return;
    }

    const math = evaluatePurchaseMath(snapshot, price, essential);
    const money = (n: number) => formatMoney(n, snapshot.currency);

    const localReply = buildPurchaseReply(snapshot, price, essential);
    const baseline = computePauseDecisionBaseline(snapshot, price, essential);
    const verdictLabel = localReply.headline;
    const fallbackHeadline = localReply.headline;
    const fallbackExplanation = localReply.explanation;
    const fallbackPlan = localReply.savingsPlan;
    const impactNote = localReply.impactNote;

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();

    if (demoMode) {
      res.json({
        ...localReply,
        item,
        probabilities: baseline.probabilities,
        goalImpact: baseline.goalImpact,
        nudge: baseline.nudge,
        source: "demo",
        model: "demo-preview",
        language,
      } satisfies BeforeYouBuyResult);
      return;
    }

    if (!client && !geminiReady) {
      res.json({
        ...localReply,
        item,
        probabilities: baseline.probabilities,
        goalImpact: baseline.goalImpact,
        nudge: baseline.nudge,
        source: "local",
        model: "pause-math",
        language,
      } satisfies BeforeYouBuyResult);
      return;
    }

    const langInstruction = buildLanguageSystemInstruction(language);
    const buyMessages: SarvamAI.ChatCompletionRequestMessage[] = [
      {
        role: "system",
        content: [
          "You are PAUSE's Before You Buy advisor.",
          "Use ONLY the exact calculated numbers supplied.",
          "Never invent transactions or change the verdict.",
          "Be calm, direct, practical, and encouraging.",
          langInstruction,
          'Return ONLY a JSON object with keys: "headline" (3-6 word verdict headline), "explanation" (2 concise sentences explaining why using the exact figures), "savingsPlan" (1-2 practical sentences on saving for it without hurting Savings or Emergency funds), "nudge" (1-2 warm spoken sentences ideal for voice nudge playback), "goalImpactSummary" (1 concise sentence summarizing impact on their goals), and "probabilities" ({ "buy": number, "pause": number, "cooler24h": number } summing to 100).',
        ].join(" "),
      },
      {
        role: "user",
        content: [
          `Item: ${item}`,
          `Price: ${money(price)} (${essential ? "Essential" : "Non-essential"})`,
          `Verdict (already computed): ${math.verdict} (${verdictLabel})`,
          `Days of daily allowance: ${math.daysOfAllowance}`,
          `Remaining personal budget after purchase: ${money(math.remainingPersonalAfter)}`,
          `Remaining personal spending balance after purchase: ${money(math.remainingBalanceAfter)}`,
          `Suggested savings plan: ${money(math.suggestedWeeklySave)}/week for ~${math.weeksToSave} weeks`,
          `Baseline goal impact: ${baseline.goalImpact.summary}`,
          "",
          "User financial snapshot:",
          summarizeSnapshotForPrompt(snapshot),
        ].join("\n"),
      },
    ];

    const buySchema: SarvamAI.ResponseFormat = {
      type: "json_schema",
      json_schema: {
        name: "pause_before_you_buy",
        strict: true,
        schema: {
          type: "object",
          properties: {
            headline: { type: "string" },
            explanation: { type: "string" },
            savingsPlan: { type: "string" },
            nudge: { type: "string" },
            goalImpactSummary: { type: "string" },
            probabilities: {
              type: "object",
              properties: {
                buy: { type: "number" },
                pause: { type: "number" },
                cooler24h: { type: "number" },
              },
              required: ["buy", "pause", "cooler24h"],
              additionalProperties: false,
            },
          },
          required: ["headline", "explanation", "savingsPlan", "nudge", "goalImpactSummary", "probabilities"],
          additionalProperties: false,
        },
      },
    };

    const toPurchaseResult = (
      raw: string,
      source: "sarvam" | "gemini",
      model: string,
      prismProbabilities?: { buy: number; pause: number; cooler24h: number } | null
    ): BeforeYouBuyResult => {
      const parsed = parseJsonValue<Record<string, unknown>>(raw, {});
      const llmProbabilities = extractDecisionProbabilities(
        (parsed.probabilities as Record<string, unknown> | undefined) ?? null,
        baseline.probabilities
      );
      const goalSummary =
        typeof parsed.goalImpactSummary === "string" && parsed.goalImpactSummary.trim()
          ? parsed.goalImpactSummary.trim().slice(0, 220)
          : baseline.goalImpact.summary;

      return {
        item,
        price,
        essential,
        verdict: math.verdict,
        headline:
          typeof parsed.headline === "string" && parsed.headline.trim()
            ? parsed.headline.trim().slice(0, 80)
            : fallbackHeadline,
        explanation:
          typeof parsed.explanation === "string" && parsed.explanation.trim()
            ? parsed.explanation.trim().slice(0, 320)
            : fallbackExplanation,
        savingsPlan:
          typeof parsed.savingsPlan === "string" && parsed.savingsPlan.trim()
            ? parsed.savingsPlan.trim().slice(0, 320)
            : fallbackPlan,
        nudge:
          typeof parsed.nudge === "string" && parsed.nudge.trim()
            ? parsed.nudge.trim().slice(0, 280)
            : baseline.nudge,
        probabilities: prismProbabilities ?? llmProbabilities,
        goalImpact: {
          ...baseline.goalImpact,
          summary: goalSummary,
        },
        suggestedWeeklySave: math.suggestedWeeklySave,
        weeksToSave: math.weeksToSave,
        daysOfAllowance: math.daysOfAllowance,
        remainingPersonalAfter: math.remainingPersonalAfter,
        remainingBalanceAfter: math.remainingBalanceAfter,
        impactNote,
        source,
        model,
        language,
      };
    };

    if (client) {
      try {
        const prismPromise = client.decisions
          .create({
            model: ACTIVE_SARVAM_PRISM_MODEL,
            state: [
              `Item: ${item}, Price: ${money(price)}, Essential: ${essential}`,
              `Computed verdict: ${math.verdict}, Days of allowance: ${math.daysOfAllowance}`,
              `Remaining personal after: ${money(math.remainingPersonalAfter)}, Remaining balance after: ${money(math.remainingBalanceAfter)}`,
              `Goal impact: ${baseline.goalImpact.summary}`,
              summarizeSnapshotForPrompt(snapshot),
            ].join("\n"),
            questions: {
              pause_decision: {
                type: "choice",
                instructions:
                  "Evaluate the best immediate purchase decision for this person right now based strictly on their budget and savings goals.",
                criteria: {
                  buy: "Buy now: comfortably fits personal budget without straining daily allowance or delaying savings goals.",
                  pause: "Pause and reconsider: borderline expense that consumes multiple days of allowance or slows a savings goal.",
                  cooler24h: "24-hour cooler: non-essential or budget-straining item best placed in a 24-hour cooling-off pause.",
                },
              },
            },
          })
          .then((prismRes) => {
            const ans = prismRes.answers?.pause_decision;
            if (ans && ans.type === "choice" && ans.probabilities) {
              return normalizeProbabilities(
                Number(ans.probabilities.buy ?? 0) * 100,
                Number(ans.probabilities.pause ?? 0) * 100,
                Number(ans.probabilities.cooler24h ?? 0) * 100
              );
            }
            return null;
          })
          .catch(() => null);

        const chatPromise = (async () => {
          try {
            return await client.chat.completions({
              model: SARVAM_MODEL,
              reasoning_effort: null as unknown as "low",
              max_tokens: 1024,
              response_format: buySchema,
              messages: buyMessages,
            });
          } catch (schemaErr) {
            const statusCode = (schemaErr as { statusCode?: number })?.statusCode;
            if (statusCode === 400 || statusCode === 422) {
              return await client.chat.completions({
                model: SARVAM_MODEL,
                reasoning_effort: null as unknown as "low",
                max_tokens: 1024,
                response_format: { type: "json_object" },
                messages: buyMessages,
              });
            }
            throw schemaErr;
          }
        })();

        const [prismProbabilities, response] = await Promise.all([prismPromise, chatPromise]);
        const raw = response.choices?.[0]?.message?.content ?? "{}";
        const modelLabel = prismProbabilities
          ? `${SARVAM_MODEL} + ${ACTIVE_SARVAM_PRISM_MODEL}`
          : SARVAM_MODEL;
        res.json(toPurchaseResult(raw, "sarvam", modelLabel, prismProbabilities));
        return;
      } catch (err) {
        console.error("Sarvam before-you-buy failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (geminiReady) {
      try {
        const geminiModel = getGeminiModel();
        const raw = await generateWithGemini(
          buyMessages.map((m) => ({
            role: m.role as "system" | "user" | "assistant",
            content: typeof m.content === "string" ? m.content : "",
          })),
          { maxOutputTokens: 1024, jsonMode: true }
        );
        res.json(toPurchaseResult(raw, "gemini", geminiModel));
        return;
      } catch (err) {
        console.error("Gemini backup before-you-buy failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    res.json({
      ...localReply,
      item,
      probabilities: baseline.probabilities,
      goalImpact: baseline.goalImpact,
      nudge: baseline.nudge,
      source: "local",
      model: "pause-math",
      language,
    } satisfies BeforeYouBuyResult);
  };

  app.post("/api/before-you-buy", handlePauseDecision);
  app.post("/api/pause-decision", handlePauseDecision);

  // 4. Sarvam STT (Saaras v4 & Sarvam Dictate — live clean dictation & long recordings up to 1 hour)
  app.post("/api/voice", async (req, res) => {
    const rawBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm";
    const baseMime = rawMime.split(";")[0].trim().toLowerCase();
    const filename = ALLOWED_AUDIO_MIMES[baseMime];
    const isLiveChunk = req.body?.liveChunk === true;
    const forceLongJob = req.body?.longRecording === true;
    const preferSaaras = req.body?.sttEngine === "saaras";
    const dictateLanguage = normalizeDictateLanguage(req.body?.languageCode);
    const saarasLanguage = normalizeSaarasLanguage(req.body?.languageCode);

    if (!filename) {
      res.status(400).json({ error: "Unsupported audio format." });
      return;
    }
    if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: "Missing or invalid audio recording." });
      return;
    }

    const audioBuffer = Buffer.from(rawBase64, "base64");
    if (audioBuffer.length === 0 || audioBuffer.length > MAX_VOICE_BYTES) {
      res.status(400).json({ error: "Audio recording must be under 18 MB." });
      return;
    }

    const client = getSarvamClient();
    if (!client) {
      res.status(503).json({ error: "SARVAM_API_KEY is not configured on the server." });
      return;
    }

    const dictateVocabulary = [
      { word: "PAUSE", description: "Personal budgeting app" },
      { word: "Personal spending", description: "PAUSE daily spending account" },
      { word: "Emergency fund", description: "PAUSE emergency reserve account" },
    ];

    try {
      // Explicit Saaras v4 STT path when requested on <= 4 MB segments
      if (preferSaaras && !forceLongJob && audioBuffer.length <= 4 * 1024 * 1024) {
        const sttRes = await client.speechToText.transcribe({
          file: {
            data: audioBuffer,
            filename,
            contentType: baseMime,
          },
          model: SARVAM_STT_MODEL,
          mode: "transcribe",
          language_code: saarasLanguage,
        });
        const transcript = typeof sttRes.transcript === "string" ? sttRes.transcript.trim() : "";
        if (!transcript) {
          if (isLiveChunk) {
            res.json({ transcript: "", silent: true, languageCode: null, model: SARVAM_STT_MODEL, provider: "sarvam" });
            return;
          }
          res.status(422).json({ error: "Could not detect speech in that recording. Please try again." });
          return;
        }
        res.json({
          transcript,
          languageCode: sttRes.language_code ?? null,
          model: SARVAM_STT_MODEL,
          mode: "saaras",
          provider: "sarvam",
        });
        return;
      }

      // Long recording path (> 9.5 MB or explicit long audio upload) uses Sarvam Dictate Jobs
      if (forceLongJob || audioBuffer.length > MAX_DICTATE_SYNC_BYTES) {
        const job = await client.dictate.jobs.create({
          file: {
            data: audioBuffer,
            filename,
            contentType: baseMime,
          },
          language_code: dictateLanguage,
          mode: "codemix",
          style: { preset: "clean" },
          vocabulary: dictateVocabulary,
        });

        let finalResult: SarvamAI.DictateJobResult | undefined;
        let lastErrorMsg = "";
        for (let attempt = 0; attempt < 36; attempt++) {
          await new Promise((r) => setTimeout(r, 2500));
          const status = await client.dictate.jobs.get(job.job_id);
          if (status.job_state === "Completed") {
            finalResult = status.result;
            break;
          }
          if (status.job_state === "Failed") {
            lastErrorMsg = status.error?.message || "Long recording transcription failed.";
            break;
          }
        }

        void client.dictate.jobs.delete(job.job_id).catch(() => {});

        if (lastErrorMsg) {
          res.status(422).json({ error: lastErrorMsg });
          return;
        }
        if (!finalResult) {
          res.status(504).json({ error: "Long recording is still processing. Try a shorter segment or retry." });
          return;
        }

        const transcript = (finalResult.text || finalResult.transcript || "").trim();
        if (!transcript) {
          res.status(422).json({ error: "Could not detect speech in that recording." });
          return;
        }

        res.json({
          transcript,
          rawTranscript: finalResult.transcript ?? transcript,
          languageCode: finalResult.language_code ?? null,
          model: finalResult.model ?? ACTIVE_SARVAM_DICTATE_MODEL,
          mode: "dictate-job",
          provider: "sarvam",
        });
        return;
      }

      // Interactive / live chunk dictation via Sarvam Dictate sync endpoint
      try {
        const result = await client.dictate.transcribe({
          file: {
            data: audioBuffer,
            filename,
            contentType: baseMime,
          },
          language_code: dictateLanguage,
          mode: "codemix",
          style: { preset: "clean" },
          vocabulary: dictateVocabulary,
        });

        const transcript = (result.text || result.transcript || "").trim();
        if (!transcript) {
          if (isLiveChunk) {
            res.json({ transcript: "", silent: true, languageCode: null, model: result.model, provider: "sarvam" });
            return;
          }
          res.status(422).json({ error: "Could not detect speech in that recording. Please try again." });
          return;
        }

        res.json({
          transcript,
          rawTranscript: result.transcript ?? transcript,
          languageCode: result.language_code ?? null,
          model: result.model ?? ACTIVE_SARVAM_DICTATE_MODEL,
          mode: "dictate",
          provider: "sarvam",
        });
        return;
      } catch (dictateErr) {
        // Fallback to Sarvam saaras:v4 if Dictate rejects a specific browser container/duration
        if (audioBuffer.length <= 4 * 1024 * 1024) {
          const fallback = await client.speechToText.transcribe({
            file: {
              data: audioBuffer,
              filename,
              contentType: baseMime,
            },
            model: SARVAM_STT_MODEL,
            mode: "transcribe",
            language_code: saarasLanguage,
          });
          const fallbackText = typeof fallback.transcript === "string" ? fallback.transcript.trim() : "";
          if (!fallbackText) {
            if (isLiveChunk) {
              res.json({ transcript: "", silent: true, languageCode: null, model: SARVAM_STT_MODEL, provider: "sarvam" });
              return;
            }
            res.status(422).json({ error: "Could not detect speech in that recording. Please try again." });
            return;
          }
          res.json({
            transcript: fallbackText,
            languageCode: fallback.language_code ?? null,
            model: SARVAM_STT_MODEL,
            mode: "saaras-fallback",
            provider: "sarvam",
          });
          return;
        }
        throw dictateErr;
      }
    } catch (err) {
      console.error(
        "Sarvam dictate error:",
        (err as { statusCode?: number })?.statusCode ?? "",
        err instanceof Error ? err.name : "unknown"
      );
      const { status, message } = formatAiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4b. Sarvam Bulbul Natural Text-to-Speech in Indian languages
  app.post("/api/tts", async (req, res) => {
    const rawText = typeof req.body?.text === "string" ? req.body.text : "";
    const cleanedText = cleanTextForSpeech(rawText, 2400);
    if (!cleanedText) {
      res.status(400).json({ error: "Enter text to speak aloud." });
      return;
    }

    const languageCode = normalizeTtsLanguage(req.body?.languageCode);
    const speaker = normalizeTtsSpeaker(req.body?.speaker);

    const client = getSarvamClient();
    if (!client) {
      res.status(503).json({ error: "SARVAM_API_KEY is not configured on the server." });
      return;
    }

    try {
      const response = await client.textToSpeech.convert({
        text: cleanedText,
        language_code: languageCode,
        speaker,
        model: ACTIVE_SARVAM_TTS_MODEL,
        enable_preprocessing: true,
        output_audio_codec: "mp3",
      });

      const audioBase64 = response.audios?.[0];
      if (!audioBase64) {
        res.status(502).json({ error: "No audio returned by Sarvam Bulbul. Please try again." });
        return;
      }

      res.json({
        audioBase64,
        mimeType: "audio/mpeg",
        languageCode,
        speaker,
        model: ACTIVE_SARVAM_TTS_MODEL,
        provider: "sarvam",
      });
    } catch (err) {
      console.error(
        "Sarvam Bulbul TTS error:",
        (err as { statusCode?: number })?.statusCode ?? "",
        err instanceof Error ? err.name : "unknown"
      );
      const { status, message } = formatAiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4c. Receipt scanner (Sarvam DocAI sarvam-vision-v1 primary + Gemini vision backup)
  app.post("/api/receipts/scan", async (req, res) => {
    const rawBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
    const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/jpeg";
    const baseMime = rawMime.split(";")[0].trim().toLowerCase();
    const mimeMeta = ALLOWED_IMAGE_MIMES[baseMime];
    const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
    const currency =
      typeof req.body?.currency === "string" && validCur.includes(req.body.currency)
        ? (req.body.currency as "MUR" | "USD" | "EUR" | "GBP" | "INR" | "ZAR")
        : "MUR";

    if (!mimeMeta) {
      res.status(400).json({ error: "Upload a JPG, PNG, or WebP receipt image." });
      return;
    }
    if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: "Missing or invalid receipt image." });
      return;
    }

    const imageBuffer = Buffer.from(rawBase64, "base64");
    if (imageBuffer.length === 0 || imageBuffer.length > MAX_RECEIPT_BYTES) {
      res.status(400).json({ error: "Receipt image must be under 7 MB." });
      return;
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();
    if (!client && !geminiReady) {
      res.status(503).json({ error: "AI is not configured on the server yet." });
      return;
    }

    const todayISO = new Date().toISOString().slice(0, 10);
    let lastError: unknown = null;

    if (client) {
      try {
        const job = await client.docAi.extract({
          file: [
            {
              data: imageBuffer,
              filename: mimeMeta.ext,
              contentType: mimeMeta.geminiMime,
            },
          ],
          schema: RECEIPT_DOCAI_SCHEMA,
          language: "en-IN",
          output_format: "json",
          mode: "basic",
          auto_orient: true,
          instructions: `Extract the store/merchant name, concise 2-6 word expense description, final grand total paid, date (YYYY-MM-DD, today is ${todayISO}), category, payment method, and brief item summary. Currency context is ${currency}.`,
        });

        let extractedResult: Record<string, unknown> | null = null;
        for (let attempt = 0; attempt < 22; attempt++) {
          await new Promise((r) => setTimeout(r, 900));
          const st = await client.docAi.getStatus(job.job_id);
          if (st.status === "completed" || st.status === "partially_completed") {
            const results = (await client.docAi.getResults(job.job_id, { format: "json" })) as {
              result?: Record<string, unknown>;
            };
            extractedResult = results?.result ?? null;
            break;
          }
          if (st.status === "failed" || st.status === "rejected") {
            break;
          }
        }

        const normalized = normalizeScannedReceipt(extractedResult, "sarvam", todayISO, currency);
        if (normalized && (normalized.amount > 0 || normalized.merchant !== "Receipt expense")) {
          res.json({ receipt: normalized });
          return;
        }
      } catch (err) {
        lastError = err;
        console.error(
          "Sarvam receipt scan error:",
          (err as { statusCode?: number })?.statusCode ?? "",
          err instanceof Error ? err.name : "unknown"
        );
      }
    }

    if (geminiReady) {
      try {
        const raw = await extractReceiptWithGemini(
          rawBase64,
          mimeMeta.geminiMime,
          EXPENSE_CATEGORIES,
          PAYMENT_METHODS
        );
        const normalized = normalizeScannedReceipt(raw, "gemini", todayISO, currency);
        if (normalized) {
          res.json({ receipt: normalized });
          return;
        }
      } catch (err) {
        lastError = err;
        console.error("Gemini receipt scan fallback error:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (lastError) {
      const { status, message } = formatAiError(lastError);
      res.status(status).json({ error: message });
      return;
    }

    res.status(422).json({
      error: "Could not clearly read a total or merchant from that photo. Try a sharper, well-lit photo.",
    });
  });

  // 5. Parse uploaded Excel/CSV rows into normalized PAUSE transactions using Sarvam AI
  app.post("/api/coach/parse-spreadsheet", async (req, res) => {
    const rawHeaders = req.body?.headers;
    const rawRows = req.body?.rows;
    const rawFileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim().slice(0, 80) : "spreadsheet";
    const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
    const currency =
      typeof req.body?.currency === "string" && validCur.includes(req.body.currency)
        ? req.body.currency
        : "MUR";

    if (!Array.isArray(rawHeaders) || !Array.isArray(rawRows) || rawRows.length === 0) {
      res.status(400).json({ error: "Missing spreadsheet headers or rows." });
      return;
    }

    const headers = rawHeaders.slice(0, 12).map((h) => String(h ?? "").trim().slice(0, 80));
    const rows = rawRows
      .slice(0, 60)
      .filter((r): r is unknown[] => Array.isArray(r))
      .map((r) => r.slice(0, 12).map((c) => String(c ?? "").trim().slice(0, 80)));

    if (rows.length === 0) {
      res.status(400).json({ error: "No valid rows found in spreadsheet." });
      return;
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();
    if (!client && !geminiReady) {
      res.status(503).json({ error: "AI is not configured on the server yet." });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const allCats = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES.filter((c) => c !== "Other")];

    const tableText = [
      `Headers: ${JSON.stringify(headers)}`,
      `Rows (${rows.length}):`,
      ...rows.map((r, i) => `${i + 1}. ${JSON.stringify(r)}`),
    ].join("\n");

    const schema: SarvamAI.ResponseFormat = {
      type: "json_schema",
      json_schema: {
        name: "pause_spreadsheet_import",
        strict: true,
        schema: {
          type: "object",
          properties: {
            transactions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  date: { type: "string" },
                  type: { type: "string", enum: ["income", "expense"] },
                  amount: { type: "number" },
                  description: { type: "string" },
                  category: { type: "string", enum: allCats },
                  paymentMethod: { type: "string", enum: ["Card", "Cash", "Bank transfer"] },
                },
                required: ["date", "type", "amount", "description", "category", "paymentMethod"],
                additionalProperties: false,
              },
            },
          },
          required: ["transactions"],
          additionalProperties: false,
        },
      },
    };

    const messages: SarvamAI.ChatCompletionRequestMessage[] = [
      {
        role: "system",
        content: [
          "You extract financial transactions from a user-uploaded Excel/CSV table into PAUSE.",
          `User currency is ${currency}. Today's date is ${today}.`,
          "Ignore summary/total/balance-only rows and blank rows.",
          "For every real transaction row, output positive numeric `amount`, `type` ('income' or 'expense'), `date` as YYYY-MM-DD (convert DD/MM/YYYY or similar accurately; default to today if missing), concise `description`, best matching `category` from the allowed enum, and `paymentMethod` ('Card', 'Cash', or 'Bank transfer').",
          'Return JSON {"transactions": [...]} only.',
        ].join(" "),
      },
      {
        role: "user",
        content: `File: ${rawFileName}\n\n${tableText}`,
      },
    ];

    const sanitizeParsedRows = (raw: string) => {
      const parsed = parseJsonValue<{ transactions?: unknown }>(raw, {});
      const rawList = Array.isArray(parsed?.transactions) ? parsed.transactions : [];
      return rawList
        .slice(0, 60)
        .map((entry) => {
          const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
          const type = item.type === "income" ? "income" : "expense";
          const amount = Number(item.amount);
          if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return null;
          const description = String(item.description ?? "").trim().slice(0, 120);
          if (!description) return null;
          const validCats = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
          const category = validCats.includes(item.category as TransactionCategory)
            ? (item.category as TransactionCategory)
            : "Other";
          const paymentMethod = PAYMENT_METHODS.includes(item.paymentMethod as PaymentMethod)
            ? (item.paymentMethod as PaymentMethod)
            : "Card";
          const dateStr =
            typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
              ? item.date
              : today;
          return {
            date: dateStr,
            type,
            amount: Math.round(amount * 100) / 100,
            description,
            category,
            paymentMethod,
            ...(type === "expense" ? { debitAccount: "personal" as const } : { skipAllocation: false }),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    };

    let lastError: unknown = null;
    if (client) {
      try {
        let response;
        try {
          response = await client.chat.completions({
            model: SARVAM_MODEL,
            reasoning_effort: null as unknown as "low",
            max_tokens: 4096,
            response_format: schema,
            messages,
          });
        } catch (schemaErr) {
          const statusCode = (schemaErr as { statusCode?: number })?.statusCode;
          if (statusCode === 400 || statusCode === 422) {
            response = await client.chat.completions({
              model: SARVAM_MODEL,
              reasoning_effort: null as unknown as "low",
              max_tokens: 4096,
              response_format: { type: "json_object" },
              messages,
            });
          } else {
            throw schemaErr;
          }
        }
        const transactions = sanitizeParsedRows(response.choices?.[0]?.message?.content ?? "{}");
        res.json({ transactions });
        return;
      } catch (err) {
        lastError = err;
        console.error(
          "Sarvam spreadsheet parse error:",
          (err as { statusCode?: number })?.statusCode ?? "",
          err instanceof Error ? err.name : "unknown"
        );
      }
    }

    if (geminiReady) {
      try {
        const raw = await generateWithGemini(
          messages.map((m) => ({
            role: m.role as "system" | "user" | "assistant",
            content: typeof m.content === "string" ? m.content : "",
          })),
          { maxOutputTokens: 4096, jsonMode: true }
        );
        const transactions = sanitizeParsedRows(raw);
        res.json({ transactions });
        return;
      } catch (err) {
        lastError = err;
        console.error("Gemini backup spreadsheet parse error:", err instanceof Error ? err.name : "unknown");
      }
    }

    const { status, message } = formatAiError(lastError ?? new Error("Spreadsheet parsing failed"));
    res.status(status).json({ error: message });
  });

  // 8. Mayura / Sarvam Translate — Quick Translate, Auto-Detect & Transliterate
  app.post("/api/translate", async (req, res) => {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const targetLanguage = normalizeAppLanguage(req.body?.targetLanguage);
    const mode = req.body?.mode === "transliterate" ? "transliterate" : "translate";
    const demoMode = Boolean(req.body?.demoMode);

    if (!rawText) {
      res.status(400).json({ error: "Provide text to translate." });
      return;
    }
    const input = rawText.slice(0, 1200);
    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();

    if (demoMode || (!client && !geminiReady)) {
      const targetMeta = APP_LANGUAGES.find((l) => l.code === targetLanguage) ?? APP_LANGUAGES[0];
      res.json({
        translatedText:
          mode === "transliterate"
            ? `[${targetMeta.nativeLabel} script preview] ${input}`
            : `[${targetMeta.label} preview] ${input}`,
        detectedLanguage: "auto",
        targetLanguage,
        mode,
        provider: "demo",
        model: SARVAM_TRANSLATE_MODEL,
      });
      return;
    }

    if (client) {
      try {
        let detectedLanguage = "en-IN";
        try {
          const idRes = await client.text.identifyLanguage({ input: input.slice(0, 500) });
          if (idRes.language_code) {
            detectedLanguage = normalizeAppLanguage(idRes.language_code);
          }
        } catch {
          detectedLanguage = "en-IN";
        }

        const safeTarget = (targetLanguage === "od-IN" ? "od-IN" : targetLanguage) as SarvamAI.TranslateTargetLanguage;
        const safeSource = (detectedLanguage === "od-IN" ? "od-IN" : detectedLanguage) as SarvamAI.TranslateSourceLanguage;

        if (mode === "transliterate") {
          const tr = await client.text.transliterate({
            input,
            source_language_code: safeSource as SarvamAI.TransliterateSourceLanguage,
            target_language_code: safeTarget as SarvamAI.TranslatiterateTargetLanguage,
            spoken_form: false,
          });
          res.json({
            translatedText: (tr.transliterated_text || input).trim(),
            detectedLanguage,
            targetLanguage,
            mode: "transliterate",
            provider: "sarvam",
            model: SARVAM_TRANSLATE_MODEL,
          });
          return;
        }

        const result = await client.text.translate({
          input,
          source_language_code: "auto" as SarvamAI.TranslateSourceLanguage,
          target_language_code: safeTarget,
          model: "mayura:v1",
          mode: "modern-colloquial",
          numerals_format: "international",
        });

        res.json({
          translatedText: (result.translated_text || input).trim(),
          detectedLanguage: result.source_language_code || detectedLanguage,
          targetLanguage,
          mode: "translate",
          provider: "sarvam",
          model: SARVAM_TRANSLATE_MODEL,
        });
        return;
      } catch (err) {
        console.error("Sarvam Translate failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (geminiReady) {
      try {
        const targetMeta = APP_LANGUAGES.find((l) => l.code === targetLanguage) ?? APP_LANGUAGES[0];
        const prompt =
          mode === "transliterate"
            ? `Transliterate the following text into ${targetMeta.promptName} script preserving pronunciation. Return ONLY the transliterated text.`
            : `Translate the following text accurately into ${targetMeta.promptName}. Keep numbers and currency symbols intact. Return ONLY the translation.`;
        const translatedText = stripThinkAndFences(
          await generateWithGemini(
            [
              { role: "system", content: prompt },
              { role: "user", content: input },
            ],
            { maxOutputTokens: 512 }
          )
        );
        res.json({
          translatedText: translatedText || input,
          detectedLanguage: "auto",
          targetLanguage,
          mode,
          provider: "gemini",
          model: getGeminiModel(),
        });
        return;
      } catch {
        // fall through to clean local fallback
      }
    }

    res.status(502).json({ error: "Translation is temporarily unavailable. Please retry." });
  });

  // 9. Document AI (Sarvam Vision) — Parse receipt images AND PDF statements for review (never auto-saves)
  app.post("/api/document-parse", async (req, res) => {
    const rawBase64 = typeof req.body?.fileBase64 === "string" ? req.body.fileBase64.trim() : "";
    const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/jpeg";
    const baseMime = rawMime.split(";")[0].trim().toLowerCase();
    const demoMode = Boolean(req.body?.demoMode);
    const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
    const currency =
      typeof req.body?.currency === "string" && validCur.includes(req.body.currency)
        ? (req.body.currency as "MUR" | "USD" | "EUR" | "GBP" | "INR" | "ZAR")
        : "MUR";

    const docMimes: Record<string, { ext: string; geminiMime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf" }> = {
      ...ALLOWED_IMAGE_MIMES,
      "application/pdf": { ext: "statement.pdf", geminiMime: "application/pdf" },
    };
    const mimeMeta = docMimes[baseMime];
    if (!mimeMeta) {
      res.status(400).json({ error: "Upload a JPG, PNG, WebP receipt image or PDF statement." });
      return;
    }

    const todayISO = new Date().toISOString().slice(0, 10);
    if (demoMode) {
      res.json({
        document: {
          merchant: mimeMeta.geminiMime === "application/pdf" ? "Sample Bank Statement" : "Sample Supermarket",
          description: mimeMeta.geminiMime === "application/pdf" ? "Statement grocery entry" : "Groceries & essentials",
          amount: mimeMeta.geminiMime === "application/pdf" ? 1450 : 680,
          date: todayISO,
          category: "Food",
          paymentMethod: mimeMeta.geminiMime === "application/pdf" ? "Bank transfer" : "Card",
          itemsSummary: "Sample preview extracted values — review before saving.",
          source: "sarvam",
        },
        provider: "demo",
        model: "sarvam-vision",
      });
      return;
    }

    if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: "Missing or invalid document payload." });
      return;
    }
    const fileBuffer = Buffer.from(rawBase64, "base64");
    if (fileBuffer.length === 0 || fileBuffer.length > MAX_RECEIPT_BYTES) {
      res.status(400).json({ error: "File must be under 7 MB." });
      return;
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();
    if (!client && !geminiReady) {
      res.status(503).json({ error: "Document AI is not configured yet. Enable Demo Preview to test." });
      return;
    }

    let lastError: unknown = null;
    if (client) {
      try {
        const job = await client.docAi.extract({
          file: [
            {
              data: fileBuffer,
              filename: mimeMeta.ext,
              contentType: mimeMeta.geminiMime,
            },
          ],
          schema: RECEIPT_DOCAI_SCHEMA,
          language: "en-IN",
          output_format: "json",
          mode: "basic",
          auto_orient: true,
          instructions: `Extract the main merchant/store name, concise 2-6 word expense description, final total amount paid, date (YYYY-MM-DD, today is ${todayISO}), category, payment method, and brief summary. If this is a PDF bank/card statement, extract the largest or most recent debit expense entry. Currency context is ${currency}.`,
        });

        let extractedResult: Record<string, unknown> | null = null;
        for (let attempt = 0; attempt < 22; attempt++) {
          await new Promise((r) => setTimeout(r, 900));
          const st = await client.docAi.getStatus(job.job_id);
          if (st.status === "completed" || st.status === "partially_completed") {
            const results = (await client.docAi.getResults(job.job_id, { format: "json" })) as {
              result?: Record<string, unknown>;
            };
            extractedResult = results?.result ?? null;
            break;
          }
          if (st.status === "failed" || st.status === "rejected") {
            break;
          }
        }

        if (extractedResult) {
          const doc = normalizeScannedReceipt(extractedResult, "sarvam", todayISO, currency);
          if (doc) {
            res.json({ document: doc, provider: "sarvam", model: "sarvam-vision" });
            return;
          }
        }
      } catch (err) {
        lastError = err;
        console.error("Sarvam DocAI parse failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (geminiReady) {
      try {
        const raw = await extractReceiptWithGemini(
          rawBase64,
          mimeMeta.geminiMime,
          EXPENSE_CATEGORIES,
          PAYMENT_METHODS
        );
        const doc = normalizeScannedReceipt(raw, "gemini", todayISO, currency);
        if (doc) {
          res.json({ document: doc, provider: "gemini", model: getGeminiModel() });
          return;
        }
      } catch (err) {
        lastError = err;
        console.error("Gemini document parse fallback failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    const { status, message } = formatAiError(lastError ?? new Error("Document parsing failed"));
    res.status(status).json({ error: message });
  });

  // 10. Voice Agents — Live Pause Intervention conversational turn (Sarvam 105B + Bulbul v3)
  app.post("/api/voice-agent/turn", async (req, res) => {
    const item = typeof req.body?.item === "string" ? req.body.item.trim().slice(0, 120) : "this item";
    const price = Number(req.body?.price);
    const essential = Boolean(req.body?.essential);
    const language = normalizeAppLanguage(req.body?.language);
    const speaker = normalizeTtsSpeaker(req.body?.speaker);
    const demoMode = Boolean(req.body?.demoMode);
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const userMessage = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 500) : "";
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (!snapshot || !Number.isFinite(price) || price <= 0) {
      res.status(400).json({ error: "Provide a valid purchase item, price, and snapshot." });
      return;
    }

    const baseline = computePauseDecisionBaseline(snapshot, price, essential);
    const money = (n: number) => formatMoney(n, snapshot.currency);

    async function synthesizeSafe(text: string, client: SarvamAIClient | null) {
      if (!client) return null;
      try {
        const ttsRes = await client.textToSpeech.convert({
          text: cleanTextForSpeech(text, 700),
          language_code: normalizeTtsLanguage(language),
          speaker,
          model: ACTIVE_SARVAM_TTS_MODEL,
          enable_preprocessing: true,
          output_audio_codec: "wav",
        });
        const first = ttsRes.audios?.[0];
        return typeof first === "string" && first.length > 0 ? first : null;
      } catch {
        return null;
      }
    }

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();

    if (demoMode || (!client && !geminiReady)) {
      const reply = userMessage
        ? `I hear you! For "${item}" (${money(price)}), waiting 24 hours protects ${baseline.goalImpact.summary} Want to park it in your cooler or skip and save ${money(price)} today?`
        : `Hey, let's take a quick pause on "${item}" (${money(price)}). ${baseline.goalImpact.summary} Tell me honestly—do you need this today, or can it wait 24 hours?`;
      res.json({
        reply,
        audioBase64: null,
        mimeType: "audio/wav",
        language,
        provider: "demo",
        model: `${SARVAM_MODEL} + ${ACTIVE_SARVAM_TTS_MODEL}`,
        recommendedAction: baseline.probabilities.buy >= 55 ? "buy" : "wait24h",
      });
      return;
    }

    const systemPrompt = [
      `You are PAUSE Voice Intervention Agent, a calm, empathetic, concise voice coach talking someone through a live purchase check.`,
      `Keep every reply strictly under 2-3 short spoken sentences (no markdown, no bullet points, no emojis).`,
      `Purchase: "${item}" for ${money(price)} (${essential ? "essential" : "non-essential"}).`,
      `Math context: remaining personal budget after purchase ${money(snapshot.budget.personal - snapshot.actualByBucket.personal - price)}, goal impact: ${baseline.goalImpact.summary}, probabilities buy=${baseline.probabilities.buy}% / pause=${baseline.probabilities.pause}% / 24h cooler=${baseline.probabilities.cooler24h}%.`,
      buildLanguageSystemInstruction(language),
    ].join(" ");

    const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
      { role: "system", content: systemPrompt },
      ...historyRaw
        .filter((m: unknown) => m && typeof m === "object")
        .map((m: { role?: unknown; text?: unknown }) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: typeof m.text === "string" ? m.text.slice(0, 400) : "",
        }))
        .filter((m: { content: string }) => m.content.length > 0),
      {
        role: "user",
        content: userMessage || `Help me decide right now whether I should buy "${item}" for ${money(price)}.`,
      },
    ];

    let reply = "";
    let provider: "sarvam" | "gemini" = "sarvam";
    let model: string = ACTIVE_SARVAM_VOICE_AGENT_MODEL;

    if (client) {
      try {
        const completion = await client.chat.completions({
          model: ACTIVE_SARVAM_VOICE_AGENT_MODEL,
          messages,
          max_tokens: 220,
          temperature: 0.45,
        });
        reply = stripThinkAndFences(completion.choices?.[0]?.message?.content ?? "");
      } catch (err) {
        console.error("Voice agent conversations model failed, retrying sarvam-105b:", err instanceof Error ? err.name : "unknown");
        try {
          const fallback = await client.chat.completions({
            model: SARVAM_MODEL,
            messages,
            max_tokens: 220,
            temperature: 0.45,
          });
          reply = stripThinkAndFences(fallback.choices?.[0]?.message?.content ?? "");
          model = SARVAM_MODEL;
        } catch (fallbackErr) {
          console.error("Voice agent Sarvam fallback failed:", fallbackErr instanceof Error ? fallbackErr.name : "unknown");
        }
      }
    }

    if (!reply && geminiReady) {
      try {
        reply = stripThinkAndFences(await generateWithGemini(messages, { maxOutputTokens: 220 }));
        provider = "gemini";
        model = getGeminiModel();
      } catch {
        // fallback below
      }
    }

    if (!reply) {
      reply = `Let's pause on "${item}" (${money(price)}). ${baseline.nudge}`;
    }

    const audioBase64 = await synthesizeSafe(reply, client);
    res.json({
      reply,
      audioBase64,
      mimeType: "audio/wav",
      language,
      provider,
      model: audioBase64 ? `${model} + ${ACTIVE_SARVAM_TTS_MODEL}` : model,
      recommendedAction:
        baseline.probabilities.buy >= 60
          ? "buy"
          : baseline.probabilities.cooler24h >= 40
            ? "wait24h"
            : "skip",
    });
  });

  // 11a. Content Studio — List saved Instant Voice Cloning voices from Sarvam workspace
  app.get("/api/content-studio/voices", async (_req, res) => {
    const client = getSarvamClient();
    if (!client) {
      res.json({ voices: [], configured: false });
      return;
    }
    try {
      const list = await client.voiceCloning.listVoices({ limit: 20 });
      const items = Array.isArray(list?.data?.voices) ? list.data.voices : [];
      const voices = items
        .map((v) => ({
          id: String(v.id ?? "").trim(),
          name: String(v.name ?? "Cloned voice").slice(0, 60),
          language: typeof v.language === "string" ? v.language : undefined,
        }))
        .filter((v) => v.id.length > 0);
      res.json({ voices, configured: true });
    } catch {
      res.json({ voices: [], configured: true });
    }
  });

  // 11b. Content Studio — Generate localized motivational audio reminder for 24-Hour Cooler items
  app.post("/api/content-studio/cooler-nudge", async (req, res) => {
    const item = typeof req.body?.item === "string" ? req.body.item.trim().slice(0, 120) : "your item";
    const price = Number(req.body?.price);
    const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
    const currency =
      typeof req.body?.currency === "string" && validCur.includes(req.body.currency)
        ? (req.body.currency as "MUR" | "USD" | "EUR" | "GBP" | "INR" | "ZAR")
        : "MUR";
    const language = normalizeAppLanguage(req.body?.language);
    const speaker = normalizeTtsSpeaker(req.body?.speaker);
    const clonedVoiceId =
      typeof req.body?.clonedVoiceId === "string" && /^svc-[a-z0-9-]+$/i.test(req.body.clonedVoiceId.trim())
        ? req.body.clonedVoiceId.trim()
        : null;
    const demoMode = Boolean(req.body?.demoMode);

    if (!Number.isFinite(price) || price <= 0) {
      res.status(400).json({ error: "Provide a valid item price." });
      return;
    }

    const fallbackScript = buildDemoCoolerScript(item, price, currency, language);
    const client = getSarvamClient();

    if (demoMode || !client) {
      res.json({
        script: fallbackScript,
        audioBase64: null,
        mimeType: "audio/wav",
        language,
        speaker,
        voiceSource: "bulbul",
        provider: demoMode ? "demo" : "local",
        model: `${SARVAM_MODEL} + ${ACTIVE_SARVAM_TTS_MODEL}`,
      });
      return;
    }

    let script = fallbackScript;
    try {
      const completion = await client.chat.completions({
        model: SARVAM_MODEL,
        messages: [
          {
            role: "system",
            content: `Write a warm, punchy 2-sentence motivational audio reminder clip for someone cooling off on an impulse purchase ("${item}", ${formatMoney(price, currency)}) in their 24-hour waiting queue. Plain spoken prose only, no markdown or emojis. ${buildLanguageSystemInstruction(language)}`,
          },
          { role: "user", content: "Create the cooling-off reminder voiceover script." },
        ],
        max_tokens: 180,
        temperature: 0.6,
      });
      const candidate = stripThinkAndFences(completion.choices?.[0]?.message?.content ?? "");
      if (candidate.length >= 12) script = candidate;
    } catch {
      // keep localized fallback script
    }

    let audioBase64: string | null = null;
    let voiceSource: "voice-cloning" | "bulbul" = "bulbul";
    let usedAudioModel: string = ACTIVE_SARVAM_TTS_MODEL ?? SARVAM_TTS_MODEL;

    // Real Content Studio Instant Voice Cloning path when user selects a saved cloned voice
    if (clonedVoiceId) {
      try {
        const cloneRes = await client.voiceCloning.convert({
          voice_id: clonedVoiceId,
          text: cleanTextForSpeech(script, 650),
          language_code: normalizeVoiceCloningLanguage(language),
          output_audio_codec: "wav",
        });
        const cloned = cloneRes.audio_b64 || cloneRes.audio;
        if (typeof cloned === "string" && cloned.length > 0) {
          audioBase64 = cloned;
          voiceSource = "voice-cloning";
          usedAudioModel = "voice-cloning";
        }
      } catch (err) {
        console.error("Content Studio voice cloning failed, falling back to Bulbul:", err instanceof Error ? err.name : "unknown");
      }
    }

    if (!audioBase64) {
      try {
        const ttsRes = await client.textToSpeech.convert({
          text: cleanTextForSpeech(script, 650),
          language_code: normalizeTtsLanguage(language),
          speaker,
          model: ACTIVE_SARVAM_TTS_MODEL,
          enable_preprocessing: true,
          output_audio_codec: "wav",
        });
        const first = ttsRes.audios?.[0];
        if (typeof first === "string" && first.length > 0) {
          audioBase64 = first;
          voiceSource = "bulbul";
          usedAudioModel = ACTIVE_SARVAM_TTS_MODEL ?? SARVAM_TTS_MODEL;
        }
      } catch (err) {
        console.error("Content Studio TTS failed:", err instanceof Error ? err.name : "unknown");
      }
    }

    res.json({
      script,
      audioBase64,
      mimeType: "audio/wav",
      language,
      speaker: voiceSource === "voice-cloning" ? "Cloned voice" : speaker,
      voiceSource,
      provider: "sarvam",
      model: `${SARVAM_MODEL} + ${usedAudioModel}`,
    });
  });

  // 12. Cowork — Weekly Savings Agent multi-step review & one-click action checklist
  app.post("/api/cowork/checkup", async (req, res) => {
    const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
    const currency =
      typeof req.body?.currency === "string" && validCur.includes(req.body.currency)
        ? (req.body.currency as "MUR" | "USD" | "EUR" | "GBP" | "INR" | "ZAR")
        : "MUR";
    const language = normalizeAppLanguage(req.body?.language);
    const demoMode = Boolean(req.body?.demoMode);

    const subscriptions = Array.isArray(req.body?.subscriptions)
      ? req.body.subscriptions.slice(0, 30).map((s: Record<string, unknown>) => ({
          id: String(s?.id || ""),
          name: String(s?.name || "Subscription").slice(0, 60),
          monthlyCost: Math.max(0, Number(s?.monthlyCost) || 0),
          active: Boolean(s?.active),
          usageRating: String(s?.usageRating || "occasional"),
        }))
      : [];
    const goals = Array.isArray(req.body?.goals)
      ? req.body.goals.slice(0, 20).map((g: Record<string, unknown>) => ({
          id: String(g?.id || ""),
          name: String(g?.name || "Savings goal").slice(0, 60),
          currentAmount: Math.max(0, Number(g?.currentAmount) || 0),
          targetAmount: Math.max(0, Number(g?.targetAmount) || 0),
        }))
      : [];

    const baseline = buildCoworkCheckupBaseline({
      currency,
      streakDays: Math.max(0, Number(req.body?.streakDays) || 0),
      skippedSavingsTotal: Math.max(0, Number(req.body?.skippedSavingsTotal) || 0),
      skippedCount: Math.max(0, Number(req.body?.skippedCount) || 0),
      remainingDailyAllowance: Number(req.body?.remainingDailyAllowance) || 0,
      personalBalance: Number(req.body?.personalBalance) || 0,
      waitingCount: Math.max(0, Number(req.body?.waitingCount) || 0),
      subscriptions,
      goals,
    });

    const client = getSarvamClient();
    const geminiReady = isGeminiConfigured();

    if (demoMode || (!client && !geminiReady)) {
      res.json({
        ...baseline,
        provider: demoMode ? "demo" : "local",
        model: `${SARVAM_MODEL} + ${ACTIVE_SARVAM_PRISM_MODEL}`,
      });
      return;
    }

    const requestedTfModel = normalizeTokenFactoryModel(
      req.body?.tokenFactoryModel ?? ACTIVE_SARVAM_TOKEN_FACTORY_MODEL
    );

    let summary = baseline.summary;
    let provider: "sarvam" | "gemini" = "sarvam";
    let model: string = `token-factory:${requestedTfModel}`;

    const prompt = [
      `Summarize this weekly personal savings checkup in 2 crisp, encouraging sentences. No markdown or bullets.`,
      `Audit findings: ${baseline.steps.map((s) => `${s.label}: ${s.detail}`).join(" | ")}`,
      `Potential monthly savings: ${formatMoney(baseline.potentialMonthlySavings, currency)}.`,
      buildLanguageSystemInstruction(language),
    ].join(" ");

    if (client) {
      let gotSarvam = false;
      // Primary: Sarvam Token Factory (/v2/chat/completions)
      try {
        const tfRes = await client.chat.completionsV2({
          model: requestedTfModel,
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: "Write the concise weekly agent summary." },
          ],
          max_tokens: 220,
          temperature: 0.4,
        });
        const content = tfRes.choices?.[0]?.message?.content;
        const candidate = stripThinkAndFences(typeof content === "string" ? content : "");
        if (candidate.length >= 16) {
          summary = candidate;
          model = `token-factory:${requestedTfModel}`;
          gotSarvam = true;
        }
      } catch (tfErr) {
        console.error("Token Factory V2 failed, retrying sarvam-105b:", tfErr instanceof Error ? tfErr.name : "unknown");
      }

      // Secondary Sarvam fallback: sarvam-105b
      if (!gotSarvam) {
        try {
          const completion = await client.chat.completions({
            model: SARVAM_MODEL,
            messages: [
              { role: "system", content: prompt },
              { role: "user", content: "Write the concise weekly agent summary." },
            ],
            max_tokens: 180,
            temperature: 0.4,
          });
          const candidate = stripThinkAndFences(completion.choices?.[0]?.message?.content ?? "");
          if (candidate.length >= 16) {
            summary = candidate;
            model = SARVAM_MODEL;
            gotSarvam = true;
          }
        } catch (err) {
          console.error("Cowork checkup Sarvam failed:", err instanceof Error ? err.name : "unknown");
        }
      }

      if (!gotSarvam && geminiReady) {
        try {
          const candidate = stripThinkAndFences(
            await generateWithGemini(
              [
                { role: "system", content: prompt },
                { role: "user", content: "Write the concise weekly agent summary." },
              ],
              { maxOutputTokens: 180 }
            )
          );
          if (candidate.length >= 16) {
            summary = candidate;
            provider = "gemini";
            model = getGeminiModel();
          }
        } catch {
          // keep deterministic baseline summary
        }
      }
    } else if (geminiReady) {
      try {
        const candidate = stripThinkAndFences(
          await generateWithGemini(
            [
              { role: "system", content: prompt },
              { role: "user", content: "Write the concise weekly agent summary." },
            ],
            { maxOutputTokens: 180 }
          )
        );
        if (candidate.length >= 16) {
          summary = candidate;
          provider = "gemini";
          model = getGeminiModel();
        }
      } catch {
        // keep deterministic baseline summary
      }
    }

    res.json({
      ...baseline,
      summary,
      provider,
      model: provider === "sarvam" ? `${model} + ${ACTIVE_SARVAM_PRISM_MODEL}` : model,
    });
  });

  // Never send internal paths or parser details back to the client on /api errors
  app.use("/api", (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status =
      typeof (err as { status?: unknown })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: "The request could not be read." });
      return;
    }
    console.error("API error:", status, err instanceof Error ? err.name : "unknown");
    res.status(500).json({ error: "Something went wrong on our side. Please try again." });
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    // Vite 8 injects a default HMR WebSocket to port 24678 even when hmr/ws are false in
    // middleware mode. Serve the same client exports without initiating that doomed socket.
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) return next();
        const patched = result.code.replace(
          "transport.connect(createHMRHandler(handleMessage));",
          "/* HMR disabled: skip unreachable WebSocket connection */"
        );
        res.setHeader("Cache-Control", "no-store");
        res.type("application/javascript").send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, "index.html"))
      ? distDir
      : path.resolve(__dirname, "dist");
    app.use(hideServerFiles, express.static(publicDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(publicDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PAUSE server listening on port ${PORT}`);
  });
}

createApp().catch((err) => {
  console.error("Failed to start PAUSE server:", err);
  process.exit(1);
});
