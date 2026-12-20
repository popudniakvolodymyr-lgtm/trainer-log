import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openRelay } from '../server/relay.mjs';
import { exchange, pairing } from '../src/core/online.js';
import { changeMeasurement, measurementConflicts, measurementId } from '../src/core/measure.js';

function device(role, row) {
  const state = { meta: { role, clientId: role === 'client' ? 'c' : null },
    clients: [{ id: 'c', name: 'Демо', updatedAt: 1 }], settings: [], equipment: [], sessions: [],
    measurements: row ? [row] : [] };
  return { state, snapshot: async () => structuredClone(state),
    async importChanges(delta, expected) {
      assert.deepEqual(state, expected);
      Object.assign(state.meta, delta.meta);
      if (delta.measurements.length) state.measurements = delta.measurements;
    } };
}

test('онлайн: дві правки одного заміру зупиняють обмін до вибору, рішення повертається на обидва телефони', async t => {
  const relay = openRelay(':memory:', 'https://example.org');
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  t.after(() => { relay.server.close(); relay.close(); });
  const code = 'http://127.0.0.1:' + relay.server.address().port + '#' + relay.create();
  const date = '2026-12-16';
  const original = changeMeasurement(null, { clientId: 'c', id: measurementId('c', date), date,
    values: { weight: 70, waist: 72, arm: 29 } }, 100);
  const trainer = device('trainer', original), client = device('client');
  let a = (await exchange(trainer, pairing(code, 'c', 'trainer'))).link;
  let b = (await exchange(client, pairing(code + '#c', 'c', 'client'))).link;
  a = (await exchange(trainer, a)).link;
  trainer.state.measurements[0] = changeMeasurement(original, { ...original, values: { weight: 69, waist: 72 } }, 230);
  client.state.measurements[0] = changeMeasurement(original, { ...original, values: { weight: 68, waist: 71, arm: 30 } }, 250);
  const before = await client.snapshot();
  a = (await exchange(trainer, a)).link;
  await assert.rejects(exchange(client, b), /measure-choice/);
  await assert.rejects(exchange(client, b, undefined, () => null), /measure-cancel/);
  await assert.rejects(exchange(client, b, undefined, () => ['file']), /measure-choice/);
  assert.deepEqual(await client.snapshot(), before);
  b = (await exchange(client, b, undefined, conflicts => {
    assert.deepEqual(conflicts.map(f => f.key).sort(), ['arm', 'weight']);
    return conflicts.map(f => f.key === 'weight' ? 'file' : 'local');
  })).link;
  a = (await exchange(trainer, a)).link;
  const selected = { weight: 69, waist: 71, arm: 30 };
  for (const phone of [trainer, client]) {
    const updated = phone.state.measurements[0];
    assert.deepEqual(updated.values, selected);
    assert.deepEqual(measurementConflicts(updated, before.measurements[0]), []);
  }
  b = (await exchange(client, b)).link;
  assert.equal((await exchange(trainer, a)).changed, false);
  assert.equal((await exchange(client, b)).changed, false);
});
