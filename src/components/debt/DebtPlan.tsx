import { getPayoffMonth, type DebtStrategy, type PayoffPlan } from '../../../shared/debt.ts';
import { formatMoney } from '../../../shared/finance.ts';
import type { CurrencyCode } from '../../../shared/types.ts';
import type { DebtSettings } from '../../utils/debtStore.ts';

interface DebtPlanProps {
  plan: PayoffPlan;
  /** The same plan with no extra payment, for comparison. */
  minimumPlan: PayoffPlan;
  settings: DebtSettings;
  extraError: string | null;
  /** What is left of this month's income after spending. */
  leftThisMonth: number;
  extra: number;
  currency: CurrencyCode;
  today: string;
  onChange: (settings: DebtSettings) => void;
}

const STRATEGIES: { id: DebtStrategy; title: string; body: string }[] = [
  { id: 'avalanche', title: 'Highest interest first', body: 'Usually costs the least.' },
  { id: 'snowball', title: 'Smallest debt first', body: 'Gives you quicker wins.' },
];

const countMonths = (n: number): string => `${n} ${n === 1 ? 'month' : 'months'}`;

function describeSaving(plan: PayoffPlan, minimumPlan: PayoffPlan, currency: CurrencyCode): string | null {
  if (plan.months === null) return null;
  if (minimumPlan.months === null) return 'With only the minimum payments, these debts would not clear.';
  const sooner = minimumPlan.months - plan.months;
  const saved = minimumPlan.totalInterest - plan.totalInterest;
  if (sooner <= 0 && saved <= 0) return null;
  const effects = [
    ...(sooner > 0 ? [`clears your debt ${countMonths(sooner)} sooner`] : []),
    ...(saved > 0 ? [`saves ${formatMoney(saved, currency)} in interest`] : []),
  ];
  return `Your extra payment ${effects.join(' and ')}.`;
}

export function DebtPlan({
  plan,
  minimumPlan,
  settings,
  extraError,
  leftThisMonth,
  extra,
  currency,
  today,
  onChange,
}: DebtPlanProps) {
  const saving = extra > 0 ? describeSaving(plan, minimumPlan, currency) : null;
  const isGrowing = plan.months === null && plan.balances[plan.balances.length - 1] >= plan.balances[0];
  const figures = [
    { label: 'You owe', value: formatMoney(plan.balances[0], currency) },
    { label: 'Debt-free by', value: plan.months === null ? 'No end date yet' : getPayoffMonth(plan.months, today) },
    { label: 'Interest left to pay', value: plan.months === null ? 'Not known yet' : formatMoney(plan.totalInterest, currency) },
  ];

  return (
    <section className="rounded-2xl bg-surface border border-line p-6 space-y-5">
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {figures.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="font-display text-xl font-bold text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {plan.months === null && (
        <p role="status" className="rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-text">
          {isGrowing
            ? 'Your payments do not cover the interest, so this debt keeps growing.'
            : 'At this pace, clearing this debt takes more than 50 years.'}{' '}
          Try a higher extra amount below, or ask your lender about a lower rate.
        </p>
      )}
      {saving && (
        <p role="status" className="rounded-xl bg-emerald-soft px-4 py-3 text-sm text-emerald-text">
          {saving}
        </p>
      )}

      <div className="pt-5 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-5">
        <fieldset>
          <legend className="text-xs font-medium text-ink-secondary mb-1.5">Which debt first?</legend>
          <div className="space-y-2">
            {STRATEGIES.map(({ id, title, body }) => (
              <label
                key={id}
                className={`flex items-center gap-3 min-h-[52px] px-3.5 py-2 rounded-xl border cursor-pointer ${
                  settings.strategy === id ? 'border-emerald-brand bg-emerald-soft' : 'border-line bg-canvas'
                }`}
              >
                <input
                  type="radio"
                  name="debt-strategy"
                  checked={settings.strategy === id}
                  onChange={() => onChange({ ...settings, strategy: id })}
                  className="accent-emerald-brand"
                />
                <span>
                  <span className="block text-sm font-medium text-ink">{title}</span>
                  <span className="block text-xs text-ink-secondary">{body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="debt-extra" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Extra you could pay each month ({currency})
          </label>
          <input
            id="debt-extra"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            value={settings.extra}
            placeholder="0"
            onChange={(e) => onChange({ ...settings, extra: e.target.value })}
            aria-invalid={Boolean(extraError)}
            aria-describedby="debt-extra-hint"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink tabular-nums"
          />
          <p id="debt-extra-hint" className={`mt-1.5 text-xs ${extraError ? 'text-crimson-text' : 'text-ink-muted'}`}>
            {extraError ??
              (extra > 0 && extra > leftThisMonth
                ? `This is more than the ${formatMoney(Math.max(0, leftThisMonth), currency)} you have left this month.`
                : 'On top of your minimum payments. This only tests an idea: nothing is paid.')}
          </p>
        </div>
      </div>
    </section>
  );
}
