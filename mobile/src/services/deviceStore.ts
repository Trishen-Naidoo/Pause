import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SweepEntry } from '../../../shared/actions.ts';

const MAX_SWEEPS = 20;
const sweepKey = (uid: string): string => `pause-sweep-history-${uid}`;

/** Reads a preference kept on this device. Returns null if it is missing or unreadable. */
export async function readDevice<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Saves a preference on this device. Losing one is harmless, so failures are only logged. */
export async function writeDevice(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    console.warn('Could not save a preference on this device.');
  }
}

export async function readSweepHistory(uid: string): Promise<SweepEntry[]> {
  const saved = await readDevice<unknown>(sweepKey(uid));
  if (!Array.isArray(saved)) return [];
  return saved.filter(
    (entry): entry is SweepEntry =>
      typeof entry?.amount === 'number' &&
      Number.isFinite(entry.amount) &&
      entry.amount > 0 &&
      (entry.goalId === null || typeof entry.goalId === 'string')
  );
}

export function writeSweepHistory(uid: string, history: SweepEntry[]): Promise<void> {
  return writeDevice(sweepKey(uid), history.slice(-MAX_SWEEPS));
}
