import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMES as BARBELL } from '../src/schemes/barbell.js';
import { SCHEMES, schemeFor, isSchemeModule } from '../src/schemes/registry.js';
import { schemeSvg, schemeMarkers, equipmentIcon } from '../src/schemes/index.js';

// Очікування — зі spec.md («Правки, п'ята черга» P3) та interfaces.md («Межі п'ятої черги»: id eq-bb-<slug> /
// bb-<slug>, група barbell, хват narrow/normal/wide на жимах лежачи, стійка classic/sumo на становій;
// «T08 — каркас схем»: контракт art, правило id у SVG, mini), не з коду під тестом.
const SLUGS = {
  bench: 'Жим штанги лежачи',
  incline: 'Жим штанги на похилій лаві',
  deadlift: 'Станова тяга',
  romanian: 'Румунська тяга',
  squat: 'Присідання зі штангою',
  row: 'Тяга штанги в нахилі',
  'upright-row': 'Тяга штанги до підборіддя',
  ohp: 'Жим штанги стоячи',
  curl: 'Біцепс зі штангою',
  skull: 'Французький жим лежачи',
  'hip-thrust': 'Ягідний міст зі штангою',
};
const GRIP = {
  id: 'grip', label: 'Хват', kind: 'options',
  options: [{ id: 'narrow', label: 'Вузький' }, { id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }],
};
const STANCE = {
  id: 'stance', label: 'Стійка', kind: 'options',
  options: [{ id: 'classic', label: 'Класична' }, { id: 'sumo', label: 'Сумо' }],
};
const ADJ = { bench: [GRIP], incline: [GRIP], deadlift: [STANCE] };

/** Тренажер-вправа зі штангою так, як його описує interfaces.md (каталог — зона таску 17). */
const eqOf = (slug) => ({
  id: `eq-bb-${slug}`, name: SLUGS[slug], siteName: null, siteNo: null, group: 'barbell', weightMode: 'single',
  step: 2.5, schemeId: `bb-${slug}`, exercises: [{ id: `eq-bb-${slug}-a`, name: SLUGS[slug] }],
  adjustments: ADJ[slug] || [], updatedAt: 0,
});
const exOf = (slug) => `eq-bb-${slug}-a`;
const mod = (slug) => BARBELL.find((m) => m.id === `bb-${slug}`);

// Кількість відкритих і закритих тегів збігається (SVG — це XML).
function tagsBalanced(svg) {
  const stack = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, close, name, , self] = m;
    if (self) continue;
    if (close) { if (stack.pop() !== name) return false; } else stack.push(name);
  }
  return stack.length === 0;
}
const viewBox = (svg) => {
  const m = /^<svg[^>]*viewBox="([^"]+)"/.exec(svg);
  return m ? m[1].split(/[\s,]+/).map(Number) : null;
};

/** Правило id (interfaces.md, T08): кожен id — з префіксом schemeId, у mini — із суфіксом -mini; url(#…) — на свої id. */
function idsOk(svg, schemeId, mini) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of ids) {
    if (!id.startsWith(`${schemeId}-`)) return `id без префікса: ${id}`;
    if (mini !== id.endsWith('-mini')) return `id без/із зайвим -mini: ${id}`;
  }
  for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) if (!ids.includes(m[1])) return `url на чужий id: ${m[1]}`;
  return null;
}

/** Спільні перевірки малюнка art: SVG, viewBox від 0 0, без тексту, бейджів і шкал. */
function checkArt(svg, schemeId, mini, what) {
  assert.match(svg, /^<svg[\s>]/, what);
  assert.match(svg, /<\/svg>$/, what);
  assert.ok(!/NaN|undefined|null|Infinity/.test(svg), `${what}: NaN/undefined у SVG`);
  assert.ok(tagsBalanced(svg), `${what}: незбалансовані теги`);
  const vb = viewBox(svg);
  assert.ok(vb && vb[0] === 0 && vb[1] === 0 && vb[2] > 0 && vb[3] > 0, `${what}: viewBox "0 0 W H"`);
  if (!mini) assert.ok(vb[2] >= 320 && vb[2] <= 400, `${what}: ширина ≈360`);
  assert.ok(!/<text[\s>]/.test(svg), `${what}: на малюнку немає тексту`);
  assert.ok(!/data-badge|data-pos=|sc-ring|sc-ruler|stroke-dasharray/.test(svg), `${what}: без бейджів, шкал і пунктирних рамок`);
  assert.equal(idsOk(svg, schemeId, mini), null, what);
  return vb;
}

test('збірка barbell.js: 11 модулів bb-* нового контракту, реєстр віддає їх за schemeId', () => {
  assert.deepEqual(BARBELL.map((m) => m.id).sort(), Object.keys(SLUGS).map((s) => `bb-${s}`).sort());
  for (const slug of Object.keys(SLUGS)) {
    const m = mod(slug);
    assert.ok(isSchemeModule(m), slug);
    assert.equal(typeof m.art, 'function', `${slug}: контракт art`);
    assert.equal(SCHEMES[`bb-${slug}`], m, `${slug}: у реєстрі`);
    assert.equal(schemeFor(eqOf(slug)), m, `${slug}: schemeFor`);
  }
});

test('кожна схема штанги: ракурс ¾, людина зі штангою, без тексту; id з префіксом; усі різні', () => {
  const arts = new Set();
  for (const slug of Object.keys(SLUGS)) {
    const svg = mod(slug).art({ exerciseId: exOf(slug), mini: false });
    checkArt(svg, `bb-${slug}`, false, slug);
    assert.ok(svg.includes('class="sc-person"'), `${slug}: людина у вправі`);
    assert.ok(svg.includes('class="sc-barbell"'), `${slug}: штанга`);
    arts.add(svg);
  }
  assert.equal(arts.size, 11, 'одинадцять різних малюнків');
});

test('значок: art({mini:true}) — штанга без людини для всіх bb-*; у меню «Штанга» — той самий значок', () => {
  const minis = new Set();
  for (const slug of Object.keys(SLUGS)) {
    const mini = mod(slug).art({ exerciseId: exOf(slug), mini: true });
    checkArt(mini, `bb-${slug}`, true, `${slug} mini`);
    assert.ok(mini.includes('data-icon="barbell"'), `${slug}: значок штанги`);
    assert.ok(!mini.includes('sc-person'), `${slug}: у значку людини немає`);
    const full = mod(slug).art({ exerciseId: exOf(slug), mini: false });
    assert.ok(full.includes('<image ') || mini.length < full.length);
    assert.equal(equipmentIcon(eqOf(slug)), mini, `${slug}: значок меню`);
    minis.add(mini);
  }
  assert.equal(minis.size, 1, 'усі вправи зі штангою — один значок');
});

test('MARKERS: хват — на жимах лежачи, стійка — на становій (у нижній частині, біля ніг); решта без міток', () => {
  for (const slug of Object.keys(SLUGS)) {
    const m = mod(slug);
    const markers = schemeMarkers(m, exOf(slug));
    const want = (ADJ[slug] || []).map((a) => a.id);
    assert.deepEqual(Object.keys(markers), want, `${slug}: мітки`);
    const [, , W, H] = viewBox(m.art({ exerciseId: exOf(slug), mini: false }));
    for (const [id, p] of Object.entries(markers)) {
      assert.ok(p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8, `${slug}/${id}: мітка поза малюнком`);
    }
    if (slug === 'deadlift') assert.ok(markers.stance.y > H * 0.6, 'стійка — внизу, біля ніг');
    if (!want.length) assert.ok(!schemeSvg(m, eqOf(slug), exOf(slug), {}).includes('data-marker'), `${slug}: зайві мітки`);
  }
  const bench = schemeSvg(mod('bench'), eqOf('bench'), exOf('bench'), { grip: 'wide' });
  assert.match(bench, /data-marker="grip"[^>]*data-value="wide"[^>]*class="[^"]*is-set/);
  const incline = schemeSvg(mod('incline'), eqOf('incline'), exOf('incline'), {});
  assert.match(incline, /data-marker="grip"[^>]*data-value=""[^>]*class="[^"]*is-empty/);
  const dl = schemeSvg(mod('deadlift'), eqOf('deadlift'), exOf('deadlift'), { stance: 'sumo' });
  assert.match(dl, /data-marker="stance"[^>]*data-value="sumo"[^>]*class="[^"]*is-set/);
});

// Картки вибору PICKER: [{pick, on, hands: ширина між кистями, feet?, shoulders?}] з data-* атрибутів картки.
const span = (s) => {
  if (!s) return null;
  const [a, b] = s.split(' ').map(Number);
  return Math.abs(b - a);
};
function cards(svg) {
  const found = [...svg.matchAll(/<g[^>]*data-pick="([^"]+)"[^>]*>/g)];
  return found.map((m, i) => {
    const tag = m[0];
    const body = svg.slice(m.index, i + 1 < found.length ? found[i + 1].index : undefined);
    const val = (name) => new RegExp(`${name}="([^"]+)"`).exec(body)?.[1];
    return {
      pick: m[1], on: /class="[^"]*is-on/.test(tag),
      hands: span(val('data-hands')), feet: span(val('data-feet')), shoulders: span(val('data-shoulders')),
    };
  });
}

test('вікно вибору хвату (жим лежачи і на похилій): гриф зверху, руки на трьох ширинах, вибраний підсвічено', () => {
  for (const slug of ['bench', 'incline']) {
    const pick = mod(slug).PICKERS && mod(slug).PICKERS.grip;
    assert.equal(typeof pick, 'function', `${slug}: PICKERS.grip`);
    const svg = pick('normal', GRIP);
    assert.match(svg, /^<svg[\s>][\s\S]*<\/svg>$/, slug);
    assert.ok(tagsBalanced(svg), slug);
    const c = cards(svg);
    assert.deepEqual(c.map((x) => x.pick), ['narrow', 'normal', 'wide'], slug);
    assert.deepEqual(c.filter((x) => x.on).map((x) => x.pick), ['normal'], `${slug}: підсвічено лише вибраний`);
    assert.deepEqual(cards(pick(undefined, GRIP)).filter((x) => x.on), [], `${slug}: без значення — нічого не підсвічено`);
    const [narrow, normal, wide] = c;
    assert.ok(narrow.hands > 0 && narrow.hands < normal.hands && normal.hands < wide.hands, `${slug}: вузький < звичайний < широкий`);
    assert.ok(narrow.hands <= narrow.shoulders * 1.1, `${slug}: вузький — на ширині плечей`);
    assert.ok(normal.hands > normal.shoulders, `${slug}: звичайний — ширше плечей`);
    for (const o of GRIP.options) assert.ok(svg.includes(o.label), `${slug}: підпис ${o.label}`);
  }
  // перейменований варіант — нова назва, екранована
  const renamed = { ...GRIP, options: GRIP.options.map((o) => (o.id === 'wide' ? { ...o, label: 'Широкий <дуже>' } : o)) };
  const p = mod('bench').PICKERS.grip('wide', renamed);
  assert.ok(p.includes('Широкий &lt;дуже&gt;') && !p.includes('<дуже>'));
});

test('вікно вибору стійки (станова): класична — ноги вузько, руки зовні; сумо — ноги широко, руки всередині', () => {
  const pick = mod('deadlift').PICKERS && mod('deadlift').PICKERS.stance;
  assert.equal(typeof pick, 'function', 'PICKERS.stance');
  const svg = pick('sumo', STANCE);
  assert.match(svg, /^<svg[\s>][\s\S]*<\/svg>$/);
  assert.ok(tagsBalanced(svg));
  const c = cards(svg);
  assert.deepEqual(c.map((x) => x.pick), ['classic', 'sumo']);
  assert.deepEqual(c.filter((x) => x.on).map((x) => x.pick), ['sumo']);
  assert.deepEqual(cards(pick(undefined, STANCE)).filter((x) => x.on), []);
  const [classic, sumo] = c;
  assert.ok(classic.feet < classic.hands, 'класична: ноги вужче за руки (руки зовні)');
  assert.ok(sumo.feet > sumo.hands, 'сумо: ноги ширше за руки (руки всередині)');
  assert.ok(sumo.feet > classic.feet, 'сумо ширше за класичну');
  for (const o of STANCE.options) assert.ok(svg.includes(o.label), o.label);
});
