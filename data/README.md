# Skatteverket – rådata

## Årlig uppdatering (t.ex. 2028)

1. Ladda ner från Skatteverket (programföretagsfiler):
   - `Allmänna tabeller - månad.txt` → `allmanna-tabeller-manad-YYYY.txt`
   - `Kommunala skattesatser YYYY.txt` → `skattesatser-kommuner-YYYY.txt`
2. Bumpa `LATEST_PUBLISHED_TAX_TABLE_YEAR` i:
   - `backend/src/lib/tax/published-tax-year.ts`
   - `frontend/lib/tax-year.ts`
   (det är också default-året för UI/seed utan argument — bumpa **efter** att txt finns)
3. Seed: `pnpm db:seed:tax-tables YYYY`  
   (production: `CONFIRM_SEED=1 pnpm db:seed:tax-tables YYYY`)

Seed läser **SKV-txt först** och avvisar partiella filer (missade tabeller / trasiga rader).
Legacy CSV (`skattetabell-manadslon-YYYY.csv`) används bara om txt saknas (t.ex. 2026).

Kommunsatser parsas on-demand via `parse-skv-kommun-satser.ts` (ingen commitad JSON-kopia; kräver TSV).
