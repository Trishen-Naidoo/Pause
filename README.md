# PAUSE — AI-Powered Personal Finance & Smarter Spending

**Track:** Resolution 03 · Save More Money  
**Event:** Sarvam Year-End Hackathon (Dec 25–30)

PAUSE is a simple web app built for Resolution 03 · Save More Money to help students and young adults stop impulse buying. Instead of just tracking money after it is spent, it asks users to pause before a purchase and shows how it affects their savings goals. It uses Sarvam AI to give smart spending advice and nudges, with a Gemini API backup so the app keeps working smoothly if the main API is down.

- **Live App:** https://p4uses.ai.studio/
- **GitHub:** https://github.com/Trishen-Naidoo/Pause.git
- **Demo Video:**
- **Team:** Aman, Nikhil, Suyash, Trishen
- Model: sarvam-105b (with SARVAM_API_KEY authentication via SarvamAIClient)


## How It Works

1. **Sign In & Setup:** Sign in with Google and enter your starting balances (savings, spending account, and allowance), monthly income, and income split percentages (for example, 75% savings, 20% personal spending, and 5% emergency fund). It is completely free to use.
2. **Home Dashboard:** View your savings, personal spending, and emergency fund balances, daily spending allowance, financial insights, and a savings/spending streak.
3. **Ledger (Income & Expenses):** Log transactions with date, description, category, and payment method.
   - **Income:** Use your saved auto-breakdown, send 100% to one bucket (savings, personal spending, or emergency fund), or enter a custom split.
   - **Expenses:** Choose which account (savings, personal spending, or emergency fund) to debit from.
   - **AI Coach shortcut:** Both income and expense views include a quick button to open the AI Coach.
4. **AI Coach:** A chatbot that explains your own numbers, with suggested questions and saved chats.
5. **Check Before You Buy:** Enter an item and price (like speakers) to get a purchase check, reflective questions, and a 24-hour cooler list to prevent impulse buys.
6. **More Tab:**
   - **Budget Planner:** Review starting balances, breakdown settings, charts, and add extra income sources.
   - **Savings Goals:** Set targets (such as saving for speakers) and track streaks.
   - **Subscriptions:** Track recurring monthly plans like Netflix and Spotify.
7. **Settings:** Manage your account (sign in/out), switch between light and dark mode, change currency, export transactions as CSV, or clear all data to reset the app.

## How AI Is Used

The app's own code does the math and decides every purchase verdict. AI only explains the results. It receives amounts, dates, categories and totals, never transaction descriptions, goal or subscription names, or account details. Anything you type to the coach is sent as written.

## Development

1. Install packages with `npx bun install`.
2. Copy `.env.example` to `.env` and add your AI keys.
3. Start the app with `npm run dev`.
4. Before opening a PR, run `npm run lint`, `npm test` and `npm run build`.

## Mobile App

The iOS and Android app is in [mobile](mobile/README.md). It has the same features as the web app, plus demo bank linking. The web app stays until the mobile app has been tested on a phone. See the [migration plan](docs/mobile-migration-plan.md).
