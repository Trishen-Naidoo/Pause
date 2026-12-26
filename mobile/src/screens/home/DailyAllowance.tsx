import { useNavigation } from '@react-navigation/native';
import { RotateCcw } from 'lucide-react-native';
import { View } from 'react-native';
import { formatMoney } from '../../../../shared/finance.ts';
import { Button, Card, ProgressBar, Row, SectionHeading, Stat, TextLink, Txt } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../theme/ThemeContext';

export function DailyAllowance() {
  const { colors } = useTheme();
  const { state, finances, sweepable, sweep, undoSweep } = useApp();
  const navigation = useNavigation();
  const money = (n: number) => formatMoney(n, state.currency);
  const left = finances.remainingDailyAllowance;
  const isOver = left < 0;
  const used = finances.dailyAllowance > 0 ? (finances.spentToday / finances.dailyAllowance) * 100 : 0;
  const swept = state.budget.sweptToSavings;

  return (
    <Card>
      <SectionHeading
        title="Daily spending allowance"
        subtitle={`${finances.daysRemaining} ${finances.daysRemaining === 1 ? 'day' : 'days'} left this month`}
        action={
          <TextLink
            label="Adjust plan"
            onPress={() => navigation.navigate('More', { screen: 'Budget', initial: false })}
          />
        }
      />
      <View>
        <Txt size={36} weight="display" color={isOver ? colors.crimsonText : colors.ink}>
          {money(Math.abs(left))}
        </Txt>
        <Txt muted>{isOver ? 'over today’s limit' : 'left today'}</Txt>
      </View>
      <ProgressBar
        percent={used}
        label="Share of today's limit used"
        color={isOver ? colors.crimson : colors.emerald}
        height={10}
      />
      <Row style={{ alignItems: 'flex-start' }}>
        <Stat label="Today's limit" value={money(finances.dailyAllowance)} />
        <Stat label="Spent today" value={money(finances.spentToday)} />
        <Stat label="Saved by pausing" value={money(state.gamification.skippedSavingsTotal)} />
      </Row>
      <Button label="Check a purchase" tone="dark" onPress={() => navigation.navigate('Check')} />
      {(sweepable > 0 || swept > 0) && (
        <Row>
          {sweepable > 0 && (
            <Button label="Move unused to savings" tone="soft" small onPress={() => sweep()} style={{ flex: 1 }} />
          )}
          {swept > 0 && (
            <Button label="Undo last move" tone="outline" small icon={RotateCcw} onPress={() => undoSweep()} />
          )}
        </Row>
      )}
    </Card>
  );
}
