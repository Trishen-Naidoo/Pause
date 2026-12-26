import { useNavigation } from '@react-navigation/native';
import { Flame, Plus, Trophy } from 'lucide-react-native';
import { View } from 'react-native';
import { computeGoalSchedule, formatMoney, formatShortDate } from '../../../shared/finance.ts';
import { Challenges } from '../components/Challenges';
import { MonthlyChart } from '../components/MonthlyChart';
import { useTransactionSheet } from '../components/TransactionSheet';
import { Button, Card, EmptyNote, ProgressBar, Row, Screen, SectionHeading, TextLink, Txt } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { Balances } from './home/Balances';
import { DailyAllowance } from './home/DailyAllowance';
import { Insights } from './home/Insights';
import { SetupCard } from './home/SetupCard';

const MAX_CATEGORIES = 5;
const MAX_GOALS = 3;
const MAX_RECENT = 5;

function TopCategories() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const navigation = useNavigation();
  return (
    <Card>
      <SectionHeading
        title="Top categories"
        subtitle="This month's spending"
        action={<TextLink label="View all" onPress={() => navigation.navigate('Ledger')} />}
      />
      {finances.categoryTotals.length === 0 && <EmptyNote>No expenses logged this month yet.</EmptyNote>}
      {finances.categoryTotals.slice(0, MAX_CATEGORIES).map((item) => {
        const share =
          finances.monthlyExpenses > 0 ? Math.round((item.amount / finances.monthlyExpenses) * 100) : 0;
        return (
          <View key={item.category} style={{ gap: 6 }}>
            <Row>
              <Txt weight="medium" style={{ flex: 1 }}>
                {item.category}
              </Txt>
              <Txt weight="semibold">{formatMoney(item.amount, state.currency)}</Txt>
              <Txt size={12} muted>
                {share}%
              </Txt>
            </Row>
            <ProgressBar percent={share} label={`${item.category} share of spending`} color={colors.barExpense} />
          </View>
        );
      })}
    </Card>
  );
}

function GoalsPreview() {
  const { state } = useApp();
  const navigation = useNavigation();
  return (
    <Card>
      <SectionHeading
        title="Savings goals"
        action={
          <TextLink label="Manage" onPress={() => navigation.navigate('More', { screen: 'Goals', initial: false })} />
        }
      />
      {state.goals.length === 0 && <EmptyNote>No goals yet.</EmptyNote>}
      {state.goals.slice(0, MAX_GOALS).map((goal) => {
        const { pct } = computeGoalSchedule(goal);
        return (
          <View key={goal.id} style={{ gap: 6 }}>
            <Row>
              <Txt weight="medium" numberOfLines={1} style={{ flex: 1 }}>
                {goal.name}
              </Txt>
              <Txt weight="semibold">{pct}%</Txt>
            </Row>
            <ProgressBar percent={pct} label={`${goal.name} progress`} />
            <Txt size={12} muted>
              {formatMoney(goal.currentAmount, state.currency)} of {formatMoney(goal.targetAmount, state.currency)}
            </Txt>
          </View>
        );
      })}
    </Card>
  );
}

function RecentTransactions() {
  const { colors } = useTheme();
  const { state } = useApp();
  const openTransaction = useTransactionSheet();
  const recent = [...state.transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, MAX_RECENT);
  return (
    <Card>
      <SectionHeading
        title="Recent transactions"
        action={
          <Button label="Add" tone="outline" small icon={Plus} onPress={() => openTransaction({ type: 'expense' })} />
        }
      />
      {recent.length === 0 && <EmptyNote>Add your first transaction to begin.</EmptyNote>}
      {recent.map((tx) => (
        <Row key={tx.id}>
          <View style={{ flex: 1 }}>
            <Txt weight="medium" numberOfLines={1}>
              {tx.description}
            </Txt>
            <Txt size={12} muted>
              {tx.category} · {formatShortDate(tx.date)}
            </Txt>
          </View>
          <Txt weight="semibold" color={tx.type === 'income' ? colors.emerald : colors.ink}>
            {tx.type === 'income' ? '+' : '-'}
            {formatMoney(tx.amount, state.currency)}
          </Txt>
        </Row>
      ))}
    </Card>
  );
}

function Momentum() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const earned = finances.earnedBadges.filter((badge) => badge.earned).length;
  return (
    <Card>
      <SectionHeading
        title="Savings momentum"
        action={
          <Row style={{ gap: 4 }}>
            <Trophy size={14} color={colors.emeraldText} />
            <Txt size={13} weight="semibold" color={colors.emeraldText}>
              Score {finances.monthlySavingsScore}/100
            </Txt>
          </Row>
        }
      />
      <Row style={{ gap: 12 }}>
        <Flame size={26} color={colors.amber} />
        <View>
          <Txt size={18} weight="bold">
            {state.gamification.streakDays}-day streak
          </Txt>
          <Txt size={12} muted>
            {earned} of {finances.earnedBadges.length} badges earned
          </Txt>
        </View>
      </Row>
      <Challenges detail="rewardLabel" />
    </Card>
  );
}

export function HomeScreen() {
  const { state, finances } = useApp();
  return (
    <Screen>
      <SetupCard />
      <Balances />
      <DailyAllowance />
      <Insights />
      <Card>
        <SectionHeading title="Income and expenses" subtitle={`By month, in ${state.currency}`} />
        <MonthlyChart data={finances.monthlyChartData} currency={state.currency} />
      </Card>
      <TopCategories />
      <GoalsPreview />
      <RecentTransactions />
      <Momentum />
    </Screen>
  );
}
