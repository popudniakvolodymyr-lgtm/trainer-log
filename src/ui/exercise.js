import { benchButton } from './bench.js';
// Екран вправи: перемикач вправ, схема (малює таск 03), графік, запис підходу, історія.
// renderExercise(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() },
// params = { clientId, equipmentId, exerciseId?, date? } — date ('YYYY-MM-DD', з ?date= у хеші, перевіряє
// app.js): запис на цей день з «Календаря»; форма нового підходу відкривається вже з цією датою.
// Після запису, правки й видалення підходу екран перемальовується на тій самій прокрутці.

import { h, mount, toast, sheet, confirmDialog } from './dom.js';
import { formatDate, formatSetLine, weightStep, today, exerciseWeightMode, choiceAdjustments } from '../core/model.js';
import { verifyScale } from './equipment.js';
import { exerciseChart } from './chart.js';
import { settingEvents } from '../core/revisions.js';
import { renderScheme, valueLabel } from '../schemes/index.js';
import { openSetForm } from './log-form.js';
import { comparison } from './stats.js';
import { plannedToday, prescription } from './program.js';
import { planProgress, substitutionOptions } from '../core/program.js';
import { analyse } from '../core/stats.js';
import { exerciseTools, favoriteStar } from './gym.js';
import { profileOf } from '../core/gym.js';
import { exerciseTabs, repsOnly } from '../core/catalog.js';
import { restAfterSet } from './clock.js';
import {
  listSessions, lastSet, addSet, updateSet, deleteSet, settingValues,
  formChoices, saveChoices,
} from './log-data.js';

async function showSettingsHistory(store, clientId, equipment, exerciseId, date) {
  const rows = (await store.byClient('settings', clientId, { withDeleted: true }))
    .filter(r => r.exerciseId === exerciseId && r.equipmentId === equipment.id);
  const events = rows.flatMap(r => {
    const adj = equipment.adjustments.find(a => a.id === r.adjustmentId);
    return settingEvents(r).map(e => {
      const name = adj?.label || r.adjustmentId;
      const label = adj && !adj.deleted ? valueLabel(adj, e.value) : null;
      const value = e.value == null ? 'скинуто'
        : !label || label === 'не вибрано' ? String(e.value) : label;
      return { ...e, id: r.adjustmentId, text: name + ' — ' + value, day: today(new Date(e.updatedAt)) };
    });
  }).sort((a, b) => b.updatedAt - a.updatedAt);
  const picker = h('input', { type: 'date', class: 'input', value: date, max: today(), 'aria-label': 'Дата налаштувань' });
  const result = h('div', { class: 'stack' });
  function draw() {
    const day = picker.value;
    const last = new Map();
    for (const e of events) if (e.day <= day && !last.has(e.id)) last.set(e.id, e);
    const changes = events.filter(e => e.day === day);
    result.replaceChildren(
      h('h3', null, 'Стан на кінець дня'),
      ...[...last.values()].map(e => h('div', null, e.text)),
      ...(!last.size ? [h('p', { class: 'muted' }, 'Немає даних на цю дату.')] : []),
      h('h3', null, 'Зміни за день'),
      ...changes.map(e => h('div', null,
        new Date(e.updatedAt).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
        ' · ', e.text, e.by === 'trainer' ? ' · тренер' : e.by === 'client' ? ' · клієнт' : '')),
      ...(!changes.length ? [h('p', { class: 'muted' }, 'Змін не записано.')] : []));
  }
  picker.addEventListener('change', draw);
  draw();
  sheet(h('div', { class: 'stack' }, picker, result,
    h('p', { class: 'muted' }, 'До оновлення зберігалося лише останнє значення кожного регулювання.')),
  { title: 'Історія налаштувань' });
}

const exHref = (clientId, equipmentId, exerciseId, date = null) =>
  `#/client/${encodeURIComponent(clientId)}/eq/${encodeURIComponent(equipmentId)}/${encodeURIComponent(exerciseId)}${date ? `?date=${date}` : ''}`;

// Прокрутка, на яку повернути екран після перемальовування (запис / правка / видалення підходу).
let keepScrollY = null;

function notFound(container, ctx, text) {
  const { meta, params } = ctx;
  const back = meta.role === 'trainer' && params.clientId ? `#/client/${encodeURIComponent(params.clientId)}` : null;
  mount(container, h('div', { class: 'screen' },
    h('h1', null, text),
    back ? h('a', { class: 'btn btn-primary btn-big', href: back }, 'До картки клієнта') : null));
}

/**
 * Великий перемикач вправ (лише якщо їх кілька). Вкладка замінює поточний крок історії
 * (history.replaceState), а не додає новий: «назад» з будь-якої вкладки — у меню картки (Q5).
 */
function exerciseSwitcher(clientId, exercises, current, rerender, date = null) {
  if (exercises.length < 2) return null;
  const switchTo = (e, href, same) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (same) return;
    history.replaceState(history.state, '', href);
    rerender();
  };
  // Більше трьох вправ (кросовер — шість) — сіткою по дві, щоб назви не вилазили за екран.
  return h('nav', { class: `ex-switch${exercises.length > 3 ? ' ex-switch-many' : ''}`, role: 'tablist', 'aria-label': 'Вправа' },
    exercises.map((ex) => {
      const href = exHref(clientId, ex.equipmentId, ex.id, date);
      return h('a', {
        class: `ex-tab${ex.id === current.id ? ' is-active' : ''}`,
        role: 'tab', 'aria-selected': ex.id === current.id ? 'true' : 'false',
        href,
        onclick: (e) => switchTo(e, href, ex.id === current.id),
      }, ex.name);
    }));
}

/** Історія вправи; line(set) — рядок підходу (formatSetLine: вага, ручка / хват, смайлик). */
function historyView(line, sessions, onEdit, onDelete, names) {
  if (!sessions.length) return h('p', { class: 'muted' }, 'Записів ще немає.');
  return h('div', { class: 'history' }, [...sessions].reverse().map((session) => h('section', { class: 'card history-day' },
    h('h3', { class: 'history-date' }, formatDate(session.date)),
    h('ol', { class: 'history-sets' }, session.sets.map((set, i) => h('li', { class: 'history-item' },
      h('button', {
        class: 'history-set', type: 'button', 'aria-label': `Змінити підхід ${i + 1}`,
        onclick: () => onEdit(session, i),
      }, h('span', { class: 'history-n' }, `${i + 1}.`), h('span', { class: 'history-text' }, line(set),
        set.planFor ? h('small', { class: 'history-credit' }, 'Замість · ' + (names.get(set.planFor.exerciseId) || 'Вправа з плану')) : null),
      h('span', { class: 'history-edit', 'aria-hidden': 'true' }, '✎')),
      h('button', {
        class: 'history-del', type: 'button', 'aria-label': `Видалити підхід ${i + 1}`, title: 'Видалити підхід',
        onclick: () => onDelete(session, i),
      }, '🗑')))))));
}

export async function renderExercise(container, ctx) {
  const { store, meta, params, rerender } = ctx;
  const restoreY = keepScrollY;
  keepScrollY = null;
  const shown = restoreY === null ? null : { scrollY: restoreY };
  // Перемалювати екран, лишивши прокрутку y (зняту, коли відкрили форму чи натиснули 🗑).
  const stay = (y) => { keepScrollY = Number.isFinite(y) ? y : window.scrollY; return rerender(); };
  const client = params.clientId ? await store.get('clients', params.clientId) : null;
  if (!client || client.deleted) return notFound(container, ctx, 'Клієнта не знайдено');
  const equipment = params.equipmentId ? await store.get('equipment', params.equipmentId) : null;
  if (!equipment || equipment.deleted) return notFound(container, ctx, 'Тренажер не знайдено');

  const exercises = (equipment.exercises || []).filter((e) => !e.deleted);
  if (!exercises.length) return notFound(container, ctx, 'У тренажера немає вправ');
  const exercise = exercises.find((e) => e.id === params.exerciseId) || exercises[0];
  // Тип ваги — вправи (кросовер: зведення Л/П, тяга каната — одна вага), інакше тренажера.
  const weightMode = exerciseWeightMode(equipment, exercise.id);
  const role = meta.role;
  // Ручка / хват / стійка: вибір пишеться в кожен підхід (P1).
  const choices = choiceAdjustments(equipment);
  const line = (set) => formatSetLine(equipment, exercise.id, set);

  const [catalog, allSessions] = await Promise.all([store.all('equipment'), listSessions(store, client.id)]);
  const own = row => row.exerciseId === exercise.id && row.equipmentId === equipment.id;
  const sessions = allSessions.filter(own);
  const otherSessions = allSessions.filter(row => !own(row));
  const names = new Map(catalog.flatMap(eq => (eq.exercises || []).map(ex => [ex.id, ex.name])));

  // --- запис і правка ---
  const common = { clientId: client.id, equipmentId: equipment.id, exerciseId: exercise.id };

  const setFields = { weightMode, step: weightStep(equipment), repsOnly: repsOnly(exercise.id) };
  const todayStr = today();
  const logDate = params.date && params.date <= todayStr ? params.date : todayStr;
  // Свіжий список сесій на момент збереження: «Зберегти й додати ще» підставляє щойно записане.
  const past = logDate < todayStr;
  const values = await settingValues(store, client.id, exercise.id, past ? logDate : null);
  let current = sessions;
  const planned = plannedToday(meta, client.id, logDate, exercise.id);
  const progress = (row, date) => planProgress([row], [...current, ...otherSessions], date).items[0];
  const offers = (day, original = null) => {
    const choices = substitutionOptions(meta, client.id, day, exercise.id, weightMode === 'cardio', [...current, ...otherSessions]);
    const preferred = original?.exerciseId || params.instead;
    if (preferred) choices.sort((a, b) => Number(b.exerciseId === preferred) - Number(a.exerciseId === preferred));
    const result = choices.filter(r => names.has(r.exerciseId)).map(row => ({
      target: { equipmentId: row.equipmentId, exerciseId: row.exerciseId, date: day },
      label: 'Зарахувати замість «' + names.get(row.exerciseId) + '» · '
        + (row.minutes ? 'ще ' + row.remaining + ' хв' : 'підхід ' + (row.done + 1) + ' з ' + row.sets),
    }));
    if (original) return [{ target: original, label: 'Зарахувати замість «' + (names.get(original.exerciseId) || 'Вправа з плану') + '»' }];
    return result;
  };
  const replacing = offers(logDate).find(o => o.target.exerciseId === params.instead);
  const recordKeys = rows => new Set(analyse(rows, [equipment], todayStr).records
    .filter(r => r.date === todayStr && r.type !== 'volume').map(r => r.code + '|' + r.value));
  // Початковий вибір ручки / хвату: поточне налаштування клієнта, інакше — з останнього підходу до дати.
  // Налаштування читаються зі сховища в момент відкриття форми (і зміни дати в ній), а не з values:
  // схема зберігає вибір сама, без перемальовування екрана (F5).
  const choicesAt = (date) => formChoices(store, equipment, { ...common, sessions: current, upTo: date });
  let opening = false;
  const record = async () => {
    if (opening) return;
    opening = true;
    const y = window.scrollY;
    let chosen = {};
    try {
      chosen = await choicesAt(logDate);
    } catch (err) {
      console.error(err);
    } finally {
      opening = false;
    }
    openSetForm({
      ...setFields,
      title: exercise.name,
      clientName: client.name,
      line,
      creditFor: offers,
      contextFor: (date, credit) => {
        const plan = plannedToday(meta, client.id, date, credit?.exerciseId || exercise.id);
        const sets = current.find(s => s.date === date)?.sets || [];
        if (plan?.minutes) return 'План · ' + prescription(plan);
        return plan ? (credit ? 'Заміна · ' : 'План · ') + progress(plan, date).done + ' з ' + plan.sets + ' · '
          + plan.min + (plan.min === plan.max ? '' : '–' + plan.max) + ' повт.'
          : 'Підхід №' + (sets.length + 1);
      },
      comparisonFor: (date, sample, choose) => comparison(current, date, sample, line, choose),
      date: logDate,
      initial: lastSet(current, { upTo: logDate }),
      initialFor: (date) => lastSet(current, { upTo: date }),
      choices,
      adjustments: equipment.adjustments || [],
      chosen,
      chosenFor: choicesAt,
      allowAgain: true,
      onSave: async (set, date) => {
        const day = date || todayStr;
        const previousRecords = day === todayStr && !set.warmup ? recordKeys(current) : null;
        await addSet(store, { ...common, set, date: day });
        // Підхід на сьогодні — починається відпочинок (кардіо не рахуємо; запис заднім числом — теж).
        if (day === todayStr && weightMode !== 'cardio') restAfterSet(profileOf(meta, client.id).rest?.[exercise.id]
          ?? plannedToday(meta, client.id, day, set.planFor?.exerciseId || exercise.id)?.rest, client);
        // Підхід на сьогодні: вибраний хват стає налаштуванням (схема показує те саме).
        // Минула дата — лише сам підхід.
        if (day === todayStr && set.adj) {
          await saveChoices(store, { ...common, adj: set.adj, by: role });
        }
        current = await listSessions(store, client.id, { exerciseId: exercise.id, equipmentId: equipment.id });
        await stay(y);
        return previousRecords && [...recordKeys(current)].some(key => !previousRecords.has(key));
      },
    });
  };

  const deleteText = (session, index) =>
    `Видалити підхід ${line(session.sets[index])} від ${formatDate(session.date)}?`;
  const remove = async (session, index) => {
    await deleteSet(store, session, index);
    toast('Підхід видалено');
  };

  const edit = (session, index) => {
    const y = window.scrollY;
    openSetForm({
      ...setFields,
      title: exercise.name,
      clientName: client.name,
      line,
      contextFor: () => `Підхід №${index + 1} · ${formatDate(session.date)}`,
      creditFor: () => offers(session.date, session.sets[index].planFor),
      initial: session.sets[index],
      // Правка показує й міняє вибір саме цього підходу; налаштування клієнта не чіпає.
      choices,
      adjustments: equipment.adjustments || [],
      deleteText: deleteText(session, index),
      onSave: async (set) => {
        await updateSet(store, session, index, set);
        toast('Збережено');
        await stay(y);
      },
      onDelete: async () => {
        await remove(session, index);
        await stay(y);
      },
    });
  };

  // 🗑 в історії: підтвердження, м'яке видалення, екран на тому ж місці. «Скасувати» нічого не змінює.
  let deleting = false;
  const askDelete = async (session, index) => {
    if (deleting) return;
    const y = window.scrollY;
    const ok = await confirmDialog(deleteText(session, index), { ok: 'Видалити', cancel: 'Скасувати', danger: true });
    if (!ok) return;
    deleting = true;
    try {
      await remove(session, index);
      await stay(y);
    } catch (err) {
      console.error(err);
      toast(/^(Підхід|Запис) уже/.test(err.message) ? err.message : 'Не вдалося видалити. Спробуйте ще раз.');
    } finally {
      deleting = false;
    }
  };

  // --- схема: малюнок + мітки + список регулювань (renderScheme); вибір значення вона
  //     зберігає сама через store, onPick — запасний шлях, якщо схема лише повідомляє про натиск ---
  const schemeBox = h('div', { class: 'scheme-box' });
  // На попередню дату показуємо відомий стан без доступу до запису.
  const historyOfSettings = () => showSettingsHistory(store, client.id, equipment, exercise.id, logDate);
  renderScheme(schemeBox, equipment, exercise.id, values, past
    ? { onPick: historyOfSettings }
    : { store, clientId: client.id, role, onVerify: a => verifyScale(ctx, equipment, a, stay) });
  const chartBox = h('div', { class: 'chart-box' });
  exerciseChart(chartBox, { weightMode, sessions, choices, end: todayStr, line });

  const showSub = equipment.siteName && equipment.siteName !== equipment.name ? equipment.siteName : null;
  const singleName = exercises.length === 1 && exercise.name !== equipment.name ? exercise.name : null;

  mount(container, h('div', { class: 'screen has-bar' },
    h('header', { class: 'ex-head' },
      h('div', { class: 'exercise-heading' }, h('h1', null, equipment.name),
        favoriteStar({ store, clientId: client.id }, profileOf(meta, client.id), equipment, exercise, null, 'ex-star')),
      showSub || singleName || role === 'trainer'
        ? h('p', { class: 'muted ex-sub' }, [showSub, singleName, role === 'trainer' ? client.name : null].filter(Boolean).join(' · '))
        : null),
    exerciseSwitcher(client.id, exerciseTabs(catalog, equipment), exercise, rerender, params.date || null),
    replacing ? h('p', { class: 'plan-hint' }, 'Заміна · ' + names.get(replacing.target.exerciseId)
      + '. Підтвердьте зарахування у формі підходу.') : null,
    planned && logDate === todayStr ? h('p', { class: 'plan-hint' }, 'План · ' + prescription(planned)) : null,
    await exerciseTools(ctx, common, weightMode, stay, planned?.rest, catalog),
    equipment.id === 'eq-bb-bench' && exercise.id === 'eq-bb-bench-a' ? benchButton() : null,
    past && equipment.adjustments?.some(a => !a.deleted) ? h('div', { class: 'past-settings' },
      h('strong', null, 'Налаштування на ' + formatDate(logDate)),
      h('small', null, Object.keys(values).length ? 'Перегляд стану на кінець дня' : 'Значень на цю дату немає'),
      h('a', { class: 'btn', href: exHref(client.id, equipment.id, exercise.id) }, 'Змінити на сьогодні')) : null,
    schemeBox,
    equipment.adjustments?.length ? h('button', { type: 'button', class: 'btn', id: 'settings-history',
      onclick: historyOfSettings,
    }, 'Історія налаштувань') : null,
    h('section', { class: 'ex-section' }, h('h2', null, 'Графік'), chartBox),
    h('section', { class: 'ex-section' }, h('h2', null, 'Історія'), historyView(line, sessions, edit, askDelete, names)),
    h('div', { class: 'log-bar' },
      h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: record },
        logDate === todayStr ? 'Записати підхід' : `Записати на ${formatDate(logDate)}`))));
  return shown;
}
