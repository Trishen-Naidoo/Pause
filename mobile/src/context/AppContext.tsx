import { onAuthStateChanged } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import {
  applyQuickSetup,
  createPurchase,
  createWaitingItem,
  removeById,
  revertSweep,
  skipPurchase,
  sweepUnused,
  toggleChallenge,
  upsertById,
  type SweepResult,
} from '../../../shared/actions.ts';
import { createEmptyState } from '../../../shared/emptyState.ts';
import {
  buildFinancialSnapshot,
  computeFinances,
  formatMoney,
  type ComputedFinances,
} from '../../../shared/finance.ts';
import type {
  AIInsight,
  BeforeYouBuyResult,
  BudgetPlan,
  CurrencyCode,
  FinancialSnapshotPayload,
  PauseState,
  SavingsGoal,
  SubscriptionItem,
  Transaction,
} from '../../../shared/types.ts';
import { dismissBankPayments, writeBankLink } from '../services/bank';
import { readSweepHistory, writeSweepHistory } from '../services/deviceStore';
import { auth } from '../services/firebase';
import * as cloud from '../services/firestoreSync';
import { signOutOfGoogle } from '../services/googleSignIn';
import { createSampleState } from '../services/sampleState';
import { useToast } from './ToastContext';

export interface AppUser {
  uid: string;
  name: string | null;
  email: string | null;
}

export type AppStatus = 'starting' | 'signedOut' | 'loading' | 'loadFailed' | 'ready';

interface AppActions {
  retryLoad: () => void;
  signOut: () => Promise<void>;
  quickSetup: (startingBalance: number, startingSavings: number, monthlyIncome: number) => void;
  saveTransaction: (tx: Transaction, isEdit: boolean) => void;
  /** Adds transactions the user chose from their bank. */
  importTransactions: (transactions: Transaction[]) => void;
  deleteTransaction: (id: string) => void;
  changeBudget: (budget: BudgetPlan) => void;
  saveGoal: (goal: SavingsGoal, isEdit: boolean) => void;
  deleteGoal: (id: string) => void;
  saveSubscription: (sub: SubscriptionItem, isEdit: boolean) => void;
  deleteSubscription: (id: string) => void;
  skipAndSave: (item: string, price: number, fromWaitingId?: string) => void;
  addToWaiting: (result: BeforeYouBuyResult) => void;
  buyNow: (item: string, price: number, essential: boolean, fromWaitingId?: string) => void;
  removeWaiting: (id: string) => void;
  sweep: () => Promise<void>;
  undoSweep: () => Promise<void>;
  toggleChallenge: (id: string) => void;
  changeCurrency: (currency: CurrencyCode) => void;
  saveInsights: (insights: AIInsight[]) => void;
  clearAll: () => Promise<void>;
}

interface AppValue extends AppActions {
  status: AppStatus;
  user: AppUser | null;
  /** True in the development preview, where nothing is saved. */
  isPreview: boolean;
  /** Goes up each time the user clears their data, so screens can drop what they hold. */
  clearCount: number;
  state: PauseState;
  finances: ComputedFinances;
  snapshot: FinancialSnapshotPayload;
}

const META_SYNC_DELAY_MS = 900;
const SLOW_SAVE_MS = 10_000;
const PREVIEW_USER: AppUser = { uid: 'preview', name: 'Preview', email: null };
const isPreview = __DEV__ && process.env.EXPO_PUBLIC_PREVIEW === '1';

const AppContext = createContext<AppValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const showToast = useToast();
  const [status, setStatus] = useState<AppStatus>(isPreview ? 'ready' : 'starting');
  const [user, setUser] = useState<AppUser | null>(isPreview ? PREVIEW_USER : null);
  const [state, setState] = useState<PauseState>(isPreview ? createSampleState : createEmptyState);

  const [clearCount, setClearCount] = useState(0);

  // Refs hold the latest values so that quick, repeated taps never work from old data.
  const stateRef = useRef(state);
  const userRef = useRef(user);
  const metaTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = useCallback((next: PauseState): PauseState => {
    const stamped = { ...next, updatedAt: Date.now() };
    stateRef.current = stamped;
    setState(stamped);
    return stamped;
  }, []);

  /** Saves in the background, and tells the user if it fails or is still waiting for a connection. */
  const save = useCallback(
    (run: (uid: string) => Promise<void>, failure: string) => {
      const uid = userRef.current?.uid;
      if (!uid || isPreview) return;
      const slow = setTimeout(
        () => showToast('Not saved yet. Keep Pause open until you are back online.'),
        SLOW_SAVE_MS
      );
      run(uid)
        .catch(() => showToast(failure))
        .finally(() => clearTimeout(slow));
    },
    [showToast]
  );

  const saveMetaNow = useCallback(() => {
    clearTimeout(metaTimer.current);
    metaTimer.current = undefined;
    save((uid) => cloud.saveWorkspaceMeta(uid, stateRef.current), 'Could not save your changes. Please try again.');
  }, [save]);

  const saveMetaSoon = useCallback(() => {
    clearTimeout(metaTimer.current);
    metaTimer.current = setTimeout(saveMetaNow, META_SYNC_DELAY_MS);
  }, [saveMetaNow]);

  const load = useCallback(
    async (uid: string) => {
      setStatus('loading');
      try {
        const remote = await cloud.loadOrCreateUserWorkspace(uid);
        if (userRef.current?.uid !== uid) return;
        commit(remote);
        setStatus('ready');
      } catch {
        if (userRef.current?.uid === uid) setStatus('loadFailed');
      }
    },
    [commit]
  );

  useEffect(() => {
    if (isPreview) return undefined;
    return onAuthStateChanged(auth, (next) => {
      const nextUser = next ? { uid: next.uid, name: next.displayName, email: next.email } : null;
      userRef.current = nextUser;
      setUser(nextUser);
      if (nextUser) {
        void load(nextUser.uid);
        return;
      }
      clearTimeout(metaTimer.current);
      metaTimer.current = undefined;
      commit(createEmptyState());
      setStatus('signedOut');
    });
  }, [commit, load]);

  // Phones can close a background app at any time, so waiting changes are saved straight away.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && metaTimer.current !== undefined) saveMetaNow();
    });
    return () => {
      subscription.remove();
      clearTimeout(metaTimer.current);
    };
  }, [saveMetaNow]);

  const actions = useMemo<AppActions>(() => {
    const current = () => stateRef.current;
    const money = (n: number) => formatMoney(n, current().currency);

    const finishSweep = (uid: string, result: SweepResult) => {
      commit(result.state);
      saveMetaSoon();
      void writeSweepHistory(uid, result.history);
      const { goal } = result;
      if (goal) save((id) => cloud.upsertGoalCloud(id, goal, true), 'Could not update your goal. Please try again.');
    };

    return {
      retryLoad: () => {
        if (userRef.current) void load(userRef.current.uid);
      },
      signOut: async () => {
        if (metaTimer.current !== undefined) {
          clearTimeout(metaTimer.current);
          metaTimer.current = undefined;
          const uid = userRef.current?.uid;
          if (uid && !isPreview) await cloud.saveWorkspaceMeta(uid, current());
        }
        await signOutOfGoogle();
      },
      quickSetup: (balance, savings, income) => {
        commit(applyQuickSetup(current(), balance, savings, income));
        showToast('Numbers saved. Add your income and expenses anytime.');
        saveMetaNow();
      },
      saveTransaction: (tx, isEdit) => {
        commit({ ...current(), transactions: upsertById(current().transactions, tx) });
        const kind = tx.type === 'income' ? 'Income' : 'Expense';
        showToast(isEdit ? 'Transaction updated.' : `${kind} added.`);
        save((uid) => cloud.upsertTransactionCloud(uid, tx, isEdit), 'Could not save this transaction. Please try again.');
      },
      importTransactions: (transactions) => {
        const ids = new Set(transactions.map((tx) => tx.id));
        const others = current().transactions.filter((tx) => !ids.has(tx.id));
        commit({ ...current(), transactions: [...transactions, ...others] });
        showToast(`Added ${transactions.length} ${transactions.length === 1 ? 'payment' : 'payments'} from your bank.`);
        save(async (uid) => {
          await Promise.all(transactions.map((tx) => cloud.upsertTransactionCloud(uid, tx, false)));
        }, 'Could not save every payment. Please check your bank again.');
      },
      deleteTransaction: (id) => {
        commit({ ...current(), transactions: removeById(current().transactions, id) });
        showToast('Transaction removed.');
        // A deleted bank payment should not be offered again.
        if (id.startsWith('bank-') && userRef.current) void dismissBankPayments(userRef.current.uid, [id]);
        save((uid) => cloud.deleteTransactionCloud(uid, id), 'Could not remove this transaction from your account.');
      },
      changeBudget: (budget) => {
        commit({ ...current(), budget });
        saveMetaSoon();
      },
      saveGoal: (goal, isEdit) => {
        commit({ ...current(), goals: upsertById(current().goals, goal) });
        if (!isEdit) showToast(`Goal “${goal.name}” created.`);
        save((uid) => cloud.upsertGoalCloud(uid, goal, isEdit), 'Could not save this goal. Please try again.');
      },
      deleteGoal: (id) => {
        commit({ ...current(), goals: removeById(current().goals, id) });
        showToast('Goal deleted.');
        save((uid) => cloud.deleteGoalCloud(uid, id), 'Could not remove this goal from your account.');
      },
      saveSubscription: (sub, isEdit) => {
        commit({ ...current(), subscriptions: upsertById(current().subscriptions, sub) });
        showToast(isEdit ? 'Subscription updated.' : `Added ${sub.name}.`);
        save((uid) => cloud.upsertSubscriptionCloud(uid, sub, isEdit), 'Could not save this subscription. Please try again.');
      },
      deleteSubscription: (id) => {
        commit({ ...current(), subscriptions: removeById(current().subscriptions, id) });
        showToast('Subscription removed.');
        save((uid) => cloud.deleteSubscriptionCloud(uid, id), 'Could not remove this subscription from your account.');
      },
      skipAndSave: (item, price, fromWaitingId) => {
        commit(skipPurchase(current(), price, fromWaitingId));
        saveMetaSoon();
        showToast(`Saved ${money(price)} by skipping “${item}”!`);
        if (fromWaitingId) {
          save((uid) => cloud.deleteWaitingCloud(uid, fromWaitingId), 'Could not update your waiting list.');
        }
      },
      addToWaiting: (result) => {
        const waiting = createWaitingItem(result);
        commit({ ...current(), waiting: [waiting, ...current().waiting] });
        showToast(`Added “${result.item}” to your 24-hour cooling-off list.`);
        save((uid) => cloud.addWaitingCloud(uid, waiting), 'Could not save your waiting list.');
      },
      buyNow: (item, price, essential, fromWaitingId) => {
        const tx = createPurchase(item, price, essential);
        commit({
          ...current(),
          waiting: removeById(current().waiting, fromWaitingId),
          transactions: [tx, ...current().transactions],
        });
        showToast(`Logged ${money(price)} for “${item}”.`);
        save(async (uid) => {
          await cloud.upsertTransactionCloud(uid, tx, false);
          if (fromWaitingId) await cloud.deleteWaitingCloud(uid, fromWaitingId);
        }, 'Could not save this purchase. Please try again.');
      },
      removeWaiting: (id) => {
        commit({ ...current(), waiting: removeById(current().waiting, id) });
        save((uid) => cloud.deleteWaitingCloud(uid, id), 'Could not update your waiting list.');
      },
      sweep: async () => {
        const uid = userRef.current?.uid;
        if (!uid) return;
        const history = await readSweepHistory(uid);
        const result = sweepUnused(current(), computeFinances(current()).remainingDailyAllowance, history);
        if (!result) return;
        finishSweep(uid, result);
        showToast(`Swept ${money(result.amount)} unused allowance into savings!`);
      },
      undoSweep: async () => {
        const uid = userRef.current?.uid;
        if (!uid) return;
        const result = revertSweep(current(), await readSweepHistory(uid));
        if (!result) return;
        finishSweep(uid, result);
        showToast(`Reverted ${money(result.amount)} back to available balance.`);
      },
      toggleChallenge: (id) => {
        commit(toggleChallenge(current(), id));
      },
      changeCurrency: (currency) => {
        commit({ ...current(), currency });
        showToast(`Currency set to ${currency}.`);
        saveMetaNow();
      },
      saveInsights: (savedInsights) => {
        commit({ ...current(), savedInsights });
      },
      clearAll: async () => {
        const uid = userRef.current?.uid;
        if (!uid) return;
        const empty = { ...createEmptyState(), currency: current().currency };
        clearTimeout(metaTimer.current);
        metaTimer.current = undefined;
        try {
          if (!isPreview) await cloud.clearUserWorkspaceCloud(uid, empty);
          await Promise.all([writeSweepHistory(uid, []), writeBankLink(uid, null)]);
          commit(empty);
          setClearCount((count) => count + 1);
          showToast('Your account has been cleared.');
        } catch {
          showToast('Could not clear everything. Please try again.');
        }
      },
    };
  }, [commit, load, save, saveMetaNow, saveMetaSoon, showToast]);

  const finances = useMemo(() => computeFinances(state), [state]);
  const snapshot = useMemo(() => buildFinancialSnapshot(state), [state]);
  const value = useMemo<AppValue>(
    () => ({ ...actions, status, user, isPreview, clearCount, state, finances, snapshot }),
    [actions, status, user, clearCount, state, finances, snapshot]
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider.');
  return value;
}
