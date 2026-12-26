import DateTimePicker from '@react-native-community/datetimepicker';
import { CalendarDays, Check, ChevronDown } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { parseAmount } from '../../../shared/amount.ts';
import { useTheme } from '../theme/ThemeContext';
import { Sheet } from './Sheet';
import { fontFamilies, Txt } from './ui';

const CONTROL_HEIGHT = 46;

export interface Option<T extends string> {
  value: T;
  label: string;
}

export const toOptions = <T extends string>(values: readonly T[]): Option<T>[] =>
  values.map((value) => ({ value, label: value }));

interface LabelledProps {
  label: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

function Labelled({ label, hint, style, children }: LabelledProps) {
  const { colors } = useTheme();
  return (
    <View style={[{ gap: 6 }, style]}>
      <Txt size={12} weight="medium" color={colors.inkSecondary}>
        {label}
      </Txt>
      {children}
      {hint && (
        <Txt size={12} muted>
          {hint}
        </Txt>
      )}
    </View>
  );
}

function useControlStyle(): ViewStyle {
  const { colors } = useTheme();
  return {
    minHeight: CONTROL_HEIGHT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.canvas,
    paddingHorizontal: 14,
  };
}

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function TextField({ label, hint, hideLabel = false, style, ...input }: TextFieldProps) {
  const { colors, mode } = useTheme();
  const control = useControlStyle();
  const field = (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={colors.inkMuted}
      keyboardAppearance={mode}
      {...input}
      style={[control, { color: colors.ink, fontFamily: fontFamilies.regular, fontSize: 16 }]}
    />
  );
  if (hideLabel) return <View style={style}>{field}</View>;
  return (
    <Labelled label={label} hint={hint} style={style}>
      {field}
    </Labelled>
  );
}

export function AmountField(props: TextFieldProps) {
  return <TextField keyboardType="decimal-pad" placeholder="0" maxLength={16} {...props} />;
}

interface NumberFieldProps {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  value: number;
  onChange: (value: number) => void;
  style?: StyleProp<ViewStyle>;
}

/** An amount that updates the plan as it is typed. An empty field counts as zero. */
export function NumberField({ value, onChange, ...field }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <AmountField
      {...field}
      value={draft ?? (value === 0 ? '' : String(value))}
      onChangeText={(text) => {
        setDraft(text);
        const amount = text.trim() === '' ? 0 : parseAmount(text);
        if (Number.isFinite(amount)) onChange(Math.max(0, amount));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

interface SelectProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

export function Select<T extends string>({ label, hideLabel, value, options, onChange, style }: SelectProps<T>) {
  const { colors } = useTheme();
  const control = useControlStyle();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value)?.label ?? value;

  const picker = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected}`}
        accessibilityHint="Opens a list of choices"
        onPress={() => setOpen(true)}
        style={[control, styles.selectControl]}
      >
        <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>
          {selected}
        </Txt>
        <ChevronDown size={16} color={colors.inkMuted} />
      </Pressable>
      <Sheet title={label} visible={open} onClose={() => setOpen(false)}>
        <View>
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Txt size={16} weight={isSelected ? 'semibold' : 'regular'} style={{ flex: 1 }}>
                  {option.label}
                </Txt>
                {isSelected && <Check size={18} color={colors.emerald} />}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
  if (hideLabel) return <View style={style}>{picker}</View>;
  return (
    <Labelled label={label} style={style}>
      {picker}
    </Labelled>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

export function Segmented<T extends string>({ label, value, options, onChange, style }: SegmentedProps<T>) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.segments, { backgroundColor: colors.surfaceMuted }, style]}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, isSelected && { backgroundColor: colors.surface }]}
          >
            <Txt
              size={13}
              weight={isSelected ? 'semibold' : 'medium'}
              color={isSelected ? colors.ink : colors.inkSecondary}
              style={{ textAlign: 'center' }}
            >
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function toDate(iso: string): Date {
  const parsed = new Date(`${iso}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function toISODate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

export function DateField({ label, value, onChange, style }: DateFieldProps) {
  const { colors, mode } = useTheme();
  const control = useControlStyle();
  const [open, setOpen] = useState(false);

  // The date picker has no browser version, so the development preview uses a text field.
  if (Platform.OS === 'web') {
    return <TextField label={label} value={value} onChangeText={onChange} style={style} />;
  }

  if (Platform.OS === 'ios') {
    return (
      <Labelled label={label} style={style}>
        <View style={[control, styles.iosDate]}>
          <DateTimePicker
            accessibilityLabel={label}
            value={toDate(value)}
            mode="date"
            display="compact"
            themeVariant={mode}
            accentColor={colors.emerald}
            onChange={(_event, picked) => {
              if (picked) onChange(toISODate(picked));
            }}
          />
        </View>
      </Labelled>
    );
  }

  const shown = toDate(value).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <Labelled label={label} style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        onPress={() => setOpen(true)}
        style={[control, styles.selectControl]}
      >
        <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>
          {shown}
        </Txt>
        <CalendarDays size={16} color={colors.inkMuted} />
      </Pressable>
      {open && (
        <DateTimePicker
          value={toDate(value)}
          mode="date"
          onChange={(event, picked) => {
            setOpen(false);
            if (event.type === 'set' && picked) onChange(toISODate(picked));
          }}
        />
      )}
    </Labelled>
  );
}

const styles = StyleSheet.create({
  selectControl: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iosDate: { justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 4 },
  option: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12 },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 12, gap: 4 },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
});
