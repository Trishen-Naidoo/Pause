import { useState, type FormEvent } from 'react';
import { Plus, Trash2, Award, Flame, Check, Target } from 'lucide-react';
import { getUiCopy } from '../../shared/i18n.ts';
import type { AppLanguageCode } from '../../shared/languages.ts';
import type { CurrencyCode, GamificationState, SavingsGoal } from '../../shared/types.ts';
import { computeGoalSchedule, formatMoney, formatShortDate, type ComputedFinances } from '../../shared/finance.ts';

interface SavingsGoalsViewProps {
  goals: SavingsGoal[];
  gamification: GamificationState;
  finances: ComputedFinances;
  currency: CurrencyCode;
  onSaveGoal: (goal: SavingsGoal, isEdit: boolean) => void;
  onDeleteGoal: (id: string) => void;
  onToggleChallenge: (id: string) => void;
  onMilestoneReached: (message: string) => void;
  language?: AppLanguageCode;
}

const CATEGORIES: SavingsGoal['category'][] = ['Tech', 'Emergency', 'Education', 'Travel', 'Lifestyle'];

export function SavingsGoalsView({
  goals,
  gamification,
  finances,
  currency,
  onSaveGoal,
  onDeleteGoal,
  onToggleChallenge,
  onMilestoneReached,
  language = 'en-IN',
}: SavingsGoalsViewProps) {
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 4);
    return d.toISOString().slice(0, 10);
  });
  const [category, setCategory] = useState<SavingsGoal['category']>('Tech');
  const [error, setError] = useState<string | null>(null);
  const [addInputs, setAddInputs] = useState<Record<string, string>>({});

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    const tAmt = Number(targetAmount);
    const cAmt = currentAmount === '' ? 0 : Number(currentAmount);
    if (!name.trim()) {
      setError('Enter a goal name.');
      return;
    }
    if (!Number.isFinite(tAmt) || tAmt <= 0) {
      setError('Target amount must be greater than zero.');
      return;
    }
    if (!Number.isFinite(cAmt) || cAmt < 0) {
      setError('Current saved amount cannot be negative.');
      return;
    }
    setError(null);
    onSaveGoal(
      {
        id: `goal-${Date.now().toString(36)}`,
        name: name.trim().slice(0, 80),
        targetAmount: Math.round(tAmt),
        currentAmount: Math.round(cAmt),
        targetDate,
        category,
        createdAt: Date.now(),
      },
      false
    );
    setName('');
    setTargetAmount('');
    setCurrentAmount('');
  }

  function handleContribute(goal: SavingsGoal) {
    const raw = Number(addInputs[goal.id]);
    if (!Number.isFinite(raw) || raw <= 0) return;

    const prevPct = goal.targetAmount > 0 ? Math.round((goal.currentAmount / goal.targetAmount) * 100) : 0;
    const nextAmount = Math.min(goal.targetAmount * 1.5, goal.currentAmount + Math.round(raw));
    const nextPct = goal.targetAmount > 0 ? Math.round((nextAmount / goal.targetAmount) * 100) : 0;

    onSaveGoal({ ...goal, currentAmount: nextAmount }, true);
    setAddInputs((prev) => ({ ...prev, [goal.id]: '' }));

    const crossed = [100, 75, 50, 25].find((m) => prevPct < m && nextPct >= m);
    if (crossed) {
      onMilestoneReached(
        crossed === 100
          ? `Goal reached! You hit 100% on “${goal.name}”.`
          : `Milestone unlocked! “${goal.name}” reached ${crossed}%.`
      );
    }
  }

  const overallPct =
    finances.totalGoalsTarget > 0
      ? Math.min(100, Math.round((finances.totalGoalsSaved / finances.totalGoalsTarget) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
            {getUiCopy(language).pages.goals.title}
          </h1>
          <p className="text-sm text-ink-secondary">
            {getUiCopy(language).pages.goals.subtitle}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-ink-muted">Total saved toward goals</p>
          <p className="font-display text-xl font-bold text-emerald-brand tabular-nums">
            {formatMoney(finances.totalGoalsSaved, currency)}
            <span className="text-sm font-normal text-ink-muted ml-1.5">
              / {formatMoney(finances.totalGoalsTarget, currency)} ({overallPct}%)
            </span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
        {/* Goal Cards */}
        <div className="space-y-4">
          {goals.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-line py-14 px-6 text-center">
              <Target className="w-8 h-8 text-ink-muted mx-auto" />
              <p className="mt-3 text-base font-medium text-ink">Create your first savings goal</p>
              <p className="mt-1 text-sm text-ink-secondary">
                Try an emergency fund, new laptop, university expenses, or holiday.
              </p>
            </div>
          ) : (
            goals.map((goal) => {
              const s = computeGoalSchedule(goal);
              return (
                <section key={goal.id} className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="text-ink-muted">{goal.category}</span>
                        <span className="text-ink-muted" aria-hidden="true">·</span>
                        <span className="text-ink-muted tabular-nums">Target {formatShortDate(goal.targetDate)}</span>
                        {s.milestone > 0 && (
                          <>
                            <span className="text-ink-muted" aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-text tabular-nums">
                              {s.milestone === 100 ? 'Completed!' : `${s.milestone}% milestone`}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-bold text-ink">{goal.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal.id)}
                      aria-label={`Delete ${goal.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-ink-muted hover:text-crimson-brand hover:bg-crimson-soft inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Progress bar with milestone ticks */}
                  <div>
                    <div className="flex items-baseline justify-between text-sm mb-1.5 tabular-nums">
                      <span className="font-semibold text-emerald-brand">
                        {formatMoney(goal.currentAmount, currency)}
                      </span>
                      <span className="text-ink-secondary">
                        {s.pct}% of {formatMoney(goal.targetAmount, currency)}
                      </span>
                    </div>
                    <div className="relative h-3 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-brand transition-all duration-300"
                        style={{ width: `${s.pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-[11px] text-ink-muted tabular-nums">
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                      <span>100%</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-3 border-t border-line text-xs sm:text-sm">
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-ink-muted">Remaining</p>
                      <p className="font-semibold text-ink tabular-nums break-words">{formatMoney(s.remaining, currency)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-ink-muted">Need / week</p>
                      <p className="font-semibold text-ink tabular-nums break-words">{formatMoney(s.requiredWeekly, currency)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-ink-muted">Need / month</p>
                      <p className="font-semibold text-ink tabular-nums break-words">{formatMoney(s.requiredMonthly, currency)}</p>
                    </div>
                  </div>

                  {/* Contribute bar */}
                  {s.pct < 100 && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="number"
                        min={1}
                        placeholder={`Add ${currency}`}
                        value={addInputs[goal.id] ?? ''}
                        onChange={(e) => setAddInputs((prev) => ({ ...prev, [goal.id]: e.target.value }))}
                        className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => handleContribute(goal)}
                        className="min-h-[40px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium whitespace-nowrap cursor-pointer"
                      >
                        Add funds
                      </button>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* Right column: New Goal Form + Badges & Challenges */}
        <div className="space-y-6">
          <section className="rounded-2xl bg-surface border border-line p-6">
            <h2 className="text-base font-semibold text-ink mb-4">Create new goal</h2>
            <form onSubmit={handleCreate} className="space-y-3.5" noValidate>
              <div>
                <label htmlFor="goal-name" className="block text-xs font-medium text-ink-secondary mb-1">
                  Goal name
                </label>
                <input
                  id="goal-name"
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sony Headphones"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-target" className="block text-xs font-medium text-ink-secondary mb-1">
                    Target ({currency})
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    min={1}
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="4500"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="goal-current" className="block text-xs font-medium text-ink-secondary mb-1">
                    Already saved
                  </label>
                  <input
                    id="goal-current"
                    type="number"
                    min={0}
                    value={currentAmount}
                    onChange={(e) => setCurrentAmount(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Tracked separately — does not change your Total savings account.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-date" className="block text-xs font-medium text-ink-secondary mb-1">
                    Target date
                  </label>
                  <input
                    id="goal-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="goal-cat" className="block text-xs font-medium text-ink-secondary mb-1">
                    Category
                  </label>
                  <select
                    id="goal-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SavingsGoal['category'])}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {error && <p className="text-xs text-crimson-brand font-medium">{error}</p>}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add goal</span>
              </button>
            </form>
          </section>

          {/* Achievements & Challenges */}
          <section className="rounded-2xl bg-surface border border-line p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-brand" />
                <h2 className="text-base font-semibold text-ink">
                  {gamification.streakDays}-day streak
                </h2>
              </div>
              <span className="text-xs font-semibold text-emerald-text tabular-nums">
                Score {finances.monthlySavingsScore}/100
              </span>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-ink-muted">Active challenges</p>
              {gamification.challenges.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onToggleChallenge(ch.id)}
                  className="w-full flex items-start gap-2.5 text-left p-2.5 rounded-xl hover:bg-canvas transition-colors cursor-pointer"
                >
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      ch.completed ? 'bg-emerald-brand border-emerald-brand text-white' : 'border-slate-300'
                    }`}
                  >
                    {ch.completed && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-sm font-medium ${ch.completed ? 'line-through text-ink-muted' : 'text-ink'}`}>
                      {ch.title}
                    </span>
                    <span className="block text-xs text-ink-muted">{ch.description}</span>
                  </span>
                </button>
              ))}
            </div>

            <div className="pt-4 border-t border-line space-y-2.5">
              <p className="text-xs font-medium text-ink-muted">Badges</p>
              <div className="space-y-2">
                {finances.earnedBadges.map((b) => (
                  <div
                    key={b.id}
                    className={`flex items-center gap-3 p-2.5 rounded-xl ${
                      b.earned ? 'bg-emerald-soft' : 'bg-canvas opacity-65'
                    }`}
                  >
                    <Award
                      className={`w-4 h-4 shrink-0 ${
                        b.earned ? 'text-emerald-brand' : 'text-ink-muted'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${b.earned ? 'text-emerald-text' : 'text-ink-secondary'}`}>
                        {b.title}
                      </p>
                      <p className="text-[11px] text-ink-muted sm:truncate">{b.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
