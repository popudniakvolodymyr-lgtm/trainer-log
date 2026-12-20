import { h, toast } from './dom.js';
import { today } from '../core/model.js';
import { catIcon, catTitle, currentPlan, notice } from '../core/reminders.js';
import { reminderRequest } from '../core/online.js';

export function catPopup(body, title = 'Штрих') {
  const el = toast('', { duration: 6200 });
  el.classList.add('cat-toast');
  el.replaceChildren(h('img', { src: catIcon, alt: '' }), h('div', null, h('strong', null, title), body));
}

export async function systemNotice(body, tag, silent = false) {
  try {
    if (globalThis.Notification?.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg?.active) return false;
    await reg.showNotification(catTitle, { ...notice(body, tag), silent });
    return true;
  } catch { return false; }
}

async function linkFor(store, id) {
  return (await store.links()).find(l => l.id === id);
}

async function schedule(store, plan) {
  const { prefs, at } = plan;
  if (!prefs.push || prefs.scheduled === at || !navigator.onLine) return;
  const link = await linkFor(store, prefs.id);
  if (!link) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  await reminderRequest(link, { endpoint: sub.endpoint, at });
  await store.setReminder({ ...prefs, scheduled: at }, prefs);
}

export function watchReminders(store) {
  let busy = false;
  async function check() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      let plan = await currentPlan(store);
      if (!plan) return;
      if (plan.due && !document.querySelector('[role=dialog]')) {
        const { prefs, day, body } = plan;
        if (!await store.setReminder({ ...prefs, shown: day }, prefs)) return;
        catPopup(body, 'Штрих · днів без залу — ' + plan.gap);
        if (prefs.system) await systemNotice(body);
        plan = await currentPlan(store);
      }
      if (plan && !plan.due) {
        await schedule(store, plan);
        const message = document.getElementById('cat-status');
        if (message && plan.prefs.push && (await store.reminder())?.scheduled === plan.at
          && globalThis.Notification?.permission === 'granted') message.textContent = 'Фонові нагадування підключено.';
      }
    } catch { /* Без мережі або дозволу залишається локальне нагадування. */ }
    finally { busy = false; }
  }
  document.addEventListener('journal-render', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  setInterval(check, 30000);
  check();
}

export async function stopPush(store, previous = null) {
  const old = previous ? previous.reminder : await store.reminder?.();
  if (!old?.push) return;
  const link = previous ? previous.link : await linkFor(store, old.id);
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    await sub?.unsubscribe();
  } catch { /* на цьому пристрої вже немає підписки */ }
  if (link) await reminderRequest(link, { cancel: true }).catch(() => {});
}

async function subscribe(link) {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.active?.scriptURL.endsWith('/push-worker.js') || !reg.pushManager || !link) return false;
  const key = await reminderRequest(link);
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return !!sub;
}

export async function reminderCard({ store, meta }) {
  const old = await store.reminder();
  const cards = (await store.all('clients')).filter(c => !c.deleted && (meta.role === 'trainer' || c.id === meta.clientId));
  if (!cards.length) return null;
  const select = h('select', { class: 'input', 'aria-label': 'Моя картка' },
    meta.role === 'trainer' ? h('option', { value: '' }, 'Виберіть свою картку') : null,
    cards.map(c => h('option', { value: c.id }, c.name)));
  if (old && cards.some(c => c.id === old.id)) select.value = old.id;
  const days = h('select', { class: 'input', 'aria-label': 'Інтервал' },
    [2,3,4,5,7,10,14].map(n => h('option', { value: n }, n + (n < 5 ? ' дні' : ' днів'))));
  days.value = String(old?.days || 3);
  const time = h('input', { type: 'time', class: 'input', value: old?.time || '18:00', 'aria-label': 'Час' });
  const enabled = h('input', { type: 'checkbox', class: 'clock-check', checked: !!old?.enabled });
  const system = h('input', { type: 'checkbox', class: 'clock-check', checked: !!old?.system });
  const status = h('small', { role: 'status', class: 'muted', id: 'cat-status' });
  const updateStatus = p => {
    status.textContent = !p?.enabled ? 'Нагадування вимкнені.' : p.push && p.scheduled && globalThis.Notification?.permission === 'granted'
      ? 'Фонові нагадування підключено.' : 'Штрих нагадає у відкритому журналі. Для фонових сповіщень потрібні дозвіл та підключений сервер з Web Push.';
  };
  updateStatus(old);
  const save = h('button', { type: 'button', class: 'btn btn-primary', id: 'cat-save', onclick: async () => {
    if (enabled.checked && (!select.value || !time.value)) return toast('Оберіть картку й час');
    save.disabled = true;
    try {
      const active = enabled.checked;
      let allowed = false;
      if (active && system.checked && globalThis.Notification) {
        try { allowed = (await Notification.requestPermission()) === 'granted'; } catch { /* без дозволу */ }
      }
      const last = await store.reminder();
      const id = select.value;
      if (last?.push && (!allowed || last.id !== id)) await stopPush(store);
      const same = last?.id === id && last.enabled;
      const prefs = { id, enabled: active, system: allowed, days: Number(days.value), time: time.value,
        since: same ? last.since : today(), shown: same ? last.shown : null, push: false };
      if (allowed) {
        try { prefs.push = await subscribe(await linkFor(store, id)); } catch { /* локальний режим */ }
      }
      const denied = active && system.checked && !allowed;
      system.checked = allowed;
      await store.setReminder(prefs);
      const plan = await currentPlan(store);
      if (plan && !plan.due) await schedule(store, plan).catch(() => {});
      document.dispatchEvent(new Event('journal-render'));
      updateStatus(await store.reminder());
      if (denied) status.textContent = 'Немає дозволу на системні сповіщення. Нагадування у журналі активні.';
    } catch { toast('Не вдалося зберегти нагадування'); }
    finally { save.disabled = false; }
  } }, 'Зберегти нагадування');
  const preview = h('button', { type: 'button', class: 'btn', id: 'cat-preview', onclick: async () => {
    const body = 'Гантелі питають, чи ви ще разом. Що їм сказати?';
    catPopup(body, 'Штрих · приклад');
    if ((await store.reminder())?.system) await systemNotice(body, 'cat-preview');
  } }, 'Як Штрих нагадує?');
  return h('section', { class: 'card stack', id: 'cat-settings' },
    h('div', { class: 'cat-head' }, h('img', { src: catIcon, alt: '' }),
      h('div', null, h('h2', null, 'Штрих'), h('small', null, 'Кіт-тренер із претензіями'))),
    h('label', { class: 'clock-auto' }, enabled, 'Нагадувати про перерву'),
    meta.role === 'trainer' ? select : null,
    h('div', { class: 'cat-fields' }, h('label', null, 'Без тренувань', days), h('label', null, 'О котрій', time)),
    h('label', { class: 'clock-auto' }, system, 'Сповіщення на телефоні'),
    h('small', { class: 'muted' }, 'Раз на день до нового тренування. Для фонових нагадувань сервер отримає адресу підписки й час сигналу.'),
    save, status, preview);
}
