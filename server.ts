import dotenv from "dotenv";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { SarvamAIClient } from "sarvamai";
import { evaluatePurchaseMath, formatMoney } from "./src/utils/finance.ts";
import type {
  AIInsight,
  BeforeYouBuyResult,
  FinancialSnapshotPayload,
} from "./src/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from project root in both dev (tsx server.ts) and bundled prod (node dist/server.mjs)
dotenv.config();
if (!process.env.SARVAM_API_KEY) {
  const parentEnv = path.resolve(__dirname, "../.env");
  if (fs.existsSync(parentEnv)) {
    dotenv.config({ path: parentEnv });
  }
}

const PORT = Number(process.env.PORT) || 3000;

const SARVAM_MODEL = "sarvam-105b";

function getSarvamClient(): SarvamAIClient | null {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) return null;
  return new SarvamAIClient({ apiSubscriptionKey: apiKey });
}

function stripThinkAndFences(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, "$1")
    .trim();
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

function summarizeSnapshotForPrompt(s: FinancialSnapshotPayload): string {
  const money = (n: number) => formatMoney(n, s.currency);
  const topCats = s.topCategories.length
    ? s.topCategories.map((c) => `${c.category}: ${money(c.amount)}`).join(", ")
    : "No expenses recorded this month";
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
        .slice(0, 10)
        .map((t) => `${t.date} | ${t.type} | ${t.category} | ${t.description} | ${money(t.amount)}`)
        .join("\n")
    : "No transactions recorded yet.";

  return [
    `Currency: ${s.currency}`,
    `Total available balance: ${money(s.totalBalance)}`,
    `Planned monthly income: ${money(s.plannedIncome)}`,
    `Actual monthly income so far: ${money(s.monthlyIncome)}`,
    `Actual monthly expenses so far: ${money(s.monthlyExpenses)}`,
    `Net savings this month: ${money(s.monthlySavings)} (${s.monthlySavingsRate}% rate)`,
    `Budget plan: Savings ${money(s.budget.savings)}, Personal spending ${money(s.budget.personal)}, Emergency funds ${money(s.budget.emergency)}`,
    `Actual spent from Personal spending: ${money(s.actualByBucket.personal)} (remaining ${money(s.budget.personal - s.actualByBucket.personal)})`,
    `Daily spending allowance: ${money(s.dailyAllowance)} | Spent today: ${money(s.spentToday)} | Remaining today: ${money(s.remainingDailyAllowance)} | Days left in month: ${s.daysRemaining}`,
    `Top spending categories: ${topCats}`,
    `Savings goals: ${goals}`,
    `Active subscriptions (${money(s.monthlySubscriptionsTotal)}/mo total): ${subs}`,
    `Skipped-purchase savings recorded: ${money(s.skippedSavingsTotal)}`,
    `Recent transactions:`,
    recent,
  ].join("\n");
}

function sanitizeSnapshot(raw: unknown): FinancialSnapshotPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, fallback = 0) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const validCur = ["MUR", "USD", "EUR", "GBP", "INR", "ZAR"];
  const currency = typeof r.currency === "string" && validCur.includes(r.currency)
    ? (r.currency as FinancialSnapshotPayload["currency"])
    : "MUR";
  const budgetObj = (r.budget as Record<string, unknown>) ?? {};
  const actualObj = (r.actualByBucket as Record<string, unknown>) ?? {};

  return {
    currency,
    totalBalance: num(r.totalBalance),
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
    recentTransactions: Array.isArray(r.recentTransactions)
      ? r.recentTransactions.slice(0, 12).map((t) => {
          const item = t as Record<string, unknown>;
          return {
            date: String(item.date ?? "").slice(0, 10),
            type: item.type === "income" ? "income" : "expense",
            category: String(item.category ?? "Other").slice(0, 40),
            description: String(item.description ?? "").slice(0, 80),
            amount: num(item.amount),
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

function formatSarvamError(err: unknown): { status: number; message: string } {
  const statusCode = (err as { statusCode?: number })?.statusCode;
  const msg = err instanceof Error ? err.message : String(err);
  if (statusCode === 402 || msg.includes("insufficient_quota") || msg.includes("402")) {
    return { status: 402, message: "Your Sarvam AI account has no remaining credits." };
  }
  if (statusCode === 429 || msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
    return { status: 429, message: "AI quota reached right now. Please try again in a moment." };
  }
  if (statusCode === 401 || statusCode === 403 || msg.includes("401") || msg.includes("403")) {
    return { status: 502, message: "Please check your SARVAM_API_KEY configuration on the server." };
  }
  return { status: 502, message: "Unable to reach Sarvam AI right now. Please try again." };
}

async function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      aiProvider: "sarvam",
      sarvamConfigured: Boolean(process.env.SARVAM_API_KEY?.trim()),
    });
  });

  // 1. Personalised Dashboard AI Insights (Sarvam AI)
  app.post("/api/insights", async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    if (!snapshot) {
      res.status(400).json({ error: "Missing financial snapshot." });
      return;
    }

    const client = getSarvamClient();
    if (!client) {
      res.status(503).json({ error: "SARVAM_API_KEY is not configured on the server." });
      return;
    }

    try {
      const response = await client.chat.completions({
        model: SARVAM_MODEL,
        reasoning_effort: null as unknown as "low",
        max_tokens: 2048,
        messages: [
          {
            role: "system",
            content: [
              "You are PAUSE, an intelligent personal finance assistant for users in Mauritius.",
              "Analyze ONLY the exact numbers provided in the snapshot.",
              "Never invent transactions, amounts, or bank activity. Never claim to execute transfers.",
              'Return ONLY a valid JSON array with exactly 3 objects, each having keys: "title" (short 3-6 word headline), "body" (1-2 concise sentences referencing exact figures), and "tone" (one of "positive", "caution", or "tip").',
              "No markdown fences, no commentary outside the JSON array.",
            ].join(" "),
          },
          {
            role: "user",
            content: `Here is the user's current financial snapshot:\n${summarizeSnapshotForPrompt(snapshot)}\n\nReturn the JSON array of 3 concise insights tailored to these exact figures.`,
          },
        ],
      });

      const raw = response.choices?.[0]?.message?.content ?? "[]";
      const parsed = parseJsonValue<unknown>(raw, []);
      const insights: AIInsight[] = Array.isArray(parsed)
        ? parsed.slice(0, 3).map((item) => {
            const obj = item as { title?: unknown; body?: unknown; tone?: unknown };
            return {
              title: String(obj.title ?? "Spending check").slice(0, 80),
              body: String(obj.body ?? "").slice(0, 260),
              tone: obj.tone === "positive" || obj.tone === "caution" ? obj.tone : "tip",
            };
          })
        : [];

      if (insights.length === 0) {
        res.status(502).json({ error: "No insights returned from Sarvam AI. Please retry." });
        return;
      }

      res.json({ insights });
    } catch (err) {
      const { status, message } = formatSarvamError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Conversational AI Financial Coach (Sarvam AI, stateless multi-turn)
  app.post("/api/coach", async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const question = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!snapshot) {
      res.status(400).json({ error: "Missing financial snapshot." });
      return;
    }
    if (!question || question.length > 800) {
      res.status(400).json({ error: "Enter a question between 1 and 800 characters." });
      return;
    }

    const client = getSarvamClient();
    if (!client) {
      res.status(503).json({
        error: "SARVAM_API_KEY is not set on this server. Add it in Settings → Secrets and restart.",
      });
      return;
    }

    const systemPrompt = [
      "You are the PAUSE AI Financial Coach — a calm, sharp, supportive personal finance advisor tailored for Mauritius (currency MUR / Rs, students, young adults, professionals, and irregular earners).",
      "Ground EVERY number strictly in the user's real financial snapshot below.",
      "Do NOT invent any transactions, account balances, or goals that are not in the snapshot.",
      "Do NOT claim to have performed any bank transfer, payment, or account modification.",
      "FORMATTING RULES (always follow these):",
      "- Never write one big dense paragraph. Structure every answer clearly like a modern AI assistant:",
      "- Start with a crisp 1-sentence direct takeaway.",
      "- Use short section headings (### Heading) where helpful, followed by concise bullet points (- **Label:** detail) or numbered steps (1. **Step:** detail).",
      "- Bold key amounts and percentages (e.g. **Rs 2,500**, **20%**).",
      "- End with a short **Next step:** line when recommending an action.",
      "- Keep replies scannable, practical, and easy to read on mobile.",
      "When someone asks about buying an item, explicitly check remaining personal spending budget, upcoming subscriptions, and existing savings goals, and offer a realistic weekly savings plan.",
      "",
      "USER FINANCIAL SNAPSHOT:",
      summarizeSnapshotForPrompt(snapshot),
    ].join("\n");

    // Normalize history so roles alternate cleanly (never starting with assistant or duplicating user back-to-back)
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
    // Ensure the final message before our new user question is assistant (drop trailing unanswered user turn)
    while (normalizedHistory.length > 0 && normalizedHistory[normalizedHistory.length - 1].role === "user") {
      normalizedHistory.pop();
    }

    try {
      const response = await client.chat.completions({
        model: SARVAM_MODEL,
        reasoning_effort: null as unknown as "low",
        max_tokens: 2048,
        messages: [
          { role: "system", content: systemPrompt },
          ...normalizedHistory,
          { role: "user", content: question },
        ],
      });

      const reply = stripThinkAndFences(response.choices?.[0]?.message?.content ?? "");
      if (!reply) {
        console.error("Sarvam coach returned empty content. finish_reason:", response.choices?.[0]?.finish_reason);
        res.status(502).json({ error: "No response returned from the AI coach. Please retry." });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error("Sarvam coach error:", (err as { statusCode?: number })?.statusCode ?? "", err instanceof Error ? err.message : String(err));
      const { status, message } = formatSarvamError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Before You Buy Smart Purchase Decision Assistant (Sarvam AI + deterministic math)
  app.post("/api/before-you-buy", async (req, res) => {
    const snapshot = sanitizeSnapshot(req.body?.snapshot);
    const item = typeof req.body?.item === "string" ? req.body.item.trim() : "";
    const price = Number(req.body?.price);
    const essential = Boolean(req.body?.essential);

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

    const verdictLabel =
      math.verdict === "affordable"
        ? "Affordable right now"
        : math.verdict === "wait"
          ? "Consider waiting"
          : "Not recommended right now";

    const fallbackHeadline = verdictLabel;
    const fallbackExplanation =
      math.verdict === "not_recommended"
        ? `Spending ${money(price)} leaves ${money(math.remainingPersonalAfter)} in your personal budget and ${money(math.remainingBalanceAfter)} in available balance while ${money(snapshot.upcomingSubscriptionsTotal)} in subscriptions renew soon.`
        : math.verdict === "wait"
          ? `This equals ${math.daysOfAllowance} days of your daily allowance (${money(snapshot.dailyAllowance)}/day). A 24-hour pause helps confirm it beats your existing goals.`
          : `This fits inside your remaining personal budget (${money(snapshot.budget.personal - snapshot.actualByBucket.personal)}) without disrupting your savings goals.`;
    const fallbackPlan = `Set aside ${money(math.suggestedWeeklySave)} per week to afford ${item} in about ${math.weeksToSave} week${math.weeksToSave === 1 ? "" : "s"} without touching your emergency fund or monthly savings target.`;
    const impactNote =
      math.remainingPersonalAfter < 0
        ? `Exceeds remaining personal budget by ${money(Math.abs(math.remainingPersonalAfter))}.`
        : `Leaves ${money(math.remainingPersonalAfter)} in personal budget this month.`;

    const client = getSarvamClient();
    if (!client) {
      const result: BeforeYouBuyResult = {
        item,
        price,
        essential,
        verdict: math.verdict,
        headline: fallbackHeadline,
        explanation: fallbackExplanation,
        savingsPlan: fallbackPlan,
        suggestedWeeklySave: math.suggestedWeeklySave,
        weeksToSave: math.weeksToSave,
        daysOfAllowance: math.daysOfAllowance,
        remainingPersonalAfter: math.remainingPersonalAfter,
        remainingBalanceAfter: math.remainingBalanceAfter,
        impactNote,
        source: "local",
      };
      res.json(result);
      return;
    }

    try {
      const response = await client.chat.completions({
        model: SARVAM_MODEL,
        reasoning_effort: null as unknown as "low",
        max_tokens: 2048,
        messages: [
          {
            role: "system",
            content: [
              "You are PAUSE's Before You Buy advisor.",
              "Use ONLY the exact calculated numbers supplied.",
              "Never invent transactions or change the verdict.",
              "Be calm, direct, practical, and encouraging.",
              'Return ONLY a valid JSON object with keys: "headline" (short 3-6 word verdict headline), "explanation" (2 concise sentences explaining why using the exact figures), and "savingsPlan" (1-2 practical sentences outlining how to save for this item without hurting other goals).',
              "No markdown fences, no commentary outside the JSON object.",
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
              `Remaining available balance after purchase: ${money(math.remainingBalanceAfter)}`,
              `Suggested savings plan: ${money(math.suggestedWeeklySave)}/week for ~${math.weeksToSave} weeks`,
              "",
              "User financial snapshot:",
              summarizeSnapshotForPrompt(snapshot),
            ].join("\n"),
          },
        ],
      });

      const raw = response.choices?.[0]?.message?.content ?? "{}";
      const parsed = parseJsonValue<Record<string, unknown>>(raw, {});
      const result: BeforeYouBuyResult = {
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
        suggestedWeeklySave: math.suggestedWeeklySave,
        weeksToSave: math.weeksToSave,
        daysOfAllowance: math.daysOfAllowance,
        remainingPersonalAfter: math.remainingPersonalAfter,
        remainingBalanceAfter: math.remainingBalanceAfter,
        impactNote,
        source: "sarvam",
      };
      res.json(result);
    } catch {
      // Return accurate deterministic evaluation if upstream Sarvam call fails transiently
      const result: BeforeYouBuyResult = {
        item,
        price,
        essential,
        verdict: math.verdict,
        headline: fallbackHeadline,
        explanation: fallbackExplanation,
        savingsPlan: fallbackPlan,
        suggestedWeeklySave: math.suggestedWeeklySave,
        weeksToSave: math.weeksToSave,
        daysOfAllowance: math.daysOfAllowance,
        remainingPersonalAfter: math.remainingPersonalAfter,
        remainingBalanceAfter: math.remainingBalanceAfter,
        impactNote,
        source: "local",
      };
      res.json(result);
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, "index.html"))
      ? distDir
      : path.resolve(__dirname, "dist");
    app.use(express.static(publicDir));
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
