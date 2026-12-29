import { useEffect, useState } from 'react';
import { Landmark, Loader2, RefreshCw, Unlink } from 'lucide-react';
import { prepareBankReview, type BankInstitution, type BankTransaction } from '../../../shared/bank.ts';
import type { CurrencyCode, Transaction } from '../../../shared/types.ts';
import { postApi } from '../../utils/api.ts';
import { readDebtBankLink, writeDebtBankLink } from '../../utils/debtStore.ts';
import { getStartOfMonthISO, readDismissedIds, type StoredBankLink } from '../BankView.tsx';

interface DebtBankPanelProps {
  userId: string;
  currency: CurrencyCode;
  transactions: readonly Transaction[];
  /** Receives bank payments that are not in the Ledger. They are only shown, never saved. */
  onRead: (transactions: Transaction[]) => void;
}

const BUTTON =
  'min-h-[40px] px-4 rounded-xl border border-line hover:bg-surface-muted disabled:opacity-50 text-xs sm:text-sm font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer';

const toMessage = (err: unknown): string =>
  err instanceof Error ? err.message : 'Could not reach your bank. Please try again.';

/** Links a bank and reads its payments. It is separate from the Bank account tab's link. */
export function DebtBankPanel({ userId, currency, transactions, onRead }: DebtBankPanelProps) {
  const [link, setLink] = useState<StoredBankLink | null>(() => readDebtBankLink(userId));
  const [banks, setBanks] = useState<BankInstitution[] | null>(null);
  const [found, setFound] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrongCurrency = link !== null && link.currency !== currency;

  useEffect(() => () => onRead([]), [onRead]);

  async function run(task: () => Promise<void>) {
    setLoading(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function readPayments(from: StoredBankLink) {
    const data = await postApi<{ transactions?: BankTransaction[] }>('/api/bank/transactions', {
      institutionId: from.institution.id,
      currency: from.currency,
      since: from.since,
    });
    const fresh = prepareBankReview(data.transactions ?? [], [...transactions], readDismissedIds(userId))
      .filter((item) => item.likelyDuplicateOf === null)
      .map((item) => item.transaction);
    setFound(fresh.length);
    onRead(fresh);
  }

  const showBanks = () =>
    run(async () => {
      const data = await postApi<{ institutions?: BankInstitution[] }>('/api/bank/institutions', {});
      setBanks((data.institutions ?? []).filter((bank) => bank.currencies.includes(currency)));
    });

  const connect = (institution: BankInstitution) =>
    run(async () => {
      const next: StoredBankLink = { institution, currency, since: getStartOfMonthISO() };
      await readPayments(next);
      writeDebtBankLink(userId, next);
      setLink(next);
      setBanks(null);
    });

  function unlink() {
    writeDebtBankLink(userId, null);
    setLink(null);
    setFound(null);
    setError(null);
    onRead([]);
  }

  return (
    <div className="rounded-xl bg-canvas border border-line p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Landmark className="w-5 h-5 text-emerald-brand shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{link ? link.institution.name : 'Connect a bank account'}</p>
            <p className="text-xs text-ink-muted">
              {link?.institution.isDemo ? 'Made-up data for testing. ' : ''}
              Read only. Payments are shown here, but are not added to your Ledger.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {link ? (
            <>
              <button type="button" disabled={loading || wrongCurrency} onClick={() => void run(() => readPayments(link))} className={BUTTON}>
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span>Read payments</span>
              </button>
              <button type="button" disabled={loading} onClick={unlink} className={BUTTON}>
                <Unlink className="w-4 h-4" />
                <span>Unlink</span>
              </button>
            </>
          ) : (
            !banks && (
              <button type="button" disabled={loading} onClick={() => void showBanks()} className={BUTTON}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Choose a bank</span>
              </button>
            )
          )}
        </div>
      </div>

      {!link && banks && banks.length === 0 && (
        <p className="text-sm text-ink-secondary">No bank supports {currency} yet.</p>
      )}
      {!link && banks && banks.length > 0 && (
        <ul className="divide-y divide-line">
          {banks.map((bank) => (
            <li key={bank.id} className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-ink">
                {bank.name}
                {bank.isDemo && <span className="block text-xs text-amber-text">Made-up data for testing</span>}
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void connect(bank)}
                aria-label={`Connect ${bank.name}`}
                className={BUTTON}
              >
                Connect
              </button>
            </li>
          ))}
        </ul>
      )}
      {wrongCurrency && (
        <p className="text-sm text-amber-text">
          This bank uses {link.currency}, but PAUSE is set to {currency}. Change your currency in Settings, or unlink it.
        </p>
      )}
      {found !== null && !error && (
        <p role="status" className="text-xs text-ink-secondary">
          {found === 0
            ? 'No new payments found this month.'
            : `Found ${found} ${found === 1 ? 'payment' : 'payments'} that ${found === 1 ? 'is' : 'are'} not in your Ledger.`}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-crimson-text">
          {error}
        </p>
      )}
    </div>
  );
}
