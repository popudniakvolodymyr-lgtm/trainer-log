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
  backupDue, summaryText, exchangeFileName,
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
    if (res === 'shared') toast('Готово');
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

/** Клієнт → тренер: свої записи й налаштування. */
export function sendToTrainer(ctx) {
  return once(async () => {
    const state = await ctx.store.snapshot();
    const data = selectForTrainer(state);
    if (!data.clients.length) throw new Error('Немає вашої картки. Почніть з «Я клієнт».');
    const text = JSON.stringify(buildPackage('client-to-trainer', data, state.meta));
    await deliver(exchangeFileName(data.clients[0].name), text, {
      title: 'Надіслати тренеру', hint: sendHint('тренеру'),
    });
  });
}

/** Тренер → клієнт: картка клієнта, його записи й налаштування, поточний каталог тренажерів. */
export function sendToClient(ctx, clientId) {
  return once(async () => {
    const state = await ctx.store.snapshot();
    const data = selectForClient(state, clientId);
    if (!data.clients.length || data.clients[0].deleted) throw new Error('Клієнта не знайдено.');
    const text = JSON.stringify(buildPackage('trainer-to-client', data, state.meta));
    await deliver(exchangeFileName(data.clients[0].name), text, {
      title: 'Надіслати клієнту', hint: sendHint('клієнту'),
    });
  });
}

/** Резервна копія всіх даних телефона (з роллю). */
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
function reviewMeasurements(state, changes, plan) {
  const byId = new Map(state.measurements.map(m => [m.id, m]));
  const names = new Map([...state.clients, ...changes.clients].map(c => [c.id, c.name]));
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
    node: choices.length || details ? h('div', { class: 'measure-review' }, choices, details) : null,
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
    },
  };
}

/**
 * Відкрити файл обміну або копію.
 * opts.expect — які види приймає ця кнопка: ['client-to-trainer'] | ['trainer-to-client'] | ['backup'].
 */
export async function openFile(ctx, { expect = null, title = 'Відкрити файл' } = {}) {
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
    if (plan.needsClientChoice) {
      const choice = await chooseClient(plan);
      if (!choice) return;
      opts.targetClientId = choice === 'new' ? pkg.client.id : choice;
    }
    const { state: changes, summary } = applyImport(pkg, state, opts);
    const lines = previewLines(state, changes);
    if (lines.length) {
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
      const review = reviewMeasurements(state, changes, plan);
      const contents = review.node ? h('div', null, details, review.node) : details;
      if (!await confirmDialog(contents, { ok: pkg.kind === 'backup' ? 'Відновити' : 'Імпортувати' })) return;
      review.apply();
      await ctx.store.importChanges(changes, state);
    }

    const after = await ctx.store.getMeta();
    let msg = summaryText(summary);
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

/** Плашка «Давно не зберігали копію» — якщо понад 14 днів і є нові записи. */
export async function backupBanner(ctx, allSessions = null) {
  const meta = await ctx.store.getMeta();
  const sessions = allSessions ?? await ctx.store.all('sessions', { withDeleted: true });
  if (!backupDue(meta, sessions)) return null;
  return h('div', {
    class: 'card backup-banner', role: 'status',
    style: { background: 'var(--warn-bg)', color: 'var(--warn-text)', display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  },
  h('span', null, 'Давно не зберігали копію'),
  h('button', { class: 'btn', type: 'button', onclick: () => saveBackup(ctx) }, 'Зберегти копію'));
}
