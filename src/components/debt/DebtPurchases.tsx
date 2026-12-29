import { useMemo, useState } from 'react';
import {
  getCardSpending,
  getPurchaseImpact,
  getRecentPurchases,
  type Debt,
  type DebtStrategy,
  type PayoffPlan,
} from '../../../shared/debt.ts';
import { formatMoney, formatShortDate } from '../../../shared/finance.ts';
import type { CurrencyCode, Transaction, WaitingItem } from '../../../shared/types.ts';
import { DebtBankPanel } from './DebtBankPanel.tsx';

interface DebtPurchasesProps {
  userId: string;
  debts: Debt[];
  plan: PayoffPlan;
  strategy: DebtStrategy;
  extra: number;
  transactions: readonly Transaction[];
  waiting: readonly WaitingItem[];
  currency: CurrencyCode;
  today: string;
  onCheckPurchase: () => void;
}

interface Row {
  id: string;
  name: string;
  detail: string;
  amount: number;
}

const MAX_ROWS = 5;

export function DebtPurchases(props: DebtPurchasesProps) {
  const { userId, debts, plan, strategy, extra, transactions, waiting, currency, today, onCheckPurchase } = props;
  const [bankPayments, setBankPayments] = useState<Transaction[]>([]);

  const all = useMemo(() => [...transactions, ...bankPayments], [transactions, bankPayments]);
  const cardSpending = getCardSpending(all, debts, today);
  const rows = useMemo<Row[]>(
    () => [
      ...waiting.slice(0, MAX_ROWS).map((item) => ({
        id: item.id,
        name: item.item,
        detail: 'On your 24-hour list',
        amount: item.price,
      })),
      ...getRecentPurchases(all, debts, today)
        .slice(0, MAX_ROWS)
        .map((tx) => ({ id: tx.id, name: tx.description, detail: `Bought ${formatShortDate(tx.date)}`, amount: tx.amount })),
    ],
    [waiting, all, debts, today]
  );
  const impacts = useMemo(
    () => rows.map((row) => getPurchaseImpact(debts, strategy, extra, row.amount, plan)),
    [rows, debts, strategy, extra, plan]
  );

  return (
    <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Your purchases and your debt</h2>
          <p className="text-xs text-ink-muted">What each amount could do if a similar amount went toward debt next time.</p>
        </div>
        <button
          type="button"
          onClick={onCheckPurchase}
          className="min-h-[40px] px-4 rounded-xl border border-line hover:bg-surface-muted text-sm font-medium text-ink cursor-pointer"
        >
          Check a purchase
        </button>
      </div>

      {cardSpending > 0 && (
        <p className="rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-text">
          You spent {formatMoney(cardSpending, currency)} by card this month. If any of it was on a credit card, keep
          that amount aside for the bill so your debt does not grow.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No non-essential purchases in the last 30 days. Add transactions or connect a bank to see them here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row, i) => {
            const impact = impacts[i];
            return (
              <li key={row.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink break-words">{row.name}</p>
                  <p className="text-xs text-ink-muted">{row.detail}</p>
                  {impact && impact.interestSaved > 0 && (
                    <p className="mt-0.5 text-xs text-emerald-text">
                      Toward debt: saves {formatMoney(impact.interestSaved, currency)} in interest
                      {impact.monthsSooner > 0 &&
                        ` and ${impact.monthsSooner} ${impact.monthsSooner === 1 ? 'month' : 'months'}`}
                    </p>
                  )}
                </div>
                <span className="text-sm font-bold text-ink tabular-nums shrink-0">{formatMoney(row.amount, currency)}</span>
              </li>
            );
          })}
        </ul>
      )}

      <DebtBankPanel userId={userId} currency={currency} transactions={transactions} onRead={setBankPayments} />
    </section>
  );
}
