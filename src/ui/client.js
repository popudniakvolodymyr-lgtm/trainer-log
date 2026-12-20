import { glyph, homeSearch } from './home.js';
import { onlineButton, pendingMeasurements } from './online.js';
// Картка клієнта: меню тренажерів за групами, пошук, секція «Останні».
// renderClient(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() }.
// Тренер і клієнт бачать той самий екран (клієнт — лише свою картку, це перевіряє app.js).
// Кнопка тренажера — значок (equipmentIcon) + назва. Перед переходом на тренажер прокрутка й
// пошуковий запит пишуться в history.state цього кроку ({menu:{scrollY, query}}): «назад» на
// меню їх відновлює (Q6); render повертає { scrollY } — app.js прокручує після вставки.
// Внизу шість вкладок: «Тренажери» (меню), «Сьогодні», «Календар», «Заміри», «М’язи», «Статистика». Вкладка, стан календаря
// й показник графіка замірів живуть у
// history.state.view ({clientId, tab, month, day, metric, scrollY}): перемикання — replaceState, без нових кроків
// історії, тож «назад» з тренажера повертає на ту саму вкладку й місце.
// «Календар» → «Додати запис на цей день»: панель з тим самим меню тренажерів; тренажер відкривається
// з ?date=YYYY-MM-DD (форма підходу вже з цією датою), «назад» — у календар на той день.

import { h, mount, sheet, toast } from './dom.js';
import { GROUPS, today, formatDate } from '../core/model.js';
import { searchExercises, profileOf, recentExercises } from '../core/gym.js';
import { dailyPlan, nextExercise } from './program.js';
import { statsView } from './stats.js';
import { clientHeading } from './goals.js';
import { favoriteStar, workoutPanel } from './gym.js';
import { menuEquipment } from '../core/catalog.js';
import {
  listSessions, reorderDay, listMeasurements, saveMeasurement, deleteMeasurement,
} from './log-data.js';
import { exchangePanel, backupBanner } from './exchange.js';
import { equipmentIcon, adjustmentRows } from '../schemes/index.js';
import { todayView } from './today.js';
import { calendarView } from './calendar.js';
import { musclesView } from './muscles.js';
import { measuresView } from './measures.js';

const RECENT_LIMIT = 6;
const TABS = [['menu', 'Тренажери'], ['today', 'Сьогодні'], ['calendar', 'Календар'], ['measures', 'Заміри'], ['muscles', 'М’язи'], ['stats', 'Статистика']];

const eqHref = (clientId, equipmentId, date = null, ex = null) =>
  `#/client/${encodeURIComponent(clientId)}/eq/${encodeURIComponent(equipmentId)}${ex ? '/' + encodeURIComponent(ex.id) : ''}${date ? `?date=${date}` : ''}`;

/** Кнопка тренажера: назва (власна) і дрібно — назва з сайту, якщо відрізняється. */
function equipmentButton(clientId, eq, muted = false, onLeave = null, date = null, ex = null, summary = null) {
  const sub = ex && ex.name !== eq.name ? eq.name : eq.siteName && eq.siteName !== eq.name ? eq.siteName : null;
  return h('a', {
    class: `eq-btn${muted ? ' is-rare' : ''}`, href: eqHref(clientId, eq.id, date, ex), dataset: { eq: eq.id, exercise: ex?.id || '' },
    onclick: onLeave,
  },
    h('span', { class: 'eq-ico', 'aria-hidden': 'true', html: equipmentIcon(eq, undefined, ex?.id) }),
    h('span', { class: 'eq-text' },
      h('span', { class: 'eq-name' }, ex?.name || eq.name),
      sub ? h('span', { class: 'eq-sub' }, sub) : null,
      summary));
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
  return h('nav', { class: 'client-tabs home-dock', role: 'tablist', 'aria-label': 'Розділ картки' },
    TABS.map(([id, title]) => h('button', {
      class: `client-tab${id === current ? ' is-active' : ''}`, type: 'button', role: 'tab',
      'aria-label': title, 'aria-selected': id === current ? 'true' : 'false', dataset: { tab: id },
      onclick: () => {
        if (id === current) return;
        patchView(clientId, { tab: id, scrollY: undefined });
        rerender();
      },
    }, glyph(id, 23), h('span', null, id === 'menu' ? 'Зал' : title))));
}

function searchInput() {
  return h('input', {
    class: 'input', type: 'search', placeholder: 'Тренажер або вправа', 'aria-label': 'Тренажер або вправа',
    autocomplete: 'off',
  });
}

/**
 * Меню тренажерів за групами + «Останні» і пошук (вкладка «Тренажери» і панель «Додати запис на цей день»).
 * date — посилання ведуть на запис цієї дати. → { body, noMatch, filter() }
 */
function equipmentMenu({ store, meta, clientId, equipment: all, sessions, settings = [], search, onLeave, date = null }) {
  // Сховане й прибране з каталогу — лише якщо на ньому є записи клієнта (П5, П9).
  const menu = menuEquipment(all, sessions);
  const mutedIds = new Set(menu.filter((x) => x.muted).map((x) => x.equipment.id));
  const equipment = menu.map((x) => x.equipment);
  const byId = new Map(equipment.map((e) => [e.id, e]));
  const exercises = new Map();
  for (const eq of equipment) {
    for (const ex of eq.exercises || []) if (!ex.deleted) exercises.set(ex.id, { eq, ex });
  }
  const recent = recentExercises(sessions, date).map(row => exercises.get(row.exerciseId)).filter(Boolean);
  const values = new Map();
  for (const setting of settings) {
    if (!values.has(setting.exerciseId)) values.set(setting.exerciseId, {});
    values.get(setting.exerciseId)[setting.adjustmentId] = setting.value;
  }
  let profile = profileOf(meta, clientId);
  const body = h('div', { class: 'eq-menu' });
  const noMatch = h('p', { class: 'muted', hidden: true }, 'Нічого не знайдено');
  const groups = Object.entries(GROUPS).filter(([group]) => equipment.some(eq => eq.group === group));
  const chips = [['all', 'Усі'], ['favorite', 'Обрані'], ['recent', 'Останні'], ...groups];
  const selected = !date && savedView(clientId).group;
  let group = chips.some(([id]) => id === selected) ? selected : 'all';
  const strip = h('div', { class: 'group-strip', role: 'group', 'aria-label': 'Групи вправ' });
  const pinned = h('div');
  const catalog = h('div');
  const results = h('div');
  body.append(pinned, catalog, results);

  function changed(next) {
    profile = next;
    paintPinned();
    showGroup();
    for (const star of body.querySelectorAll('.gym-star')) {
      star.setAttribute('aria-pressed', String(!!profile[star.dataset.key]?.includes(star.dataset.id)));
    }
  }
  function summary(eq, ex) {
    const target = ex || eq.exercises.find(e => !e.deleted);
    const current = values.get(target?.id);
    if (!current) return null;
    const labels = adjustmentRows(eq, current, null, target.id).filter(r => r.set || r.outOfRange);
    if (!labels.length) return null;
    return h('span', { class: 'eq-settings' }, labels.map(row =>
      h('span', null, row.label + ' · ' + row.value, row.approx
        ? h('small', { title: 'Шкалу треба звірити' }, ' (орієнтовно)') : null)));
  }
  const card = (eq, ex = null, pinned = false) => h('div', { class: 'gym-card' },
    equipmentButton(clientId, eq, mutedIds.has(eq.id), onLeave, date, ex, pinned ? summary(eq, ex) : null),
    favoriteStar({ store, clientId }, profile, eq, ex, changed));
  const section = (title, cards, cls = '') => h('section', { class: 'eq-group ' + cls },
    h('h2', null, title, h('span', { class: 'group-count' }, cards.length)), h('div', { class: 'eq-grid' }, cards));
  function paintPinned() {
    const chosen = [
      ...(profile.favorites || []).map(id => byId.get(id)).filter(Boolean).map(eq => ({ eq })),
      ...(profile.favoriteExercises || []).map(id => exercises.get(id)).filter(Boolean),
    ];
    const displayed = new Set(chosen.map(({ eq, ex }) => ex?.id || eq.exercises.find(e => !e.deleted)?.id));
    const rest = recent.filter(({ ex }) => group === 'recent' || !displayed.has(ex.id)).slice(0, RECENT_LIMIT);
    const tile = ({ eq, ex }) => card(eq, ex, true);
    mount(pinned, chosen.length ? section('Обрані', chosen.map(tile), 'eq-favorites') : null,
      rest.length ? section('Останні', rest.map(tile), 'eq-recent') : null);
  }
  paintPinned();
  for (const [key, title] of groups) {
    const el = section(title, equipment.filter(e => e.group === key).map(e => card(e)));
    el.dataset.group = key;
    catalog.append(el);
  }
  function showGroup() {
    const searching = !!search.value.trim();
    const special = group === 'favorite' || group === 'recent';
    catalog.hidden = searching || special;
    pinned.hidden = searching || (!special && group !== 'all');
    for (const el of catalog.children) el.hidden = group !== 'all' && group !== el.dataset.group;
    for (const el of pinned.children) el.hidden = group !== 'all' && !el.classList.contains(
      group === 'favorite' ? 'eq-favorites' : 'eq-recent');
    for (const btn of strip.children) btn.setAttribute('aria-pressed', String(!searching && group === btn.dataset.group));
    if (!searching) {
      noMatch.hidden = !special || [...pinned.children].some(el => !el.hidden);
      noMatch.textContent = group === 'favorite' ? 'Натисніть зірочку на картці, щоб додати вправу до обраних.'
        : 'Тут з’являться вправи після першого запису.';
    }
  }
  const filter = () => {
    const toolbar = strip.parentElement;
    const stuck = toolbar && toolbar.getBoundingClientRect().top <= (document.getElementById('topbar')?.offsetHeight || 0) + 1;
    const q = search.value.trim();
    showGroup();
    const hits = q ? searchExercises(equipment, q) : [];
    mount(results, hits.length ? section('Результати', hits.map(({ eq, ex }) => card(eq, ex))) : null);
    if (q) {
      noMatch.textContent = 'Нічого не знайдено. Спробуйте іншу назву.';
      noMatch.hidden = !!hits.length;
    }
    if (stuck) body.scrollIntoView({ block: 'start' });
  };
  if (!date) {
    for (const [id, title] of chips) {
      strip.append(h('button', { type: 'button', dataset: { group: id }, onclick: e => {
        group = id;
        patchView(clientId, { group });
        search.value = '';
        paintPinned();
        filter();
        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } }, ['favorite', 'recent'].includes(id) ? glyph(id, 16) : null, title));
    }
    if (group !== 'all') requestAnimationFrame(() => {
      const active = strip.querySelector('[aria-pressed=true]');
      if (active) strip.scrollLeft = active.offsetLeft - 12;
    });
  }
  showGroup();
  search.addEventListener('input', filter);
  return { body, noMatch, filter, strip };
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
      store: ctx.store, meta: ctx.meta, clientId: client.id, equipment: await ctx.store.all('equipment'), sessions, search, onLeave: go, date,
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
    onSave: async (date, values, expected) => {
      await saveMeasurement(ctx.store, { clientId: client.id, date, values, expected });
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
  const content = tab === 'stats'
    ? statsView({ ...common, view, measurements: await listMeasurements(ctx.store, client.id),
      onView: patch => patchView(client.id, patch) })
    : tab === 'muscles'
    ? musclesView({ ...common, view, navigate: ctx.navigate, onView: patch => patchView(client.id, patch) })
    : tab === 'measures'
    ? await measuresTab(ctx, client, view)
    : tab === 'today'
    ? h('div', null, workoutPanel(ctx, common), dailyPlan(ctx, common),
      h('button', { type: 'button', class: 'btn btn-big choose-today',
        onclick: () => openDayMenu(ctx, client, today(), sessions) }, 'Обрати вправу'), todayView(common))
    : calendarView({
      ...common, durations: profileOf(ctx.meta, client.id).durations, view, onView: (patch) => patchView(client.id, patch),
      onAdd: (date) => openDayMenu(ctx, client, date, sessions),
    });
  const screen = h('div', { class: 'screen client-screen' },
    clientHeading(ctx, client, sessions, equipment),
    tabsNav(client.id, tab, ctx.rerender),
    content);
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
        eq: btn ? btn.dataset.eq : null, exercise: btn?.dataset.exercise,
        favorite: !!btn?.closest('.eq-favorites'),
        recent: !!(btn && btn.closest('.eq-recent')),
        top: btn ? Math.round(btn.getBoundingClientRect().top) : null,
      },
    }, '');
  };

  const [equipment, settings] = await Promise.all([store.all('equipment'), store.byClient('settings', client.id)]);
  const { body, noMatch, filter, strip } = equipmentMenu({
    store, meta: ctx.meta, clientId: client.id, equipment, sessions, settings, search, onLeave: remember,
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

  const online = onlineButton(ctx, client);
  const exchange = exchangePanel(ctx, client, online);
  mount(container, h('div', { class: 'screen client-screen gym-home' },
    clientHeading(ctx, client, sessions, equipment, exchange),
    pendingMeasurements(client, () => online.click()), exchange, banner,
    nextExercise(ctx.meta, client.id, sessions, equipment, remember),
    h('div', { class: 'catalog-tools' }, homeSearch(search), strip),
    body, noMatch,
    tabsNav(client.id, 'menu', ctx.rerender)));
  if (saved && saved.eq) {
    // Після вставки в DOM: та сама кнопка — на тому ж місці екрана, хоч би «Останні» й подовшали.
    requestAnimationFrame(() => {
      const btns = [...container.querySelectorAll('.eq-btn')]
        .filter((b) => b.dataset.eq === saved.eq && (!saved.exercise || b.dataset.exercise === saved.exercise) && !b.hidden && b.offsetParent);
      const btn = btns.find(b => !!b.closest('.eq-favorites') === !!saved.favorite && !!b.closest('.eq-recent') === saved.recent) || btns[0];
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
