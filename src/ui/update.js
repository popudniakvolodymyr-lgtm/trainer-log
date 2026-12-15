// Підказка «Є нова версія програми».
// sw.js віддає кеш першим: після оновлення сайту відкрита сторінка ще зі старих файлів, а новий
// service worker уже встановився й перебрав сторінку на себе (skipWaiting + clients.claim) — це й є
// сигнал controllerchange. Показуємо смужку з кнопкою «Оновити» (перезавантаження бере нові файли).

import { h } from './dom.js';

let bar = null;

/** Смужка під шапкою; повторний виклик нової не додає. */
export function showUpdateBar() {
  if (bar && bar.isConnected) return bar;
  bar = h('div', { id: 'update-bar', class: 'update-bar', role: 'status' },
    h('span', { class: 'update-text' }, 'Є нова версія програми'),
    h('button', {
      class: 'btn btn-primary update-btn', type: 'button', id: 'update-now',
      onclick: () => location.reload(),
    }, 'Оновити'));
  const top = document.getElementById('topbar');
  if (top) top.after(bar);
  else document.body.prepend(bar);
  return bar;
}

/**
 * Реєструє service worker і стежить за оновленням.
 * Перше встановлення (сторінка ще без service worker) — не оновлення, смужки немає.
 * Програму на головному екрані не закривають днями — тому перевірка ще й при кожному поверненні в неї.
 */
export function watchServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const sw = navigator.serviceWorker;
  let controlled = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (controlled) showUpdateBar();
    controlled = true;
  });
  // Старі інсталяції оновлюють класичний sw.js. Модуль підключає і його, і Web Push.
  sw.register('./push-worker.js', { type: 'module', updateViaCache: 'none' })
    .catch(() => sw.register('./sw.js')).then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => { /* без мережі — наступного разу */ });
    });
  }).catch((err) => console.warn('Service worker:', err));
}
