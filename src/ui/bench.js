import { h, sheet } from './dom.js';

// Косий ракурс. Положення ліктя визначають довжини плеча та передпліччя.
export function drawBench(canvas, t) {
  const c = canvas.getContext('2d');
  c.setTransform(canvas.width / 520, 0, 0, canvas.height / 350, 0, 0);
  const bg = c.createLinearGradient(0, 0, 0, 350);
  bg.addColorStop(0, '#163a39'); bg.addColorStop(1, '#091b21');
  c.fillStyle = bg; c.fillRect(0, 0, 520, 350);
  const mint = '#54e7c3', dark = '#101e2d', skin = '#e7ae81', shadow = '#a26b54';
  const project = ([x,y,z = 0]) => [x + z * .59, y + z * .11];
  function line(a, b, width, color) {
    c.beginPath(); c.moveTo(...project(a)); c.lineTo(...project(b));
    c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.stroke();
  }
  function oval(p, w, h, color, angle = 0) {
    c.beginPath(); c.ellipse(...project(p), w, h, angle, 0, Math.PI * 2);
    c.fillStyle = color; c.fill();
  }
  function path(d, color) { c.fillStyle = color; c.fill(new Path2D(d)); }
  const phase = Math.max(0, Math.min(1, t < .6 ? (t - .05) / .5 : 1 - (t - .6) / .34));
  const a = (1 - Math.cos(Math.PI * phase)) / 2;
  const x = 183 + a * 27, y = 66 + a * 99;
  oval([262,317], 217, 14, '#08171c');
  for (const i of [110,305]) {
    line([i,245],[i,304],16,'#52666d');
    line([i,303,-43],[i,303,43],15,'#415960');
    line([i,300,-43],[i,300,43],3,'#829598');
  }
  line([95,237],[330,237],24,'#09161c');
  line([95,231],[330,231],16,'#42565f');
  line([94,226],[330,226],4,'#90a4aa');
  function arm(sign) {
    const shoulder = [182,197,sign * 32], hand = [x,y,sign * 74];
    const v = hand.map((n,i) => n - shoulder[i]);
    const distance = Math.hypot(...v);
    const axis = v.map(n => n / distance);
    const bend = [.5,0,sign * .87];
    const dot = axis.reduce((s,n,i) => s + n * bend[i],0);
    const normal = bend.map((n,i) => n - dot * axis[i]);
    const height = Math.sqrt(69.1 ** 2 - (distance / 2) ** 2);
    const elbow = shoulder.map((n,i) => n + v[i] / 2 + normal[i] * height / Math.hypot(...normal));
    const color = sign > 0 ? skin : shadow;
    line(shoulder,elbow,25,color);
    line(shoulder,shoulder.map((n,i) => n * .63 + elbow[i] * .37),31,sign > 0 ? '#17ae91' : '#116559');
    line(elbow,hand,18,color);
    line(elbow,elbow.map((n,i) => n * .55 + hand[i] * .45),21,color);
    line(hand,hand.map((n,i) => n * .84 + elbow[i] * .16),19,dark);
    oval(hand,11,12,color);
  }
  function plate(z) {
    for (const [dz, size, color] of [[-12,42,'#53717b'],[0,42,'#0c141d'],[1,36,'#254349'],[2,33,'#10232a'],[3,15,mint],[4,9,'#415760']])
      oval([x,y,z+dz],size * .49,size * .88,color,.12);
  }
  plate(-145);
  line([x,y,-184],[x,y,-73],9,'#a8bcc4');
  arm(-1);
  for (const sign of [-1,1]) {
    const knee = [386,185,sign*35], foot = [397,293,sign*44];
    line(knee,foot,25,sign > 0 ? skin : shadow);
    line(knee,[392,231,sign*40],31,sign > 0 ? skin : shadow);
    line([301,206,sign*14],knee,42,sign > 0 ? '#344855' : dark);
    line([395,271,sign*43],foot,24,'#e7f4ed');
    line(foot,[428,297,sign*44],21,sign > 0 ? '#219d89' : '#17635e');
    line([390,304,sign*44],[438,304,sign*44],6,'#e3edeb');
  }
  line([132,203],[184,204],26,skin);
  oval([127,200],28,22,skin);
  path('M100 206 Q91 177 123 175 L129 188 L119 194 L125 211 L138 216 Q108 230 100 206','#222530');
  path('M131 182 L139 173 L143 185',skin);
  line([143,187],[146,187],2,dark);
  oval([126,204],5,6,'#ce885e');
  path('M154 187 Q187 159 224 173 Q260 185 305 180 L314 223 L260 217 Q244 210 211 219 Q159 234 154 187','#26b99a');
  path('M158 190 Q219 200 249 196 L299 191 L304 216 Q255 208 222 216 Q158 237 158 190','#118776');
  path('M287 179 L316 177 L339 218 L298 225Z','#344855');
  line([288,182],[298,222],6,dark);
  arm(1);
  line([x,y,-76],[x,y,182],9,'#95adb6');
  line([x,y-2,-76],[x,y-2,182],3,'#e8f2f4');
  for (const sign of [-1,1]) {
    for (let i = -1; i <= 1; i++) oval([x,y-3,74*sign+i*10],4,7,sign > 0 ? skin : shadow);
  }
  plate(161);
  line([x,y,162],[x,y,183],12,'#819ba7');
  oval([x,y,184],4,6,'#dce9ee');
  c.fillStyle = mint; c.font = 'bold 17px system-ui'; c.textAlign = 'right';
  c.fillText(phase === 0 ? 'Старт' : phase === 1 ? 'Пауза' : t < .6 ? 'Опускання' : 'Жим', 490, 44);
  line([356,61],[490,61],4,'#38545a');
  line([356,61],[356+134*a,61],4,mint);
}

export function benchButton() {
  return h('button', { class: 'btn', type: 'button', id: 'bench-demo', onclick: () => {
    const canvas = h('canvas', { width: 1040, height: 700, role: 'img', 'aria-label': 'Жим штанги лежачи',
      style: { width: '100%', borderRadius: '16px' } });
    let t = 0, frame, slow = false, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pause = h('button', { class: 'btn', type: 'button', onclick: () => { playing = !playing; start(); } });
    const speed = h('button', { class: 'btn', type: 'button', onclick: () => {
      slow = !slow; speed.textContent = slow ? '0,5×' : '1×';
    } }, '1×');
    const range = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Позиція в повторі',
      oninput: () => { t = range.valueAsNumber / 1000; playing = false; start(); } });
    const panel = sheet(h('div', { class: 'stack' }, canvas, range,
      h('div', { class: 'goal-line' }, pause, speed)), { title: 'Жим штанги лежачи' });
    function start() {
      cancelAnimationFrame(frame);
      pause.textContent = playing ? 'Пауза' : 'Відтворити';
      let last = performance.now();
      function paint(now) {
        if (playing) t = (t + Math.min(70, now - last) / (slow ? 8000 : 4000)) % 1;
        last = now;
        drawBench(canvas, t);
        range.value = Math.round(t * 1000);
        if (playing) frame = requestAnimationFrame(paint);
      }
      paint(last);
    }
    start();
    panel.closed.then(() => cancelAnimationFrame(frame));
  } }, '▶ Подивитися жим лежачи');
}
