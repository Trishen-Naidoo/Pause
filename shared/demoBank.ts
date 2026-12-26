import type { BankInstitution, BankTransaction } from './bank.ts';
import type { CurrencyCode } from './types.ts';

export const DEMO_INSTITUTIONS: BankInstitution[] = [
  {
    id: 'demo-in-mu',
    name: 'Demo bank (India and Mauritius)',
    countries: ['IN', 'MU'],
    currencies: ['INR', 'MUR'],
    isDemo: true,
  },
  { id: 'demo-in', name: 'Demo bank (India)', countries: ['IN'], currencies: ['INR'], isDemo: true },
  { id: 'demo-mu', name: 'Demo bank (Mauritius)', countries: ['MU'], currencies: ['MUR'], isDemo: true },
];

type DemoEntry = Omit<BankTransaction, 'id' | 'date'> & { day: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 92;

/** Made-up payments that repeat on the same days of every month. */
const DEMO_MONTH: DemoEntry[] = [
  { day: 1, type: 'income', amount: 42000, description: 'Monthly salary' },
  { day: 2, type: 'expense', amount: 12500, description: 'Flat rent' },
  { day: 4, type: 'expense', amount: 1860.5, description: 'Supermarket groceries' },
  { day: 6, type: 'expense', amount: 640, description: 'Metro card top-up' },
  { day: 9, type: 'expense', amount: 1420, description: 'Electricity bill' },
  { day: 11, type: 'expense', amount: 499, description: 'Streaming subscription' },
  { day: 13, type: 'expense', amount: 2350, description: 'Clothing store' },
  { day: 15, type: 'income', amount: 6500, description: 'Freelance invoice' },
  { day: 17, type: 'expense', amount: 780, description: 'Restaurant dinner' },
  { day: 19, type: 'expense', amount: 1500, description: 'Petrol station fuel' },
  { day: 21, type: 'expense', amount: 420, description: 'Pharmacy' },
  { day: 23, type: 'expense', amount: 2045.75, description: 'Supermarket groceries' },
  { day: 25, type: 'expense', amount: 360, description: 'Coffee and bakery' },
  { day: 27, type: 'expense', amount: 899, description: 'Internet broadband' },
];

/** Returns the same made-up transactions every time for the same dates. */
export function getDemoTransactions(
  institutionId: string,
  currency: CurrencyCode,
  since: string,
  today: string
): BankTransaction[] {
  const end = Date.parse(today);
  const start = Math.max(Date.parse(since), end - MAX_DAYS * DAY_MS);
  const days = Math.max(0, Math.floor((end - start) / DAY_MS) + 1);
  return Array.from({ length: days }, (_, i) => new Date(start + i * DAY_MS).toISOString().slice(0, 10)).flatMap(
    (date) =>
      DEMO_MONTH.filter((entry) => entry.day === Number(date.slice(8))).map(({ day: _day, ...entry }) => ({
        ...entry,
        id: `${institutionId}-${currency}-${date}`,
        date,
      }))
  );
}
