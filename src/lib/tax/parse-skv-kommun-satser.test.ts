import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSkvKommunSatser } from './parse-skv-kommun-satser.js';

describe('parseSkvKommunSatser', () => {
  it('mappar kommunkod, sats och avrundat tabellnummer från TSV', () => {
    const text = [
      'År\tFörsamlings-kod\tKommun\tFörsamling\tSumma, inkl. kyrkoavgift\tSumma, exkl. kyrkoavgift\tKommunal-skatt\tLandstings-skatt\tBegravnings-avgift\tKyrkoavgift',
      '2027\t01 80\tSTOCKHOLM\tSTOCKHOLMS DOMKYRKO FÖRSAMLING\t29.58\t29.18\t17.70\t11.48\t0.00\t0.40',
      '2027\t01 80\tSTOCKHOLM\tHÄGERSTENS FÖRSAMLING\t29.58\t29.18\t17.70\t11.48\t0.00\t0.40',
      '2027\t14 82\tGÖTEBORG\tGÖTEBORGS DOMKYRKO FÖRSAMLING\t33.09\t32.59\t21.12\t11.48\t0.00\t0.50',
    ].join('\n');

    const rows = parseSkvKommunSatser(text, 2027);
    assert.equal(rows.length, 2);

    const stockholm = rows.find((r) => r.municipalityCode === '0180');
    assert.ok(stockholm);
    assert.equal(stockholm.name, 'STOCKHOLM');
    assert.equal(stockholm.rateExclChurch, 29.18);
    assert.equal(stockholm.tableNumber, 29);

    const goteborg = rows.find((r) => r.municipalityCode === '1482');
    assert.ok(goteborg);
    assert.equal(goteborg.rateExclChurch, 32.59);
    assert.equal(goteborg.tableNumber, 33);
  });

  it('avrunda 34.503 uppåt till tabell 35 (öretal över 50)', () => {
    const text = [
      'År\tFörsamlings-kod\tKommun\tFörsamling\tSumma, inkl. kyrkoavgift\tSumma, exkl. kyrkoavgift\tKommunal-skatt\tLandstings-skatt\tBegravnings-avgift\tKyrkoavgift',
      '2027\t03 31\tHEBY\tENÅKERS FÖRSAMLING\t35.943\t34.503\t22.5\t11.71\t0.293\t1.44',
    ].join('\n');
    const rows = parseSkvKommunSatser(text, 2027);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.tableNumber, 35);
  });

  it('behåller tabell vid exakt 32.50', () => {
    const text = [
      '2027\t01 80\tEXEMPEL\tA FÖRSAMLING\t33.00\t32.50\t20.00\t12.00\t0.50\t0.50',
    ].join('\n');
    const rows = parseSkvKommunSatser(text, 2027);
    assert.equal(rows[0]!.tableNumber, 32);
  });

  it('kastar vid motstridig exkl-sats inom samma kommunkod', () => {
    const text = [
      '2027\t01 80\tSTOCKHOLM\tA FÖRSAMLING\t29.58\t29.18\t17.70\t11.48\t0.00\t0.40',
      '2027\t01 80\tSTOCKHOLM\tB FÖRSAMLING\t30.00\t29.50\t17.70\t11.48\t0.00\t0.50',
    ].join('\n');
    assert.throws(() => parseSkvKommunSatser(text, 2027), /motstridig/);
  });
});

