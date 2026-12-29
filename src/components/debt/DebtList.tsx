import { Pencil, Trash2 } from 'lucide-react';
import {
  DEBT_KINDS,
  getPaidThisMonth,
  getPayoffMonth,
  orderDebts,
  type Debt,
  type DebtStrategy,
  type PayoffPlan,
} from '../../../shared/debt.ts';
import { formatMoney } from '../../../shared/finance.ts';
import type { CurrencyCode, Transaction } from '../../../shared/types.ts';

interface DebtListProps {
  debts: Debt[];
  plan: PayoffPlan;
  strategy: DebtStrategy;
  transactions: readonly Transaction[];
  currency: CurrencyCode;
  today: string;
  onEdit: (debt: Debt) => void;
  onRemove: (id: string) => void;
}

const ICON_BUTTON =
  'min-h-[40px] min-w-[40px] rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink inline-flex items-center justify-center cursor-pointer';

export function DebtList({
  debts,
  plan,
  strategy,
  transactions,
  currency,
  today,
  onEdit,
  onRemove,
}: DebtListProps) {
  return (
    <section className="rounded-2xl bg-surface border border-line p-6">
      <h2 className="text-base font-semibold text-ink">Your debts, in the order to focus on</h2>
      <p className="text-xs text-ink-muted">
        Pay the minimum on all of them, and put anything extra toward the first one.
      </p>
      <ol className="mt-3 divide-y divide-line">
        {orderDebts(debts, strategy).map((debt, index) => {
          const clearedIn = plan.cleared.find((item) => item.id === debt.id)?.month;
          const paid = getPaidThisMonth(transactions, debt, today);
          return (
            <li key={debt.id} className="py-4 last:pb-0 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-ink break-words">
                  {index + 1}. {debt.name}
                  {index === 0 && (
                    <span className="ml-2 px-2 py-0.5 rounded-md bg-emerald-soft text-emerald-text text-xs font-medium">
                      Focus here
                    </span>
                  )}
                </p>
                <p className="text-xs text-ink-secondary tabular-nums">
                  {DEBT_KINDS.find((kind) => kind.id === debt.kind)?.label} · {debt.annualRate}% a year ·{' '}
                  {formatMoney(debt.minimumPayment, currency)} minimum
                </p>
                <p className="text-xs text-ink-muted">
                  {clearedIn ? `Clear by ${getPayoffMonth(clearedIn, today)}` : 'No end date at this pace'}
                </p>
                {paid > 0 && (
                  <p className="text-xs text-emerald-text">
                    {formatMoney(paid, currency)} paid this month, found in your Ledger. Update what you owe when your
                    next statement arrives.
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold text-ink tabular-nums">{formatMoney(debt.balance, currency)}</p>
                <div className="mt-1 flex justify-end">
                  <button type="button" onClick={() => onEdit(debt)} aria-label={`Edit ${debt.name}`} className={ICON_BUTTON}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(debt.id)}
                    aria-label={`Remove ${debt.name} from the plan`}
                    className={ICON_BUTTON}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
