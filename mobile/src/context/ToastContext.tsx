import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from '../components/ui';
import { useTheme } from '../theme/ThemeContext';

type ShowToast = (message: string) => void;

const TOAST_MS = 3200;
const TAB_BAR_CLEARANCE = 72;
const ToastContext = createContext<ShowToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback<ShowToast>((next) => {
    clearTimeout(timer.current);
    setMessage(next);
    // Android reads the message through accessibilityLiveRegion, which iOS does not have.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(next);
    timer.current = setTimeout(() => setMessage(null), TOAST_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {message && (
        <View style={[styles.wrap, { bottom: insets.bottom + TAB_BAR_CLEARANCE }]}>
          <View
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[styles.toast, { backgroundColor: colors.navy }]}
          >
            <Txt weight="medium" color={colors.navyText}>
              {message}
            </Txt>
          </View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider.');
  return value;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', pointerEvents: 'none' },
  toast: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 440 },
});
