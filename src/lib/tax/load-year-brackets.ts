import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertSkvManadCoverage } from './assert-skv-manad-coverage.js';
import { loadSkattetabellCsvFile } from './parse-csv.js';
import { loadSkvManadTxtFile } from './parse-skv-manad-txt.js';
import type { TaxBracket } from './types.js';

function dataDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../../data');
}

/**
 * Ladda brackets för ett år.
 * Prefererar officiell SKV fixed-width txt; faller tillbaka till legacy CSV (t.ex. 2026).
 * Avvisar partiella/korrupta filer innan seed.
 */
export function loadTaxBracketsForYear(year: number): { brackets: TaxBracket[]; sourcePath: string } {
  const dir = dataDir();
  const skvTxt = path.join(dir, `allmanna-tabeller-manad-${year}.txt`);
  const csv = path.join(dir, `skattetabell-manadslon-${year}.csv`);

  if (existsSync(skvTxt)) {
    const brackets = loadSkvManadTxtFile(skvTxt, year);
    assertSkvManadCoverage(brackets, skvTxt);
    return { brackets, sourcePath: skvTxt };
  }

  if (existsSync(csv)) {
    const brackets = loadSkattetabellCsvFile(csv).filter((b) => b.year === year);
    assertSkvManadCoverage(brackets, csv);
    return { brackets, sourcePath: csv };
  }

  throw new Error(
    `Saknar skattedata för ${year}. Lägg Skatteverkets fil data/allmanna-tabeller-manad-${year}.txt (eller legacy CSV).`,
  );
}
