import type { TaxBracket } from './types.js';

const TABLE_MIN = 29;
const TABLE_MAX = 42;
/** Full SKV månad-fil (2026/2027) har ~7.9k rader; avvisa tydligt partiella seeds. */
const MIN_FULL_FILE_BRACKETS = 7000;

/**
 * Failar om brackets saknar tabeller 29–42 för båda dagtyper, eller om filen ser partiell ut.
 */
export function assertSkvManadCoverage(brackets: TaxBracket[], sourceLabel: string): void {
  if (brackets.length === 0) {
    throw new Error(`Inga rader i ${sourceLabel}`);
  }

  if (brackets.length < MIN_FULL_FILE_BRACKETS) {
    throw new Error(
      `För få brackets i ${sourceLabel}: ${brackets.length} (förväntat ≥ ${MIN_FULL_FILE_BRACKETS}). Filen ser partiell/korrupt ut.`,
    );
  }

  const seen = new Set<string>();
  for (const b of brackets) {
    seen.add(`${b.dayType}:${b.tableNumber}`);
  }

  const missing: string[] = [];
  for (let table = TABLE_MIN; table <= TABLE_MAX; table++) {
    for (const day of ['30B', '30%'] as const) {
      const key = `${day}:${table}`;
      if (!seen.has(key)) missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Ofullständig skattetabell i ${sourceLabel}. Saknar: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`,
    );
  }
}
