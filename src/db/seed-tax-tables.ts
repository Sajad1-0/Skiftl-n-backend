import 'dotenv/config';

import { eq } from 'drizzle-orm';

import { loadTaxBracketsForYear } from '../lib/tax/load-year-brackets.js';
import { LATEST_PUBLISHED_TAX_TABLE_YEAR } from '../lib/tax/published-tax-year.js';
import { db } from './index.js';
import { taxTableBrackets } from './schema.js';

function assertSeedAllowed(): void {
  if (process.env.NODE_ENV === 'production' && process.env.CONFIRM_SEED !== '1') {
    throw new Error('Vägrar seed i production utan CONFIRM_SEED=1');
  }
}

async function main() {
  assertSeedAllowed();

  const year = Number(process.argv[2] ?? LATEST_PUBLISHED_TAX_TABLE_YEAR);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error('Användning: pnpm db:seed:tax-tables [year]');
  }

  const { brackets, sourcePath } = loadTaxBracketsForYear(year);

  await db.transaction(async (tx) => {
    await tx.delete(taxTableBrackets).where(eq(taxTableBrackets.year, year));

    const chunkSize = 500;
    for (let i = 0; i < brackets.length; i += chunkSize) {
      const chunk = brackets.slice(i, i + chunkSize);
      await tx.insert(taxTableBrackets).values(
        chunk.map((b) => ({
          year: b.year,
          dayType: b.dayType,
          tableNumber: b.tableNumber,
          incomeFromOre: b.incomeFromOre,
          incomeToOre: b.incomeToOre,
          taxIsPercent: b.taxIsPercent,
          taxCol1: b.taxCol1,
          taxCol2: b.taxCol2,
          taxCol3: b.taxCol3,
          taxCol4: b.taxCol4,
          taxCol5: b.taxCol5,
          taxCol6: b.taxCol6,
        })),
      );
    }
  });

  console.log(`Skattetabell ${year}: ${brackets.length} brackets seedade från ${sourcePath}`);
  console.log('Starta om API-processen så skattetabell-cachen laddas om från DB.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
