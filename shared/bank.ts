import type { CurrencyCode, Transaction, TransactionCategory, TransactionType } from './types.ts';

export interface BankInstitution {
  id: string;
  name: string;
  /** ISO country codes where the bank operates. */
  countries: string[];
  currencies: CurrencyCode[];
  /** True if the data is made up. */
  isDemo: boolean;
}

export interface BankTransaction {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: TransactionType;
  amount: number;
  description: string;
}

export interface BankReviewItem {
  transaction: Transaction;
  /** A transaction in Pause that looks like the same payment. */
  likelyDuplicateOf: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_WINDOW_DAYS = 2;
const MAX_DESCRIPTION = 160;
const MAX_AMOUNT = 100_000_000;

const INCOME_RULES: [RegExp, TransactionCategory][] = [
  [/salary|payroll|wages/i, 'Salary'],
  [/freelance|invoice|client|consult/i, 'Freelance Income'],
];

const EXPENSE_RULES: [RegExp, TransactionCategory][] = [
  [/petrol|diesel|\bfuel\b|filling station/i, 'Fuel'],
  [/subscription|streaming|membership/i, 'Subscriptions'],
  [/grocer|supermarket|restaurant|caf[eé]|coffee|bakery|food/i, 'Food'],
  [/metro|\bbus\b|taxi|\bcab\b|train|parking|toll/i, 'Transport'],
  [/electric|water|internet|broadband|mobile|phone|\brent\b|insurance|\bbill\b/i, 'Bills'],
  [/pharmac|hospital|clinic|doctor|dental/i, 'Health'],
  [/school|college|universit|course|\bbooks?\b|tuition/i, 'Education'],
  [/cinema|movie|concert|game/i, 'Entertainment'],
  [/store|shop|mall|clothing|electronics|market/i, 'Shopping'],
];

/** Chooses a category from fixed rules. Bank descriptions are never sent to AI. */
export function categorizeBankTransaction(type: TransactionType, description: string): TransactionCategory {
  const rules = type === 'income' ? INCOME_RULES : EXPENSE_RULES;
  return rules.find(([pattern]) => pattern.test(description))?.[1] ?? 'Other';
}

/** Puts banks that operate in both India and Mauritius first. */
export function sortInstitutions(institutions: BankInstitution[]): BankInstitution[] {
  const inBoth = (bank: BankInstitution) => bank.countries.includes('IN') && bank.countries.includes('MU');
  return [...institutions].sort(
    (a, b) => Number(inBoth(b)) - Number(inBoth(a)) || a.name.localeCompare(b.name)
  );
}

function isUsable(tx: BankTransaction): boolean {
  return (
    /^[a-zA-Z0-9_-]{1,120}$/.test(tx.id) &&
    /^\d{4}-\d{2}-\d{2}$/.test(tx.date) &&
    !Number.isNaN(Date.parse(tx.date)) &&
    (tx.type === 'income' || tx.type === 'expense') &&
    typeof tx.description === 'string' &&
    Number.isFinite(tx.amount) &&
    tx.amount >= 0.01 &&
    tx.amount <= MAX_AMOUNT
  );
}

function toTransaction(tx: BankTransaction): Transaction {
  return {
    id: `bank-${tx.id}`,
    type: tx.type,
    category: categorizeBankTransaction(tx.type, tx.description),
    amount: Math.round(tx.amount * 100) / 100,
    description: tx.description.trim().slice(0, MAX_DESCRIPTION) || 'Bank transaction',
    date: tx.date,
    paymentMethod: tx.type === 'income' ? 'Bank transfer' : 'Card',
    ...(tx.type === 'expense' ? { debitAccount: 'personal' as const } : {}),
    createdAt: Date.parse(tx.date),
  };
}

function isSamePayment(a: Transaction, b: Transaction): boolean {
  const daysApart = Math.abs(Date.parse(a.date) - Date.parse(b.date)) / DAY_MS;
  return a.type === b.type && Math.abs(a.amount - b.amount) < 0.005 && daysApart <= DUPLICATE_WINDOW_DAYS;
}

/**
 * Prepares new bank transactions for the user to check, newest first. Leaves out ones already
 * added or dismissed, and matches each hand-written transaction with at most one from the bank.
 */
export function prepareBankReview(
  incoming: BankTransaction[],
  existing: Transaction[],
  dismissedIds: string[]
): BankReviewItem[] {
  const known = new Set([...existing.map((tx) => tx.id), ...dismissedIds]);
  const fresh = [...new Map(incoming.filter(isUsable).map((tx) => [tx.id, toTransaction(tx)])).values()].filter(
    (tx) => !known.has(tx.id)
  );
  const manual = existing.filter((tx) => !tx.id.startsWith('bank-'));
  const matched = new Set<string>();
  return fresh
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((transaction) => {
      const duplicate = manual.find((tx) => !matched.has(tx.id) && isSamePayment(tx, transaction));
      if (duplicate) matched.add(duplicate.id);
      return { transaction, likelyDuplicateOf: duplicate?.description ?? null };
    });
}
