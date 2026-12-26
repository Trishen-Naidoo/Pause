import type { BankInstitution, BankTransaction } from '../../../shared/bank.ts';
import { sortInstitutions } from '../../../shared/bank.ts';
import { DEMO_INSTITUTIONS, getDemoTransactions } from '../../../shared/demoBank.ts';
import { getTodayISO } from '../../../shared/finance.ts';
import type { CurrencyCode } from '../../../shared/types.ts';
import { postApi } from './api';
import { readDevice, writeDevice } from './deviceStore';

/** The bank a user chose on this phone. It holds no account or card details. */
export interface BankLink {
  institution: BankInstitution;
  currency: CurrencyCode;
  /** The first day to read, as YYYY-MM-DD. */
  since: string;
  /** Payments the user chose not to add. */
  dismissedIds: string[];
}

const linkKey = (uid: string): string => `pause-bank-link-${uid}`;

export const readBankLink = (uid: string): Promise<BankLink | null> => readDevice<BankLink>(linkKey(uid));

export const writeBankLink = (uid: string, link: BankLink | null): Promise<void> => writeDevice(linkKey(uid), link);

/** Stops offering these payments. Reads the saved link first, so earlier choices are never lost. */
export async function dismissBankPayments(uid: string, ids: string[]): Promise<void> {
  const link = await readBankLink(uid);
  if (!link || ids.length === 0) return;
  await writeBankLink(uid, { ...link, dismissedIds: [...new Set([...link.dismissedIds, ...ids])] });
}

/** The development preview has no sign-in, so it reads the demo data directly. */
export async function loadInstitutions(isPreview: boolean): Promise<BankInstitution[]> {
  if (isPreview) return sortInstitutions(DEMO_INSTITUTIONS);
  const data = await postApi<{ institutions?: BankInstitution[] }>('/api/bank/institutions', {});
  return Array.isArray(data.institutions) ? data.institutions : [];
}

export async function loadBankTransactions(link: BankLink, isPreview: boolean): Promise<BankTransaction[]> {
  const { institution, currency, since } = link;
  if (isPreview) return getDemoTransactions(institution.id, currency, since, getTodayISO());
  const data = await postApi<{ transactions?: BankTransaction[] }>('/api/bank/transactions', {
    institutionId: institution.id,
    currency,
    since,
  });
  return Array.isArray(data.transactions) ? data.transactions : [];
}
