import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  ChatMessage,
  CoachAction,
  CoachChatThread,
  PauseState,
  SavingsGoal,
  SubscriptionItem,
  Transaction,
  WaitingItem,
} from '../../shared/types.ts';
import { createEmptyState } from '../../shared/emptyState.ts';
import { getTodayISO } from '../../shared/finance.ts';

const VALID_CURRENCIES = new Set(['MUR', 'USD', 'EUR', 'GBP', 'INR', 'ZAR']);
const WORKSPACE_KEYS = new Set([
  'ownerId',
  'currency',
  'isDemoMode',
  'startingBalance',
  'startingSavings',
  'startingEmergency',
  'monthlyIncome',
  'splitMonthlyIncome',
  'savingsPct',
  'essentialsPct',
  'personalPct',
  'emergencyPct',
  'allowanceRollover',
  'allowanceMode',
  'customAllowanceAmount',
  'sweptToSavings',
  'streakDays',
  'lastCheckInDate',
  'skippedSavingsTotal',
  'skippedCount',
  'onboardingCompleted',
  'autoLogFixedIncome',
  'paydayDay',
  'lastAutoPaydayMonth',
  'paydayTargetAccount',
  'createdAt',
  'updatedAt',
]);

const OPTIONAL_WORKSPACE_KEYS = new Set([
  'startingEmergency',
  'allowanceMode',
  'customAllowanceAmount',
  'onboardingCompleted',
  'autoLogFixedIncome',
  'paydayDay',
  'lastAutoPaydayMonth',
  'paydayTargetAccount',
]);

function hasValidWorkspaceShape(data: Record<string, unknown>, uid: string): boolean {
  if (data.ownerId !== uid) return false;
  if (!data.createdAt || typeof data.createdAt !== 'object' || !('seconds' in data.createdAt)) {
    return false;
  }
  const keys = Object.keys(data);
  return (
    keys.every((key) => WORKSPACE_KEYS.has(key)) &&
    Array.from(WORKSPACE_KEYS).every((k) => OPTIONAL_WORKSPACE_KEYS.has(k) || k in data)
  );
}

function safeCurrency(val: unknown): PauseState['currency'] {
  return typeof val === 'string' && VALID_CURRENCIES.has(val)
    ? (val as PauseState['currency'])
    : 'MUR';
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

function safeStr(s: unknown, max: number, fallback = ''): string {
  const v = typeof s === 'string' ? s.trim().slice(0, max) : '';
  return v.length > 0 ? v : fallback;
}

function safeDate(s: unknown, fallback: string): string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function safeMonthKey(s: unknown): string | undefined {
  return typeof s === 'string' && /^\d{4}-\d{2}$/.test(s) ? s : undefined;
}

function safePaydayDay(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const rounded = Math.round(val);
  return rounded >= 1 && rounded <= 31 ? rounded : undefined;
}

function safeDebitAccount(val: unknown): PauseState['budget']['paydayTargetAccount'] {
  return val === 'personal' || val === 'savings' || val === 'emergency' ? val : undefined;
}

function toWorkspacePayload(uid: string, state: PauseState) {
  const paydayDay = safePaydayDay(state.budget.paydayDay);
  const lastAutoPaydayMonth = safeMonthKey(state.budget.lastAutoPaydayMonth);
  const paydayTargetAccount = safeDebitAccount(state.budget.paydayTargetAccount);
  return {
    ownerId: uid,
    currency: safeCurrency(state.currency),
    isDemoMode: false,
    startingBalance: clamp(state.budget.startingBalance, 0, 100_000_000),
    startingSavings: clamp(state.budget.startingSavings, 0, 100_000_000),
    startingEmergency: clamp(Number(state.budget.startingEmergency ?? 0), 0, 100_000_000),
    monthlyIncome: clamp(state.budget.monthlyIncome, 0, 100_000_000),
    splitMonthlyIncome: Boolean(state.budget.splitMonthlyIncome),
    savingsPct: clamp(state.budget.savingsPct, 0, 100),
    essentialsPct: clamp(state.budget.essentialsPct, 0, 100),
    personalPct: clamp(state.budget.personalPct, 0, 100),
    emergencyPct: clamp(state.budget.emergencyPct, 0, 100),
    allowanceRollover: state.budget.allowanceRollover,
    allowanceMode:
      state.budget.allowanceMode === 'weekly' || state.budget.allowanceMode === 'daily'
        ? state.budget.allowanceMode
        : 'auto',
    customAllowanceAmount: clamp(Number(state.budget.customAllowanceAmount ?? 0), 0, 100_000_000),
    sweptToSavings: clamp(state.budget.sweptToSavings, 0, 100_000_000),
    streakDays: clamp(state.gamification.streakDays, 0, 10_000),
    lastCheckInDate: safeDate(state.gamification.lastCheckInDate, getTodayISO()),
    skippedSavingsTotal: clamp(state.gamification.skippedSavingsTotal, 0, 100_000_000),
    skippedCount: clamp(state.gamification.skippedCount, 0, 100_000),
    onboardingCompleted: Boolean(state.onboardingCompleted),
    autoLogFixedIncome: Boolean(state.budget.autoLogFixedIncome),
    ...(paydayDay !== undefined ? { paydayDay } : {}),
    ...(lastAutoPaydayMonth ? { lastAutoPaydayMonth } : {}),
    ...(paydayTargetAccount ? { paydayTargetAccount } : {}),
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code;
  if (code === 'permission-denied') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('missing or insufficient permissions');
}

function readOnboardingFallback(uid: string): boolean {
  try {
    return localStorage.getItem(`pause_onboarding_done_${uid}`) === 'true';
  } catch {
    return false;
  }
}

function writeOnboardingFallback(uid: string, completed: boolean): void {
  try {
    if (completed) {
      localStorage.setItem(`pause_onboarding_done_${uid}`, 'true');
    } else {
      localStorage.removeItem(`pause_onboarding_done_${uid}`);
    }
  } catch {
    // ignore storage errors
  }
}

function readEmergencyFallback(uid: string): number {
  try {
    const raw = localStorage.getItem(`pause_starting_emergency_${uid}`);
    const n = raw === null ? 0 : Number(raw);
    return Number.isFinite(n) ? clamp(n, 0, 100_000_000) : 0;
  } catch {
    return 0;
  }
}

function writeEmergencyFallback(uid: string, amount: number): void {
  try {
    localStorage.setItem(`pause_starting_emergency_${uid}`, String(clamp(amount, 0, 100_000_000)));
  } catch {
    // ignore storage errors
  }
}

interface PaydayFallback {
  autoLogFixedIncome?: boolean;
  paydayDay?: number;
  lastAutoPaydayMonth?: string;
  paydayTargetAccount?: PauseState['budget']['paydayTargetAccount'];
}

function readPaydayFallback(uid: string): PaydayFallback {
  try {
    const raw = localStorage.getItem(`pause_payday_settings_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const paydayDay = safePaydayDay(parsed.paydayDay);
    const lastAutoPaydayMonth = safeMonthKey(parsed.lastAutoPaydayMonth);
    const paydayTargetAccount = safeDebitAccount(parsed.paydayTargetAccount);
    return {
      ...(typeof parsed.autoLogFixedIncome === 'boolean'
        ? { autoLogFixedIncome: parsed.autoLogFixedIncome }
        : {}),
      ...(paydayDay !== undefined ? { paydayDay } : {}),
      ...(lastAutoPaydayMonth ? { lastAutoPaydayMonth } : {}),
      ...(paydayTargetAccount ? { paydayTargetAccount } : {}),
    };
  } catch {
    return {};
  }
}

function writePaydayFallback(uid: string, settings: PaydayFallback): void {
  try {
    const clean: PaydayFallback = {
      ...(typeof settings.autoLogFixedIncome === 'boolean'
        ? { autoLogFixedIncome: settings.autoLogFixedIncome }
        : {}),
      ...(safePaydayDay(settings.paydayDay) !== undefined
        ? { paydayDay: safePaydayDay(settings.paydayDay) }
        : {}),
      ...(safeMonthKey(settings.lastAutoPaydayMonth)
        ? { lastAutoPaydayMonth: safeMonthKey(settings.lastAutoPaydayMonth) }
        : {}),
      ...(safeDebitAccount(settings.paydayTargetAccount)
        ? { paydayTargetAccount: safeDebitAccount(settings.paydayTargetAccount) }
        : {}),
    };
    localStorage.setItem(`pause_payday_settings_${uid}`, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
}

function stripNewOptionalFields<T extends Record<string, unknown>>(
  obj: T
): Omit<
  T,
  | 'startingEmergency'
  | 'onboardingCompleted'
  | 'autoLogFixedIncome'
  | 'paydayDay'
  | 'lastAutoPaydayMonth'
  | 'paydayTargetAccount'
> {
  const copy = { ...obj };
  delete copy.startingEmergency;
  delete copy.onboardingCompleted;
  delete copy.autoLogFixedIncome;
  delete copy.paydayDay;
  delete copy.lastAutoPaydayMonth;
  delete copy.paydayTargetAccount;
  return copy;
}

export async function loadOrCreateUserWorkspace(uid: string): Promise<PauseState> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    const base = createEmptyState();

    if (!snap.exists()) {
      const payload = toWorkspacePayload(uid, base);
      try {
        await setDoc(userRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        if (!isPermissionDeniedError(createErr)) throw createErr;
        await setDoc(userRef, {
          ...stripNewOptionalFields(payload),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const paydayFallback = readPaydayFallback(uid);
      return {
        ...base,
        onboardingCompleted: readOnboardingFallback(uid),
        budget: {
          ...base.budget,
          startingEmergency: readEmergencyFallback(uid),
          ...paydayFallback,
        },
      };
    }

    const d = snap.data();
    const [txSnap, goalSnap, subSnap, waitSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'goals'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'subscriptions'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'waiting'), where('ownerId', '==', uid), limit(50))),
    ]);

    const freqFallbackMap = readIncomeFreqFallbackMap(uid);
    const transactions: Transaction[] = txSnap.docs
      .map((item) => {
        const x = item.data();
        const remoteFreq =
          x.incomeFrequency === 'monthly' || x.incomeFrequency === 'one_time'
            ? x.incomeFrequency
            : undefined;
        const fallbackFreq = x.type === 'income' ? freqFallbackMap[item.id] : undefined;
        const incomeFrequency = remoteFreq ?? fallbackFreq;
        return {
          id: item.id,
          type: x.type === 'income' ? 'income' : 'expense',
          category: safeStr(x.category, 40, 'Other') as Transaction['category'],
          amount: clamp(Number(x.amount), 0.01, 100_000_000),
          description: safeStr(x.description, 160, 'Transaction'),
          date: safeDate(x.date, getTodayISO()),
          paymentMethod: x.paymentMethod === 'Cash' || x.paymentMethod === 'Bank transfer' ? x.paymentMethod : 'Card',
          ...(x.debitAccount === 'savings' || x.debitAccount === 'emergency' || x.debitAccount === 'personal'
            ? { debitAccount: x.debitAccount }
            : {}),
          ...(incomeFrequency ? { incomeFrequency } : {}),
          ...(typeof x.skipAllocation === 'boolean' ? { skipAllocation: x.skipAllocation } : {}),
          ...(x.targetAccount === 'savings' || x.targetAccount === 'emergency' || x.targetAccount === 'personal'
            ? { targetAccount: x.targetAccount }
            : {}),
          ...(typeof x.customSavingsPct === 'number' && Number.isFinite(x.customSavingsPct) ? { customSavingsPct: clamp(x.customSavingsPct, 0, 100) } : {}),
          ...(typeof x.customPersonalPct === 'number' && Number.isFinite(x.customPersonalPct) ? { customPersonalPct: clamp(x.customPersonalPct, 0, 100) } : {}),
          ...(typeof x.customEmergencyPct === 'number' && Number.isFinite(x.customEmergencyPct) ? { customEmergencyPct: clamp(x.customEmergencyPct, 0, 100) } : {}),
          createdAt: Date.now(),
        } as Transaction;
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    const goals: SavingsGoal[] = goalSnap.docs.map((item) => {
      const x = item.data();
      return {
        id: item.id,
        name: safeStr(x.name, 80, 'Goal'),
        targetAmount: clamp(Number(x.targetAmount), 1, 100_000_000),
        currentAmount: clamp(Number(x.currentAmount), 0, 100_000_000),
        targetDate: safeDate(x.targetDate, getTodayISO()),
        category: x.category ?? 'Tech',
        createdAt: Date.now(),
      };
    });

    const subscriptions: SubscriptionItem[] = subSnap.docs.map((item) => {
      const x = item.data();
      return {
        id: item.id,
        name: safeStr(x.name, 80, 'Subscription'),
        monthlyCost: clamp(Number(x.monthlyCost), 0.01, 10_000_000),
        renewalDate: safeDate(x.renewalDate, getTodayISO()),
        category: safeStr(x.category, 40, 'Other'),
        active: Boolean(x.active),
        usageRating: x.usageRating === 'frequent' || x.usageRating === 'rarely' ? x.usageRating : 'occasional',
        notes: safeStr(x.notes, 160, ''),
      };
    });

    const waiting: WaitingItem[] = waitSnap.docs.map((item) => {
      const x = item.data();
      return {
        id: item.id,
        item: safeStr(x.item, 140, 'Item'),
        price: clamp(Number(x.price), 0.01, 100_000_000),
        essential: Boolean(x.essential),
        verdict: x.verdict === 'affordable' || x.verdict === 'not_recommended' ? x.verdict : 'wait',
        reason: safeStr(x.reason, 320, 'Paused for review.'),
        createdAt: Number(x.unlockAt) - 86400_000,
        unlockAt: clamp(Number(x.unlockAt), 1, 4_102_444_800_000),
      };
    });

    const monthlyIncome = clamp(Number(d.monthlyIncome), 0, 100_000_000);
    const startingBalance = clamp(Number(d.startingBalance ?? 0), 0, 100_000_000);
    const startingSavings = clamp(Number(d.startingSavings ?? 0), 0, 100_000_000);
    const startingEmergency =
      typeof d.startingEmergency === 'number' && Number.isFinite(d.startingEmergency)
        ? clamp(d.startingEmergency, 0, 100_000_000)
        : readEmergencyFallback(uid);
    const hasExistingData =
      transactions.length > 0 ||
      goals.length > 0 ||
      subscriptions.length > 0 ||
      startingBalance > 0 ||
      startingSavings > 0 ||
      startingEmergency > 0 ||
      monthlyIncome > 0;
    const onboardingCompleted =
      typeof d.onboardingCompleted === 'boolean'
        ? d.onboardingCompleted || readOnboardingFallback(uid)
        : hasExistingData || readOnboardingFallback(uid);

    const paydayFallback = readPaydayFallback(uid);
    const autoLogFixedIncome =
      typeof d.autoLogFixedIncome === 'boolean'
        ? d.autoLogFixedIncome
        : paydayFallback.autoLogFixedIncome;
    const paydayDay = safePaydayDay(d.paydayDay) ?? paydayFallback.paydayDay;
    const lastAutoPaydayMonth =
      safeMonthKey(d.lastAutoPaydayMonth) ?? paydayFallback.lastAutoPaydayMonth;
    const paydayTargetAccount =
      safeDebitAccount(d.paydayTargetAccount) ?? paydayFallback.paydayTargetAccount;

    const hydrated: PauseState = {
      currency: safeCurrency(d.currency),
      isDemoMode: false,
      budget: {
        startingBalance,
        startingSavings,
        startingEmergency,
        monthlyIncome,
        splitMonthlyIncome:
          typeof d.splitMonthlyIncome === 'boolean' ? d.splitMonthlyIncome : monthlyIncome > 0,
        incomeSources: monthlyIncome > 0
          ? [{ id: 'inc-main', name: 'Monthly income', amount: monthlyIncome, frequency: 'monthly' }]
          : [],
        savingsPct: clamp(Number(d.savingsPct), 0, 100),
        essentialsPct: clamp(Number(d.essentialsPct), 0, 100),
        personalPct: clamp(Number(d.personalPct), 0, 100),
        emergencyPct: clamp(Number(d.emergencyPct), 0, 100),
        allowanceRollover: d.allowanceRollover === 'sweep_to_savings' ? 'sweep_to_savings' : 'carry_forward',
        allowanceMode:
          d.allowanceMode === 'weekly' || d.allowanceMode === 'daily' ? d.allowanceMode : 'auto',
        customAllowanceAmount: clamp(Number(d.customAllowanceAmount ?? 0), 0, 100_000_000),
        sweptToSavings: clamp(Number(d.sweptToSavings), 0, 100_000_000),
        ...(typeof autoLogFixedIncome === 'boolean' ? { autoLogFixedIncome } : {}),
        ...(paydayDay !== undefined ? { paydayDay } : {}),
        ...(lastAutoPaydayMonth ? { lastAutoPaydayMonth } : {}),
        ...(paydayTargetAccount ? { paydayTargetAccount } : {}),
      },
      transactions,
      goals,
      subscriptions,
      waiting,
      gamification: {
        streakDays: clamp(Number(d.streakDays), 0, 10_000),
        lastCheckInDate: safeDate(d.lastCheckInDate, getTodayISO()),
        skippedSavingsTotal: clamp(Number(d.skippedSavingsTotal), 0, 100_000_000),
        skippedCount: clamp(Number(d.skippedCount), 0, 100_000),
        challenges: base.gamification.challenges,
      },
      savedInsights: [],
      onboardingCompleted,
      updatedAt: Date.now(),
    };

    // Upgrade legacy or malformed workspace docs to the current strict schema
    if (!hasValidWorkspaceShape(d, uid)) {
      const payload = toWorkspacePayload(uid, hydrated);
      await deleteDoc(userRef);
      try {
        await setDoc(userRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (upgradeErr) {
        if (!isPermissionDeniedError(upgradeErr)) throw upgradeErr;
        await setDoc(userRef, {
          ...stripNewOptionalFields(payload),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    return hydrated;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function saveWorkspaceMeta(uid: string, state: PauseState): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const paydayDay = safePaydayDay(state.budget.paydayDay);
  const lastAutoPaydayMonth = safeMonthKey(state.budget.lastAutoPaydayMonth);
  const paydayTargetAccount = safeDebitAccount(state.budget.paydayTargetAccount);
  const payload = {
    currency: safeCurrency(state.currency),
    isDemoMode: false,
    startingBalance: clamp(state.budget.startingBalance, 0, 100_000_000),
    startingSavings: clamp(state.budget.startingSavings, 0, 100_000_000),
    startingEmergency: clamp(Number(state.budget.startingEmergency ?? 0), 0, 100_000_000),
    monthlyIncome: clamp(state.budget.monthlyIncome, 0, 100_000_000),
    splitMonthlyIncome: Boolean(state.budget.splitMonthlyIncome),
    savingsPct: clamp(state.budget.savingsPct, 0, 100),
    essentialsPct: clamp(state.budget.essentialsPct, 0, 100),
    personalPct: clamp(state.budget.personalPct, 0, 100),
    emergencyPct: clamp(state.budget.emergencyPct, 0, 100),
    allowanceRollover: state.budget.allowanceRollover === 'sweep_to_savings' ? 'sweep_to_savings' : 'carry_forward',
    allowanceMode:
      state.budget.allowanceMode === 'weekly' || state.budget.allowanceMode === 'daily'
        ? state.budget.allowanceMode
        : 'auto',
    customAllowanceAmount: clamp(Number(state.budget.customAllowanceAmount ?? 0), 0, 100_000_000),
    sweptToSavings: clamp(state.budget.sweptToSavings, 0, 100_000_000),
    streakDays: clamp(state.gamification.streakDays, 0, 10_000),
    lastCheckInDate: safeDate(state.gamification.lastCheckInDate, getTodayISO()),
    skippedSavingsTotal: clamp(state.gamification.skippedSavingsTotal, 0, 100_000_000),
    skippedCount: clamp(state.gamification.skippedCount, 0, 100_000),
    onboardingCompleted: Boolean(state.onboardingCompleted),
    autoLogFixedIncome: Boolean(state.budget.autoLogFixedIncome),
    paydayDay: paydayDay !== undefined ? paydayDay : deleteField(),
    lastAutoPaydayMonth: lastAutoPaydayMonth ? lastAutoPaydayMonth : deleteField(),
    paydayTargetAccount: paydayTargetAccount ? paydayTargetAccount : deleteField(),
    updatedAt: serverTimestamp(),
  };

  writeEmergencyFallback(uid, payload.startingEmergency);
  writePaydayFallback(uid, {
    autoLogFixedIncome: payload.autoLogFixedIncome,
    paydayDay,
    lastAutoPaydayMonth,
    paydayTargetAccount,
  });
  if (payload.onboardingCompleted) {
    writeOnboardingFallback(uid, true);
  }

  try {
    await updateDoc(userRef, payload);
  } catch (firstError) {
    if (isPermissionDeniedError(firstError)) {
      try {
        await updateDoc(userRef, stripNewOptionalFields(payload));
        return;
      } catch {
        // Fall through to full recovery check below
      }
    }
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const full = toWorkspacePayload(uid, state);
        try {
          await setDoc(userRef, {
            ...full,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (setErr) {
          if (!isPermissionDeniedError(setErr)) throw setErr;
          await setDoc(userRef, {
            ...stripNewOptionalFields(full),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }
      if (!hasValidWorkspaceShape(snap.data(), uid)) {
        const full = toWorkspacePayload(uid, state);
        await deleteDoc(userRef);
        try {
          await setDoc(userRef, {
            ...full,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (setErr) {
          if (!isPermissionDeniedError(setErr)) throw setErr;
          await setDoc(userRef, {
            ...stripNewOptionalFields(full),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }
    } catch (recoveryError) {
      handleFirestoreError(recoveryError, OperationType.WRITE, `users/${uid}`);
    }
    handleFirestoreError(firstError, OperationType.UPDATE, `users/${uid}`);
  }
}

function readIncomeFreqFallbackMap(uid: string): Record<string, 'monthly' | 'one_time'> {
  try {
    const raw = localStorage.getItem(`pause_income_freq_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, 'monthly' | 'one_time'> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'monthly' || v === 'one_time') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeIncomeFreqFallback(uid: string, txId: string, freq?: 'monthly' | 'one_time'): void {
  try {
    const map = readIncomeFreqFallbackMap(uid);
    if (freq) {
      map[txId] = freq;
    } else {
      delete map[txId];
    }
    localStorage.setItem(`pause_income_freq_${uid}`, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function upsertTransactionCloud(uid: string, tx: Transaction, isEdit: boolean): Promise<void> {
  const path = `users/${uid}/transactions/${tx.id}`;
  const validFreq =
    tx.type === 'income' && (tx.incomeFrequency === 'monthly' || tx.incomeFrequency === 'one_time')
      ? tx.incomeFrequency
      : undefined;
  writeIncomeFreqFallback(uid, tx.id, validFreq);

  try {
    const hasCustomSplit =
      tx.type === 'income' &&
      !tx.skipAllocation &&
      (typeof tx.customSavingsPct === 'number' ||
        typeof tx.customPersonalPct === 'number' ||
        typeof tx.customEmergencyPct === 'number');

    const editPayload: Record<string, unknown> = {
      type: tx.type,
      category: safeStr(tx.category, 40, 'Other'),
      amount: clamp(tx.amount, 0.01, 100_000_000),
      description: safeStr(tx.description, 160, 'Transaction'),
      date: safeDate(tx.date, getTodayISO()),
      paymentMethod: tx.paymentMethod,
      debitAccount: tx.type === 'expense' && tx.debitAccount ? tx.debitAccount : deleteField(),
      incomeFrequency: validFreq ? validFreq : deleteField(),
      skipAllocation: tx.type === 'income' && Boolean(tx.skipAllocation) ? true : deleteField(),
      targetAccount:
        tx.type === 'income' && tx.skipAllocation && tx.targetAccount ? tx.targetAccount : deleteField(),
      customSavingsPct: hasCustomSplit ? clamp(tx.customSavingsPct ?? 0, 0, 100) : deleteField(),
      customPersonalPct: hasCustomSplit ? clamp(tx.customPersonalPct ?? 0, 0, 100) : deleteField(),
      customEmergencyPct: hasCustomSplit ? clamp(tx.customEmergencyPct ?? 0, 0, 100) : deleteField(),
    };

    const createPayload: Record<string, unknown> = {
      ownerId: uid,
      type: tx.type,
      category: safeStr(tx.category, 40, 'Other'),
      amount: clamp(tx.amount, 0.01, 100_000_000),
      description: safeStr(tx.description, 160, 'Transaction'),
      date: safeDate(tx.date, getTodayISO()),
      paymentMethod: tx.paymentMethod,
      ...(tx.type === 'expense' && tx.debitAccount ? { debitAccount: tx.debitAccount } : {}),
      ...(validFreq ? { incomeFrequency: validFreq } : {}),
      ...(tx.type === 'income' && tx.skipAllocation ? { skipAllocation: true } : {}),
      ...(tx.type === 'income' && tx.skipAllocation && tx.targetAccount
        ? { targetAccount: tx.targetAccount }
        : {}),
      ...(hasCustomSplit
        ? {
            customSavingsPct: clamp(tx.customSavingsPct ?? 0, 0, 100),
            customPersonalPct: clamp(tx.customPersonalPct ?? 0, 0, 100),
            customEmergencyPct: clamp(tx.customEmergencyPct ?? 0, 0, 100),
          }
        : {}),
      createdAt: serverTimestamp(),
    };

    const ref = doc(db, 'users', uid, 'transactions', tx.id);
    if (isEdit) {
      try {
        await updateDoc(ref, editPayload);
      } catch (editErr) {
        if (!isPermissionDeniedError(editErr)) throw editErr;
        const legacyPayload = { ...editPayload };
        delete legacyPayload.incomeFrequency;
        await updateDoc(ref, legacyPayload);
      }
    } else {
      try {
        await setDoc(ref, createPayload);
      } catch (createErr) {
        if (!isPermissionDeniedError(createErr)) throw createErr;
        const legacyPayload = { ...createPayload };
        delete legacyPayload.incomeFrequency;
        await setDoc(ref, legacyPayload);
      }
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTransactionCloud(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/transactions/${id}`);
  }
}

export async function upsertGoalCloud(uid: string, goal: SavingsGoal, isEdit: boolean): Promise<void> {
  const path = `users/${uid}/goals/${goal.id}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'users', uid, 'goals', goal.id), {
        name: safeStr(goal.name, 80, 'Goal'),
        targetAmount: clamp(goal.targetAmount, 1, 100_000_000),
        currentAmount: clamp(goal.currentAmount, 0, 100_000_000),
        targetDate: safeDate(goal.targetDate, getTodayISO()),
        category: goal.category,
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'goals', goal.id), {
        ownerId: uid,
        name: safeStr(goal.name, 80, 'Goal'),
        targetAmount: clamp(goal.targetAmount, 1, 100_000_000),
        currentAmount: clamp(goal.currentAmount, 0, 100_000_000),
        targetDate: safeDate(goal.targetDate, getTodayISO()),
        category: goal.category,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteGoalCloud(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/goals/${id}`);
  }
}

export async function upsertSubscriptionCloud(uid: string, sub: SubscriptionItem, isEdit: boolean): Promise<void> {
  const path = `users/${uid}/subscriptions/${sub.id}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'users', uid, 'subscriptions', sub.id), {
        name: safeStr(sub.name, 80, 'Subscription'),
        monthlyCost: clamp(sub.monthlyCost, 0.01, 10_000_000),
        renewalDate: safeDate(sub.renewalDate, getTodayISO()),
        category: safeStr(sub.category, 40, 'Other'),
        active: Boolean(sub.active),
        usageRating: sub.usageRating,
        notes: safeStr(sub.notes, 160, ''),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'subscriptions', sub.id), {
        ownerId: uid,
        name: safeStr(sub.name, 80, 'Subscription'),
        monthlyCost: clamp(sub.monthlyCost, 0.01, 10_000_000),
        renewalDate: safeDate(sub.renewalDate, getTodayISO()),
        category: safeStr(sub.category, 40, 'Other'),
        active: Boolean(sub.active),
        usageRating: sub.usageRating,
        notes: safeStr(sub.notes, 160, ''),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSubscriptionCloud(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'subscriptions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/subscriptions/${id}`);
  }
}

export async function addWaitingCloud(uid: string, item: WaitingItem): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'waiting', item.id), {
      ownerId: uid,
      item: safeStr(item.item, 140, 'Item'),
      price: clamp(item.price, 0.01, 100_000_000),
      essential: Boolean(item.essential),
      verdict: item.verdict,
      reason: safeStr(item.reason, 320, 'Paused for review.'),
      unlockAt: clamp(item.unlockAt, 1, 4_102_444_800_000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}/waiting/${item.id}`);
  }
}

export async function deleteWaitingCloud(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'waiting', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/waiting/${id}`);
  }
}

function sanitizeCoachActions(raw: unknown): CoachAction[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned: CoachAction[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const id = safeStr(a.id, 64, '');
    const label = safeStr(a.label, 140, '');
    const status =
      a.status === 'applied' || a.status === 'dismissed' || a.status === 'undone'
        ? a.status
        : 'pending';
    if (!id || !label) continue;

    if (a.kind === 'add_transaction') {
      const amount = clamp(Number(a.amount), 0.01, 100_000_000);
      const description = safeStr(a.description, 80, '');
      if (!description) continue;
      const txId = safeStr(a.txId, 128, '');
      const debit =
        a.debitAccount === 'savings' || a.debitAccount === 'emergency' || a.debitAccount === 'personal'
          ? a.debitAccount
          : undefined;
      const target =
        a.targetAccount === 'savings' || a.targetAccount === 'emergency' || a.targetAccount === 'personal'
          ? a.targetAccount
          : undefined;
      cleaned.push({
        id,
        kind: 'add_transaction',
        label,
        ...(txId ? { txId } : {}),
        txType: a.txType === 'income' ? 'income' : 'expense',
        category: safeStr(a.category, 40, 'Other') as Transaction['category'],
        amount,
        description,
        paymentMethod:
          a.paymentMethod === 'Cash' || a.paymentMethod === 'Bank transfer' ? a.paymentMethod : 'Card',
        ...(debit ? { debitAccount: debit } : {}),
        ...(typeof a.accountSpecified === 'boolean' ? { accountSpecified: a.accountSpecified } : {}),
        ...(typeof a.skipAllocation === 'boolean' ? { skipAllocation: a.skipAllocation } : {}),
        ...(target ? { targetAccount: target } : {}),
        status,
      });
    } else if (a.kind === 'update_transaction') {
      const txId = safeStr(a.txId, 128, '');
      if (!txId) continue;
      const debit =
        a.debitAccount === 'savings' || a.debitAccount === 'emergency' || a.debitAccount === 'personal'
          ? a.debitAccount
          : undefined;
      const target =
        a.targetAccount === 'savings' || a.targetAccount === 'emergency' || a.targetAccount === 'personal'
          ? a.targetAccount
          : undefined;
      cleaned.push({
        id,
        kind: 'update_transaction',
        label,
        txId,
        ...(typeof a.amount === 'number' && Number.isFinite(a.amount)
          ? { amount: clamp(a.amount, 0.01, 100_000_000) }
          : {}),
        ...(typeof a.description === 'string' && a.description.trim()
          ? { description: safeStr(a.description, 80, '') }
          : {}),
        ...(typeof a.category === 'string' && a.category.trim()
          ? { category: safeStr(a.category, 40, 'Other') as Transaction['category'] }
          : {}),
        ...(a.paymentMethod === 'Cash' || a.paymentMethod === 'Bank transfer' || a.paymentMethod === 'Card'
          ? { paymentMethod: a.paymentMethod }
          : {}),
        ...(debit ? { debitAccount: debit } : {}),
        ...(typeof a.skipAllocation === 'boolean' ? { skipAllocation: a.skipAllocation } : {}),
        ...(target ? { targetAccount: target } : {}),
        status,
      });
    } else if (a.kind === 'delete_transaction') {
      const txId = safeStr(a.txId, 128, '');
      if (!txId) continue;
      cleaned.push({
        id,
        kind: 'delete_transaction',
        label,
        txId,
        ...(typeof a.description === 'string' && a.description.trim()
          ? { description: safeStr(a.description, 80, '') }
          : {}),
        ...(typeof a.amount === 'number' && Number.isFinite(a.amount)
          ? { amount: clamp(a.amount, 0.01, 100_000_000) }
          : {}),
        status,
      });
    } else if (a.kind === 'add_waiting') {
      const itemName = safeStr(a.item, 140, '');
      const price = clamp(Number(a.price), 0.01, 100_000_000);
      if (!itemName) continue;
      cleaned.push({
        id,
        kind: 'add_waiting',
        label,
        item: itemName,
        price,
        essential: Boolean(a.essential),
        verdict:
          a.verdict === 'affordable' || a.verdict === 'not_recommended' ? a.verdict : 'wait',
        reason: safeStr(a.reason, 320, 'Paused for review.'),
        status,
      });
    } else if (a.kind === 'update_budget_split') {
      const savingsPct = clamp(Math.round(Number(a.savingsPct)), 0, 100);
      const personalPct = clamp(Math.round(Number(a.personalPct)), 0, 100);
      const emergencyPct = clamp(Math.round(Number(a.emergencyPct)), 0, 100);
      if (savingsPct + personalPct + emergencyPct !== 100) continue;
      cleaned.push({
        id,
        kind: 'update_budget_split',
        label,
        savingsPct,
        personalPct,
        emergencyPct,
        status,
      });
    } else if (a.kind === 'contribute_goal') {
      const goalName = safeStr(a.goalName, 80, '');
      const amount = clamp(Number(a.amount), 0.01, 100_000_000);
      if (!goalName) continue;
      cleaned.push({
        id,
        kind: 'contribute_goal',
        label,
        goalName,
        amount,
        status,
      });
    } else if (a.kind === 'import_transactions' && Array.isArray(a.items)) {
      const items = a.items
        .slice(0, 60)
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => {
          const txType = it.type === 'income' ? ('income' as const) : ('expense' as const);
          const debit: Transaction['debitAccount'] =
            it.debitAccount === 'savings' || it.debitAccount === 'emergency' || it.debitAccount === 'personal'
              ? it.debitAccount
              : undefined;
          const target: Transaction['targetAccount'] =
            it.targetAccount === 'savings' || it.targetAccount === 'emergency' || it.targetAccount === 'personal'
              ? it.targetAccount
              : undefined;
          const paymentMethod: Transaction['paymentMethod'] =
            it.paymentMethod === 'Cash' || it.paymentMethod === 'Bank transfer'
              ? it.paymentMethod
              : 'Card';
          return {
            date: safeDate(it.date, getTodayISO()),
            type: txType,
            category: safeStr(it.category, 40, 'Other') as Transaction['category'],
            amount: clamp(Number(it.amount), 0.01, 100_000_000),
            description: safeStr(it.description, 120, 'Imported transaction'),
            paymentMethod,
            ...(txType === 'expense' && debit ? { debitAccount: debit } : {}),
            ...(txType === 'income' && typeof it.skipAllocation === 'boolean'
              ? { skipAllocation: it.skipAllocation }
              : {}),
            ...(txType === 'income' && it.skipAllocation === true && target
              ? { targetAccount: target }
              : {}),
          };
        });
      if (items.length === 0) continue;
      const importedTxIds = Array.isArray(a.importedTxIds)
        ? a.importedTxIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 60)
        : undefined;
      cleaned.push({
        id,
        kind: 'import_transactions',
        label,
        ...(typeof a.fileName === 'string' && a.fileName.trim()
          ? { fileName: safeStr(a.fileName, 80, 'Spreadsheet') }
          : {}),
        items,
        ...(importedTxIds && importedTxIds.length > 0 ? { importedTxIds } : {}),
        status,
      });
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

const JUDGE_CHATS_KEY = 'pause_judge_coach_chats_v1';

function readJudgeCoachChats(): CoachChatThread[] {
  try {
    const raw = localStorage.getItem(JUDGE_CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CoachChatThread[]) : [];
  } catch {
    return [];
  }
}

export function clearJudgeCoachChats(): void {
  try {
    localStorage.removeItem(JUDGE_CHATS_KEY);
  } catch {
    // ignore storage errors
  }
}

function writeJudgeCoachChats(list: CoachChatThread[]): void {
  try {
    localStorage.setItem(JUDGE_CHATS_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore storage errors
  }
}

export async function loadCoachChatsCloud(uid: string): Promise<CoachChatThread[]> {
  if (uid === 'judge-test-login') {
    return readJudgeCoachChats().sort((a, b) => b.updatedAt - a.updatedAt);
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'coachChats'), where('ownerId', '==', uid), limit(40))
    );
    return snap.docs
      .map((item) => {
        const x = item.data();
        let messages: ChatMessage[] = [];
        try {
          const parsed = JSON.parse(typeof x.messagesJson === 'string' ? x.messagesJson : '[]');
          if (Array.isArray(parsed)) {
            messages = parsed
              .filter(
                (m) =>
                  m &&
                  typeof m.text === 'string' &&
                  (m.role === 'user' || m.role === 'assistant')
              )
              .slice(-40)
              .map((m) => {
                const actions = sanitizeCoachActions(m.actions);
                return {
                  id: safeStr(m.id, 64, `m-${Math.random().toString(36).slice(2, 8)}`),
                  role: m.role === 'user' ? 'user' : 'assistant',
                  text: String(m.text).slice(0, 6000),
                  timestamp: Number.isFinite(Number(m.timestamp)) ? Number(m.timestamp) : Date.now(),
                  ...(actions ? { actions } : {}),
                };
              });
          }
        } catch {
          messages = [];
        }
        return {
          id: item.id,
          title: safeStr(x.title, 80, 'New chat'),
          messages,
          updatedAt: clamp(Number(x.updatedAtMs), 1, 4_102_444_800_000),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/coachChats`);
  }
}

export async function upsertCoachChatCloud(
  uid: string,
  chat: CoachChatThread,
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/coachChats/${chat.id}`;
  // Trim oldest messages if serialized JSON approaches the Firestore rules 45KB limit
  let trimmed = chat.messages.slice(-40);
  let messagesJson = JSON.stringify(trimmed);
  while (messagesJson.length > 44000 && trimmed.length > 1) {
    trimmed = trimmed.slice(1);
    messagesJson = JSON.stringify(trimmed);
  }
  if (messagesJson.length > 44000) {
    messagesJson = JSON.stringify([
      {
        ...trimmed[0],
        text: trimmed[0].text.slice(0, 20000),
      },
    ]);
  }
  const title = safeStr(chat.title, 80, 'New chat');
  const updatedAtMs = clamp(chat.updatedAt, 1, 4_102_444_800_000);

  if (uid === 'judge-test-login') {
    const list = readJudgeCoachChats();
    const nextChat: CoachChatThread = { ...chat, title, messages: trimmed, updatedAt: updatedAtMs };
    const idx = list.findIndex((c) => c.id === chat.id);
    if (idx >= 0) {
      list[idx] = nextChat;
    } else {
      list.unshift(nextChat);
    }
    writeJudgeCoachChats(list);
    return;
  }

  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'coachChats', chat.id), {
        ownerId: uid,
        title,
        messagesJson,
        updatedAtMs,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'coachChats', chat.id), {
        title,
        messagesJson,
        updatedAtMs,
      });
    }
  } catch (firstError) {
    if (!isNew) {
      try {
        await setDoc(doc(db, 'users', uid, 'coachChats', chat.id), {
          ownerId: uid,
          title,
          messagesJson,
          updatedAtMs,
          createdAt: serverTimestamp(),
        });
        return;
      } catch (recoveryError) {
        handleFirestoreError(recoveryError, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(firstError, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCoachChatCloud(uid: string, id: string): Promise<void> {
  if (uid === 'judge-test-login') {
    writeJudgeCoachChats(readJudgeCoachChats().filter((c) => c.id !== id));
    return;
  }
  try {
    await deleteDoc(doc(db, 'users', uid, 'coachChats', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/coachChats/${id}`);
  }
}

export async function clearUserWorkspaceCloud(
  uid: string,
  emptyState: PauseState,
  txIds: string[],
  goalIds: string[],
  subIds: string[],
  waitIds: string[]
): Promise<void> {
  writeEmergencyFallback(uid, 0);
  writePaydayFallback(uid, { autoLogFixedIncome: false });
  writeOnboardingFallback(uid, emptyState.onboardingCompleted !== false);
  const resetPayload = {
    currency: emptyState.currency,
    isDemoMode: false,
    startingBalance: 0,
    startingSavings: 0,
    startingEmergency: 0,
    monthlyIncome: 0,
    splitMonthlyIncome: false,
    savingsPct: emptyState.budget.savingsPct,
    essentialsPct: emptyState.budget.essentialsPct,
    personalPct: emptyState.budget.personalPct,
    emergencyPct: emptyState.budget.emergencyPct,
    allowanceRollover: emptyState.budget.allowanceRollover,
    allowanceMode: 'auto',
    customAllowanceAmount: 0,
    sweptToSavings: 0,
    streakDays: 0,
    lastCheckInDate: emptyState.gamification.lastCheckInDate,
    skippedSavingsTotal: 0,
    skippedCount: 0,
    onboardingCompleted: emptyState.onboardingCompleted !== false,
    autoLogFixedIncome: false,
    paydayDay: deleteField(),
    lastAutoPaydayMonth: deleteField(),
    paydayTargetAccount: deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    const coachSnap = await getDocs(
      query(collection(db, 'users', uid, 'coachChats'), where('ownerId', '==', uid), limit(50))
    );
    const runCommit = async (payload: Record<string, unknown>) => {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), payload);
      txIds.slice(0, 150).forEach((id) => batch.delete(doc(db, 'users', uid, 'transactions', id)));
      goalIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'goals', id)));
      subIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'subscriptions', id)));
      waitIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'waiting', id)));
      coachSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    };
    try {
      await runCommit(resetPayload);
    } catch (firstErr) {
      if (!isPermissionDeniedError(firstErr)) throw firstErr;
      await runCommit(stripNewOptionalFields(resetPayload));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
