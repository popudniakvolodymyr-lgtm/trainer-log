// Обмін файлом тренер ↔ клієнт і резервна копія: кнопки, діалоги, плашка нагадування.
//
// sendToTrainer(ctx), sendToClient(ctx, clientId), saveBackup(ctx) — файл у меню «Поділитися» / завантаження.
// openFile(ctx, {expect, title}) — вибір файлу, перевірка, питання (картка / перехід), злиття, підсумок.
// sendButton(ctx, clientId) → кнопка «Надіслати тренеру» | «Надіслати клієнту».
// backupBanner(ctx) → Promise<Node|null> — «Давно не зберігали копію».

import { h, toast, sheet, confirmDialog } from './dom.js';
import { shareFile, pickFile, downloadFile } from '../share.js';
import {
  buildPackage, parsePackage, planImport, applyImport, selectForClient, selectForTrainer, selectBackup,
  backupDue, summaryText, exchangeFileName, resolveMeasurements,
} from '../core/sync.js';
import { tracked } from '../core/revisions.js';
import { metricOf, formatValue, measurementDiff, changeMeasurement, measurementId, mergeMeasurement } from '../core/measure.js';
import { formatDate, today } from '../core/model.js';

const homeFor = (meta) => {
  if (meta.role === 'trainer') return '#/clients';
  if (meta.role === 'client' && meta.clientId) return `#/client/${encodeURIComponent(meta.clientId)}`;
  return '#/start';
};

let busy = false;
/** Не дає запустити дві дії обміну одночасно (подвійний натиск). */
async function once(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (err) {
    console.error(err);
    const own = err && /[А-Яа-яІіЇїЄєҐґ]/.test(err.message || '');
    showMessage('Не вийшло', own ? err.message : 'Щось пішло не так. Ваші дані не змінено.');
  } finally {
    busy = false;
  }
}

function showMessage(title, text, extra = null) {
  return sheet((close) => h('div', { class: 'stack' },
    h('p', { class: 'exchange-message' }, text),
    extra,
    h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: close }, 'Зрозуміло')), { title });
}

/** Ділиться файлом; підказує, якщо файл лише завантажено. → результат shareFile */
async function deliver(filename, text, { hint, title }) {
  const done = (res) => {
    if (res === 'shared') toast('Файл створено');
    if (res === 'downloaded') {
      showMessage(title, `Файл «${filename}» збережено в «Завантаження». ${hint}`);
    }
    return res;
  };
  const res = await shareFile(filename, text);
  if (res !== 'blocked') return done(res);
  // Браузер просить ще один натиск — файл уже готовий.
  return new Promise((resolve) => {
    let result = 'cancelled';
    const s = sheet((close) => h('div', { class: 'stack' },
      h('p', null, 'Файл готовий.'),
      h('button', {
        class: 'btn btn-primary btn-big', type: 'button',
        onclick: async () => {
          result = await shareFile(filename, text);
          if (result === 'blocked') {
            downloadFile(filename, text);
            result = 'downloaded';
          }
          close();
        },
      }, 'Поділитися файлом')), { title });
    s.closed.then(() => resolve(done(result)));
  });
}

const sendHint = (to) => `Надішліть його ${to} в Telegram або Viber: скріпка → «Файл» → виберіть цей файл.`;

/** Підтвердження складу конкретної картки перед передачею файла. */
async function sendCard(ctx, clientId) {
  const state = await ctx.store.snapshot();
  const toClient = !!clientId;
  if (state.meta.role !== (toClient ? 'trainer' : 'client')) throw new Error('Роль змінилася. Відкрийте картку повторно.');
  const data = toClient ? selectForClient(state, clientId) : selectForTrainer(state);
  const card = data.clients[0];
  if (!card || card.deleted) throw new Error('Картки не знайдено.');
  const pkg = buildPackage(toClient ? 'trainer-to-client' : 'client-to-trainer', data, state.meta);
  const live = rows => rows.filter(r => !r.deleted);
  const sets = live(pkg.sessions).reduce((n, r) => n + r.sets.length, 0);
  const values = live(pkg.measurements).reduce((n, m) => n + Object.keys(m.values || {}).length, 0);
  const recipient = toClient ? 'клієнту' : 'тренеру';
  const extra = [pkg.equipment.length ? 'каталог тренажерів' : null, pkg.programs ? 'програма' : null,
    pkg.goals ? 'цілі' : null, pkg.alternatives ? 'заміни' : null].filter(Boolean);
  const preview = h('div', { class: 'outgoing-summary' },
    h('strong', null, 'Картка «' + card.name + '»'),
    h('p', null, 'Підходів · ' + sets + '\nНалаштувань · ' + live(pkg.settings).length
      + '\nПоказників замірів · ' + values + (extra.length ? '\nТакож у файлі — ' + extra.join(', ') + '.' : '')),
    h('small', null, 'До файла входить історія змін і позначки видалення. '
      + (values ? 'Значення замірів будуть доступні одержувачу. ' : '') + 'Оригінал PDF не передається.'),
    h('p', null, 'Перевірте одержувача в меню «Поділитися».'));
  if (!await confirmDialog(preview, { ok: 'Надіслати ' + recipient })) return;
  const result = await deliver(exchangeFileName(card.name), JSON.stringify(pkg), {
    title: 'Картка · ' + card.name, hint: sendHint(recipient),
  });
  if (result === 'shared' || result === 'downloaded') {
    try {
      await ctx.store.recordExport(card.id, pkg.createdAt);
      document.getElementById('home-exchange')?.dispatchEvent(new Event('refresh'));
    } catch { toast('Файл створено. Дату створення не вдалося зберегти.'); }
  }
}

export function sendToTrainer(ctx) { return once(() => sendCard(ctx)); }

export function sendToClient(ctx, clientId) { return once(() => sendCard(ctx, clientId)); }

export function saveBackup(ctx) {
  return once(async () => {
    const state = await ctx.store.snapshot();
    const now = Date.now();
    const meta = { ...state.meta, lastBackupAt: now };
    const text = JSON.stringify(buildPackage('backup', selectBackup(state), meta, { now }));
    const res = await deliver(exchangeFileName('копія'), text, {
      title: 'Зберегти копію', hint: 'Надішліть його собі в Telegram («Збережене») або збережіть у «Файли».',
    });
    if (res === 'shared' || res === 'downloaded') {
      await ctx.store.setMeta({ lastBackupAt: now });
      if (res === 'shared') toast('Копію збережено');
      ctx.rerender();
    }
  });
}

/** Панель «Куди додати записи?». → id картки або null (закрили). */
function chooseClient(plan) {
  return new Promise((resolve) => {
    let picked = null;
    const s = sheet((close) => {
      const pick = (id) => () => { picked = id; close(); };
      return h('div', { class: 'stack' },
        h('p', null, `Файл від клієнта «${plan.clientName}». Такої картки ще немає. Куди додати записи?`),
        h('button', { class: 'btn btn-primary btn-big', type: 'button', id: 'import-new-client', onclick: pick('new') },
          `Створити картку «${plan.clientName}»`),
        plan.candidates.length ? h('p', { class: 'muted' }, 'Або це клієнт зі списку:') : null,
        plan.candidates.map((c) => h('button', {
          class: 'btn btn-big', type: 'button', dataset: { client: c.id }, onclick: pick(c.id),
        }, `Це клієнт ${c.name}`)));
    }, { title: 'Новий клієнт' });
    s.closed.then(() => resolve(picked));
  });
}

const KIND_TEXT = {
  backup: 'Це резервна копія — відкрийте її кнопкою «Відновити з копії».',
  exchange: 'Це файл обміну, а не резервна копія — відкрийте його кнопкою «Відкрити файл».',
};

function previewLines(state, changes) {
  const labels = { clients: 'Картки', sessions: 'Записи вправ', settings: 'Налаштування',
    equipment: 'Тренажери', measurements: 'Заміри' };
  const lines = [];
  const describe = (label, counts) => {
    const parts = ['додати', 'змінити', 'видалити']
      .flatMap((word, i) => counts[i] ? [word + ' ' + counts[i]] : []);
    if (parts.length) lines.push(label + ' — ' + parts.join(', '));
  };
  function sets(row) {
    if (!row || row.deleted) return new Map();
    return new Map(tracked(row).setMeta.map((m, i) => [m.id, JSON.stringify(row.sets[i])]));
  }
  for (const [kind, label] of Object.entries(labels)) {
    if (!changes[kind].length) continue;
    const current = new Map(state[kind].map(r => [r.id, r]));
    const counts = [0, 0, 0], setCounts = [0, 0, 0];
    for (const row of changes[kind]) {
      const old = current.get(row.id);
      if (row.deleted) { if (old && !old.deleted) counts[2]++; }
      else if (!old || old.deleted) counts[0]++;
      else counts[1]++;
      if (kind !== 'sessions') continue;
      const before = sets(old), after = sets(row);
      for (const [id, text] of after) {
        if (!before.has(id)) setCounts[0]++;
        else if (before.get(id) !== text) setCounts[1]++;
      }
      for (const id of before.keys()) if (!after.has(id)) setCounts[2]++;
    }
    describe(label, counts);
    describe('Підходи', setCounts);
    if (!counts.some(Boolean)) lines.push(label + ' — оновити позначки видалення');
  }
  if (changes.meta.programs) lines.push('Оновиться програма тренувань на тиждень.');
  if (changes.meta.goals) lines.push('Оновляться цілі тренувань.');
  if (changes.meta.receipts) lines.push('Оновиться дата отримання файлу.');
  if (changes.meta.alternatives) lines.push('Оновляться погоджені тренером заміни вправ.');
  if (changes.meta.gym) lines.push('Оновляться налаштування тренувань.');
  if (Object.keys(changes.meta).some(key => !['gym', 'alternatives', 'goals', 'programs', 'receipts'].includes(key))) lines.push('Оновляться дані профілю телефона.');
  return lines;
}

// Нові значення можна розгорнути списком. Кожну заміну чи видалення
// показуємо до підтвердження і даємо залишити власне значення.
// Вибір обов’язковий лише коли обидва телефони правили те саме поле незалежно.
export function conflictPicker(conflicts, names, online = false) {
  const options = [];
  const source = online ? 'Інший телефон' : 'З файлу';
  const node = conflicts.length ? h('div', { class: 'measure-review' },
    h('strong', null, 'Є різні значення. Виберіть, що зберегти.'),
    conflicts.map(({ row, key, before, after }) => {
      const title = [names.get(row.clientId), formatDate(row.date), metricOf(key)?.label || key].filter(Boolean).join(' · ');
      const text = v => v == null ? 'видалено' : formatValue(key, v);
      const input = h('select', { class: 'input', 'aria-label': title, required: true },
        h('option', { value: '' }, 'Виберіть значення'),
        h('option', { value: 'local' }, 'На телефоні · ' + text(before)),
        h('option', { value: 'file' }, source + ' · ' + text(after)));
      options.push(input);
      return h('label', { class: 'measure-choice' }, h('b', null, title),
        h('span', null, 'На телефоні · ' + text(before) + '\n' + source + ' · ' + text(after)), input);
    })) : null;
  return { node, answers: () => options.map(input => input.value) };
}

function reviewMeasurements(state, changes, plan, conflicts) {
  const byId = new Map(state.measurements.map(m => [m.id, m]));
  const names = new Map([...state.clients, ...changes.clients].map(c => [c.id, c.name]));
  const picker = conflictPicker(conflicts, names);
  const resolved = new Set(conflicts.map(({ row, key }) => row.id + '/' + key));
  const additions = [], choices = [], keep = [];
  const describe = (key, v) => v == null ? 'видалити' : formatValue(key, v);
  for (const [i, row] of changes.measurements.entries()) {
    let old = byId.get(row.id);
    if (plan.adopt) {
      if (row.clientId === state.meta.clientId) continue;
      const moved = byId.get(measurementId(state.meta.clientId, row.date));
      if (moved && row.clientId === plan.targetClientId) old = old ? mergeMeasurement(old, moved) : moved;
    }
    const who = plan.kind === 'backup' ? (names.get(row.clientId) || 'Картка') + ' · ' : '';
    for (const { key, before, after } of measurementDiff(old, row)) {
      if (resolved.has(row.id + '/' + key)) continue;
      const title = who + formatDate(row.date) + ' · ' + (metricOf(key)?.label || key);
      if (before == null && !old?.fieldAt?.[key] && !old?.deleted && old?.clearedAt == null) {
        additions.push(h('div', null, title + ' + ' + describe(key, after)));
        continue;
      }
      const choose = h('select', { class: 'input', 'aria-label': title },
        h('option', { value: 'file' }, after == null ? 'Видалити за файлом' : 'З файлу · ' + describe(key, after)),
        h('option', { value: 'local' }, before == null ? 'Залишити порожнім' : 'Залишити · ' + describe(key, before)));
      choices.push(h('label', { class: 'measure-choice' }, h('b', null, title),
        h('span', null, (before == null ? 'Немає' : describe(key, before)) + ' → ' + describe(key, after)), choose));
      keep.push({ i, key, before, choose });
    }
  }
  const details = additions.length ? h('details', { open: additions.length <= 5 },
    h('summary', null, 'Нові значення · ' + additions.length), additions) : null;
  return {
    node: picker.node || choices.length || details ? h('div', { class: 'measure-review' }, picker.node, choices, details) : null,
    apply() {
      const edits = new Map();
      for (const { i, key, before, choose } of keep) {
        if (choose.value !== 'local') continue;
        const row = changes.measurements[i];
        const values = edits.get(i) || { ...(row.deleted ? {} : row.values) };
        if (before == null) delete values[key]; else values[key] = before;
        edits.set(i, values);
      }
      for (const [i, values] of edits) {
        const row = changes.measurements[i];
        changes.measurements[i] = changeMeasurement(row, { ...row, deleted: false, values });
      }
      if (conflicts.length) resolveMeasurements(changes, conflicts, picker.answers());
    },
  };
}

/**
 * Відкрити файл обміну або копію.
 * opts.expect — які види приймає ця кнопка: ['client-to-trainer'] | ['trainer-to-client'] | ['backup'].
 */
export async function openFile(ctx, { expect = null, title = 'Відкрити файл', clientId = null } = {}) {
  if (busy) return;
  // Вибір файлу — поза блокуванням: старі браузери не кажуть, що вибір скасовано.
  let text;
  try {
    text = await pickFile();
  } catch (err) {
    showMessage(title, `${err.message} Ваші дані не змінено.`);
    return;
  }
  if (text === null) return;
  await once(async () => {

    const meta = await ctx.store.getMeta();
    const parsed = parsePackage(text, { role: meta.role });
    if (!parsed.ok) {
      showMessage(title, `${parsed.error} Ваші дані не змінено.`);
      return;
    }
    const { pkg } = parsed;
    if (expect && !expect.includes(pkg.kind)) {
      showMessage(title, `${pkg.kind === 'backup' ? KIND_TEXT.backup : KIND_TEXT.exchange} Ваші дані не змінено.`);
      return;
    }

    const state = await ctx.store.snapshot();
    const plan = planImport(pkg, state);
    if (plan.error) {
      showMessage(title, `${plan.error} Ваші дані не змінено.`);
      return;
    }

    const opts = {};
    if (pkg.kind === 'client-to-trainer' && clientId && plan.targetClientId && clientId !== plan.targetClientId) {
      const name = state.clients.find(c => c.id === plan.targetClientId)?.name || plan.clientName;
      showMessage(title, 'Це файл картки «' + name + '». Відкрийте її для обміну. Дані не змінено.');
      return;
    }
    if (plan.needsClientChoice) {
      const choice = await chooseClient(clientId
        ? { ...plan, candidates: plan.candidates.filter(c => c.id === clientId) }
        : plan);
      if (!choice) return;
      opts.targetClientId = choice === 'new' ? pkg.client.id : choice;
    }
    const { state: changes, summary, conflicts } = applyImport(pkg, state, opts);
    const lines = previewLines(state, changes);
    if (lines.length || conflicts.length) {
      const targetId = opts.targetClientId || plan.targetClientId;
      const name = state.clients.find(c => c.id === targetId)?.name || plan.clientName;
      const details = [
        (pkg.kind === 'backup' ? 'Копія' : 'Файл') + ' від ' + formatDate(today(new Date(pkg.createdAt)))
          + (name ? ' · ' + name : ''),
        plan.adopt && ('Записи з картки «' + plan.fromName + '» перейдуть у «' + name + '».'),
        pkg.version === 1 && 'Стара копія. Новіші записи в ній замінять відповідні вправи за день цілком.',
        ...lines,
        'У налаштуваннях можна буде скасувати цей імпорт. Він замінить попередню точку відновлення.',
      ].filter(Boolean).join('\n');
      const review = reviewMeasurements(state, changes, plan, conflicts);
      const contents = review.node ? h('div', null, details, review.node) : details;
      if (!await confirmDialog(contents, { ok: pkg.kind === 'backup' ? 'Відновити' : 'Імпортувати' })) return;
      review.apply();
      await ctx.store.importChanges(changes, state);
    }

    const after = await ctx.store.getMeta();
    let msg = conflicts.length ? 'Вибрані значення замірів збережено' : summaryText(summary);
    if (msg === 'Нового нічого' && lines.length) {
      msg = changes.meta.programs ? 'Програму оновлено' : changes.meta.goals ? 'Цілі оновлено' : changes.meta.receipts ? 'Дату отримання файлу оновлено' : 'Дані оновлено';
    }
    let prefix = '';
    if (pkg.kind === 'backup') prefix = 'Копію відновлено. ';
    else if (plan.adopt) prefix = `Ваші записи тепер у картці «${plan.clientName}». `;
    else if (!meta.role && pkg.kind === 'trainer-to-client') prefix = `Вітаємо, ${plan.clientName}! `;
    toast(prefix + msg, { duration: 4000 });

    let target = homeFor(after);
    if (pkg.kind === 'client-to-trainer') {
      target = `#/client/${encodeURIComponent(opts.targetClientId || plan.targetClientId)}`;
    }
    if (location.hash === target) ctx.rerender();
    else ctx.navigate(target);
  });
}

/** Кнопка надсилання для картки клієнта. */
export function sendButton(ctx, clientId) {
  const isClient = ctx.meta.role === 'client';
  return h('button', {
    class: 'btn btn-big', type: 'button', id: 'send-file',
    onclick: () => (isClient ? sendToTrainer(ctx) : sendToClient(ctx, clientId)),
  }, isClient ? 'Надіслати тренеру' : 'Надіслати клієнту');
}

/** Дата створення файла не є підтвердженням доставки. */
export function exchangePanel(ctx, client, onlineButton) {
  const trainer = ctx.meta.role === 'trainer';
  const status = h('div', { class: 'exchange-status' });
  const title = trainer ? 'Відкрити файл від клієнта' : 'Відкрити файл від тренера';
  const open = h('button', { type: 'button', class: 'btn', id: 'open-card-file',
    onclick: () => openFile(ctx, { clientId: client.id, title, expect: [trainer ? 'client-to-trainer' : 'trainer-to-client'] }) }, title);
  const panel = h('div', { class: 'home-exchange card', id: 'home-exchange', hidden: true },
    h('strong', null, 'Обмін · ' + client.name),
    h('div', { class: 'exchange-buttons' }, sendButton(ctx, client.id), open),
    onlineButton, status);
  const stamp = at => new Date(at).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' });
  let sequence = 0;
  panel.addEventListener('refresh', async () => {
    if (panel.hidden) return;
    const seq = ++sequence;
    try {
      const [meta, links, created] = await Promise.all([
        ctx.store.getMeta(), ctx.store.links(), ctx.store.lastExport(client.id),
      ]);
      if (seq !== sequence) return;
      const link = links.find(l => l.id === client.id);
      status.replaceChildren(h('span', null, 'Збережено на цьому пристрої'),
        h('span', null, created ? 'Файл створено · ' + stamp(created) + '. Отримання не підтверджено.' : 'Файл картки ще не створювали'),
        h('span', null, link?.at ? 'Остання перевірка онлайн · ' + stamp(link.at) : 'Онлайн-обмін не підключено'),
        h('span', null, meta.lastBackupAt ? 'Копія журналу від ' + stamp(meta.lastBackupAt) : 'Копії журналу ще немає'));
    } catch { status.textContent = 'Не вдалося прочитати дати обміну.'; }
  });
  return panel;
}

export async function backupBanner(ctx, range = null) {
  const meta = ctx.meta || await ctx.store.getMeta();
  const changes = range ?? (await ctx.store.overview()).range;
  if (!backupDue(meta, changes)) return null;
  return h('div', {
    class: 'card backup-banner', role: 'status',
    style: { background: 'var(--warn-bg)', color: 'var(--warn-text)', display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  },
  h('span', null, 'У журналі є зміни. ' + (meta.lastBackupAt
    ? 'Копія від ' + formatDate(today(new Date(meta.lastBackupAt))) : 'Копії ще немає.')),
  h('button', { class: 'btn', type: 'button', onclick: () => saveBackup(ctx) }, 'Зберегти копію'));
}
