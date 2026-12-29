import { useState } from 'react';
import {
  Check,
  ArrowRight,
  RotateCcw,
  Trash2,
  Wallet,
  PiggyBank,
  ShieldCheck,
  FileSpreadsheet,
  PieChart,
} from 'lucide-react';
import type { CoachAction, CurrencyCode, DebitAccount } from '../types.ts';
import { formatMoney } from '../utils/finance.ts';

const ACCOUNT_OPTIONS: { id: DebitAccount; label: string; shortLabel: string; Icon: typeof Wallet }[] = [
  { id: 'personal', label: 'Personal spending', shortLabel: 'Personal', Icon: Wallet },
  { id: 'savings', label: 'Total savings account', shortLabel: 'Total savings', Icon: PiggyBank },
  { id: 'emergency', label: 'Emergency funds', shortLabel: 'Emergency', Icon: ShieldCheck },
];

export function formatAccountLabel(account?: DebitAccount): string {
  if (account === 'savings') return 'Total savings account';
  if (account === 'emergency') return 'Emergency funds';
  return 'Personal spending';
}

interface CoachActionCardsProps {
  messageId: string;
  actions: CoachAction[];
  interactive: boolean;
  currency?: CurrencyCode;
  onConfirmAction: (messageId: string, action: CoachAction) => void;
  onDismissAction: (messageId: string, action: CoachAction) => void;
  onUndoAction: (messageId: string, action: CoachAction) => void;
  onSwitchDebitAccount: (messageId: string, action: CoachAction, account: DebitAccount) => void;
  onSwitchIncomeMode?: (messageId: string, action: CoachAction, mode: 'split' | DebitAccount) => void;
}

type ImportAction = Extract<CoachAction, { kind: 'import_transactions' }>;

function ImportTransactionsCard({
  messageId,
  act,
  interactive,
  currency,
  onConfirmAction,
  onDismissAction,
  onUndoAction,
}: {
  messageId: string;
  act: ImportAction;
  interactive: boolean;
  currency: CurrencyCode;
  onConfirmAction: (messageId: string, action: CoachAction) => void;
  onDismissAction: (messageId: string, action: CoachAction) => void;
  onUndoAction: (messageId: string, action: CoachAction) => void;
}) {
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(act.items.map((_, idx) => idx))
  );
  const [expenseAccount, setExpenseAccount] = useState<DebitAccount>('personal');

  const isApplied = act.status === 'applied';
  const isDismissed = act.status === 'dismissed';
  const isUndone = act.status === 'undone';

  const activeItems = act.items.filter((_, idx) => (isApplied || isUndone ? true : selected.has(idx)));
  const totalIncome = activeItems
    .filter((i) => i.type === 'income')
    .reduce((sum, i) => sum + i.amount, 0);
  const totalExpense = activeItems
    .filter((i) => i.type === 'expense')
    .reduce((sum, i) => sum + i.amount, 0);

  function toggleIndex(idx: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  function handleConfirm() {
    const chosen = act.items
      .filter((_, idx) => selected.has(idx))
      .map((item) =>
        item.type === 'expense' ? { ...item, debitAccount: expenseAccount } : item
      );
    if (chosen.length === 0) return;
    onConfirmAction(messageId, {
      ...act,
      items: chosen,
    });
  }

  const allSelected = selected.size === act.items.length && act.items.length > 0;

  return (
    <div className="rounded-xl bg-surface border border-emerald-brand/30 px-3.5 py-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0 mt-0.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-text">
              {isUndone
                ? 'Import undone'
                : isApplied
                  ? 'Imported to Ledger'
                  : isDismissed
                    ? 'Import dismissed'
                    : 'Spreadsheet ready to import'}
            </p>
            <p className="text-xs font-medium text-ink truncate">
              {act.fileName ? act.fileName : act.label}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] tabular-nums">
              <span className="text-ink-muted">
                {activeItems.length} {activeItems.length === 1 ? 'row' : 'rows'}
              </span>
              {totalIncome > 0 && (
                <span className="font-semibold text-emerald-text">
                  +{formatMoney(totalIncome, currency)} income
                </span>
              )}
              {totalExpense > 0 && (
                <span className="font-semibold text-crimson-text">
                  -{formatMoney(totalExpense, currency)} expenses
                </span>
              )}
            </div>
          </div>
        </div>

        {isUndone ? (
          <span className="text-xs text-ink-muted shrink-0">Undone</span>
        ) : isApplied && interactive && act.importedTxIds?.length ? (
          <button
            type="button"
            onClick={() => onUndoAction(messageId, act)}
            className="min-h-[28px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Undo import</span>
          </button>
        ) : isApplied ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text shrink-0">
            <Check className="w-3.5 h-3.5" />
            Imported
          </span>
        ) : null}
      </div>

      {!isDismissed && (
        <div className="max-h-56 overflow-y-auto rounded-lg border border-line divide-y divide-line">
          {act.items.map((item, idx) => {
            const isIncome = item.type === 'income';
            const checked = isApplied || isUndone ? true : selected.has(idx);
            const editable = !isApplied && !isUndone && interactive;
            return (
              <label
                key={`${item.date}-${item.description}-${idx}`}
                className={`flex items-center gap-2 px-2.5 py-2 text-xs transition-colors ${
                  editable ? 'cursor-pointer' : ''
                } ${
                  isIncome
                    ? 'border-l-4 border-l-emerald-brand bg-emerald-soft/45'
                    : 'border-l-4 border-l-crimson-brand bg-crimson-soft/35'
                } ${!checked ? 'opacity-50' : ''}`}
              >
                {editable && (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleIndex(idx)}
                    className="rounded border-line text-emerald-brand focus:ring-emerald-brand shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-medium text-ink truncate">{item.description}</span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                        isIncome ? 'text-emerald-text' : 'text-crimson-text'
                      }`}
                    >
                      {isIncome ? 'Income' : 'Expense'}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted truncate">
                    {item.date} · {item.category}
                  </p>
                </div>
                <span
                  className={`font-semibold tabular-nums shrink-0 ${
                    isIncome ? 'text-emerald-text' : 'text-crimson-text'
                  }`}
                >
                  {isIncome ? '+' : '-'}
                  {formatMoney(item.amount, currency)}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {!isApplied && !isUndone && !isDismissed && interactive && (
        <div className="space-y-2 pt-0.5">
          {act.items.some((i) => i.type === 'expense') && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-ink-secondary">
                Debit imported expenses from:
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {ACCOUNT_OPTIONS.map((opt) => {
                  const active = expenseAccount === opt.id;
                  const Icon = opt.Icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExpenseAccount(opt.id)}
                      className={`min-h-[32px] px-1.5 sm:px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer min-w-0 ${
                        active
                          ? 'bg-emerald-brand border-emerald-brand text-white'
                          : 'bg-canvas border-line text-ink-secondary hover:border-emerald-brand hover:text-ink'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{opt.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                setSelected(allSelected ? new Set() : new Set(act.items.map((_, i) => i)))
              }
              className="text-[11px] font-medium text-ink-secondary hover:text-ink underline underline-offset-2 cursor-pointer"
            >
              {allSelected ? 'Deselect all' : 'Select all'}
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={handleConfirm}
                className="min-h-[32px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>
                  Import {selected.size} to Ledger
                </span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDismissAction(messageId, act)}
                className="min-h-[32px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CoachActionCards({
  messageId,
  actions,
  interactive,
  currency = 'MUR',
  onConfirmAction,
  onDismissAction,
  onUndoAction,
  onSwitchDebitAccount,
  onSwitchIncomeMode,
}: CoachActionCardsProps) {
  if (!actions || actions.length === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-line space-y-2.5">
      {actions.map((act) => {
        const isApplied = act.status === 'applied';
        const isDismissed = act.status === 'dismissed';
        const isUndone = act.status === 'undone';

        // Auto-logged expense transaction card with live debit-account switcher
        if (act.kind === 'add_transaction' && act.txType === 'expense') {
          const activeAccount: DebitAccount = act.debitAccount ?? 'personal';
          return (
            <div
              key={act.id}
              className="rounded-xl bg-surface border border-emerald-brand/30 px-3.5 py-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-text">
                    {isUndone ? 'Expense undone' : isApplied ? 'Expense logged' : 'Suggested expense'}
                  </p>
                  <p className="text-xs font-medium text-ink">{act.label}</p>
                </div>
                {isUndone ? (
                  <span className="text-xs text-ink-muted shrink-0">Undone</span>
                ) : isApplied && interactive && act.txId ? (
                  <button
                    type="button"
                    onClick={() => onUndoAction(messageId, act)}
                    className="min-h-[28px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                ) : isApplied ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    Logged
                  </span>
                ) : null}
              </div>

              {!isUndone && !isDismissed && interactive && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-secondary">
                    {act.accountSpecified
                      ? 'Debited from (tap to switch account):'
                      : 'Which account should this be debited from?'}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ACCOUNT_OPTIONS.map((opt) => {
                      const selected = activeAccount === opt.id;
                      const Icon = opt.Icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSwitchDebitAccount(messageId, act, opt.id)}
                          className={`min-h-[34px] px-1.5 sm:px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer min-w-0 ${
                            selected
                              ? 'bg-emerald-brand border-emerald-brand text-white'
                              : 'bg-canvas border-line text-ink-secondary hover:border-emerald-brand hover:text-ink'
                          }`}
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          <span className="truncate">{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isApplied && !isUndone && !isDismissed && interactive && !act.txId && (
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(messageId, act)}
                    className="min-h-[30px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Save now</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissAction(messageId, act)}
                    className="min-h-[30px] px-2 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          );
        }

        // Auto-logged income transaction card with Split vs Personal/Savings/Emergency chooser
        if (act.kind === 'add_transaction' && act.txType === 'income') {
          const isSplit = !act.skipAllocation;
          const activeTarget: DebitAccount = act.targetAccount ?? 'personal';
          return (
            <div
              key={act.id}
              className="rounded-xl bg-surface border border-emerald-brand/30 px-3.5 py-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-text">
                    {isUndone ? 'Income undone' : isApplied ? 'Income logged' : 'Suggested income'}
                  </p>
                  <p className="text-xs font-medium text-ink">{act.label}</p>
                </div>
                {isUndone ? (
                  <span className="text-xs text-ink-muted shrink-0">Undone</span>
                ) : isApplied && interactive && act.txId ? (
                  <button
                    type="button"
                    onClick={() => onUndoAction(messageId, act)}
                    className="min-h-[28px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                ) : isApplied ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                ) : null}
              </div>

              {!isUndone && !isDismissed && interactive && onSwitchIncomeMode && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-secondary">
                    {act.accountSpecified
                      ? 'Allocated to (tap to switch):'
                      : 'Where should this income go?'}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSwitchIncomeMode(messageId, act, 'split')}
                      className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        isSplit
                          ? 'bg-emerald-brand border-emerald-brand text-white'
                          : 'bg-canvas border-line text-ink-secondary hover:border-emerald-brand hover:text-ink'
                      }`}
                    >
                      <PieChart className="w-3 h-3 shrink-0" />
                      <span className="truncate">Auto-split</span>
                    </button>
                    {ACCOUNT_OPTIONS.map((opt) => {
                      const selected = !isSplit && activeTarget === opt.id;
                      const Icon = opt.Icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSwitchIncomeMode(messageId, act, opt.id)}
                          className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                            selected
                              ? 'bg-emerald-brand border-emerald-brand text-white'
                              : 'bg-canvas border-line text-ink-secondary hover:border-emerald-brand hover:text-ink'
                          }`}
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          <span className="truncate">{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isApplied && !isUndone && !isDismissed && interactive && !act.txId && (
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(messageId, act)}
                    className="min-h-[30px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Confirm & save</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissAction(messageId, act)}
                    className="min-h-[30px] px-2 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          );
        }

        // Auto-logged income or auto-updated transaction card
        if (act.kind === 'add_transaction' || act.kind === 'update_transaction') {
          return (
            <div
              key={act.id}
              className="rounded-xl bg-surface border border-line px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-text">
                  {isUndone
                    ? 'Change undone'
                    : act.kind === 'update_transaction'
                      ? isApplied
                        ? 'Transaction updated'
                        : 'Suggested update'
                      : isApplied
                        ? 'Income logged'
                        : 'Suggested income'}
                </p>
                <p className="text-xs font-medium text-ink">{act.label}</p>
              </div>

              {isUndone ? (
                <span className="text-xs text-ink-muted shrink-0">Undone</span>
              ) : isApplied ? (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                  {interactive && (
                    <button
                      type="button"
                      onClick={() => onUndoAction(messageId, act)}
                      className="min-h-[28px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>
              ) : isDismissed ? (
                <span className="text-xs text-ink-muted shrink-0">Dismissed</span>
              ) : interactive ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(messageId, act)}
                    className="min-h-[32px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Confirm</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissAction(messageId, act)}
                    className="min-h-[32px] px-2 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              ) : null}
            </div>
          );
        }

        // Delete confirmation card (always requires explicit confirmation)
        if (act.kind === 'delete_transaction') {
          return (
            <div
              key={act.id}
              className="rounded-xl bg-surface border border-crimson-brand/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-crimson-text">
                  {isApplied ? 'Transaction deleted' : 'Confirm deletion'}
                </p>
                <p className="text-xs font-medium text-ink">{act.label}</p>
              </div>
              {isApplied ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  Deleted
                </span>
              ) : isDismissed ? (
                <span className="text-xs text-ink-muted shrink-0">Kept</span>
              ) : interactive ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(messageId, act)}
                    className="min-h-[32px] px-3 rounded-lg bg-crimson-brand hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissAction(messageId, act)}
                    className="min-h-[32px] px-2 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </div>
          );
        }

        // Bulk Excel / CSV spreadsheet import preview card
        if (act.kind === 'import_transactions') {
          return (
            <ImportTransactionsCard
              key={act.id}
              messageId={messageId}
              act={act}
              interactive={interactive}
              currency={currency}
              onConfirmAction={onConfirmAction}
              onDismissAction={onDismissAction}
              onUndoAction={onUndoAction}
            />
          );
        }

        // Waiting / budget split / goal deposit confirmation cards
        return (
          <div
            key={act.id}
            className="rounded-xl bg-surface border border-line px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-text">
                {act.kind === 'add_waiting'
                  ? '24-hour pause'
                  : act.kind === 'update_budget_split'
                    ? 'Budget split update'
                    : 'Goal deposit'}
              </p>
              <p className="text-xs font-medium text-ink">{act.label}</p>
            </div>
            {isApplied ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text shrink-0">
                <Check className="w-3.5 h-3.5" />
                Applied
              </span>
            ) : isDismissed ? (
              <span className="text-xs text-ink-muted shrink-0">Dismissed</span>
            ) : interactive ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onConfirmAction(messageId, act)}
                  className="min-h-[32px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Confirm</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismissAction(messageId, act)}
                  aria-label="Dismiss suggested action"
                  className="min-h-[32px] px-2 rounded-lg border border-line hover:bg-surface-muted text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
