// Нова версія має змінювати й основний файл, який браузер перевіряє на оновлення.
import './sw.js?v=60';
import { openStore } from './src/store.js';
import { currentPlan, catTitle, notice } from './src/core/reminders.js';

// Сервер надсилає порожній сигнал. Актуальність і текст визначає сам телефон.
self.addEventListener('push', event => event.waitUntil((async () => {
  const store = await openStore({ persist: false });
  try {
    const plan = await currentPlan(store);
    if (!plan?.due || !plan.prefs.push || !plan.prefs.system) return;
    if (await store.setReminder({ ...plan.prefs, shown: plan.day }, plan.prefs)) {
      await self.registration.showNotification(catTitle, notice(plan.body));
    }
  } finally { store.close(); }
})()));

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window' });
    const tab = tabs.find(t => t.url.startsWith(self.registration.scope));
    return tab ? tab.focus() : self.clients.openWindow(self.registration.scope);
  })());
});
