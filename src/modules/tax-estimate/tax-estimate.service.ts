import { AppError } from '../../middleware/error.middleware.js';
import { loadTaxBrackets } from '../../lib/tax/load-brackets.js';
import { taxForGrossFromBrackets } from '../../lib/tax/lookup.js';
import { listMunicipalitiesForYear } from '../../lib/tax/municipalities.js';
import { LATEST_PUBLISHED_TAX_TABLE_YEAR } from '../../lib/tax/published-tax-year.js';
import type { TaxColumn } from '../../lib/tax/types.js';
import type { EstimateMonthlyInput } from './tax-estimate.schema.js';

function asTaxColumn(n: number): TaxColumn {
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6) return n;
  throw new AppError(400, 'Ogiltig skattekolumn');
}

export function listMunicipalities(year?: number) {
  const taxYear = year ?? LATEST_PUBLISHED_TAX_TABLE_YEAR;

  try {
    return {
      year: taxYear,
      municipalities: listMunicipalitiesForYear(taxYear),
    };
  } catch (error) {
    console.error('[tax] municipality list failed', {
      taxYear,
      message: error instanceof Error ? error.message : error,
    });
    if (error instanceof Error && error.message.startsWith('Saknar kommunsatser')) {
      throw new AppError(404, `Kommunlista saknas för ${taxYear}`);
    }
    throw new AppError(500, 'Kunde inte läsa kommunlistan');
  }
}

export async function estimateMonthly(input: EstimateMonthlyInput) {
  const column = asTaxColumn(input.columnNumber ?? 1);
  const brackets = await loadTaxBrackets(input.taxYear, input.tableNumber);

  if (brackets.length === 0) {
    throw new AppError(
      404,
      'Skattetabell saknas för valt år/tabellnummer. Kör pnpm db:seed:tax-tables.',
    );
  }

  try {
    const lookup = taxForGrossFromBrackets(brackets, {
      year: input.taxYear,
      tableNumber: input.tableNumber,
      column,
      grossOre: input.grossOre,
      dayType: '30B',
    });

    return {
      taxYear: input.taxYear,
      tableNumber: input.tableNumber,
      columnNumber: column,
      dayType: '30B' as const,
      grossOre: input.grossOre,
      taxOre: lookup.taxOre,
      netOre: input.grossOre - lookup.taxOre,
      taxIsPercent: lookup.taxIsPercent,
    };
  } catch (error) {
    throw new AppError(400, 'Kunde inte beräkna för angivet belopp/tabell');
  }
}
