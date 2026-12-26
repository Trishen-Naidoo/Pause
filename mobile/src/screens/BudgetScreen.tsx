import Slider from '@react-native-community/slider';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { createId } from '../../../shared/actions.ts';
import { parseAmount } from '../../../shared/amount.ts';
import {
  computeAllocationSplitForTransaction,
  formatMoney,
  formatShortDate,
  getEffectiveSplitPcts,
  hasCustomTransactionSplit,
} from '../../../shared/finance.ts';
import type { AllowanceRolloverMode, BudgetPlan, IncomeSource, Transaction } from '../../../shared/types.ts';
import { ACCOUNT_LABELS } from '../components/AccountPicker';
import { DonutChart } from '../components/DonutChart';
import { AmountField, NumberField, Segmented, Select, TextField, type Option } from '../components/form';
import {
  Button,
  Card,
  Divider,
  EmptyNote,
  ErrorText,
  IconButton,
  PageTitle,
  Row,
  Screen,
  SectionHeading,
  Stat,
  Txt,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';

type PctKey = 'savingsPct' | 'personalPct' | 'emergencyPct';

const ROLLOVER_OPTIONS: Option<AllowanceRolloverMode>[] = [
  { value: 'carry_forward', label: 'Carry forward' },
  { value: 'sweep_to_savings', label: 'Save unused' },
];
const FREQUENCY_OPTIONS: Option<IncomeSource['frequency']>[] = [
  { value: 'monthly', label: 'Regular monthly' },
  { value: 'irregular', label: 'Irregular / freelance' },
];

function StartingBalances() {
  const { state, finances, changeBudget } = useApp();
  const { budget, currency } = state;
  return (
    <Card>
      <SectionHeading title="Starting balances" subtitle="What you had before you began using Pause" />
      <NumberField
        label={`Spending account (${currency})`}
        hint={`Personal balance now: ${formatMoney(finances.personalBalance, currency)}`}
        value={budget.startingBalance}
        onChange={(startingBalance) => changeBudget({ ...budget, startingBalance })}
      />
      <NumberField
        label={`Savings account (${currency})`}
        hint={`Savings balance now: ${formatMoney(finances.savingsBalance, currency)}`}
        value={budget.startingSavings}
        onChange={(startingSavings) => changeBudget({ ...budget, startingSavings })}
      />
      <NumberField
        label={`Planned monthly income (${currency})`}
        hint="Used for your budget and daily allowance. Balances only change when you log income."
        value={budget.monthlyIncome}
        onChange={(monthlyIncome) => changeBudget({ ...budget, monthlyIncome })}
      />
    </Card>
  );
}

function OverBudgetWarnings() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const money = (n: number) => formatMoney(n, state.currency);
  if (finances.overBudgetWarnings.length === 0) return null;
  return (
    <Card background={colors.crimsonSoft} border={colors.crimson}>
      {finances.overBudgetWarnings.map((warning) => (
        <Row key={warning.bucket} style={{ alignItems: 'flex-start' }}>
          <AlertTriangle size={18} color={colors.crimsonText} />
          <View style={{ flex: 1 }}>
            <Txt weight="semibold" color={colors.crimsonText}>
              {warning.bucket} is over budget by {money(warning.overBy)}
            </Txt>
            <Txt size={13} color={colors.crimsonText}>
              Spent {money(warning.actual)} of {money(warning.planned)}. Try pausing non-urgent spending this week.
            </Txt>
          </View>
        </Row>
      ))}
    </Card>
  );
}

interface AllocationRowProps {
  label: string;
  color: string;
  pct: number;
  amount: number;
  onChangePct: (pct: number) => void;
}

function AllocationRow({ label, color, pct, amount, onChangePct }: AllocationRowProps) {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const canSetAmount = finances.allocationIncome > 0;
  return (
    <View style={{ gap: 6 }}>
      <Row>
        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
        <Txt weight="medium" style={{ flex: 1 }}>
          {label}
        </Txt>
      </Row>
      <Row style={{ alignItems: 'flex-start' }}>
        <NumberField label={`${label} %`} value={pct} onChange={onChangePct} style={{ flex: 2 }} />
        <NumberField
          label={`Amount (${state.currency})`}
          value={amount}
          onChange={(next) => {
            if (canSetAmount) onChangePct((next / finances.allocationIncome) * 100);
          }}
          style={{ flex: 3 }}
        />
      </Row>
      <Slider
        accessibilityLabel={`${label} percentage`}
        minimumValue={0}
        maximumValue={100}
        step={1}
        value={pct}
        onValueChange={onChangePct}
        minimumTrackTintColor={color}
        maximumTrackTintColor={colors.line}
        thumbTintColor={color}
        style={{ height: 40 }}
      />
    </View>
  );
}

function describeIncome(monthly: string, received: number, expected: number, money: (n: number) => string): string {
  if (received > 0 && expected > 0) {
    return `Based on ${monthly} (${money(received)} received + ${money(expected)} expected)`;
  }
  return received > 0 ? `Based on ${monthly} received this month` : `Based on ${monthly} monthly income`;
}

function Allocation() {
  const { colors } = useTheme();
  const { state, finances, changeBudget } = useApp();
  const { budget, currency } = state;
  const pcts = getEffectiveSplitPcts(budget);
  const total = pcts.savingsPct + pcts.personalPct + pcts.emergencyPct;
  const money = (n: number) => formatMoney(n, currency);
  const left = finances.budgetAmounts.personal - finances.actualPersonal;

  const setPct = (key: PctKey) => (value: number) => {
    const next: BudgetPlan = {
      ...budget,
      savingsPct: pcts.savingsPct,
      personalPct: pcts.personalPct,
      emergencyPct: pcts.emergencyPct,
      essentialsPct: 0,
      [key]: Math.min(100, Math.max(0, Math.round(value))),
    };
    changeBudget(next);
  };

  return (
    <Card>
      <SectionHeading
        title="How your income is split"
        subtitle={describeIncome(
          money(finances.monthlyIncome),
          finances.txMonthlyIncome,
          finances.monthlyIncome - finances.txMonthlyIncome,
          money
        )}
      />
      <Txt size={13} weight="semibold" color={total === 100 ? colors.emeraldText : colors.amberText}>
        Total: {total}% {total === 100 ? '(Balanced)' : '(Adjust to 100%)'}
      </Txt>
      <AllocationRow
        label="Savings"
        color={colors.emerald}
        pct={pcts.savingsPct}
        amount={finances.budgetAmounts.savings}
        onChangePct={setPct('savingsPct')}
      />
      <AllocationRow
        label="Personal spending"
        color={colors.personal}
        pct={pcts.personalPct}
        amount={finances.budgetAmounts.personal}
        onChangePct={setPct('personalPct')}
      />
      <Txt size={13} color={left < 0 ? colors.crimsonText : colors.inkSecondary}>
        Spent {money(finances.actualPersonal)}. {left < 0 ? `Over by ${money(-left)}.` : `${money(left)} left.`}
      </Txt>
      <AllocationRow
        label="Emergency funds"
        color={colors.amber}
        pct={pcts.emergencyPct}
        amount={finances.budgetAmounts.emergency}
        onChangePct={setPct('emergencyPct')}
      />
      <Divider />
      <SectionHeading title="Unused daily allowance" subtitle="What happens when you spend less than your limit" />
      <Segmented
        label="Unused daily allowance"
        value={budget.allowanceRollover}
        options={ROLLOVER_OPTIONS}
        onChange={(allowanceRollover) => changeBudget({ ...budget, allowanceRollover })}
      />
    </Card>
  );
}

function VisualSplit() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const slices = [
    { name: 'Savings', value: finances.budgetAmounts.savings, color: colors.emerald },
    { name: 'Personal spending', value: finances.budgetAmounts.personal, color: colors.personal },
    { name: 'Emergency funds', value: finances.budgetAmounts.emergency, color: colors.amber },
  ].filter((slice) => slice.value > 0);
  return (
    <Card>
      <SectionHeading title="Visual split" />
      {slices.length === 0 ? (
        <EmptyNote>Add planned income, or log some income, to see your split.</EmptyNote>
      ) : (
        <DonutChart slices={slices} currency={state.currency} />
      )}
    </Card>
  );
}

function IncomeSources() {
  const { colors } = useTheme();
  const { state, changeBudget } = useApp();
  const { budget, currency } = state;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<IncomeSource['frequency']>('irregular');
  const [error, setError] = useState<string | null>(null);

  function handleAdd() {
    const value = Math.round(parseAmount(amount));
    if (!name.trim() || !Number.isFinite(value) || value <= 0) {
      setError('Enter a source name and an amount greater than zero.');
      return;
    }
    setError(null);
    const source: IncomeSource = { id: createId('inc'), name: name.trim().slice(0, 60), amount: value, frequency };
    changeBudget({
      ...budget,
      incomeSources: [...budget.incomeSources, source],
      monthlyIncome: budget.monthlyIncome + value,
    });
    setName('');
    setAmount('');
  }

  function handleRemove(source: IncomeSource) {
    changeBudget({
      ...budget,
      incomeSources: budget.incomeSources.filter((s) => s.id !== source.id),
      monthlyIncome: Math.max(0, budget.monthlyIncome - source.amount),
    });
  }

  return (
    <Card>
      <SectionHeading title="Income sources" subtitle="Salaries, stipends and freelance work" />
      {budget.incomeSources.map((source) => (
        <Row key={source.id}>
          <View style={{ flex: 1 }}>
            <Txt weight="medium">{source.name}</Txt>
            <Txt size={12} muted>
              {FREQUENCY_OPTIONS.find((o) => o.value === source.frequency)?.label}
            </Txt>
          </View>
          <Txt weight="semibold" color={colors.emerald}>
            {formatMoney(source.amount, currency)}
          </Txt>
          <IconButton icon={Trash2} label={`Remove ${source.name}`} onPress={() => handleRemove(source)} />
        </Row>
      ))}
      <Row style={{ alignItems: 'flex-start' }}>
        <TextField
          label="Source"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Tutoring"
          maxLength={60}
          style={{ flex: 3 }}
        />
        <AmountField label={`Amount (${currency})`} value={amount} onChangeText={setAmount} style={{ flex: 2 }} />
      </Row>
      <Select label="How often" value={frequency} options={FREQUENCY_OPTIONS} onChange={setFrequency} />
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Add source" icon={Plus} tone="dark" onPress={handleAdd} />
    </Card>
  );
}

function getTransactionPcts(tx: Transaction, budget: BudgetPlan) {
  if (tx.skipAllocation) {
    const target = tx.targetAccount ?? 'personal';
    const pct = (account: typeof target) => (account === target ? 100 : 0);
    return { savings: pct('savings'), personal: pct('personal'), emergency: pct('emergency') };
  }
  if (hasCustomTransactionSplit(tx)) {
    return {
      savings: tx.customSavingsPct ?? 0,
      personal: tx.customPersonalPct ?? 0,
      emergency: tx.customEmergencyPct ?? 0,
    };
  }
  const pcts = getEffectiveSplitPcts(budget);
  return { savings: pcts.savingsPct, personal: pcts.personalPct, emergency: pcts.emergencyPct };
}

function describeSplit(tx: Transaction): string {
  if (tx.skipAllocation) return ` · No split (${ACCOUNT_LABELS[tx.targetAccount ?? 'personal']})`;
  return hasCustomTransactionSplit(tx) ? ' · Custom split' : '';
}

function IncomeBreakdown() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const money = (n: number) => formatMoney(n, state.currency);
  const incomes = finances.monthTransactions
    .filter((tx) => tx.type === 'income')
    .sort((a, b) => b.date.localeCompare(a.date));
  if (incomes.length === 0) return null;
  return (
    <Card>
      <SectionHeading title="Income this month" subtitle={`${money(finances.txMonthlyIncome)} received`} />
      {incomes.map((tx) => {
        const split = computeAllocationSplitForTransaction(tx, state.budget);
        const pcts = getTransactionPcts(tx, state.budget);
        return (
          <View key={tx.id} style={[styles.income, { borderTopColor: colors.line }]}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Txt weight="medium">{tx.description}</Txt>
                <Txt size={12} muted>
                  {formatShortDate(tx.date)} · {tx.category}
                  {describeSplit(tx)}
                </Txt>
              </View>
              <Txt weight="semibold" color={colors.emerald}>
                +{money(tx.amount)}
              </Txt>
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <Stat label={`Savings (${pcts.savings}%)`} value={money(split.savings)} />
              <Stat label={`Personal (${pcts.personal}%)`} value={money(split.personal)} />
              <Stat label={`Emergency (${pcts.emergency}%)`} value={money(split.emergency)} />
            </Row>
          </View>
        );
      })}
    </Card>
  );
}

export function BudgetScreen() {
  return (
    <Screen>
      <PageTitle title="Budget planner" subtitle="Set your balances and decide where your income goes." />
      <StartingBalances />
      <OverBudgetWarnings />
      <Allocation />
      <VisualSplit />
      <IncomeSources />
      <IncomeBreakdown />
    </Screen>
  );
}

const styles = StyleSheet.create({
  income: { gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
