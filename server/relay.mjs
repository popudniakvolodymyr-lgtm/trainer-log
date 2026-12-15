import { scheduler } from './reminders.mjs';
// Node 24, без npm. Запускати за HTTPS-проксі. Каталог даних поза вебкоренем.
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const digest = value => createHash('sha256').update(value).digest('hex');

export function openRelay(path, origin) {
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS pairs (id TEXT PRIMARY KEY, card TEXT, trainer BLOB, client BLOB)');
  const push = scheduler(db, origin);
  const create = () => {
    const secret = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO pairs(id) VALUES (?)').run(digest(digest('auth/' + secret)));
    return secret;
  };
  const server = createServer(async (req, res) => {
    const finish = (status, data) => { res.writeHead(status); res.end(data); };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    if (req.headers.origin && req.headers.origin !== origin) return finish(403);
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, X-Card, Content-Type, If-None-Match');
    if (req.method === 'OPTIONS') return finish(204);
    const route = /^\/v1\/(reminder\/)?(client|trainer)$/.exec(req.url);
    const side = route?.[2];
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1];
    const card = req.headers['x-card'];
    if (!side || !token || !/^[a-f0-9]{64}$/.test(card)) return finish(403);
    try {
      const id = digest(token);
      const row = db.prepare('SELECT * FROM pairs WHERE id=?').get(id);
      if (!row || (row.card && row.card !== card)) return finish(403);
      if (route[1]) {
        if (!row.card) return finish(403);
        if (req.method === 'GET') return finish(200, push.publicKey);
        if (req.method !== 'PUT') return finish(405);
        let json = '';
        for await (const part of req) {
          json += part;
          if (json.length > 4096) return finish(413);
        }
        if (!db.prepare('SELECT id FROM pairs WHERE id=? AND card=?').get(id, card)) return finish(403);
        try { push.save(id, side, JSON.parse(json)); } catch { return finish(400); }
        return finish(204);
      }
      if (req.method === 'GET') {
        if (!row[side]) return finish(204);
        if (req.headers['if-none-match'] === '"' + digest(row[side]) + '"') return finish(304);
        return finish(200, row[side]);
      }
      if (req.method !== 'PUT') return finish(405);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 8000000) return finish(413);
        chunks.push(chunk);
      }
      if (size < 29) return finish(400);
      const result = db.prepare('UPDATE pairs SET card=?, ' + side + '=? WHERE id=? AND (card IS NULL OR card=?)')
        .run(card, Buffer.concat(chunks), id, card);
      return finish(result.changes ? 204 : 403);
    } catch { return finish(500); }
  });
  return { server, create, push, close: () => db.close(),
    revoke: secret => {
      const id = digest(digest('auth/' + secret));
      db.prepare('DELETE FROM reminders WHERE id=?').run(id);
      return db.prepare('DELETE FROM pairs WHERE id=?').run(id).changes;
    } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DB_PATH, APP_ORIGIN, RELAY_ORIGIN, PORT = 8787 } = process.env;
  if (!DB_PATH || !APP_ORIGIN || !RELAY_ORIGIN) throw Error('Потрібні DB_PATH, APP_ORIGIN, RELAY_ORIGIN');
  const relay = openRelay(DB_PATH, APP_ORIGIN);
  if (process.argv[2] === 'create') {
    console.log(RELAY_ORIGIN + '#' + relay.create());
    relay.close();
  } else if (process.argv[2] === 'revoke') {
    let code = '';
    for await (const chunk of process.stdin) code += chunk;
    console.log('Видалено каналів', relay.revoke(code.trim().split('#')[1]));
    relay.close();
  } else {
    relay.server.listen(Number(PORT), '127.0.0.1');
    setInterval(() => relay.push.flush().catch(() => console.error('Помилка черги нагадувань')), 30000);
  }
}
