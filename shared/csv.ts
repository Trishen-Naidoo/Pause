import type { PauseState } from './types.ts';

function quote(text: string): string {
  // A leading quote mark stops spreadsheets from running text such as "=1+1" as a formula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportTransactionsCSV(state: PauseState): string {
  const header = ['Date', 'Type', 'Category', 'Description', 'Payment Method', `Amount (${state.currency})`];
  const rows = state.transactions.map((tx) => [
    tx.date,
    tx.type,
    tx.category,
    quote(tx.description),
    tx.paymentMethod,
    String(tx.amount),
  ]);
  return [header, ...rows].map((row) => row.join(',')).join('\n');
}
