// Картка клієнта: меню тренажерів за групами, пошук, секція «Останні».
// renderClient(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() }.
// Тренер і клієнт бачать той самий екран (клієнт — лише свою картку, це перевіряє app.js).
// Кнопка тренажера — значок (equipmentIcon) + назва. Перед переходом на тренажер прокрутка й
// пошуковий запит пишуться в history.state цього кроку ({menu:{scrollY, query}}): «назад» на
// меню їх відновлює (Q6); render повертає { scrollY } — app.js прокручує після вставки.
// Вгорі чотири вкладки: «Тренажери» (меню), «Сьогодні», «Календар», «Заміри». Вкладка, стан календаря
// й показник графіка замірів живуть у
// history.state.view ({clientId, tab, month, day, metric, scrollY}): перемикання — replaceState, без нових кроків
// історії, тож «назад» з тренажера повертає на ту саму вкладку й місце.
// «Календар» → «Додати запис на цей день»: панель з тим самим меню тренажерів; тренажер відкривається
// з ?date=YYYY-MM-DD (форма підходу вже з цією датою), «назад» — у календар на той день.

import { h, mount, sheet, toast } from './dom.js';
import { GROUPS, today, formatDate } from '../core/model.js';
import { menuEquipment, matchesSearch } from '../core/catalog.js';
import {
  listSessions, recentEquipmentIds, reorderDay, listMeasurements, saveMeasurement, deleteMeasurement,
} from './log-data.js';
import { sendButton, backupBanner } from './exchange.js';
import { equipmentIcon } from '../schemes/index.js';
import { changeRoleButton } from './settings.js';
import { todayView } from './today.js';
import { calendarView } from './calendar.js';
import { measuresView } from './measures.js';

const RECENT_LIMIT = 6;
const TABS = [['menu', 'Тренажери'], ['today', 'Сьогодні'], ['calendar', 'Календар'], ['measures', 'Заміри']];

const eqHref = (clientId, equipmentId, date = null) =>
  `#/client/${encodeURIComponent(clientId)}/eq/${encodeURIComponent(equipmentId)}${date ? `?date=${date}` : ''}`;

/** Кнопка тренажера: назва (власна) і дрібно — назва з сайту, якщо відрізняється. */
function equipmentButton(clientId, eq, muted = false, onLeave = null, date = null) {
  const sub = eq.siteName && eq.siteName !== eq.name ? eq.siteName : null;
  return h('a', {
    class: `eq-btn${muted ? ' is-rare' : ''}`, href: eqHref(clientId, eq.id, date), dataset: { eq: eq.id },
    onclick: onLeave,
  },
    h('span', { class: 'eq-ico', 'aria-hidden': 'true', html: equipmentIcon(eq) }),
    h('span', { class: 'eq-text' },
      h('span', { class: 'eq-name' }, eq.name),
      sub ? h('span', { class: 'eq-sub' }, sub) : null));
}

/** Збережене місце меню цього кроку історії: { scrollY, query } або null. */
function savedMenu(clientId) {
  const st = typeof history !== 'undefined' ? history.state : null;
  const m = st && typeof st === 'object' ? st.menu : null;
  return m && m.clientId === clientId ? m : null;
}

/** Стан вкладок цього кроку історії для клієнта: { tab, month, day, scrollY } (порожній, якщо його немає). */
function savedView(clientId) {
  const st = typeof history !== 'undefined' ? history.state : null;
  const v = st && typeof st === 'object' ? st.view : null;
  return v && v.clientId === clientId ? v : {};
}

/** Дописує стан вкладок у поточний крок історії (replaceState — нового кроку немає). */
function patchView(clientId, patch) {
  const st = history.state && typeof history.state === 'object' ? history.state : {};
  const next = { ...savedView(clientId), ...patch, clientId };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  history.replaceState({ ...st, view: next }, '');
}

function tabsNav(clientId, current, rerender) {
  return h('nav', { class: 'ex-switch client-tabs', role: 'tablist', 'aria-label': 'Розділ картки' },
    TABS.map(([id, title]) => h('button', {
      class: `ex-tab client-tab${id === current ? ' is-active' : ''}`, type: 'button', role: 'tab',
      'aria-selected': id === current ? 'true' : 'false', dataset: { tab: id },
      onclick: () => {
        if (id === current) return;
        patchView(clientId, { tab: id, scrollY: undefined });
        rerender();
      },
    }, title)));
}

function searchInput() {
  return h('input', {
    class: 'input', type: 'search', placeholder: 'Пошук тренажера', 'aria-label': 'Пошук тренажера',
    autocomplete: 'off',
  });
}

/**
 * Меню тренажерів за групами + «Останні» і пошук (вкладка «Тренажери» і панель «Додати запис на цей день»).
 * date — посилання ведуть на запис цієї дати. → { body, noMatch, filter() }
 */
function equipmentMenu({ clientId, equipment: all, sessions, search, onLeave, date = null }) {
  // Сховане й прибране з каталогу — лише якщо на ньому є записи клієнта (П5, П9).
  const menu = menuEquipment(all, sessions);
  const mutedIds = new Set(menu.filter((x) => x.muted).map((x) => x.equipment.id));
  const equipment = menu.map((x) => x.equipment);
  const byId = new Map(equipment.map((e) => [e.id, e]));
  const recent = recentEquipmentIds(sessions).map((id) => byId.get(id)).filter(Boolean).slice(0, RECENT_LIMIT);

  const body = h('div', { class: 'eq-menu' });
  const noMatch = h('p', { class: 'muted', hidden: true }, 'Тренажер не знайдено');

  const section = (title, items, cls = '') => h('section', { class: `eq-group ${cls}` },
    h('h2', null, title),
    h('div', { class: 'eq-grid' }, items.map((eq) => equipmentButton(clientId, eq, mutedIds.has(eq.id), onLeave, date))));

  const recentSection = recent.length ? section('Останні', recent, 'eq-recent') : null;
  const groupSections = Object.entries(GROUPS).map(([groupId, title]) => {
    const items = equipment.filter((e) => e.group === groupId);
    if (!items.length) return null;
    const el = section(title, items);
    return { el, items, title };
  }).filter(Boolean);

  body.append(...(recentSection ? [recentSection] : []), ...groupSections.map((g) => g.el));

  const filter = () => {
    const q = search.value.trim().toLowerCase();
    if (recentSection) recentSection.hidden = !!q;
    let shown = 0;
    for (const g of groupSections) {
      let any = false;
      g.items.forEach((eq, i) => {
        const hit = matchesSearch(eq, q); // назва, назва з сайту, група: «штанг», «крос»
        g.el.querySelectorAll('.eq-btn')[i].hidden = !hit;
        if (hit) { any = true; shown++; }
      });
      g.el.hidden = !any;
    }
    noMatch.hidden = shown > 0;
  };
  search.addEventListener('input', filter);
  return { body, noMatch, filter };
}

let dayMenuBusy = false;
/**
 * «Додати запис на цей день»: панель з меню тренажерів. Вибір тренажера закриває панель (її крок
 * історії знімається) і відкриває тренажер з ?date= новим кроком — «назад» повертає в календар на цей день.
 */
async function openDayMenu(ctx, client, date, sessions) {
  if (dayMenuBusy) return null;
  dayMenuBusy = true;
  try {
    const search = searchInput();
    let handle = null;
    const go = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (!handle) return;
      const href = e.currentTarget.getAttribute('href');
      // Прокрутка календаря; поки панель відкрита, це крок панелі — при її закритті стан переноситься в крок картки.
      patchView(client.id, { scrollY: window.scrollY });
      handle.close();
      ctx.navigate(href);
    };
    const { body, noMatch } = equipmentMenu({
      clientId: client.id, equipment: await ctx.store.all('equipment'), sessions, search, onLeave: go, date,
    });
    handle = sheet(h('div', { class: 'stack day-menu' }, search, body, noMatch), { title: `Запис на ${formatDate(date)}` });
    handle.closed.then(() => { dayMenuBusy = false; });
    return handle;
  } catch (err) {
    dayMenuBusy = false;
    throw err;
  }
}

/** Вкладка «Заміри»: запис і видалення перемальовують екран на тому ж місці. */
async function measuresTab(ctx, client, view) {
  const measurements = await listMeasurements(ctx.store, client.id);
  const redraw = (text) => {
    patchView(client.id, { scrollY: window.scrollY });
    toast(text);
    ctx.rerender();
  };
  return measuresView({
    measurements, todayStr: today(), view,
    onView: (patch) => patchView(client.id, patch),
    onSave: async (date, values) => {
      await saveMeasurement(ctx.store, { clientId: client.id, date, values });
      redraw(date === today() ? 'Замір збережено' : `Замір на ${formatDate(date)} збережено`);
    },
    onDelete: async (measurement) => {
      await deleteMeasurement(ctx.store, measurement);
      redraw('Замір видалено');
    },
  });
}

/** Вкладки «Сьогодні» й «Календар»: перед переходом на тренажер запам'ятовують прокрутку. */
async function renderDayTab(container, ctx, client, tab, sessions) {
  const equipment = await ctx.store.all('equipment');
  const view = savedView(client.id);
  const leave = () => patchView(client.id, { scrollY: window.scrollY });
  // Вправу перетягнули за ≡: записати новий порядок дня і перемалювати на тому ж місці екрана.
  const reorder = async (daySessions, from, to) => {
    patchView(client.id, { scrollY: window.scrollY });
    try {
      await reorderDay(ctx.store, daySessions, from, to);
    } catch (err) {
      console.error(err);
      toast('Не вдалося зберегти порядок. Спробуйте ще раз.');
    }
    ctx.rerender();
  };
  const common = { clientId: client.id, sessions, equipment, todayStr: today(), onLeave: leave, onReorder: reorder };
  const content = tab === 'measures'
    ? await measuresTab(ctx, client, view)
    : tab === 'today'
    ? todayView(common)
    : calendarView({
      ...common, view, onView: (patch) => patchView(client.id, patch),
      onAdd: (date) => openDayMenu(ctx, client, date, sessions),
    });
  const screen = h('div', { class: 'screen' },
    h('h1', null, client.name),
    tabsNav(client.id, tab, ctx.rerender),
    content,
    ctx.meta.role === 'client' ? h('div', { class: 'stack' }, changeRoleButton(ctx)) : null);
  mount(container, screen);
  // Прокрутка застосовується один раз — при поверненні з тренажера.
  const y = view.scrollY;
  if (Number.isFinite(y)) {
    patchView(client.id, { scrollY: undefined });
    return { scrollY: y };
  }
  return null;
}

export async function renderClient(container, ctx) {
  const { store, params } = ctx;
  const client = params.clientId ? await store.get('clients', params.clientId) : null;
  if (!client || client.deleted) {
    mount(container, h('div', { class: 'screen' },
      h('h1', null, 'Клієнта не знайдено'),
      ctx.meta.role === 'trainer'
        ? h('a', { class: 'btn btn-primary btn-big', href: '#/clients' }, 'До списку клієнтів')
        : null));
    return;
  }

  const sessions = await listSessions(store, client.id);
  const tab = TABS.some(([id]) => id === savedView(client.id).tab) ? savedView(client.id).tab : 'menu';
  if (tab !== 'menu') return renderDayTab(container, ctx, client, tab, sessions);

  const search = searchInput();

  // Перед переходом на тренажер — запам'ятати місце меню в поточному кроці історії:
  // яку кнопку натиснули (і в якій секції) та де вона була на екрані.
  const remember = (e) => {
    const btn = e && e.currentTarget;
    const st = history.state && typeof history.state === 'object' ? history.state : {};
    history.replaceState({
      ...st,
      menu: {
        clientId: client.id, scrollY: window.scrollY, query: search.value,
        eq: btn ? btn.dataset.eq : null,
        recent: !!(btn && btn.closest('.eq-recent')),
        top: btn ? Math.round(btn.getBoundingClientRect().top) : null,
      },
    }, '');
  };

  const { body, noMatch, filter } = equipmentMenu({
    clientId: client.id, equipment: await store.all('equipment'), sessions, search, onLeave: remember,
  });

  // Місце меню застосовується один раз — при поверненні на цей крок; потім стирається,
  // щоб наступні перемальовування (і очищений пошук) його не повертали.
  const saved = savedMenu(client.id);
  if (saved) {
    const { menu, ...rest } = history.state;
    history.replaceState(rest, '');
  }
  if (saved && saved.query) {
    search.value = String(saved.query);
    filter();
  }

  const banner = await backupBanner(ctx);

  mount(container, h('div', { class: 'screen' },
    h('h1', null, client.name),
    tabsNav(client.id, 'menu', ctx.rerender),
    banner,
    sendButton(ctx, client.id),
    search,
    body,
    noMatch,
    ctx.meta.role === 'client' ? h('div', { class: 'stack' }, changeRoleButton(ctx)) : null));
  if (saved && saved.eq) {
    // Після вставки в DOM: та сама кнопка — на тому ж місці екрана, хоч би «Останні» й подовшали.
    requestAnimationFrame(() => {
      const btns = [...container.querySelectorAll('.eq-btn')]
        .filter((b) => b.dataset.eq === saved.eq && !b.hidden && b.offsetParent);
      const btn = btns.find((b) => !!b.closest('.eq-recent') === saved.recent) || btns[0];
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const top = Number.isFinite(saved.top) ? saved.top : (window.innerHeight - rect.height) / 2;
      window.scrollTo(0, Math.max(0, window.scrollY + rect.top - top));
      const after = btn.getBoundingClientRect();
      if (after.top < 0 || after.bottom > window.innerHeight) btn.scrollIntoView({ block: 'center' });
    });
  }
  return saved && Number.isFinite(saved.scrollY) ? { scrollY: saved.scrollY } : null;
}
