export interface Palette {
  canvas: string;
  surface: string;
  surfaceMuted: string;
  line: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  emerald: string;
  emeraldSoft: string;
  emeraldText: string;
  amber: string;
  amberSoft: string;
  amberText: string;
  crimson: string;
  crimsonSoft: string;
  crimsonText: string;
  navy: string;
  navyText: string;
  navyMuted: string;
  barExpense: string;
  personal: string;
  onAccent: string;
  overlay: string;
}

export const lightColors: Palette = {
  canvas: '#f4f6f9',
  surface: '#ffffff',
  surfaceMuted: '#edf1f5',
  line: '#e2e8f0',
  ink: '#0f172a',
  inkSecondary: '#475569',
  inkMuted: '#64748b',
  emerald: '#047857',
  emeraldSoft: '#ecfdf5',
  emeraldText: '#065f46',
  amber: '#d97706',
  amberSoft: '#fffbeb',
  amberText: '#92400e',
  crimson: '#dc2626',
  crimsonSoft: '#fef2f2',
  crimsonText: '#991b1b',
  navy: '#0f172a',
  navyText: '#ffffff',
  navyMuted: '#cbd5e1',
  barExpense: '#0f172a',
  personal: '#2563eb',
  onAccent: '#ffffff',
  overlay: 'rgba(8, 14, 26, 0.55)',
};

export const darkColors: Palette = {
  canvas: '#070d18',
  surface: '#0f172a',
  surfaceMuted: '#17233b',
  line: '#233352',
  ink: '#f1f5f9',
  inkSecondary: '#cbd5e1',
  inkMuted: '#94a3b8',
  emerald: '#10b981',
  emeraldSoft: '#062c22',
  emeraldText: '#6ee7b7',
  amber: '#f59e0b',
  amberSoft: '#2e2007',
  amberText: '#fcd34d',
  crimson: '#ef4444',
  crimsonSoft: '#2d1114',
  crimsonText: '#fca5a5',
  navy: '#233352',
  navyText: '#ffffff',
  navyMuted: '#cbd5e1',
  barExpense: '#64748b',
  personal: '#3b82f6',
  onAccent: '#04130d',
  overlay: 'rgba(0, 0, 0, 0.65)',
};
