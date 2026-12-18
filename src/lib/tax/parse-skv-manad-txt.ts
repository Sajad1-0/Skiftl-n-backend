/**
 * Parser för Skatteverkets fixed-width "Allmänna tabeller - månad.txt"
 * (programföretagsfil). Radlängd 49 tecken.
 *
 * Layout: kod(5) + from(7) + to(7) + col1..col6 (5 vardera)
 * kod = "30B" | "30%" + tabellnummer (2 siffror), t.ex. 30B33 / 30%33
 */

import { readFileSync } from 'node:fs';

import type { TaxBracket, TaxDayType } from './types.js';
import { OPEN_ENDED_INCOME_TO_ORE } from './parse-csv.js';

const ROW_LEN = 49;

function kronorToOre(kronor: number): number {
  return Math.round(kronor * 100);
}

export interface SkvManadRow {
  dayType: TaxDayType;
  tableNumber: number;
  incomeFromKr: number;
  /** null = öppet intervall uppåt */
  incomeToKr: number | null;
  taxCol1KrOrPct: number;
  taxCol2KrOrPct: number;
  taxCol3KrOrPct: number;
  taxCol4KrOrPct: number;
  taxCol5KrOrPct: number;
  taxCol6KrOrPct: number;
}

export interface ParseSkvManadResult {
  brackets: TaxBracket[];
  /** Rader som såg ut som SKV-data men inte gick att parsea. */
  failedCandidateLines: number;
  candidateLines: number;
}

export function parseSkvManadFixedLine(line: string): SkvManadRow | null {
  const raw = line.replace(/\r$/, '');
  if (!raw.trim()) return null;

  const dayProbe = raw.slice(0, 3);
  const looksLikeSkv = dayProbe === '30B' || dayProbe === '30%';
  // Avvisa korta "nästan-rader" — padEnd skulle annars nolla skattekolumner.
  if (looksLikeSkv && raw.length < ROW_LEN) return null;

  const s = raw.length >= ROW_LEN ? raw.slice(0, ROW_LEN) : raw.padEnd(ROW_LEN, ' ');

  const key = s.slice(0, 5);
  const dayRaw = key.slice(0, 3);
  if (dayRaw !== '30B' && dayRaw !== '30%') return null;

  const tableNumber = Number(key.slice(3, 5));
  if (!Number.isInteger(tableNumber) || tableNumber < 29 || tableNumber > 42) return null;

  const incomeFromKr = Number(s.slice(5, 12).trim() || '0');
  const toRaw = s.slice(12, 19).trim();
  const incomeToKr = toRaw.length === 0 ? null : Number(toRaw);
  if (!Number.isFinite(incomeFromKr) || incomeFromKr <= 0) return null;
  if (incomeToKr !== null && (!Number.isFinite(incomeToKr) || incomeToKr < incomeFromKr)) {
    return null;
  }

  const cols: number[] = [];
  for (let i = 0; i < 6; i++) {
    const field = s.slice(19 + i * 5, 24 + i * 5);
    // Tomt fält = ogiltigt (inte tyst 0) — undantag: värde 0 skrivs oftast med mellanslag+0.
    if (!field.trim()) return null;
    const n = Number(field.trim());
    if (!Number.isFinite(n)) return null;
    cols.push(n);
  }

  return {
    dayType: dayRaw,
    tableNumber,
    incomeFromKr,
    incomeToKr,
    taxCol1KrOrPct: cols[0]!,
    taxCol2KrOrPct: cols[1]!,
    taxCol3KrOrPct: cols[2]!,
    taxCol4KrOrPct: cols[3]!,
    taxCol5KrOrPct: cols[4]!,
    taxCol6KrOrPct: cols[5]!,
  };
}

function isSkvCandidateLine(line: string): boolean {
  const raw = line.replace(/\r$/, '');
  if (!raw.trim()) return false;
  const day = raw.slice(0, 3);
  return day === '30B' || day === '30%';
}

/** Konverterar SKV månad-txt till samma bracket-modell som CSV-seed. */
export function parseSkvManadTxtDetailed(text: string, year: number): ParseSkvManadResult {
  const brackets: TaxBracket[] = [];
  let candidateLines = 0;
  let failedCandidateLines = 0;

  for (const line of text.split(/\r?\n/)) {
    if (!isSkvCandidateLine(line)) continue;
    candidateLines += 1;

    const row = parseSkvManadFixedLine(line);
    if (!row) {
      failedCandidateLines += 1;
      continue;
    }

    const taxIsPercent = row.dayType === '30%';
    const scale = (v: number): number => (taxIsPercent ? v : kronorToOre(v));

    brackets.push({
      year,
      dayType: row.dayType,
      tableNumber: row.tableNumber,
      incomeFromOre: kronorToOre(row.incomeFromKr),
      incomeToOre:
        row.incomeToKr === null ? OPEN_ENDED_INCOME_TO_ORE : kronorToOre(row.incomeToKr),
      taxIsPercent,
      taxCol1: scale(row.taxCol1KrOrPct),
      taxCol2: scale(row.taxCol2KrOrPct),
      taxCol3: scale(row.taxCol3KrOrPct),
      taxCol4: scale(row.taxCol4KrOrPct),
      taxCol5: scale(row.taxCol5KrOrPct),
      taxCol6: scale(row.taxCol6KrOrPct),
    });
  }

  return { brackets, failedCandidateLines, candidateLines };
}

export function parseSkvManadTxt(text: string, year: number): TaxBracket[] {
  return parseSkvManadTxtDetailed(text, year).brackets;
}

export function loadSkvManadTxtFile(absolutePath: string, year: number): TaxBracket[] {
  const text = readFileSync(absolutePath, { encoding: 'utf8' });
  const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const parsed = parseSkvManadTxtDetailed(cleaned, year);

  if (parsed.failedCandidateLines > 0) {
    throw new Error(
      `${absolutePath}: ${parsed.failedCandidateLines}/${parsed.candidateLines} SKV-rader kunde inte parseas. Avbryter seed.`,
    );
  }

  return parsed.brackets;
}
