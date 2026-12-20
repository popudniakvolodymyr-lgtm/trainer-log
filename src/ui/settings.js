import { clearClientTimers } from './clock.js';
import { reminderCard, stopPush } from './reminders.js';
// Екран «Налаштування»: роль, місце під обмін файлами й копію, про програму.

import { h, mount, toast, sheet, confirmDialog } from './dom.js';
import { installHint, isStandalone } from './start.js';
import { formatDate, today, localRecordCounts } from '../core/model.js';
import { sendToTrainer, openFile, saveBackup, backupBanner } from './exchange.js';

const action = (id, text, onclick, primary = false) => h('button', {
  class: `btn btn-big${primary ? ' btn-primary' : ''}`, type: 'button', id, onclick,
}, text);

const dateOf = (ms) => formatDate(today(new Date(ms)));

// --- «Змінити роль» (W7) ---------------------------------------------------------------

const plural = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/** «2 клієнти, 15 підходів…» — що саме зникне. */
function recordsText(info) {
  const parts = [];
  if (info.clients) parts.push(`${info.clients} ${plural(info.clients, 'клієнт', 'клієнти', 'клієнтів')}`);
  if (info.days) parts.push(`${info.days} ${plural(info.days, 'день тренувань', 'дні тренувань', 'днів тренувань')}`);
  if (info.settings) parts.push(`${info.settings} ${plural(info.settings, 'налаштування', 'налаштування', 'налаштувань')}`);
  if (info.measurements) parts.push(`${info.measurements} ${plural(info.measurements, 'замір', 'заміри', 'замірів')}`);
  if (info.equipment) parts.push(`${info.equipment} ${plural(info.equipment, 'змінений тренажер', 'змінені тренажери', 'змінених тренажерів')}`);
  if (info.programs) parts.push(info.programs + ' ' + plural(info.programs, 'програма', 'програми', 'програм'));
  if (info.goals) parts.push(info.goals + ' ' + plural(info.goals, 'ціль', 'цілі', 'цілей'));
  if (info.alternatives) parts.push('заміни вправ');
  if (info.favorites) parts.push('обране (' + info.favorites + ')');
  if (info.gym) parts.push('параметри тренувань');
  if (info.links) parts.push('онлайн-підключення');
  if (info.reminder) parts.push('нагадування');
  return parts.join(', ');
}

/** Скільки різних дат тренувань серед невидалених записів. */
function trainingDays(sessions) {
  return new Set((sessions || []).filter((x) => x && !x.deleted && x.date).map((x) => x.date)).size;
}

/**
 * Попередження перед будь-якою зміною ролі: «Зберегти копію», підтвердження.
 * → Promise<bool> (true — прибрати записи)
 */
export function askRoleChange(info, ctx) {
  return new Promise((resolve) => {
    let answered = false;
    let saved = false;
    let saving = false;
    const records = recordsText(info);
    const answer = (v) => { if (!answered) { answered = true; resolve(v); } };
    const handle = sheet((close) => h('div', { class: 'stack', id: 'role-change' },
      h('p', null, h('b', null, info.name ? 'Картка «' + info.name + '»' : 'Журнал тренера')),
      h('p', null, 'Зміна ролі очистить увесь журнал на цьому телефоні та точку відновлення.'),
      records ? h('p', null, 'На телефоні є ', h('strong', null, records), '.') : null,
      h('p', { class: 'muted' }, 'Спочатку збережіть копію. Відкрити її можна через «Відновити з копії».'),
      info.links || info.reminder ? h('small', null, 'Нагадування та онлайн-обмін потрібно буде підключити знову.') : null,
      h('button', { class: 'btn btn-big', type: 'button', id: 'role-keep', onclick: () => close() }, 'Залишитись'),
      h('button', {
        class: 'btn btn-primary btn-big', type: 'button', id: 'role-save-copy',
        onclick: async (event) => {
          const button = event.currentTarget;
          if (saving) return;
          saving = button.disabled = true;
          try {
            const before = (await ctx.store.getMeta()).lastBackupAt;
            await saveBackup(ctx);
            const after = (await ctx.store.getMeta()).lastBackupAt;
            if (after && after !== before) {
              saved = true;
              button.textContent = 'Копію створено · Зберегти ще раз';
            }
          } finally { saving = button.disabled = false; }
        },
      }, 'Зберегти копію'),
      h('button', {
        class: 'btn btn-danger btn-big', type: 'button', id: 'role-confirm',
        onclick: async () => {
          if (saving) return;
          const ok = await confirmDialog(saved
            ? 'Прибрати всі записи з цього телефона і вибрати роль заново?'
            : 'Копію не збережено — записи зникнуть назавжди. Прибрати їх і вибрати роль заново?',
          { ok: 'Прибрати', danger: true });
          if (!ok || !handle.el.isConnected) return;
          answer(true);
          close();
        },
      }, 'Очистити журнал і змінити роль')),
    { title: 'Змінити роль' });
    handle.closed.then(() => answer(false));
  });
}

/**
 * Підтвердження обов’язкове навіть до першого підходу.
 * ui.ask(info, ctx) → Promise<bool>; info — localRecordCounts.
 */
export async function changeRole(ctx, { ask = askRoleChange } = {}) {
  const state = await ctx.store.snapshot();
  // sessions — записи вправ; у попередженні — різні дні тренувань (days).
  const info = localRecordCounts(state, state.meta || ctx.meta);
  info.days = trainingDays(state.sessions);
  const meta = state.meta || ctx.meta;
  info.name = meta.role === 'client' ? state.clients.find(c => c.id === meta.clientId)?.name : meta.trainerName;
  const links = await ctx.store.links?.() || [];
  const reminder = await ctx.store.reminder?.();
  info.links = links.length;
  info.reminder = !!reminder?.enabled;
  if (!await ask(info, ctx)) return false;
  await ctx.store.clearAll(state, { links, reminder });
  clearClientTimers();
  if (reminder?.push) await stopPush(ctx.store, { reminder, link: links.find(l => l.id === reminder.id) });
  ctx.navigate('#/start');
  return true;
}

/** Кнопка «Змінити роль» (налаштування, низ головного екрана тренера й клієнта). */
export function changeRoleButton(ctx, { id = 'change-role' } = {}) {
  let busy = false;
  return h('button', {
    class: 'btn btn-big', type: 'button', id,
    onclick: async () => {
      if (busy) return;
      busy = true;
      try {
        await changeRole(ctx);
      } catch (err) {
        console.error(err);
        toast(err.message?.startsWith('Дані змінилися') ? err.message : 'Не вдалося змінити роль. Спробуйте ще раз.');
      } finally {
        busy = false;
      }
    },
  }, 'Змінити роль');
}

export async function renderSettings(container, ctx) {
  const { store, meta } = ctx;
  const role = meta.role;
  let roleText = 'Роль ще не вибрано';
  if (role === 'trainer') roleText = 'Ви — тренер';
  if (role === 'client') {
    const me = meta.clientId ? await store.get('clients', meta.clientId) : null;
    roleText = `Ви — клієнт${me ? `: ${me.name}` : ''}`;
  }

  let persisted = null;
  try {
    if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted();
  } catch { /* немає — не страшно */ }

  let trainerBlock = null;
  if (role === 'trainer') {
    const input = h('input', {
      class: 'input', type: 'text', id: 'trainer-name', maxlength: 60,
      value: meta.trainerName || '', placeholder: 'Як вас підписати у файлах',
    });
    trainerBlock = h('form', {
      class: 'form',
      onsubmit: async (e) => {
        e.preventDefault();
        const name = input.value.trim().replace(/\s+/g, ' ');
        await store.setMeta({ trainerName: name || null });
        toast('Збережено');
      },
    },
    h('label', { class: 'label', for: 'trainer-name' }, 'Ваше ім\'я (необов\'язково)'),
    input,
    h('button', { class: 'btn', type: 'submit' }, 'Зберегти ім\'я'));
  }

  const exchange = role === 'client'
    ? [action('send-file', 'Надіслати тренеру', () => sendToTrainer(ctx), true),
      action('open-file', 'Відкрити файл від тренера',
        () => openFile(ctx, { expect: ['trainer-to-client'], title: 'Файл від тренера' }))]
    : [action('open-file', 'Відкрити файл від клієнта',
      () => openFile(ctx, { expect: ['client-to-trainer'], title: 'Файл від клієнта' }), true),
    h('p', { class: 'muted' }, 'Щоб надіслати клієнту його записи, відкрийте його картку → «Надіслати клієнту».')];
  const banner = await backupBanner(ctx);
  const point = await store.lastImport();
  const undo = point && action('undo-import', 'Скасувати останній імпорт', async () => {
    try {
      const state = await store.snapshot();
      const ok = await confirmDialog(
        'Повернути всі дані телефона до стану перед імпортом ' + new Date(point).toLocaleString('uk-UA')
        + '? Усі пізніші зміни на цьому телефоні також зникнуть. Спершу можна зберегти копію.',
        { ok: 'Повернути', danger: true });
      if (!ok) return;
      await store.undoImport(point, state);
      toast('Відновлено стан до імпорту');
      ctx.navigate('#/start');
    } catch (err) { toast(err.message || 'Не вдалося скасувати імпорт'); }
  });

  const equipmentBlock = role === 'trainer'
    ? h('section', { class: 'card', id: 'settings-equipment' },
      h('h2', null, 'Тренажери'),
      h('p', { class: 'muted' }, 'Назви, вправи, регулювання; сховати непотрібні або додати свій.'),
      h('a', { class: 'btn btn-big', href: '#/equipment', id: 'equipment-link' }, 'Тренажери'))
    : null;

  mount(container,
    h('div', { class: 'settings' },
      h('h1', null, 'Налаштування'),
      h('section', { class: 'card' },
        h('h2', null, 'Роль'),
        h('p', { id: 'role-text' }, roleText),
        trainerBlock,
        role ? changeRoleButton(ctx) : null),
      h('section', { class: 'card', id: 'settings-exchange' },
        h('h2', null, 'Обмін і копія'),
        h('div', { class: 'stack', id: 'exchange-actions' }, exchange),
        banner,
        h('div', { class: 'stack', id: 'backup-actions' },
          undo,
          action('save-backup', 'Зберегти копію', () => saveBackup(ctx)),
          action('restore-backup', 'Відновити з копії',
            () => openFile(ctx, { expect: ['backup'], title: 'Відновити з копії' }))),
        h('p', { class: 'muted' }, meta.lastBackupAt
          ? `Остання копія: ${dateOf(meta.lastBackupAt)}`
          : 'Копію ще не зберігали.')),
      role ? await reminderCard(ctx) : null,
      equipmentBlock,
      h('section', { class: 'card' },
        h('h2', null, 'Про програму'),
        h('p', null, 'Журнал працює офлайн. Онлайн-обмін і сповіщення підключаються окремо.'),
        h('p', { class: 'muted' }, persisted === true
          ? 'Браузер не стиратиме дані програми.'
          : 'Браузер може очистити дані, якщо забракне місця, — зберігайте копію.')),
      isStandalone() ? null : installHint()));
}
