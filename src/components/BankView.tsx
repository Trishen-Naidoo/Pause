import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  AlertTriangle,
} from 'lucide-react';
import { getUiCopy } from '../../shared/i18n.ts';
import type { AppLanguageCode } from '../../shared/languages.ts';
import {
  prepareBankReview,
  type BankInstitution,
  type BankReviewItem,
  type BankTransaction,
} from '../../shared/bank.ts';
import type { CurrencyCode, Transaction } from '../types.ts';
import { formatMoney, formatShortDate, getTodayISO } from '../utils/finance.ts';
import { postApi } from '../utils/api.ts';

export interface StoredBankLink {
  institution: BankInstitution;
  currency: CurrencyCode;
  since: string;
}

interface BankViewProps {
  userId: string;
  currency: CurrencyCode;
  existingTransactions: Transaction[];
  onImportTransactions: (transactions: Transaction[]) => void;
  onGoSettings: () => void;
  language?: AppLanguageCode;
}

function getLinkKey(uid: string) {
  return `pause-bank-link-${uid}`;
}

export function getDismissedBankKey(uid: string) {
  return `pause-bank-dismissed-${uid}`;
}

function readStoredLink(uid: string): StoredBankLink | null {
  try {
    const raw = localStorage.getItem(getLinkKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredBankLink;
    if (!parsed?.institution?.id || !parsed?.currency || !parsed?.since) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredLink(uid: string, link: StoredBankLink | null): void {
  try {
    if (!link) {
      localStorage.removeItem(getLinkKey(uid));
    } else {
      localStorage.setItem(getLinkKey(uid), JSON.stringify(link));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function readDismissedIds(uid: string): string[] {
  try {
    const raw = localStorage.getItem(getDismissedBankKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function appendDismissedBankIds(uid: string, ids: string[]): string[] {
  if (ids.length === 0) return readDismissedIds(uid);
  const next = Array.from(new Set([...readDismissedIds(uid), ...ids])).slice(-500);
  try {
    localStorage.setItem(getDismissedBankKey(uid), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getStartOfMonthISO(): string {
  const today = getTodayISO();
  return `${today.slice(0, 8)}01`;
}

export function BankView({
  userId,
  currency,
  existingTransactions,
  onImportTransactions,
  onGoSettings,
  language = 'en-IN',
}: BankViewProps) {
  const [link, setLink] = useState<StoredBankLink | null>(() => readStoredLink(userId));
  const [institutions, setInstitutions] = useState<BankInstitution[]>([]);
  const [review, setReview] = useState<BankReviewItem[] | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkTransactions = useCallback(
    async (activeLink: StoredBankLink) => {
      setError(null);
      setLoading(true);
      try {
        const data = await postApi<{ transactions?: BankTransaction[] }>('/api/bank/transactions', {
          institutionId: activeLink.institution.id,
          currency: activeLink.currency,
          since: activeLink.since,
        });
        const dismissed = readDismissedIds(userId);
        const items = prepareBankReview(
          Array.isArray(data.transactions) ? data.transactions : [],
          existingTransactions,
          dismissed
        );
        setReview(items);
        setChosen(
          new Set(items.filter((i) => i.likelyDuplicateOf === null).map((i) => i.transaction.id))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not fetch bank transactions right now.');
      } finally {
        setLoading(false);
      }
    },
    [existingTransactions, userId]
  );

  useEffect(() => {
    setLink(readStoredLink(userId));
    setReview(null);
    setChosen(new Set());
    setError(null);
  }, [userId]);

  useEffect(() => {
    if (link) return;
    let cancelled = false;
    async function loadInstitutions() {
      setLoading(true);
      setError(null);
      try {
        const data = await postApi<{ institutions?: BankInstitution[] }>('/api/bank/institutions', {});
        if (!cancelled) {
          setInstitutions(Array.isArray(data.institutions) ? data.institutions : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load supported banks.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInstitutions();
    return () => {
      cancelled = true;
    };
  }, [link]);

  async function handleConnect(institution: BankInstitution) {
    const nextLink: StoredBankLink = {
      institution,
      currency,
      since: getStartOfMonthISO(),
    };
    writeStoredLink(userId, nextLink);
    setLink(nextLink);
    await checkTransactions(nextLink);
  }

  function handleDisconnect() {
    writeStoredLink(userId, null);
    setLink(null);
    setReview(null);
    setChosen(new Set());
    setError(null);
  }

  function toggleRow(id: string) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleFinishReview() {
    if (!review) return;
    const toImport = review
      .filter((item) => chosen.has(item.transaction.id))
      .map((item) => item.transaction);
    const toDismiss = review
      .filter((item) => !chosen.has(item.transaction.id))
      .map((item) => item.transaction.id);

    if (toDismiss.length > 0) {
      appendDismissedBankIds(userId, toDismiss);
    }
    if (toImport.length > 0) {
      onImportTransactions(toImport);
    }
    setReview([]);
    setChosen(new Set());
  }

  const availableInstitutions = institutions.filter((bank) => bank.currencies.includes(currency));
  const currencyChanged = link !== null && link.currency !== currency;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
          {getUiCopy(language).pages.bank.title}
        </h1>
        <p className="text-sm text-ink-secondary">
          {getUiCopy(language).pages.bank.subtitle}
        </p>
      </div>

      {link ? (
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink truncate">{link.institution.name}</h2>
                <p
                  className={`text-xs ${
                    link.institution.isDemo ? 'text-amber-text font-medium' : 'text-ink-muted'
                  }`}
                >
                  {link.institution.isDemo
                    ? `Demo mode (${link.currency}) · Made-up data for testing`
                    : `Linked for ${link.currency} since ${formatShortDate(link.since)}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading || currencyChanged}
                onClick={() => void checkTransactions(link)}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Check for payments</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleDisconnect}
                className="min-h-[40px] px-3.5 rounded-xl border border-line hover:bg-surface-muted disabled:opacity-50 text-xs sm:text-sm font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Unlink className="w-4 h-4" />
                <span>Unlink</span>
              </button>
            </div>
          </div>

          {currencyChanged && (
            <div className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text flex flex-wrap items-center justify-between gap-3">
              <span>
                This bank account uses {link.currency}, while PAUSE is set to {currency}. Switch currency back in Settings or unlink this account.
              </span>
              <button
                type="button"
                onClick={onGoSettings}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Open Settings
              </button>
            </div>
          )}

          <p className="text-xs text-ink-muted">
            Unlinking stops future checks while keeping any payments you already added to your Ledger.
          </p>
        </section>
      ) : (
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink">Choose your bank</h2>
              <p className="text-xs text-ink-muted">Showing accounts available in {currency}</p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
              <span>Loading supported banks...</span>
            </div>
          ) : availableInstitutions.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-ink-secondary max-w-md mx-auto">
                No bank supports {currency} yet. Bank linking currently supports Mauritian Rupee (MUR) and Indian Rupee (INR).
              </p>
              <button
                type="button"
                onClick={onGoSettings}
                className="min-h-[40px] px-4 rounded-xl border border-line hover:bg-surface-muted text-xs font-medium text-ink cursor-pointer"
              >
                Change currency in Settings
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {availableInstitutions.map((bank) => (
                <li
                  key={bank.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
                      <Landmark className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink truncate">{bank.name}</p>
                      {bank.isDemo && (
                        <p className="text-xs text-amber-text">Made-up data for testing</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleConnect(bank)}
                    className="min-h-[38px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Link
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text"
        >
          {error}
        </div>
      )}

      {link && review !== null && !currencyChanged && (
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink">Check new payments</h2>
              <p className="text-xs text-ink-muted">
                Ticked payments are added to your Ledger and update balances. Unchecked ones are skipped.
              </p>
            </div>
            {review.length > 0 && (
              <span className="text-xs font-semibold text-ink-muted tabular-nums">
                {chosen.size} of {review.length} selected
              </span>
            )}
          </div>

          {review.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-muted">
              You are up to date. There are no new payments to review right now.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-line">
                {review.map(({ transaction: tx, likelyDuplicateOf }) => {
                  const isChecked = chosen.has(tx.id);
                  const isIncome = tx.type === 'income';
                  return (
                    <li key={tx.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        onClick={() => toggleRow(tx.id)}
                        className="w-full py-3.5 px-2 rounded-xl hover:bg-canvas/70 flex items-center gap-3 text-left transition-colors cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-emerald-brand border-emerald-brand text-white'
                              : 'border-slate-300 bg-surface'
                          }`}
                        >
                          {isChecked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-ink truncate">{tx.description}</p>
                          <p className="text-xs text-ink-muted">
                            {formatShortDate(tx.date)} · {tx.category}
                          </p>
                          {likelyDuplicateOf && (
                            <p className="mt-0.5 text-xs text-amber-text inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>Looks like “{likelyDuplicateOf}”, which you already added</span>
                            </p>
                          )}
                        </div>
                        <span
                          className={`text-sm font-bold tabular-nums shrink-0 ${
                            isIncome ? 'text-emerald-text' : 'text-crimson-text'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatMoney(tx.amount, currency)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleFinishReview}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-semibold cursor-pointer"
                >
                  {chosen.size > 0
                    ? `Add ${chosen.size} to PAUSE`
                    : 'Skip all of these'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="rounded-2xl bg-surface border border-line p-6 space-y-2.5">
        <div className="flex items-center gap-2 text-emerald-text font-semibold text-sm">
          <ShieldCheck className="w-4 h-4" />
          <span>What PAUSE reads</span>
        </div>
        <ul className="space-y-1.5 text-xs sm:text-sm text-ink-secondary list-disc pl-5">
          <li>Only the date, amount, and description of payments starting from this month.</li>
          <li>PAUSE never asks for your card number, PIN, or bank password, and cannot move money.</li>
          <li>Your transaction descriptions are categorized locally without sending bank descriptions to AI.</li>
        </ul>
      </section>
    </div>
  );
}
