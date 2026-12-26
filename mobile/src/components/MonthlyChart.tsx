import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatMoney } from '../../../shared/finance.ts';
import type { CurrencyCode } from '../../../shared/types.ts';
import { useTheme } from '../theme/ThemeContext';
import { Row, Txt } from './ui';

interface MonthlyChartProps {
  data: { label: string; income: number; expenses: number }[];
  currency: CurrencyCode;
}

const CHART_HEIGHT = 160;
const MIN_BAR = 2;

function LegendItem({ label, color }: { label: string; color: string }) {
  const { colors } = useTheme();
  return (
    <Row style={{ gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Txt size={12} color={colors.inkSecondary}>
        {label}
      </Txt>
    </Row>
  );
}

/** Income and expense bars for each month. Tapping a month shows its exact amounts. */
export function MonthlyChart({ data, currency }: MonthlyChartProps) {
  const { colors } = useTheme();
  const [selected, setSelected] = useState(data.length - 1);
  const highest = Math.max(0, ...data.flatMap((month) => [month.income, month.expenses]));
  const toHeight = (amount: number) => Math.max(MIN_BAR, (amount / (highest || 1)) * CHART_HEIGHT);
  const month = data[Math.min(selected, data.length - 1)];
  if (!month) return null;

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ gap: 16 }}>
        <LegendItem label="Income" color={colors.emerald} />
        <LegendItem label="Expenses" color={colors.barExpense} />
        <Txt size={12} muted style={{ marginLeft: 'auto' }}>
          Highest {formatMoney(highest, currency, { compact: true })}
        </Txt>
      </Row>
      <View style={styles.chart}>
        {data.map((item, index) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityState={{ selected: index === selected }}
            accessibilityLabel={`${item.label}: income ${formatMoney(item.income, currency)}, expenses ${formatMoney(item.expenses, currency)}`}
            onPress={() => setSelected(index)}
            style={[styles.month, index === selected && { backgroundColor: colors.surfaceMuted }]}
          >
            <View style={styles.bars}>
              <View style={[styles.bar, { height: toHeight(item.income), backgroundColor: colors.emerald }]} />
              <View style={[styles.bar, { height: toHeight(item.expenses), backgroundColor: colors.barExpense }]} />
            </View>
            <Txt size={12} weight={index === selected ? 'semibold' : 'regular'} muted={index !== selected}>
              {item.label}
            </Txt>
          </Pressable>
        ))}
      </View>
      <Txt size={13} color={colors.inkSecondary} style={{ textAlign: 'center' }}>
        {month.label}: {formatMoney(month.income, currency)} in, {formatMoney(month.expenses, currency)} out
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', gap: 4 },
  month: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 8, borderRadius: 12 },
  bars: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { width: 14, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
});
