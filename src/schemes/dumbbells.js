// Збірка 3D-схем для «Гантелі» у єдиному студійному стилі ¾ (3D-двигун з legs.js).
// Повне зображення й мініатюра використовують спільний рендер.

import {
  P, artModule, box, beam, cyl, tube, sphere, person, vec,
} from './legs.js';

const { add, sub, mul, unit } = vec;

/** Об'ємна 3D-гантель із центром c, орієнтована вздовж axis (одиничний вектор), масштаб k. */
function dumbbell(S, c, axis = [0, 0, 1], { k = 1, dz = 2 } = {}) {
  const prev = S.tag;
  S.tag = 'sc-dumbbell';
  const d = unit(axis);
  const halfGrip = 6.5 * k;
  const bellT = 5.5 * k;
  const bellR = 6.8 * k;
  tube(S, sub(c, mul(d, halfGrip)), add(c, mul(d, halfGrip)), 2.8 * k, P.metal, { dz });
  for (const s of [-1, 1]) {
    const p0 = add(c, mul(d, s * halfGrip));
    const p1 = add(c, mul(d, s * (halfGrip + bellT)));
    cyl(S, p0, p1, bellR, P.plate, { rings: [0.76], hub: 2.0 * k, dz });
    // тонке помаранчеве акцентне кільце на внутрішньому краї гантелі
    const r0 = add(c, mul(d, s * (halfGrip - 0.8 * k)));
    cyl(S, r0, p0, 3.3 * k, P.orange, { dz });
  }
  S.tag = prev;
  // кулак поверх грифа
  const ptag = S.tag;
  S.tag = 'sc-person';
  sphere(S, c, 4.3, P.skin, { dz: dz + 2 });
  S.tag = ptag;
}

/** Пласка лава вздовж X. */
function flatBench(S, x0, x1, top = 44, hw = 14) {
  box(S, [(x0 + x1) / 2, top - 3, 0], [(x1 - x0) / 2, 0, 0], [0, 3, 0], [0, 0, hw], P.pad, { soft: 2.5 });
  beam(S, [x0 + 8, top - 8, 0], [x1 - 8, top - 8, 0], 6, 5, P.frame);
  for (const x of [x0 + 10, x1 - 10]) {
    beam(S, [x, 2, 0], [x, top - 8, 0], 6, 6, P.frame);
    beam(S, [x, 2, -hw - 2], [x, 2, hw + 2], 6, 4, P.frame);
  }
}

/** Лава зі спинкою під кутом (сидячий жим / біцепс на лаві). */
function inclineBench(S, backDeg = 76) {
  const seatY = 44;
  // сидіння
  box(S, [12, seatY - 3, 0], [17, 0, 0], [0, 3, 0], [0, 0, 14], P.pad, { soft: 2.5 });
  // спинка під кутом backDeg від горизонталі назад
  const rad = (backDeg * Math.PI) / 180;
  const dir = [-Math.cos(rad), Math.sin(rad), 0];
  const nrm = [Math.sin(rad), Math.cos(rad), 0];
  const backLen = 68;
  const b0 = [-6, seatY - 1, 0];
  const bc = add(b0, mul(dir, backLen / 2));
  box(S, bc, mul(dir, backLen / 2), mul(nrm, 3.2), [0, 0, 13.5], P.pad, { soft: 2.5 });
  // рама
  beam(S, [-34, 4, 0], [32, 4, 0], 7, 6, P.frame);
  for (const x of [-32, 30]) beam(S, [x, 3, -18], [x, 3, 18], 6, 5, P.frame);
  beam(S, [14, 4, 0], [14, seatY - 6, 0], 6, 6, P.frame);
  beam(S, [-10, 4, 0], [-10, seatY - 6, 0], 6, 6, P.frame);
  beam(S, [-28, 4, 0], add(b0, mul(dir, 36)), 5, 5, P.frame);
}

const standLegs = (w = 12, x = 0) => ({ ankle: [x, 9, w], toe: [x + 14, 4, w + 1], knee: [1, 0.2, 0.1] });

const BUILD = {
  // 1. Біцепс стоячи: чергування — ближня рука вгорі (згинання), дальня внизу
  'db-curl': {
    name: 'Біцепс стоячи',
    view: [-24, 15],
    build(S) {
      const handR = [28, 124, 24];
      const handL = [8, 86, -24];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(12),
        arm: { hand: handR, elbow: [-0.3, -1, 0.25] },
        armL: { hand: handL, elbow: [-0.4, -1, -0.2] },
      });
      dumbbell(S, handR, [0, 0, 1]);
      dumbbell(S, handL, [0, 0, 1]);
    },
  },

  // 2. Біцепс сидячи на лаві
  'db-bench-curl': {
    name: 'Біцепс сидячи на лаві',
    view: [-36, 18],
    build(S) {
      inclineBench(S, 72);
      const handR = [20, 94, 21];
      const handL = [6, 52, -22];
      person(S, {
        pelvis: [10, 54, 0], neck: [-8, 102, 0], face: [1, 0, 0],
        leg: { ankle: [44, 9, 14], toe: [58, 4, 15], knee: [0.4, 1, 0.1] },
        arm: { hand: handR, elbow: [-0.2, -1, 0.2] },
        armL: { hand: handL, elbow: [-0.2, -1, -0.2] },
      });
      dumbbell(S, handR, [0, 0, 1]);
      dumbbell(S, handL, [0, 0, 1]);
    },
  },

  // 3. Молотки: нейтральний хват — гантелі орієнтовані вперед-назад (уздовж X/Y)
  'db-hammer': {
    name: 'Молотки',
    view: [-24, 15],
    build(S) {
      const handR = [30, 122, 24];
      const handL = [8, 86, -24];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(12),
        arm: { hand: handR, elbow: [-0.3, -1, 0.2] },
        armL: { hand: handL, elbow: [-0.3, -1, -0.2] },
      });
      dumbbell(S, handR, [0.45, 0.88, 0]);
      dumbbell(S, handL, [1, 0.15, 0]);
    },
  },

  // 4. Махи в сторони: руки широко до рівня плечей
  'db-lateral': {
    name: 'Махи в сторони',
    view: [-56, 16],
    build(S) {
      const handR = [4, 142, 68];
      const handL = [4, 142, -68];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(13),
        arm: { hand: handR, elbow: [-0.4, 0.35, 0.4] },
        armL: { hand: handL, elbow: [-0.4, 0.35, -0.4] },
      });
      dumbbell(S, handR, [1, 0, 0]);
      dumbbell(S, handL, [1, 0, 0]);
    },
  },

  // 5. Підйом перед собою
  'db-front': {
    name: 'Підйом перед собою',
    view: [-28, 16],
    build(S) {
      const handR = [54, 142, 16];
      const handL = [8, 86, -20];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(12),
        arm: { hand: handR, elbow: [0.1, -0.4, 0.6] },
        armL: { hand: handL, elbow: [-0.3, -1, -0.2] },
      });
      dumbbell(S, handR, [0, 0, 1]);
      dumbbell(S, handL, [0, 0, 1]);
    },
  },

  // Одночасний підйом зі зведенням. Угорі гантелі поруч, хват знизу.
  'db-front-fly': {
    name: 'Підйом гантелей зі зведенням',
    view: [-38, 10],
    build(S) {
      const hand = [52, 158, 12];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(12),
        arm: { hand, elbow: [0, -1, 0.2] },
      });
      for (const side of [-1, 1]) dumbbell(S, [hand[0], hand[1], side * hand[2]], [0, 0, 1], { k: 0.85 });
    },
  },

  // 6. Жим гантелей лежачи
  'db-press': {
    name: 'Жим гантелей лежачи',
    view: [-36, 20],
    build(S) {
      flatBench(S, -64, 54);
      const handR = [-20, 102, 22];
      const handL = [-20, 102, -22];
      person(S, {
        pelvis: [26, 53.5, 0], neck: [-26, 54, 0], face: [0, 1, 0],
        leg: { ankle: [74, 9, 22], toe: [88, 4, 25], knee: [0.3, 1, 0.2] },
        arm: { hand: handR, elbow: [0, -0.2, 1] },
        armL: { hand: handL, elbow: [0, -0.2, -1] },
      });
      dumbbell(S, handR, [0, 0, 1]);
      dumbbell(S, handL, [0, 0, 1]);
    },
  },

  // 7. Розведення гантелей лежачи
  'db-fly': {
    name: 'Розведення гантелей лежачи',
    view: [-48, 24],
    build(S) {
      flatBench(S, -64, 54);
      const handR = [-20, 66, 62];
      const handL = [-20, 66, -62];
      person(S, {
        pelvis: [26, 53.5, 0], neck: [-26, 54, 0], face: [0, 1, 0],
        leg: { ankle: [74, 9, 22], toe: [88, 4, 25], knee: [0.3, 1, 0.2] },
        arm: { hand: handR, elbow: [0, -1, 0.3] },
        armL: { hand: handL, elbow: [0, -1, -0.3] },
      });
      dumbbell(S, handR, [1, 0, 0]);
      dumbbell(S, handL, [1, 0, 0]);
    },
  },

  // 8. Жим гантелей сидячи
  'db-seated-press': {
    name: 'Жим гантелей сидячи',
    view: [-46, 18],
    build(S) {
      inclineBench(S, 80);
      const handR = [2, 146, 26];
      const handL = [2, 146, -26];
      person(S, {
        pelvis: [10, 54, 0], neck: [-4, 104, 0], face: [1, 0, 0],
        leg: { ankle: [44, 9, 16], toe: [58, 4, 18], knee: [0.4, 1, 0.1] },
        arm: { hand: handR, elbow: [-0.2, -0.3, 1] },
        armL: { hand: handL, elbow: [-0.2, -0.3, -1] },
      });
      dumbbell(S, handR, [0, 0, 1]);
      dumbbell(S, handL, [0, 0, 1]);
    },
  },

  // 9. Тяга гантелі в нахилі (коліно й рука на лаві, права рука тягне гантель збоку від лави)
  'db-row': {
    name: 'Тяга гантелі в нахилі',
    view: [-28, 18],
    build(S) {
      flatBench(S, -60, 56);
      const handR = [8, 74, 28];
      const handL = [36, 47, -4];
      person(S, {
        pelvis: [-22, 90, 4], neck: [26, 98, 4], face: [0.92, -0.35, 0],
        leg: { ankle: [-34, 9, 28], toe: [-20, 4, 30], knee: [0.6, 0.4, 0.3] },
        legL: { ankle: [-54, 49, -6], toe: [-60, 44, -6], knee: [0.6, -1, 0] },
        arm: { hand: handR, elbow: [-0.4, 1, 0.5] },
        armL: { hand: handL, elbow: [-0.2, 0.2, -0.5] },
      });
      dumbbell(S, handR, [1, 0, 0], { k: 1.1 });
    },
  },

  // 10. Розгинання з-за голови (одна гантель двома руками — ракурс збоку, чітко видно гантель за головою)
  'db-overhead': {
    name: 'Розгинання з-за голови',
    view: [-16, 14],
    build(S) {
      const top = [-18, 162, 0];
      person(S, {
        pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
        leg: standLegs(13),
        arm: { hand: add(top, [0, 0, 5]), elbow: [0.5, 1, 0.4] },
        armL: { hand: add(top, [0, 0, -5]), elbow: [0.5, 1, -0.4] },
      });
      dumbbell(S, add(top, [-2, -2, 0]), [0.25, 0.96, 0], { k: 1.15 });
    },
  },

  // 11. Випади з гантелями
  'db-lunge': {
    name: 'Випади з гантелями',
    view: [-28, 16],
    build(S) {
      const handR = [6, 70, 22];
      const handL = [6, 70, -22];
      person(S, {
        pelvis: [2, 74, 0], neck: [6, 126, 0], face: [1, 0, 0],
        leg: { ankle: [44, 9, 13], toe: [58, 4, 14], knee: [0.9, 0.4, 0] },
        legL: { ankle: [-54, 14, -12], toe: [-46, 5, -12], knee: [0.3, -1, 0] },
        arm: { hand: handR, elbow: [-0.3, -1, 0.2] },
        armL: { hand: handL, elbow: [-0.3, -1, -0.2] },
      });
      dumbbell(S, handR, [1, 0, 0]);
      dumbbell(S, handL, [1, 0, 0]);
    },
  },

  // 12. Присідання з гантеллю (гоблет біля грудей)
  'db-squat': {
    name: 'Присідання з гантеллю',
    view: [-34, 16],
    build(S) {
      const gripPt = [24, 102, 0];
      person(S, {
        pelvis: [-16, 62, 0], neck: [6, 110, 0], face: [1, 0, 0],
        leg: { ankle: [6, 9, 20], toe: [20, 4, 24], knee: [0.85, 0.45, 0.35] },
        arm: { hand: add(gripPt, [0, 0, 5]), elbow: [0.1, -1, 0.6] },
        armL: { hand: add(gripPt, [0, 0, -5]), elbow: [0.1, -1, -0.6] },
      });
      dumbbell(S, add(gripPt, [2, -2, 0]), [0.15, 1, 0], { k: 1.18 });
    },
  },
};

const DB_IMAGES = {
  'db-curl': 'images/schemes/db-curl.webp',
  'db-bench-curl': 'images/schemes/db-bench-curl.webp',
  'db-lateral': 'images/schemes/db-lateral.webp',
  'db-hammer': 'images/schemes/db-hammer.webp',
  'db-front': 'images/schemes/db-front.webp',
  'db-front-fly': 'images/schemes/db-front-fly.webp',
  'db-press': 'images/schemes/db-press.webp',
  'db-fly': 'images/schemes/db-fly.webp',
  'db-seated-press': 'images/schemes/db-seated-press.webp',
  'db-row': 'images/schemes/db-row.webp',
  'db-overhead': 'images/schemes/db-overhead.webp',
  'db-lunge': 'images/schemes/db-lunge.webp',
  'db-squat': 'images/schemes/db-squat.webp',
};

export const DUMBBELLS = Object.entries(BUILD).map(([id, cfg]) => {
  const mod = artModule({
    id, label: `Схема вправи з гантелями «${cfg.name}»`,
    image: DB_IMAGES[id], view: cfg.view, build: cfg.build,
  });
  return { ...mod, draw: () => mod.art() };
});
