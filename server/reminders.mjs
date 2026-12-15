import { generateKeyPairSync, createPrivateKey, sign } from 'node:crypto';

// Порожній Web Push з VAPID. Адреси приймаємо лише від відомих push-служб.
export function pushURL(value) {
  const url = new URL(value);
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      !(host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' ||
        host === 'web.push.apple.com' || host.endsWith('.push.apple.com'))) throw Error('invalid endpoint');
  return url;
}

const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');

export function scheduler(db, contact, send = fetch) {
  db.exec('CREATE TABLE IF NOT EXISTS push_key (id INTEGER PRIMARY KEY, jwk TEXT);' +
    'CREATE TABLE IF NOT EXISTS reminders (id TEXT, role TEXT, endpoint TEXT UNIQUE, due INTEGER, PRIMARY KEY(id,role))');
  let key = db.prepare('SELECT jwk FROM push_key WHERE id=1').get();
  if (!key) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    db.prepare('INSERT OR IGNORE INTO push_key VALUES(1,?)').run(JSON.stringify(privateKey.export({ format: 'jwk' })));
    key = db.prepare('SELECT jwk FROM push_key WHERE id=1').get();
  }
  const jwk = JSON.parse(key.jwk);
  const privateKey = createPrivateKey({ key: jwk, format: 'jwk' });
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
  const remove = (id, role) => db.prepare('DELETE FROM reminders WHERE id=? AND role=?').run(id, role);

  function save(id, role, data) {
    if (data.cancel) return remove(id, role);
    const endpoint = pushURL(data.endpoint).href;
    if (!Number.isSafeInteger(data.at) || data.at < Date.now() - 60000 || data.at > Date.now() + 16 * 86400000) throw Error('date');
    db.prepare('INSERT OR REPLACE INTO reminders VALUES(?,?,?,?)').run(id, role, endpoint, data.at);
  }
  async function flush(now = Date.now()) {
    const rows = db.prepare('SELECT * FROM reminders WHERE due<=? ORDER BY due LIMIT 100').all(now);
    for (const { id, role, due, endpoint } of rows) {
      if (!db.prepare('UPDATE reminders SET due=? WHERE id=? AND role=? AND due=?').run(now + 300000, id, role, due).changes) continue;
      const aud = pushURL(endpoint).origin;
      const claims = { aud, sub: contact, exp: Math.floor(now / 1000) + 3600 };
      const jwt = encode({ typ: 'JWT', alg: 'ES256' }) + '.' + encode(claims);
      const signature = sign('sha256', Buffer.from(jwt), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
      try {
        const res = await send(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
          headers: { TTL: '3600', Authorization: 'vapid t=' + jwt + '.' + signature + ', k=' + publicKey } });
        if (res.status === 410 || res.status === 404 || res.ok) {
          const match = ' WHERE id=? AND role=? AND due=? AND endpoint=?';
          const params = [id, role, now + 300000, endpoint];
          if (res.ok) db.prepare('UPDATE reminders SET due=?' + match).run(due + 86400000, ...params);
          else db.prepare('DELETE FROM reminders' + match).run(...params);
        }
      } catch { /* повтор за п’ять хвилин */ }
    }
  }
  return { publicKey, save, flush };
}
