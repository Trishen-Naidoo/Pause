import { useNavigation } from '@react-navigation/native';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { createId } from '../../../shared/actions.ts';
import { parseAmount } from '../../../shared/amount.ts';
import { getTodayISO, hasCustomTransactionSplit } from '../../../shared/finance.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type BudgetPlan,
  type DebitAccount,
  type PaymentMethod,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
} from '../../../shared/types.ts';
import { useApp } from '../context/AppContext';
import { AccountPicker } from './AccountPicker';
import { AmountField, DateField, Segmented, Select, TextField, toOptions, type Option } from './form';
import {
  createDefaultSplit,
  getSplitError,
  IncomeSplitFields,
  readSplitPcts,
  type IncomeSplit,
} from './IncomeSplitFields';
import { Sheet } from './Sheet';
import { Button, ErrorText, Row, TextLink } from './ui';

interface Form {
  type: TransactionType;
  category: TransactionCategory;
  amount: string;
  description: string;
  date: string;
  paymentMethod: PaymentMethod;
  debitAccount: DebitAccount;
  split: IncomeSplit;
}

type Request = { type: TransactionType } | { edit: Transaction };
type OpenTransaction = (request: Request) => void;

const TYPES: Option<TransactionType>[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
];

const defaultCategory = (type: TransactionType): TransactionCategory => (type === 'income' ? 'Salary' : 'Food');

function createForm(request: Request, budget: BudgetPlan): Form {
  const split = createDefaultSplit(budget);
  if (!('edit' in request)) {
    return {
      type: request.type,
      category: defaultCategory(request.type),
      amount: '',
      description: '',
      date: getTodayISO(),
      paymentMethod: 'Card',
      debitAccount: 'personal',
      split,
    };
  }
  const tx = request.edit;
  const isCustom = hasCustomTransactionSplit(tx);
  return {
    type: tx.type,
    category: tx.category,
    amount: String(tx.amount),
    description: tx.description,
    date: tx.date,
    paymentMethod: tx.paymentMethod,
    debitAccount: tx.debitAccount ?? 'personal',
    split: {
      ...split,
      mode: tx.type === 'income' && tx.skipAllocation ? 'none' : isCustom ? 'custom' : 'auto',
      target: tx.targetAccount ?? 'personal',
      ...(isCustom
        ? {
            savings: String(tx.customSavingsPct ?? 0),
            personal: String(tx.customPersonalPct ?? 0),
            emergency: String(tx.customEmergencyPct ?? 0),
          }
        : {}),
    },
  };
}

function getFormError(form: Form): string | null {
  const amount = parseAmount(form.amount);
  if (!form.description.trim()) return 'Enter a short description.';
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter an amount greater than zero.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return 'Choose a valid date.';
  return form.type === 'income' ? getSplitError(form.split) : null;
}

function getAccountFields(form: Form): Partial<Transaction> {
  if (form.type === 'expense') return { debitAccount: form.debitAccount };
  if (form.split.mode === 'none') return { skipAllocation: true, targetAccount: form.split.target };
  if (form.split.mode === 'auto') return {};
  const pcts = readSplitPcts(form.split);
  return {
    customSavingsPct: pcts.savings,
    customPersonalPct: pcts.personal,
    customEmergencyPct: pcts.emergency,
  };
}

function toTransaction(form: Form, existing: Transaction | null): Transaction {
  return {
    id: existing?.id ?? createId('tx'),
    type: form.type,
    category: form.category,
    amount: Math.round(parseAmount(form.amount) * 100) / 100,
    description: form.description.trim().slice(0, 160),
    date: form.date,
    paymentMethod: form.paymentMethod,
    ...getAccountFields(form),
    createdAt: existing?.createdAt ?? Date.now(),
  };
}

function TransactionForm({ request, onClose }: { request: Request; onClose: () => void }) {
  const { state, saveTransaction } = useApp();
  const navigation = useNavigation();
  const existing = 'edit' in request ? request.edit : null;
  const [form, setForm] = useState(() => createForm(request, state.budget));
  const [error, setError] = useState<string | null>(null);

  const update = (changes: Partial<Form>) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setError(null);
  };

  function handleSave() {
    const problem = getFormError(form);
    if (problem) {
      setError(problem);
      return;
    }
    saveTransaction(toTransaction(form, existing), existing !== null);
    onClose();
  }

  const amount = parseAmount(form.amount);
  return (
    <>
      <Segmented
        label="Transaction type"
        value={form.type}
        options={TYPES}
        onChange={(type) => update({ type, category: defaultCategory(type) })}
      />
      <Row style={{ alignItems: 'flex-start' }}>
        <AmountField
          label={`Amount (${state.currency})`}
          value={form.amount}
          onChangeText={(text) => update({ amount: text })}
          style={{ flex: 1 }}
        />
        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} style={{ flex: 1 }} />
      </Row>
      <TextField
        label="Description"
        value={form.description}
        onChangeText={(description) => update({ description })}
        placeholder="e.g. Weekly groceries"
        maxLength={160}
      />
      <Row style={{ alignItems: 'flex-start' }}>
        <Select
          label="Category"
          value={form.category}
          options={toOptions(form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)}
          onChange={(category) => update({ category })}
          style={{ flex: 1 }}
        />
        <Select
          label="Payment method"
          value={form.paymentMethod}
          options={toOptions(PAYMENT_METHODS)}
          onChange={(paymentMethod) => update({ paymentMethod })}
          style={{ flex: 1 }}
        />
      </Row>
      {form.type === 'expense' ? (
        <AccountPicker
          label="Debit from account"
          value={form.debitAccount}
          onChange={(debitAccount) => update({ debitAccount })}
        />
      ) : (
        <IncomeSplitFields
          amount={Number.isFinite(amount) ? amount : 0}
          split={form.split}
          onChange={(split) => update({ split })}
        />
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <Row>
        <Button label="Cancel" tone="outline" onPress={onClose} style={{ flex: 1 }} />
        <Button label={existing ? 'Save changes' : 'Save'} onPress={handleSave} style={{ flex: 1 }} />
      </Row>
      <Row style={{ justifyContent: 'center' }}>
        <TextLink
          label="Not sure? Ask the AI coach"
          onPress={() => {
            onClose();
            navigation.navigate('Coach');
          }}
        />
      </Row>
    </>
  );
}

const TransactionContext = createContext<OpenTransaction | null>(null);

export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const open = useCallback<OpenTransaction>((next) => setRequest(next), []);
  const close = useCallback(() => setRequest(null), []);
  const title = useMemo(
    () => (request && 'edit' in request ? 'Edit transaction' : 'Add transaction'),
    [request]
  );
  return (
    <TransactionContext.Provider value={open}>
      {children}
      <Sheet title={title} visible={request !== null} onClose={close}>
        {request && <TransactionForm request={request} onClose={close} />}
      </Sheet>
    </TransactionContext.Provider>
  );
}

export function useTransactionSheet(): OpenTransaction {
  const value = useContext(TransactionContext);
  if (!value) throw new Error('useTransactionSheet must be used inside TransactionSheetProvider.');
  return value;
}
