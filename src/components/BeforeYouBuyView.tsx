import { useEffect, useState, type FormEvent } from 'react';
import {
  Clock,
  Check,
  X,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BeforeYouBuyResult,
  CurrencyCode,
  FinancialSnapshotPayload,
  WaitingItem,
} from '../types.ts';
import { formatCountdown, formatMoney } from '../utils/finance.ts';

interface BeforeYouBuyViewProps {
  snapshot: FinancialSnapshotPayload;
  currency: CurrencyCode;
  waiting: WaitingItem[];
  onSkipAndSave: (item: string, price: number, fromWaitingId?: string) => void;
  onAddToWaiting: (result: BeforeYouBuyResult) => void;
  onBuyNow: (item: string, price: number, essential: boolean, fromWaitingId?: string) => void;
  onRemoveWaiting: (id: string) => void;
  onAskCoach: (prompt: string) => void;
}

export function BeforeYouBuyView({
  snapshot,
  currency,
  waiting,
  onSkipAndSave,
  onAddToWaiting,
  onBuyNow,
  onRemoveWaiting,
  onAskCoach,
}: BeforeYouBuyViewProps) {
  const [item, setItem] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [essential, setEssential] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BeforeYouBuyResult | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  async function runCheck(targetItem: string, targetPrice: number, targetEssential: boolean) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/before-you-buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot,
          item: targetItem,
          price: targetPrice,
          essential: targetEssential,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Could not evaluate this purchase.');
      }
      setResult(data as BeforeYouBuyResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate purchase right now.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const num = Number(priceInput);
    if (!item.trim()) {
      setError('Enter an item name.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid price greater than zero.');
      return;
    }
    void runCheck(item.trim(), num, essential);
  }

  const verdictStyle = result
    ? result.verdict === 'affordable'
      ? {
          bg: 'bg-emerald-soft border-emerald-brand/35',
          text: 'text-emerald-text',
          label: 'Affordable',
          Icon: ShieldCheck,
        }
      : result.verdict === 'wait'
        ? {
            bg: 'bg-amber-soft border-amber-brand/35',
            text: 'text-amber-text',
            label: 'Consider waiting',
            Icon: Clock,
          }
        : {
            bg: 'bg-crimson-soft border-crimson-brand/30',
            text: 'text-crimson-text',
            label: 'Not recommended right now',
            Icon: ShieldAlert,
          }
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">Before You Buy</h1>
        <p className="text-sm text-ink-secondary">
          Pause, check the true impact on your budget and goals, and get a smart savings plan.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-6 items-start">
        {/* Check form + result */}
        <div className="space-y-5">
          <section className="rounded-2xl bg-surface border border-line p-6">
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-4">
                <div>
                  <label htmlFor="buy-item" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    What are you thinking of buying?
                  </label>
                  <input
                    id="buy-item"
                    type="text"
                    maxLength={140}
                    value={item}
                    onChange={(e) => setItem(e.target.value)}
                    placeholder="e.g. Wireless headphones, shoes"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-canvas border border-line text-sm text-ink focus:border-emerald-brand"
                  />
                </div>
                <div>
                  <label htmlFor="buy-price" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Price ({currency})
                  </label>
                  <input
                    id="buy-price"
                    type="number"
                    min="1"
                    step="any"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="4500"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-canvas border border-line text-sm tabular-nums text-ink focus:border-emerald-brand"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-muted">
                  <button
                    type="button"
                    onClick={() => setEssential(false)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      !essential ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    Non-essential
                  </button>
                  <button
                    type="button"
                    onClick={() => setEssential(true)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      essential ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    Essential
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[44px] px-6 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Analysing...</span>
                    </>
                  ) : (
                    <span>Analyse purchase</span>
                  )}
                </button>
              </div>

              {error && <p className="text-sm text-crimson-brand font-medium">{error}</p>}
            </form>
          </section>

          {result && verdictStyle && (
            <section className={`rounded-2xl border p-6 space-y-5 ${verdictStyle.bg}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className={`inline-flex items-center gap-1.5 text-sm font-bold ${verdictStyle.text}`}>
                    <verdictStyle.Icon className="w-4 h-4" />
                    <span>{verdictStyle.label}</span>
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold text-ink">
                    {result.item} — {formatMoney(result.price, currency)}
                  </h2>
                  <p className="mt-2 text-sm text-ink leading-relaxed">
                    {result.explanation}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-surface/85 rounded-xl p-4 text-center">
                <div>
                  <p className="text-[11px] text-ink-muted">Allowance cost</p>
                  <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                    {result.daysOfAllowance} days
                  </p>
                </div>
                <div className="border-x border-line px-1">
                  <p className="text-[11px] text-ink-muted">Personal left</p>
                  <p className={`mt-0.5 text-sm font-bold tabular-nums ${result.remainingPersonalAfter < 0 ? 'text-crimson-brand' : 'text-ink'}`}>
                    {formatMoney(result.remainingPersonalAfter, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Save timeline</p>
                  <p className="mt-0.5 text-sm font-bold text-emerald-text tabular-nums">
                    ~{result.weeksToSave} wks
                  </p>
                </div>
              </div>

              <div className="bg-surface/90 rounded-xl p-4">
                <p className="text-xs font-semibold text-emerald-text mb-1">Recommended savings plan</p>
                <p className="text-sm text-ink-secondary leading-relaxed">{result.savingsPlan}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onSkipAndSave(result.item, result.price);
                    setResult(null);
                  }}
                  className="min-h-[46px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Skip & save</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddToWaiting(result);
                    setResult(null);
                  }}
                  className="min-h-[46px] px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-4 h-4" />
                  <span>Wait 24 hours</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBuyNow(result.item, result.price, result.essential);
                    setResult(null);
                  }}
                  className="min-h-[46px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-ink text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>Buy anyway</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onAskCoach(
                    `I want to buy ${result.item} worth ${formatMoney(result.price, currency)}. It is ${result.essential ? 'essential' : 'non-essential'}. Can you build me a realistic savings plan that protects my existing goals and monthly budget?`
                  )
                }
                className="w-full min-h-[42px] px-4 rounded-xl bg-surface/80 hover:bg-surface border border-line text-sm font-medium text-ink inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-emerald-brand" />
                <span>Ask AI Coach for a personalised savings plan</span>
              </button>
            </section>
          )}
        </div>

        {/* 24-hour cooling-off queue */}
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink">24-hour cooling-off list</h2>
              <p className="text-xs text-ink-muted">Non-essential items waiting for a clearer head.</p>
            </div>
            <span className="text-xs font-semibold text-ink-muted tabular-nums">{waiting.length}</span>
          </div>

          {waiting.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              No items currently cooling off. Use “Wait 24 hours” on any temptation.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {waiting.map((w) => {
                const ms = w.unlockAt - now;
                return (
                  <li key={w.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{w.item}</p>
                        <p className="text-xs text-amber-text font-medium tabular-nums">
                          {formatCountdown(ms)}
                        </p>
                        <p className="mt-1 text-xs text-ink-secondary leading-snug">{w.reason}</p>
                      </div>
                      <span className="text-sm font-bold text-ink tabular-nums shrink-0">
                        {formatMoney(w.price, currency)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSkipAndSave(w.item, w.price, w.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-medium cursor-pointer"
                      >
                        Skip & save
                      </button>
                      <button
                        type="button"
                        onClick={() => onBuyNow(w.item, w.price, w.essential, w.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-surface-muted hover:bg-line text-ink text-xs font-medium cursor-pointer"
                      >
                        Buy
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveWaiting(w.id)}
                        aria-label={`Remove ${w.item}`}
                        className="min-h-[36px] min-w-[36px] ml-auto rounded-lg text-ink-muted hover:text-crimson-brand inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
