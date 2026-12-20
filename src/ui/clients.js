import { homeHeader, homeSearch } from './home.js';
// Список клієнтів (тренер): додати, перейменувати, видалити з підтвердженням, пошук.
// renderClients(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() }.

import { h, mount, sheet, toast, confirmDialog } from './dom.js';
import { activity } from '../core/goals.js';
import { uuid, today, formatDate } from '../core/model.js';
import { deleteClient } from './log-data.js';
import { backupBanner } from './exchange.js';

const NAME_MAX = 60;

const cleanName = (raw) => String(raw || '').trim().replace(/\s+/g, ' ');
const byName = (a, b) => a.name.localeCompare(b.name, 'uk');

/** Панель з полем імені. onSubmit(name) → Promise; помилка показується під полем. */
function openNameSheet({ title, initial = '', submitText, onSubmit }) {
  const input = h('input', {
    class: 'input', type: 'text', id: 'client-name', maxlength: NAME_MAX, value: initial,
    placeholder: 'Ім\'я клієнта', autocomplete: 'off', enterkeyhint: 'done',
  });
  const error = h('p', { class: 'field-error', role: 'alert' });
  input.addEventListener('input', () => { error.textContent = ''; });
  let busy = false;
  const form = h('form', {
    class: 'form', novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      const name = cleanName(input.value);
      if (!name) {
        error.textContent = 'Вкажіть ім\'я клієнта';
        input.focus();
        return;
      }
      busy = true;
      try {
        await onSubmit(name);
        handle.close();
      } catch (err) {
        console.error(err);
        toast('Не вдалося зберегти. Спробуйте ще раз.');
      } finally {
        busy = false;
      }
    },
  },
  h('label', { class: 'label', for: 'client-name' }, 'Ім\'я'),
  input,
  error,
  h('button', { class: 'btn btn-primary btn-big', type: 'submit' }, submitText));
  const handle = sheet(form, { title });
  setTimeout(() => { input.focus(); input.select(); }, 50);
  return handle;
}

export async function renderClients(container, ctx) {
  const { store, rerender } = ctx;
  const clients = (await store.all('clients')).sort(byName);

  const addClient = () => openNameSheet({
    title: 'Новий клієнт',
    submitText: 'Додати',
    onSubmit: async (name) => {
      await store.put('clients', { id: uuid(), name });
      toast('Клієнта додано');
      await rerender();
    },
  });

  const sessions = await store.all('sessions', { withDeleted: true });
  const banner = await backupBanner(ctx, sessions);

  const header = homeHeader('Клієнти', 'Усього клієнтів · ' + clients.length);
  if (!clients.length) {
    mount(container, h('div', { class: 'screen trainer-home' },
      header,
      banner,
      h('div', { class: 'card empty-state' },
        h('h2', null, 'Додайте першого клієнта'),
        h('p', { class: 'muted' }, 'Для кожного клієнта ведуться записи підходів, графіки і налаштування тренажерів.'),
        h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: addClient }, 'Додати клієнта'))));
    return;
  }

  const list = h('ul', { class: 'client-list' });
  const noMatch = h('p', { class: 'muted', hidden: true }, 'Нікого не знайдено');
  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Пошук за іменем', 'aria-label': 'Пошук клієнта',
    autocomplete: 'off',
  });

  const rowActions = (client) => sheet((close) => h('div', { class: 'stack' },
    h('button', {
      class: 'btn btn-big', type: 'button',
      onclick: () => {
        close();
        openNameSheet({
          title: 'Перейменувати', initial: client.name, submitText: 'Зберегти',
          onSubmit: async (name) => {
            await store.put('clients', { ...client, name });
            toast('Збережено');
            await rerender();
          },
        });
      },
    }, 'Перейменувати'),
    h('button', {
      class: 'btn btn-danger btn-big', type: 'button',
      onclick: async () => {
        close();
        const ok = await confirmDialog(
          `Видалити клієнта «${client.name}» разом з усіма його записами й налаштуваннями? Це не можна скасувати.`,
          { ok: 'Видалити', danger: true });
        if (!ok) return;
        try {
          await deleteClient(store, client.id);
          toast('Клієнта видалено');
          await rerender();
        } catch (err) {
          console.error(err);
          toast('Не вдалося видалити. Спробуйте ще раз.');
        }
      },
    }, 'Видалити')), { title: client.name });

  const byClient = new Map(clients.map(c => [c.id, []]));
  for (const session of sessions) byClient.get(session.clientId)?.push(session);
  const now = today();
  function card(client) {
    const receipt = ctx.meta.receipts?.[client.id];
    const { last, count, status, gap, source } = activity(byClient.get(client.id), now, receipt);
    const imported = receipt ? today(new Date(receipt.updatedAt)) : null;
    const recent = gap === 0 ? 'Сьогодні' : gap === 1 ? 'Вчора' : formatDate(last);
    const hint = status === 'break' ? 'Перерва · ' + gap + ' дн.'
      : status === 'stale' ? (receipt ? 'Оновіть дані' : 'Без записів · ' + gap + ' дн.') : null;
    return h('a', { class: 'client-link client-activity', href: '#/client/' + encodeURIComponent(client.id) },
      h('span', { class: 'goal-line' }, h('strong', { class: 'client-name' }, h('span', { class: 'client-initial', 'aria-hidden': 'true' }, Array.from(client.name)[0]?.toLocaleUpperCase('uk')), client.name),
        hint ? h('span', { class: 'activity-badge ' + status }, hint) : null),
      h('span', { class: 'activity-metrics' },
        h('span', null, 'Останнє тренування', h('b', null, last ? recent : 'Немає записів')),
        h('span', null, 'За місяць', h('b', null, count))),
      h('small', null, imported ? 'Файл отримано ' + formatDate(imported)
        + (source !== imported ? ' · створено ' + formatDate(source) : '') : 'Файл ще не отримано'));
  }

  const rows = clients.map((client) => ({
    client,
    el: h('li', { class: 'client-row' },
      card(client),
      h('button', {
        class: 'btn-icon', type: 'button', 'aria-label': `Дії: ${client.name}`, onclick: () => rowActions(client),
      }, '⋯')),
  }));
  list.append(...rows.map((r) => r.el));

  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const r of rows) {
      const hit = !q || r.client.name.toLowerCase().includes(q);
      r.el.hidden = !hit;
      if (hit) shown++;
    }
    noMatch.hidden = shown > 0;
  });

  mount(container, h('div', { class: 'screen has-bar trainer-home' },
    header,
    banner,
    homeSearch(search),
    list,
    noMatch,
    h('div', { class: 'log-bar' },
      h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: addClient }, '+ Додати клієнта'))));
}
