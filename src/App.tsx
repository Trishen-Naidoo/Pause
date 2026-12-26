import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  Target,
  Sparkles,
  ShieldCheck,
  Repeat,
  Settings,
  Plus,
  MoreHorizontal,
  X,
  LogOut,
  Loader2,
  AlertCircle,
  Moon,
  Sun,
} from 'lucide-react';
import { auth } from './firebase.ts';
import type {
  AIInsight,
  BeforeYouBuyResult,
  BudgetPlan,
  CurrencyCode,
  PauseState,
  SavingsGoal,
  SectionId,
  SubscriptionItem,
  Transaction,
  WaitingItem,
} from '../shared/types.ts';
import { createEmptyState } from '../shared/emptyState.ts';
import {
  buildFinancialSnapshot,
  computeFinances,
  formatMoney,
  getTodayISO,
} from '../shared/finance.ts';
import {
  addWaitingCloud,
  clearUserWorkspaceCloud,
  deleteGoalCloud,
  deleteSubscriptionCloud,
  deleteTransactionCloud,
  deleteWaitingCloud,
  loadOrCreateUserWorkspace,
  saveWorkspaceMeta,
  upsertGoalCloud,
  upsertSubscriptionCloud,
  upsertTransactionCloud,
} from './utils/firestoreSync.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { BudgetPlannerView } from './components/BudgetPlannerView.tsx';
import { SavingsGoalsView } from './components/SavingsGoalsView.tsx';
import { AICoachView } from './components/AICoachView.tsx';
import { BeforeYouBuyView } from './components/BeforeYouBuyView.tsx';
import { SubscriptionsView } from './components/SubscriptionsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

const NAV_ITEMS: { id: SectionId; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', shortLabel: 'Ledger', icon: ArrowLeftRight },
  { id: 'budget', label: 'Budget Planner', shortLabel: 'Budget', icon: PieChart },
  { id: 'goals', label: 'Savings Goals', shortLabel: 'Goals', icon: Target },
  { id: 'coach', label: 'AI Financial Coach', shortLabel: 'Coach', icon: Sparkles },
  { id: 'buy', label: 'Before You Buy', shortLabel: 'Check', icon: ShieldCheck },
  { id: 'subscriptions', label: 'Subscriptions', shortLabel: 'Subs', icon: Repeat },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export default function App() {
  const [section, setSection] = useState<SectionId>('dashboard');
  const [state, setState] = useState<PauseState>(() => createEmptyState());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showAddTxModal, setShowAddTxModal] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [coachPrefill, setCoachPrefill] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('pause-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('pause-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toastRef = useRef<number | null>(null);
  const metaTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);

  // Listen for Google Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
        hydratedUidRef.current = null;
        setCloudError(null);
        setCloudLoading(false);
        setState(createEmptyState());
        setSection('dashboard');
      }
    });
    return unsub;
  }, []);

  const hydrateWorkspace = useCallback(async (uid: string) => {
    setCloudLoading(true);
    setCloudError(null);
    try {
      const remote = await loadOrCreateUserWorkspace(uid);
      hydratedUidRef.current = uid;
      setState(remote);
    } catch {
      setCloudError('Could not load your private PAUSE account. Please check your connection and try again.');
    } finally {
      setCloudLoading(false);
    }
  }, []);

  // Load private per-user Firestore workspace when signed in
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid) return;
    let cancelled = false;

    async function run() {
      if (!uid) return;
      setCloudLoading(true);
      setCloudError(null);
      try {
        const remote = await loadOrCreateUserWorkspace(uid);
        if (cancelled) return;
        hydratedUidRef.current = uid;
        setState(remote);
      } catch {
        if (!cancelled) {
          setCloudError('Could not load your private PAUSE account. Please check your connection and try again.');
        }
      } finally {
        if (!cancelled) setCloudLoading(false);
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    return () => {
      if (toastRef.current) window.clearTimeout(toastRef.current);
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    if (toastRef.current) window.clearTimeout(toastRef.current);
    toastRef.current = window.setTimeout(() => setToast(null), 3200);
  }

  function scheduleMetaSync(next: PauseState) {
    const uid = user?.uid;
    if (!uid || hydratedUidRef.current !== uid) return;
    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    metaTimerRef.current = window.setTimeout(() => {
      void saveWorkspaceMeta(uid, next).catch(() => {
        showToast('Could not sync settings to your account.');
      });
    }, 900);
  }

  function updateState(updater: (prev: PauseState) => PauseState, syncMeta = false) {
    setState((prev) => {
      const next = { ...updater(prev), updatedAt: Date.now() };
      if (syncMeta) scheduleMetaSync(next);
      return next;
    });
  }

  const finances = useMemo(() => computeFinances(state), [state]);
  const snapshot = useMemo(() => buildFinancialSnapshot(state), [state]);

  // Handlers
  function handleQuickSetup(startingBalance: number, startingSavings: number, monthlyIncome: number) {
    const uid = user?.uid;
    const cleanBalance = Math.max(0, Number.isFinite(startingBalance) ? startingBalance : 0);
    const cleanSavings = Math.max(0, Number.isFinite(startingSavings) ? startingSavings : 0);
    const cleanIncome = Math.max(0, Number.isFinite(monthlyIncome) ? monthlyIncome : 0);

    const next: PauseState = {
      ...state,
      budget: {
        ...state.budget,
        startingBalance: cleanBalance,
        startingSavings: cleanSavings,
        monthlyIncome: cleanIncome,
        incomeSources:
          cleanIncome > 0
            ? [{ id: 'inc-main', name: 'Monthly income', amount: cleanIncome, frequency: 'monthly' }]
            : [],
      },
      updatedAt: Date.now(),
    };

    setState(next);
    showToast('Numbers saved. Add your income and expenses anytime.');

    if (uid && hydratedUidRef.current === uid) {
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      void saveWorkspaceMeta(uid, next).catch(() => {
        showToast('Could not save numbers to your account. Please try again.');
      });
    }
  }

  function handleSaveTransaction(tx: Transaction, isEdit: boolean) {
    updateState((prev) => {
      const list = isEdit
        ? prev.transactions.map((t) => (t.id === tx.id ? tx : t))
        : [tx, ...prev.transactions];
      return { ...prev, transactions: list };
    });
    showToast(isEdit ? 'Transaction updated.' : `${tx.type === 'income' ? 'Income' : 'Expense'} added.`);
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void upsertTransactionCloud(user.uid, tx, isEdit).catch(() =>
        showToast('Could not sync transaction to your account.')
      );
    }
  }

  function handleDeleteTransaction(id: string) {
    updateState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    showToast('Transaction removed.');
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void deleteTransactionCloud(user.uid, id).catch(() => {
        showToast('Could not remove transaction from your account.');
      });
    }
  }

  function handleBudgetChange(budget: BudgetPlan) {
    updateState((prev) => ({ ...prev, budget }), true);
  }

  function handleSaveGoal(goal: SavingsGoal, isEdit: boolean) {
    updateState((prev) => {
      const list = isEdit
        ? prev.goals.map((g) => (g.id === goal.id ? goal : g))
        : [goal, ...prev.goals];
      return { ...prev, goals: list };
    });
    if (!isEdit) showToast(`Goal “${goal.name}” created.`);
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void upsertGoalCloud(user.uid, goal, isEdit).catch(() => {
        showToast('Could not sync goal to your account.');
      });
    }
  }

  function handleDeleteGoal(id: string) {
    updateState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
    showToast('Goal deleted.');
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void deleteGoalCloud(user.uid, id).catch(() => {
        showToast('Could not remove goal from your account.');
      });
    }
  }

  function handleSaveSubscription(sub: SubscriptionItem, isEdit: boolean) {
    updateState((prev) => {
      const list = isEdit
        ? prev.subscriptions.map((s) => (s.id === sub.id ? sub : s))
        : [sub, ...prev.subscriptions];
      return { ...prev, subscriptions: list };
    });
    showToast(isEdit ? 'Subscription updated.' : `Added ${sub.name}.`);
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void upsertSubscriptionCloud(user.uid, sub, isEdit).catch(() => {
        showToast('Could not sync subscription to your account.');
      });
    }
  }

  function handleDeleteSubscription(id: string) {
    updateState((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.filter((s) => s.id !== id),
    }));
    showToast('Subscription removed.');
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void deleteSubscriptionCloud(user.uid, id).catch(() => {
        showToast('Could not remove subscription from your account.');
      });
    }
  }

  function handleSkipAndSave(item: string, price: number, fromWaitingId?: string) {
    updateState(
      (prev) => ({
        ...prev,
        waiting: fromWaitingId ? prev.waiting.filter((w) => w.id !== fromWaitingId) : prev.waiting,
        gamification: {
          ...prev.gamification,
          streakDays: prev.gamification.streakDays + 1,
          lastCheckInDate: getTodayISO(),
          skippedSavingsTotal: prev.gamification.skippedSavingsTotal + price,
          skippedCount: prev.gamification.skippedCount + 1,
        },
      }),
      true
    );
    showToast(`Saved ${formatMoney(price, state.currency)} by skipping “${item}”!`);
    if (fromWaitingId && user?.uid && hydratedUidRef.current === user.uid) {
      void deleteWaitingCloud(user.uid, fromWaitingId).catch(() => {});
    }
  }

  function handleAddToWaiting(result: BeforeYouBuyResult) {
    const newItem: WaitingItem = {
      id: `wait-${Date.now().toString(36)}`,
      item: result.item,
      price: result.price,
      essential: result.essential,
      verdict: result.verdict,
      reason: result.explanation,
      createdAt: Date.now(),
      unlockAt: Date.now() + 24 * 60 * 60 * 1000,
    };
    updateState((prev) => ({ ...prev, waiting: [newItem, ...prev.waiting] }));
    showToast(`Added “${result.item}” to your 24-hour cooling-off list.`);
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void addWaitingCloud(user.uid, newItem).catch(() => {});
    }
  }

  function handleBuyNow(item: string, price: number, essential: boolean, fromWaitingId?: string) {
    const tx: Transaction = {
      id: `tx-${Date.now().toString(36)}`,
      type: 'expense',
      category: essential ? 'Bills' : 'Shopping',
      amount: price,
      description: item,
      date: getTodayISO(),
      paymentMethod: 'Card',
      createdAt: Date.now(),
    };
    updateState((prev) => ({
      ...prev,
      waiting: fromWaitingId ? prev.waiting.filter((w) => w.id !== fromWaitingId) : prev.waiting,
      transactions: [tx, ...prev.transactions],
    }));
    showToast(`Logged ${formatMoney(price, state.currency)} for “${item}”.`);
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void upsertTransactionCloud(user.uid, tx, false).catch(() => {});
      if (fromWaitingId) void deleteWaitingCloud(user.uid, fromWaitingId).catch(() => {});
    }
  }

  function handleRemoveWaiting(id: string) {
    updateState((prev) => ({
      ...prev,
      waiting: prev.waiting.filter((w) => w.id !== id),
    }));
    if (user?.uid && hydratedUidRef.current === user.uid) {
      void deleteWaitingCloud(user.uid, id).catch(() => {});
    }
  }

  function getSweepHistoryKey(uid: string) {
    return `pause-sweep-history-${uid}`;
  }

  function readSweepHistory(uid?: string): { amount: number; goalId: string | null }[] {
    if (!uid) return [];
    try {
      const raw = window.localStorage.getItem(getSweepHistoryKey(uid));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (entry): entry is { amount: number; goalId: string | null } =>
          entry &&
          typeof entry.amount === 'number' &&
          Number.isFinite(entry.amount) &&
          entry.amount > 0 &&
          (entry.goalId === null || typeof entry.goalId === 'string')
      );
    } catch {
      return [];
    }
  }

  function writeSweepHistory(uid: string | undefined, history: { amount: number; goalId: string | null }[]) {
    if (!uid) return;
    try {
      if (history.length === 0) {
        window.localStorage.removeItem(getSweepHistoryKey(uid));
      } else {
        window.localStorage.setItem(getSweepHistoryKey(uid), JSON.stringify(history.slice(-20)));
      }
    } catch {
      // Ignore storage quota or private mode failures
    }
  }

  function handleSweepUnused() {
    const sweep = Math.max(0, Math.round(finances.remainingDailyAllowance));
    if (sweep <= 0) return;
    const updatedFirstGoal =
      state.goals.length > 0
        ? { ...state.goals[0], currentAmount: state.goals[0].currentAmount + sweep }
        : null;
    updateState(
      (prev) => ({
        ...prev,
        budget: { ...prev.budget, sweptToSavings: prev.budget.sweptToSavings + sweep },
        gamification: {
          ...prev.gamification,
          skippedSavingsTotal: prev.gamification.skippedSavingsTotal + sweep,
        },
        goals:
          prev.goals.length > 0 && updatedFirstGoal
            ? prev.goals.map((g, i) => (i === 0 ? updatedFirstGoal : g))
            : prev.goals,
      }),
      true
    );
    const history = readSweepHistory(user?.uid);
    writeSweepHistory(user?.uid, [
      ...history,
      { amount: sweep, goalId: updatedFirstGoal?.id ?? null },
    ]);
    if (updatedFirstGoal && user?.uid && hydratedUidRef.current === user.uid) {
      void upsertGoalCloud(user.uid, updatedFirstGoal, true).catch(() => {});
    }
    showToast(`Swept ${formatMoney(sweep, state.currency)} unused allowance into savings!`);
  }

  function handleRevertSweep() {
    const currentSwept = Math.max(0, state.budget.sweptToSavings);
    if (currentSwept <= 0) {
      writeSweepHistory(user?.uid, []);
      return;
    }

    const history = readSweepHistory(user?.uid);
    const lastEntry = history.length > 0 ? history[history.length - 1] : null;
    const revertAmount = lastEntry
      ? Math.min(currentSwept, Math.max(0, Math.round(lastEntry.amount)))
      : currentSwept;

    if (revertAmount <= 0) return;

    const targetGoal = lastEntry
      ? lastEntry.goalId
        ? state.goals.find((g) => g.id === lastEntry.goalId) ?? null
        : null
      : state.goals.length > 0
        ? state.goals[0]
        : null;

    const updatedGoal = targetGoal
      ? { ...targetGoal, currentAmount: Math.max(0, targetGoal.currentAmount - revertAmount) }
      : null;

    const remainingAfter = Math.max(0, currentSwept - revertAmount);
    writeSweepHistory(
      user?.uid,
      lastEntry && remainingAfter > 0 ? history.slice(0, -1) : []
    );

    updateState(
      (prev) => ({
        ...prev,
        budget: {
          ...prev.budget,
          sweptToSavings: Math.max(0, prev.budget.sweptToSavings - revertAmount),
        },
        gamification: {
          ...prev.gamification,
          skippedSavingsTotal: Math.max(0, prev.gamification.skippedSavingsTotal - revertAmount),
        },
        goals:
          updatedGoal
            ? prev.goals.map((g) => (g.id === updatedGoal.id ? updatedGoal : g))
            : prev.goals,
      }),
      true
    );

    if (updatedGoal && user?.uid && hydratedUidRef.current === user.uid) {
      void upsertGoalCloud(user.uid, updatedGoal, true).catch(() => {});
    }

    showToast(`Reverted ${formatMoney(revertAmount, state.currency)} back to available balance.`);
  }

  function handleToggleChallenge(id: string) {
    updateState((prev) => ({
      ...prev,
      gamification: {
        ...prev.gamification,
        challenges: prev.gamification.challenges.map((c) =>
          c.id === id ? { ...c, completed: !c.completed } : c
        ),
      },
    }));
  }

  async function handleChangeCurrency(currency: CurrencyCode) {
    const uid = user?.uid;
    const next: PauseState = { ...state, currency, updatedAt: Date.now() };
    setState(next);

    if (uid && hydratedUidRef.current === uid) {
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      try {
        await saveWorkspaceMeta(uid, next);
        showToast(`Currency set to ${currency}.`);
      } catch {
        showToast('Could not save currency to your account. Please try again.');
      }
      return;
    }

    showToast(`Currency set to ${currency}.`);
  }

  function handleSaveInsights(savedInsights: AIInsight[]) {
    updateState((prev) => ({ ...prev, savedInsights }));
  }

  async function handleResetEmpty() {
    const empty = { ...createEmptyState(), currency: state.currency };
    const txIds = state.transactions.map((t) => t.id);
    const goalIds = state.goals.map((g) => g.id);
    const subIds = state.subscriptions.map((s) => s.id);
    const waitIds = state.waiting.map((w) => w.id);

    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);

    if (user?.uid && hydratedUidRef.current === user.uid) {
      try {
        await clearUserWorkspaceCloud(user.uid, empty, txIds, goalIds, subIds, waitIds);
        writeSweepHistory(user.uid, []);
        setState(empty);
        showToast('Your account has been cleared.');
      } catch {
        showToast('Could not clear your account right now. Please try again.');
      }
      return;
    }

    writeSweepHistory(user?.uid, []);
    setState(empty);
    showToast('Your account has been cleared.');
  }

  async function handleSignOut() {
    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    hydratedUidRef.current = null;
    setCloudError(null);
    setState(createEmptyState());
    await signOut(auth);
  }

  // Gate 1: Waiting for Firebase Auth initialization
  if (!authReady) {
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center gap-3 text-ink">
        <span className="font-display text-2xl font-bold tracking-tight text-navy-900">PAUSE</span>
        <Loader2 className="w-5 h-5 text-emerald-brand animate-spin" />
      </div>
    );
  }

  // Gate 2: Require Google Sign-In before entering PAUSE
  if (!user) {
    return <AuthGate />;
  }

  // Gate 3: Initial cloud load error
  if (cloudError && hydratedUidRef.current !== user.uid) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-surface border border-line rounded-3xl p-7 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-crimson-brand mx-auto" />
          <h1 className="font-display text-xl font-bold text-ink">Unable to load your account</h1>
          <p className="text-sm text-ink-secondary">{cloudError}</p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
            <button
              type="button"
              onClick={() => void hydrateWorkspace(user.uid)}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium cursor-pointer"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[44px] px-5 rounded-xl border border-line hover:bg-canvas text-ink text-sm font-medium cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 4: Loading private account data on sign-in
  if (cloudLoading && hydratedUidRef.current !== user.uid) {
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center gap-3 text-ink px-5 text-center">
        <span className="font-display text-2xl font-bold tracking-tight text-navy-900">PAUSE</span>
        <Loader2 className="w-5 h-5 text-emerald-brand animate-spin" />
        <p className="text-sm text-ink-secondary">Loading your private PAUSE account...</p>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label ?? 'Dashboard';
  const mobilePrimary: SectionId[] = ['dashboard', 'transactions', 'coach', 'buy'];

  return (
    <div className="min-h-dvh flex bg-canvas text-ink">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-navy-950 text-slate-200 sticky top-0 h-dvh">
        <div className="h-16 px-6 flex items-center justify-between border-b border-navy-800">
          <button
            type="button"
            onClick={() => setSection('dashboard')}
            className="font-display text-xl font-bold tracking-tight text-white cursor-pointer"
          >
            PAUSE
          </button>
        </div>

        <nav aria-label="Sidebar navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const showCount = item.id === 'buy' && state.waiting.length > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-brand text-white'
                    : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {showCount && (
                  <span className="ml-auto text-xs tabular-nums opacity-90">
                    {state.waiting.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom account strip in sidebar */}
        <div className="p-4 border-t border-navy-800">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">
                {user.displayName || 'Signed in'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-navy-800 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-surface/95 backdrop-blur-md border-b border-line">
          <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="lg:hidden font-display text-lg font-bold tracking-tight text-navy-900 shrink-0">
                PAUSE
              </span>
              <span className="hidden lg:inline text-sm font-semibold text-ink truncate">
                {activeNavLabel}
              </span>
              {cloudLoading && (
                <Loader2 className="w-3.5 h-3.5 text-emerald-brand animate-spin shrink-0" />
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSection('transactions');
                  setShowAddTxModal(true);
                }}
                className="min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add transaction</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 lg:pb-10">
          {section === 'dashboard' && (
            <DashboardView
              state={state}
              finances={finances}
              snapshot={snapshot}
              onNavigate={setSection}
              onOpenAddTx={() => {
                setSection('transactions');
                setShowAddTxModal(true);
              }}
              onSweepUnused={handleSweepUnused}
              onRevertSweep={handleRevertSweep}
              onToggleChallenge={handleToggleChallenge}
              onSaveInsights={handleSaveInsights}
              onQuickSetup={handleQuickSetup}
            />
          )}

          {section === 'transactions' && (
            <TransactionsView
              transactions={state.transactions}
              budget={state.budget}
              accountBalances={{
                personal: finances.personalBalance,
                savings: finances.savingsBalance,
                emergency: finances.emergencyBalance,
              }}
              currency={state.currency}
              showAddModal={showAddTxModal}
              onOpenAddModal={() => setShowAddTxModal(true)}
              onCloseAddModal={() => setShowAddTxModal(false)}
              onSaveTransaction={handleSaveTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenCoach={() => setSection('coach')}
            />
          )}

          {section === 'budget' && (
            <BudgetPlannerView
              budget={state.budget}
              finances={finances}
              currency={state.currency}
              onChangeBudget={handleBudgetChange}
            />
          )}

          {section === 'goals' && (
            <SavingsGoalsView
              goals={state.goals}
              gamification={state.gamification}
              finances={finances}
              currency={state.currency}
              onSaveGoal={handleSaveGoal}
              onDeleteGoal={handleDeleteGoal}
              onToggleChallenge={handleToggleChallenge}
              onMilestoneReached={showToast}
            />
          )}

          {section === 'coach' && (
            <AICoachView
              userId={user.uid}
              snapshot={snapshot}
              prefillPrompt={coachPrefill}
              onClearPrefill={() => setCoachPrefill(null)}
            />
          )}

          {section === 'buy' && (
            <BeforeYouBuyView
              snapshot={snapshot}
              currency={state.currency}
              waiting={state.waiting}
              onSkipAndSave={handleSkipAndSave}
              onAddToWaiting={handleAddToWaiting}
              onBuyNow={handleBuyNow}
              onRemoveWaiting={handleRemoveWaiting}
              onAskCoach={(prompt) => {
                setCoachPrefill(prompt);
                setSection('coach');
              }}
            />
          )}

          {section === 'subscriptions' && (
            <SubscriptionsView
              subscriptions={state.subscriptions}
              finances={finances}
              currency={state.currency}
              onSaveSubscription={handleSaveSubscription}
              onDeleteSubscription={handleDeleteSubscription}
            />
          )}

          {section === 'settings' && (
            <SettingsView
              state={state}
              theme={theme}
              userEmail={user.email}
              userName={user.displayName}
              onChangeTheme={setTheme}
              onChangeCurrency={handleChangeCurrency}
              onResetEmpty={() => void handleResetEmpty()}
              onSignOut={() => void handleSignOut()}
            />
          )}
        </main>
      </div>

      {/* Transient toast confirmation */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-navy-900 text-white text-sm font-medium shadow-xl max-w-[calc(100vw-2rem)] text-center"
        >
          {toast}
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {mobilePrimary.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSection(id);
                  setMobileMoreOpen(false);
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  active ? 'text-emerald-brand' : 'text-ink-muted'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
                <span className="text-[10px] font-medium leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !mobilePrimary.includes(section) ? 'text-emerald-brand' : 'text-ink-muted'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer */}
      {mobileMoreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More sections"
          className="lg:hidden fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full bg-surface rounded-t-3xl p-5 pb-8 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <span className="font-display text-base font-bold text-ink">More in PAUSE</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(['budget', 'goals', 'subscriptions', 'settings'] as SectionId[]).map((id) => {
              const item = NAV_ITEMS.find((n) => n.id === id)!;
              const Icon = item.icon;
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSection(id);
                    setMobileMoreOpen(false);
                  }}
                  className={`w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer ${
                    active ? 'bg-emerald-soft text-emerald-text' : 'text-ink hover:bg-canvas'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
