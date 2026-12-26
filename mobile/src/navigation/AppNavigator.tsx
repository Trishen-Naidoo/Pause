import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  ArrowLeftRight,
  LayoutDashboard,
  MoreHorizontal,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader, HeaderActions } from '../components/Header';
import { TransactionSheetProvider } from '../components/TransactionSheet';
import { fontFamilies } from '../components/ui';
import { BankScreen } from '../screens/BankScreen';
import { BudgetScreen } from '../screens/BudgetScreen';
import { CheckScreen } from '../screens/CheckScreen';
import { CoachScreen } from '../screens/CoachScreen';
import { GoalsScreen } from '../screens/GoalsScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LedgerScreen } from '../screens/LedgerScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SubscriptionsScreen } from '../screens/SubscriptionsScreen';
import { useTheme } from '../theme/ThemeContext';
import type { MoreStackParams, RootTabParams } from './types';

const Tab = createBottomTabNavigator<RootTabParams>();
const Stack = createNativeStackNavigator<MoreStackParams>();

const TAB_BAR_HEIGHT = 58;

const TAB_ICONS: Record<keyof RootTabParams, LucideIcon> = {
  Home: LayoutDashboard,
  Ledger: ArrowLeftRight,
  Coach: Sparkles,
  Check: ShieldCheck,
  More: MoreHorizontal,
};

function MoreStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fontFamilies.semibold, fontSize: 17 },
        headerBackButtonDisplayMode: 'minimal',
        headerRight: () => <HeaderActions />,
        contentStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Stack.Screen name="Menu" component={MoreScreen} options={{ header: () => <AppHeader /> }} />
      <Stack.Screen name="Bank" component={BankScreen} />
      <Stack.Screen name="Budget" component={BudgetScreen} />
      <Stack.Screen name="Goals" component={GoalsScreen} />
      <Stack.Screen name="Subscriptions" component={SubscriptionsScreen} options={{ title: 'Subs' }} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
    </Stack.Navigator>
  );
}

export function AppNavigator() {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const theme = useMemo<Theme>(() => {
    const base = mode === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.emerald,
        background: colors.canvas,
        card: colors.surface,
        text: colors.ink,
        border: colors.line,
      },
    };
  }, [colors, mode]);

  return (
    <NavigationContainer theme={theme}>
      <TransactionSheetProvider>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            header: () => <AppHeader />,
            tabBarActiveTintColor: colors.emerald,
            tabBarInactiveTintColor: colors.inkMuted,
            tabBarLabelStyle: { fontFamily: fontFamilies.medium, fontSize: 11 },
            tabBarStyle: { height: TAB_BAR_HEIGHT + insets.bottom },
            tabBarHideOnKeyboard: true,
            tabBarIcon: ({ color, size }) => {
              const Icon = TAB_ICONS[route.name];
              return <Icon color={color} size={size - 2} />;
            },
          })}
        >
          <Tab.Screen name="Home" component={HomeScreen} />
          <Tab.Screen name="Ledger" component={LedgerScreen} />
          <Tab.Screen name="Coach" component={CoachScreen} />
          <Tab.Screen name="Check" component={CheckScreen} />
          <Tab.Screen name="More" component={MoreStack} options={{ headerShown: false }} />
        </Tab.Navigator>
      </TransactionSheetProvider>
    </NavigationContainer>
  );
}
