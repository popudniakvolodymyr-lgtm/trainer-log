import { catPopup, systemNotice } from './reminders.js';
// Таймер відпочинку й секундомір: кнопка в шапці й панель з двома вкладками.
// Стан один на програму (переходи між екранами відлік не зупиняють) і лежить у localStorage цього
// телефона — це не дані тренувань, у файл обміну й копію він не йде. Логіка часу — src/core/timer.js.
// У фоні браузер може зупинити відлік, тому запитуємо Wake Lock на час відпочинку.

import { h, sheet, toast } from './dom.js';
import {
  PRESETS, STEP_SECONDS, newTimer, timerStatus, timerLeft, timerStart, timerPause, timerReset, timerRestart,
  timerPreset, timerAdjust, timerRang, newStopwatch, stopwatchRunning, stopwatchElapsed, stopwatchStart,
  stopwatchStop, formatClock, restoreClock,
} from '../core/timer.js';

const KEY = 'trainer-log:clock';
const TICK_MS = 200;
const LATE_MS = 5000;        // сигнал лунає, лише якщо кінець помічено вчасно (не після довгого згортання)
const DONE_SHOWN_MS = 120000; // скільки «0:00» висить у шапці, поки таймер сам не стане на початок

const ICON = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor"'
  + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7.5"/>'
  + '<path d="M12 9.5v4l2.6 1.6M9.5 2.8h5M12 2.8V6M18.6 6.6l1.3-1.3"/></svg>';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}

const stored = load();
const state = restoreClock(stored)
  || { timer: newTimer(), stopwatch: newStopwatch(), auto: true, tab: 'timer' };

// Порожній id — попередній спільний таймер. Його тривалість є типовою
// для нових клієнтів. Імена читаємо з журналу, у localStorage їх немає.
const timers = new Map([['', state]]);
for (const item of Array.isArray(stored?.clients) ? stored.clients : []) {
  if (typeof item?.id === 'string' && item.id) timers.set(item.id, { timer: restoreClock(item).timer });
}
let owners = new Map();
let current = '';
let shown = '';
function forOwner(id) {
  if (!timers.has(id)) timers.set(id, { timer: newTimer(state.timer.duration) });
  return timers.get(id);
}
const activeTimers = now => [...timers].filter(([, t]) => timerStatus(t.timer, now) !== 'idle');
const ownerName = id => id ? (owners.get(id) || 'Клієнт') : 'Загальний';
export function clearClientTimers(id) {
  for (const key of timers.keys()) if (key && (!id || id === key)) timers.delete(key);
  if (id) owners.delete(id); else owners.clear();
  if (!id || id === current) current = '';
  if (typeof document === 'undefined') { save(); return; }
  changed();
}
function save() {
  try {
    const clients = [...timers].filter(([id]) => id).map(([id, t]) => ({ id, timer: t.timer }));
    localStorage.setItem(KEY, JSON.stringify({ ...state, clients }));
  } catch { /* сховище недоступне — відлік живе до закриття програми */ }
}

// --- сигнал ---------------------------------------------------------------------------------

const signalKey = 'trainer-log:signals';
const signals = { sound: true, vibration: true };
try { Object.assign(signals, JSON.parse(localStorage.getItem(signalKey))); } catch { /* типові значення */ }
let audio = null;
/** Звук дозволено лише після дотику — готуємо його при першому ж натиску в програмі. */
function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !signals.sound) return;
    audio = audio || new Ctx();
    if (audio.state !== 'running') return audio.resume().catch(() => {});
  } catch { /* без звуку — лишаються вібрація й повідомлення */ }
}

function beep() {
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime + 0.02;
  for (let i = 0; i < 3; i++) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = t0 + i * 0.32;
    osc.type = 'sine';
    osc.frequency.value = i === 2 ? 1175 : 880;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + (i === 2 ? 0.45 : 0.22));
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.5);
  }
}

function signal(test = false, names = '') {
  try { if (signals.sound) beep(); } catch { /* вібрація окремо */ }
  try {
    if (signals.vibration && navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 450]);
  } catch { /* вібрації немає (iPhone) */ }
  const body = test ? (!signals.sound && !(signals.vibration && navigator.vibrate) ? 'Лише повідомлення. Тихо, як кіт.' : 'Раз, два, три. Чутно мене?') : 'Перерва скінчилась. Клади телефон, бери гантелі!';
  catPopup(body, test ? 'Штрих · перевірка' : (names ? names + ' · ' : '') + 'Час наступного підходу');
  if (document.hidden && !test) systemNotice(body, 'cat-rest', true);
}

function signalControls() {
  const toggle = (key, label, disabled = false) => {
    const input = h('input', { type: 'checkbox', id: 'clock-' + key, class: 'clock-check', disabled,
      checked: !disabled && signals[key], onchange: () => {
        signals[key] = input.checked;
        if (key === 'sound' && input.checked) unlockAudio();
        try { localStorage.setItem(signalKey, JSON.stringify(signals)); } catch { /* лише зараз */ }
      } });
    return h('label', { class: 'clock-auto' }, input, label);
  };
  return h('div', { class: 'clock-signals' }, toggle('sound', 'Звук'),
    toggle('vibration', 'Вібрація', !navigator.vibrate),
    h('button', { class: 'btn', type: 'button', id: 'clock-test', onclick: async () => {
      await unlockAudio();
      signal(true);
    } }, 'Перевірити'));
}

// --- екран не гасне, поки йде відлік ----------------------------------------------------------

let lock = null;
const isActive = (now = Date.now()) => stopwatchRunning(state.stopwatch)
  || [...timers.values()].some(t => timerStatus(t.timer, now) === 'running');
const needsTicks = now => isActive(now) || [...timers.values()].some(t => timerStatus(t.timer, now) === 'done');

async function syncWakeLock() {
  const need = isActive() && document.visibilityState === 'visible';
  try {
    if (need && !lock && navigator.wakeLock) {
      const got = await navigator.wakeLock.request('screen');
      got.addEventListener('release', () => { if (lock === got) lock = null; });
      lock = got;
    } else if (!need && lock) {
      const old = lock;
      lock = null;
      await old.release();
    }
  } catch { /* браузер не дав — відлік іде й так */ }
}

// --- кнопка в шапці -------------------------------------------------------------------------

let button = null;
let panel = null; // відкрита панель: { handle, draw(), tick() }
let ticking = null;

export function restLabel(id, now = Date.now()) {
  const timer = timers.get(id)?.timer;
  if (!timer) return '';
  const status = timerStatus(timer, now);
  if (status === 'idle') return '';
  if (status === 'done') return 'Час підходу';
  return (status === 'paused' ? 'Пауза · ' : '') + formatClock(timerLeft(timer, now), { ceil: true });
}

function paintButton(now) {
  if (!button) return;
  const active = activeTimers(now);
  const first = active.find(([id]) => id === current) || active.find(([, t]) => timerStatus(t.timer, now) === 'running') || active[0];
  shown = first ? first[0] : current;
  const timer = first?.[1].timer;
  const status = timer ? timerStatus(timer, now) : 'idle';
  let label = timer ? formatClock(timerLeft(timer, now), { ceil: true }) : null;
  if (!timer && stopwatchRunning(state.stopwatch)) label = formatClock(stopwatchElapsed(state.stopwatch, now));
  const name = timer && shown ? ownerName(shown) : '';
  const other = active.length > 1 ? ' +' + (active.length - 1) : '';
  const key = [name, label, status, other].join('|');
  if (button.dataset.shown === key) return;
  button.dataset.shown = key;
  button.classList.toggle('has-time', label !== null);
  button.classList.toggle('is-done', status === 'done');
  button.classList.toggle('is-paused', status === 'paused');
  if (label === null) button.innerHTML = ICON;
  else button.replaceChildren(...(name ? [h('span', { class: 'clock-owner' }, name)] : []),
    h('span', null, label + other));
  button.setAttribute('aria-label', ['Таймер і секундомір', name, label, other].filter(Boolean).join(' · '));
}

function tick() {
  const now = Date.now();
  const finished = [];
  let saveNeeded = false;
  for (const [id, slot] of timers) {
    if (timerStatus(slot.timer, now) !== 'done') continue;
    if (!slot.timer.rang) {
      if (now - slot.timer.endsAt <= LATE_MS) finished.push(ownerName(id));
      else toast(ownerName(id) + ' · Час відпочинку вийшов');
      slot.timer = timerRang(slot.timer);
      saveNeeded = true;
    }
    if (now - slot.timer.endsAt > DONE_SHOWN_MS) {
      slot.timer = timerReset(slot.timer);
      saveNeeded = true;
    }
  }
  if (saveNeeded) {
    save();
    if (finished.length) signal(false, finished.join(', '));
    panel?.draw();
    syncWakeLock();
  }
  paintButton(now);
  for (const el of document.querySelectorAll('[data-rest-owner]')) {
    const text = restLabel(el.dataset.restOwner, now);
    if (el.textContent !== text) el.textContent = text;
    el.hidden = !text;
  }
  panel?.tick(now);
  if (!needsTicks(now) && ticking) {
    clearInterval(ticking);
    ticking = null;
  }
}

function changed() {
  save();
  if (!ticking && needsTicks(Date.now())) ticking = setInterval(tick, TICK_MS);
  tick();
  if (panel) panel.draw();
  syncWakeLock();
}

/** Кнопка для шапки: одна на програму, шапка лише переставляє її при кожному перемальовуванні. */
export function clockButton(clientId = '', clients = null) {
  if (clients) {
    owners = new Map(clients.map(c => [c.id, c.name]));
    let removed = false;
    for (const id of timers.keys()) if (id && !owners.has(id)) { timers.delete(id); removed = true; }
    if (removed) save();
  }
  current = clientId || '';
  if (!button) {
    button = h('button', { class: 'btn-icon clock-btn', type: 'button', id: 'clock-btn', onclick: openClock });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tick();
      syncWakeLock();
    });
    // Звук у кінці відліку можливий лише після дотику: готуємо його заздалегідь, коли він може знадобитись.
    for (const event of ['pointerdown', 'touchend', 'keydown', 'click']) {
      document.addEventListener(event, () => { if (state.auto || isActive()) unlockAudio(); }, { passive: true });
    }
    changed();
  }
  paintButton(Date.now());
  return button;
}

/** Підхід на сьогодні записано — почати відпочинок (якщо «Запускати після кожного підходу» ввімкнено). */
export function restAfterSet(seconds, client = null) {
  if (!state.auto) return false;
  // Індивідуальна тривалість стосується тільки поточного відліку.
  if (client) owners.set(client.id, client.name);
  const slot = forOwner(client?.id || '');
  const duration = slot.timer.duration;
  slot.timer = { ...timerRestart(slot.timer, Date.now(), seconds), duration };
  changed();
  return true;
}

// --- панель ---------------------------------------------------------------------------------

const TABS = [['timer', 'Таймер'], ['stopwatch', 'Секундомір']];

function openClock() {
  if (panel) return;
  unlockAudio();
  const root = h('div', { class: 'clock' });
  let display = null;
  let selected = shown;
  let slot = forOwner(selected);
  function ownerPicker(now) {
    const ids = new Set([current, selected, ...activeTimers(now).map(([id]) => id), '']);
    if (ids.size === 1) return null;
    const picker = h('select', { class: 'input', id: 'clock-owner', 'aria-label': 'Чий таймер',
      onchange: () => { selected = picker.value; slot = forOwner(selected); draw(); root.querySelector('#clock-owner')?.focus(); } },
      [...ids].map(id => h('option', { value: id }, ownerName(id))));
    picker.value = selected;
    return picker;
  }

  const act = (fn) => () => {
    unlockAudio();
    fn(Date.now());
    changed();
  };
  // Кнопки панелі не з'являються й не зникають — лише вимикаються: панель притиснута до низу екрана,
  // тож зміна її висоти на «Стоп» / «Продовжити» смикала б час і кнопки вгору-вниз.
  const big = (label, onclick, primary = true, id = null, disabled = false) => h('button', {
    class: `btn btn-big${primary ? ' btn-primary' : ''}`, type: 'button', id, onclick, disabled,
  }, label);

  function drawTimer(now) {
    const status = timerStatus(slot.timer, now);
    display = h('div', {
      class: `clock-time${status === 'done' ? ' is-done' : ''}`, id: 'clock-time', role: 'timer', 'aria-live': 'off',
    }, formatClock(timerLeft(slot.timer, now), { ceil: true }));
    const presets = h('div', { class: 'clock-presets', role: 'group', 'aria-label': 'Тривалість відпочинку' },
      PRESETS.map((sec) => h('button', {
        class: `btn clock-preset${status === 'idle' && slot.timer.duration === sec ? ' is-active' : ''}`, type: 'button',
        dataset: { seconds: String(sec) },
        onclick: act(() => { slot.timer = timerPreset(slot.timer, sec); }),
      }, formatClock(sec * 1000))));
    const adjust = h('div', { class: 'clock-row' },
      h('button', {
        class: 'btn', type: 'button', id: 'clock-minus', disabled: status === 'done',
        onclick: act((t) => { slot.timer = timerAdjust(slot.timer, -STEP_SECONDS, t); }),
      }, `− ${STEP_SECONDS} с`),
      h('button', {
        class: 'btn', type: 'button', id: 'clock-plus', disabled: status === 'done',
        onclick: act((t) => { slot.timer = timerAdjust(slot.timer, STEP_SECONDS, t); }),
      }, `+ ${STEP_SECONDS} с`));
    const main = status === 'running'
      ? big('Пауза', act((t) => { slot.timer = timerPause(slot.timer, t); }), true, 'clock-main')
      : big(status === 'paused' ? 'Продовжити' : status === 'done' ? 'Ще раз' : 'Старт',
        act((t) => { slot.timer = timerStart(slot.timer, t); }), true, 'clock-main');
    const reset = big('Скинути', act(() => { slot.timer = timerReset(slot.timer); }), false, 'clock-reset', status === 'idle');
    const auto = h('input', { type: 'checkbox', id: 'clock-auto', class: 'clock-check' });
    auto.checked = state.auto;
    auto.addEventListener('change', () => {
      state.auto = auto.checked;
      save();
    });
    return [
      ownerPicker(now), display, presets, adjust, main, reset,
      h('label', { class: 'clock-auto', for: 'clock-auto' }, auto, h('span', null, 'Запускати після кожного підходу')),
      signalControls(),
      h('p', { class: 'muted clock-note' },
        (navigator.vibrate ? '' : 'Цей браузер не підтримує вібрацію. ') +
        'Залиште журнал на екрані. У фоні телефон може призупинити таймер.'),
    ];
  }

  function drawStopwatch(now) {
    const running = stopwatchRunning(state.stopwatch);
    const elapsed = stopwatchElapsed(state.stopwatch, now);
    display = h('div', { class: 'clock-time', id: 'clock-time', role: 'timer', 'aria-live': 'off' },
      formatClock(elapsed, { tenths: true }));
    const main = running
      ? big('Стоп', act((t) => { state.stopwatch = stopwatchStop(state.stopwatch, t); }), true, 'clock-main')
      : big(elapsed > 0 ? 'Продовжити' : 'Старт', act((t) => { state.stopwatch = stopwatchStart(state.stopwatch, t); }), true, 'clock-main');
    const reset = big('Скинути', act(() => { state.stopwatch = newStopwatch(); }), false, 'clock-reset', !running && elapsed === 0);
    return [display, main, reset];
  }

  function draw() {
    const now = Date.now();
    const tabs = h('nav', { class: 'ex-switch clock-tabs', role: 'tablist', 'aria-label': 'Таймер чи секундомір' },
      TABS.map(([id, title]) => h('button', {
        class: `ex-tab client-tab${state.tab === id ? ' is-active' : ''}`, type: 'button', role: 'tab',
        'aria-selected': state.tab === id ? 'true' : 'false', dataset: { clock: id },
        onclick: () => {
          if (state.tab === id) return;
          state.tab = id;
          save();
          draw();
        },
      }, title)));
    const body = state.tab === 'stopwatch' ? drawStopwatch(now) : drawTimer(now);
    root.replaceChildren(tabs, ...body.filter(Boolean));
  }

  const handle = sheet(root, { title: 'Таймер і секундомір' });
  panel = {
    handle,
    draw,
    tick(now) {
      if (!display) return;
      const text = state.tab === 'stopwatch'
        ? formatClock(stopwatchElapsed(state.stopwatch, now), { tenths: true })
        : formatClock(timerLeft(slot.timer, now), { ceil: true });
      if (display.textContent !== text) display.textContent = text;
    },
  };
  handle.closed.then(() => { panel = null; });
  draw();
  // Секундомір показує десяті — поки панель відкрита, оновлюємо частіше за кнопку в шапці.
  const fast = setInterval(() => { if (panel) panel.tick(Date.now()); }, 100);
  handle.closed.then(() => clearInterval(fast));
}
