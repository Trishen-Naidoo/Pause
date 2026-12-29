import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { MAX_DEBTS, validateDebt, type Debt, type DebtStrategy } from '../../shared/debt.ts';
import type { StoredBankLink } from '../components/BankView.tsx';
import { db } from '../firebase.ts';

/** Where debts are kept: the private account, or only this browser. */
export type DebtStorage = 'account' | 'device';

export interface DebtSettings {
  strategy: DebtStrategy;
  /** Kept as typed, so the field can show it again. */
  extra: string;
}

const DEFAULT_SETTINGS: DebtSettings = { strategy: 'avalanche', extra: '' };
const debtsKey = (uid: string) => `pause-debts-${uid}`;
const settingsKey = (uid: string) => `pause-debt-plan-${uid}`;
const bankKey = (uid: string) => `pause-debt-bank-${uid}`;
const debtRef = (uid: string, id: string) => doc(db, 'users', uid, 'debts', id);

const isDenied = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === 'permission-denied';

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function toDebt(id: unknown, raw: unknown): Debt[] {
  const { value } = validateDebt(raw);
  return value && typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? [{ id, ...value }] : [];
}

function readDevice(uid: string): Debt[] {
  const saved = readJson(debtsKey(uid));
  return Array.isArray(saved) ? saved.flatMap((item) => toDebt(item?.id, item)).slice(0, MAX_DEBTS) : [];
}

function writeDevice(uid: string, debts: Debt[]): void {
  if (debts.length === 0) localStorage.removeItem(debtsKey(uid));
  else localStorage.setItem(debtsKey(uid), JSON.stringify(debts));
}

async function readAccount(uid: string): Promise<Debt[]> {
  const found = await getDocsFromServer(
    query(collection(db, 'users', uid, 'debts'), where('ownerId', '==', uid), limit(MAX_DEBTS))
  );
  return found.docs.flatMap((item) => toDebt(item.id, item.data()));
}

/**
 * Loads the user's debts. If the account cannot store debts yet because the new database rules are
 * not published, they stay in this browser and move to the account the first time it works.
 */
export async function loadDebts(
  uid: string,
  hasAccount: boolean
): Promise<{ debts: Debt[]; storage: DebtStorage }> {
  const onDevice = readDevice(uid);
  if (!hasAccount) return { debts: onDevice, storage: 'device' };
  try {
    const inAccount = await readAccount(uid);
    const known = new Set(inAccount.map((debt) => debt.id));
    const waiting = onDevice.filter((debt) => !known.has(debt.id));
    const toMove = waiting.slice(0, MAX_DEBTS - inAccount.length);
    await Promise.all(toMove.map((debt) => saveDebt(uid, debt, false, 'account')));
    writeDevice(uid, waiting.slice(toMove.length));
    return { debts: [...inAccount, ...toMove], storage: 'account' };
  } catch (err) {
    if (!isDenied(err)) throw err;
    return { debts: onDevice, storage: 'device' };
  }
}

export async function saveDebt(uid: string, debt: Debt, isEdit: boolean, storage: DebtStorage): Promise<void> {
  const { id, ...fields } = debt;
  if (storage === 'device') {
    const saved = readDevice(uid);
    writeDevice(uid, isEdit ? saved.map((item) => (item.id === id ? debt : item)) : [...saved, debt]);
  } else if (isEdit) {
    await updateDoc(debtRef(uid, id), { ...fields });
  } else {
    await setDoc(debtRef(uid, id), { ...fields, ownerId: uid, createdAt: serverTimestamp() });
  }
}

export async function deleteDebt(uid: string, id: string, storage: DebtStorage): Promise<void> {
  if (storage === 'device') writeDevice(uid, readDevice(uid).filter((item) => item.id !== id));
  else await deleteDoc(debtRef(uid, id));
}

/** Removes every debt and plan setting, for "Clear all data". */
export async function clearDebts(uid: string, hasAccount: boolean): Promise<void> {
  if (hasAccount) {
    try {
      const debts = await getDocsFromServer(
        query(collection(db, 'users', uid, 'debts'), where('ownerId', '==', uid))
      );
      await Promise.all(debts.docs.map((item) => deleteDoc(item.ref)));
    } catch (err) {
      if (!isDenied(err)) throw err;
    }
  }
  writeDevice(uid, []);
  localStorage.removeItem(settingsKey(uid));
  localStorage.removeItem(bankKey(uid));
}

export function readDebtBankLink(uid: string): StoredBankLink | null {
  const saved = readJson(bankKey(uid)) as StoredBankLink | null;
  return saved?.institution?.id && saved.currency && saved.since ? saved : null;
}

export function writeDebtBankLink(uid: string, link: StoredBankLink | null): void {
  try {
    if (link) localStorage.setItem(bankKey(uid), JSON.stringify(link));
    else localStorage.removeItem(bankKey(uid));
  } catch {
    // Without storage, the bank has to be connected again next time.
  }
}

export function readDebtSettings(uid: string): DebtSettings {
  const saved = readJson(settingsKey(uid)) as Partial<DebtSettings> | null;
  return {
    strategy: saved?.strategy === 'snowball' ? 'snowball' : DEFAULT_SETTINGS.strategy,
    extra: typeof saved?.extra === 'string' ? saved.extra.slice(0, 20) : DEFAULT_SETTINGS.extra,
  };
}

export function writeDebtSettings(uid: string, settings: DebtSettings): void {
  try {
    localStorage.setItem(settingsKey(uid), JSON.stringify(settings));
  } catch {
    // Losing a display preference is harmless.
  }
}
