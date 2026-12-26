import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { memo, useMemo, useState } from 'react';
import { Alert, FlatList, Platform, StyleSheet, View } from 'react-native';
import {
  computeAllocationSplitForTransaction,
  formatMoney,
  formatShortDate,
  getTodayISO,
  hasCustomTransactionSplit,
} from '../../../shared/finance.ts';
import {
  TRANSACTION_CATEGORIES,
  type BudgetPlan,
  type CurrencyCode,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
} from '../../../shared/types.ts';
import { ACCOUNT_LABELS } from '../components/AccountPicker';
import { Segmented, Select, TextField, toISODate, toOptions, type Option } from '../components/form';
import { useTransactionSheet } from '../components/TransactionSheet';
import { Button, IconButton, PageTitle, Row, Txt } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';

type TypeFilter = 'all' | TransactionType;
type CategoryFilter = 'all' | TransactionCategory;
type DateFilter = 'all' | 'month' | '30d';

const TYPE_OPTIONS: Option<TypeFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expenses' },
];
const CATEGORY_OPTIONS: Option<CategoryFilter>[] = [
  { value: 'all', label: 'All categories' },
  ...toOptions(TRANSACTION_CATEGORIES),
];
const DATE_OPTIONS: Option<DateFilter>[] = [
  { value: 'all', label: 'All dates' },
  { value: 'month', label: 'This month' },
  { value: '30d', label: 'Last 30 days' },
];

interface Filters {
  search: string;
  type: TypeFilter;
  category: CategoryFilter;
  date: DateFilter;
}

function getEarliestDate(filter: DateFilter): string {
  if (filter === 'all') return '';
  if (filter === 'month') return `${getTodayISO().slice(0, 7)}-01`;
  const start = new Date();
  start.setDate(start.getDate() - 30);
  return toISODate(start);
}

function filterTransactions(transactions: Transaction[], filters: Filters): Transaction[] {
  const query = filters.search.trim().toLowerCase();
  const earliest = getEarliestDate(filters.date);
  const month = getTodayISO().slice(0, 7);
  return transactions
    .filter(
      (tx) =>
        (filters.type === 'all' || tx.type === filters.type) &&
        (filters.category === 'all' || tx.category === filters.category) &&
        tx.date >= earliest &&
        (filters.date !== 'month' || tx.date.startsWith(month)) &&
        (tx.description.toLowerCase().includes(query) || tx.category.toLowerCase().includes(query))
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

function sumOf(transactions: Transaction[], type: TransactionType): number {
  return transactions.filter((tx) => tx.type === type).reduce((sum, tx) => sum + tx.amount, 0);
}

function describeAccounts(tx: Transaction, budget: BudgetPlan, currency: CurrencyCode): string {
  if (tx.type === 'expense') return `Debited from ${ACCOUNT_LABELS[tx.debitAccount ?? 'personal']}`;
  if (tx.skipAllocation) return `No split · 100% to ${ACCOUNT_LABELS[tx.targetAccount ?? 'personal']}`;
  const split = computeAllocationSplitForTransaction(tx, budget);
  const money = (n: number) => formatMoney(n, currency);
  const label = hasCustomTransactionSplit(tx) ? 'Custom split' : 'Split';
  return `${label}: Savings ${money(split.savings)} · Personal ${money(split.personal)} · Emergency ${money(split.emergency)}`;
}

function confirmDelete(tx: Transaction, onConfirm: () => void): void {
  // Alert has no browser version, which only the development preview uses.
  if (Platform.OS === 'web') {
    onConfirm();
    return;
  }
  Alert.alert('Delete this transaction?', tx.description, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

interface TransactionRowProps {
  tx: Transaction;
  budget: BudgetPlan;
  currency: CurrencyCode;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
}

const TransactionRow = memo(function TransactionRow({ tx, budget, currency, onEdit, onDelete }: TransactionRowProps) {
  const { colors } = useTheme();
  const isIncome = tx.type === 'income';
  return (
    <View style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Row style={{ alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Txt size={15} weight="medium">
            {tx.description}
          </Txt>
          <Txt size={12} muted>
            {formatShortDate(tx.date)} · {tx.category} · {tx.paymentMethod}
          </Txt>
        </View>
        <Txt size={15} weight="semibold" color={isIncome ? colors.emerald : colors.ink}>
          {isIncome ? '+' : '-'}
          {formatMoney(tx.amount, currency)}
        </Txt>
      </Row>
      <Row>
        <Txt size={12} muted style={{ flex: 1 }}>
          {describeAccounts(tx, budget, currency)}
        </Txt>
        <IconButton icon={Pencil} label={`Edit ${tx.description}`} onPress={() => onEdit(tx)} />
        <IconButton
          icon={Trash2}
          label={`Delete ${tx.description}`}
          onPress={() => confirmDelete(tx, () => onDelete(tx.id))}
        />
      </Row>
    </View>
  );
});

export function LedgerScreen() {
  const { colors } = useTheme();
  const { state, deleteTransaction } = useApp();
  const openTransaction = useTransactionSheet();
  const [filters, setFilters] = useState<Filters>({ search: '', type: 'all', category: 'all', date: 'all' });
  const filtered = useMemo(() => filterTransactions(state.transactions, filters), [state.transactions, filters]);
  const update = (changes: Partial<Filters>) => setFilters((prev) => ({ ...prev, ...changes }));

  const header = (
    <View style={{ gap: 14, marginBottom: 4 }}>
      <PageTitle title="Transactions" subtitle="Your income and expenses in one place." />
      <Row>
        <Button
          label="Add income"
          tone="outline"
          onPress={() => openTransaction({ type: 'income' })}
          style={{ flex: 1 }}
        />
        <Button
          label="Add expense"
          icon={Plus}
          onPress={() => openTransaction({ type: 'expense' })}
          style={{ flex: 1 }}
        />
      </Row>
      <TextField
        label="Search transactions"
        hideLabel
        value={filters.search}
        onChangeText={(search) => update({ search })}
        placeholder="Search description or category"
        returnKeyType="search"
        autoCorrect={false}
      />
      <Segmented
        label="Filter by type"
        value={filters.type}
        options={TYPE_OPTIONS}
        onChange={(type) => update({ type })}
      />
      <Row>
        <Select
          label="Filter by category"
          hideLabel
          value={filters.category}
          options={CATEGORY_OPTIONS}
          onChange={(category) => update({ category })}
          style={{ flex: 1 }}
        />
        <Select
          label="Filter by date"
          hideLabel
          value={filters.date}
          options={DATE_OPTIONS}
          onChange={(date) => update({ date })}
          style={{ flex: 1 }}
        />
      </Row>
      <Row style={{ flexWrap: 'wrap', columnGap: 16 }}>
        <Txt size={13} color={colors.inkSecondary}>
          {filtered.length} {filtered.length === 1 ? 'transaction' : 'transactions'}
        </Txt>
        <Txt size={13} weight="medium" color={colors.emeraldText}>
          In +{formatMoney(sumOf(filtered, 'income'), state.currency)}
        </Txt>
        <Txt size={13} weight="medium">
          Out -{formatMoney(sumOf(filtered, 'expense'), state.currency)}
        </Txt>
      </Row>
    </View>
  );

  return (
    <FlatList
      data={filtered}
      keyExtractor={(tx) => tx.id}
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Txt size={16} weight="medium">
            No matching transactions
          </Txt>
          <Txt color={colors.inkSecondary} style={{ textAlign: 'center' }}>
            Clear your filters, or add an income or expense.
          </Txt>
        </View>
      }
      renderItem={({ item }) => (
        <TransactionRow
          tx={item}
          budget={state.budget}
          currency={state.currency}
          onEdit={(tx) => openTransaction({ edit: tx })}
          onDelete={deleteTransaction}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10, paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  item: { borderRadius: 14, borderWidth: 1, paddingLeft: 16, paddingRight: 8, paddingTop: 12, paddingBottom: 2 },
  empty: { alignItems: 'center', gap: 4, paddingVertical: 48 },
});
