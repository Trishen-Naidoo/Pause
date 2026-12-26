import { Router } from 'express';
import { sortInstitutions, type BankInstitution, type BankTransaction } from '../shared/bank.ts';
import { DEMO_INSTITUTIONS, getDemoTransactions } from '../shared/demoBank.ts';
import type { CurrencyCode } from '../shared/types.ts';

export interface BankTransactionQuery {
  uid: string;
  institutionId: string;
  currency: CurrencyCode;
  /** YYYY-MM-DD */
  since: string;
}

/** One source of bank data. A licensed provider can replace the demo without changing the app. */
export interface BankProvider {
  institutions: BankInstitution[];
  getTransactions: (query: BankTransactionQuery) => Promise<BankTransaction[]>;
}

export function createDemoBankProvider(): BankProvider {
  return {
    institutions: DEMO_INSTITUTIONS,
    getTransactions: async ({ institutionId, currency, since }) =>
      getDemoTransactions(institutionId, currency, since, new Date().toISOString().slice(0, 10)),
  };
}

export function createBankProvider(env: NodeJS.ProcessEnv): BankProvider | null {
  return env.BANK_PROVIDER === 'demo' ? createDemoBankProvider() : null;
}

function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** Bank routes. They must be mounted behind the sign-in check and a JSON body parser. */
export function createBankRouter(provider: BankProvider | null): Router {
  const router = Router();

  router.use((_req, res, next) => {
    if (provider) next();
    else res.status(503).json({ error: 'Bank linking is not set up yet.' });
  });

  router.post('/institutions', (_req, res) => {
    res.json({ institutions: sortInstitutions(provider?.institutions ?? []) });
  });

  router.post('/transactions', async (req, res) => {
    const { institutionId, currency, since } = (req.body ?? {}) as Record<string, unknown>;
    const bank = provider?.institutions.find((item) => item.id === institutionId);
    const accountCurrency = bank?.currencies.find((code) => code === currency);
    if (!provider || !bank || !accountCurrency || !isRealDate(since)) {
      res.status(400).json({ error: 'This bank, currency or date is not supported.' });
      return;
    }
    try {
      const transactions = await provider.getTransactions({
        uid: String(res.locals.uid),
        institutionId: bank.id,
        currency: accountCurrency,
        since,
      });
      res.json({ transactions });
    } catch (err) {
      console.error('Bank provider failed:', err instanceof Error ? err.name : 'unknown');
      res.status(502).json({ error: 'Your bank did not respond. Please try again later.' });
    }
  });

  return router;
}
