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
  Landmark,
  CreditCard,
  ScanLine,
  BookOpen,
  Globe,
} from 'lucide-react';
import { APP_LANGUAGES, type AppLanguageCode } from '../shared/languages.ts';
import { getUiCopy } from '../shared/i18n.ts';
import { fetchServerHealth, type ServerHealth } from './utils/api.ts';
import {
  getSavedBulbulPrefs,
  getSavedDemoMode,
  saveBulbulPrefs,
  saveDemoMode,
} from './utils/tts.ts';
import { auth } from './firebase.ts';
import type {
  AIInsight,
  BeforeYouBuyResult,
  BudgetPlan,
  CoachAction,
  CoachChatThread,
  CurrencyCode,
  DebitAccount,
  PauseState,
  SavingsGoal,
  SectionId,
  SubscriptionItem,
  Transaction,
  WaitingItem,
} from '../shared/types.ts';
import { createEmptyState } from '../shared/emptyState.ts';
import {
  applyRecurringIncomeDeltaToBudget,
  buildAutoFixedIncomeTransaction,
  buildFinancialSnapshot,
  computeFinances,
  formatMoney,
  getCurrentMonthKey,
  getRecurringIncomeDelta,
  getTodayISO,
  isAutoFixedIncomeTx,
  isPlannedSyncedMonthlyTx,
  shouldAutoLogFixedIncome,
} from '../shared/finance.ts';
import {
  addWaitingCloud,
  clearJudgeCoachChats,
  clearUserWorkspaceCloud,
  deleteGoalCloud,
  deleteSubscriptionCloud,
  deleteTransactionCloud,
  deleteWaitingCloud,
  loadOrCreateUserWorkspace,
  saveWorkspaceMeta,
  upsertCoachChatCloud,
  upsertGoalCloud,
  upsertSubscriptionCloud,
  upsertTransactionCloud,
} from './utils/firestoreSync.ts';
import {
  clearJudgeToken,
  loadJudgeWorkspaceState,
  resetJudgeWorkspaceState,
  saveJudgeWorkspaceState,
  setJudgeToken,
} from './utils/judgeSession.ts';
import { clearDebts } from './utils/debtStore.ts';
import { AuthGate, type JudgeSessionUser } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { BudgetPlannerView } from './components/BudgetPlannerView.tsx';
import { SavingsGoalsView } from './components/SavingsGoalsView.tsx';
import { AICoachView } from './components/AICoachView.tsx';
import { BeforeYouBuyView } from './components/BeforeYouBuyView.tsx';
import { SubscriptionsView } from './components/SubscriptionsView.tsx';
import { DebtView } from './components/debt/DebtView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { BankView, appendDismissedBankIds } from './components/BankView.tsx';
import { ReceiptScannerModal } from './components/ReceiptScannerModal.tsx';
import { HowToUseView } from './components/HowToUseView.tsx';
import { OnboardingSetupView, type OnboardingSetupPayload } from './components/OnboardingSetupView.tsx';

const NAV_ITEMS: { id: SectionId; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'guide', label: 'How to Use', shortLabel: 'Guide', icon: BookOpen },
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', shortLabel: 'Ledger', icon: ArrowLeftRight },
  { id: 'bank', label: 'Bank account', shortLabel: 'Bank', icon: Landmark },
  { id: 'budget', label: 'Budget Planner', shortLabel: 'Budget', icon: PieChart },
  { id: 'goals', label: 'Savings Goals', shortLabel: 'Goals', icon: Target },
  { id: 'coach', label: 'AI Financial Coach', shortLabel: 'Coach', icon: Sparkles },
  { id: 'buy', label: 'Before You Buy', shortLabel: 'Check', icon: ShieldCheck },
  { id: 'subscriptions', label: 'Subscriptions', shortLabel: 'Subs', icon: Repeat },
  { id: 'debt', label: 'Debt Deleter', shortLabel: 'Debt', icon: CreditCard },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export default function App() {
  const [section, setSection] = useState<SectionId>('dashboard');
  const [state, setState] = useState<PauseState>(() => createEmptyState());
  const [user, setUser] = useState<User | null>(null);
  const [judgeUser, setJudgeUser] = useState<JudgeSessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showAddTxModal, setShowAddTxModal] = useState(false);
  const [showScanReceiptModal, setShowScanReceiptModal] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [coachPrefill, setCoachPrefill] = useState<string | null>(null);
  const [coachInitialChatId, setCoachInitialChatId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('pause-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [language, setLanguage] = useState<AppLanguageCode>(() => getSavedBulbulPrefs().languageCode);
  const [demoMode, setDemoMode] = useState<boolean>(() => getSavedDemoMode());
  const [health, setHealth] = useState<ServerHealth | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('pause-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    let active = true;
    void fetchServerHealth().then((data) => {
      if (active && data) setHealth(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const toastRef = useRef<number | null>(null);
  const metaTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const autoPaydayFiredRef = useRef<string | null>(null);

  const isJudgeMode = Boolean(judgeUser);
  const activeUid = judgeUser?.uid ?? user?.uid ?? null;
  const activeEmail = judgeUser?.email ?? user?.email ?? null;
  const activeDisplayName = judgeUser?.displayName ?? user?.displayName ?? null;

  // Listen for Google Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        clearJudgeToken();
        setJudgeUser(null);
      } else if (!judgeUser) {
        if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
        hydratedUidRef.current = null;
        setCloudError(null);
        setCloudLoading(false);
        setState(createEmptyState());
        setSection('dashboard');
      }
    });
    return unsub;
  }, [judgeUser]);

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

  function handleChangeLanguage(next: AppLanguageCode) {
    setLanguage(next);
    const { speaker } = getSavedBulbulPrefs();
    saveBulbulPrefs(next, speaker);
  }

  function handleChangeDemoMode(enabled: boolean) {
    setDemoMode(enabled);
    saveDemoMode(enabled);
    showToast(enabled ? 'Sample Demo Preview enabled.' : 'Switched to live AI backend.');
  }

  function scheduleMetaSync(next: PauseState) {
    if (isJudgeMode) {
      saveJudgeWorkspaceState(next);
      return;
    }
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
      if (isJudgeMode) {
        saveJudgeWorkspaceState(next);
      } else if (syncMeta) {
        scheduleMetaSync(next);
      }
      return next;
    });
  }

  const finances = useMemo(() => computeFinances(state), [state]);
  const snapshot = useMemo(() => buildFinancialSnapshot(state), [state]);

  // Automatically log & split ONLY fixed recurring monthly income once per month on payday.
  useEffect(() => {
    if (!state.onboardingCompleted) return;
    if (!activeUid) return;
    if (!isJudgeMode && hydratedUidRef.current !== activeUid) return;

    const autoTx = shouldAutoLogFixedIncome(state);
    if (!autoTx) return;

    const fireKey = `${activeUid}:${autoTx.id}`;
    if (autoPaydayFiredRef.current === fireKey) return;
    autoPaydayFiredRef.current = fireKey;

    const monthKey = getCurrentMonthKey();
    const nextState: PauseState = {
      ...state,
      transactions: [autoTx, ...state.transactions.filter((t) => t.id !== autoTx.id)],
      budget: {
        ...state.budget,
        lastAutoPaydayMonth: monthKey,
      },
      updatedAt: Date.now(),
    };

    setState(nextState);
    if (isJudgeMode) {
      saveJudgeWorkspaceState(nextState);
    } else if (user?.uid && hydratedUidRef.current === user.uid) {
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      void upsertTransactionCloud(user.uid, autoTx, false).catch(() => {
        showToast('Could not sync payday income to your account.');
      });
      void saveWorkspaceMeta(user.uid, nextState).catch(() => {
        // Fallback already saved locally in firestoreSync.ts
      });
    }

    showToast(
      `Fixed monthly income (${formatMoney(autoTx.amount, state.currency)}) auto-logged and ${
        state.budget.splitMonthlyIncome ? 'split' : 'added'
      } for payday.`
    );
  }, [activeUid, isJudgeMode, state, user?.uid]);

  function handleLogPaydayNow() {
    const monthKey = getCurrentMonthKey();
    if (state.transactions.some((t) => t.id === `auto-salary-${monthKey}`)) {
      showToast(`Fixed monthly income is already logged for ${monthKey}.`);
      return;
    }
    const tx = buildAutoFixedIncomeTransaction(state.budget, monthKey);
    if (!tx) {
      showToast('Enter a fixed monthly income amount first.');
      return;
    }

    const nextState: PauseState = {
      ...state,
      transactions: [tx, ...state.transactions],
      budget: {
        ...state.budget,
        lastAutoPaydayMonth: monthKey,
      },
      updatedAt: Date.now(),
    };

    setState(nextState);
    if (activeUid) {
      autoPaydayFiredRef.current = `${activeUid}:${tx.id}`;
    }

    if (isJudgeMode) {
      saveJudgeWorkspaceState(nextState);
    } else if (user?.uid && hydratedUidRef.current === user.uid) {
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      void upsertTransactionCloud(user.uid, tx, false).catch(() => {
        showToast('Could not sync payday income to your account.');
      });
      void saveWorkspaceMeta(user.uid, nextState).catch(() => {});
    }

    showToast(
      `Fixed monthly income (${formatMoney(tx.amount, state.currency)}) logged and ${
        state.budget.splitMonthlyIncome ? 'split' : 'added'
      } for ${monthKey}.`
    );
  }

  // Handlers
  function handleQuickSetup(options: {
    startingBalance: number;
    startingSavings: number;
    monthlyIncome: number;
    splitMonthlyIncome: boolean;
    savingsPct?: number;
    personalPct?: number;
    emergencyPct?: number;
  }) {
    const uid = user?.uid;
    const cleanBalance = Math.max(0, Number.isFinite(options.startingBalance) ? options.startingBalance : 0);
    const cleanSavings = Math.max(0, Number.isFinite(options.startingSavings) ? options.startingSavings : 0);
    const cleanIncome = Math.max(0, Number.isFinite(options.monthlyIncome) ? options.monthlyIncome : 0);

    const next: PauseState = {
      ...state,
      budget: {
        ...state.budget,
        startingBalance: cleanBalance,
        startingSavings: cleanSavings,
        monthlyIncome: cleanIncome,
        splitMonthlyIncome: Boolean(options.splitMonthlyIncome),
        ...(options.splitMonthlyIncome &&
        typeof options.savingsPct === 'number' &&
        typeof options.personalPct === 'number' &&
        typeof options.emergencyPct === 'number'
          ? {
              savingsPct: Math.min(100, Math.max(0, Math.round(options.savingsPct))),
              essentialsPct: 0,
              personalPct: Math.min(100, Math.max(0, Math.round(options.personalPct))),
              emergencyPct: Math.min(100, Math.max(0, Math.round(options.emergencyPct))),
            }
          : {}),
        incomeSources:
          cleanIncome > 0
            ? [{ id: 'inc-main', name: 'Monthly income', amount: cleanIncome, frequency: 'monthly' }]
            : [],
      },
      updatedAt: Date.now(),
    };

    setState(next);
    showToast(
      options.splitMonthlyIncome
        ? 'Numbers & allocation split saved to Budget Planner.'
        : 'Numbers saved. Monthly income added without splitting yet.'
    );

    if (isJudgeMode) {
      saveJudgeWorkspaceState(next);
    } else if (uid && hydratedUidRef.current === uid) {
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      void saveWorkspaceMeta(uid, next).catch(() => {
        showToast('Could not save numbers to your account. Please try again.');
      });
    }
  }

  async function handleCompleteOnboarding(payload: OnboardingSetupPayload) {
    const uid = user?.uid;
    const cleanIncome = Math.max(0, Number.isFinite(payload.monthlyIncome) ? payload.monthlyIncome : 0);
    const cleanBalance = Math.max(0, Number.isFinite(payload.startingBalance) ? payload.startingBalance : 0);
    const cleanSavings = Math.max(0, Number.isFinite(payload.startingSavings) ? payload.startingSavings : 0);
    const cleanEmergency = Math.max(0, Number.isFinite(payload.startingEmergency) ? payload.startingEmergency : 0);

    const next: PauseState = {
      ...state,
      currency: payload.currency,
      onboardingCompleted: true,
      budget: {
        ...state.budget,
        startingBalance: cleanBalance,
        startingSavings: cleanSavings,
        startingEmergency: cleanEmergency,
        monthlyIncome: cleanIncome,
        splitMonthlyIncome: payload.splitMonthlyIncome,
        personalPct: Math.min(100, Math.max(0, Math.round(payload.personalPct))),
        savingsPct: Math.min(100, Math.max(0, Math.round(payload.savingsPct))),
        emergencyPct: Math.min(100, Math.max(0, Math.round(payload.emergencyPct))),
        essentialsPct: 0,
        incomeSources:
          cleanIncome > 0
            ? [{ id: 'inc-main', name: 'Monthly income', amount: cleanIncome, frequency: 'monthly' }]
            : [],
        autoLogFixedIncome: Boolean(payload.autoLogFixedIncome),
        ...(typeof payload.paydayDay === 'number' ? { paydayDay: payload.paydayDay } : {}),
        ...(payload.paydayTargetAccount ? { paydayTargetAccount: payload.paydayTargetAccount } : {}),
      },
      updatedAt: Date.now(),
    };

    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    if (isJudgeMode) {
      saveJudgeWorkspaceState(next);
    } else if (uid && hydratedUidRef.current === uid) {
      await saveWorkspaceMeta(uid, next);
    }

    setState(next);
    setSection('dashboard');
    showToast('Setup complete! Welcome to PAUSE.');
  }

  function handleSaveTransaction(tx: Transaction, isEdit: boolean) {
    const prevTx = isEdit ? state.transactions.find((t) => t.id === tx.id) : undefined;
    // Promote legacy/one-time tx IDs to tx-rec-* when switched to recurring monthly income so
    // computeFinances recognizes it as already included in Planned monthly income (zero double-count).
    const shouldPromoteToRecId =
      isEdit &&
      tx.type === 'income' &&
      tx.incomeFrequency === 'monthly' &&
      !isAutoFixedIncomeTx(tx) &&
      !isPlannedSyncedMonthlyTx(tx);
    const savedTx: Transaction = shouldPromoteToRecId
      ? {
          ...tx,
          id: `tx-rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        }
      : tx;
    const recurringDelta = getRecurringIncomeDelta(prevTx, savedTx);
    const nextBudget =
      recurringDelta !== 0
        ? applyRecurringIncomeDeltaToBudget(state.budget, recurringDelta)
        : state.budget;

    const nextState: PauseState = {
      ...state,
      budget: nextBudget,
      transactions: isEdit
        ? state.transactions.map((t) => (t.id === tx.id ? savedTx : t))
        : [savedTx, ...state.transactions],
      updatedAt: Date.now(),
    };

    setState(nextState);
    if (isJudgeMode) {
      saveJudgeWorkspaceState(nextState);
    } else if (user?.uid && hydratedUidRef.current === user.uid) {
      if (shouldPromoteToRecId && prevTx) {
        void deleteTransactionCloud(user.uid, prevTx.id).catch(() => {});
        void upsertTransactionCloud(user.uid, savedTx, false).catch(() =>
          showToast('Could not sync transaction to your account.')
        );
      } else {
        void upsertTransactionCloud(user.uid, savedTx, isEdit).catch(() =>
          showToast('Could not sync transaction to your account.')
        );
      }
      if (recurringDelta !== 0) {
        if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
        void saveWorkspaceMeta(user.uid, nextState).catch(() => {
          showToast('Could not sync Planned monthly income to your account.');
        });
      }
    }

    if (recurringDelta !== 0) {
      showToast(
        `${isEdit ? 'Transaction updated' : 'Recurring income added'} · Planned monthly income is now ${formatMoney(
          nextBudget.monthlyIncome,
          state.currency
        )}.`
      );
    } else {
      showToast(isEdit ? 'Transaction updated.' : `${savedTx.type === 'income' ? 'Income' : 'Expense'} added.`);
    }
  }

  function handleDeleteTransaction(id: string) {
    const target = state.transactions.find((t) => t.id === id);
    const recurringDelta = getRecurringIncomeDelta(target, undefined);
    const nextBudget =
      recurringDelta !== 0
        ? applyRecurringIncomeDeltaToBudget(state.budget, recurringDelta)
        : state.budget;

    const nextState: PauseState = {
      ...state,
      budget: nextBudget,
      transactions: state.transactions.filter((t) => t.id !== id),
      updatedAt: Date.now(),
    };

    setState(nextState);
    if (id.startsWith('bank-') && user?.uid) {
      appendDismissedBankIds(user.uid, [id]);
    }
    if (isJudgeMode) {
      saveJudgeWorkspaceState(nextState);
    } else if (user?.uid && hydratedUidRef.current === user.uid) {
      void deleteTransactionCloud(user.uid, id).catch(() => {
        showToast('Could not remove transaction from your account.');
      });
      if (recurringDelta !== 0) {
        if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
        void saveWorkspaceMeta(user.uid, nextState).catch(() => {
          showToast('Could not sync Planned monthly income to your account.');
        });
      }
    }

    if (recurringDelta !== 0) {
      showToast(
        `Transaction removed · Planned monthly income is now ${formatMoney(
          nextBudget.monthlyIncome,
          state.currency
        )}.`
      );
    } else {
      showToast('Transaction removed.');
    }
  }

  function handleImportBankTransactions(transactions: Transaction[]) {
    if (transactions.length === 0) return;
    const ids = new Set(transactions.map((tx) => tx.id));
    updateState((prev) => ({
      ...prev,
      transactions: [...transactions, ...prev.transactions.filter((tx) => !ids.has(tx.id))],
    }));
    showToast(
      `Added ${transactions.length} ${transactions.length === 1 ? 'payment' : 'payments'} from your bank.`
    );
    if (user?.uid && hydratedUidRef.current === user.uid) {
      const uid = user.uid;
      void Promise.allSettled(transactions.map((tx) => upsertTransactionCloud(uid, tx, false))).then(
        (results) => {
          if (results.some((r) => r.status === 'rejected')) {
            showToast('Could not save every bank payment to your account.');
          }
        }
      );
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

  function handleSweepUnused(customAmount?: number) {
    const maxSweep = Math.max(0, Math.round(finances.personalBalance));
    const defaultSweep = Math.max(0, Math.round(finances.remainingDailyAllowance));
    const rawTarget =
      customAmount !== undefined && Number.isFinite(customAmount)
        ? Math.round(customAmount)
        : defaultSweep;
    const sweep = Math.min(maxSweep, Math.max(0, rawTarget));
    if (sweep <= 0) return;

    updateState(
      (prev) => ({
        ...prev,
        budget: { ...prev.budget, sweptToSavings: prev.budget.sweptToSavings + sweep },
        gamification: {
          ...prev.gamification,
          skippedSavingsTotal: prev.gamification.skippedSavingsTotal + sweep,
        },
      }),
      true
    );
    const history = readSweepHistory(activeUid ?? undefined);
    writeSweepHistory(activeUid ?? undefined, [
      ...history,
      { amount: sweep, goalId: null },
    ]);
    showToast(`Swept ${formatMoney(sweep, state.currency)} from Personal spending to Total savings account.`);
  }

  function handleRevertSweep(customAmount?: number) {
    const currentSwept = Math.max(0, Math.round(state.budget.sweptToSavings));
    if (currentSwept <= 0) {
      writeSweepHistory(activeUid ?? undefined, []);
      return;
    }

    const rawRevert =
      customAmount !== undefined && Number.isFinite(customAmount)
        ? Math.round(customAmount)
        : currentSwept;
    const revertAmount = Math.min(currentSwept, Math.max(0, rawRevert));
    if (revertAmount <= 0) return;

    // Walk sweep history LIFO so partial or full reverts remain accurate
    // and only reverse goal additions that actually came from older sweeps.
    const history = readSweepHistory(activeUid ?? undefined);
    const nextHistory = [...history];
    const goalDeductions = new Map<string, number>();
    let remainingToMatch = revertAmount;

    while (remainingToMatch > 0 && nextHistory.length > 0) {
      const last = nextHistory[nextHistory.length - 1];
      const take = Math.min(remainingToMatch, Math.round(last.amount));
      if (last.goalId) {
        goalDeductions.set(last.goalId, (goalDeductions.get(last.goalId) ?? 0) + take);
      }
      remainingToMatch -= take;
      if (take >= last.amount) {
        nextHistory.pop();
      } else {
        nextHistory[nextHistory.length - 1] = {
          ...last,
          amount: Math.max(0, last.amount - take),
        };
      }
    }

    const remainingSweptAfter = Math.max(0, currentSwept - revertAmount);
    writeSweepHistory(activeUid ?? undefined, remainingSweptAfter > 0 ? nextHistory : []);

    const updatedGoalsForCloud: SavingsGoal[] = [];
    const nextGoals = state.goals.map((g) => {
      const deduct = goalDeductions.get(g.id) ?? 0;
      if (deduct <= 0) return g;
      const updated = { ...g, currentAmount: Math.max(0, g.currentAmount - deduct) };
      updatedGoalsForCloud.push(updated);
      return updated;
    });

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
        goals: nextGoals.length > 0 && updatedGoalsForCloud.length > 0 ? nextGoals : prev.goals,
      }),
      true
    );

    if (user?.uid && hydratedUidRef.current === user.uid) {
      updatedGoalsForCloud.forEach((g) => {
        void upsertGoalCloud(user.uid, g, true).catch(() => {});
      });
    }

    const isAll = revertAmount >= currentSwept;
    showToast(
      isAll
        ? `Reverted all ${formatMoney(revertAmount, state.currency)} back to Personal spending.`
        : `Reverted ${formatMoney(revertAmount, state.currency)} back to Personal spending.`
    );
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

  function handleExecuteCoachAction(action: CoachAction): CoachAction | null {
    if (action.kind === 'add_transaction') {
      const txId =
        action.txId && action.txId.length > 0
          ? action.txId
          : `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const tx: Transaction = {
        id: txId,
        type: action.txType,
        category: action.category,
        amount: action.amount,
        description: action.description,
        date: getTodayISO(),
        paymentMethod: action.paymentMethod,
        ...(action.txType === 'expense'
          ? { debitAccount: action.debitAccount ?? 'personal' }
          : {
              ...(action.skipAllocation ? { skipAllocation: true } : {}),
              ...(action.skipAllocation && action.targetAccount
                ? { targetAccount: action.targetAccount }
                : {}),
            }),
        createdAt: Date.now(),
      };
      const exists = state.transactions.some((t) => t.id === txId);
      handleSaveTransaction(tx, exists);
      return {
        ...action,
        txId,
        status: 'applied',
      };
    }

    if (action.kind === 'update_transaction') {
      const existing = state.transactions.find((t) => t.id === action.txId);
      if (!existing) {
        showToast('Could not find that transaction to update.');
        return null;
      }
      const previousSnapshot = action.previousSnapshot ?? {
        amount: existing.amount,
        description: existing.description,
        category: existing.category,
        paymentMethod: existing.paymentMethod,
        ...(existing.debitAccount ? { debitAccount: existing.debitAccount } : {}),
        ...(typeof existing.skipAllocation === 'boolean' ? { skipAllocation: existing.skipAllocation } : {}),
        ...(existing.targetAccount ? { targetAccount: existing.targetAccount } : {}),
      };
      const updatedTx: Transaction = {
        ...existing,
        ...(action.amount !== undefined ? { amount: action.amount } : {}),
        ...(action.description !== undefined ? { description: action.description } : {}),
        ...(action.category !== undefined ? { category: action.category } : {}),
        ...(action.paymentMethod !== undefined ? { paymentMethod: action.paymentMethod } : {}),
        ...(existing.type === 'expense' && action.debitAccount
          ? { debitAccount: action.debitAccount }
          : {}),
        ...(existing.type === 'income' && action.skipAllocation !== undefined
          ? { skipAllocation: action.skipAllocation }
          : {}),
        ...(existing.type === 'income' && action.targetAccount
          ? { targetAccount: action.targetAccount }
          : {}),
      };
      handleSaveTransaction(updatedTx, true);
      return {
        ...action,
        previousSnapshot,
        status: 'applied',
      };
    }

    if (action.kind === 'delete_transaction') {
      const existing = state.transactions.find((t) => t.id === action.txId);
      if (!existing) {
        showToast('Transaction was already removed.');
        return null;
      }
      handleDeleteTransaction(existing.id);
      return { ...action, status: 'applied' };
    }

    if (action.kind === 'add_waiting') {
      const newItem: WaitingItem = {
        id: `wait-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        item: action.item,
        price: action.price,
        essential: action.essential,
        verdict: action.verdict,
        reason: action.reason,
        createdAt: Date.now(),
        unlockAt: Date.now() + 24 * 60 * 60 * 1000,
      };
      updateState((prev) => ({ ...prev, waiting: [newItem, ...prev.waiting] }));
      showToast(`Added “${action.item}” to your 24-hour cooling-off list.`);
      if (user?.uid && hydratedUidRef.current === user.uid) {
        void addWaitingCloud(user.uid, newItem).catch(() => {});
      }
      return { ...action, status: 'applied' };
    }

    if (action.kind === 'update_budget_split') {
      handleBudgetChange({
        ...state.budget,
        splitMonthlyIncome: true,
        savingsPct: action.savingsPct,
        essentialsPct: 0,
        personalPct: action.personalPct,
        emergencyPct: action.emergencyPct,
      });
      showToast(
        `Updated split to ${action.savingsPct}% Savings / ${action.personalPct}% Personal / ${action.emergencyPct}% Emergency.`
      );
      return { ...action, status: 'applied' };
    }

    if (action.kind === 'contribute_goal') {
      const target = state.goals.find(
        (g) => g.name.toLowerCase() === action.goalName.toLowerCase()
      );
      if (!target) {
        showToast(`Goal “${action.goalName}” was not found.`);
        return null;
      }
      const updatedGoal: SavingsGoal = {
        ...target,
        currentAmount: target.currentAmount + action.amount,
      };
      handleSaveGoal(updatedGoal, true);
      showToast(`Added ${formatMoney(action.amount, state.currency)} to “${target.name}”!`);
      return { ...action, status: 'applied' };
    }

    if (action.kind === 'import_transactions') {
      if (!action.items || action.items.length === 0) {
        showToast('No transactions selected to import.');
        return null;
      }
      const now = Date.now();
      const baseRand = Math.random().toString(36).slice(2, 5);
      const newTxs: Transaction[] = action.items.slice(0, 60).map((item, idx) => {
        const clampedAmount = Math.max(0.01, Math.min(100_000_000, Math.round(item.amount * 100) / 100));
        return {
          id: `tx-${now.toString(36)}-${baseRand}-${idx}`,
          date: item.date,
          type: item.type,
          category: item.category,
          amount: clampedAmount,
          description: item.description.slice(0, 120),
          paymentMethod: item.paymentMethod,
          ...(item.type === 'expense'
            ? { debitAccount: item.debitAccount ?? 'personal' }
            : {
                ...(typeof item.skipAllocation === 'boolean'
                  ? { skipAllocation: item.skipAllocation }
                  : {}),
                ...(item.targetAccount ? { targetAccount: item.targetAccount } : {}),
              }),
          createdAt: now + (action.items.length - idx),
        };
      });
      const importedTxIds = newTxs.map((t) => t.id);
      updateState((prev) => ({
        ...prev,
        transactions: [...newTxs, ...prev.transactions],
      }));
      showToast(
        `Imported ${newTxs.length} ${newTxs.length === 1 ? 'transaction' : 'transactions'} to Ledger.`
      );
      if (user?.uid && hydratedUidRef.current === user.uid) {
        const uid = user.uid;
        void Promise.allSettled(
          newTxs.map((tx) => upsertTransactionCloud(uid, tx, false))
        ).then((results) => {
          if (results.some((r) => r.status === 'rejected')) {
            showToast('Some imported transactions could not sync to your account.');
          }
        });
      }
      return { ...action, importedTxIds, status: 'applied' };
    }

    return null;
  }

  function handleUndoCoachAction(action: CoachAction): boolean {
    if (action.kind === 'add_transaction' && action.txId) {
      handleDeleteTransaction(action.txId);
      showToast(`Undid “${action.description}”.`);
      return true;
    }

    if (action.kind === 'update_transaction' && action.previousSnapshot) {
      const existing = state.transactions.find((t) => t.id === action.txId);
      if (!existing) {
        showToast('Original transaction is no longer available.');
        return false;
      }
      const restored: Transaction = {
        ...existing,
        amount: action.previousSnapshot.amount,
        description: action.previousSnapshot.description,
        category: action.previousSnapshot.category,
        paymentMethod: action.previousSnapshot.paymentMethod,
        ...(existing.type === 'expense'
          ? { debitAccount: action.previousSnapshot.debitAccount ?? 'personal' }
          : {
              ...(typeof action.previousSnapshot.skipAllocation === 'boolean'
                ? { skipAllocation: action.previousSnapshot.skipAllocation }
                : {}),
              ...(action.previousSnapshot.targetAccount
                ? { targetAccount: action.previousSnapshot.targetAccount }
                : {}),
            }),
      };
      handleSaveTransaction(restored, true);
      showToast('Reverted transaction update.');
      return true;
    }

    if (action.kind === 'import_transactions' && action.importedTxIds?.length) {
      const idSet = new Set(action.importedTxIds);
      const count = action.importedTxIds.length;
      updateState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
      }));
      showToast(`Undid import of ${count} ${count === 1 ? 'transaction' : 'transactions'}.`);
      if (user?.uid && hydratedUidRef.current === user.uid) {
        const uid = user.uid;
        void Promise.allSettled(
          action.importedTxIds.map((id) => deleteTransactionCloud(uid, id))
        );
      }
      return true;
    }

    return false;
  }

  function handleSwitchCoachTxAccount(
    action: CoachAction,
    nextAccount: DebitAccount
  ): CoachAction | null {
    if (action.kind !== 'add_transaction' || action.txType !== 'expense') return null;
    const acctLabel =
      nextAccount === 'savings'
        ? 'Total savings account'
        : nextAccount === 'emergency'
          ? 'Emergency funds'
          : 'Personal spending';

    if (action.txId) {
      const existing = state.transactions.find((t) => t.id === action.txId);
      if (existing) {
        const updatedTx: Transaction = { ...existing, debitAccount: nextAccount };
        handleSaveTransaction(updatedTx, true);
        showToast(`Debited “${existing.description}” from ${acctLabel}.`);
        return {
          ...action,
          debitAccount: nextAccount,
          accountSpecified: true,
          label: `Logged ${formatMoney(existing.amount, state.currency)} expense · ${existing.description} (from ${acctLabel})`,
          status: 'applied',
        };
      }
    }

    return handleExecuteCoachAction({
      ...action,
      debitAccount: nextAccount,
      accountSpecified: true,
      label: `Logged ${formatMoney(action.amount, state.currency)} expense · ${action.description} (from ${acctLabel})`,
    });
  }

  function handleSwitchCoachIncomeMode(
    action: CoachAction,
    mode: 'split' | DebitAccount
  ): CoachAction | null {
    if (action.kind !== 'add_transaction' || action.txType !== 'income') return null;
    const isSplit = mode === 'split';
    const acctLabel =
      mode === 'savings'
        ? 'Total savings account'
        : mode === 'emergency'
          ? 'Emergency funds'
          : 'Personal spending';
    const modeLabel = isSplit ? 'Auto-split' : `100% to ${acctLabel}`;

    if (action.txId) {
      const existing = state.transactions.find((t) => t.id === action.txId);
      if (existing) {
        const updatedTx: Transaction = {
          ...existing,
          skipAllocation: !isSplit,
          ...(isSplit ? { targetAccount: undefined } : { targetAccount: mode }),
        };
        handleSaveTransaction(updatedTx, true);
        showToast(
          isSplit
            ? `“${existing.description}” set to Auto-split.`
            : `Allocated 100% of “${existing.description}” to ${acctLabel}.`
        );
        return {
          ...action,
          skipAllocation: !isSplit,
          accountSpecified: true,
          ...(isSplit ? { targetAccount: undefined } : { targetAccount: mode }),
          label: `Logged ${formatMoney(existing.amount, state.currency)} income · ${existing.description} (${modeLabel})`,
          status: 'applied',
        };
      }
    }

    return handleExecuteCoachAction({
      ...action,
      skipAllocation: !isSplit,
      accountSpecified: true,
      ...(isSplit ? { targetAccount: undefined } : { targetAccount: mode }),
      label: `Logged ${formatMoney(action.amount, state.currency)} income · ${action.description} (${modeLabel})`,
    });
  }

  async function handleOpenCoachWithThread(thread: CoachChatThread) {
    if (activeUid && (isJudgeMode || hydratedUidRef.current === activeUid)) {
      try {
        await upsertCoachChatCloud(activeUid, thread, true);
      } catch {
        // Still navigate to AI Coach
      }
    }
    setCoachInitialChatId(thread.id);
    setSection('coach');
  }

  async function handleResetEmpty() {
    const empty: PauseState = {
      ...createEmptyState(),
      currency: state.currency,
      onboardingCompleted: false,
    };
    const txIds = state.transactions.map((t) => t.id);
    const goalIds = state.goals.map((g) => g.id);
    const subIds = state.subscriptions.map((s) => s.id);
    const waitIds = state.waiting.map((w) => w.id);

    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);

    if (isJudgeMode) {
      if (judgeUser) await clearDebts(judgeUser.uid, false);
      clearJudgeCoachChats();
      resetJudgeWorkspaceState(empty);
      writeSweepHistory(judgeUser?.uid, []);
      autoPaydayFiredRef.current = null;
      setSection('dashboard');
      setState(empty);
      showToast('Your account has been cleared. Let’s set up PAUSE again.');
      return;
    }

    if (user?.uid && hydratedUidRef.current === user.uid) {
      try {
        await clearDebts(user.uid, true);
        await clearUserWorkspaceCloud(user.uid, empty, txIds, goalIds, subIds, waitIds);
        writeSweepHistory(user.uid, []);
        autoPaydayFiredRef.current = null;
        setSection('dashboard');
        setState(empty);
        showToast('Your account has been cleared. Let’s set up PAUSE again.');
      } catch {
        showToast('Could not clear your account right now. Please try again.');
      }
      return;
    }

    writeSweepHistory(user?.uid, []);
    autoPaydayFiredRef.current = null;
    setSection('dashboard');
    setState(empty);
    showToast('Your account has been cleared. Let’s set up PAUSE again.');
  }

  function handleJudgeSignIn(session: JudgeSessionUser) {
    setJudgeToken(session.token, session.expiresAt);
    setJudgeUser(session);
    hydratedUidRef.current = session.uid;
    autoPaydayFiredRef.current = null;
    setCloudError(null);
    setCloudLoading(false);
    setState(loadJudgeWorkspaceState());
    setSection('dashboard');
    showToast('Signed in with Judge Test Account.');
  }

  async function handleSignOut() {
    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    hydratedUidRef.current = null;
    autoPaydayFiredRef.current = null;
    setCloudError(null);
    setState(createEmptyState());
    if (isJudgeMode) {
      clearJudgeToken();
      setJudgeUser(null);
      setSection('dashboard');
      return;
    }
    await signOut(auth);
  }

  // Gate 1: Waiting for Firebase Auth initialization
  if (!authReady) {
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center gap-3 text-ink">
        <span className="font-display text-2xl font-bold tracking-tight text-ink">PAUSE</span>
        <Loader2 className="w-5 h-5 text-emerald-brand animate-spin" />
      </div>
    );
  }

  // Gate 2: Require Google Sign-In or Judge Test Login before entering PAUSE
  if (!user && !judgeUser) {
    return <AuthGate onJudgeSignIn={handleJudgeSignIn} />;
  }

  // Gate 3: Initial cloud load error
  if (!isJudgeMode && cloudError && hydratedUidRef.current !== user?.uid) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-surface border border-line rounded-3xl p-7 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-crimson-brand mx-auto" />
          <h1 className="font-display text-xl font-bold text-ink">Unable to load your account</h1>
          <p className="text-sm text-ink-secondary">{cloudError}</p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
            <button
              type="button"
              onClick={() => user && void hydrateWorkspace(user.uid)}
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
  if (!isJudgeMode && cloudLoading && hydratedUidRef.current !== user?.uid) {
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center gap-3 text-ink px-5 text-center">
        <span className="font-display text-2xl font-bold tracking-tight text-ink">PAUSE</span>
        <Loader2 className="w-5 h-5 text-emerald-brand animate-spin" />
        <p className="text-sm text-ink-secondary">Loading your private PAUSE account...</p>
      </div>
    );
  }

  // Gate 5: One-time onboarding setup for brand-new users (disappears permanently after completion)
  if (state.onboardingCompleted !== true) {
    return (
      <OnboardingSetupView
        initialCurrency={state.currency}
        userName={activeDisplayName}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onComplete={handleCompleteOnboarding}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const ui = getUiCopy(language);
  const activeNavLabel = ui.nav[section].label;
  const mobilePrimary: SectionId[] = ['guide', 'dashboard', 'transactions', 'coach', 'buy'];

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
                <span className="truncate">{ui.nav[item.id].label}</span>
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
                {activeDisplayName || 'Signed in'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{activeEmail}</p>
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
          <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0 lg:shrink">
              <span className="lg:hidden font-display text-base sm:text-lg font-bold tracking-tight text-ink shrink-0">
                PAUSE
              </span>
              <span className="hidden lg:inline text-sm font-semibold text-ink truncate">
                {activeNavLabel}
              </span>
              {cloudLoading && (
                <Loader2 className="w-3.5 h-3.5 text-emerald-brand animate-spin shrink-0" />
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
              {(demoMode || (health && !health.sarvamConfigured && !health.geminiConfigured)) && (
                <button
                  type="button"
                  onClick={() => handleChangeDemoMode(!demoMode)}
                  title="Toggle Sample Demo Preview for AI features"
                  aria-label={demoMode ? ui.header.demoPreviewOn : ui.header.demoPreview}
                  className={`min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-0 px-2 sm:px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    demoMode
                      ? 'border-amber-brand bg-amber-soft text-amber-text'
                      : 'border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">{demoMode ? ui.header.demoPreviewOn : ui.header.demoPreview}</span>
                  <span className="hidden sm:inline md:hidden">{demoMode ? ui.header.demoShort : ui.header.tryDemoShort}</span>
                </button>
              )}
              <div className="relative inline-flex items-center justify-center shrink-0 w-9 h-9 rounded-xl border border-line bg-surface hover:bg-surface-muted focus-within:border-emerald-brand sm:w-auto sm:h-auto sm:rounded-none sm:border-0 sm:bg-transparent sm:hover:bg-transparent">
                <Globe className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-ink-secondary sm:text-ink-muted pointer-events-none sm:absolute sm:left-2.5" />
                <select
                  aria-label="Select AI & Voice language"
                  value={language}
                  onChange={(e) => handleChangeLanguage(e.target.value as AppLanguageCode)}
                  className="absolute inset-0 w-full h-full opacity-0 sm:static sm:inset-auto sm:w-auto sm:h-auto sm:opacity-100 sm:min-h-[40px] sm:pl-7 sm:pr-2 sm:rounded-xl sm:border sm:border-line sm:bg-surface sm:hover:bg-surface-muted text-xs font-medium text-ink sm:max-w-[152px] focus:outline-none focus:border-emerald-brand cursor-pointer"
                >
                  {APP_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? ui.header.lightMode : ui.header.darkMode}
                title={theme === 'dark' ? ui.header.lightMode : ui.header.darkMode}
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowScanReceiptModal(true)}
                aria-label={ui.header.scanReceipt}
                title={ui.header.scanReceipt}
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-0 px-2 sm:px-3.5 rounded-xl border border-line bg-surface hover:border-emerald-brand text-ink text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shrink-0"
              >
                <ScanLine className="w-4 h-4 text-emerald-brand shrink-0" />
                <span className="hidden sm:inline">{ui.header.scanReceipt}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSection('transactions');
                  setShowAddTxModal(true);
                }}
                aria-label={ui.header.addTransaction}
                title={ui.header.addTransaction}
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-0 px-2.5 sm:px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{ui.header.addTransaction}</span>
                <span className="hidden min-[380px]:inline sm:hidden">Add</span>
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
              language={language}
              demoMode={demoMode}
              onNavigate={setSection}
              onOpenAddTx={() => {
                setSection('transactions');
                setShowAddTxModal(true);
              }}
              onSweepUnused={handleSweepUnused}
              onRevertSweep={handleRevertSweep}
              onChangeBudget={handleBudgetChange}
              onToggleChallenge={handleToggleChallenge}
              onSaveInsights={handleSaveInsights}
              onQuickSetup={handleQuickSetup}
              onExecuteCoachAction={handleExecuteCoachAction}
              onUndoCoachAction={handleUndoCoachAction}
              onSwitchCoachTxAccount={handleSwitchCoachTxAccount}
              onSwitchCoachIncomeMode={handleSwitchCoachIncomeMode}
              onOpenCoachWithThread={(thread) => void handleOpenCoachWithThread(thread)}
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
              language={language}
              demoMode={demoMode}
              showAddModal={showAddTxModal}
              onOpenAddModal={() => setShowAddTxModal(true)}
              onCloseAddModal={() => setShowAddTxModal(false)}
              onSaveTransaction={handleSaveTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenCoach={() => setSection('coach')}
              onOpenScanReceipt={() => setShowScanReceiptModal(true)}
            />
          )}

          {section === 'bank' && (
            <BankView
              userId={activeUid ?? 'judge-test-login'}
              currency={state.currency}
              language={language}
              existingTransactions={state.transactions}
              onImportTransactions={handleImportBankTransactions}
              onGoSettings={() => setSection('settings')}
            />
          )}

          {section === 'budget' && (
            <BudgetPlannerView
              budget={state.budget}
              finances={finances}
              currency={state.currency}
              language={language}
              onChangeBudget={handleBudgetChange}
              onLogPaydayNow={handleLogPaydayNow}
            />
          )}

          {section === 'goals' && (
            <SavingsGoalsView
              goals={state.goals}
              gamification={state.gamification}
              finances={finances}
              currency={state.currency}
              language={language}
              onSaveGoal={handleSaveGoal}
              onDeleteGoal={handleDeleteGoal}
              onToggleChallenge={handleToggleChallenge}
              onMilestoneReached={showToast}
            />
          )}

          {section === 'coach' && (
            <AICoachView
              userId={activeUid ?? 'judge-test-login'}
              snapshot={snapshot}
              language={language}
              onChangeLanguage={handleChangeLanguage}
              demoMode={demoMode}
              prefillPrompt={coachPrefill}
              onClearPrefill={() => setCoachPrefill(null)}
              initialChatId={coachInitialChatId}
              onClearInitialChatId={() => setCoachInitialChatId(null)}
              onExecuteAction={handleExecuteCoachAction}
              onUndoAction={handleUndoCoachAction}
              onSwitchTxAccount={handleSwitchCoachTxAccount}
              onSwitchIncomeMode={handleSwitchCoachIncomeMode}
            />
          )}

          {section === 'buy' && (
            <BeforeYouBuyView
              snapshot={snapshot}
              currency={state.currency}
              waiting={state.waiting}
              language={language}
              demoMode={demoMode}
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
              language={language}
              onSaveSubscription={handleSaveSubscription}
              onDeleteSubscription={handleDeleteSubscription}
            />
          )}

          {section === 'debt' && activeUid && (
            <DebtView
              key={activeUid}
              userId={activeUid}
              hasAccount={!isJudgeMode}
              currency={state.currency}
              transactions={state.transactions}
              waiting={state.waiting}
              leftThisMonth={finances.monthlyNetSavings}
              onCheckPurchase={() => setSection('buy')}
            />
          )}

          {section === 'guide' && <HowToUseView language={language} />}

          {section === 'settings' && (
            <SettingsView
              state={state}
              theme={theme}
              language={language}
              demoMode={demoMode}
              health={health}
              userEmail={activeEmail}
              userName={activeDisplayName}
              onChangeTheme={setTheme}
              onChangeCurrency={handleChangeCurrency}
              onChangeLanguage={handleChangeLanguage}
              onChangeDemoMode={handleChangeDemoMode}
              onResetEmpty={() => void handleResetEmpty()}
              onSignOut={() => void handleSignOut()}
              finances={snapshot}
              onPauseSubscription={(subId) => {
                const target = state.subscriptions.find((s) => s.id === subId);
                if (!target) return;
                handleSaveSubscription({ ...target, active: false }, true);
                showToast(`Paused subscription: ${target.name}`);
              }}
              onBoostGoal={(goalId, amount) => {
                const target = state.goals.find((g) => g.id === goalId);
                if (!target) return;
                handleSaveGoal(
                  { ...target, currentAmount: Math.round((target.currentAmount + amount) * 100) / 100 },
                  true
                );
                showToast(`Added ${formatMoney(amount, state.currency)} to ${target.name}`);
              }}
              onSweepAllowance={(amount) => {
                handleSweepUnused(amount);
                showToast(`Moved ${formatMoney(amount, state.currency)} to Total savings account`);
              }}
            />
          )}
        </main>
      </div>

      {/* Receipt Scanner Modal (accessible from header and Ledger) */}
      <ReceiptScannerModal
        open={showScanReceiptModal}
        currency={state.currency}
        accountBalances={{
          personal: finances.personalBalance,
          savings: finances.savingsBalance,
          emergency: finances.emergencyBalance,
        }}
        onClose={() => setShowScanReceiptModal(false)}
        onSaveExpense={(tx) => {
          handleSaveTransaction(tx, false);
          showToast(`Receipt expense logged: ${tx.description} (${formatMoney(tx.amount, state.currency)})`);
        }}
      />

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
        <div className="grid grid-cols-6 h-14 items-center">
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
                className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  active ? 'text-emerald-brand' : 'text-ink-muted'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                <span className="text-[10px] font-medium leading-none max-w-full truncate">{ui.nav[id].short}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`min-h-[44px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !mobilePrimary.includes(section) ? 'text-emerald-brand' : 'text-ink-muted'
            }`}
          >
            <MoreHorizontal className="w-5 h-5 shrink-0" />
            <span className="text-[10px] font-medium leading-none max-w-full truncate">{ui.nav.more}</span>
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
              <span className="font-display text-base font-bold text-ink">{ui.nav.moreTitle}</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(['bank', 'budget', 'goals', 'subscriptions', 'debt', 'settings'] as SectionId[]).map((id) => {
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
                  <span>{ui.nav[id].label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setSection('settings');
                setMobileMoreOpen(false);
                window.setTimeout(() => {
                  document
                    .getElementById('weekly-savings-agent')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 120);
              }}
              className="w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-medium text-emerald-text bg-emerald-soft/60 hover:bg-emerald-soft cursor-pointer"
            >
              <Sparkles className="w-5 h-5" />
              <span>Weekly Savings Checkup</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
