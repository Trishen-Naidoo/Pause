import { useNavigation } from '@react-navigation/native';
import { ArrowDownRight, ArrowUpRight, PiggyBank, ShieldCheck, Wallet, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatMoney, getEffectiveSplitPcts } from '../../../../shared/finance.ts';
import { Row, Txt } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../theme/ThemeContext';

interface BalanceTileProps {
  title: string;
  value: string;
  note: string;
  icon: LucideIcon;
  background: string;
  border: string;
  text: string;
  noteColor: string;
  onPress?: () => void;
}

function BalanceTile({
  title,
  value,
  note,
  icon: Icon,
  background,
  border,
  text,
  noteColor,
  onPress,
}: BalanceTileProps) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: background, borderColor: border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Row style={{ alignItems: 'flex-start' }}>
        <Txt size={13} weight="medium" color={noteColor} style={{ flex: 1 }}>
          {title}
        </Txt>
        <Icon size={16} color={noteColor} />
      </Row>
      <View>
        <Txt size={22} weight="display" color={text} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Txt>
        <Txt size={12} color={noteColor}>
          {note}
        </Txt>
      </View>
    </Pressable>
  );
}

function getExpenseNote(alerts: number, subscriptions: number, money: (n: number) => string): string {
  if (alerts > 0) return `${alerts} budget alert${alerts === 1 ? '' : 's'}`;
  return subscriptions > 0 ? `${money(subscriptions)} in subscriptions` : 'Within your plan';
}

function getIncomeNote(income: number, expected: number, money: (n: number) => string): string {
  if (income <= 0) return 'None logged yet';
  return expected > 0 ? `${money(expected)} still expected` : 'All received';
}

export function Balances() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const navigation = useNavigation();
  const pcts = getEffectiveSplitPcts(state.budget);
  const money = (n: number) => formatMoney(n, state.currency);
  const expected = finances.monthlyIncome - finances.txMonthlyIncome;
  const plain = {
    background: colors.surface,
    border: colors.line,
    text: colors.ink,
    noteColor: colors.inkSecondary,
  };

  return (
    <View style={{ gap: 12 }}>
      <BalanceTile
        title="Personal spending balance"
        value={money(finances.personalBalance)}
        note={`${pcts.personalPct}% of income, minus expenses`}
        icon={Wallet}
        background={colors.navy}
        border={colors.navy}
        text={finances.personalBalance < 0 ? '#fca5a5' : colors.navyText}
        noteColor={colors.navyMuted}
      />
      <View style={styles.pair}>
        <BalanceTile
          title="Savings"
          value={money(finances.savingsBalance)}
          note={`${pcts.savingsPct}% of income`}
          icon={PiggyBank}
          background={colors.emeraldSoft}
          border={colors.emerald}
          text={colors.emeraldText}
          noteColor={colors.emeraldText}
          onPress={() => navigation.navigate('More', { screen: 'Goals', initial: false })}
        />
        <BalanceTile
          title="Emergency fund"
          value={money(finances.emergencyBalance)}
          note={`${pcts.emergencyPct}% of income`}
          icon={ShieldCheck}
          background={colors.amberSoft}
          border={colors.amber}
          text={colors.amberText}
          noteColor={colors.amberText}
          onPress={() => navigation.navigate('More', { screen: 'Budget', initial: false })}
        />
      </View>
      <View style={styles.pair}>
        <BalanceTile
          title="Income this month"
          value={money(finances.monthlyIncome)}
          note={getIncomeNote(finances.monthlyIncome, expected, money)}
          icon={ArrowUpRight}
          {...plain}
        />
        <BalanceTile
          title="Expenses this month"
          value={money(finances.monthlyExpenses)}
          note={getExpenseNote(finances.overBudgetWarnings.length, finances.monthlySubscriptionsTotal, money)}
          icon={ArrowDownRight}
          {...plain}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 12 },
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: 116,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    justifyContent: 'space-between',
  },
});
