import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Search, X, Sparkles, ScanLine } from 'lucide-react';
import { getUiCopy } from '../../shared/i18n.ts';
import type { AppLanguageCode } from '../../shared/languages.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  TRANSACTION_CATEGORIES,
  type BudgetPlan,
  type CurrencyCode,
  type DebitAccount,
  type IncomeFrequency,
  type PaymentMethod,
  type ScannedReceipt,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
} from '../../shared/types.ts';
import {
  computeAllocationSplit,
  computeAllocationSplitForTransaction,
  formatMoney,
  formatShortDate,
  getEffectiveSplitPcts,
  getTodayISO,
  hasCustomTransactionSplit,
} from '../../shared/finance.ts';
import { DocumentParseButton } from './DocumentParseButton.tsx';
import { QuickTranslateAction } from './QuickTranslateAction.tsx';

interface TransactionsViewProps {
  transactions: Transaction[];
  budget: BudgetPlan;
  accountBalances: {
    personal: number;
    savings: number;
    emergency: number;
  };
  currency: CurrencyCode;
  showAddModal: boolean;
  onCloseAddModal: () => void;
  onOpenAddModal: () => void;
  onSaveTransaction: (tx: Transaction, isEdit: boolean) => void;
  onDeleteTransaction: (id: string) => void;
  onOpenCoach: () => void;
  onOpenScanReceipt?: () => void;
  language?: AppLanguageCode;
  demoMode?: boolean;
}

export function TransactionsView({
  transactions,
  budget,
  accountBalances,
  currency,
  showAddModal,
  onCloseAddModal,
  onOpenAddModal,
  onSaveTransaction,
  onDeleteTransaction,
  onOpenCoach,
  onOpenScanReceipt,
  language = 'en-IN',
  demoMode = false,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'month' | '30d'>('all');

  const [editing, setEditing] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<TransactionCategory>('Food');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');
  const [debitAccount, setDebitAccount] = useState<DebitAccount>('personal');
  const [incomeFrequency, setIncomeFrequency] = useState<IncomeFrequency>('one_time');
  const [targetAccount, setTargetAccount] = useState<DebitAccount>('personal');
  const defaultPcts = getEffectiveSplitPcts(budget);
  const [splitMode, setSplitMode] = useState<'auto' | 'none' | 'custom'>('auto');
  const [customSav, setCustomSav] = useState(String(defaultPcts.savingsPct));
  const [customPer, setCustomPer] = useState(String(defaultPcts.personalPct));
  const [customEm, setCustomEm] = useState(String(defaultPcts.emergencyPct));
  const [formError, setFormError] = useState<string | null>(null);

  const isModalOpen = showAddModal || editing !== null;

  function openNew(defaultType: TransactionType = 'expense') {
    const pcts = getEffectiveSplitPcts(budget);
    setEditing(null);
    setTxType(defaultType);
    setCategory(defaultType === 'income' ? 'Salary' : 'Food');
    setAmount('');
    setDescription('');
    setDate(getTodayISO());
    setPaymentMethod('Card');
    setDebitAccount('personal');
    setIncomeFrequency('one_time');
    setTargetAccount('personal');
    setSplitMode('auto');
    setCustomSav(String(pcts.savingsPct));
    setCustomPer(String(pcts.personalPct));
    setCustomEm(String(pcts.emergencyPct));
    setFormError(null);
    onOpenAddModal();
  }

  function openFromParsedDocument(doc: ScannedReceipt) {
    setEditing(null);
    setTxType('expense');
    setCategory(EXPENSE_CATEGORIES.includes(doc.category) ? doc.category : 'Other');
    setAmount(doc.amount > 0 ? String(doc.amount) : '');
    setDescription((doc.description || doc.merchant || '').slice(0, 160));
    setDate(/^\d{4}-\d{2}-\d{2}$/.test(doc.date) ? doc.date : getTodayISO());
    setPaymentMethod(PAYMENT_METHODS.includes(doc.paymentMethod) ? doc.paymentMethod : 'Card');
    setDebitAccount('personal');
    setFormError(null);
    onOpenAddModal();
  }

  function openEdit(tx: Transaction) {
    const pcts = getEffectiveSplitPcts(budget);
    setEditing(tx);
    setTxType(tx.type);
    setCategory(tx.category);
    setAmount(String(tx.amount));
    setDescription(tx.description);
    setDate(tx.date);
    setPaymentMethod(tx.paymentMethod);
    setDebitAccount(tx.debitAccount ?? 'personal');
    setIncomeFrequency(tx.incomeFrequency === 'monthly' ? 'monthly' : 'one_time');
    setTargetAccount(tx.targetAccount ?? 'personal');
    if (tx.type === 'income' && tx.skipAllocation) {
      setSplitMode('none');
      setCustomSav(String(pcts.savingsPct));
      setCustomPer(String(pcts.personalPct));
      setCustomEm(String(pcts.emergencyPct));
    } else if (hasCustomTransactionSplit(tx)) {
      setSplitMode('custom');
      setCustomSav(String(tx.customSavingsPct ?? 0));
      setCustomPer(String(tx.customPersonalPct ?? 0));
      setCustomEm(String(tx.customEmergencyPct ?? 0));
    } else {
      setSplitMode('auto');
      setCustomSav(String(pcts.savingsPct));
      setCustomPer(String(pcts.personalPct));
      setCustomEm(String(pcts.emergencyPct));
    }
    setFormError(null);
  }

  function closeModal() {
    setEditing(null);
    setFormError(null);
    onCloseAddModal();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const num = Number(amount);
    const desc = description.trim();

    if (!desc) {
      setFormError('Enter a short description.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setFormError('Enter an amount greater than zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setFormError('Choose a valid date.');
      return;
    }

    const sPct = Math.round(Number(customSav) || 0);
    const pPct = Math.round(Number(customPer) || 0);
    const ePct = Math.round(Number(customEm) || 0);
    if (txType === 'income' && splitMode === 'custom') {
      if (sPct < 0 || pPct < 0 || ePct < 0 || sPct > 100 || pPct > 100 || ePct > 100) {
        setFormError('Custom split percentages must be between 0 and 100.');
        return;
      }
      if (sPct + pPct + ePct !== 100) {
        setFormError(`Custom split must total 100% (currently ${sPct + pPct + ePct}%).`);
        return;
      }
    }

    const newPrefix = txType === 'income' && incomeFrequency === 'monthly' ? 'tx-rec-' : 'tx-';
    const tx: Transaction = {
      id: editing ? editing.id : `${newPrefix}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type: txType,
      category,
      amount: Math.round(num * 100) / 100,
      description: desc.slice(0, 160),
      date,
      paymentMethod,
      ...(txType === 'expense' ? { debitAccount } : {}),
      ...(txType === 'income' ? { incomeFrequency } : {}),
      ...(txType === 'income' && splitMode === 'none'
        ? { skipAllocation: true, targetAccount }
        : {}),
      ...(txType === 'income' && splitMode === 'custom'
        ? {
            customSavingsPct: sPct,
            customPersonalPct: pPct,
            customEmergencyPct: ePct,
          }
        : {}),
      createdAt: editing ? editing.createdAt : Date.now(),
    };
    onSaveTransaction(tx, Boolean(editing));
    closeModal();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const currentMonth = getTodayISO().slice(0, 7);
    const thirtyAgo = new Date();
    thirtyAgo.setDate(thirtyAgo.getDate() - 30);
    const thirtyAgoISO = thirtyAgo.toISOString().slice(0, 10);

    return [...transactions]
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (dateFilter === 'month' && !tx.date.startsWith(currentMonth)) return false;
        if (dateFilter === '30d' && tx.date < thirtyAgoISO) return false;
        if (q && !tx.description.toLowerCase().includes(q) && !tx.category.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  }, [transactions, search, typeFilter, categoryFilter, dateFilter]);

  const totalIn = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalOut = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  return (
    <div className="space-y-6">
      {/* Action header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
            {getUiCopy(language).pages.transactions.title}
          </h1>
          <p className="text-sm text-ink-secondary">
            {getUiCopy(language).pages.transactions.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DocumentParseButton
            currency={currency}
            demoMode={demoMode}
            onParsedReview={openFromParsedDocument}
          />
          {onOpenScanReceipt && (
            <button
              type="button"
              onClick={onOpenScanReceipt}
              className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:border-emerald-brand text-sm font-medium text-ink inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ScanLine className="w-4 h-4 text-emerald-brand" />
              <span>Scan receipt</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openNew('income')}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink transition-colors whitespace-nowrap cursor-pointer"
          >
            + Add income
          </button>
          <button
            type="button"
            onClick={() => openNew('expense')}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add expense</span>
          </button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="rounded-2xl bg-surface border border-line p-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description or category"
            className="w-full min-h-[40px] pl-10 pr-3 rounded-xl bg-canvas border border-line text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-muted">
          {(['all', 'income', 'expense'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                typeFilter === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="w-full grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 sm:contents">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[40px] w-full sm:w-auto px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
          >
            <option value="all">All categories</option>
            {TRANSACTION_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as 'all' | 'month' | '30d')}
            className="min-h-[40px] w-full sm:w-auto px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
          >
            <option value="all">All dates</option>
            <option value="month">This month</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
      </div>

      {/* Filtered summary row */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm px-1">
        <span className="text-ink-secondary tabular-nums">
          {filtered.length} transactions
        </span>
        <span className="text-emerald-text font-semibold tabular-nums">
          Income +{formatMoney(totalIn, currency)}
        </span>
        <span className="text-crimson-text font-semibold tabular-nums">
          Expenses -{formatMoney(totalOut, currency)}
        </span>
      </div>

      {/* Table / list */}
      <div className="rounded-2xl bg-surface border border-line overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-base font-medium text-ink">No matching transactions</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Try clearing your filters or record a new income or expense.
            </p>
            <button
              type="button"
              onClick={() => openNew('expense')}
              className="mt-5 min-h-[42px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium cursor-pointer"
            >
              Add transaction
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-xs font-medium text-ink-muted">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Category</th>
                  <th className="py-3 px-4 hidden md:table-cell">Method</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((tx) => {
                  const isIncome = tx.type === 'income';
                  return (
                    <tr
                      key={tx.id}
                      className={`border-l-4 transition-colors ${
                        isIncome
                          ? 'border-l-emerald-brand bg-emerald-soft/45 hover:bg-emerald-soft/75'
                          : 'border-l-crimson-brand bg-crimson-soft/35 hover:bg-crimson-soft/65'
                      }`}
                    >
                      <td className="py-3 px-4 text-sm text-ink-secondary tabular-nums whitespace-nowrap">
                        {formatShortDate(tx.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink">{tx.description}</p>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                              isIncome ? 'text-emerald-text' : 'text-crimson-text'
                            }`}
                          >
                            {isIncome ? 'Income' : 'Expense'}
                          </span>
                          <QuickTranslateAction
                            text={tx.description}
                            language={language}
                            demoMode={demoMode}
                            compact
                          />
                        </div>
                        <p className="sm:hidden text-xs text-ink-muted">
                          {tx.category} · {tx.paymentMethod}
                        </p>
                        {tx.type === 'income' && (() => {
                          const freqTag = tx.incomeFrequency === 'monthly' ? 'Monthly income' : 'One-time income';
                          if (tx.skipAllocation) {
                            const targetLabel =
                              tx.targetAccount === 'savings'
                                ? 'Total savings account'
                                : tx.targetAccount === 'emergency'
                                  ? 'Emergency funds'
                                  : 'Personal spending';
                            return (
                              <p className="mt-0.5 text-[11px] text-ink-muted">
                                {freqTag} · No split · 100% to {targetLabel}
                              </p>
                            );
                          }
                          const split = computeAllocationSplitForTransaction(tx, budget);
                          const label = hasCustomTransactionSplit(tx) ? 'Custom split' : 'Split';
                          return (
                            <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                              {freqTag} · {label}: Total savings account {formatMoney(split.savings, currency)} · Personal {formatMoney(split.personal, currency)} · Emergency {formatMoney(split.emergency, currency)}
                            </p>
                          );
                        })()}
                        {tx.type === 'expense' && (
                          <p className="mt-0.5 text-[11px] text-ink-muted">
                            Debited from{' '}
                            {tx.debitAccount === 'savings'
                              ? 'Total savings account'
                              : tx.debitAccount === 'emergency'
                                ? 'Emergency funds'
                                : 'Personal spending'}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-sm text-ink-secondary hidden sm:table-cell whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 px-4 text-sm text-ink-muted hidden md:table-cell whitespace-nowrap">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`py-3 px-4 text-sm font-bold text-right tabular-nums whitespace-nowrap ${
                          isIncome ? 'text-emerald-text' : 'text-crimson-text'
                        }`}
                      >
                        {isIncome ? '+' : '-'}{formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-2 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(tx)}
                          aria-label={`Edit ${tx.description}`}
                          className="min-h-[36px] min-w-[36px] rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted inline-flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          aria-label={`Delete ${tx.description}`}
                          className="min-h-[36px] min-w-[36px] rounded-lg text-ink-muted hover:text-crimson-brand hover:bg-crimson-soft inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit transaction' : 'Add transaction'}
          className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="w-full sm:max-w-md max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink">
                {editing ? 'Edit transaction' : 'Add transaction'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted">
                {(['expense', 'income'] as TransactionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTxType(t);
                      setCategory(t === 'income' ? 'Salary' : 'Food');
                    }}
                    className={`min-h-[40px] rounded-lg text-sm font-medium capitalize transition-colors cursor-pointer ${
                      txType === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-amount" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Amount ({currency})
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums text-ink focus:border-emerald-brand"
                  />
                </div>
                <div>
                  <label htmlFor="tx-date" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Date
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-canvas border border-line text-sm tabular-nums text-ink focus:border-emerald-brand"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tx-desc" className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Description
                </label>
                <input
                  id="tx-desc"
                  type="text"
                  maxLength={160}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Groceries at Winners"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink focus:border-emerald-brand"
                />
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-category" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Category
                  </label>
                  <select
                    id="tx-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
                  >
                    {(txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-method" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Payment method
                  </label>
                  <select
                    id="tx-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              {txType === 'expense' && (
                <div className="rounded-xl bg-surface-muted/70 border border-line p-3.5 space-y-2.5">
                  <span className="block text-xs font-semibold text-ink">Debit from account</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {([
                      { id: 'personal', label: 'Personal spending', bal: accountBalances.personal },
                      { id: 'savings', label: 'Total savings account', bal: accountBalances.savings },
                      { id: 'emergency', label: 'Emergency funds', bal: accountBalances.emergency },
                    ] as const).map((acc) => {
                      const active = debitAccount === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setDebitAccount(acc.id)}
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-surface border-emerald-brand text-ink shadow-sm'
                              : 'bg-canvas border-line text-ink-secondary hover:text-ink'
                          }`}
                        >
                          <p className="text-xs font-semibold leading-tight">{acc.label}</p>
                          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                            {formatMoney(acc.bal, currency)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {txType === 'income' && (() => {
                const amtNum = Number(amount);
                const hasAmt = Number.isFinite(amtNum) && amtNum > 0;
                const pcts = getEffectiveSplitPcts(budget);
                const sPct = Math.max(0, Math.round(Number(customSav) || 0));
                const pPct = Math.max(0, Math.round(Number(customPer) || 0));
                const ePct = Math.max(0, Math.round(Number(customEm) || 0));
                const customTotal = sPct + pPct + ePct;

                const preview =
                  splitMode === 'none'
                    ? { savings: 0, personal: Math.round(amtNum), emergency: 0 }
                    : splitMode === 'custom'
                      ? {
                          savings: Math.round((amtNum * sPct) / 100),
                          personal: Math.round((amtNum * pPct) / 100),
                          emergency: Math.round((amtNum * ePct) / 100),
                        }
                      : computeAllocationSplit(amtNum, budget);

                return (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-surface-muted/70 border border-line p-3.5 space-y-2.5">
                      <div>
                        <span className="block text-xs font-semibold text-ink">
                          Is this one-time or monthly income?
                        </span>
                        <p className="text-[11px] text-ink-muted mt-0.5">
                          {incomeFrequency === 'one_time'
                            ? 'One-time income updates your accounts without changing Planned monthly income.'
                            : 'Monthly income updates your Planned monthly income in Budget Planner and on the Dashboard.'}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-canvas border border-line">
                        {([
                          { id: 'one_time', label: 'One-time income' },
                          { id: 'monthly', label: 'Monthly income' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setIncomeFrequency(opt.id)}
                            className={`min-h-[36px] px-1.5 sm:px-2.5 rounded-md text-[11px] sm:text-xs font-medium leading-tight transition-colors cursor-pointer ${
                              incomeFrequency === opt.id
                                ? 'bg-surface text-ink shadow-sm'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-surface-muted/70 border border-line p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {incomeFrequency === 'one_time' ? 'Split this income?' : 'Income breakdown'}
                        </span>
                        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-canvas border border-line w-full sm:w-auto">
                          {([
                            { id: 'auto', label: incomeFrequency === 'one_time' ? 'Split (Auto)' : 'Auto' },
                            { id: 'none', label: 'No split' },
                            { id: 'custom', label: 'Custom' },
                          ] as const).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setSplitMode(opt.id);
                                if (opt.id === 'custom' && customTotal === 0) {
                                  setCustomSav(String(pcts.savingsPct));
                                  setCustomPer(String(pcts.personalPct));
                                  setCustomEm(String(pcts.emergencyPct));
                                }
                                setFormError(null);
                              }}
                              className={`px-1.5 sm:px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                splitMode === opt.id
                                  ? 'bg-surface text-ink shadow-sm'
                                  : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {splitMode === 'none' && (
                        <div className="space-y-2.5">
                          <p className="text-xs text-ink-secondary">
                            Choose which account receives 100% of this income:
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {([
                              { id: 'personal', label: 'Personal spending', bal: accountBalances.personal },
                              { id: 'savings', label: 'Total savings account', bal: accountBalances.savings },
                              { id: 'emergency', label: 'Emergency funds', bal: accountBalances.emergency },
                            ] as const).map((acc) => {
                            const active = targetAccount === acc.id;
                            return (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => setTargetAccount(acc.id)}
                                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-surface border-emerald-brand text-ink shadow-sm'
                                    : 'bg-canvas border-line text-ink-secondary hover:text-ink'
                                }`}
                              >
                                <p className="text-xs font-semibold leading-tight">{acc.label}</p>
                                <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                                  {formatMoney(acc.bal, currency)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {splitMode === 'custom' && (
                      <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2 items-end">
                        <div>
                          <label htmlFor="tx-split-sav" className="block text-[10px] sm:text-[11px] leading-tight text-ink-muted mb-1">
                            Total savings %
                          </label>
                          <input
                            id="tx-split-sav"
                            type="number"
                            min={0}
                            max={100}
                            value={customSav}
                            onChange={(e) => setCustomSav(e.target.value)}
                            className="w-full min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-canvas border border-line text-xs text-ink tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="tx-split-per" className="block text-[10px] sm:text-[11px] leading-tight text-ink-muted mb-1">
                            Personal %
                          </label>
                          <input
                            id="tx-split-per"
                            type="number"
                            min={0}
                            max={100}
                            value={customPer}
                            onChange={(e) => setCustomPer(e.target.value)}
                            className="w-full min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-canvas border border-line text-xs text-ink tabular-nums"
                          />
                        </div>
                        <div>
                          <label htmlFor="tx-split-em" className="block text-[10px] sm:text-[11px] leading-tight text-ink-muted mb-1">
                            Emergency %
                          </label>
                          <input
                            id="tx-split-em"
                            type="number"
                            min={0}
                            max={100}
                            value={customEm}
                            onChange={(e) => setCustomEm(e.target.value)}
                            className="w-full min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-canvas border border-line text-xs text-ink tabular-nums"
                          />
                        </div>
                      </div>
                      <p className={`text-[11px] font-medium tabular-nums ${customTotal === 100 ? 'text-emerald-text' : 'text-amber-text'}`}>
                        Total: {customTotal}% {customTotal === 100 ? '(Balanced)' : '(Adjust to 100%)'}
                      </p>
                    </div>
                  )}

                  {hasAmt && splitMode !== 'none' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-line text-xs tabular-nums">
                      <div className="flex sm:flex-col items-center sm:items-start justify-between gap-1 text-emerald-text">
                        <span>Total savings ({splitMode === 'custom' ? sPct : pcts.savingsPct}%)</span>
                        <span className="font-semibold">{formatMoney(preview.savings, currency)}</span>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-start justify-between gap-1 text-ink-secondary">
                        <span>Personal ({splitMode === 'custom' ? pPct : pcts.personalPct}%)</span>
                        <span className="font-semibold text-ink">{formatMoney(preview.personal, currency)}</span>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-start justify-between gap-1 text-amber-text">
                        <span>Emergency ({splitMode === 'custom' ? ePct : pcts.emergencyPct}%)</span>
                        <span className="font-semibold">{formatMoney(preview.emergency, currency)}</span>
                      </div>
                    </div>
                  )}
                    </div>
                  </div>
                );
              })()}

              {formError && (
                <p role="alert" className="text-sm text-crimson-brand font-medium">
                  {formError}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeModal}
                  className="flex-1 min-h-[46px] rounded-xl bg-surface-muted hover:bg-line text-sm font-medium text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[46px] rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium cursor-pointer"
                >
                  {editing ? 'Save changes' : 'Save transaction'}
                </button>
              </div>

              <div className="pt-2 border-t border-line text-center">
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    onOpenCoach();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-brand hover:text-emerald-hover cursor-pointer py-1"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Ask AI coach for help if confused</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
