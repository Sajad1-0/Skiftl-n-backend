import { and, eq } from 'drizzle-orm';

import { db } from '../../db/index.js';
import { taxTableBrackets } from '../../db/schema.js';
import type { TaxBracket, TaxDayType } from './types.js';

function toBracket(row: typeof taxTableBrackets.$inferSelect): TaxBracket {
  return {
    year: row.year,
    dayType: row.dayType as TaxDayType,
    tableNumber: row.tableNumber,
    incomeFromOre: row.incomeFromOre,
    incomeToOre: row.incomeToOre,
    taxIsPercent: row.taxIsPercent,
    taxCol1: row.taxCol1,
    taxCol2: row.taxCol2,
    taxCol3: row.taxCol3,
    taxCol4: row.taxCol4,
    taxCol5: row.taxCol5,
    taxCol6: row.taxCol6,
  };
}

const cache = new Map<string, TaxBracket[]>();

function cacheKey(year: number, tableNumber: number): string {
  return `${year}:${tableNumber}`;
}

function copyBrackets(brackets: TaxBracket[]): TaxBracket[] {
  return brackets.map((bracket) => ({ ...bracket }));
}

/** Töm cachen (tester, eller om du lägger in en admin-väg senare). */
export function clearTaxBracketCache(): void {
  cache.clear();
}

/**
 * Ladda alla brackets för year + tableNumber (både 30B och 30%).
 * Lookup väljer dayType internt.
 *
 * Cache: samma år+tabell frågas ofta och ändras bara vid seed.
 * Tom lista cachas inte — annars kan en request före seed låsa fast "saknas".
 * Anroparen får en kopia så cache-innehållet inte kan muteras utifrån.
 */
export async function loadTaxBrackets(year: number, tableNumber: number): Promise<TaxBracket[]> {
  const key = cacheKey(year, tableNumber);
  const hit = cache.get(key);
  if (hit) return copyBrackets(hit);

  const rows = await db
    .select()
    .from(taxTableBrackets)
    .where(and(eq(taxTableBrackets.year, year), eq(taxTableBrackets.tableNumber, tableNumber)));

  const brackets = rows.map(toBracket);
  if (brackets.length > 0) {
    cache.set(key, brackets);
  }

  return copyBrackets(brackets);
}
