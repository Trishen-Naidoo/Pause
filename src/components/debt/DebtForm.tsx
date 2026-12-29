import { useState, type FormEvent } from 'react';
import { DEBT_KINDS, validateDebt, type Debt, type DebtErrors, type DebtFields } from '../../../shared/debt.ts';
import type { CurrencyCode } from '../../../shared/types.ts';

interface DebtFormProps {
  currency: CurrencyCode;
  /** The debt being edited, or null to add one. */
  editing: Debt | null;
  onSave: (fields: DebtFields, id?: string) => Promise<boolean>;
  onCancel: () => void;
}

type FormValues = Record<keyof DebtFields, string>;

const INPUT = 'w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink';
const EMPTY: FormValues = { name: '', kind: 'card', balance: '', annualRate: '', minimumPayment: '' };

const toValues = (debt: Debt | null): FormValues =>
  debt
    ? {
        name: debt.name,
        kind: debt.kind,
        balance: String(debt.balance),
        annualRate: String(debt.annualRate),
        minimumPayment: String(debt.minimumPayment),
      }
    : EMPTY;

export function DebtForm({ currency, editing, onSave, onCancel }: DebtFormProps) {
  const [values, setValues] = useState<FormValues>(() => toValues(editing));
  const [errors, setErrors] = useState<DebtErrors>({});
  const [saving, setSaving] = useState(false);

  const change = (field: keyof DebtFields, value: string) => setValues((prev) => ({ ...prev, [field]: value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const result = validateDebt(values);
    setErrors(result.errors ?? {});
    if (!result.value || saving) return;
    setSaving(true);
    const saved = await onSave(result.value, editing?.id);
    setSaving(false);
    if (saved) setValues(EMPTY);
  }

  const fields: { id: keyof DebtFields; label: string; hint: string; numeric: boolean }[] = [
    { id: 'name', label: 'Name', hint: 'e.g. Blue credit card', numeric: false },
    { id: 'balance', label: `Amount you owe (${currency})`, hint: 'From your latest statement', numeric: true },
    { id: 'annualRate', label: 'Interest rate per year (%)', hint: 'e.g. 18.5', numeric: true },
    { id: 'minimumPayment', label: `Minimum monthly payment (${currency})`, hint: 'e.g. 2,500', numeric: true },
  ];

  return (
    <section className="rounded-2xl bg-surface border border-line p-6">
      <h2 className="text-base font-semibold text-ink">{editing ? `Edit ${editing.name}` : 'Add a debt'}</h2>
      <p className="mt-1 mb-4 text-xs text-ink-muted">
        These figures are only for your plan. Saving them does not change any balance or pay anyone.
      </p>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
        {fields.map(({ id, label, hint, numeric }) => (
          <div key={id}>
            <label htmlFor={`debt-${id}`} className="block text-xs font-medium text-ink-secondary mb-1">
              {label}
            </label>
            <input
              id={`debt-${id}`}
              type="text"
              inputMode={numeric ? 'decimal' : 'text'}
              autoComplete="off"
              maxLength={numeric ? 20 : 80}
              value={values[id]}
              placeholder={hint}
              onChange={(e) => change(id, e.target.value)}
              aria-invalid={Boolean(errors[id])}
              aria-describedby={errors[id] ? `debt-${id}-error` : undefined}
              className={INPUT}
            />
            {errors[id] && (
              <p id={`debt-${id}-error`} role="alert" className="mt-1 text-xs text-crimson-text">
                {errors[id]}
              </p>
            )}
          </div>
        ))}
        <div>
          <label htmlFor="debt-kind" className="block text-xs font-medium text-ink-secondary mb-1">
            Type
          </label>
          <select
            id="debt-kind"
            value={values.kind}
            onChange={(e) => change('kind', e.target.value)}
            className={INPUT}
          >
            {DEBT_KINDS.map((kind) => (
              <option key={kind.id} value={kind.id}>
                {kind.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? 'Saving...' : editing ? 'Save changes' : 'Add to plan'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-4 rounded-xl border border-line hover:bg-surface-muted text-sm font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
