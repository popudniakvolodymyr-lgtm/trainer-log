// Service worker: кешує всі файли програми, щоб вона працювала без інтернету.
// Нові файли додавай до PRECACHE. Піднімай CACHE_VERSION разом із ?v= у push-worker.js.

const CACHE_VERSION = 60;
const CACHE_NAME = `trainer-log-v${CACHE_VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'src/ui/home.js',
  'push-worker.js',
  'src/core/reminders.js',
  'src/ui/reminders.js',
  'src/core/accuniq.js',
  'src/core/online.js',
  'src/ui/online.js',
  'src/ui/bench.js',
  'app.css',
  'manifest.webmanifest',
  'css/schemes.css',
  'css/screens.css',
  'icons/shtrykh-apple-touch-icon.png',
  'icons/shtrykh-icon-192.png',
  'icons/shtrykh-icon-512.png',
  'icons/shtrykh-icon-maskable-512.png',
  'images/schemes/ab-crunch.webp',
  'images/schemes/ab-rotation.webp',
  'images/schemes/assisted-dip.webp',
  'images/schemes/assisted-pullup.webp',
  'images/schemes/bb-bench.webp',
  'images/schemes/bb-curl.webp',
  'images/schemes/bb-deadlift.webp',
  'images/schemes/bb-hip-thrust.webp',
  'images/schemes/bb-incline.webp',
  'images/schemes/bb-ohp.webp',
  'images/schemes/bb-romanian.webp',
  'images/schemes/bb-row.webp',
  'images/schemes/bb-skull.webp',
  'images/schemes/bb-squat.webp',
  'images/schemes/bb-upright-row.webp',
  'images/schemes/butterfly-a.webp',
  'images/schemes/butterfly-b.webp',
  'images/schemes/cable-curl.webp',
  'images/schemes/cable-pull.webp',
  'images/schemes/cardio-bike.webp',
  'images/schemes/cardio-elliptical.webp',
  'images/schemes/cardio-treadmill.webp',
  'images/schemes/crossover-a.webp',
  'images/schemes/crossover-b.webp',
  'images/schemes/crossover-c.webp',
  'images/schemes/crossover-d.webp',
  'images/schemes/crossover-e.webp',
  'images/schemes/crossover-f.webp',
  'images/schemes/crossover-frame.webp',
  'images/schemes/crunch-decline.webp',
  'images/schemes/crunch-mat.webp',
  'images/schemes/db-bench-curl.webp',
  'images/schemes/db-curl.webp',
  'images/schemes/db-fly.webp',
  'images/schemes/db-front.webp',
  'images/schemes/db-front-fly.webp',
  'images/schemes/db-hammer.webp',
  'images/schemes/db-lateral.webp',
  'images/schemes/db-lunge.webp',
  'images/schemes/db-overhead.webp',
  'images/schemes/db-press.webp',
  'images/schemes/db-row.webp',
  'images/schemes/db-seated-press.webp',
  'images/schemes/db-squat.webp',
  'images/schemes/dips.webp',
  'images/schemes/hack-squat.webp',
  'images/schemes/hip-abduction.webp',
  'images/schemes/hip-adduction.webp',
  'images/schemes/hyperextension.webp',
  'images/schemes/lat-pulldown.webp',
  'images/schemes/lateral-raise.webp',
  'images/schemes/leg-curl.webp',
  'images/schemes/leg-extension.webp',
  'images/schemes/leg-press.webp',
  'images/schemes/lever-pulldown.webp',
  'images/schemes/lever-row.webp',
  'images/schemes/low-row.webp',
  'images/schemes/plate-chest-press.webp',
  'images/schemes/plate-front.webp',
  'images/schemes/plate-shoulder-press.webp',
  'images/schemes/pullup-bar.webp',
  'images/schemes/seated-calf.webp',
  'images/schemes/smith-bench.webp',
  'images/schemes/smith-incline.webp',
  'images/schemes/smith-squat.webp',
  'images/schemes/smith-squat-angled.webp',
  'images/schemes/triceps-press.webp',
  'images/schemes/trx-curl.webp',
  'src/app.js',
  'src/share.js',
  'src/store.js',
  'src/core/catalog.js',
  'src/core/chartdata.js',
  'src/core/measure.js',
  'src/core/revisions.js',
  'src/core/model.js',
  'src/core/program.js',
  'src/ui/program.js',
  'src/core/stats.js',
  'src/ui/stats.js',
  'src/core/goals.js',
  'src/ui/goals.js',
  'src/core/gym.js',
  'src/ui/gym.js',
  'src/core/muscles.js',
  'src/core/sync.js',
  'src/core/timer.js',
  'src/schemes/barbell.js',
  'src/schemes/butterfly.js',
  'src/schemes/cardio.js',
  'src/schemes/dumbbells.js',
  'src/schemes/equipment-edit.js',
  'src/schemes/handles.js',
  'src/schemes/index.js',
  'src/schemes/legs.js',
  'src/schemes/lever-pulldown.js',
  'src/schemes/low-row.js',
  'src/schemes/registry.js',
  'src/schemes/svg.js',
  'src/schemes/upper.js',
  'src/schemes/values.js',
  'src/ui/calendar.js',
  'src/ui/chart.js',
  'src/ui/client.js',
  'src/ui/muscles.js',
  'src/ui/clients.js',
  'src/ui/clock.js',
  'src/ui/dom.js',
  'src/ui/equipment.js',
  'src/ui/exchange.js',
  'src/ui/exercise.js',
  'src/ui/log-data.js',
  'src/ui/log-form.js',
  'src/ui/measures.js',
  'src/ui/settings.js',
  'src/ui/start.js',
  'src/ui/today.js',
  'src/ui/update.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('trainer-log-') && k !== CACHE_NAME).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

// Спершу кеш (офлайн), потім мережа; навігація без мережі — index.html.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.cache === 'no-store') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const index = await cache.match('index.html');
        if (index) return index;
      }
      throw err;
    }
  })());
});
