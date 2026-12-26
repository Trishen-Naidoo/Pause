import { Component, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Button, Txt } from './ui';

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Txt size={20} weight="display" accessibilityRole="header">
        Something went wrong
      </Txt>
      <Txt color={colors.inkSecondary} style={{ textAlign: 'center' }}>
        Pause hit an unexpected problem. Your saved account data is safe.
      </Txt>
      <Button label="Reload Pause" onPress={onRetry} />
    </View>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Pause screen error:', error.name);
  }

  render(): ReactNode {
    if (this.state.hasError) return <CrashScreen onRetry={() => this.setState({ hasError: false })} />;
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
