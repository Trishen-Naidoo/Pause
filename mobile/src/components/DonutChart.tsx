import { View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { formatMoney } from '../../../shared/finance.ts';
import type { CurrencyCode } from '../../../shared/types.ts';
import { Row, Txt } from './ui';

interface Slice {
  name: string;
  value: number;
  color: string;
}

const SIZE = 180;
const STROKE = 28;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 4;

export function DonutChart({ slices, currency }: { slices: Slice[]; currency: CurrencyCode }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const arcs = slices.map((slice, index) => {
    const before = slices.slice(0, index).reduce((sum, s) => sum + s.value, 0);
    const length = (slice.value / total) * CIRCUMFERENCE;
    return { ...slice, length, offset: (before / total) * CIRCUMFERENCE };
  });
  const gap = slices.length > 1 ? GAP : 0;

  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={SIZE} height={SIZE}>
          <G rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`}>
            {arcs.map((arc) => (
              <Circle
                key={arc.name}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={arc.color}
                strokeWidth={STROKE}
                strokeDasharray={[Math.max(0, arc.length - gap), CIRCUMFERENCE]}
                strokeDashoffset={-arc.offset}
              />
            ))}
          </G>
        </Svg>
        <View style={{ position: 'absolute', alignItems: 'center' }}>
          <Txt size={12} muted>
            Total
          </Txt>
          <Txt weight="bold">{formatMoney(total, currency, { compact: true })}</Txt>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {slices.map((slice) => (
          <Row key={slice.name}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: slice.color }} />
            <Txt style={{ flex: 1 }}>{slice.name}</Txt>
            <Txt weight="semibold">{formatMoney(slice.value, currency)}</Txt>
          </Row>
        ))}
      </View>
    </View>
  );
}
