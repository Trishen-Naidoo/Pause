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
  'monthlyIncome',
  'savingsPct',
  'essentialsPct',
  'personalPct',
  'emergencyPct',
  'allowanceRollover',
  'sweptToSavings',
  'streakDays',
  'lastCheckInDate',
  'skippedSavingsTotal',
  'skippedCount',
  'createdAt',
  'updatedAt',
]);

function hasValidWorkspaceShape(data: Record<string, unknown>, uid: string): boolean {
  if (data.ownerId !== uid) return false;
  if (!data.createdAt || typeof data.createdAt !== 'object' || !('seconds' in data.createdAt)) {
    return false;
  }
  return Object.keys(data).every((key) => WORKSPACE_KEYS.has(key));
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

function toWorkspacePayload(uid: string, state: PauseState) {
  return {
    ownerId: uid,
    currency: safeCurrency(state.currency),
    isDemoMode: false,
    startingBalance: clamp(state.budget.startingBalance, 0, 100_000_000),
    startingSavings: clamp(state.budget.startingSavings, 0, 100_000_000),
    monthlyIncome: clamp(state.budget.monthlyIncome, 0, 100_000_000),
    savingsPct: clamp(state.budget.savingsPct, 0, 100),
    essentialsPct: clamp(state.budget.essentialsPct, 0, 100),
    personalPct: clamp(state.budget.personalPct, 0, 100),
    emergencyPct: clamp(state.budget.emergencyPct, 0, 100),
    allowanceRollover: state.budget.allowanceRollover,
    sweptToSavings: clamp(state.budget.sweptToSavings, 0, 100_000_000),
    streakDays: clamp(state.gamification.streakDays, 0, 10_000),
    lastCheckInDate: safeDate(state.gamification.lastCheckInDate, getTodayISO()),
    skippedSavingsTotal: clamp(state.gamification.skippedSavingsTotal, 0, 100_000_000),
    skippedCount: clamp(state.gamification.skippedCount, 0, 100_000),
  };
}

export async function loadOrCreateUserWorkspace(uid: string): Promise<PauseState> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    const base = createEmptyState();

    if (!snap.exists()) {
      await setDoc(userRef, {
        ...toWorkspacePayload(uid, base),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return base;
    }

    const d = snap.data();
    const [txSnap, goalSnap, subSnap, waitSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'goals'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'subscriptions'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'waiting'), where('ownerId', '==', uid), limit(50))),
    ]);

    const transactions: Transaction[] = txSnap.docs
      .map((item) => {
        const x = item.data();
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

    const hydrated: PauseState = {
      currency: safeCurrency(d.currency),
      isDemoMode: false,
      budget: {
        startingBalance,
        startingSavings,
        monthlyIncome,
        incomeSources: monthlyIncome > 0
          ? [{ id: 'inc-main', name: 'Monthly income', amount: monthlyIncome, frequency: 'monthly' }]
          : [],
        savingsPct: clamp(Number(d.savingsPct), 0, 100),
        essentialsPct: clamp(Number(d.essentialsPct), 0, 100),
        personalPct: clamp(Number(d.personalPct), 0, 100),
        emergencyPct: clamp(Number(d.emergencyPct), 0, 100),
        allowanceRollover: d.allowanceRollover === 'sweep_to_savings' ? 'sweep_to_savings' : 'carry_forward',
        sweptToSavings: clamp(Number(d.sweptToSavings), 0, 100_000_000),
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
      updatedAt: Date.now(),
    };

    // Upgrade legacy or malformed workspace docs to the current strict schema
    if (!hasValidWorkspaceShape(d, uid)) {
      await deleteDoc(userRef);
      await setDoc(userRef, {
        ...toWorkspacePayload(uid, hydrated),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return hydrated;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function saveWorkspaceMeta(uid: string, state: PauseState): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const payload = {
    currency: safeCurrency(state.currency),
    isDemoMode: false,
    startingBalance: clamp(state.budget.startingBalance, 0, 100_000_000),
    startingSavings: clamp(state.budget.startingSavings, 0, 100_000_000),
    monthlyIncome: clamp(state.budget.monthlyIncome, 0, 100_000_000),
    savingsPct: clamp(state.budget.savingsPct, 0, 100),
    essentialsPct: clamp(state.budget.essentialsPct, 0, 100),
    personalPct: clamp(state.budget.personalPct, 0, 100),
    emergencyPct: clamp(state.budget.emergencyPct, 0, 100),
    allowanceRollover: state.budget.allowanceRollover === 'sweep_to_savings' ? 'sweep_to_savings' : 'carry_forward',
    sweptToSavings: clamp(state.budget.sweptToSavings, 0, 100_000_000),
    streakDays: clamp(state.gamification.streakDays, 0, 10_000),
    lastCheckInDate: safeDate(state.gamification.lastCheckInDate, getTodayISO()),
    skippedSavingsTotal: clamp(state.gamification.skippedSavingsTotal, 0, 100_000_000),
    skippedCount: clamp(state.gamification.skippedCount, 0, 100_000),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(userRef, payload);
  } catch (firstError) {
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          ...toWorkspacePayload(uid, state),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      if (!hasValidWorkspaceShape(snap.data(), uid)) {
        await deleteDoc(userRef);
        await setDoc(userRef, {
          ...toWorkspacePayload(uid, state),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
    } catch (recoveryError) {
      handleFirestoreError(recoveryError, OperationType.WRITE, `users/${uid}`);
    }
    handleFirestoreError(firstError, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function upsertTransactionCloud(uid: string, tx: Transaction, isEdit: boolean): Promise<void> {
  const path = `users/${uid}/transactions/${tx.id}`;
  try {
    const hasCustomSplit =
      tx.type === 'income' &&
      !tx.skipAllocation &&
      (typeof tx.customSavingsPct === 'number' ||
        typeof tx.customPersonalPct === 'number' ||
        typeof tx.customEmergencyPct === 'number');

    if (isEdit) {
      await updateDoc(doc(db, 'users', uid, 'transactions', tx.id), {
        type: tx.type,
        category: safeStr(tx.category, 40, 'Other'),
        amount: clamp(tx.amount, 0.01, 100_000_000),
        description: safeStr(tx.description, 160, 'Transaction'),
        date: safeDate(tx.date, getTodayISO()),
        paymentMethod: tx.paymentMethod,
        debitAccount: tx.type === 'expense' && tx.debitAccount ? tx.debitAccount : deleteField(),
        skipAllocation: tx.type === 'income' && Boolean(tx.skipAllocation) ? true : deleteField(),
        targetAccount:
          tx.type === 'income' && tx.skipAllocation && tx.targetAccount ? tx.targetAccount : deleteField(),
        customSavingsPct: hasCustomSplit ? clamp(tx.customSavingsPct ?? 0, 0, 100) : deleteField(),
        customPersonalPct: hasCustomSplit ? clamp(tx.customPersonalPct ?? 0, 0, 100) : deleteField(),
        customEmergencyPct: hasCustomSplit ? clamp(tx.customEmergencyPct ?? 0, 0, 100) : deleteField(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'transactions', tx.id), {
        ownerId: uid,
        type: tx.type,
        category: safeStr(tx.category, 40, 'Other'),
        amount: clamp(tx.amount, 0.01, 100_000_000),
        description: safeStr(tx.description, 160, 'Transaction'),
        date: safeDate(tx.date, getTodayISO()),
        paymentMethod: tx.paymentMethod,
        ...(tx.type === 'expense' && tx.debitAccount ? { debitAccount: tx.debitAccount } : {}),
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
      });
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

export async function loadCoachChatsCloud(uid: string): Promise<CoachChatThread[]> {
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
              .map((m) => ({
                id: safeStr(m.id, 64, `m-${Math.random().toString(36).slice(2, 8)}`),
                role: m.role === 'user' ? 'user' : 'assistant',
                text: String(m.text).slice(0, 6000),
                timestamp: Number.isFinite(Number(m.timestamp)) ? Number(m.timestamp) : Date.now(),
              }));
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
  try {
    const coachSnap = await getDocs(
      query(collection(db, 'users', uid, 'coachChats'), where('ownerId', '==', uid), limit(50))
    );
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      currency: emptyState.currency,
      isDemoMode: false,
      startingBalance: 0,
      startingSavings: 0,
      monthlyIncome: 0,
      savingsPct: emptyState.budget.savingsPct,
      essentialsPct: emptyState.budget.essentialsPct,
      personalPct: emptyState.budget.personalPct,
      emergencyPct: emptyState.budget.emergencyPct,
      allowanceRollover: emptyState.budget.allowanceRollover,
      sweptToSavings: 0,
      streakDays: 0,
      lastCheckInDate: emptyState.gamification.lastCheckInDate,
      skippedSavingsTotal: 0,
      skippedCount: 0,
      updatedAt: serverTimestamp(),
    });
    txIds.slice(0, 150).forEach((id) => batch.delete(doc(db, 'users', uid, 'transactions', id)));
    goalIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'goals', id)));
    subIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'subscriptions', id)));
    waitIds.slice(0, 50).forEach((id) => batch.delete(doc(db, 'users', uid, 'waiting', id)));
    coachSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
