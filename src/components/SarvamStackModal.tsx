import { useEffect, useState } from 'react';
import { Clock, Layers, ShieldCheck, X } from 'lucide-react';
import { APP_LANGUAGES } from '../../shared/languages.ts';
import type { CurrencyCode, WaitingItem } from '../../shared/types.ts';
import { sanitizeModelLabel, type ServerHealth } from '../utils/api.ts';
import { formatCountdown, formatMoney } from '../utils/finance.ts';

interface SarvamStackModalProps {
  open: boolean;
  onClose: () => void;
  health: ServerHealth | null;
  demoMode: boolean;
  waiting: WaitingItem[];
  currency: CurrencyCode;
}

export function SarvamStackModal({
  open,
  onClose,
  health,
  demoMode,
  waiting,
  currency,
}: SarvamStackModalProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const chatModel = sanitizeModelLabel(health?.models?.chat, 'sarvam-105b');
  const voiceAgentModel = sanitizeModelLabel(health?.models?.voiceAgent, 'sarvam-105b-conversations');
  const tokenFactoryModel = sanitizeModelLabel(health?.models?.tokenFactory, 'gemma4');
  const prismModel = sanitizeModelLabel(health?.models?.prism, 'sarvam-prism');
  const sttModel = sanitizeModelLabel(health?.models?.speechToText, 'saaras:v4');
  const dictateModel = sanitizeModelLabel(health?.models?.dictate, 'dictate-v1');
  const ttsModel = sanitizeModelLabel(health?.models?.tts, 'bulbul:v3');
  const translateModel = sanitizeModelLabel(health?.models?.translate, 'mayura:v1');
  const docAiModel = sanitizeModelLabel(health?.models?.docAi, 'sarvam-vision');
  const backupModel = sanitizeModelLabel(health?.models?.backupChat, 'gemini-2.5-flash');

  const stackRows = [
    {
      capability: 'AI Coach & Financial Insights',
      product: `Sarvam ${chatModel}`,
      endpoint: '/api/coach · /api/insights',
      notes: 'Primary conversational reasoning, structured ledger actions, and resilient Gemini backup.',
    },
    {
      capability: 'Token Factory (Open-Weight V2)',
      product: `Token Factory (${tokenFactoryModel} · GLM · DeepSeek · Qwen)`,
      endpoint: '/api/cowork/checkup (completionsV2)',
      notes: 'Selectable Token Factory open-weight inference powering Weekly Savings Checkup summaries.',
    },
    {
      capability: 'Before You Buy Probability',
      product: `Sarvam ${prismModel} + ${chatModel}`,
      endpoint: '/api/pause-decision · /api/before-you-buy',
      notes: 'Calibrated Buy / Pause / 24h Cooler probability breakdown paired with goal delay impact.',
    },
    {
      capability: 'Voice Input & Live Dictation',
      product: `Sarvam ${sttModel} · ${dictateModel}`,
      endpoint: '/api/voice',
      notes: 'Multilingual speech-to-text & live mic dictation with automatic browser Web Speech fallback.',
    },
    {
      capability: 'Spoken Replies & Pause Nudges',
      product: `Sarvam ${ttsModel}`,
      endpoint: '/api/tts',
      notes: 'Natural spoken replies & purchase nudges across 11 languages with Web Speech synthesis fallback.',
    },
    {
      capability: 'Quick Translate & Auto-Detect',
      product: `Sarvam ${translateModel}`,
      endpoint: '/api/translate',
      notes: 'One-click translate & transliterate on AI Coach replies, pause nudges, and Ledger notes.',
    },
    {
      capability: 'Document AI · Receipts & PDF Statements',
      product: `${docAiModel} + Gemini backup`,
      endpoint: '/api/document-parse · /api/receipts/scan',
      notes: 'Extracts merchant, amount, date, and category from photos or PDFs — always reviewed before saving.',
    },
    {
      capability: 'Voice Agents · Live Pause Intervention',
      product: `${voiceAgentModel} + ${sttModel} + ${ttsModel}`,
      endpoint: '/api/voice-agent/turn',
      notes: 'Real-time spoken coach tuned for voice-agent dialogue inside Check Before You Buy.',
    },
    {
      capability: 'Content Studio · Voice Cloning & Audio Nudges',
      product: `Voice Cloning + ${ttsModel}`,
      endpoint: '/api/content-studio/voices · /api/content-studio/cooler-nudge',
      notes: 'Uses saved Content Studio cloned voices when available, falling back smoothly to Bulbul v3.',
    },
    {
      capability: 'Cowork-Style Weekly Savings Agent',
      product: `In-app workflow (${tokenFactoryModel} + ${prismModel})`,
      endpoint: '/api/cowork/checkup',
      notes: 'Multi-step audit of subscriptions, streaks, and cooler wins with one-click approvals (Sarvam Cowork itself has no public SDK API).',
    },
  ];

  const readyToDecideCount = waiting.filter((w) => w.unlockAt <= now).length;
  const coolingOffCount = waiting.length - readyToDecideCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sarvam Stack and Architecture"
      className="fixed inset-0 z-50 bg-navy-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface border border-line p-4 sm:p-7 space-y-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-emerald-brand shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Sarvam Stack & Architecture
              </h2>
              <p className="text-xs text-ink-muted">
                Track: Resolution 03 · Save More Money · Privacy-preserving financial math + Sarvam AI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[38px] min-w-[38px] rounded-xl border border-line hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Status Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-canvas border border-line p-3.5">
            <p className="text-ink-muted uppercase tracking-wider font-medium text-[10px]">
              Sarvam API
            </p>
            <p className="mt-1 font-semibold text-ink">
              {health?.sarvamConfigured ? 'Configured (Live)' : 'Preview / Fallback Ready'}
            </p>
          </div>
          <div className="rounded-xl bg-canvas border border-line p-3.5">
            <p className="text-ink-muted uppercase tracking-wider font-medium text-[10px]">
              Backup LLM
            </p>
            <p className="mt-1 font-semibold text-ink">
              {health?.geminiConfigured ? `Gemini (${backupModel})` : 'Local deterministic math'}
            </p>
          </div>
          <div className="rounded-xl bg-canvas border border-line p-3.5">
            <p className="text-ink-muted uppercase tracking-wider font-medium text-[10px]">
              Mode
            </p>
            <p className="mt-1 font-semibold text-ink">
              {demoMode ? 'Sample Demo Preview On' : 'Live Account Data'}
            </p>
          </div>
        </div>

        {/* Product Mapping Table */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Wired Sarvam Capabilities
          </h3>
          <div className="divide-y divide-line rounded-2xl border border-line bg-canvas overflow-hidden">
            {stackRows.map((row) => (
              <div key={row.capability} className="p-3.5 sm:p-4 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{row.capability}</span>
                  <span className="text-xs font-medium text-emerald-text">
                    {row.product}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary">{row.notes}</p>
                <p className="text-[11px] font-mono text-ink-muted">{row.endpoint}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Privacy & Deterministic Math Guarantee */}
        <div className="rounded-2xl bg-emerald-soft/60 border border-line p-4 flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-brand shrink-0 mt-0.5" />
          <p className="text-xs text-ink-secondary leading-relaxed">
            Deterministic math and daily allowance rules run locally first. Insights and Before You
            Buy receive category totals, balances, and goal ratios—never raw transaction
            descriptions, personal identifiers, or external account credentials.
          </p>
        </div>

        {/* 11 Supported Languages */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Supported Languages ({APP_LANGUAGES.length})
          </h3>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {APP_LANGUAGES.map((l) => `${l.label} (${l.nativeLabel})`).join(' · ')}
          </p>
        </div>

        {/* Live 24-Hour Cooler Status */}
        <div className="space-y-2.5 pt-2 border-t border-line">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-brand" />
              <span>24-Hour Cooler Status</span>
            </h3>
            <span className="text-xs text-ink-secondary tabular-nums">
              {waiting.length === 0
                ? 'No items cooling off'
                : `${coolingOffCount} cooling off · ${readyToDecideCount} ready`}
            </span>
          </div>

          {waiting.length > 0 && (
            <div className="space-y-2">
              {waiting.slice(0, 4).map((w) => {
                const unlocked = w.unlockAt <= now;
                return (
                  <div
                    key={w.id}
                    className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">{w.item}</p>
                      <p className="text-ink-muted tabular-nums">
                        {formatMoney(w.price, currency)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-medium tabular-nums ${
                        unlocked ? 'text-emerald-text' : 'text-amber-text'
                      }`}
                    >
                      {unlocked ? 'Ready to decide' : `Cooling off · ${formatCountdown(w.unlockAt)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
