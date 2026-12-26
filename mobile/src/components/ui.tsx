import { useHeaderHeight } from '@react-navigation/elements';
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold' | 'display';

export const fontFamilies: Record<FontWeight, string> = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  display: 'PlusJakartaSans_700Bold',
};

const MIN_TOUCH = 44;
const LINE_HEIGHT_RATIO = 1.4;

interface TxtProps extends TextProps {
  size?: number;
  weight?: FontWeight;
  color?: string;
  muted?: boolean;
}

export function Txt({ size = 14, weight = 'regular', color, muted = false, style, ...rest }: TxtProps) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: fontFamilies[weight],
          fontSize: size,
          lineHeight: Math.round(size * LINE_HEIGHT_RATIO),
          color: color ?? (muted ? colors.inkMuted : colors.ink),
          fontVariant: ['tabular-nums'],
        },
        style,
      ]}
    />
  );
}

export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const headerHeight = useHeaderHeight();
  return (
    // iOS moves the content through automaticallyAdjustKeyboardInsets, which Android does not have.
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior="padding"
      enabled={Platform.OS === 'android'}
      keyboardVerticalOffset={headerHeight}
    >
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Txt size={24} weight="display" accessibilityRole="header">
        {title}
      </Txt>
      <Txt color={colors.inkSecondary}>{subtitle}</Txt>
    </View>
  );
}

interface CardProps {
  children: ReactNode;
  background?: string;
  border?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({ children, background, border, style }: CardProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: background ?? colors.surface, borderColor: border ?? colors.line },
        style,
      ]}
    >
      {children}
    </View>
  );
}

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function SectionHeading({ title, subtitle, action }: SectionHeadingProps) {
  return (
    <View style={styles.between}>
      <View style={{ flex: 1 }}>
        <Txt size={16} weight="semibold" accessibilityRole="header">
          {title}
        </Txt>
        {subtitle && (
          <Txt size={12} muted>
            {subtitle}
          </Txt>
        )}
      </View>
      {action}
    </View>
  );
}

export type ButtonTone = 'primary' | 'dark' | 'outline' | 'soft' | 'danger' | 'dangerSoft';

interface ButtonProps {
  label: string;
  onPress: () => void;
  tone?: ButtonTone;
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  tone = 'primary',
  icon: Icon,
  loading = false,
  disabled = false,
  small = false,
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const tones: Record<ButtonTone, { background: string; text: string; border?: string }> = {
    primary: { background: colors.emerald, text: colors.onAccent },
    dark: { background: colors.navy, text: colors.navyText },
    outline: { background: colors.surface, text: colors.ink, border: colors.line },
    soft: { background: colors.emeraldSoft, text: colors.emeraldText },
    danger: { background: colors.crimson, text: '#ffffff' },
    dangerSoft: { background: colors.crimsonSoft, text: colors.crimsonText },
  };
  const { background, text, border } = tones[tone];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: background,
          borderColor: border ?? background,
          paddingHorizontal: small ? 12 : 18,
          opacity: isDisabled ? 0.55 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={text} />
      ) : (
        Icon && <Icon size={small ? 14 : 16} color={text} />
      )}
      <Txt size={small ? 13 : 15} weight="semibold" color={text} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </Txt>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
}

export function IconButton({ icon: Icon, label, onPress, color }: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Icon size={18} color={color ?? colors.inkMuted} />
    </Pressable>
  );
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={12}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}
    >
      <Txt size={13} weight="semibold" color={colors.emerald}>
        {label}
      </Txt>
    </Pressable>
  );
}

interface ProgressBarProps {
  percent: number;
  label: string;
  color?: string;
  height?: number;
}

export function ProgressBar({ percent, label, color, height = 8 }: ProgressBarProps) {
  const { colors } = useTheme();
  const width = Math.min(100, Math.max(0, percent));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(width) }}
      style={{ height, borderRadius: height / 2, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}
    >
      <View
        style={{ height, width: `${width}%`, borderRadius: height / 2, backgroundColor: color ?? colors.emerald }}
      />
    </View>
  );
}

export function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt size={12} muted>
        {label}
      </Txt>
      <Txt weight="semibold" color={color}>
        {value}
      </Txt>
    </View>
  );
}

export function ErrorText({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Txt accessibilityRole="alert" weight="medium" color={colors.crimsonText}>
      {children}
    </Txt>
  );
}

export function EmptyNote({ children }: { children: string }) {
  return (
    <Txt muted style={{ textAlign: 'center', paddingVertical: 24 }}>
      {children}
    </Txt>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 16, paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { borderRadius: 18, borderWidth: 1, padding: 18, gap: 14 },
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: {
    minHeight: MIN_TOUCH,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  iconButton: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
