import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { db } from '../../db/index.js';
import { collectiveAgreements } from '../../db/schema.js';
import { clearObContextCache, loadObPayContext } from './context.js';

describe('OB context cache', () => {
  after(() => {
    clearObContextCache();
  });

  it('returnerar helgdagar och isolerar Set/regler från cachen', async () => {
    clearObContextCache();

    const agreements = await db.select({ id: collectiveAgreements.id }).from(collectiveAgreements);
    const agreementId = agreements[0]?.id;
    assert.ok(agreementId, 'Kräver seedat kollektivavtal');

    const at = new Date('2026-12-25T12:00:00.000Z');
    const first = await loadObPayContext(agreementId, at);
    assert.ok(first);
    assert.ok(first.rules.length > 0);
    assert.equal(first.holiday.has('2026-12-25'), true);

    first.holiday.delete('2026-12-25');
    first.rules.pop();

    const second = await loadObPayContext(agreementId, at);
    assert.ok(second);
    assert.equal(second.holiday.has('2026-12-25'), true);
    assert.equal(second.rules.length, first.rules.length + 1);
    assert.notEqual(first.holiday, second.holiday);
  });
});
