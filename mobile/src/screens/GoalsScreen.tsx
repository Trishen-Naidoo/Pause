import { Award, Flame, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { createId } from '../../../shared/actions.ts';
import { parseAmount } from '../../../shared/amount.ts';
import { computeGoalSchedule, formatMoney, formatShortDate } from '../../../shared/finance.ts';
import type { SavingsGoal } from '../../../shared/types.ts';
import { Challenges } from '../components/Challenges';
import { AmountField, DateField, Select, TextField, toISODate, toOptions } from '../components/form';
import {
  Button,
  Card,
  EmptyNote,
  ErrorText,
  IconButton,
  PageTitle,
  ProgressBar,
  Row,
  Screen,
  SectionHeading,
  Stat,
  Txt,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeContext';

const CATEGORIES: SavingsGoal['category'][] = ['Tech', 'Emergency', 'Education', 'Travel', 'Lifestyle'];
const MILESTONES = [100, 75, 50, 25];
const DEFAULT_GOAL_MONTHS = 4;

function getDefaultTargetDate(): string {
  const date = new Date();
  date.setMonth(date.getMonth() + DEFAULT_GOAL_MONTHS);
  return toISODate(date);
}

function toPercent(amount: number, target: number): number {
  return target > 0 ? Math.round((amount / target) * 100) : 0;
}

function GoalCard({ goal }: { goal: SavingsGoal }) {
  const { colors } = useTheme();
  const { state, saveGoal, deleteGoal } = useApp();
  const showToast = useToast();
  const [amount, setAmount] = useState('');
  const schedule = computeGoalSchedule(goal);
  const money = (n: number) => formatMoney(n, state.currency);

  function handleAdd() {
    const added = parseAmount(amount);
    if (!Number.isFinite(added) || added <= 0) {
      showToast('Enter an amount greater than zero.');
      return;
    }
    const nextAmount = Math.min(goal.targetAmount * 1.5, goal.currentAmount + Math.round(added));
    saveGoal({ ...goal, currentAmount: nextAmount }, true);
    setAmount('');

    const before = toPercent(goal.currentAmount, goal.targetAmount);
    const after = toPercent(nextAmount, goal.targetAmount);
    const reached = MILESTONES.find((m) => before < m && after >= m);
    if (reached === 100) showToast(`Goal reached! You hit 100% on “${goal.name}”.`);
    else if (reached) showToast(`Milestone unlocked! “${goal.name}” reached ${reached}%.`);
  }

  function handleDelete() {
    if (Platform.OS === 'web') {
      deleteGoal(goal.id);
      return;
    }
    Alert.alert('Delete this goal?', goal.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteGoal(goal.id) },
    ]);
  }

  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt size={12} muted>
            {goal.category} · Target {formatShortDate(goal.targetDate)}
          </Txt>
          <Txt size={18} weight="display">
            {goal.name}
          </Txt>
          {schedule.milestone > 0 && (
            <Txt size={12} weight="semibold" color={colors.emeraldText}>
              {schedule.milestone === 100 ? 'Completed!' : `${schedule.milestone}% milestone`}
            </Txt>
          )}
        </View>
        <IconButton icon={Trash2} label={`Delete ${goal.name}`} onPress={handleDelete} />
      </Row>
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt weight="semibold" color={colors.emerald}>
            {money(goal.currentAmount)}
          </Txt>
          <Txt color={colors.inkSecondary}>
            {schedule.pct}% of {money(goal.targetAmount)}
          </Txt>
        </Row>
        <ProgressBar percent={schedule.pct} label={`${goal.name} progress`} height={12} />
      </View>
      <Row style={{ alignItems: 'flex-start' }}>
        <Stat label="Remaining" value={money(schedule.remaining)} />
        <Stat label="Need per week" value={money(schedule.requiredWeekly)} />
        <Stat label="Need per month" value={money(schedule.requiredMonthly)} />
      </Row>
      {schedule.pct < 100 && (
        <Row>
          <AmountField
            label={`Amount to add to ${goal.name}`}
            hideLabel
            value={amount}
            onChangeText={setAmount}
            placeholder={`Amount (${state.currency})`}
            style={{ flex: 1 }}
          />
          <Button label="Add funds" onPress={handleAdd} />
        </Row>
      )}
    </Card>
  );
}

function NewGoalForm() {
  const { state, saveGoal } = useApp();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [targetDate, setTargetDate] = useState(getDefaultTargetDate);
  const [category, setCategory] = useState<SavingsGoal['category']>('Tech');
  const [error, setError] = useState<string | null>(null);

  function handleCreate() {
    const targetAmount = parseAmount(target);
    const currentAmount = saved.trim() === '' ? 0 : parseAmount(saved);
    if (!name.trim()) {
      setError('Enter a goal name.');
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setError('Target amount must be greater than zero.');
      return;
    }
    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      setError('Enter how much you have already saved, or leave it empty.');
      return;
    }
    setError(null);
    saveGoal(
      {
        id: createId('goal'),
        name: name.trim().slice(0, 80),
        targetAmount: Math.max(1, Math.round(targetAmount)),
        currentAmount: Math.round(currentAmount),
        targetDate,
        category,
        createdAt: Date.now(),
      },
      false
    );
    setName('');
    setTarget('');
    setSaved('');
  }

  return (
    <Card>
      <SectionHeading title="Create a goal" />
      <TextField label="Goal name" value={name} onChangeText={setName} placeholder="e.g. New laptop" maxLength={80} />
      <Row style={{ alignItems: 'flex-start' }}>
        <AmountField label={`Target (${state.currency})`} value={target} onChangeText={setTarget} style={{ flex: 1 }} />
        <AmountField label="Already saved" value={saved} onChangeText={setSaved} style={{ flex: 1 }} />
      </Row>
      <Row style={{ alignItems: 'flex-start' }}>
        <DateField label="Target date" value={targetDate} onChange={setTargetDate} style={{ flex: 1 }} />
        <Select
          label="Category"
          value={category}
          options={toOptions(CATEGORIES)}
          onChange={setCategory}
          style={{ flex: 1 }}
        />
      </Row>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Add goal" icon={Plus} tone="dark" onPress={handleCreate} />
    </Card>
  );
}

function Achievements() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  return (
    <Card>
      <Row>
        <Flame size={18} color={colors.amber} />
        <Txt size={16} weight="semibold" style={{ flex: 1 }}>
          {state.gamification.streakDays}-day streak
        </Txt>
        <Txt size={13} weight="semibold" color={colors.emeraldText}>
          Score {finances.monthlySavingsScore}/100
        </Txt>
      </Row>
      <Txt size={13} weight="medium" muted>
        Active challenges
      </Txt>
      <Challenges detail="description" />
      <Txt size={13} weight="medium" muted>
        Badges
      </Txt>
      {finances.earnedBadges.map((badge) => (
        <View
          key={badge.id}
          accessible
          accessibilityLabel={`${badge.title}, ${badge.earned ? 'earned' : 'not earned yet'}. ${badge.subtitle}`}
          style={[styles.badge, { backgroundColor: badge.earned ? colors.emeraldSoft : colors.canvas }]}
        >
          <Award size={18} color={badge.earned ? colors.emerald : colors.inkMuted} />
          <View style={{ flex: 1 }}>
            <Txt size={13} weight="semibold" color={badge.earned ? colors.emeraldText : colors.inkSecondary}>
              {badge.title}
            </Txt>
            <Txt size={12} muted>
              {badge.subtitle}
            </Txt>
          </View>
        </View>
      ))}
    </Card>
  );
}

export function GoalsScreen() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const percent = Math.min(100, toPercent(finances.totalGoalsSaved, finances.totalGoalsTarget));
  return (
    <Screen>
      <PageTitle title="Savings goals" subtitle="See how much to put aside each week to reach your targets." />
      <Card>
        <Txt size={13} muted>
          Total saved toward goals
        </Txt>
        <Txt size={24} weight="display" color={colors.emerald}>
          {formatMoney(finances.totalGoalsSaved, state.currency)}
        </Txt>
        <Txt size={13} muted>
          of {formatMoney(finances.totalGoalsTarget, state.currency)} ({percent}%)
        </Txt>
      </Card>
      {state.goals.length === 0 ? (
        <Card>
          <EmptyNote>Create your first goal below, such as an emergency fund or a holiday.</EmptyNote>
        </Card>
      ) : (
        state.goals.map((goal) => <GoalCard key={goal.id} goal={goal} />)
      )}
      <NewGoalForm />
      <Achievements />
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12 },
});
