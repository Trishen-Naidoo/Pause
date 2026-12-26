import { Lock, PieChart, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, ErrorText, Row, Txt } from '../components/ui';
import { signInWithGoogle } from '../services/googleSignIn';
import { useTheme } from '../theme/ThemeContext';

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: PieChart,
    title: 'Balance, income and budget',
    body: 'Split your income across savings, personal spending and emergency funds.',
  },
  {
    icon: ShieldCheck,
    title: 'Before You Buy and 24-hour pauses',
    body: 'Check whether a purchase fits your budget, and see what you save by skipping it.',
  },
  {
    icon: Sparkles,
    title: 'AI financial coach',
    body: 'Ask about your own numbers. The coach sees amounts, dates and categories, plus what you type.',
  },
];

export function SignInScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn() {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in right now. Please try again.');
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
    >
      <Txt size={20} weight="display">
        PAUSE
      </Txt>
      <View style={{ gap: 12 }}>
        <Txt size={34} weight="display" accessibilityRole="header">
          Your money, private to you.
        </Txt>
        <Txt size={16} color={colors.inkSecondary}>
          Track income and expenses, plan your budget, and pause before you spend.
        </Txt>
      </View>
      <View style={{ gap: 12 }}>
        <Button label="Continue with Google" loading={signingIn} onPress={() => void handleSignIn()} />
        {error && <ErrorText>{error}</ErrorText>}
        <Row>
          <Lock size={14} color={colors.inkMuted} />
          <Txt size={12} muted style={{ flex: 1 }}>
            Every account starts blank and stays private to you.
          </Txt>
        </Row>
      </View>
      <Card>
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <View key={title} style={styles.feature}>
            <Icon size={20} color={colors.emerald} />
            <View style={{ flex: 1 }}>
              <Txt weight="semibold">{title}</Txt>
              <Txt size={13} color={colors.inkSecondary}>
                {body}
              </Txt>
            </View>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 20, gap: 28, width: '100%', maxWidth: 560, alignSelf: 'center' },
  feature: { flexDirection: 'row', gap: 14 },
});
