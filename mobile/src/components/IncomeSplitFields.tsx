import { View } from 'react-native';
import { computeAllocationSplit, formatMoney, getEffectiveSplitPcts } from '../../../shared/finance.ts';
import type { BudgetPlan, DebitAccount } from '../../../shared/types.ts';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { AccountPicker } from './AccountPicker';
import { AmountField, Segmented, type Option } from './form';
import { Row, Stat, Txt } from './ui';

export type SplitMode = 'auto' | 'none' | 'custom';

export interface IncomeSplit {
  mode: SplitMode;
  target: DebitAccount;
  savings: string;
  personal: string;
  emergency: string;
}

export interface SplitPcts {
  savings: number;
  personal: number;
  emergency: number;
}

const MODES: Option<SplitMode>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'none', label: 'No split' },
  { value: 'custom', label: 'Custom' },
];

export function createDefaultSplit(budget: BudgetPlan): IncomeSplit {
  const pcts = getEffectiveSplitPcts(budget);
  return {
    mode: 'auto',
    target: 'personal',
    savings: String(pcts.savingsPct),
    personal: String(pcts.personalPct),
    emergency: String(pcts.emergencyPct),
  };
}

export function readSplitPcts(split: IncomeSplit): SplitPcts {
  const toPct = (text: string) => Math.round(Number(text) || 0);
  return { savings: toPct(split.savings), personal: toPct(split.personal), emergency: toPct(split.emergency) };
}

/** Returns a message if a custom split cannot be used. */
export function getSplitError(split: IncomeSplit): string | null {
  if (split.mode !== 'custom') return null;
  const pcts = Object.values(readSplitPcts(split));
  if (pcts.some((pct) => pct < 0 || pct > 100)) return 'Custom split percentages must be between 0 and 100.';
  const total = pcts.reduce((sum, pct) => sum + pct, 0);
  return total === 100 ? null : `Custom split must total 100% (currently ${total}%).`;
}

interface IncomeSplitFieldsProps {
  amount: number;
  split: IncomeSplit;
  onChange: (split: IncomeSplit) => void;
}

/** Chooses how one income is shared between savings, personal spending and emergency funds. */
export function IncomeSplitFields({ amount, split, onChange }: IncomeSplitFieldsProps) {
  const { colors } = useTheme();
  const { state } = useApp();
  const budgetPcts = getEffectiveSplitPcts(state.budget);
  const custom = readSplitPcts(split);
  const total = custom.savings + custom.personal + custom.emergency;
  const pcts =
    split.mode === 'custom'
      ? custom
      : {
          savings: budgetPcts.savingsPct,
          personal: budgetPcts.personalPct,
          emergency: budgetPcts.emergencyPct,
        };
  const share = (pct: number) => Math.round((amount * pct) / 100);
  const preview =
    split.mode === 'custom'
      ? { savings: share(custom.savings), personal: share(custom.personal), emergency: share(custom.emergency) }
      : computeAllocationSplit(amount, state.budget);

  return (
    <View style={{ gap: 12 }}>
      <Txt size={13} weight="semibold">
        Income breakdown
      </Txt>
      <Segmented
        label="Income breakdown"
        value={split.mode}
        options={MODES}
        onChange={(mode) => onChange({ ...split, mode })}
      />

      {split.mode === 'none' && (
        <AccountPicker
          label="Which account receives all of this income?"
          value={split.target}
          onChange={(target) => onChange({ ...split, target })}
        />
      )}

      {split.mode === 'custom' && (
        <View style={{ gap: 8 }}>
          <Row style={{ alignItems: 'flex-end' }}>
            <AmountField
              label="Savings %"
              value={split.savings}
              onChangeText={(savings) => onChange({ ...split, savings })}
              style={{ flex: 1 }}
            />
            <AmountField
              label="Personal %"
              value={split.personal}
              onChangeText={(personal) => onChange({ ...split, personal })}
              style={{ flex: 1 }}
            />
            <AmountField
              label="Emergency %"
              value={split.emergency}
              onChangeText={(emergency) => onChange({ ...split, emergency })}
              style={{ flex: 1 }}
            />
          </Row>
          <Txt size={12} weight="medium" color={total === 100 ? colors.emeraldText : colors.amberText}>
            Total: {total}% {total === 100 ? '(Balanced)' : '(Adjust to 100%)'}
          </Txt>
        </View>
      )}

      {amount > 0 && split.mode !== 'none' && (
        <Row style={{ alignItems: 'flex-start' }}>
          <Stat
            label={`Savings (${pcts.savings}%)`}
            value={formatMoney(preview.savings, state.currency)}
            color={colors.emeraldText}
          />
          <Stat label={`Personal (${pcts.personal}%)`} value={formatMoney(preview.personal, state.currency)} />
          <Stat
            label={`Emergency (${pcts.emergency}%)`}
            value={formatMoney(preview.emergency, state.currency)}
            color={colors.amberText}
          />
        </Row>
      )}
    </View>
  );
}
