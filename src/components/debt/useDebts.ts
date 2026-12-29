import { useCallback, useEffect, useState } from 'react';
import type { Debt, DebtFields } from '../../../shared/debt.ts';
import {
  deleteDebt,
  loadDebts,
  readDebtSettings,
  saveDebt,
  writeDebtSettings,
  type DebtSettings,
  type DebtStorage,
} from '../../utils/debtStore.ts';

interface UseDebts {
  debts: Debt[];
  storage: DebtStorage;
  settings: DebtSettings;
  loading: boolean;
  loadFailed: boolean;
  /** Set when a save or removal fails. */
  error: string | null;
  reload: () => void;
  /** Saves a new debt, or replaces the one with this ID. Resolves to false if it could not be saved. */
  save: (fields: DebtFields, id?: string) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  changeSettings: (settings: DebtSettings) => void;
}

/** The debts a user typed in. This hook has no access to transactions, balances or bank links. */
export function useDebts(userId: string, hasAccount: boolean): UseDebts {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [storage, setStorage] = useState<DebtStorage>('device');
  const [settings, setSettings] = useState<DebtSettings>(() => readDebtSettings(userId));
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    loadDebts(userId, hasAccount)
      .then((loaded) => {
        if (cancelled) return;
        setDebts(loaded.debts);
        setStorage(loaded.storage);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, hasAccount, attempt]);

  const save = useCallback(
    async (fields: DebtFields, id?: string): Promise<boolean> => {
      const debt: Debt = { id: id ?? `debt-${crypto.randomUUID()}`, ...fields };
      setError(null);
      try {
        await saveDebt(userId, debt, Boolean(id), storage);
      } catch {
        setError('Could not save this debt. Please try again.');
        return false;
      }
      setDebts((prev) => (id ? prev.map((item) => (item.id === id ? debt : item)) : [...prev, debt]));
      return true;
    },
    [userId, storage]
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      setError(null);
      try {
        await deleteDebt(userId, id, storage);
        setDebts((prev) => prev.filter((item) => item.id !== id));
      } catch {
        setError('Could not remove this debt. Please try again.');
      }
    },
    [userId, storage]
  );

  const changeSettings = useCallback(
    (next: DebtSettings) => {
      setSettings(next);
      writeDebtSettings(userId, next);
    },
    [userId]
  );

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { debts, storage, settings, loading, loadFailed, error, reload, save, remove, changeSettings };
}
