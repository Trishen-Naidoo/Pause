# Pause mobile migration plan

Move Pause from the AI Studio/Vite web app to an iOS and Android app, keeping every
current feature. Demo by 30 December 2026, then production polish.

## Decisions

| Area | Decision |
|------|----------|
| App | Expo SDK 57, React Native, TypeScript and React Navigation, like the attendance app |
| Data and sign-in | Existing Firebase project, Google sign-in, current Firestore data |
| Markets | India and Mauritius, prioritising banks that operate in both |
| Bank linking | Provider sandbox for the demo, behind an interface so providers can be swapped |
| AI | Sarvam first, Gemini as backup |
| Web app | Removed once the mobile app has every feature |

## AI boundaries

- App code does all the math and decides every verdict. AI only explains the results.
- AI receives amounts, dates, categories and calculated totals.
- AI never receives transaction descriptions, merchant names, goal names, subscription
  names, or account details.
- Before You Buy sends the price and essential flag, not the item name.
- Text a user types into the coach is sent as written, so the app says so on that screen.
- If both AI providers fail, Before You Buy still works using the app's own math.

## Known problems to fix

1. AI endpoints accept requests from anyone. They need a Firebase ID token and rate limits.
2. Monthly income is added to the balance only once, so later months come out too low.
   Balances should follow money actually received: linked bank transactions, or income the
   user logs. Monthly income stays as a planning figure.
3. Only 150 transactions are loaded, in no set order, so totals go wrong beyond that.
4. Several failed saves are ignored without telling the user.
5. The README lists voice chat and a Gemini backup that are not in the code.

## Pull requests

1. **Secure AI API:** sign-in checks, rate limits, reduced AI data, Gemini backup, tests.
2. **Mobile foundation:** Expo app, shared finance logic with tests, theme, navigation,
   Google sign-in, Firestore sync.
3. **Core screens:** Dashboard, Ledger, Budget Planner, Goals, Subscriptions, Settings.
4. **AI screens:** Coach with saved chats, Before You Buy with the 24-hour list.
5. **Bank linking:** consent, account and transaction import, duplicate handling, unlinking.
6. **Retire web:** remove the web screens after the parity checklist passes; update README.

## Feature parity checklist

Every item below is built. Tick each one after testing it on a phone with a real account.
The main actions on each screen were tried in the browser preview with made-up data. Not tried yet: Google sign-in, saving to
Firestore, AI replies and sharing the CSV file. These need a phone build or the live server.

- [ ] Google sign-in and sign-out, private per-user data
- [ ] Starting balances, monthly income and split percentages
- [ ] Dashboard balances, daily allowance, insights, streak, score, badges, challenges
- [ ] Sweep unused allowance into savings, and undo it
- [ ] Income: automatic split, single bucket, custom split
- [ ] Expenses: choose the account to debit; edit, delete, search and filter
- [ ] Budget Planner charts and extra income sources
- [ ] Savings goals and subscriptions
- [ ] AI Coach with suggested questions and saved chats
- [ ] Before You Buy, 24-hour list, skip and save, buy now
- [ ] Demo bank: link, review payments, skip duplicates, unlink
- [ ] Light and dark mode, six currencies, CSV export, clear all data

## Needed from the project owner

- Android and iOS apps registered in Firebase, with `google-services.json` and
  `GoogleService-Info.plist`
- A free Expo account for cloud builds
- Setu sandbox credentials and API reference
- `SARVAM_API_KEY` and `GEMINI_API_KEY`, set on the server only
- Somewhere to host the API server

## Before a store release

- Apple Developer and Google Play developer accounts
- Sign in with Apple or an equivalent option, if Apple's login rules require it
- Account deletion inside the app, and a privacy policy
- A licensed route to live bank data in India. No provider is confirmed for Mauritius yet.
