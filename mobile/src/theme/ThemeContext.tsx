import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readDevice, writeDevice } from '../services/deviceStore';
import { darkColors, lightColors, type Palette } from './colors';

export type ThemeMode = 'light' | 'dark';

interface ThemeValue {
  mode: ThemeMode;
  colors: Palette;
  setMode: (mode: ThemeMode) => void;
}

const THEME_KEY = 'pause-theme';
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    void readDevice<ThemeMode>(THEME_KEY).then((saved) => {
      if (saved === 'dark') setModeState('dark');
    });
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({
      mode,
      colors: mode === 'dark' ? darkColors : lightColors,
      setMode: (next) => {
        setModeState(next);
        void writeDevice(THEME_KEY, next);
      },
    }),
    [mode]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider.');
  return value;
}
