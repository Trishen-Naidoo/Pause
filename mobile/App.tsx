import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { Button, Txt } from './src/components/ui';
import { AppProvider, useApp } from './src/context/AppContext';
import { ToastProvider } from './src/context/ToastContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { SignInScreen } from './src/screens/SignInScreen';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';

function CenteredMessage({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.centered, { backgroundColor: colors.canvas }]}>{children}</View>;
}

function Root() {
  const { colors } = useTheme();
  const { status, retryLoad } = useApp();
  if (status === 'signedOut') return <SignInScreen />;
  if (status === 'ready') return <AppNavigator />;
  if (status === 'loadFailed') {
    return (
      <CenteredMessage>
        <Txt size={18} weight="display" style={styles.text}>
          Could not load your account
        </Txt>
        <Txt color={colors.inkSecondary} style={styles.text}>
          Your data is safe. Check your connection and try again.
        </Txt>
        <Button label="Try again" onPress={retryLoad} />
      </CenteredMessage>
    );
  }
  return (
    <CenteredMessage>
      <ActivityIndicator color={colors.emerald} />
      <Txt color={colors.inkSecondary}>Loading your account</Txt>
    </CenteredMessage>
  );
}

function ThemedStatusBar() {
  const { mode } = useTheme();
  return <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    PlusJakartaSans_700Bold,
  });
  // If the fonts cannot load, the app still opens with the phone's own font.
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemedStatusBar />
        <ErrorBoundary>
          <ToastProvider>
            <AppProvider>
              <Root />
            </AppProvider>
          </ToastProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  text: { textAlign: 'center' },
});
