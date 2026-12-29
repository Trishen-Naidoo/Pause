import { useState, type FormEvent } from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import { getUiCopy } from '../../shared/i18n.ts';
import type { AppLanguageCode } from '../../shared/languages.ts';
import type { CurrencyCode, SubscriptionItem } from '../../shared/types.ts';
import { daysUntilDate, formatMoney, formatShortDate, getTodayISO, type ComputedFinances } from '../../shared/finance.ts';

interface SubscriptionsViewProps {
  subscriptions: SubscriptionItem[];
  finances: ComputedFinances;
  currency: CurrencyCode;
  onSaveSubscription: (sub: SubscriptionItem, isEdit: boolean) => void;
  onDeleteSubscription: (id: string) => void;
  language?: AppLanguageCode;
}

export function SubscriptionsView({
  subscriptions,
  finances,
  currency,
  onSaveSubscription,
  onDeleteSubscription,
  language = 'en-IN',
}: SubscriptionsViewProps) {
  const [name, setName] = useState('');
  const [monthlyCost, setMonthlyCost] = useState('');
  const [renewalDate, setRenewalDate] = useState(getTodayISO());
  const [category, setCategory] = useState('Entertainment');
  const [usageRating, setUsageRating] = useState<SubscriptionItem['usageRating']>('occasional');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const cost = Number(monthlyCost);
    if (!name.trim()) {
      setError('Enter a subscription name.');
      return;
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      setError('Enter a monthly cost greater than zero.');
      return;
    }
    setError(null);
    onSaveSubscription(
      {
        id: `sub-${Date.now().toString(36)}`,
        name: name.trim().slice(0, 80),
        monthlyCost: Math.round(cost * 100) / 100,
        renewalDate,
        category,
        active: true,
        usageRating,
        notes: notes.trim().slice(0, 160),
      },
      false
    );
    setName('');
    setMonthlyCost('');
    setNotes('');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
          {getUiCopy(language).pages.subscriptions.title}
        </h1>
        <p className="text-sm text-ink-secondary">
          {getUiCopy(language).pages.subscriptions.subtitle}
        </p>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-surface border border-line p-5">
          <p className="text-sm text-ink-secondary">Monthly total</p>
          <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
            {formatMoney(finances.monthlySubscriptionsTotal, currency)}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
            {finances.activeSubscriptions.length} active
          </p>
        </div>
        <div className="rounded-2xl bg-navy-900 text-white p-5">
          <p className="text-sm text-slate-300">Total yearly cost</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums">
            {formatMoney(finances.yearlySubscriptionsTotal, currency)}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Across active subscriptions</p>
        </div>
        <div className="rounded-2xl bg-surface border border-line p-5">
          <p className="text-sm text-ink-secondary">Worth reconsidering</p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-brand tabular-nums">
            {finances.reconsiderSubscriptions.length}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
            Potential {formatMoney(finances.reconsiderSubscriptions.reduce((s, x) => s + x.monthlyCost * 12, 0), currency)}/yr saved
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 items-start">
        <section className="rounded-2xl bg-surface border border-line overflow-hidden">
          {subscriptions.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-muted">No subscriptions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {subscriptions.map((sub) => {
                const reconsider = finances.reconsiderSubscriptions.some((r) => r.id === sub.id);
                const days = daysUntilDate(sub.renewalDate);
                return (
                  <li key={sub.id} className={`p-5 ${!sub.active ? 'opacity-60' : ''}`}>
                    <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h3 className="text-base font-semibold text-ink">{sub.name}</h3>
                          {reconsider && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-text">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Reconsider
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                          {sub.category}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          Renews {formatShortDate(sub.renewalDate)}
                          {days >= 0 && ` (${days === 0 ? 'today' : `in ${days}d`})`}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          Usage: {sub.usageRating}
                        </p>
                        {sub.notes && (
                          <p className="mt-1.5 text-xs text-ink-secondary">{sub.notes}</p>
                        )}
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <p className="text-base font-bold text-ink tabular-nums">
                          {formatMoney(sub.monthlyCost, currency)}<span className="text-xs font-normal text-ink-muted">/mo</span>
                        </p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {formatMoney(sub.monthlyCost * 12, currency)}/yr
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onSaveSubscription({ ...sub, active: !sub.active }, true)}
                        className="min-h-[36px] px-3 rounded-lg bg-surface-muted hover:bg-line text-xs font-medium text-ink cursor-pointer"
                      >
                        {sub.active ? 'Mark paused' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSubscription(sub.id)}
                        aria-label={`Delete ${sub.name}`}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-ink-muted hover:text-crimson-brand hover:bg-crimson-soft inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Add subscription form */}
        <section className="rounded-2xl bg-surface border border-line p-6">
          <h2 className="text-base font-semibold text-ink mb-4">Add recurring payment</h2>
          <form onSubmit={handleAdd} className="space-y-3.5" noValidate>
            <div>
              <label htmlFor="sub-name" className="block text-xs font-medium text-ink-secondary mb-1">
                Name
              </label>
              <input
                id="sub-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Spotify Student"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-cost" className="block text-xs font-medium text-ink-secondary mb-1">
                  Monthly ({currency})
                </label>
                <input
                  id="sub-cost"
                  type="number"
                  min="1"
                  step="any"
                  value={monthlyCost}
                  onChange={(e) => setMonthlyCost(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sub-date" className="block text-xs font-medium text-ink-secondary mb-1">
                  Next renewal
                </label>
                <input
                  id="sub-date"
                  type="date"
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-cat" className="block text-xs font-medium text-ink-secondary mb-1">
                  Category
                </label>
                <select
                  id="sub-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm"
                >
                  <option>Entertainment</option>
                  <option>Music</option>
                  <option>Productivity</option>
                  <option>Health</option>
                  <option>Education</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="sub-usage" className="block text-xs font-medium text-ink-secondary mb-1">
                  How often used?
                </label>
                <select
                  id="sub-usage"
                  value={usageRating}
                  onChange={(e) => setUsageRating(e.target.value as SubscriptionItem['usageRating'])}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm"
                >
                  <option value="frequent">Frequent</option>
                  <option value="occasional">Occasional</option>
                  <option value="rarely">Rarely</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sub-notes" className="block text-xs font-medium text-ink-secondary mb-1">
                Notes (optional)
              </label>
              <input
                id="sub-notes"
                type="text"
                maxLength={160}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Compare with student rate"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm"
              />
            </div>

            {error && <p className="text-xs text-crimson-brand font-medium">{error}</p>}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add subscription</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
