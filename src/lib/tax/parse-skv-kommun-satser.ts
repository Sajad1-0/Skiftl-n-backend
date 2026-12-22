/**
 * Parser för Skatteverkets "Kommunala skattesatser {year}.txt" (TSV).
 * Tabellnummer = avrundning av summa exkl. kyrkoavgift (32.50→32, 32.51→33).
 *
 * Kolumner: År | Församlingskod | Kommun | Församling | inkl | exkl | ...
 */

import { readFileSync } from 'node:fs';

export interface MunicipalityTaxTable {
  municipalityCode: string;
  name: string;
  rateExclChurch: number;
  tableNumber: number;
}

/** Sverige har 290 kommuner; tillåt liten marginal vid filrevision. */
const MIN_MUNICIPALITIES = 280;
const MAX_MUNICIPALITIES = 300;

/**
 * SKV: öretal högst 50 → avrunda nedåt (32.50 → 32). Allt över 50 öre → uppåt.
 * Satser har tre decimaler (t.ex. 34.503), så 34.503 → tabell 35.
 */
export function tableFromRate(rate: number): number {
  const thousandths = Math.round(rate * 1000);
  const whole = Math.floor(thousandths / 1000);
  const remainder = thousandths % 1000;
  return remainder > 500 ? whole + 1 : whole;
}

export function assertMunicipalityCoverage(
  rows: MunicipalityTaxTable[],
  year: number,
  sourceLabel: string,
): void {
  if (rows.length === 0) {
    throw new Error(
      `Inga kommuner i ${sourceLabel} för ${year}. Förväntar TSV (tab-separerad) SKV-fil.`,
    );
  }
  if (rows.length < MIN_MUNICIPALITIES || rows.length > MAX_MUNICIPALITIES) {
    throw new Error(
      `Otillförlitligt antal kommuner i ${sourceLabel} för ${year}: ${rows.length} ` +
        `(förväntat ${MIN_MUNICIPALITIES}–${MAX_MUNICIPALITIES}).`,
    );
  }
}

/**
 * Parsar rå SKV-text → en rad per kommun.
 * Kräver tab-separerad fil. Avvisar motstridiga exkl-satser inom samma kommunkod.
 */
export function parseSkvKommunSatser(
  text: string,
  expectedYear: number,
): MunicipalityTaxTable[] {
  const byCode = new Map<string, MunicipalityTaxTable>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('År')) continue;

    const cols = line.split('\t');
    if (cols.length < 6) continue;

    const year = Number(cols[0]);
    if (year !== expectedYear) continue;

    const codeRaw = (cols[1] ?? '').trim();
    const code = codeRaw.replace(/\s+/g, '');
    if (!/^\d{4}$/.test(code)) continue;

    const name = (cols[2] ?? '').trim();
    const rateExclChurch = Number((cols[5] ?? '').trim().replace(',', '.'));
    if (!name || !Number.isFinite(rateExclChurch)) continue;

    const rounded = Math.round(rateExclChurch * 1000) / 1000;
    const existing = byCode.get(code);
    if (existing) {
      if (existing.rateExclChurch !== rounded) {
        throw new Error(
          `Kommunkod ${code}: motstridig exkl-kyrko-sats (${existing.rateExclChurch} vs ${rounded})`,
        );
      }
      continue;
    }

    byCode.set(code, {
      municipalityCode: code,
      name,
      rateExclChurch: rounded,
      tableNumber: tableFromRate(rateExclChurch),
    });
  }

  return [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

export function loadSkvKommunSatserFile(
  absolutePath: string,
  year: number,
): MunicipalityTaxTable[] {
  // SKV levererar ofta denna fil som Windows-1252/Latin-1 (Å/Ö/Ä).
  const text = readFileSync(absolutePath, { encoding: 'latin1' });
  const rows = parseSkvKommunSatser(text, year);
  assertMunicipalityCoverage(rows, year, absolutePath);
  return rows;
}
