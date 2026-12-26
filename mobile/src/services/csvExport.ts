import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { exportTransactionsCSV } from '../../../shared/csv.ts';
import type { PauseState } from '../../../shared/types.ts';

const getFolder = (): Directory => new Directory(Paths.cache, 'exports');

/**
 * Removes earlier exports, which hold private data. This does not happen straight after sharing,
 * because the app that receives the file may still be reading it.
 */
export function clearExports(): void {
  try {
    const folder = getFolder();
    if (folder.exists) folder.delete();
  } catch {
    console.warn('Could not remove earlier exports.');
  }
}

export async function shareTransactions(state: PauseState): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  clearExports();
  const folder = getFolder();
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, `pause-transactions-${state.currency.toLowerCase()}.csv`);
  file.create({ overwrite: true });
  file.write(exportTransactionsCSV(state));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: 'Export transactions',
  });
}
