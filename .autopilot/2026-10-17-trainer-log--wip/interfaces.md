# Інтерфейси

Файл, який кожен виконавець читає першим. Код — англійською (імена), інтерфейс — українською.

## Правила проєкту

- Стилі: спільні — `app.css` (таск 01); екранів запису — `css/screens.css` (таск 02); схем — `css/schemes.css` (таск 03). Усі три підключені в `index.html`.
- Статичний сайт без збирання і без npm-залежностей: `index.html`, `app.css`, `src/**/*.js` (ES-модулі, `import` з відносними шляхами з `.js`), `sw.js`, `manifest.webmanifest`, `icons/`. Усі шляхи відносні (сайт житиме в підпапці GitHub Pages).
- Чисті модулі (`src/core/*`) не торкаються DOM, IndexedDB, `window`, `navigator` — вони тестуються `node --test` з `test/*.test.js`.
- Перевірка всього проєкту: `node --test` з кореня. Запуск: `python -m http.server 8000` з кореня → http://localhost:8000.
- Кожен рядок інтерфейсу — українською. Жодного поля «нотатка» (R31).
- Не вигадувати цифр регулювань: приблизне/невідоме має `approx: true` і показується позначкою «⚠ приблизно — уточнити в залі».
- Час — `Date.now()` (мс). Дата сесії — рядок `YYYY-MM-DD` за локальним часом телефона.
- Нові файли в `src/` додавай у список кешу в `sw.js` (`PRECACHE`), і піднімай `CACHE_VERSION`.

## Межі, вирішені в специфікації

### Модель даних (`src/core/model.js`) — володіє формою даних

```js
// Усі сутності мають: id (uuid рядок), updatedAt (мс), deleted (bool, опц.)
Client     { id, name, updatedAt, deleted? }
Equipment  { id, name, siteName|null, siteNo|null, group, weightMode, exercises: Exercise[],
             adjustments: Adjustment[], schemeId|null, hidden?, custom?, updatedAt, deleted? }
  // group: 'chest'|'legs'|'shoulders'|'abs'|'arms'|'back'|'dumbbells'|'bar'|'cardio'
  // weightMode: 'single' | 'perHand' | 'bodyweight' | 'cardio'
Exercise   { id, name, deleted? }
Adjustment { id, label, kind: 'positions'|'options', count?, options?: [{id,label,color?}],
             approx?: bool, unknown?: bool, deleted? }
  // 'positions' → значення 1..count; 'options' → id одного з options
  // ручка: { id:'handle', kind:'options', options: HANDLES } (id ручок див. catalog)
Session    { id, clientId, equipmentId, exerciseId, date:'YYYY-MM-DD', sets: Set[], updatedAt, deleted? }
Set        single:     { reps, weight }
           perHand:    { reps, left, right }
           bodyweight: { reps, extra|null }
           cardio:     { minutes, km|null, kcal|null }
Setting    { id: `${clientId}|${exerciseId}|${adjustmentId}`, clientId, equipmentId, exerciseId,
             adjustmentId, value, updatedAt, by:'trainer'|'client' }
Meta       { role:'trainer'|'client'|null, deviceId, clientId|null (у клієнта — його id),
             trainerName|null, lastBackupAt|null, aliases: {[foreignClientId]: localClientId} }
```

Експорти: `uuid()`, `today()`, `GROUPS` (id → українська назва, порядок), `WEIGHT_MODES`,
`validateSet(weightMode, raw) → {ok:true, set} | {ok:false, errors:{field: 'текст'}}` (приймає кому в числах),
`formatSet(weightMode, set) → '10 × 40 кг' | '10 × Л 20 / П 22,5 кг' | '30 хв · 5 км'`,
`formatDate('YYYY-MM-DD') → '17.10.2026'`.

### Каталог (`src/core/catalog.js`) — стартові дані

`HANDLES` — 5 ручок `{id, label}`: `v-bar` V-подібна, `rope` Канат, `d-handle` Одинарна D-ручка, `short-bar` Коротка пряма, `long-bar` Довга пряма.
`seedEquipment() → Equipment[]` — детерміновані id (`eq-03`, `eq-26`, `eq-dumbbells`, …; вправи `eq-03-a`, …), щоб у тренера й клієнта збігались.
`HANDLE_ADJUSTMENT` — готове регулювання «Ручка».
Схемні тренажери: `eq-03` «Метелик» (schemeId `butterfly`, вправи «Зведення рук» `eq-03-a`, «Відведення рук назад» `eq-03-b`, регулювання `handles-pos` (5, approx), `seat` (5, approx)); `eq-21` (schemeId `lever-pulldown`, `seat` (5, unknown), `grip` options `green|red|orange` з кольорами); `eq-26` (schemeId `low-row`, `handle`).

### Злиття й файл обміну (`src/core/sync.js`) — володіє форматом файлу

```js
FORMAT = 'trainer-log', VERSION = 1
buildPackage(kind, data, meta) → object      // kind: 'client-to-trainer'|'trainer-to-client'|'backup'
  // data = { clients, equipment, sessions, settings } — що вже відібрано під цей kind
  // package: { format, version, kind, createdAt, from:{role, deviceId}, client?:{id,name}, clients?, equipment, sessions, settings, meta? }
parsePackage(text) → {ok:true, pkg} | {ok:false, error:'текст українською'}
mergeEntities(local[], incoming[]) → { merged[], added:n, updated:n }   // за id, більший updatedAt перемагає, deleted теж
planImport(pkg, localState) → { needsClientChoice: bool, candidates: Client[], ... }  // для R47i
applyImport(pkg, localState, {targetClientId?}) → { state: changedSets, summary:{sessions:{added,updated}, settings:{…}, equipment:{…}} }
  // перепризначає clientId з файлу на targetClientId (та записує alias); ідемпотентно
selectForClient(state, clientId) → data   // що тренер шле клієнту: його сесії, налаштування, весь каталог
```

Правила напрямів: телефон тренера приймає `client-to-trainer` і `backup`; телефон клієнта — `trainer-to-client` і `backup`; телефон без ролі — `trainer-to-client` (стає клієнтом) або `backup` (стає тим, ким був). Інше — помилка без змін.
`trainer-to-client`: клієнт переймає `client.id` тренера як свій (перепризначає свої старі записи) — історія 35.

### Сховище (`src/store.js`) — володіє IndexedDB

```js
openStore() → Promise<Store>
Store: getMeta(), setMeta(patch),
       all(kind), get(kind, id), put(kind, obj), putMany(kind, objs),   // kind: 'clients'|'equipment'|'sessions'|'settings'
       remove(kind, id)  // м'яко: deleted:true, updatedAt:now
       snapshot() → {meta, clients, equipment, sessions, settings}; replaceAll(snapshot)
```
При першому відкритті без даних — засіває `seedEquipment()`. `put` ставить `updatedAt = Date.now()`, якщо не передано.

### Графік (`src/core/chartdata.js` + `src/ui/chart.js`)

`chartSeries(weightMode, sessions) → { series:[{key, label, color, points:[{t, y, label}]}], yUnit }` — чисто, без обчислення «робочої ваги»: кожен підхід — точка.
`renderChart(container, seriesResult)` — SVG, адаптивна ширина, підписи українською, порожній стан.

### Схеми (`src/schemes/*.js`)

```js
// src/schemes/index.js
renderScheme(container, equipment, exerciseId, values, {onPick(adjustmentId)})
  // values: {[adjustmentId]: value}; без schemeId → заглушка + список регулювань
// кожна схема: export function draw(values, adjustments) → SVG-рядок з елементами data-adj="<adjustmentId>"
// src/schemes/handles.js: handleIcon(handleId) → SVG-рядок
```

### Інтерфейс (`src/ui/*.js`, `src/app.js`)

Маршрути за `location.hash`: `#/start`, `#/clients`, `#/client/<id>`, `#/client/<id>/eq/<eqId>[/<exId>]`, `#/equipment` (тренер), `#/settings`.
`src/ui/dom.js` — `h(tag, attrs, ...children)`, `toast(text)`, `confirmDialog(text) → Promise<bool>`, `sheet(content)` (нижня панель для вибору). Без `alert/confirm` браузера.
`src/share.js` — `shareFile(filename, text) → 'shared'|'downloaded'`, `pickFile() → Promise<string|null>`.

### Тестові шви

`src/core/*` через `node --test`. UI перевіряється руками/браузером.

## Що побудували таски

### T01 — каркас
- model: `uuid()`, `today(date?)`, `GROUPS`, `WEIGHT_MODES` (заморожені «id → назва», порядок = порядок меню), `validateSet`, `formatSet`, `formatDate`, також `formatNumber(n)`, `settingId(clientId, exerciseId, adjustmentId)`.
- catalog: `HANDLES`, `HANDLE_ADJUSTMENT`, `seedEquipment()` → 28 тренажерів, `updatedAt:0`; id `eq-dumbbells`/`eq-bar`/`eq-cardio`; вправи `eq-NN-a`, кардіо `eq-cardio-a/b/c`.
- store: `openStore({indexedDB?, name?, persist?})`; `all(kind, {withDeleted})` без видалених за замовчуванням; `put(kind, obj, {keepUpdatedAt})` ставить `updatedAt=now`, якщо не `keepUpdatedAt`; `putMany` зберігає переданий `updatedAt` (для імпорту); `close()`, `KINDS`, `requestPersist()`; `replaceAll` лишає `deviceId` телефона; засівання доповнює відсутні id з seed при кожному відкритті.
- app.js: таблиця `routes` `{pattern, name, roles, own, keys, render}`; `render(container, ctx)`, `ctx = {store, meta, params, navigate(hash), rerender()}`; `homeFor(meta)`. Екрани clients/client/exercise/equipment — заготовки; таски 02/03 замінюють їхній render.
- dom: `h`, `mount(container, ...children)`, `toast(text,{duration})`, `confirmDialog(text,{ok,cancel,danger}) → Promise<bool>`, `sheet(content | (close)=>Node, {title}) → {el, close, closed}`.
- start.js: `renderStart`, `installHint()`, `isStandalone()`; settings.js: `renderSettings`, контейнери `#settings-exchange` / `#exchange-actions` / `#backup-actions` для таску 04.
- schemes/index.js: `renderScheme` за контрактом + `valueLabel`, `renderAdjustmentList`, `APPROX_TEXT`.
- Екрани: `renderClients`, `renderClient`, `renderExercise`, `renderEquipment` — `(container, ctx)` у `src/ui/<clients|client|exercise|equipment>.js`; `app.js` лише імпортує — таски 02/03 замінюють ці файли, `app.js` не чіпають.
- Рендер іде у відокремлений `div.screen-root` і вставляється в `#view` лише якщо `renderId` ще актуальний — під час `render` контейнер ще НЕ в DOM: графік масштабується через `viewBox` (або міряє після вставки).
- Битий хеш → головний екран ролі. `h()` створює SVG-елементи для `svg, g, path, line, rect, circle, text, title, clipPath, linearGradient, stop, marker, use, defs, tspan…`.
- `sw.js` (`CACHE_VERSION`, `PRECACHE`) у хвилі 2 не чіпати — нові файли таски 02/03 називають у контракті, таск 04 додає їх у кеш.

### T03 — схеми
- `renderScheme(container, equipment, exerciseId, values?, {store, clientId, role, onPick, onChange}) → container`: без `values` читає зі `store`; зі `store`+`clientId` сам відкриває панель, зберігає Setting (`by=role`) і перемальовує на місці; `onPick` — лише без `store`. Також `valueLabel`, `renderAdjustmentList(eq, values, {onPick, only})`, `loadValues(store, clientId, exId)`, `APPROX_TEXT`, `SCHEMES`, `schemeFor`, `handleIcon`.
- Модуль схеми: `{id, ADJUSTMENTS, HINTS, draw(values, adjustments) → '<svg…>'}` з `data-adj` / `data-badge`+`data-value` / `data-pos="adj:n"` / `data-opt`, `optionIcon?`. `handles.js`: `handleIcon(id,{width,height})`, `handleArt(id)`. `values.js`: `valuesFor(settings, clientId, exId)`, `makeSetting({...})`, `isSet`, `positionHint`, `activeAdjustments`, `activeExercises`.
- `equipment-edit.js` (чисті → новий Equipment): `renameEquipment`, `setHidden`, `addEquipment({name,group,weightMode,exerciseName})`, `addExercise/renameExercise/removeExercise`, `addAdjustment({kind:'positions'|'options'|'handle'})`, `renameAdjustment`, `renameOption`, `addOption`, `setPositionCount`, `removeAdjustment`, `parseOptions`.
- Нові файли поза кешем `sw.js`: `src/schemes/{registry,svg,values,handles,butterfly,lever-pulldown,low-row,equipment-edit}.js` — додає таск 04. На `#/equipment` ще ніщо не веде — посилання для тренера додає таск 04 у `settings.js`.

### T02 — клієнти, запис, графік
- `chartSeries(weightMode, sessions) → {series:[{key,label,unit,color,points:[{t,y,label,n}]}], yUnit}`; `t` — початок дня UTC (мс), `n` — номер підходу в дні; ключі серій `weight` | `left,right` | `extra` або `reps` | `minutes,km`; порожні серії не повертаються. Також `dateToT`, `COLORS`. `renderChart(container, result)` (viewBox 360×230; кардіо — дві осі Y), `niceTicks`, `EMPTY_TEXT`.
- Екран вправи викликає `renderScheme(box, equipment, exercise.id, values, {onPick, store, clientId, role, rerender})`; схема зберігає сама (T03), `onPick` — запасний шлях.
- `src/ui/log-data.js`: `listSessions, lastSet, addSet, updateSet, deleteSet, settingValues, saveSetting, clearSetting, deleteClient, recentEquipmentIds`; `src/ui/log-form.js`: `openSetForm, openSettingPicker, SET_FIELDS`. Видалення клієнта м'яко видаляє його сесії й налаштування.
- Кнопки «Записати підхід» і «+ Додати клієнта» — фіксована нижня панель `.log-bar`.
- Браузерна перевірка: лише headless Chrome через CDP зі свіжим профілем (як у T01) — НЕ браузер користувача.

### T04 — обмін і копія
- sync: `parsePackage(text, {role}?)` (з `role` перевіряє напрям), `buildPackage(kind, data, meta, {now}?)`, `mergeEntities → {merged, changed, added, updated, removed}`, `planImport → {error?, needsClientChoice, candidates, clientName, targetClientId, adopt, fromName, becomesRole}`, `applyImport(pkg, state, {targetClientId?, now?}) → {state, summary}` (targetClientId = id з файлу означає «Створити картку»), `selectForClient`, `selectForTrainer`, `selectBackup`, `backupDue(meta, sessions, now?)`, `summaryText`, `exchangeFileName`, `KINDS`, `BACKUP_DUE_DAYS`.
- share: `shareFile → 'shared'|'downloaded'|'cancelled'|'blocked'`, `downloadFile`, `pickFile`. exchange: `sendToTrainer(ctx)`, `sendToClient(ctx, clientId)`, `saveBackup(ctx)`, `openFile(ctx, {expect, title})`, `sendButton(ctx, clientId)`, `backupBanner(ctx) → Promise<Node|null>`.
- store: `applyChanges({clients?, equipment?, sessions?, settings?, meta?})` — одна транзакція, `updatedAt` як передано, `deviceId` не чіпає.
- `sw.js`: 41 файл у PRECACHE, `CACHE_VERSION=3`.

## Межі правок (таски 05–07)

- Equipment отримує `rare?: bool` (у меню — в кінці групи, сірим) і `catalogVersion` у meta (`meta.catalogVersion`). `CATALOG_VERSION` — експорт `catalog.js`.
- `weightStep(equipment) → 5 (блок) | 2.5 (диски) | null (гантелі, турнік, кардіо)` у `model.js`; `validateSet(weightMode, raw, {step})`.
- Нові `schemeId` (рядки) задає каталог (таск 05). Реєстр `src/schemes/registry.js` (таск 05) підтягує схеми з двох файлів-збірок: `src/schemes/upper.js` (груди, спина, плечі, руки, прес, гантелі — таск 06) і `src/schemes/legs.js` (ноги — таск 07), кожен `export const SCHEMES = [/* модулі схем {id, ADJUSTMENTS?, HINTS?, draw} */]`. Таск 05 створює їх порожніми і кладе в PRECACHE `sw.js`; 06 і 07 пишуть лише у свій файл. `schemeId` без реалізованої схеми → поточна заглушка.
- Схема без регулювань: `draw(values, adjustments)` малює тренажер; підпис «Регулювань немає — лише вага» дає `renderScheme`.

### T05 — каталог правок
- catalog: `CATALOG_VERSION=2`; `seedEquipment()` (кожен запис `catalogVersion:2`, `hidden`/`rare`); `upgradeEquipment(equipment, {sessions, settings}) → змінені Equipment[]` (чиста; `retired:true` для eq-16 і старого eq-dumbbells); `menuEquipment(equipment, clientSessions) → [{equipment, muted}]`. model: `weightStep(eq) → 5|2.5|null`, `validateSet(mode, raw, {step})`, `stepText(step)`. store: апгрейд при відкритті, після `replaceAll` і після `applyChanges` з equipment; `meta.catalogVersion`. `openSetForm({step})`. index.js: `NO_ADJ_TEXT`. registry: вбудовані butterfly, low-row, 'lever-row' (тимчасово старий модуль); модуль з тим самим id в `upper.js`/`legs.js` замінює вбудований.
- **schemeId → регулювання (id: кількість)** — upper (таск 06): plate-chest-press eq-02: seat 5⚠; butterfly eq-03 (є); lateral-raise eq-12: seat 5⚠; plate-shoulder-press eq-14: grip-pos (pos-1/pos-2), seat 5⚠; ab-station eq-15 (вправи eq-15-a Ротація, eq-15-b Скручування): —; assisted-dip eq-17, cable-curl eq-19, assisted-pullup eq-20 (rare): —; triceps-press eq-18: —; lever-pulldown eq-21: grip-pos (pos-1 «Ширше»/pos-2 «Вужче»), roller 5⚠; lever-row eq-22: seat 5⚠, grip green/red/orange; cable-pull eq-24: —; lat-pulldown eq-25: handle, roller 5⚠; low-row eq-26 (є). Сховані (схема не обов'язкова): cable-chest-press eq-01, cable-shoulder-press eq-13, cable-extension eq-23. Гантелі (без регулювань): db-curl, db-bench-curl, db-hammer, db-lateral, db-front, db-press, db-fly, db-seated-press, db-row, db-overhead, db-lunge, db-squat; id тренажера `eq-<schemeId>`, вправи `eq-<schemeId>-a`.
- legs (таск 07): leg-press eq-04: —; seated-leg-press eq-05 (схований): —; hip-adduction eq-06: —; leg-curl eq-07: roller 5⚠; hack-squat eq-08: —; hip-abduction eq-09: —; leg-extension eq-10: roller 5⚠, tilt 5⚠, backrest 5⚠.
- `lever-row` у `upper.js` замінює вбудований; тести трьох хватів у `test/schemes.test.js` прив'язані до старого модуля — таск 06 оновлює їх.
- `isOffMenu(eq)` = `hidden === true || (retired && hidden !== false)` (див. T05); `retired` лише на eq-16 / старому eq-dumbbells, що дослівно збігаються з засівом v1. На екрані «Тренажери» — позначка «прибрано з каталогу», «Показати» ставить `hidden:false`.

## Межі другої черги правок (таски 08–10)

- **Новий контракт модуля схеми** (таск 08 вводить, 09/10 переводять усі тренажери): `{id, ADJUSTMENTS?, HINTS?, art({exerciseId, mini}) → SVG-рядок (лише тренажер і людина, ракурс ¾; mini=true — силует для значка без людини й дрібниць), MARKERS: {[adjustmentId]: {x, y}} (координати міток у viewBox art), PICKERS?: {[adjustmentId]: (value, adjustment) → SVG-рядок}}`. PICKERS малює наочність у вікні вибору (шкала, коло шарніра, зони хвату, ручки). Старий контракт `draw(values, adjustments)` лишається робочим, поки модуль не переведено (гантелі можуть лишитися на старому).
- `renderScheme(...)` (таск 08) сам компонує: art + мітки (вибране значення підсвічує мітку) + список регулювань під малюнком + вікно вибору з PICKERS. Сигнатура `renderScheme(container, equipment, exerciseId, values?, opts)` — без змін.
- `equipmentIcon(equipment) → SVG-рядок` (таск 08, `src/schemes/index.js`): `art({mini:true})`, значок гантелі для групи «Гантелі», без схеми — нейтральна іконка.
- Кардіо: `eq-cardio` отримує `schemeId:"cardio"` (таск 08, `CATALOG_VERSION` +1); модуль `cardio` малює за `exerciseId` (`eq-cardio-a` доріжка, `-b` велотренажер, `-c` еліпс) — таск 10.
- Файли схем: таск 09 — `src/schemes/upper.js`, `butterfly.js`, `low-row.js`, `lever-pulldown.js`; таск 10 — `src/schemes/legs.js`, `src/schemes/cardio.js` (таск 08 створює заглушку, кладе в PRECACHE і registry).

### T08 — каркас схем (як реалізовано — малювати саме за цим)
- Модуль: `{id, HINTS?, art({exerciseId, mini}) → '<svg viewBox="0 0 W H">…</svg>', MARKERS, PICKERS?}`; є `art` → `draw` не викликається; модулі лише з `draw` працюють як раніше. `isSchemeModule(mod)`: непорожній рядок `id` + `art` або `draw`.
- `art`: viewBox починається з "0 0", рекомендовано W≈360; радіус мітки = W/40; `art` малює свій фон; жодного тексту значень, бейджів, шкал, рамок. `mini=true` — значок меню (бокс 42×36, preserveAspectRatio meet): без людини і дрібниць.
- `MARKERS = {[adjId]:{x,y}}` або `(exerciseId) → такий об'єкт`; координати у viewBox `art`. Мітки вставляє `renderScheme` (`<g class="sc-markers">` перед останнім `</svg>`): кольорова точка без цифр; `is-set` (залита з ореолом) / `is-empty` (біла з кольоровим кільцем) / `is-active` поки відкрито вибір. Колір — `markerColor(i)` за порядком регулювань з міткою; той самий колір у рядку списку.
- `PICKERS[adjId](value|undefined, adjustment) → SVG-рядок` — над кнопками значень у вікні вибору; PICKER сам підсвічує вибране; елементи з `data-pick="<номер позиції|id варіанта>"` стають кнопками вибору.
- index.js: `schemeSvg(sc, eq, exId, values)`, `adjustmentRows(eq, values, sc?, exId?)`, `pickerArt`, `schemeMarkers`, `markerColor`, `equipmentIcon(eq, sc=schemeFor(eq))` (`data-icon="dumbbell"` для «Гантелі», `art({mini:true})`, інакше `data-icon="machine"`); `renderScheme(..., opts.scheme)` — превʼю модуля поза реєстром.
- app.js: `backTarget(hash, meta)`, `backStep(hash, meta, prevHash)`, `isTabSwitch`; render екрана може повернути `{scrollY}`; `history.state = {prev, menu:{clientId, scrollY, query}}`.
- catalog: `CATALOG_VERSION=3`, `eq-cardio.schemeId="cardio"`; `upgradeEquipment` порівнює запис з каталогом його версії — наступна версія каталогу має зберегти точну копію v2/v3. `cardio.js` — `SCHEMES=[]`; у `test/schemes.test.js` cardio пропускається через `PENDING` — таск 10 прибирає. `sw.js` `CACHE_VERSION=5`.
- Поки 09/10 не перевели модуль, старий `draw` малює свої бейджі, а список під ним дублює значення — тимчасово.
- **Правило id у SVG (обов'язково для 09/10):** значки й схеми вставляються інлайн, десятки в одному DOM. Будь-який `id` в `art` (градієнти, clipPath у `<defs>`) — з префіксом `<schemeId>-` і з суфіксом `-mini` для `art({mini:true})`; посилання `url(#…)` — на ці ж префіксовані id. Без префікса id не вживати.

## Межі третьої черги (таски 11–14)

- Таск 11 (дані): новий `weightMode: 'legs'` для eq-04, eq-08: Set `{reps, weight, leg: null|'left'|'right'}`; старі сети `{reps,left,right}` на цих тренажерах читаються й форматуються як були. `CATALOG_VERSION` 4 (заморожена копія v3 для міграції): eq-07 регулювання `lever` (5⚠) і `roller` (5⚠); eq-21 і eq-14 — `grip-pos` з варіантами `pos-1` «Прямий», `pos-2` «Під 90°»; `eq-bar` — `schemeId: "pullup-bar"`, регулювання `grip` з варіантами `normal` «Звичайний», `wide` «Широкий», `reverse` «Обратний». «Змінити роль» у налаштуваннях і на старті.
- Таск 12 (картка): вкладки «Тренажери / Сьогодні / Календар» у `src/ui/client.js` + нові `src/ui/today.js`, `src/ui/calendar.js`; він же єдиний, хто в хвилі 11 чіпає `sw.js` (PRECACHE нових файлів, `CACHE_VERSION`).
- Таск 13: `src/schemes/legs.js` — eq-07 (MARKERS для `lever`, `roller`), eq-10 (PICKERS дисками й рейкою). Таск 14: `src/schemes/upper.js` — eq-21 (перемалювати), eq-14, новий модуль `pullup-bar`.

### T11 — дані третьої черги (як реалізовано)
- `weightMode 'legs'` (eq-04, eq-08), крок 2,5; сет `{reps, weight, leg: null|'left'|'right'}`; старі `{reps,left,right}` лишаються (`isLegacyHandsSet`). `formatSet('legs')` → «10 × 120 кг» | «10 × 60 кг · ліва нога» | «… · права нога». `chartSeries('legs')` ключі: `weight`, `leg-left`, `leg-right`, старі `left`/`right`.
- eq-07: `lever` «Важіль» і `roller` «Валік», positions 5 ⚠. eq-14, eq-21: `grip-pos` «Хват», `pos-1` «Прямий», `pos-2` «Під 90°». eq-bar: `schemeId 'pullup-bar'`, `grip` «Хват»: `normal` «Звичайний», `wide` «Широкий», `reverse` «Обратний».
- `CATALOG_VERSION=4`, заморожена `seedV3`; змінене тренером регулювання зливається по полях і варіантах.
- model: `localRecordCounts(state, meta)`, `hasLocalRecords(state, meta)`. store: `clearAll()` (лишає deviceId, засіває каталог). settings.js: `changeRole(ctx, {ask?}) → bool`, `askRoleChange(info, ctx)`, `changeRoleButton(ctx)` (id `change-role`) — таск 12 вставляє його на головний екран клієнта в `client.js`.
- Тимчасово червоні 2 тести поза зоною T11: `test/schemes.test.js` (немає схеми 'pullup-bar' — таск 14 додає) і `test/schemes-legs.test.js` (eq-07 MARKERS тепер `lever`+`roller` — таск 13 оновлює).
- Також змінено `src/ui/clients.js` (кнопка «Змінити роль» на головному екрані тренера). Тип ваги «Дві ноги / одна нога» доступний і для власних тренажерів тренера (A → G33: тренер може додати свій жим ногами). Новий підхід після старого Л/П підставляє в «Дві ноги» суму сторін.

## Межі четвертої черги (таски 15–16)

- Таск 15: запис на дату — `openSetForm` отримує `date` (рядок YYYY-MM-DD, за замовчуванням сьогодні); `addSet(store, {..., date})` кладе підхід у сесію цієї дати; маршрут екрана тренажера може нести дату (напр. `#/client/<id>/eq/<eqId>/<exId>?date=YYYY-MM-DD` або через `history.state`) — вирішує таск 15 і описує в контракті. Кошик і підтвердження в історії (`src/ui/exercise.js`), збереження прокрутки. `sw.js` — лише таск 15.
- Таск 16: `src/schemes/upper.js` — PICKER `grip-pos` для eq-14 (`plate-shoulder-press`) — нова форма L; eq-21 лишається з поточним PICKER.

## Межі п'ятої черги (таски 17–19)

- **Таск 17 (дані, форма, рядок підходу):** Set отримує необов'язкові поля `adj: {[adjustmentId]: optionId}` (лише регулювання `kind:'options'`) і `feel: 1..5`. Вага вправи — `exerciseWeightMode(equipment, exerciseId)` (у `src/core/model.js`): Exercise може мати власний `weightMode`, інакше — тренажера; усі місця, що беруть `equipment.weightMode` для сетів (форма, історія, графік, «Сьогодні», «Календар»), переходять на неї. `weightStep` враховує `equipment.step` (явний крок тренажера). Каталог: `CATALOG_VERSION=5` з замороженою копією v4; група `barbell` «Штанга» після `dumbbells`; id і schemeId фіксовані:
  - штанга `eq-bb-<slug>` / `bb-<slug>`, slug: `bench` Жим штанги лежачи, `incline` Жим штанги на похилій лаві, `deadlift` Станова тяга, `romanian` Румунська тяга, `squat` Присідання зі штангою, `row` Тяга штанги в нахилі, `ohp` Жим штанги стоячи, `curl` Біцепс зі штангою, `skull` Французький жим лежачи, `hip-thrust` Ягідний міст зі штангою; `weightMode 'single'`, `step 2.5`; `bench`, `incline` — регулювання `grip` «Хват» (`narrow` Вузький, `normal` Звичайний, `wide` Широкий); `deadlift` — `stance` «Стійка» (`classic` Класична, `sumo` Сумо).
  - кросовер `eq-crossover` «Кросовер», група `chest`, schemeId `crossover`, `step 5`; вправи `eq-crossover-a` Зведення рук у кросовері (perHand), `-b` Зведення рук знизу вгору (perHand), `-c` Тяга каната до обличчя (single), `-d` Розгинання на трицепс (single), `-e` Згинання на біцепс (single), `-f` Тяга одною рукою (perHand); регулювання `height` «Висота блока» positions 5 approx, `handle` — `HANDLE_ADJUSTMENT`.
  - Зона T17 не чіпає `src/schemes/`, `sw.js`, `test/schemes*.test.js`.
- **Таск 18 (схеми штанги):** новий `src/schemes/barbell.js` (`export const SCHEMES` — 10 модулів `bb-*`, новий контракт `art`), імпорт у `src/schemes/registry.js`, значок меню `data-icon="barbell"` для групи `barbell` у `src/schemes/index.js` (+ стиль у `css/schemes.css`), `sw.js` — PRECACHE `barbell.js` і `CACHE_VERSION=10` (один підйом на всю чергу), `test/schemes.test.js`, новий `test/schemes-barbell.test.js`.
- **Таск 19 (схема кросовера):** модуль `crossover` у `src/schemes/upper.js` (у його `SCHEMES`, без змін registry), `MARKERS(exerciseId)` для `height` і `handle`, `PICKERS.height` (стійка з 5 отворами), `PICKERS.handle` — з `src/schemes/handles.js`; тести — `test/schemes-upper.test.js`.
- Поки не приземлились усі три — `test/schemes.test.js` (schemeId каталогу без модуля) може бути червоним: це чужа незавершена зона.

### T17–T19, F4–F5 — п'ята черга (як реалізовано)
- model: `FEELS` [{value 1..5, emoji, label}], `feelOf(v)`, `exerciseWeightMode(eq, exId)`, `choiceAdjustments(eq)` (живі `kind:'options'`), `choiceLabels(eq, adj)`, `formatSetLine(eq, exId, set)` → «10 × 40 кг · Канат · 😣» (єдиний формат рядка підходу), `validateSet(mode, raw, {step, adjustments})` (невідомі adj/feel відкидаються мовчки), `weightStep(eq)` — спершу `eq.step`, група `barbell` → 2,5. `GROUPS.barbell='Штанга'` після `dumbbells`. Set `{…, adj?, feel?}`, Equipment `step?`, Exercise `weightMode?`.
- catalog: `CATALOG_VERSION=5`, заморожена `seedV4`; `matchesSearch(eq, query)` (назва + siteName + група). `upgradeEquipment` рахує «використаним» регулювання лише з settings — наступна зміна, що прибирає регулювання, має врахувати ключі `set.adj`.
- log-data: `initialChoices(eq, values, lastSet)` (ключ з null/'' = очищено — з останнього підходу не береться), `formChoices(store, eq, {clientId, exerciseId, sessions, upTo}) → Promise` (налаштування читаються в момент відкриття форми), `saveChoices(store, {clientId, equipmentId, exerciseId, adj, by}) → n` (пише лише змінені; лише новий підхід на сьогодні). `openSetForm` опції `{choices, chosen, chosenFor(date) → obj|Promise, adjustments}`; після «Зберегти й додати ще» смайлик скидається, вибір лишається. >3 вправ — вкладки сіткою в 2 колонки (`.ex-switch-many`).
- schemes: `src/schemes/barbell.js` — `SCHEMES` 10 модулів `bb-*` (3D-примітиви з legs.js), `BARBELL_ICON`; `bb-bench`/`bb-incline` `MARKERS.grip`+`PICKERS.grip` (`narrow|normal|wide`), `bb-deadlift` `MARKERS.stance`+`PICKERS.stance` (`classic|sumo`); `equipmentIcon` → `data-icon="barbell"` для групи `barbell`. `crossover` у `upper.js`: `MARKERS(exId)` `height`/`handle`, `PICKERS.height` (5 отворів, жовтий фіксатор), `PICKERS.handle` = handlePicker. `sw.js` `CACHE_VERSION=10`.
- Браузерні перевірки: профіль Chrome з довгим шляхом ламає Cache Storage — профіль з коротким шляхом (`C:\Users\User\AppData\Local\Temp\<коротко>`).

## Межі шостої черги (таски 20–22)

- **Таск 20 (дані):** `CATALOG_VERSION=6` із замороженою копією v5; `eq-crossover` → `height` positions `count: 23`, без `approx`; `eq-07` → `roller` `count: 6`, `lever` `count: 7`, без `approx`. Незмінене тренером оновлюється, змінене тренером — лишається; збережені значення 1…5 лишаються дійсними. `sw.js` — `CACHE_VERSION=11` (один підйом на чергу). Зона: `src/core/catalog.js`, `sw.js`, `test/catalog.test.js`, `test/migration.test.js`.
- **Таск 21:** `crossover` у `src/schemes/upper.js` — `PICKERS.height` на N = `adjustment.count` (23) отворів; `MARKERS(exerciseId)` і каретка в `art` можуть залежати від значення лише якщо контракт це дозволяє — інакше мітка на типовій висоті вправи; тести — `test/schemes-upper.test.js`.
- **Таск 22:** `leg-curl` у `src/schemes/legs.js` — `PICKERS.roller` (6), `PICKERS.lever` (7) — диски-«краплі» з отворами по дузі за фото; основний `art` — диски на місцях; тести — `test/schemes-legs.test.js`.
- Пікери беруть кількість з `adjustment.count`, тож тести 21–22 можуть передавати регулювання напряму, не чекаючи таска 20.
