import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSkvManadFixedLine, parseSkvManadTxt } from '../parse-skv-manad-txt.js';
import { OPEN_ENDED_INCOME_TO_ORE } from '../parse-csv.js';

describe('parseSkvManadFixedLine', () => {
  it('parsar spaced 30B-rad', () => {
    const row = parseSkvManadFixedLine('30B29   2101   2200  151    0  150    1  151   27');
    assert.ok(row);
    assert.equal(row.dayType, '30B');
    assert.equal(row.tableNumber, 29);
    assert.equal(row.incomeFromKr, 2101);
    assert.equal(row.incomeToKr, 2200);
    assert.deepEqual(
      [
        row.taxCol1KrOrPct,
        row.taxCol2KrOrPct,
        row.taxCol3KrOrPct,
        row.taxCol4KrOrPct,
        row.taxCol5KrOrPct,
        row.taxCol6KrOrPct,
      ],
      [151, 0, 150, 1, 151, 27],
    );
  });

  it('parsar packad 30B-rad utan mellanslag mellan fält', () => {
    const row = parseSkvManadFixedLine('30B29  79801  80000236782334120216208912745727457');
    assert.ok(row);
    assert.equal(row.incomeFromKr, 79801);
    assert.equal(row.incomeToKr, 80000);
    assert.equal(row.taxCol1KrOrPct, 23678);
  });

  it('parsar öppen 30%-rad', () => {
    const row = parseSkvManadFixedLine('30%421351001          61   61   61   51   61   61');
    assert.ok(row);
    assert.equal(row.dayType, '30%');
    assert.equal(row.tableNumber, 42);
    assert.equal(row.incomeFromKr, 1351001);
    assert.equal(row.incomeToKr, null);
  });

  it('avvisar kort kandidatrad (ingen tyst noll-skatt via padEnd)', () => {
    const row = parseSkvManadFixedLine('30B29   2101   2200  151');
    assert.equal(row, null);
  });
});

describe('parseSkvManadTxt', () => {
  it('konverterar till brackets med öre och öppet intervall', () => {
    const text = [
      '30B29   2101   2200  151    0  150    1  151   27',
      '30%421351001          61   61   61   51   61   61',
    ].join('\n');
    const brackets = parseSkvManadTxt(text, 2027);
    assert.equal(brackets.length, 2);
    assert.equal(brackets[0]!.incomeFromOre, 210_100);
    assert.equal(brackets[0]!.taxCol1, 15_100);
    assert.equal(brackets[1]!.taxIsPercent, true);
    assert.equal(brackets[1]!.taxCol1, 61);
    assert.equal(brackets[1]!.incomeToOre, OPEN_ENDED_INCOME_TO_ORE);
  });
});
