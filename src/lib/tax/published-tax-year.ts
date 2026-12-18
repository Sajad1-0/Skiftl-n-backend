/** Senaste året vi har (eller publicerat) SKV månadstabeller för i `data/`. */
export const LATEST_PUBLISHED_TAX_TABLE_YEAR = 2027;

export function defaultTaxYear(_now: Date = new Date()): number {
  return LATEST_PUBLISHED_TAX_TABLE_YEAR;
}
