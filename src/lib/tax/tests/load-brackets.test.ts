import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { clearTaxBracketCache, loadTaxBrackets } from '../load-brackets.js';

describe('loadTaxBrackets cache', () => {
  after(() => {
    clearTaxBracketCache();
  });

  it('cachar inte saknad tabell och muterar inte cachen via returvärdet', async () => {
    clearTaxBracketCache();

    const missingFirst = await loadTaxBrackets(2099, 32);
    const missingSecond = await loadTaxBrackets(2099, 32);
    assert.equal(missingFirst.length, 0);
    assert.equal(missingSecond.length, 0);

    const first = await loadTaxBrackets(2027, 32);
    assert.ok(first.length > 0);

    first.pop();
    first[0]!.taxCol1 = -1;

    const second = await loadTaxBrackets(2027, 32);
    assert.equal(second.length, first.length + 1);
    assert.notEqual(second[0]!.taxCol1, -1);
    assert.notEqual(first, second);
  });
});
