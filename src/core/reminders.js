import { today } from './model.js';

export const catIcon = 'icons/shtrykh-icon-192.png';
export const catTitle = 'Штрих · твій кіт-тренер';
const lines = [
  'Я вже двічі поспав, а ти досі на відпочинку між підходами?',
  'Гантелі питають, чи ви ще разом. Що їм сказати?',
  'У залі оголосили розшук. Фоторобот підозріло схожий на тебе.',
  'Я кіт. Лежати весь день — моя робота. Не забирай мій хліб.',
  'Я тут лапи качаю. А ти знову великий палець на скролі?',
  'Абонемент передає привіт. Він ще пам’ятає твоє обличчя.',
  'Лавка вже почала зустрічатися з іншими. Ти де?',
];

export function reminderPlan(prefs, sessions, now = new Date()) {
  const day = today(now);
  const last = sessions.reduce((d, s) => !s.deleted && s.clientId === prefs.id && s.sets?.length
    && s.date <= day && s.date > d ? s.date : d, '') || prefs.since;
  if (!prefs.enabled || !last) return null;
  const gap = (Date.parse(day) - Date.parse(last)) / 86400000;
  const [hour, min] = prefs.time.split(':').map(Number);
  const next = new Date(now);
  next.setHours(hour, min, 0, 0);
  const due = gap >= prefs.days && prefs.shown !== day && now >= next;
  const offset = Math.max(prefs.days - gap, prefs.shown === day ? 1 : 0);
  next.setDate(next.getDate() + offset);
  return { day, gap, due, at: next.getTime(), body: lines[Math.abs(gap - prefs.days) % lines.length] };
}

export async function currentPlan(store) {
  const prefs = await store.reminder();
  if (!prefs?.enabled) return null;
  const meta = await store.getMeta();
  if ((meta.role === 'client' && meta.clientId !== prefs.id) || !meta.role) return null;
  const card = await store.get('clients', prefs.id);
  if (!card || card.deleted) return null;
  const sessions = await store.byClient('sessions', prefs.id);
  return { prefs, ...reminderPlan(prefs, sessions) };
}

export function notice(body, tag = 'cat-workout') {
  return { body, icon: catIcon, tag, renotify: false };
}
