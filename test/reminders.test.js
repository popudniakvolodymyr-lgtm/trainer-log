import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createPublicKey, verify } from 'node:crypto';
import { reminderPlan } from '../src/core/reminders.js';
import { scheduler, pushURL } from '../server/reminders.mjs';
import { reminderRequest, pairing } from '../src/core/online.js';
import { openRelay } from '../server/relay.mjs';
import { once } from 'node:events';

const prefs = { enabled: true, since: '2026-12-01', id: 'c', days: 3, time: '18:00' };
const now = new Date(2027, 0, 2, 18);
const session = { clientId: 'c', date: '2026-12-30', sets: [{ reps: 10 }] };

test('Штрих враховує вибрану картку, локальний час і нові тренування', () => {
  const rows = [session, { ...session, date: '2027-01-01', clientId: 'other' },
    { ...session, date: '2027-01-01', deleted: true }, { ...session, date: '2027-01-01', sets: [] }];
  assert.equal(reminderPlan(prefs, rows, new Date(+now - 1)).due, false);
  const plan = reminderPlan(prefs, rows, now);
  assert.equal(plan.gap, 3);
  assert.ok(plan.due);
  const shown = reminderPlan({ ...prefs, shown: plan.day }, rows, now);
  assert.equal(shown.due, false);
  assert.equal(shown.at, +new Date(2027, 0, 3, 18));
  const after = reminderPlan(prefs, [...rows, { ...session, date: plan.day }], now);
  assert.equal(after.due, false);
  assert.equal(after.at, +new Date(2027, 0, 5, 18));
  assert.notEqual(reminderPlan(prefs, rows, new Date(shown.at)).body, plan.body);
  assert.equal(reminderPlan({ ...prefs, enabled: false }, rows, now), null);
  assert.equal(reminderPlan({ ...prefs, since: plan.day }, [], now).due, false);
});

test('Web Push · тільки дозволені адреси, підпис VAPID, повтор та скасування', async () => {
  for (const url of ['http://fcm.googleapis.com', 'https://localhost', 'https://web.push.apple.com.example.org'])
    assert.throws(() => pushURL(url));
  const db = new DatabaseSync(':memory:');
  const calls = [];
  const job = scheduler(db, 'https://app.example.org', async (url, opts) => {
    calls.push(opts); return { ok: true };
  });
  const endpoint = 'https://web.push.apple.com/demo';
  const at = Date.now() + 10000;
  job.save('id', 'client', { endpoint, at });
  await job.flush(at - 1);
  assert.equal(calls.length, 0);
  await job.flush(at);
  await job.flush(at + 1000);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body, undefined);
  const token = calls[0].headers.Authorization.split(',')[0].slice(8);
  const [header, payload, sig] = token.split('.');
  assert.equal(JSON.parse(Buffer.from(payload, 'base64url')).aud, 'https://web.push.apple.com');
  const key = createPublicKey({ key: JSON.parse(db.prepare('SELECT jwk FROM push_key').get().jwk), format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(header + '.' + payload), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  await job.flush(at + 86400000);
  assert.equal(calls.length, 2);
  job.save('id', 'client', { cancel: true });
  await job.flush(at + 2 * 86400000);
  assert.equal(calls.length, 2);
  db.close();
});

test('Канал сповіщень доступний лише для підключеної картки', async t => {
  const relay = openRelay(':memory:', 'https://example.org');
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  t.after(() => { relay.server.close(); relay.close(); });
  const origin = 'http://127.0.0.1:' + relay.server.address().port;
  const secret = relay.create();
  const link = pairing(origin + '#' + secret, 'c', 'trainer');
  await assert.rejects(reminderRequest(link));
  const { exchange } = await import('../src/core/online.js');
  await exchange({ snapshot: async () => ({ meta: { role: 'trainer' }, clients: [{ id: 'c', name: 'Демо', updatedAt: 1 }] }) }, link);
  assert.equal(Buffer.from(await reminderRequest(link), 'base64url').length, 65);
  await reminderRequest(link, { at: Date.now() + 10000, endpoint: 'https://fcm.googleapis.com/example' });
  await assert.rejects(reminderRequest({ ...link, id: 'other' }));
  relay.revoke(secret);
  await assert.rejects(reminderRequest(link));
});
