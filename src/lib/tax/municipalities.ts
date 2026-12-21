import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadSkvKommunSatserFile, type MunicipalityTaxTable } from './parse-skv-kommun-satser.js';

export interface PublicMunicipality {
  code: string;
  name: string;
  rateExclChurch: number;
  tableNumber: number;
}

const cache = new Map<number, PublicMunicipality[]>();

function dataDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../../data');
}

function clampTableNumber(n: number): number {
  return Math.min(42, Math.max(29, n));
}

function toPublic(row: MunicipalityTaxTable): PublicMunicipality {
  return {
    code: row.municipalityCode,
    name: row.name,
    rateExclChurch: row.rateExclChurch,
    tableNumber: clampTableNumber(row.tableNumber),
  };
}

/** Ladda kommuner för år (SKV-txt). Cachas per process. */
export function listMunicipalitiesForYear(year: number): PublicMunicipality[] {
  const hit = cache.get(year);
  if (hit) return hit;

  const filePath = path.join(dataDir(), `skattesatser-kommuner-${year}.txt`);
  if (!existsSync(filePath)) {
    throw new Error(`Saknar kommunsatser för ${year}: ${filePath}`);
  }

  const rows = loadSkvKommunSatserFile(filePath, year).map(toPublic);
  cache.set(year, rows);
  return rows;
}
