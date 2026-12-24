# PAUSE — AI-Powered Personal Finance & Smarter Spending

PAUSE is a web app built for the **Sarvam Year-End Hackathon** (Dec 25–30) under the "save money / spend smarter" resolution track. Instead of passive expense tracking, it introduces intentional friction before impulse purchases, highlights trade-offs against savings goals, and includes Google sign-in.

- **Live App:** https://p4uses.ai.studio/
- **Repository:** https://github.com/Trishen-Naidoo/Pause.git
- **Event:** Sarvam Year-End Hackathon (hosted on Sarvam AI Discord; final submission link per organizer announcements)

## Key Features

- **Google Authentication:** Account creation and sign-in via Google.
- **Purchase Pause & Trade-Off Framing:** Cooldowns and savings-impact context for discretionary / impulse spend candidates.
- **Spend & Savings Tracking:** Separates recurring bills from optional purchases and tracks retained/paused amounts.
- **Resilient AI Pipeline:** Primary integration with **Sarvam AI**, with a **Gemini API fallback** if the primary service is unavailable.

## Architecture & Fallback Notes

- **Primary:** Sarvam AI API (server-side / backend proxy recommended),
- **Security Check:** Keep all API keys and OAuth secrets out of client bundles and git history.

