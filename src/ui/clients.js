import { homeHeader, homeSearch } from './home.js';
// Список клієнтів (тренер): додати, перейменувати, видалити з підтвердженням, пошук.
// renderClients(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() }.

import { h, mount, sheet, toast, confirmDialog } from './dom.js';
import { profileOf, workoutChange, recentExercises } from '../core/gym.js';
import { programFor, weekday } from '../core/program.js';
import { restLabel, clearClientTimers } from './clock.js';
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

  const view = history.state?.trainerList || {};
  let filter = view.filter || 'all';
  const archived = c => !!profileOf(ctx.meta, c.id).archived;
  const active = clients.filter(c => !archived(c) && profileOf(ctx.meta, c.id).started);
  const remember = (query = search.value, scrollY = window.scrollY) => {
    history.replaceState({ ...history.state, trainerList: { query, filter, scrollY } }, '');
  };
  const addClient = () => openNameSheet({
    title: 'Новий клієнт',
    submitText: 'Додати',
    onSubmit: async (name) => {
      await store.put('clients', { id: uuid(), name });
      filter = 'all';
      remember('', 0);
      toast('Клієнта додано');
      await rerender();
    },
  });

  const sessions = await store.all('sessions', { withDeleted: true });
  const banner = await backupBanner(ctx, sessions);

  const header = homeHeader('Клієнти', 'Клієнтів · ' + clients.filter(c => !archived(c)).length + (active.length ? '   ·   У залі ' + active.length : ''));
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
    autocomplete: 'off', value: view.query || '',
  });

  async function changeArchive(client) {
    const hide = !archived(client);
    const started = profileOf(ctx.meta, client.id).started;
    if (hide && started && !await confirmDialog('Завершити відлік тренування та перенести картку в архів? Записи збережуться.',
      { ok: 'Завершити й архівувати' })) return;
    try {
      await store.updateGym(client.id, old => {
        if (old.started !== started || !!old.archived === hide) throw new Error('Картку змінено');
        return { ...(started && hide ? workoutChange(old) : {}), archived: hide };
      });
      if (hide) clearClientTimers(client.id);
      remember();
      await rerender();
      toast(hide ? 'Картку переміщено до архіву' : 'Картку відновлено');
    } catch { toast('Стан картки змінився. Оновіть список.'); }
  }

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
    h('button', { class: 'btn btn-big client-archive', type: 'button',
      onclick: () => { close(); changeArchive(client); } },
    archived(client) ? 'Повернути з архіву' : 'Перемістити в архів'),
    h('small', { class: 'muted' }, 'Архів приховує картку з основного списку на цьому телефоні. Усі записи зберігаються.'),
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
          clearClientTimers(client.id);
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
  const dateIndex = weekday(now);
  const exerciseNames = new Map();
  if (active.length) for (const eq of await store.all('equipment')) {
    for (const ex of eq.exercises) if (!ex.deleted) exerciseNames.set(ex.id, ex.name);
  }
  const here = active.length ? h('section', { class: 'active-clients' },
    h('h2', null, 'Зараз у залі'),
    h('div', { class: 'active-list' }, active.map(client => {
      const session = recentExercises(byClient.get(client.id), now).find(s => s.date === now && exerciseNames.has(s.exerciseId));
      const path = '#/client/' + encodeURIComponent(client.id);
      const label = restLabel(client.id);
      return h('a', { class: 'active-client', onclick: () => remember(), dataset: { clientId: client.id },
        href: session ? path + '/eq/' + encodeURIComponent(session.equipmentId) + '/' + encodeURIComponent(session.exerciseId) : path },
      h('strong', null, client.name),
      h('span', { class: 'active-rest', dataset: { restOwner: client.id }, hidden: !label }, label),
      h('small', null, session ? exerciseNames.get(session.exerciseId) : 'До картки'));
    }))) : null;

  function card(client) {
    const receipt = ctx.meta.receipts?.[client.id];
    const { last, count, status, gap, source } = activity(byClient.get(client.id), now, receipt);
    const imported = receipt ? today(new Date(receipt.updatedAt)) : null;
    const recent = gap === 0 ? 'Сьогодні' : gap === 1 ? 'Вчора' : formatDate(last);
    const hint = status === 'break' ? 'Перерва · ' + gap + ' дн.'
      : status === 'stale' ? (receipt ? 'Оновіть дані' : 'Без записів · ' + gap + ' дн.') : null;
    return h('a', { class: 'client-link client-activity', onclick: () => remember(), href: '#/client/' + encodeURIComponent(client.id) },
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
    planned: !!programFor(ctx.meta, client.id)[dateIndex].length,
    worked: byClient.get(client.id).some(s => !s.deleted && s.date === now && s.sets?.length),
    el: h('li', { class: 'client-row', dataset: { clientId: client.id } },
      card(client),
      h('button', {
        class: 'btn-icon', type: 'button', 'aria-label': `Дії: ${client.name}`, onclick: () => rowActions(client),
      }, '⋯')),
  }));
  list.append(...rows.map((r) => r.el));

  const options = [['all', 'Усі'], ['planned', 'План на сьогодні'], ['worked', 'Є записи сьогодні'], ['archive', 'Архів']];
  if (!options.some(([key]) => key === filter)) filter = 'all';
  const filters = h('div', { class: 'group-strip client-filters', role: 'group', 'aria-label': 'Список клієнтів' },
    options.map(([key, label]) => h('button', { type: 'button', dataset: { filter: key },
      onclick: () => { filter = key; apply(); remember(); } }, label)));
  function apply() {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const r of rows) {
      const hit = archived(r.client) === (filter === 'archive')
        && (filter === 'all' || filter === 'archive' || r[filter])
        && (!q || r.client.name.toLowerCase().includes(q));
      r.el.hidden = !hit;
      if (hit) shown++;
    }
    if (here) here.hidden = !!q || filter !== 'all';
    for (const item of filters.children) item.setAttribute('aria-pressed', String(item.dataset.filter === filter));
    noMatch.hidden = shown > 0;
    noMatch.textContent = q ? 'Нікого не знайдено' : filter === 'archive' ? 'Архів порожній' : 'За цим фільтром карток немає';
  }
  apply();
  search.addEventListener('input', () => { apply(); remember(); });

  mount(container, h('div', { class: 'screen has-bar trainer-home' },
    header,
    banner,
    here,
    homeSearch(search),
    filters,
    list,
    noMatch,
    h('div', { class: 'log-bar' },
      h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: addClient }, '+ Додати клієнта'))));
  if (filter !== 'all') requestAnimationFrame(() => {
    const selected = filters.querySelector('[aria-pressed=true]');
    filters.scrollLeft = selected.offsetLeft - 12;
  });
  return { scrollY: view.scrollY || 0 };
}
