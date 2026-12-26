const GROUPED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;

/** Reads a typed amount such as "1500", "1,500.50", "1,50,000" or "12,5". Returns NaN if it is not a number. */
export function parseAmount(text: string): number {
  const cleaned = text.replace(/\s/g, '');
  if (!cleaned) return NaN;
  return Number(GROUPED.test(cleaned) ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.'));
}
