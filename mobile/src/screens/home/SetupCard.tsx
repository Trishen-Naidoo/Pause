import { useState } from 'react';
import { parseAmount } from '../../../../shared/amount.ts';
import { AmountField } from '../../components/form';
import { Button, Card, SectionHeading } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../theme/ThemeContext';

/** Asks a new user for their balances and income. Hidden once there is anything to show. */
export function SetupCard() {
  const { colors } = useTheme();
  const { state, finances, quickSetup } = useApp();
  const [balance, setBalance] = useState('');
  const [savings, setSavings] = useState('');
  const [income, setIncome] = useState('');

  const isNew =
    state.budget.startingBalance === 0 &&
    state.budget.startingSavings === 0 &&
    finances.plannedIncome === 0 &&
    state.transactions.length === 0;
  if (!isNew) return null;

  const hasNumber = [balance, savings, income].some((text) => parseAmount(text) > 0);
  return (
    <Card border={colors.emerald}>
      <SectionHeading
        title="Welcome to Pause"
        subtitle="Enter your numbers to see how much you can safely spend each day."
      />
      <AmountField label={`Spending account (${state.currency})`} value={balance} onChangeText={setBalance} />
      <AmountField label={`Savings account (${state.currency})`} value={savings} onChangeText={setSavings} />
      <AmountField label={`Monthly income (${state.currency})`} value={income} onChangeText={setIncome} />
      <Button
        label="Save numbers"
        disabled={!hasNumber}
        onPress={() => quickSetup(parseAmount(balance), parseAmount(savings), parseAmount(income))}
      />
    </Card>
  );
}
