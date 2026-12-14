import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openRelay } from '../server/relay.mjs';
import { exchange, pairing } from '../src/core/online.js';
import { week } from '../src/core/program.js';

function device(role) {
  const state = { meta: { role, clientId: role === 'client' ? 'c' : null },
    clients: [{ id: 'c', name: 'Демо', updatedAt: 1 }], settings: [], equipment: [], measurements: [], sessions: [] };
  return { state, snapshot: async () => structuredClone(state),
    async importChanges({ meta, ...rows }, before) {
      assert.deepEqual(before, state);
      Object.assign(state.meta, meta);
      for (const [key, values] of Object.entries(rows)) {
        for (const v of values) state[key] = [...state[key].filter(row => row.id !== v.id), v];
      }
    } };
}

test('ізольований обмін через сервер, офлайн-правки, повтор, інша картка і відкликання', async t => {
  const relay = openRelay(':memory:', 'https://example.org');
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  t.after(() => { relay.server.close(); relay.close(); });
  const endpoint = 'http://127.0.0.1:' + relay.server.address().port;
  const secret = relay.create();
  const code = endpoint + '#' + secret;
  const a = device('trainer'), b = device('client');
  const days = week();
  days[1].push({ equipmentId: 'eq-01', exerciseId: 'eq-01-a', sets: 4, min: 8, max: 10, rest: 60 });
  a.state.meta.programs = { c: { updatedAt: 5, days } };
  a.state.clients.push({ id: 'd', name: 'Інша', updatedAt: 1 });
  const measure = { id: 'm-c-2026-12-10', date: '2026-12-10', clientId: 'c', updatedAt: 1, values: { weight: 70 } };
  b.state.measurements.push(measure);
  assert.throws(() => pairing(code + '#c', 'd', 'client'));
  const first = await exchange(a, pairing(code, 'c', 'trainer'));
  await assert.rejects(exchange(a, pairing(code, 'd', 'trainer')));
  const second = await exchange(b, pairing(code + '#c', 'c', 'client'));
  assert.deepEqual(b.state.meta.programs, a.state.meta.programs);
  assert.equal(b.state.clients.length, 1);
  const third = await exchange(a, first.link);
  assert.deepEqual(a.state.measurements, [measure]);
  assert.equal((await exchange(a, third.link)).changed, false);
  b.state.measurements[0] = { ...measure, updatedAt: 9, values: { weight: 73 } };
  await exchange(b, second.link);
  await exchange(a, third.link);
  assert.equal(a.state.measurements[0].values.weight, 73);
  assert.equal(relay.revoke(secret), 1);
  await assert.rejects(exchange(a, first.link));
});
