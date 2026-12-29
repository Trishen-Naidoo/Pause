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
  Volume2,
  Square,
  Target,
  RotateCcw,
  PhoneCall,
} from 'lucide-react';
import type { AppLanguageCode } from '../../shared/languages.ts';
import { getUiCopy } from '../../shared/i18n.ts';
import type {
  BeforeYouBuyResult,
  CurrencyCode,
  FinancialSnapshotPayload,
  WaitingItem,
} from '../types.ts';
import { formatCountdown, formatMoney } from '../utils/finance.ts';
import { formatProviderAttribution, postApi } from '../utils/api.ts';
import {
  getSavedBulbulPrefs,
  speakWithBulbul,
  stopBulbulPlayback,
} from '../utils/tts.ts';
import { QuickTranslateAction } from './QuickTranslateAction.tsx';
import { VoiceInterventionModal } from './VoiceInterventionModal.tsx';
import { CoolerAudioReminder } from './CoolerAudioReminder.tsx';

interface BeforeYouBuyViewProps {
  snapshot: FinancialSnapshotPayload;
  currency: CurrencyCode;
  waiting: WaitingItem[];
  language?: AppLanguageCode;
  demoMode?: boolean;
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
  language = 'en-IN',
  demoMode = false,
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
  const [nudgeLoading, setNudgeLoading] = useState(false);
  const [nudgePlaying, setNudgePlaying] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [voiceAgentOpen, setVoiceAgentOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearInterval(id);
      stopBulbulPlayback();
    };
  }, []);

  async function runCheck(targetItem: string, targetPrice: number, targetEssential: boolean) {
    setError(null);
    setTtsNotice(null);
    setTtsError(null);
    stopBulbulPlayback();
    setNudgePlaying(false);
    setLoading(true);
    try {
      const data = await postApi<BeforeYouBuyResult>('/api/pause-decision', {
        snapshot,
        item: targetItem,
        price: targetPrice,
        essential: targetEssential,
        language,
        demoMode,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate purchase right now.');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleNudgeAudio(nudgeText: string) {
    if (nudgePlaying) {
      stopBulbulPlayback();
      setNudgePlaying(false);
      return;
    }
    setTtsError(null);
    setTtsNotice(null);
    setNudgeLoading(true);
    const prefs = getSavedBulbulPrefs();
    try {
      const spoken = await speakWithBulbul({
        text: nudgeText,
        languageCode: language || prefs.languageCode,
        speaker: prefs.speaker,
        demoMode,
        onStopOrEnd: () => setNudgePlaying(false),
      });
      setNudgePlaying(true);
      if (spoken.warning) {
        setTtsNotice(spoken.warning);
      }
    } catch (err) {
      setNudgePlaying(false);
      setTtsError(err instanceof Error ? err.message : 'Unable to play pause nudge audio.');
    } finally {
      setNudgeLoading(false);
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

  const spokenNudge = result
    ? result.nudge || `${result.headline}. ${result.explanation}`
    : '';
  const b = getUiCopy(language).buy;
  const providerLabel = result
    ? formatProviderAttribution(result.source, result.model)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">{b.title}</h1>
        <p className="text-sm text-ink-secondary">{b.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-6 items-start">
        {/* Check form + result */}
        <div className="space-y-5">
          <section className="rounded-2xl bg-surface border border-line p-6">
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-4">
                <div>
                  <label htmlFor="buy-item" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    {b.itemLabel}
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
                    {b.priceLabel} ({currency})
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
                      <span>{b.analysing}</span>
                    </>
                  ) : (
                    <span>{b.analyse}</span>
                  )}
                </button>
              </div>

              {error && <p className="text-sm text-crimson-brand font-medium">{error}</p>}
            </form>
          </section>

          {result && verdictStyle && (
            <section className={`rounded-2xl border p-4 sm:p-6 space-y-5 ${verdictStyle.bg}`}>
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1.5 text-sm font-bold ${verdictStyle.text}`}>
                      <verdictStyle.Icon className="w-4 h-4 shrink-0" />
                      <span>{verdictStyle.label}</span>
                    </span>
                    {providerLabel && (
                      <>
                        <span className="text-ink-muted" aria-hidden="true">·</span>
                        <span className="text-ink-muted font-medium">{providerLabel}</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-ink break-words">
                    {result.item} — {formatMoney(result.price, currency)}
                  </h2>
                  <p className="mt-2 text-sm text-ink leading-relaxed">
                    {result.explanation}
                  </p>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleNudgeAudio(spokenNudge)}
                    disabled={nudgeLoading}
                    aria-label={nudgePlaying ? 'Stop pause nudge audio' : 'Listen to pause nudge with Sarvam Bulbul'}
                    className="min-h-[36px] px-3 rounded-xl border border-line bg-surface hover:border-emerald-brand text-xs font-medium text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {nudgeLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-brand" />
                    ) : nudgePlaying ? (
                      <Square className="w-3 h-3 fill-current text-crimson-brand" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-emerald-brand" />
                    )}
                    <span>{nudgePlaying ? b.stop : b.listen}</span>
                  </button>
                  <span className="text-[10px] text-ink-muted leading-none">
                    Bulbul nudge
                  </span>
                </div>
              </div>

              <QuickTranslateAction
                text={spokenNudge}
                language={language}
                demoMode={demoMode}
              />

              {ttsNotice && (
                <p className="text-xs text-ink-secondary bg-surface/80 border border-line rounded-xl px-3 py-2">
                  {ttsNotice}
                </p>
              )}

              {ttsError && (
                <div className="flex items-center justify-between gap-2 text-xs text-crimson-text bg-surface/90 border border-crimson-brand/30 rounded-xl px-3 py-2">
                  <span>{ttsError}</span>
                  <button
                    type="button"
                    onClick={() => void handleToggleNudgeAudio(spokenNudge)}
                    className="inline-flex items-center gap-1 font-semibold underline cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {/* Decision Probability Breakdown */}
              {result.probabilities && (
                <div className="bg-surface/90 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <p className="text-xs font-semibold text-ink">Decision probability breakdown</p>
                    <span className="text-[11px] text-ink-muted">
                      {result.model?.includes('prism') ? 'Sarvam Prism calibrated' : 'PAUSE decision model'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-surface-muted">
                    <div
                      className="bg-emerald-brand transition-all duration-300"
                      style={{ width: `${result.probabilities.buy}%` }}
                      title={`Buy now ${result.probabilities.buy}%`}
                    />
                    <div
                      className="bg-amber-brand transition-all duration-300"
                      style={{ width: `${result.probabilities.pause}%` }}
                      title={`Pause ${result.probabilities.pause}%`}
                    />
                    <div
                      className="bg-navy-900 dark:bg-slate-400 transition-all duration-300"
                      style={{ width: `${result.probabilities.cooler24h}%` }}
                      title={`24h Cooler ${result.probabilities.cooler24h}%`}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 sm:gap-1.5 text-ink-muted">
                        <span className="w-2 h-2 rounded-full bg-emerald-brand shrink-0" aria-hidden="true" />
                        Buy now
                      </span>
                      <p className="font-bold text-ink tabular-nums mt-0.5">{result.probabilities.buy}%</p>
                    </div>
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 sm:gap-1.5 text-ink-muted">
                        <span className="w-2 h-2 rounded-full bg-amber-brand shrink-0" aria-hidden="true" />
                        Pause
                      </span>
                      <p className="font-bold text-ink tabular-nums mt-0.5">{result.probabilities.pause}%</p>
                    </div>
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 sm:gap-1.5 text-ink-muted">
                        <span className="w-2 h-2 rounded-full bg-navy-900 dark:bg-slate-400 shrink-0" aria-hidden="true" />
                        24h Cooler
                      </span>
                      <p className="font-bold text-ink tabular-nums mt-0.5">{result.probabilities.cooler24h}%</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5 sm:gap-3 bg-surface/85 rounded-xl p-3 sm:p-4 text-center">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] text-ink-muted">Allowance cost</p>
                  <p className="mt-0.5 text-xs sm:text-sm font-bold text-ink tabular-nums">
                    {result.daysOfAllowance} days
                  </p>
                </div>
                <div className="border-x border-line px-1 min-w-0">
                  <p className="text-[10px] sm:text-[11px] text-ink-muted">Personal left</p>
                  <p className={`mt-0.5 text-xs sm:text-sm font-bold tabular-nums break-words ${result.remainingPersonalAfter < 0 ? 'text-crimson-brand' : 'text-ink'}`}>
                    {formatMoney(result.remainingPersonalAfter, currency)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] text-ink-muted">Save timeline</p>
                  <p className="mt-0.5 text-xs sm:text-sm font-bold text-emerald-text tabular-nums">
                    ~{result.weeksToSave} wks
                  </p>
                </div>
              </div>

              {result.goalImpact && (
                <div className="bg-surface/90 rounded-xl p-4 flex items-start gap-2.5">
                  <Target className="w-4 h-4 text-amber-brand shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      Savings goal impact
                      {result.goalImpact.impactedGoal ? ` · ${result.goalImpact.impactedGoal}` : ''}
                    </p>
                    <p className="text-sm text-ink-secondary leading-relaxed mt-0.5">
                      {result.goalImpact.summary}
                    </p>
                  </div>
                </div>
              )}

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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setVoiceAgentOpen(true)}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-soft hover:opacity-90 border border-emerald-brand/30 text-sm font-medium text-emerald-text inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span>Start Voice Intervention</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskCoach(
                      `I want to buy ${result.item} worth ${formatMoney(result.price, currency)}. It is ${result.essential ? 'essential' : 'non-essential'}. Can you build me a realistic savings plan that protects my existing goals and monthly budget?`
                    )
                  }
                  className="w-full min-h-[42px] px-4 rounded-xl bg-surface/80 hover:bg-surface border border-line text-sm font-medium text-ink inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-brand shrink-0" />
                  <span>Ask AI Coach for a plan</span>
                </button>
              </div>
              <p className="text-[10px] text-ink-muted text-center -mt-3">
                Voice Intervention powered by Sarvam Voice Agents · Saaras + 105B + Bulbul
              </p>
            </section>
          )}
        </div>

        {/* 24-hour cooling-off queue */}
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink">{b.coolerTitle}</h2>
              <p className="text-xs text-ink-muted">{b.coolerSub}</p>
            </div>
            <span className="text-xs font-semibold text-ink-muted tabular-nums">{waiting.length}</span>
          </div>

          {waiting.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {b.emptyCooler}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {waiting.map((w) => {
                const ms = w.unlockAt - now;
                const ready = ms <= 0;
                return (
                  <li key={w.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{w.item}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className={`font-semibold ${ready ? 'text-emerald-text' : 'text-amber-text'}`}>
                            {ready ? 'Ready to decide' : 'Cooling off'}
                          </span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span className="text-ink-muted tabular-nums">
                            {formatCountdown(ms)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary leading-snug">{w.reason}</p>
                      </div>
                      <span className="text-sm font-bold text-ink tabular-nums shrink-0">
                        {formatMoney(w.price, currency)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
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
                    <CoolerAudioReminder
                      item={w.item}
                      price={w.price}
                      currency={currency}
                      language={language}
                      demoMode={demoMode}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {result && (
        <VoiceInterventionModal
          open={voiceAgentOpen}
          onClose={() => setVoiceAgentOpen(false)}
          item={result.item}
          price={result.price}
          essential={result.essential}
          currency={currency}
          language={language}
          demoMode={demoMode}
          snapshot={snapshot}
          onSkipAndSave={() => {
            onSkipAndSave(result.item, result.price);
            setResult(null);
          }}
          onWait24h={() => {
            onAddToWaiting(result);
            setResult(null);
          }}
        />
      )}
    </div>
  );
}
