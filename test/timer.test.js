// Таймер відпочинку й секундомір: чиста логіка (src/core/timer.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESETS, DEFAULT_SECONDS, MIN_SECONDS, MAX_SECONDS, clampSeconds, newTimer, timerStatus, timerLeft, timerStart,
  timerPause, timerReset, timerRestart, timerPreset, timerAdjust, timerRang, newStopwatch, stopwatchRunning,
  stopwatchElapsed, stopwatchStart, stopwatchStop, formatClock, restoreClock,
} from '../src/core/timer.js';

const T0 = 1_000_000;

test('таймер: старт → іде → час вийшов; залишок рахується від мітки часу, а не тіканням', () => {
  let t = newTimer(90);
  assert.equal(timerStatus(t, T0), 'idle');
  assert.equal(timerLeft(t, T0), 90_000);
  t = timerStart(t, T0);
  assert.equal(timerStatus(t, T0 + 1), 'running');
  assert.equal(timerLeft(t, T0 + 30_000), 60_000);
  // програму згорнули на хвилину — після повернення залишок правильний
  assert.equal(timerLeft(t, T0 + 89_999), 1);
  assert.equal(timerStatus(t, T0 + 90_000), 'done');
  assert.equal(timerLeft(t, T0 + 500_000), 0);
  assert.deepEqual(timerStart(t, T0 + 10), t, 'повторний старт під час відліку нічого не міняє');
});

test('таймер: пауза зберігає залишок, продовження йде з нього; скидання — на початок', () => {
  let t = timerStart(newTimer(60), T0);
  t = timerPause(t, T0 + 20_000);
  assert.equal(timerStatus(t, T0 + 99_000), 'paused');
  assert.equal(timerLeft(t, T0 + 99_000), 40_000, 'на паузі час не йде');
  t = timerStart(t, T0 + 100_000);
  assert.equal(timerLeft(t, T0 + 110_000), 30_000);
  assert.equal(timerStatus(t, T0 + 140_000), 'done');
  assert.deepEqual(timerReset(t), { duration: 60, endsAt: null, left: null });
  assert.deepEqual(timerPause(newTimer(60), T0), newTimer(60), 'пауза, коли не йде, — без змін');
});

test('таймер: після кінця старт і «ще раз» ідуть з початку; сигнал позначається один раз', () => {
  let t = timerStart(newTimer(30), T0);
  t = timerRang(t);
  assert.equal(t.rang, true);
  const again = timerStart(t, T0 + 60_000);
  assert.equal(timerLeft(again, T0 + 60_000), 30_000);
  assert.equal(again.rang, undefined, 'новий відлік — сигнал знову попереду');
  const after = timerRestart(t, T0 + 70_000, 120);
  assert.equal(after.duration, 120);
  assert.equal(timerLeft(after, T0 + 70_000), 120_000);
});

test('таймер: готові тривалості й «±15 с»', () => {
  assert.deepEqual([...PRESETS], [30, 60, 90, 120, 180]);
  assert.equal(newTimer().duration, DEFAULT_SECONDS);
  assert.deepEqual(timerPreset(timerStart(newTimer(90), T0), 120), { duration: 120, endsAt: null, left: null });
  // стоїть — міняється тривалість, у межах
  assert.equal(timerAdjust(newTimer(90), 15, T0).duration, 105);
  assert.equal(timerAdjust(newTimer(10), -15, T0).duration, MIN_SECONDS);
  assert.equal(timerAdjust(newTimer(MAX_SECONDS), 15, T0).duration, MAX_SECONDS);
  // іде — міняється залишок, тривалість та сама
  const run = timerStart(newTimer(90), T0);
  const more = timerAdjust(run, 15, T0 + 10_000);
  assert.equal(timerLeft(more, T0 + 10_000), 95_000);
  assert.equal(more.duration, 90);
  const less = timerAdjust(run, -15, T0 + 85_000);
  assert.equal(timerLeft(less, T0 + 85_000), 1000, 'залишок не падає нижче секунди');
  // на паузі
  const paused = timerPause(run, T0 + 30_000);
  assert.equal(timerLeft(timerAdjust(paused, -15, T0 + 40_000), T0 + 40_000), 45_000);
});

test('clampSeconds: межі й сміття', () => {
  assert.equal(clampSeconds(0), MIN_SECONDS);
  assert.equal(clampSeconds(99999), MAX_SECONDS);
  assert.equal(clampSeconds(44.6), 45);
  for (const bad of [null, undefined, 'x', NaN, Infinity]) assert.equal(clampSeconds(bad), DEFAULT_SECONDS);
});

test('секундомір: старт, стоп, продовження, скидання', () => {
  let s = newStopwatch();
  assert.equal(stopwatchRunning(s), false);
  assert.equal(stopwatchElapsed(s, T0), 0);
  s = stopwatchStart(s, T0);
  assert.equal(stopwatchRunning(s), true);
  assert.equal(stopwatchElapsed(s, T0 + 12_300), 12_300);
  assert.deepEqual(stopwatchStart(s, T0 + 5000), s, 'повторний старт нічого не міняє');
  s = stopwatchStop(s, T0 + 20_000);
  assert.equal(stopwatchElapsed(s, T0 + 99_000), 20_000, 'зупинений не йде');
  s = stopwatchStart(s, T0 + 100_000);
  assert.equal(stopwatchElapsed(s, T0 + 105_000), 25_000);
  assert.deepEqual(stopwatchStop(newStopwatch(), T0), newStopwatch());
});

test('formatClock: хв:сс, години, округлення вгору для таймера, десяті для секундоміра', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(90_000), '1:30');
  assert.equal(formatClock(59_999), '0:59');
  assert.equal(formatClock(59_001, { ceil: true }), '1:00');
  assert.equal(formatClock(1, { ceil: true }), '0:01', 'таймер показує 0:01 до самого кінця');
  assert.equal(formatClock(0, { ceil: true }), '0:00');
  assert.equal(formatClock(3_600_000), '1:00:00');
  assert.equal(formatClock(3_725_000), '1:02:05');
  assert.equal(formatClock(12_340, { tenths: true }), '0:12,3');
  for (const bad of [-5, NaN, null, undefined]) assert.equal(formatClock(bad), '0:00');
});

test('restoreClock: збережений стан відновлюється, биті поля відкидаються', () => {
  assert.equal(restoreClock(null), null);
  assert.equal(restoreClock('x'), null);
  const saved = {
    timer: { duration: 120, endsAt: T0 + 5000, left: null, rang: true },
    stopwatch: { startedAt: T0, elapsed: 3000 }, auto: false, tab: 'stopwatch',
  };
  assert.deepEqual(restoreClock(JSON.parse(JSON.stringify(saved))), saved);
  const broken = restoreClock({ timer: { duration: 'довго', endsAt: 'x', left: -4 }, stopwatch: { startedAt: {}, elapsed: 'y' }, tab: 5 });
  assert.deepEqual(broken, {
    timer: newTimer(DEFAULT_SECONDS), stopwatch: newStopwatch(), auto: true, tab: 'timer',
  });
  assert.equal(restoreClock({}).auto, true, 'запуск після підходу — увімкнено, поки не вимкнули');
});
