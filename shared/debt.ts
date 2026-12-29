import { parseAmount } from './amount.ts';
import { ESSENTIAL_CATEGORIES, type Transaction } from './types.ts';

export type DebtKind = 'card' | 'loan' | 'other';
export type DebtStrategy = 'avalanche' | 'snowball';

/** A debt the user typed in. It is a planning note, and is never part of a PAUSE balance. */
export interface Debt {
  id: string;
  name: string;
  kind: DebtKind;
  /** What the user says they owe now. */
  balance: number;
  /** Yearly interest rate in percent. */
  annualRate: number;
  /** The least the lender accepts each month. */
  minimumPayment: number;
}

export type DebtFields = Omit<Debt, 'id'>;
export type DebtErrors = Partial<Record<keyof DebtFields, string>>;

export interface PayoffPlan {
  /** Months until every debt is clear, or null if it does not happen within 50 years. */
  months: number | null;
  totalInterest: number;
  /** Debts in the order they are cleared. */
  cleared: { id: string; month: number }[];
  /** Total owed today and after each month. */
  balances: number[];
}

export interface PurchaseImpact {
  monthsSooner: number;
  interestSaved: number;
}

export const DEBT_KINDS: { id: DebtKind; label: string }[] = [
  { id: 'card', label: 'Credit card' },
  { id: 'loan', label: 'Loan' },
  { id: 'other', label: 'Other' },
];

export const MAX_DEBTS = 30;
export const MAX_DEBT_AMOUNT = 100_000_000;
const MAX_NAME = 80;
const MAX_RATE = 100;
const MAX_MONTHS = 600;
const PURCHASE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MATCH_LENGTH = 3;
const GENERIC_DEBT_PAYMENT = /credit card (bill|payment)|loan (re)?payment|\bemi\b/i;

const toCents = (value: number): number => Math.round(value * 100) / 100;

/** Reads a plain number such as 1200, "1,200" or "18.5". Returns null for anything else. */
export function readNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string' || !/^[\d.,\s]{1,20}$/.test(raw)) return null;
  const value = parseAmount(raw);
  return Number.isFinite(value) ? toCents(value) : null;
}

/** Checks everything the user typed about a debt and explains what to fix. */
export function validateDebt(raw: unknown): { value: DebtFields; errors: null } | { value: null; errors: DebtErrors } {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name =
    typeof input.name === 'string' ? input.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  const kind = DEBT_KINDS.find((item) => item.id === input.kind)?.id;
  const balance = readNumber(input.balance);
  const annualRate = readNumber(input.annualRate);
  const minimumPayment = readNumber(input.minimumPayment);
  const isAmount = (value: number | null): value is number =>
    value !== null && value >= 0.01 && value <= MAX_DEBT_AMOUNT;

  const errors: DebtErrors = {
    ...(name.length < 1 || name.length > MAX_NAME ? { name: 'Enter a name of up to 80 characters.' } : {}),
    ...(kind ? {} : { kind: 'Choose a type of debt.' }),
    ...(isAmount(balance) ? {} : { balance: 'Enter the amount you owe, above zero.' }),
    ...(annualRate !== null && annualRate >= 0 && annualRate <= MAX_RATE
      ? {}
      : { annualRate: 'Enter a yearly rate from 0 to 100.' }),
    ...(isAmount(minimumPayment) ? {} : { minimumPayment: 'Enter your minimum monthly payment, above zero.' }),
  };
  if (!kind || !isAmount(balance) || annualRate === null || !isAmount(minimumPayment) || Object.keys(errors).length) {
    return { value: null, errors };
  }
  return { value: { name, kind, balance, annualRate, minimumPayment }, errors: null };
}

/** Puts the debt to focus on first: the highest rate (avalanche) or the smallest balance (snowball). */
export function orderDebts(debts: readonly Debt[], strategy: DebtStrategy): Debt[] {
  const byRate = (a: Debt, b: Debt) => b.annualRate - a.annualRate;
  const byBalance = (a: Debt, b: Debt) => a.balance - b.balance;
  return [...debts].sort((a, b) =>
    strategy === 'avalanche' ? byRate(a, b) || byBalance(a, b) : byBalance(a, b) || byRate(a, b)
  );
}

/** Adds one month of interest and pays the minimums, then puts the rest toward the first debts. */
function payOneMonth(ordered: Debt[], owed: number[], budget: number): { owed: number[]; interest: number } {
  const charges = ordered.map((debt, i) => toCents((owed[i] * debt.annualRate) / 1200));
  const due = owed.map((amount, i) => amount + charges[i]);
  const minimums = ordered.map((debt, i) => Math.min(due[i], debt.minimumPayment));
  const spare = Math.max(0, budget - minimums.reduce((sum, n) => sum + n, 0));
  const result = due.reduce<{ owed: number[]; spare: number }>(
    (acc, amount, i) => {
      const left = amount - minimums[i];
      const extra = Math.min(left, acc.spare);
      return { owed: [...acc.owed, toCents(left - extra)], spare: acc.spare - extra };
    },
    { owed: [], spare }
  );
  return { owed: result.owed, interest: charges.reduce((sum, n) => sum + n, 0) };
}

/**
 * Works out a payoff plan. The monthly total stays the same, so when one debt is cleared its payment
 * moves to the next one. This is an estimate only: nothing is paid and no debt is changed.
 */
export function planPayoff(
  debts: readonly Debt[],
  strategy: DebtStrategy,
  extraMonthly: number,
  oneTimeExtra = 0
): PayoffPlan {
  const ordered = orderDebts(debts, strategy);
  const monthly = ordered.reduce((sum, debt) => sum + debt.minimumPayment, 0) + Math.max(0, extraMonthly);
  const total = (amounts: number[]) => toCents(amounts.reduce((sum, n) => sum + n, 0));
  const cleared: PayoffPlan['cleared'] = [];
  const balances = [total(ordered.map((debt) => debt.balance))];
  let owed = ordered.map((debt) => debt.balance);
  let interest = 0;

  for (let month = 1; month <= MAX_MONTHS && balances[balances.length - 1] > 0; month += 1) {
    const before = owed;
    const paid = payOneMonth(ordered, before, monthly + (month === 1 ? Math.max(0, oneTimeExtra) : 0));
    owed = paid.owed;
    interest += paid.interest;
    ordered.forEach((debt, i) => {
      if (before[i] > 0 && owed[i] <= 0) cleared.push({ id: debt.id, month });
    });
    balances.push(total(owed));
  }

  const isClear = balances[balances.length - 1] <= 0;
  return { months: isClear ? balances.length - 1 : null, totalInterest: toCents(interest), cleared, balances };
}

/** What would change if an amount went toward debt instead of a purchase. Null if there is no end date. */
export function getPurchaseImpact(
  debts: readonly Debt[],
  strategy: DebtStrategy,
  extraMonthly: number,
  amount: number,
  current: PayoffPlan = planPayoff(debts, strategy, extraMonthly)
): PurchaseImpact | null {
  const withAmount = planPayoff(debts, strategy, extraMonthly, amount);
  if (current.months === null || withAmount.months === null) return null;
  return {
    monthsSooner: Math.max(0, current.months - withAmount.months),
    interestSaved: Math.max(0, toCents(current.totalInterest - withAmount.totalInterest)),
  };
}

/** True if the description has the debt's name as whole words, so "Car" does not match "Carrefour". */
function namesDebt(tx: Transaction, debt: Debt): boolean {
  if (debt.name.length < MIN_MATCH_LENGTH) return false;
  const name = debt.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`, 'iu').test(tx.description);
}

const isDebtPayment = (tx: Transaction, debts: readonly Debt[]): boolean =>
  GENERIC_DEBT_PAYMENT.test(tx.description) || debts.some((debt) => namesDebt(tx, debt));

/** Payments this month whose description contains the debt's name. */
export function getPaidThisMonth(transactions: readonly Transaction[], debt: Debt, today: string): number {
  return toCents(
    transactions
      .filter((tx) => tx.type === 'expense' && tx.date.slice(0, 7) === today.slice(0, 7) && tx.date <= today)
      .filter((tx) => namesDebt(tx, debt))
      .reduce((sum, tx) => sum + tx.amount, 0)
  );
}

/** Non-essential purchases from the last 30 days, largest first. */
export function getRecentPurchases(
  transactions: readonly Transaction[],
  debts: readonly Debt[],
  today: string
): Transaction[] {
  const start = new Date(Date.parse(today) - PURCHASE_DAYS * DAY_MS).toISOString().slice(0, 10);
  return transactions
    .filter((tx) => tx.type === 'expense' && tx.date > start && tx.date <= today)
    .filter((tx) => !ESSENTIAL_CATEGORIES.includes(tx.category) && !isDebtPayment(tx, debts))
    .sort((a, b) => b.amount - a.amount);
}

/**
 * Card purchases this month. Setting this aside covers a credit card bill in full. Payments read from
 * a bank are left out, because banks do not say whether a card was used.
 */
export function getCardSpending(
  transactions: readonly Transaction[],
  debts: readonly Debt[],
  today: string
): number {
  return toCents(
    transactions
      .filter((tx) => tx.type === 'expense' && tx.paymentMethod === 'Card' && !tx.id.startsWith('bank-'))
      .filter((tx) => tx.date.slice(0, 7) === today.slice(0, 7) && tx.date <= today && !isDebtPayment(tx, debts))
      .reduce((sum, tx) => sum + tx.amount, 0)
  );
}

/** The month a plan ends, such as "March 2028". */
export function getPayoffMonth(months: number, today: string): string {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
