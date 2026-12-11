// Таймер відпочинку й секундомір: чиста логіка на мітках часу.
// Стан не «тікає» сам — поточний час (now, мс) передається ззовні, тож згорнута програма чи
// заблокований екран відлік не збивають: після повернення час рахується від тих самих міток.
//
// Timer     { duration: с, endsAt: мс|null (іде), left: мс|null (на паузі), rang?: true (сигнал уже був) }
// Stopwatch { startedAt: мс|null (іде), elapsed: мс (накопичено до останнього старту) }

export const PRESETS = Object.freeze([30, 60, 90, 120, 180]);
export const DEFAULT_SECONDS = 90;
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 3600;
export const STEP_SECONDS = 15;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Тривалість у дозволених межах, цілим числом секунд; сміття → типова. */
export function clampSeconds(seconds) {
  if (!isNum(seconds)) return DEFAULT_SECONDS;
  return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.round(seconds)));
}

export const newTimer = (duration = DEFAULT_SECONDS) => ({ duration: clampSeconds(duration), endsAt: null, left: null });

/** 'idle' — стоїть на початку; 'running' — іде; 'paused' — на паузі; 'done' — час вийшов. */
export function timerStatus(t, now) {
  if (isNum(t.endsAt)) return now >= t.endsAt ? 'done' : 'running';
  return isNum(t.left) ? 'paused' : 'idle';
}

/** Скільки лишилось, мс (на початку — вся тривалість, після кінця — 0). */
export function timerLeft(t, now) {
  if (isNum(t.endsAt)) return Math.max(0, t.endsAt - now);
  return isNum(t.left) ? t.left : t.duration * 1000;
}

/** Старт або продовження після паузи; уже йде — без змін; після кінця — з початку. */
export function timerStart(t, now) {
  const status = timerStatus(t, now);
  if (status === 'running') return t;
  const left = status === 'paused' ? t.left : t.duration * 1000;
  return { duration: t.duration, endsAt: now + left, left: null };
}

export function timerPause(t, now) {
  if (timerStatus(t, now) !== 'running') return t;
  return { duration: t.duration, endsAt: null, left: t.endsAt - now };
}

export const timerReset = (t) => ({ duration: t.duration, endsAt: null, left: null });

/** Відлік з початку (після підходу або «Ще раз»), за бажанням — з новою тривалістю. */
export function timerRestart(t, now, seconds = t.duration) {
  const duration = clampSeconds(seconds);
  return { duration, endsAt: now + duration * 1000, left: null };
}

/** Готова тривалість (0:30, 1:00, …): таймер стає на початок з нею. */
export const timerPreset = (t, seconds) => ({ duration: clampSeconds(seconds), endsAt: null, left: null });

/**
 * «−15 с / +15 с». Стоїть — міняється тривалість; іде чи на паузі — залишок (тривалість та сама);
 * залишок не падає нижче секунди і не росте понад годину.
 */
export function timerAdjust(t, deltaSeconds, now) {
  const status = timerStatus(t, now);
  const delta = deltaSeconds * 1000;
  const fit = (ms) => Math.min(MAX_SECONDS * 1000, Math.max(1000, ms));
  if (status === 'running') return { ...t, endsAt: now + fit(t.endsAt - now + delta) };
  if (status === 'paused') return { ...t, left: fit(t.left + delta) };
  return { duration: clampSeconds(t.duration + deltaSeconds), endsAt: null, left: null };
}

/** Позначити, що сигнал про кінець уже пролунав (щоб не повторювався після перезапуску програми). */
export const timerRang = (t) => ({ ...t, rang: true });

export const newStopwatch = () => ({ startedAt: null, elapsed: 0 });
export const stopwatchRunning = (s) => isNum(s.startedAt);
export const stopwatchElapsed = (s, now) => s.elapsed + (isNum(s.startedAt) ? Math.max(0, now - s.startedAt) : 0);
export const stopwatchStart = (s, now) => (stopwatchRunning(s) ? s : { startedAt: now, elapsed: s.elapsed });
export const stopwatchStop = (s, now) => (stopwatchRunning(s) ? { startedAt: null, elapsed: stopwatchElapsed(s, now) } : s);

const pad = (n) => String(n).padStart(2, '0');

/**
 * 'хв:сс' (від години — 'г:хв:сс'). ceil — округляти вгору (таймер: «0:01» до самого кінця);
 * tenths — з десятими (секундомір).
 */
export function formatClock(ms, { ceil = false, tenths = false } = {}) {
  const safe = isNum(ms) && ms > 0 ? ms : 0;
  const total = ceil ? Math.ceil(safe / 1000) : Math.floor(safe / 1000);
  const hrs = Math.floor(total / 3600);
  const min = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const base = hrs ? `${hrs}:${pad(min)}:${pad(sec)}` : `${min}:${pad(sec)}`;
  return tenths ? `${base},${Math.floor((safe % 1000) / 100)}` : base;
}

/** Збережений стан (localStorage) → придатний або null: чужі й биті поля відкидаються. */
export function restoreClock(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw.timer && typeof raw.timer === 'object' ? raw.timer : {};
  const s = raw.stopwatch && typeof raw.stopwatch === 'object' ? raw.stopwatch : {};
  const timer = newTimer(t.duration);
  if (isNum(t.endsAt)) timer.endsAt = t.endsAt;
  else if (isNum(t.left) && t.left > 0) timer.left = Math.min(t.left, MAX_SECONDS * 1000);
  if (t.rang === true) timer.rang = true;
  return {
    timer,
    stopwatch: { startedAt: isNum(s.startedAt) ? s.startedAt : null, elapsed: isNum(s.elapsed) && s.elapsed > 0 ? s.elapsed : 0 },
    auto: raw.auto !== false,
    tab: raw.tab === 'stopwatch' ? 'stopwatch' : 'timer',
  };
}
