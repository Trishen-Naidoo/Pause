import { useCallback, useEffect, useState } from 'react';
import { prepareBankReview, type BankInstitution, type BankReviewItem } from '../../../shared/bank.ts';
import { getTodayISO } from '../../../shared/finance.ts';
import type { Transaction } from '../../../shared/types.ts';
import {
  dismissBankPayments,
  loadBankTransactions,
  loadInstitutions,
  readBankLink,
  writeBankLink,
  type BankLink,
} from '../services/bank';
import { useApp } from './AppContext';

interface Bank {
  link: BankLink | null;
  institutions: BankInstitution[];
  /** Payments waiting for the user, or null before the bank has been checked. */
  review: BankReviewItem[] | null;
  loading: boolean;
  error: string | null;
  connect: (institution: BankInstitution) => Promise<void>;
  disconnect: () => Promise<void>;
  check: () => Promise<void>;
  /** Adds the chosen payments and stops offering the others. */
  finishReview: (chosenIds: ReadonlySet<string>) => Promise<void>;
}

const toMessage = (err: unknown): string =>
  err instanceof Error ? err.message : 'Could not reach your bank. Please try again.';

/** The linked bank on this phone, and the payments waiting to be reviewed. */
export function useBank(): Bank {
  const { user, isPreview, state, importTransactions } = useApp();
  const uid = user?.uid ?? '';
  const [link, setLink] = useState<BankLink | null>(null);
  const [institutions, setInstitutions] = useState<BankInstitution[]>([]);
  const [review, setReview] = useState<BankReviewItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function start(): Promise<void> {
      const saved = await readBankLink(uid);
      if (cancelled) return;
      setLink(saved);
      if (saved) return;
      const list = await loadInstitutions(isPreview);
      if (!cancelled) setInstitutions(list);
    }
    start()
      .catch((err: unknown) => {
        if (!cancelled) setError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, isPreview]);

  const run = useCallback(async (task: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReview = useCallback(
    async (from: BankLink) => {
      const incoming = await loadBankTransactions(from, isPreview);
      setReview(prepareBankReview(incoming, state.transactions, from.dismissedIds));
    },
    [isPreview, state.transactions]
  );

  const connect = useCallback(
    (institution: BankInstitution) =>
      run(async () => {
        const next: BankLink = {
          institution,
          currency: state.currency,
          since: `${getTodayISO().slice(0, 7)}-01`,
          dismissedIds: [],
        };
        await fetchReview(next);
        await writeBankLink(uid, next);
        setLink(next);
      }),
    [run, fetchReview, state.currency, uid]
  );

  const check = useCallback(
    () =>
      run(async () => {
        // Read again, because deleting a payment elsewhere in the app also updates the saved link.
        const saved = await readBankLink(uid);
        if (saved) await fetchReview(saved);
      }),
    [run, fetchReview, uid]
  );

  const disconnect = useCallback(
    () =>
      run(async () => {
        await writeBankLink(uid, null);
        setLink(null);
        setReview(null);
        setInstitutions(await loadInstitutions(isPreview));
      }),
    [run, uid, isPreview]
  );

  const finishReview = useCallback(
    async (chosenIds: ReadonlySet<string>) => {
      if (!review) return;
      const all = review.map((item) => item.transaction);
      const chosen: Transaction[] = all.filter((tx) => chosenIds.has(tx.id));
      const skipped = all.filter((tx) => !chosenIds.has(tx.id)).map((tx) => tx.id);
      if (chosen.length > 0) importTransactions(chosen);
      setReview([]);
      await dismissBankPayments(uid, skipped);
    },
    [review, importTransactions, uid]
  );

  return { link, institutions, review, loading, error, connect, disconnect, check, finishReview };
}
