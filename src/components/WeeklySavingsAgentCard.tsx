import { useState } from 'react';
import { Check, CheckCircle2, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import type { AppLanguageCode } from '../../shared/languages.ts';
import type {
  CoworkCheckupAction,
  CoworkCheckupResult,
  CurrencyCode,
  FinancialSnapshotPayload,
  SavingsGoal,
  SubscriptionItem,
  WaitingItem,
} from '../../shared/types.ts';
import { postApi, sanitizeModelLabel } from '../utils/api.ts';
import { formatMoney } from '../utils/finance.ts';

interface WeeklySavingsAgentCardProps {
  finances: FinancialSnapshotPayload;
  subscriptions: SubscriptionItem[];
  goals: SavingsGoal[];
  waiting: WaitingItem[];
  streakDays: number;
  skippedSavingsTotal: number;
  skippedCount: number;
  currency: CurrencyCode;
  language: AppLanguageCode;
  demoMode?: boolean;
  onPauseSubscription: (subId: string) => void;
  onBoostGoal: (goalId: string, amount: number) => void;
  onSweepAllowance: (amount: number) => void;
}

export function WeeklySavingsAgentCard({
  finances,
  subscriptions,
  goals,
  waiting,
  streakDays,
  skippedSavingsTotal,
  skippedCount,
  currency,
  language,
  demoMode = false,
  onPauseSubscription,
  onBoostGoal,
  onSweepAllowance,
}: WeeklySavingsAgentCardProps) {
const TOKEN_FACTORY_OPTIONS = [
  { id: 'gemma4', label: 'Gemma 4' },
  { id: 'glm5.3-flash', label: 'GLM 5.3 Flash' },
  { id: 'deepseekv4.1-flash-1017-interactive', label: 'DeepSeek V4.1 Fast' },
  { id: 'qwen38-27b', label: 'Qwen 3.8 27B' },
] as const;

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CoworkCheckupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approvedIds, setApprovedIds] = useState<Record<string, boolean>>({});
  const [tfModel, setTfModel] = useState<string>('gemma4');

  async function handleRunCheckup() {
    setLoading(true);
    setError(null);
    setApprovedIds({});
    try {
      const data = await postApi<CoworkCheckupResult>('/api/cowork/checkup', {
        currency,
        language,
        demoMode,
        tokenFactoryModel: tfModel,
        streakDays,
        skippedSavingsTotal,
        skippedCount,
        remainingDailyAllowance: finances.remainingDailyAllowance,
        personalBalance: finances.personalBalance ?? 0,
        waitingCount: waiting.length,
        subscriptions: subscriptions.map((s) => ({
          id: s.id,
          name: s.name,
          monthlyCost: s.monthlyCost,
          active: s.active,
          usageRating: s.usageRating,
        })),
        goals: goals.map((g) => ({
          id: g.id,
          name: g.name,
          currentAmount: g.currentAmount,
          targetAmount: g.targetAmount,
        })),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run savings checkup right now.');
    } finally {
      setLoading(false);
    }
  }

  function handleApprove(action: CoworkCheckupAction) {
    if (approvedIds[action.id]) return;
    if (
      (action.kind === 'pause_subscription' || action.kind === 'review_subscription') &&
      action.subscriptionId
    ) {
      onPauseSubscription(action.subscriptionId);
    } else if (action.kind === 'move_to_goal' && action.goalId && action.amount) {
      onBoostGoal(action.goalId, action.amount);
    } else if (action.kind === 'sweep_allowance' && action.amount) {
      onSweepAllowance(action.amount);
    }
    setApprovedIds((prev) => ({ ...prev, [action.id]: true }));
  }

  const badgeText = result
    ? result.provider === 'gemini'
      ? `Gemini backup · ${sanitizeModelLabel(result.model, 'gemini-2.5-flash')}`
      : result.provider === 'demo'
        ? `Demo preview · Token Factory (${tfModel})`
        : `Token Factory · ${sanitizeModelLabel(result.model, `${tfModel} + sarvam-prism`)}`
    : 'Token Factory (V2) · Cowork-style Agent + Sarvam Prism';

  return (
    <section
      id="weekly-savings-agent"
      className="rounded-2xl bg-surface border border-line p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-brand shrink-0" />
            <h2 className="text-base font-semibold text-ink">Weekly Savings Agent</h2>
          </div>
          <p className="text-xs text-ink-secondary">
            Runs a multi-step checkup of your subscriptions, spending streaks, and 24-hour cooler
            saves, returning actions you can approve in one click.
          </p>
          <p className="text-[11px] font-medium text-emerald-text">
            Powered by {badgeText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
          <select
            aria-label="Token Factory model"
            value={tfModel}
            onChange={(e) => setTfModel(e.target.value)}
            disabled={loading}
            className="min-h-[40px] max-w-full flex-1 sm:flex-none px-3 rounded-xl bg-canvas border border-line text-xs font-medium text-ink"
          >
            {TOKEN_FACTORY_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                Token Factory: {m.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleRunCheckup()}
            disabled={loading}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer"
          >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Auditing...</span>
            </>
          ) : (
            <>
              <TrendingUp className="w-4 h-4" />
              <span>{result ? 'Re-run Savings Checkup' : 'Run Savings Checkup'}</span>
            </>
          )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-crimson-brand/40 bg-crimson-soft/40 p-3 text-xs text-crimson-text">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          {/* Summary */}
          <div className="rounded-2xl bg-emerald-soft/60 border border-line p-4 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-[200px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-text">
                {result.priorityLabel}
              </p>
              <p className="text-sm text-ink leading-relaxed">{result.summary}</p>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <p className="text-[11px] text-ink-muted">Potential savings</p>
              <p className="text-lg font-bold text-emerald-text tabular-nums">
                {formatMoney(result.potentialMonthlySavings, currency)}
              </p>
            </div>
          </div>

          {/* Multi-step audit trail */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {result.steps.map((step) => (
              <div
                key={step.label}
                className="rounded-xl bg-canvas border border-line p-3 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-brand shrink-0" />
                  <span>{step.label}</span>
                </div>
                <p className="text-[11px] text-ink-secondary leading-snug">{step.detail}</p>
              </div>
            ))}
          </div>

          {/* One-click approvable actions */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Recommended Actions ({result.actions.length})
            </h3>
            {result.actions.length === 0 ? (
              <p className="text-xs text-ink-muted py-2">
                No urgent leaks found this week — keep your saving streak going!
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-canvas overflow-hidden">
                {result.actions.map((action) => {
                  const approved = Boolean(approvedIds[action.id]);
                  const canAutoApply =
                    Boolean(action.subscriptionId) ||
                    (action.kind === 'move_to_goal' && Boolean(action.goalId && action.amount)) ||
                    (action.kind === 'sweep_allowance' && Boolean(action.amount));
                  return (
                    <li
                      key={action.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">{action.title}</span>
                          <span className="text-xs font-semibold text-emerald-text tabular-nums">
                            +{formatMoney(action.estimatedImpact, currency)}
                          </span>
                        </div>
                        <p className="text-xs text-ink-secondary leading-snug">
                          {action.description}
                        </p>
                      </div>

                      {canAutoApply ? (
                        <button
                          type="button"
                          onClick={() => handleApprove(action)}
                          disabled={approved}
                          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                            approved
                              ? 'bg-emerald-soft text-emerald-text cursor-default'
                              : 'bg-navy-900 hover:bg-navy-800 text-white'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{approved ? 'Approved' : 'Approve'}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-ink-muted shrink-0">Review manually</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
