import type { ReactNode } from 'react';
import { ChevronDown, Scale } from 'lucide-react';

const UPDATED = '29 December 2026';
const CONTACTS = ['amanpadvani@gmail.com', 'ballucksuyash@gmail.com'];

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-t border-line first:border-t-0">
      <summary className="min-h-[48px] py-3 flex items-center justify-between gap-3 text-sm font-medium text-ink cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="w-4 h-4 text-ink-muted shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-4 space-y-3 text-sm leading-relaxed text-ink-secondary">{children}</div>
    </details>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="mt-1 list-disc pl-5 space-y-1">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function PrivacyNotice() {
  return (
    <Topic title="Privacy notice">
      <p>All data used in this app is currently kept with us, and we do not intend to sell or leak any of this information.</p>
      <Points
        title="What we collect"
        items={[
          'Your name, email address and account ID from Google when you sign in.',
          'What you enter: balances, income, transactions, goals, subscriptions, debts, your 24-hour list and coach chats.',
          'If you connect a bank: the date, amount and description of payments. We never ask for your card number, PIN or bank password.',
          'Receipts, documents, spreadsheets and voice recordings, only when you choose to use them.',
          'Failed sign-ins on our server: the time, the reason and a scrambled form of your internet address. We never record passwords.',
        ]}
      />
      <Points
        title="Why we use it"
        items={[
          'To show your balances, plans and debt estimates.',
          'To answer your questions when you use an AI feature.',
          'To keep accounts safe and stop repeated sign-in attempts.',
        ]}
      />
      <Points
        title="Who helps us run the app"
        items={[
          'Google provides sign-in, stores your account data and supplies the fonts.',
          'Sarvam AI, with Google Gemini as backup, receives what is needed when you use an AI feature. This can include balances, recent transactions and their descriptions, goals, subscriptions, and what you type, say or upload.',
          'What you enter in Debt Deleter is not sent to AI. If you type it into the coach yourself, it is.',
        ]}
      />
      <Points
        title="How long we keep it"
        items={[
          'Account data: until you delete it. “Clear data” in Settings removes your debts, goals and chats, and up to 150 transactions at a time.',
          'Receipts, documents and recordings: we use them to answer you and do not save the files.',
          'Bank payments shown in Debt Deleter: only while that screen is open.',
          'Settings and bank links in your browser: until you clear your browser data.',
          'Failed sign-in records: until our hosting service deletes its logs.',
          'Google and Sarvam AI keep data for the time set out in their own policies.',
        ]}
      />
      <p>You can email us to ask for a copy of your data, correct it, or delete your account and everything in it.</p>
    </Topic>
  );
}

/** Privacy, cookies, contact details and disclaimer. Shown before sign-in, in Settings and in Debt Deleter. */
export function LegalSection() {
  return (
    <section aria-labelledby="legal-title" className="rounded-2xl bg-surface border border-line p-6">
      <div className="flex items-start gap-3 pb-3">
        <Scale className="w-5 h-5 text-emerald-brand shrink-0 mt-0.5" />
        <div>
          <h2 id="legal-title" className="text-base font-semibold text-ink">
            Legal and privacy
          </h2>
          <p className="text-xs text-ink-muted">Last updated {UPDATED}</p>
        </div>
      </div>
      <PrivacyNotice />
      <Topic title="Cookie policy">
        <p>PAUSE does not use advertising or tracking cookies.</p>
        <p>
          We use your browser’s storage to keep you signed in and to remember settings such as your theme, language,
          bank link and debt plan. The app needs this to work. You can remove it at any time by clearing your browser
          data, which also signs you out.
        </p>
        <p>Google may set its own cookies when you sign in with Google. Its privacy policy covers those.</p>
      </Topic>
      <Topic title="Disclaimer">
        <p>Debt Deleter is not legal advice.</p>
        <p>
          It is not financial advice either. Its dates and interest are estimates based on what you enter, and your
          lender’s figures may differ. Check with your lender or a qualified adviser before you make a big decision.
        </p>
        <p>Debt Deleter is read-only. It cannot make payments, move money or change your balances.</p>
      </Topic>
      <Topic title="Contact us">
        <ul className="space-y-1">
          {CONTACTS.map((email) => (
            <li key={email}>
              <a href={`mailto:${email}`} className="text-emerald-text underline break-all">
                {email}
              </a>
            </li>
          ))}
        </ul>
      </Topic>
    </section>
  );
}
