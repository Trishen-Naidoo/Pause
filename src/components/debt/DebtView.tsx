import { useMemo, useState } from 'react';
import { CreditCard, Eye, Loader2 } from 'lucide-react';
import { MAX_DEBT_AMOUNT, MAX_DEBTS, planPayoff, readNumber, type Debt } from '../../../shared/debt.ts';
import { getTodayISO } from '../../../shared/finance.ts';
import type { CurrencyCode, Transaction, WaitingItem } from '../../../shared/types.ts';
import { LegalSection } from '../LegalSection.tsx';
import { DebtForm } from './DebtForm.tsx';
import { DebtList } from './DebtList.tsx';
import { DebtPlan } from './DebtPlan.tsx';
import { DebtPurchases } from './DebtPurchases.tsx';
import { useDebts } from './useDebts.ts';

/** Everything here is read-only on purpose: this screen gets no way to change transactions or balances. */
interface DebtViewProps {
  userId: string;
  /** False for the judge test login, which keeps its data in this browser. */
  hasAccount: boolean;
  currency: CurrencyCode;
  transactions: readonly Transaction[];
  waiting: readonly WaitingItem[];
  leftThisMonth: number;
  onCheckPurchase: () => void;
}

function readExtra(text: string): { extra: number; extraError: string | null } {
  if (!text.trim()) return { extra: 0, extraError: null };
  const value = readNumber(text);
  return value === null || value > MAX_DEBT_AMOUNT
    ? { extra: 0, extraError: 'Enter an amount using numbers only.' }
    : { extra: value, extraError: null };
}

export function DebtView({
  userId,
  hasAccount,
  currency,
  transactions,
  waiting,
  leftThisMonth,
  onCheckPurchase,
}: DebtViewProps) {
  const { debts, storage, settings, loading, loadFailed, error, reload, save, remove, changeSettings } = useDebts(
    userId,
    hasAccount
  );
  const [editing, setEditing] = useState<Debt | null>(null);
  const today = getTodayISO();
  const { extra, extraError } = readExtra(settings.extra);
  const plan = useMemo(() => planPayoff(debts, settings.strategy, extra), [debts, settings.strategy, extra]);
  const minimumPlan = useMemo(() => planPayoff(debts, settings.strategy, 0), [debts, settings.strategy]);
  const isReady = !loading && !loadFailed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">Debt Deleter</h1>
          <p className="text-sm text-ink-secondary">Plan how to clear what you owe, and see what each purchase costs you.</p>
        </div>
        <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-soft text-emerald-text text-xs font-medium">
          <Eye className="w-3.5 h-3.5 shrink-0" />
          Read only: it cannot pay, move or change your money
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-crimson-soft px-4 py-3 text-sm text-crimson-text">
          {error}
        </p>
      )}
      {loading && (
        <p className="py-10 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your debts...
        </p>
      )}
      {loadFailed && !loading && (
        <div role="alert" className="rounded-2xl bg-surface border border-line p-6 text-center space-y-3">
          <p className="text-sm text-ink-secondary">Could not load your debts. Check your connection and try again.</p>
          <button
            type="button"
            onClick={reload}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {isReady && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6 items-start">
          <div className="space-y-6 min-w-0">
            {debts.length === 0 ? (
              <div className="rounded-2xl bg-surface border border-line py-12 px-6 text-center">
                <CreditCard className="w-8 h-8 text-ink-muted mx-auto" />
                <p className="mt-3 text-base font-medium text-ink">Add your first debt</p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Enter what you owe, the interest rate and the minimum payment to see when you could be debt-free.
                </p>
              </div>
            ) : (
              <>
                <DebtPlan
                  plan={plan}
                  minimumPlan={minimumPlan}
                  settings={settings}
                  extraError={extraError}
                  leftThisMonth={leftThisMonth}
                  extra={extra}
                  currency={currency}
                  today={today}
                  onChange={changeSettings}
                />
                <DebtList
                  debts={debts}
                  plan={plan}
                  strategy={settings.strategy}
                  transactions={transactions}
                  currency={currency}
                  today={today}
                  onEdit={setEditing}
                  onRemove={(id) => {
                    if (editing?.id === id) setEditing(null);
                    void remove(id);
                  }}
                />
              </>
            )}
            <DebtPurchases
              userId={userId}
              debts={debts}
              plan={plan}
              strategy={settings.strategy}
              extra={extra}
              transactions={transactions}
              waiting={waiting}
              currency={currency}
              today={today}
              onCheckPurchase={onCheckPurchase}
            />
          </div>
          <div className="space-y-3">
            {debts.length < MAX_DEBTS || editing ? (
              <DebtForm
                key={editing?.id ?? 'new'}
                currency={currency}
                editing={editing}
                onSave={async (fields, id) => {
                  const saved = await save(fields, id);
                  if (saved) setEditing(null);
                  return saved;
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <p className="text-sm text-ink-secondary">You have reached the limit of {MAX_DEBTS} debts.</p>
            )}
            {storage === 'device' && (
              <p className="px-1 text-xs text-ink-muted">Your debts are saved only in this browser for now.</p>
            )}
            <p className="px-1 text-xs text-ink-muted">
              Dates and interest are estimates. They assume your rates stay the same and you do not add new debt.
            </p>
          </div>
        </div>
      )}

      <LegalSection />
    </div>
  );
}
