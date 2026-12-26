import { Moon, Plus, Sun } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useTransactionSheet } from './TransactionSheet';
import { Button, IconButton, Txt } from './ui';

export function HeaderActions() {
  const { mode, setMode, colors } = useTheme();
  const openTransaction = useTransactionSheet();
  return (
    <View style={styles.actions}>
      <IconButton
        icon={mode === 'dark' ? Sun : Moon}
        label={mode === 'dark' ? 'Use light mode' : 'Use dark mode'}
        color={colors.ink}
        onPress={() => setMode(mode === 'dark' ? 'light' : 'dark')}
      />
      <Button label="Add" icon={Plus} small onPress={() => openTransaction({ type: 'expense' })} />
    </View>
  );
}

/** The bar at the top of each main tab. */
export function AppHeader() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: colors.surface,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.line,
      }}
    >
      <View style={styles.bar}>
        <Txt size={20} weight="display">
          PAUSE
        </Txt>
        <HeaderActions />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
