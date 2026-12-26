import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ChevronRight, Landmark, PieChart, Repeat, Settings, Target, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { PageTitle, Screen, Txt } from '../components/ui';
import type { MoreStackParams } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';

const ITEMS: { route: Exclude<keyof MoreStackParams, 'Menu'>; title: string; body: string; icon: LucideIcon }[] = [
  { route: 'Budget', title: 'Budget planner', body: 'Balances, income and how it is split', icon: PieChart },
  { route: 'Goals', title: 'Savings goals', body: 'Targets, challenges and badges', icon: Target },
  { route: 'Subscriptions', title: 'Subscriptions', body: 'Recurring payments and yearly cost', icon: Repeat },
  { route: 'Bank', title: 'Bank account', body: 'Link a bank to bring in payments', icon: Landmark },
  { route: 'Settings', title: 'Settings', body: 'Account, currency, export and data', icon: Settings },
];

export function MoreScreen({ navigation }: NativeStackScreenProps<MoreStackParams, 'Menu'>) {
  const { colors } = useTheme();
  return (
    <Screen>
      <PageTitle title="More" subtitle="Plan ahead and manage your account." />
      <View style={{ gap: 10 }}>
        {ITEMS.map(({ route, title, body, icon: Icon }) => (
          <Pressable
            key={route}
            accessibilityRole="button"
            onPress={() => navigation.navigate(route)}
            style={({ pressed }) => [
              styles.item,
              { backgroundColor: colors.surface, borderColor: colors.line, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Icon size={20} color={colors.emerald} />
            <View style={{ flex: 1 }}>
              <Txt size={16} weight="semibold">
                {title}
              </Txt>
              <Txt size={13} muted>
                {body}
              </Txt>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1 },
});
