import { buildPackage, parsePackage, applyImport, planImport, resolveMeasurements, selectForClient, selectForTrainer } from './sync.js';

const utf = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const hash = s => crypto.subtle.digest('SHA-256', utf.encode(s)).then(hex);

export function pairing(code, id, role) {
  const [endpoint, secret, bound, ...extra] = code.trim().split('#');
  const url = new URL(endpoint);
  if (url.origin !== endpoint || (url.protocol !== 'https:' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint))
    || !/^[0-9a-f]{64}$/.test(secret) || extra.length || !id
    || (role === 'trainer' ? bound !== undefined : bound !== id)) throw Error('code');
  return { endpoint, secret, id, role };
}

export async function reminderRequest(link, data) {
  const token = await hash('auth/' + link.secret);
  const card = await hash('card/' + link.secret + '/' + link.id);
  const response = await fetch(link.endpoint + '/v1/reminder/' + link.role, {
    method: data ? 'PUT' : 'GET', headers: { Authorization: 'Bearer ' + token, 'X-Card': card },
    body: data ? JSON.stringify(data) : undefined, cache: 'no-store', credentials: 'omit',
    redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('push');
  return response.text();
}

// Ключ залишається на телефонах. Сервер одержує окремий похідний токен доступу.
export async function exchange(store, link, active = () => true, choose = null) {
  const { endpoint, secret, id, role } = link;
  const trainer = role === 'trainer';
  const peer = trainer ? 'client' : 'trainer';
  const auth = await hash('auth/' + secret);
  const card = await hash('card/' + secret + '/' + id);
  const raw = await crypto.subtle.digest('SHA-256', utf.encode('key/' + secret + '/' + id));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const algo = (iv, side) => ({ name: 'AES-GCM', iv, additionalData: utf.encode('v1/' + side) });
  async function request(side, body) {
    if (!active()) throw Error('paused');
    const res = await fetch(endpoint + '/v1/' + side, {
      method: body ? 'PUT' : 'GET', headers: { Authorization: 'Bearer ' + auth, 'X-Card': card,
        ...(!body && link.received ? { 'If-None-Match': '"' + link.received + '"' } : {}) },
      body, signal: AbortSignal.timeout(12000), redirect: 'error', cache: 'no-store',
      credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (!res.ok && res.status !== 304) throw Error('relay');
    return res;
  }
  function check(state) {
    if (!active() || state.meta.role !== role || (!trainer && state.meta.clientId !== id)
      || !state.clients.some(c => c.id === id && !c.deleted)) throw Error('paused');
  }
  let state = await store.snapshot();
  check(state);
  const response = await request(peer);
  let changed = false;
  let received = link.received;
  if (![204, 304].includes(response.status)) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 8000000 || bytes.length < 29) throw Error('size');
    const signature = hex(await crypto.subtle.digest('SHA-256', bytes));
    if (signature !== received) {
      const plain = await crypto.subtle.decrypt(algo(bytes.slice(0, 12), peer), key, bytes.slice(12));
      const { ok, pkg } = parsePackage(new TextDecoder().decode(plain));
      if (!ok || pkg.kind !== peer + '-to-' + role || pkg.client.id !== id) throw Error('card');
      const plan = planImport(pkg, state);
      if (plan.error || plan.adopt || plan.needsClientChoice || plan.targetClientId !== id) throw Error('card');
      const { state: delta, conflicts } = applyImport(pkg, state);
      if (conflicts.length) {
        check(state);
        if (!choose) throw Error('measure-choice');
        const answers = await choose(conflicts);
        if (!answers) throw Error('measure-cancel');
        resolveMeasurements(delta, conflicts, answers);
      }
      if (Object.keys(delta.meta).length || Object.values(delta).some(v => v.length)) {
        check(state);
        await store.importChanges(delta, state);
        changed = true;
        state = await store.snapshot();
      }
      received = signature;
    }
  } else if (!trainer && response.status === 204) throw Error('pending');
  check(state);
  const data = trainer ? selectForClient(state, id) : selectForTrainer(state);
  const pkg = buildPackage(role + '-to-' + peer, data, state.meta);
  const sent = await hash(JSON.stringify({ ...pkg, createdAt: 0 }));
  if (sent !== link.sent) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(algo(iv, role), key, utf.encode(JSON.stringify(pkg)));
    await request(role, new Blob([iv, encrypted]));
  }
  return { changed, link: { ...link, sent, received, at: Date.now() } };
}
