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
    return restoreClock(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    return null;
  }
}

const state = (typeof localStorage !== 'undefined' && load())
  || { timer: newTimer(), stopwatch: newStopwatch(), auto: true, tab: 'timer' };

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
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

function signal(test = false) {
  try { if (signals.sound) beep(); } catch { /* вібрація окремо */ }
  try {
    if (signals.vibration && navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 450]);
  } catch { /* вібрації немає (iPhone) */ }
  const body = test ? (!signals.sound && !(signals.vibration && navigator.vibrate) ? 'Лише повідомлення. Тихо, як кіт.' : 'Раз, два, три. Чутно мене?') : 'Перерва скінчилась. Клади телефон, бери гантелі!';
  catPopup(body, test ? 'Штрих · перевірка' : 'Час наступного підходу');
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
const isActive = (now = Date.now()) => timerStatus(state.timer, now) === 'running' || stopwatchRunning(state.stopwatch);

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

function paintButton(now) {
  if (!button) return;
  const status = timerStatus(state.timer, now);
  let label = null;
  if (status === 'running' || status === 'paused' || status === 'done') label = formatClock(timerLeft(state.timer, now), { ceil: true });
  else if (stopwatchRunning(state.stopwatch)) label = formatClock(stopwatchElapsed(state.stopwatch, now));
  const key = `${label}|${status}`;
  if (button.dataset.shown === key) return;
  button.dataset.shown = key;
  button.classList.toggle('has-time', label !== null);
  button.classList.toggle('is-done', status === 'done');
  button.classList.toggle('is-paused', status === 'paused');
  if (label === null) button.innerHTML = ICON;
  else button.textContent = label;
  button.setAttribute('aria-label', label === null ? 'Таймер і секундомір' : `Таймер і секундомір: ${label}`);
}

function tick() {
  const now = Date.now();
  const status = timerStatus(state.timer, now);
  if (status === 'done') {
    if (!state.timer.rang) {
      const late = now - state.timer.endsAt > LATE_MS;
      state.timer = timerRang(state.timer);
      save();
      if (late) toast('Час відпочинку вийшов');
      else signal();
      if (panel) panel.draw();
      syncWakeLock();
    } else if (now - state.timer.endsAt > DONE_SHOWN_MS) {
      state.timer = timerReset(state.timer);
      save();
      if (panel) panel.draw();
    }
  }
  paintButton(now);
  if (panel) panel.tick(now);
  // «0:00» ще висить у шапці — тікаємо далі, щоб прибрати його вчасно.
  if (!isActive(now) && timerStatus(state.timer, now) !== 'done' && ticking) {
    clearInterval(ticking);
    ticking = null;
  }
}

function changed() {
  save();
  if (!ticking && (isActive() || timerStatus(state.timer, Date.now()) === 'done')) ticking = setInterval(tick, TICK_MS);
  tick();
  if (panel) panel.draw();
  syncWakeLock();
}

/** Кнопка для шапки: одна на програму, шапка лише переставляє її при кожному перемальовуванні. */
export function clockButton() {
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
export function restAfterSet(seconds) {
  if (!state.auto) return false;
  // Індивідуальна тривалість стосується тільки поточного відліку.
  const duration = state.timer.duration;
  state.timer = { ...timerRestart(state.timer, Date.now(), seconds), duration };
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
    const status = timerStatus(state.timer, now);
    display = h('div', {
      class: `clock-time${status === 'done' ? ' is-done' : ''}`, id: 'clock-time', role: 'timer', 'aria-live': 'off',
    }, formatClock(timerLeft(state.timer, now), { ceil: true }));
    const presets = h('div', { class: 'clock-presets', role: 'group', 'aria-label': 'Тривалість відпочинку' },
      PRESETS.map((sec) => h('button', {
        class: `btn clock-preset${status === 'idle' && state.timer.duration === sec ? ' is-active' : ''}`, type: 'button',
        dataset: { seconds: String(sec) },
        onclick: act(() => { state.timer = timerPreset(state.timer, sec); }),
      }, formatClock(sec * 1000))));
    const adjust = h('div', { class: 'clock-row' },
      h('button', {
        class: 'btn', type: 'button', id: 'clock-minus', disabled: status === 'done',
        onclick: act((t) => { state.timer = timerAdjust(state.timer, -STEP_SECONDS, t); }),
      }, `− ${STEP_SECONDS} с`),
      h('button', {
        class: 'btn', type: 'button', id: 'clock-plus', disabled: status === 'done',
        onclick: act((t) => { state.timer = timerAdjust(state.timer, STEP_SECONDS, t); }),
      }, `+ ${STEP_SECONDS} с`));
    const main = status === 'running'
      ? big('Пауза', act((t) => { state.timer = timerPause(state.timer, t); }), true, 'clock-main')
      : big(status === 'paused' ? 'Продовжити' : status === 'done' ? 'Ще раз' : 'Старт',
        act((t) => { state.timer = timerStart(state.timer, t); }), true, 'clock-main');
    const reset = big('Скинути', act(() => { state.timer = timerReset(state.timer); }), false, 'clock-reset', status === 'idle');
    const auto = h('input', { type: 'checkbox', id: 'clock-auto', class: 'clock-check' });
    auto.checked = state.auto;
    auto.addEventListener('change', () => {
      state.auto = auto.checked;
      save();
    });
    return [
      display, presets, adjust, main, reset,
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
        : formatClock(timerLeft(state.timer, now), { ceil: true });
      if (display.textContent !== text) display.textContent = text;
    },
  };
  handle.closed.then(() => { panel = null; });
  draw();
  // Секундомір показує десяті — поки панель відкрита, оновлюємо частіше за кнопку в шапці.
  const fast = setInterval(() => { if (panel) panel.tick(Date.now()); }, 100);
  handle.closed.then(() => clearInterval(fast));
}
