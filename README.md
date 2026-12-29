# PAUSE — AI-Powered Personal Finance & Smarter Spending

**Track:** Resolution 03 · Save More Money  
**Event:** Sarvam Year-End Hackathon

PAUSE helps students and young adults build calm money habits and stop impulse purchases before money leaves their account. Instead of only tracking expenses after the fact, PAUSE combines deterministic daily spending limits, goal-impact math, and a 24-hour cooling-off queue with multi-product **Sarvam AI** reasoning, calibrated purchase decisions, and 11-language Indian voice capabilities—with automatic Gemini and local/browser fallbacks so every workflow stays resilient.

- **Live App:** https://p4uses.ai.studio/
- **GitHub:** https://github.com/Trishen-Naidoo/Pause.git
- **Demo Video:** 
- **Team:** Aman, Nikhil, Suyash, Trishen

---

## Sarvam AI Stack (Wired in Code)

| Feature | Sarvam Product / Model | Backup / Fallback | Backend & Frontend Files |
|---|---|---|---|
| **AI Financial Coach & Insights** | `sarvam-105b` (via `SarvamAIClient` chat completions, streaming + tool actions) | `gemini-2.5-flash` (`@google/genai`), Demo Preview mode | `server.ts` (`/api/coach`, `/api/insights`), `server/ai.ts`, `server/sarvam.ts`, `src/utils/coachStream.ts`, `src/components/AICoachView.tsx`, `src/components/DashboardView.tsx` |
| **Token Factory (Open-Weight V2)** | `client.chat.completionsV2` (`gemma4`, `glm5.3-flash`, `deepseekv4.1-flash-1017-interactive`, `qwen38-27b`) | `sarvam-105b` -> `gemini-2.5-flash` -> deterministic summary | `server.ts` (`/api/cowork/checkup`), `server/sarvam.ts`, `src/components/WeeklySavingsAgentCard.tsx` |
| **Before You Buy / Pause Decision** | `sarvam-prism` (`client.decisions.create`) + `sarvam-105b` explanation & localized nudge | `gemini-2.5-flash` + deterministic `computePauseDecisionBaseline` probabilities | `server.ts` (`/api/pause-decision`, `/api/before-you-buy`), `shared/purchase.ts`, `src/components/BeforeYouBuyView.tsx` |
| **Voice Input & Live Dictation (STT)** | `saaras:v4` (speech-to-text) & `dictate-v1` (live smart dictation) | Automatic browser Web Speech API fallback + error banner & retry | `server.ts` (`/api/voice`), `server/sarvam.ts`, `src/utils/voiceRecorder.ts`, `src/components/AICoachView.tsx` |
| **Spoken Replies & Purchase Nudges (TTS)** | `bulbul:v3` (text-to-speech across speakers & Indian languages) | Automatic browser `window.speechSynthesis` fallback | `server.ts` (`/api/tts`), `server/sarvam.ts`, `src/utils/tts.ts`, `src/components/AICoachView.tsx`, `src/components/BeforeYouBuyView.tsx` |
| **Quick Translate & Auto-Detect** | `mayura:v1` (`client.text.identifyLanguage`, `translate`, `transliterate`) | `gemini-2.5-flash`, Demo Preview mode | `server.ts` (`/api/translate`), `src/components/QuickTranslateAction.tsx` (in AI Coach, Check Before You Buy, Ledger) |
| **Document AI · Receipts & PDF Statements** | `sarvam-vision` (`client.docAi.extract` for JPG/PNG/WebP **and PDF**) | Gemini Vision/Document (`extractReceiptWithGemini`), Demo Preview mode | `server.ts` (`/api/document-parse`, `/api/receipts/scan`), `server/sarvam.ts`, `src/components/DocumentParseButton.tsx`, `src/components/TransactionsView.tsx`, `src/components/ReceiptScannerModal.tsx` |
| **Voice Agents · Live Pause Intervention** | `sarvam-105b-conversations` + `saaras:v4` + `bulbul:v3` real-time voice-agent flow | `sarvam-105b` -> `gemini-2.5-flash` + browser Web Speech STT/TTS fallback | `server.ts` (`/api/voice-agent/turn`), `src/components/VoiceInterventionModal.tsx`, `src/components/BeforeYouBuyView.tsx` |
| **Content Studio · Voice Cloning & Audio Nudges** | `client.voiceCloning` (`listVoices` + `convert`) + `sarvam-105b` script + `bulbul:v3` | Automatic fallback to `bulbul:v3` -> browser `window.speechSynthesis` | `server.ts` (`/api/content-studio/voices`, `/api/content-studio/cooler-nudge`), `server/sarvam.ts`, `src/components/CoolerAudioReminder.tsx`, `src/components/BeforeYouBuyView.tsx` |
| **Cowork-Style Weekly Savings Agent** | In-app agentic workflow (`Token Factory V2` + `sarvam-prism` style baseline audit) | Deterministic `buildCoworkCheckupBaseline` (note: Sarvam Cowork is a hosted workspace product without a public SDK endpoint) | `server.ts` (`/api/cowork/checkup`), `server/sarvam.ts` (`buildCoworkCheckupBaseline`), `src/components/WeeklySavingsAgentCard.tsx`, `src/components/SettingsView.tsx` |
| **Stack Transparency & 24h Cooler** | Live `/api/health` capability summary + 24-hour waiting queue countdown | Local & preview indicators without exposing secrets | `server.ts` (`/api/health`), `src/components/SarvamStackModal.tsx`, `src/components/SettingsView.tsx` |

### Privacy-First Architecture
- All financial math, daily allowances, goal delays, and baseline `buy` / `pause` / `cooler24h` scores are calculated deterministically inside PAUSE (`shared/finance.ts`, `shared/purchase.ts`).
- AI endpoints receive sanitized totals, ratios, and category aggregates (`server/ai.ts` `sanitizeSnapshot`)—never raw transaction descriptions, personal goal names, or external bank credentials.

---

## Supported Languages (11)

The persistent header & Settings language selector syncs across AI Coach responses, Insights, Before You Buy pause nudges, Saaras/Dictate STT hints, and Bulbul v3 TTS voices:

1. **English (India)** (`en-IN`)
2. **Hindi** — हिन्दी (`hi-IN`)
3. **Tamil** — தமிழ் (`ta-IN`)
4. **Telugu** — తెలుగు (`te-IN`)
5. **Kannada** — ಕನ್ನಡ (`kn-IN`)
6. **Malayalam** — മലയാളം (`ml-IN`)
7. **Marathi** — मराठी (`mr-IN`)
8. **Bengali** — বাংলা (`bn-IN`)
9. **Gujarati** — ગુજરાતી (`gu-IN`)
10. **Punjabi** — ਪੰਜਾਬੀ (`pa-IN`)
11. **Odia** — ଓଡ଼ିଆ (`od-IN` / `or-IN`)

Defined centrally in `shared/languages.ts`.

---

## Key App Features

1. **One-Time Onboarding & How-to-Use Guide:** Walks new users through starting Personal Spending, Savings, Emergency Fund balances, and optional percentage auto-splits, paired with a dedicated "How to Use" tab.
2. **Dashboard & Daily Allowance:** Tracks Personal Spending, Savings, and Emergency balances, remaining daily allowance, streak/gamification, AI Insights, and Quick Coach.
3. **Ledger & Receipt Scanner:** Logs income (auto-split or single bucket) and expenses (debited from chosen bucket), imports spreadsheets, and scans paper receipts with Sarvam DocAI / Gemini.
4. **AI Financial Coach:** Streaming multi-chat assistant with voice input (`saaras:v4` / `dictate-v1`), spoken replies (`bulbul:v3`), interactive ledger actions with Undo, and Demo Preview mode when API keys are omitted.
5. **Before You Buy (`/api/pause-decision`):** Evaluates impulse vs. essential purchases with **Buy / Pause / 24h Cooler** probability bars, savings-goal delay calculation, spoken pause nudges, and a live 24-hour cooling-off list.
6. **Budget Planner, Savings Goals, Subscriptions & Settings:** Manage recurring plans, goal milestones, CSV exports, light/dark themes, language preferences, Demo Mode toggle, and account reset.

---

## Local Setup & Run

### Prerequisites
- **Node.js 20+** (or **Bun 1.1+**)
- A **Sarvam AI API key** (`SARVAM_API_KEY`) and optionally a **Gemini API key** (`GEMINI_API_KEY`) for automatic backup. (If no keys are configured, toggle **Demo Preview** in the header or Settings to test all AI flows locally.)

### 1. Install Dependencies
```bash
npm install
# or: npx bun install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```bash
cp .env.example .env
```
Key variables documented in `.env.example`:
- `SARVAM_API_KEY` — Primary Sarvam API key (chat, Prism decisions, Saaras/Dictate STT, Bulbul TTS, DocAI)
- `SARVAM_MODEL` — Defaults to `sarvam-105b`
- `SARVAM_PRISM_MODEL` — Defaults to `sarvam-prism`
- `SARVAM_STT_MODEL` — Defaults to `saaras:v4`
- `SARVAM_DICTATE_MODEL` — Defaults to `dictate-v1`
- `SARVAM_TTS_MODEL` — Defaults to `bulbul:v3`
- `SARVAM_API_BASE` — Optional custom Sarvam base URL override
- `GEMINI_API_KEY` / `GEMINI_MODEL` — Optional automatic backup LLM (`gemini-2.5-flash`)

### 3. Run Development Server (Port 3000)
```bash
npm run dev
```

### 4. Type-Check, Test, Build & Start Production
```bash
npm run lint    # tsc --noEmit
npm test        # node/tsx unit tests across server & shared logic
npm run build   # builds Vite client + bundles server.ts -> dist/server.mjs
npm run start   # runs production server (node dist/server.mjs)
```

---

## Leaderboard & Judge Submission Notes

- **Multi-Product Depth:** Uses **10 live Sarvam AI API/SDK products** (`sarvam-105b`, **Token Factory V2** `completionsV2`, `sarvam-prism`, `saaras:v4`, `dictate-v1`, `bulbul:v3`, `mayura:v1`, Document AI `sarvam-vision`, Voice Agents `sarvam-105b-conversations`, and Content Studio **Voice Cloning** `client.voiceCloning`) plus an in-app **Cowork-style** Weekly Savings Agent workflow.
- **Zero Single-Point Failures:** Every AI and audio feature degrades gracefully—Sarvam -> Gemini -> deterministic local math / Demo Preview, and Sarvam STT/TTS -> browser Web Speech APIs with clear retry banners.
- **No Exposed Secrets:** All Sarvam and Gemini calls happen strictly server-side behind Firebase Auth verification; `/api/health` exposes only boolean readiness and model names.

## Mobile App

The companion iOS/Android client lives in [mobile](mobile/README.md). See [docs/mobile-migration-plan.md](docs/mobile-migration-plan.md) for details.

## Debt Deleter

Plan how to clear your debts and see what each purchase could have saved you in interest. The tab is read-only: it cannot
pay, move money, or change a transaction or balance. Connecting a bank there only shows payments. The math is in
`shared/debt.ts` and uses no AI.

**Before you release:** publish `firestore.rules` in the Firebase console, under Firestore Database > Rules. Until then,
debts are saved only in the user's browser. They move to the account once the rules are live.
