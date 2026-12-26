import { Pressable, StyleSheet, View } from 'react-native';
import { formatMoney } from '../../../shared/finance.ts';
import type { DebitAccount } from '../../../shared/types.ts';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { Txt } from './ui';

export const ACCOUNT_LABELS: Record<DebitAccount, string> = {
  personal: 'Personal spending',
  savings: 'Savings',
  emergency: 'Emergency funds',
};

interface AccountPickerProps {
  label: string;
  value: DebitAccount;
  onChange: (account: DebitAccount) => void;
}

/** Chooses one of the three accounts, showing the balance of each. */
export function AccountPicker({ label, value, onChange }: AccountPickerProps) {
  const { colors } = useTheme();
  const { finances, state } = useApp();
  const balances: Record<DebitAccount, number> = {
    personal: finances.personalBalance,
    savings: finances.savingsBalance,
    emergency: finances.emergencyBalance,
  };
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>
      <Txt size={13} weight="semibold">
        {label}
      </Txt>
      {(Object.keys(ACCOUNT_LABELS) as DebitAccount[]).map((account) => {
        const isSelected = account === value;
        return (
          <Pressable
            key={account}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            onPress={() => onChange(account)}
            style={[
              styles.option,
              {
                backgroundColor: isSelected ? colors.emeraldSoft : colors.canvas,
                borderColor: isSelected ? colors.emerald : colors.line,
              },
            ]}
          >
            <Txt weight="medium">{ACCOUNT_LABELS[account]}</Txt>
            <Txt size={13} color={colors.inkSecondary}>
              {formatMoney(balances[account], state.currency)}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
