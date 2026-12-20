import { conflictPicker } from './exchange.js';
import { stopPush } from './reminders.js';
import { h, sheet, toast, confirmDialog } from './dom.js';
import { exchange, pairing } from '../core/online.js';

const running = new Set();
const issues = new Set();
const pending = new Set();
function flag(id, needed) {
  if (needed) pending.add(id); else pending.delete(id);
  for (const node of document.querySelectorAll('[data-measure-review]')) {
    if (node.dataset.measureReview === id) node.hidden = !needed;
  }
}

export function pendingMeasurements(client, open = null) {
  const attrs = { dataset: { measureReview: client.id }, hidden: !pending.has(client.id) };
  return open
    ? h('button', { ...attrs, class: 'btn measure-pending', type: 'button', onclick: open }, 'Обмін призупинено · звірити заміри')
    : h('small', { ...attrs, class: 'measure-pending' }, 'Обмін призупинено · звірте заміри');
}
const idle = () => !document.hidden && navigator.onLine && !document.querySelector('[role=dialog], [role=alertdialog], input:focus, textarea:focus');

async function sync(store, link, active, choose) {
  if (running.has(link.id)) throw Error('busy');
  running.add(link.id);
  try {
    const current = (await store.links()).find(l => l.id === link.id);
    if (JSON.stringify(current) !== JSON.stringify(link.at ? link : undefined)) throw Error('stale');
    const result = await exchange(store, link, active, choose);
    await store.changeLink(link.id, result.link, link.at ? link : undefined);
    issues.delete(link.id);
    flag(link.id, false);
    document.getElementById('home-exchange')?.dispatchEvent(new Event('refresh'));
    return result;
  } catch (err) {
    if (['measure-choice', 'measure-cancel'].includes(err.message)) {
      if (link.at && !pending.has(link.id) && !choose) {
        const card = await store.get('clients', link.id);
        if (card && !card.deleted) toast(card.name + ' · відкрийте картку, щоб звірити заміри.', { duration: 6000 });
      }
      if (link.at) flag(link.id, true);
    } else if (err.message !== 'paused') issues.add(link.id);
    throw err;
  } finally { running.delete(link.id); }
}

export function watchOnline(store, render) {
  let checking = false;
  async function poll() {
    if (!idle() || checking) return;
    checking = true;
    try {
      const links = await store.links();
      for (const id of pending) if (!links.some(link => link.id === id)) flag(id, false);
      for (const link of links) {
        if (!idle()) break;
        try {
          const result = await sync(store, link, idle);
          if (result.changed && idle()) {
            const y = window.scrollY;
            await render();
            window.scrollTo(0, y);
            toast('Дані оновлено онлайн');
          }
        } catch { /* повтор після відновлення зв’язку */ }
      }
    } catch { /* сховище тимчасово недоступне */ } finally { checking = false; }
  }
  window.addEventListener('online', poll);
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 30000);
  poll();
}

export function onlineButton(ctx, client) {
  const id = client.id;
  const trainer = ctx.meta.role === 'trainer';
  const btn = (label, onclick) => h('button', { type: 'button', class: 'btn', onclick }, label);
  return btn('Онлайн-синхронізація', async () => {
    const root = h('div', { class: 'stack' });
    const panel = sheet(root, { title: 'Онлайн · ' + client.name });
    const store = ctx.store;
    let busy = false;
    async function run(link) {
      if (busy) return;
      busy = true;
      root.replaceChildren(h('p', null, 'Синхронізація…'));
      try {
        const { changed } = await sync(store, link, () => panel.el.isConnected, async conflicts => {
          const picker = conflictPicker(conflicts, new Map([[id, client.name]]), true);
          const ok = await confirmDialog(picker.node, { ok: 'Зберегти й обмінятися' });
          return ok ? picker.answers() : null;
        });
        if (changed) await ctx.rerender();
        toast('Синхронізовано');
      } catch (err) {
        if (err.message === 'measure-cancel') toast('Обмін скасовано. Заміри збережено без змін.');
        else if (err.message !== 'paused') toast('Обмін не завершено. Перевірте з’єднання, код і картку клієнта.');
      } finally { busy = false; await draw(); }
    }
    async function draw() {
      const link = (await store.links()).find(l => l.id === id);
      root.replaceChildren();
      if (link) {
        root.append(h('strong', null, pending.has(id) ? 'Обмін призупинено. Є різні значення замірів.' : issues.has(id) ? 'Очікуємо на повторну спробу' : 'Синхронізацію увімкнено'),
          h('small', null, link.endpoint + ' · ' + new Date(link.at).toLocaleString('uk-UA')),
          h('p', null, 'Автоматично кожні 30 с, поки журнал відкритий і форми закриті.'),
          btn(pending.has(id) ? 'Звірити заміри' : 'Синхронізувати зараз', () => run(link)));
        if (trainer) root.append(btn('Показати код клієнта', e => {
          const code = [link.endpoint, link.secret, id].join('#');
          e.currentTarget.replaceWith(h('label', null, 'Передайте особисто лише цьому клієнту. Код відкриває доступ до картки.',
            h('textarea', { class: 'input', rows: 5, readonly: true, onclick: e => e.target.select() }, code)));
        }));
        root.append(btn('Відключити цей телефон', async () => {
          if (!await confirmDialog('Зупинити обмін на цьому телефоні? Щоб видалити канал, відкличте код на сервері.', { ok: 'Відключити' })) return;
          if (running.has(id)) return toast('Дочекайтеся завершення обміну');
          const current = (await store.links()).find(l => l.id === id);
          if (current?.secret === link.secret) {
            const prefs = await store.reminder();
            if (prefs?.push && prefs.id === id) {
              await stopPush(store);
              await store.setReminder({ ...prefs, push: false, scheduled: null }, prefs);
            }
            await store.changeLink(id, null, current);
            flag(id, false);
            issues.delete(id);
            document.getElementById('home-exchange')?.dispatchEvent(new Event('refresh'));
          }
          panel.close();
        }));
        return;
      }
      const input = h('input', { type: 'password', class: 'input', autocomplete: 'off', placeholder: 'Вставте код' });
      root.append(h('p', null, 'Спочатку клієнт відкриває файл картки від тренера. Для обміну потрібен налаштований сервер.'),
        h('label', null, trainer ? 'Новий код каналу від адміністратора сервера' : 'Особистий код від тренера', input),
        h('small', null, 'Записи, заміри, програма, цілі й налаштування передаватимуться зашифрованими. PDF залишається на пристрої.'),
        btn('Підключити', async () => {
          let next;
          try { next = pairing(input.value, id, ctx.meta.role); } catch {
            toast('Код не підходить. Перевірте картку та код.'); return;
          }
          if (await confirmDialog('Увімкнути обмін для «' + client.name + '» через ' + next.endpoint + '?', { ok: 'Увімкнути' })) await run(next);
        }));
    }
    await draw();
  });
}
