'use strict';
/* Disk City: life on the map (boats, trains, buses, trucks, a helicopter, birds, smoke, a lighthouse)
   and a few easter eggs. Loaded before city.js; it only touches city.js globals inside functions that
   city.js calls later, so load order is safe. Everything here turns off under reduced motion. */
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches || (window.SET && SET.motion === 'reduced');
  const L = window.LIFE = { loop: 0, wave: 0, T: 0 };
  const R = Math.random;
  const qa = a => a > .66 ? .9 : a > .33 ? .6 : .3;
  const line = (c, a, b, col) => { const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(Math.abs(dx), Math.abs(dy)) || 1; for (let i = 0; i <= n; i++) px(c, Math.round(a[0] + dx * i / n), Math.round(a[1] + dy * i / n), 1, 1, col); };
  const alpha = (c, a, fn) => { c.globalAlpha = a; fn(); c.globalAlpha = 1; };

  /* ---------- static details, drawn into the world layer ---------- */
  window.lifeGround = (x, y, t) => {
    if (t.t === 'sand' && y === G - 3 && x <= G - 4) {               // rail line along the front shore
      for (let k = 0; k < 4; k++) line(g, P(x + k / 4 + .125, y + .3), P(x + k / 4 + .125, y + .7), '#7a5a3a');
      for (let f = 0; f < 16; f++) { const a = P(x + f / 16, y + .4), b = P(x + f / 16, y + .6); px(g, a[0], a[1], 1, 1, '#4d4640'); px(g, b[0], b[1], 1, 1, '#4d4640'); }
    }
    if (t.t === 'water') {
      if (x === G - 2 && y < G - 2) edge(g, x, y, 0, '#a9cdee');       // foam on the shore
      if (y === G - 2 && x < G - 2) edge(g, x, y, 1, '#a9cdee');
      const pier = (x0, y0, x1, y1) => { groundSpan(g, x0, y0, x1, y1, '#9a7444'); const [, , C] = corners(x0, y0, x1, y1); px(g, C[0], C[1], 1, 2, '#4d3820'); };
      if (x === G - 2 && y % 6 === 3 && y < G - 4) pier(x, y + .375, x + 1, y + .625);
      if (y === G - 2 && x % 6 === 3 && x < G - 4) pier(x + .375, y, x + .625, y + 1);
    }
  };
  function drawRailEnds(c) {
    // west end: the line runs into a tunnel through a rocky hill
    const [tx, ty] = P(0, G - 2.5);
    for (let j = 0; j < 26; j++) {
      const w = Math.max(6, 60 - j * 2.2), x0 = Math.round(tx - 22 - w / 2 + j * .5), y = Math.round(ty + 6 - j);
      for (let i = 0; i < w; i++) px(c, x0 + i, y, 1, 1, j < 2 ? '#e6d49c' : j > 17 ? (i % 3 ? '#6aa957' : '#86c46e') : (i < w * .45 ? '#7d7468' : (i + j) % 5 ? '#958b7c' : '#a89e8e'));
    }
    [[-30, -17], [-18, -21], [-9, -14]].forEach(([ox, oy]) => { px(c, tx + ox, ty + oy - 4, 5, 4, '#4f9e3e'); px(c, tx + ox + 1, ty + oy - 6, 3, 2, '#7cc95f'); px(c, tx + ox + 2, ty + oy, 1, 2, '#6b4a2b'); });
    px(c, tx - 7, ty - 8, 9, 1, '#b8ad98'); px(c, tx - 8, ty - 7, 1, 8, '#b8ad98'); px(c, tx + 2, ty - 7, 1, 8, '#b8ad98');
    px(c, tx - 7, ty - 7, 9, 8, '#1e1b18'); px(c, tx - 6, ty - 8, 7, 1, '#1e1b18');
    // east end: a small station with a canopy and a buffer stop
    const [a0, a1] = [P(G - 5.2, G - 2.15), P(G - 3.5, G - 2.15)];
    for (let k = 0; k <= 12; k++) { const x = Math.round(a0[0] + (a1[0] - a0[0]) * k / 12), y = Math.round(a0[1] + (a1[1] - a0[1]) * k / 12); px(c, x, y, 2, 2, '#c9ccd4'); px(c, x, y + 2, 2, 1, '#8a8e98'); }
    [a0, a1].forEach(([x, y]) => px(c, x, y - 9, 1, 9, '#4d4640'));
    for (let k = 0; k <= 12; k++) { const x = Math.round(a0[0] + (a1[0] - a0[0]) * k / 12), y = Math.round(a0[1] + (a1[1] - a0[1]) * k / 12); px(c, x - 1, y - 11, 3, 2, '#c2362b'); px(c, x - 1, y - 9, 3, 1, '#8e2a22'); }
    const [bx, by] = P(G - 3.45, G - 2.5);
    px(c, bx - 1, by - 4, 3, 4, '#e0403a'); px(c, bx - 1, by - 3, 3, 1, '#f8f2dc'); px(c, bx - 1, by, 3, 1, '#22211c');
  }
  window.lifeStatic = c => {                                         // lighthouse on the front corner
    drawRailEnds(c);
    const [x, y] = P(G - 2.5, G - 2.5);
    px(c, x - 3, y - 2, 7, 2, '#8a8e98');
    for (let k = 0; k < 16; k++) { const red = Math.floor(k / 3) % 2 === 1; px(c, x - 2, y - 3 - k, 2, 1, red ? '#a32d2d' : '#d8d0b8'); px(c, x, y - 3 - k, 2, 1, red ? '#e0403a' : '#f8f2dc'); }
    px(c, x - 3, y - 19, 6, 1, '#22211c'); px(c, x - 2, y - 23, 4, 4, '#22211c'); px(c, x - 1, y - 22, 2, 2, '#ffe39a');
    px(c, x - 2, y - 24, 4, 1, '#e0403a'); px(c, x - 1, y - 25, 2, 1, '#e0403a');
    L.lamp = [x, y - 21];
  };
  window.waveMul = o => {
    if (!L.wave) return 1;
    const ph = L.wave * 0.15 - (o.x0 + o.y0) * 0.4;
    return ph > 0 && ph < Math.PI ? 1 + 0.5 * Math.sin(ph) : 1;
  };

  /* ---------- per-city setup ---------- */
  function setup() {
    L.objsRef = objs;
    L.tall = objs.filter(o => o.kind === 'tower').sort((a, b) => b.h - a.h)[0] || null;
    L.chimneys = objs.filter(o => o.kind === 'house' && o.s % 5 === 0).slice(0, 30);
    L.boats = [
      { lane: 0, t: 3, sp: .010, kind: 'sail' }, { lane: 1, t: 6, sp: -.008, kind: 'sail' },
      { lane: 0, t: 15, sp: .0045, kind: 'cargo' }, { lane: 1, t: 17, sp: .028, kind: 'speed' },
    ];
    L.train = L.train || { x: -6, wait: 120, dir: 1 };
    L.smoke = []; L.birds = L.birds || []; L.fx = L.fx || [];
    L.ufo = null;
  }

  /* ---------- update ---------- */
  window.lifeUpdate = () => {
    L.T++;
    if (L.objsRef !== objs) setup();
    const m = RM ? 0 : 1;
    L.boats.forEach(b => { b.t += b.sp * m; if (b.t > G + 2) b.t = -2; if (b.t < -2) b.t = G + 2; });
    const tr = L.train;
    // the train shuttles between the tunnel (west) and the station (east)
    const STOP = G - 4.15;
    if (tr.wait > 0) tr.wait -= m;
    else if (tr.dir > 0) { const left = STOP - tr.x; tr.x += Math.max(.008, Math.min(.05, left * .03)) * m; if (left < .01) { tr.x = STOP; tr.dir = -1; tr.wait = 360; } }
    else { tr.x -= .05 * m; if (tr.x < -5) { tr.dir = 1; tr.wait = 500 + R() * 900; } }
    L.heliA = (L.heliA || 0) + .012 * m;
    L.la = (L.la || 0) + .025 * m;
    if (!RM && L.T % 40 === 0) L.chimneys.forEach(o => { const [x, y] = P(o.x0 + .62, o.y0 + .38); L.smoke.push({ x, y: y - o.h - 3, l: 1 }); });
    L.smoke.forEach(s => { s.y -= .12; s.x += .05; s.l -= .01; }); L.smoke = L.smoke.filter(s => s.l > 0).slice(-140);
    if (!RM && L.T % 1300 === 400) { const n = 3 + Math.floor(R() * 3), by = cam.y + 14 + R() * 40; for (let i = 0; i < n; i++) L.birds.push({ x: cam.x - 12 - i * 7, y: by + (i % 2) * 4, ph: R() * 6 }); }
    L.birds.forEach(b => { b.x += .45; b.ph += .2; }); L.birds = L.birds.filter(b => b.x < cam.x + VW + 30);
    // whale
    if (!RM) {
      L.whaleT = (L.whaleT == null ? 900 + R() * 1500 : L.whaleT) - 1;
      if (L.whaleT <= 0 && !L.whale) { L.whale = { f: 0, p: R() < .5 ? P(G - 1.3, 3 + R() * (G - 9)) : P(3 + R() * (G - 9), G - 1.3) }; L.whaleT = 2400 + R() * 3000; }
    }
    if (L.whale && ++L.whale.f > 220) { L.whale = null; }
    if (L.whale && L.whale.f === 60) toast('Was that a whale?');
    // ufo
    if (!RM) { L.ufoT = (L.ufoT == null ? 5400 + R() * 5400 : L.ufoT) - 1; if (L.ufoT <= 0 && !L.ufo) { startUfo(); L.ufoT = 9000 + R() * 9000; } }
    if (L.ufo) stepUfo();
    // plane loop
    if (L.loop > 0) {
      L.loop--; L.loopA += Math.PI * 2 / 70;
      pl.vx = Math.cos(L.loopA) * 2.6; pl.vy = Math.sin(L.loopA) * 1.3; pl.x += pl.vx; pl.y += pl.vy;
      if (trail.length) trail[trail.length - 1].col = L.loop % 6 < 3 ? '#ff7aa8' : '#ffd1e0';
      if (!L.loop) { pl.fly = false; pl.ax = pl.x; pl.ay = pl.y; }
    }
    if (L.wave) { L.wave++; renderWorld(); if (L.wave > 150) { L.wave = 0; renderWorld(); } }
    L.fx.forEach(p => { if (p.delay > 0) { p.delay--; return; } p.x += p.vx; p.y += p.vy; p.vy += p.g; p.l -= p.d; if (p.rocket && p.vy >= -0.2) { p.l = 0; burst(p.x, p.y); } });
    L.fx = L.fx.filter(p => p.l > 0);
  };

  /* ---------- drawing ---------- */
  function carDir(c) { return [c.dx - c.dy, (c.dx + c.dy) / 2]; }
  window.lifeCars = c2 => {
    cars.forEach(c => {
      if (c.ufo) return;
      if (!c.type) { const q = R(); c.type = q < .14 ? 'bus' : q < .3 ? 'truck' : 'car'; }
      const [x, y] = P(c.x + .5 + c.dx * c.t, c.y + .5 + c.dy * c.t), [ux, uy] = carDir(c);
      drawVehicle(c2, c, x, y, ux, uy);
    });
  };
  function drawVehicle(c2, c, x, y, ux, uy) {
    const len = c.type === 'bus' ? 6 : c.type === 'truck' ? 5 : 3;
    for (let i = 0; i < len; i++) {
      const X = Math.round(x + ux * (len / 2) - ux * i), Y = Math.round(y + uy * (len / 2) - uy * i);
      if (c.type === 'bus') { px(c2, X, Y - 3, 1, 3, '#f2c94c'); if (i % 2) px(c2, X, Y - 3, 1, 1, '#e6f1fb'); }
      else if (c.type === 'truck') { if (i < 2) px(c2, X, Y - 2, 1, 2, c.col); else px(c2, X, Y - 3, 1, 3, '#f4f0d8'); }
      else px(c2, X, Y - 2, 1, 2, c.col);
      px(c2, X, Y, 1, 1, '#22211c');
    }
  }
  function boatPos(b) { return b.lane === 0 ? P(G - 1.35, b.t) : P(b.t, G - 1.35); }
  function drawBoat(b) {
    const [x, y] = boatPos(b), s = Math.sign(b.sp) || 1;
    const ux = b.lane === 0 ? -s : s, uy = .5 * s;
    const len = b.kind === 'cargo' ? 13 : b.kind === 'sail' ? 6 : 5;
    const wake = b.kind === 'speed' ? 14 : b.kind === 'cargo' ? 8 : 5;
    for (let j = 1; j <= wake; j++) {
      const wx = x - ux * (len + j * 1.4), wy = y - uy * (len + j * 1.4), sp = 1 + j / 3;
      if ((j + (L.T >> 2)) % 2) alpha(ctx, qa(1 - j / wake), () => { px(ctx, Math.round(wx - uy * sp), Math.round(wy + ux * sp * .5), 1, 1, '#e6f1fb'); px(ctx, Math.round(wx + uy * sp), Math.round(wy - ux * sp * .5), 1, 1, '#e6f1fb'); });
    }
    const conts = ['#c46446', '#4f78b0', '#f2c94c', '#4fa48a'];
    for (let i = 0; i < len; i++) {
      const X = Math.round(x - ux * i), Y = Math.round(y - uy * i);
      const hull = b.kind === 'cargo' ? '#7a2a22' : b.kind === 'speed' ? '#f8f2dc' : '#f4f0d8';
      px(ctx, X, Y - 1, 1, 2, hull); px(ctx, X, Y + 1, 1, 1, '#2b4f7c');
      if (b.kind === 'cargo') { if (i > 1 && i < len - 3 && i % 3 !== 1) px(ctx, X, Y - 4, 1, 3, conts[Math.floor(i / 3) % 4]); if (i === len - 2) { px(ctx, X, Y - 7, 2, 6, '#f8f2dc'); px(ctx, X, Y - 6, 2, 1, '#22211c'); } }
      if (b.kind === 'speed' && i === 1) px(ctx, X, Y - 2, 1, 1, '#2c6f86');
      if (b.kind === 'speed' && i === 3) px(ctx, X, Y, 1, 1, '#e0403a');
    }
    if (b.kind === 'sail') {
      const mx = Math.round(x - ux * 3), my = Math.round(y - uy * 3);
      px(ctx, mx, my - 10, 1, 9, '#6b4a2b');
      for (let k = 1; k <= 7; k++) { const w = Math.ceil(k / 2); px(ctx, ux > 0 ? mx + 1 : mx - w, my - 10 + k, w, 1, k % 3 ? '#ffffff' : '#e6e0cc'); }
    }
  }
  function drawTrain() {
    const tr = L.train, cols = [['#2f7a3a', '#22211c'], ['#c46446', '#8e3f2c'], ['#4f78b0', '#2e4a74'], ['#c49f4f', '#8c6a25']];
    for (let k = 0; k < 4; k++) {
      const cx = tr.x - k * 1.2; if (cx < .4 || cx > G - 3.6) continue;
      const [x0, y0] = P(cx, G - 2.5);
      for (let i = 0; i < 9; i++) {
        const X = Math.round(x0 - 4 + i), Y = Math.round(y0 - 2 + i * .5);
        px(ctx, X, Y - 5, 1, 5, cols[k][0]); px(ctx, X, Y - 6, 1, 1, cols[k][1]); px(ctx, X, Y, 1, 1, '#22211c');
        if (i % 2 && i > 1 && i < 8) px(ctx, X, Y - 4, 1, 1, k === 0 ? '#ffe39a' : '#f8f2dc');
      }
      if (k === 0) px(ctx, Math.round(x0 + 5), Math.round(y0 + 1), 1, 1, '#fff3b0');
    }
  }
  function drawHeli() {
    const o = L.tall; if (!o) return;
    const [cx, cy] = P((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2), x = Math.round(cx + Math.cos(L.heliA) * 24), y = Math.round(cy + Math.sin(L.heliA) * 12 - o.h - 22);
    const f = Math.sin(L.heliA) > 0 ? 1 : -1;
    px(ctx, x - 2, y - 1, 5, 3, '#e07a2e'); px(ctx, x + (f > 0 ? 2 : -3), y - 1, 2, 2, '#a7e0ee');
    px(ctx, f > 0 ? x - 7 : x + 3, y, 5, 1, '#e07a2e'); px(ctx, f > 0 ? x - 8 : x + 8, y - 1 + (L.T >> 1) % 2, 1, 2, '#22211c');
    if ((L.T >> 1) % 2) px(ctx, x - 6, y - 3, 13, 1, '#22211c'); else px(ctx, x - 1, y - 3, 3, 1, '#22211c');
    px(ctx, x - 2, y + 2, 6, 1, '#22211c');
  }
  function drawCat() {
    const o = L.tall; if (!o || o.h < 16) { L.cat = null; return; }
    const [cx, cy] = P((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2), x = cx + 4, y = cy - o.h - 4;
    L.cat = [x, y];
    const K = '#22211c';
    px(ctx, x, y, 1, 1, K); px(ctx, x + 2, y, 1, 1, K); px(ctx, x, y + 1, 3, 1, K); px(ctx, x + 1, y + 1, 1, 1, '#ffe39a');
    px(ctx, x, y + 2, 4, 2, K); px(ctx, x + 4, y + ((L.T >> 5) % 2 ? 1 : 2), 1, 2, K);
  }
  function drawBeam() {
    if (!L.lamp || RM) return;
    const [lx, ly] = L.lamp, a = L.la;
    alpha(ctx, .28, () => { for (let r = 4; r < 36; r += 1) for (let s = -r * .16; s <= r * .16; s += 1.2) px(ctx, Math.round(lx + Math.cos(a) * r - Math.sin(a) * s), Math.round(ly + (Math.sin(a) * r + Math.cos(a) * s) * .5), 1, 1, '#fff3b0'); });
  }
  function drawWhale() {
    const w = L.whale; if (!w) return;
    const [x, y] = w.p, f = w.f, B = '#36465e', Hl = '#6b7fa3';
    if (f < 130) {
      const wd = Math.min(12, Math.round(f / 3)) * (f > 110 ? (130 - f) / 20 : 1);
      for (let i = -Math.floor(wd / 2); i <= Math.floor(wd / 2); i++) { const hh = Math.max(1, Math.round(Math.sqrt(Math.max(0, 1 - (i / (wd / 2 + .01)) ** 2)) * 3)); px(ctx, x + i, y - hh, 1, hh, B); px(ctx, x + i, y - hh, 1, 1, Hl); }
      if (f > 45 && f < 105) { const hgt = Math.min(9, f - 45, 105 - f); for (let k = 0; k < hgt; k++) px(ctx, x - 2, y - 4 - k, 1, 1, '#e6f1fb'); if (hgt > 5) { px(ctx, x - 4, y - 4 - hgt, 1, 1, '#e6f1fb'); px(ctx, x, y - 4 - hgt, 1, 1, '#e6f1fb'); px(ctx, x - 5, y - 2 - hgt, 1, 1, '#e6f1fb'); px(ctx, x + 1, y - 2 - hgt, 1, 1, '#e6f1fb'); } }
    } else if (f < 185) {
      const up = f < 160 ? Math.min(6, (f - 130) / 3) : Math.max(0, 6 - (f - 160) / 4), tx = x + 6, ty = Math.round(y - up);
      px(ctx, tx, ty, 1, Math.max(1, Math.round(up)), B); px(ctx, tx - 3, ty - 2, 3, 1, B); px(ctx, tx + 1, ty - 2, 3, 1, B); px(ctx, tx - 1, ty - 1, 3, 1, B);
    }
    if (f > 120) { const r = (f - 120) / 4; alpha(ctx, qa(1 - (f - 120) / 100), () => { for (let a = 0; a < 6.28; a += .35) px(ctx, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * .5), 1, 1, '#cfe6fb'); }); }
  }
  function drawSmoke() { L.smoke.forEach(s => alpha(ctx, qa(s.l) * .8, () => px(ctx, Math.round(s.x), Math.round(s.y), s.l > .5 ? 2 : 3, s.l > .5 ? 2 : 2, '#ece7da'))); }
  function drawBirds() { L.birds.forEach(b => { const x = Math.round(b.x), y = Math.round(b.y + Math.sin(b.ph * .3) * 2), up = Math.sin(b.ph) > 0; px(ctx, x, y + (up ? 0 : 1), 1, 1, '#22211c'); px(ctx, x + 1, y + (up ? 1 : 0), 1, 1, '#22211c'); px(ctx, x + 2, y + (up ? 0 : 1), 1, 1, '#22211c'); }); }
  function drawFx() {
    L.fx.forEach(p => { if (p.delay > 0) return; alpha(ctx, p.rocket ? 1 : qa(p.l), () => px(ctx, Math.round(p.x), Math.round(p.y), p.l > .5 ? 2 : 1, p.rocket ? 3 : p.l > .5 ? 2 : 1, p.col)); if (!p.rocket && p.l > .7) px(ctx, Math.round(p.x - p.vx), Math.round(p.y - p.vy), 1, 1, p.col); });
  }
  window.lifeDraw = c2 => { drawTrain(); L.boats.forEach(drawBoat); drawWhale(); drawSmoke(); drawCat(); drawBeam(); };
  window.lifeTop = c2 => { drawHeli(); drawBirds(); drawUfo(); drawFx(); };

  /* ---------- UFO: borrows a car and gives it back ---------- */
  function startUfo() {
    const inView = cars.filter(c => { const [x, y] = P(c.x + .5, c.y + .5); return x > cam.x + 20 && x < cam.x + VW - 20 && y > cam.y + 30 && y < cam.y + VH - 10; });
    const car = inView[Math.floor(R() * inView.length)]; if (!car) return;
    const [x, y] = P(car.x + .5 + car.dx * car.t, car.y + .5 + car.dy * car.t);
    L.ufo = { st: 'in', x: cam.x - 30, y: cam.y + 10, gx: x, gy: y, car, f: 0, lift: 0 };
  }
  function stepUfo() {
    const u = L.ufo; u.f++;
    if (!cars.includes(u.car)) { u.st = 'out'; }
    const go = (k) => { u.x += (u.gx - u.x) * k; u.y += (u.gy - 40 - u.y) * k; };
    if (u.st === 'in') { go(.04); if (Math.hypot(u.gx - u.x, u.gy - 40 - u.y) < 1.5) { u.st = 'lift'; u.f = 0; u.car.ufo = true; } }
    else if (u.st === 'lift') { u.lift = Math.min(1, u.f / 70); if (u.f > 80) { const roads = [...roadSet].map(s => s.split(',').map(Number)), [rx, ry] = roads[Math.floor(R() * roads.length)]; u.drop = [rx, ry]; [u.gx, u.gy] = P(rx + .5, ry + .5); u.st = 'carry'; } }
    else if (u.st === 'carry') { go(.03); if (Math.hypot(u.gx - u.x, u.gy - 40 - u.y) < 1.5) { u.st = 'drop'; u.f = 0; } }
    else if (u.st === 'drop') { u.lift = Math.max(0, 1 - u.f / 70); if (u.f > 80) { const c = u.car; c.x = u.drop[0]; c.y = u.drop[1]; c.t = 0; c.ufo = false; turn(c); u.st = 'out'; u.gx = u.x + 120; u.gy = u.y - 140; toast('A car took a short trip. It\'s fine.'); } }
    else if (u.st === 'out') { u.x += 1.6; u.y -= 1.4; if (u.y < cam.y - 60) L.ufo = null; }
  }
  function drawUfo() {
    const u = L.ufo; if (!u) return;
    const x = Math.round(u.x), y = Math.round(u.y);
    if (u.st === 'lift' || u.st === 'drop') {
      alpha(ctx, .3, () => { for (let k = 0; k < 40; k++) { const w = 3 + Math.round(k * .18); px(ctx, x - w, y + 3 + k, w * 2 + 1, 1, '#d9f99d'); } });
      const c = u.car, cy = y + 40 - Math.round(u.lift * 34);
      drawVehicle(ctx, c, x, cy, 1, .5);
    }
    px(ctx, x - 2, y - 3, 5, 2, '#a7e0ee'); px(ctx, x - 6, y - 1, 13, 2, '#c9ccd4'); px(ctx, x - 4, y + 1, 9, 1, '#8a8e98');
    for (let i = -5; i <= 5; i += 2) px(ctx, x + i, y - 1, 1, 1, ((i + (L.T >> 3)) & 2) ? '#e0403a' : '#ffe39a');
  }

  /* ---------- fireworks ---------- */
  const FWC = ['#ff7aa8', '#ffe39a', '#7fd3e6', '#9bd47f', '#c3b6f2', '#ffffff', '#f6b39c'];
  function burst(x, y) { const col = FWC[Math.floor(R() * FWC.length)], col2 = FWC[Math.floor(R() * FWC.length)]; for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2, s = 1 + R() * .7; L.fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * .7, g: .012, l: 1, d: .012 + R() * .006, col: i % 3 ? col : col2 }); } }
  window.lifeFireworks = () => {
    if (RM) { toast('Fireworks! (motion is reduced, so imagine them)'); return; }
    const ds = city ? city.dists : [];
    for (let i = 0; i < 8; i++) {
      const d = ds[i % Math.max(1, ds.length)], [x, y] = d ? P((d.x0 + d.ix1) / 2, (d.y0 + d.iy1) / 2) : [cam.x + VW / 2, cam.y + VH];
      L.fx.push({ rocket: 1, x: x + (R() - .5) * 20, y, vx: (R() - .5) * .2, vy: -3 - R() * .7, g: .03, l: 1, d: 0, col: '#fff3b0', delay: i * 14 });
    }
  };

  /* ---------- hooks from city.js ---------- */
  let clicks = [];
  window.lifePlaneClick = (wx, wy) => {
    if (Math.hypot(wx - pl.x, wy - (pl.y - ALT)) > 9) return false;
    const now = performance.now(); clicks = clicks.filter(t => now - t < 3000); clicks.push(now);
    if (clicks.length >= 5 && !RM) { clicks = []; L.loop = 140; L.loopA = Math.atan2(pl.vy, pl.vx); toast('Wheee!'); }
    else if (clicks.length >= 2) toast('The pilot waves back.');
    return true;
  };
  window.lifeHover = (wx, wy) => {
    if (L.cat && Math.abs(wx - L.cat[0] - 2) <= 4 && Math.abs(wy - L.cat[1] - 2) <= 4) return '<div class="t1">Meow.</div><div class="t2">This cat lives on top of ' + esc(L.tall.lot.node.n) + ', the tallest building here.</div>';
    if (L.lamp && Math.abs(wx - L.lamp[0]) <= 4 && wy > L.lamp[1] - 5 && wy < L.lamp[1] + 22) return '<div class="t1">Lighthouse</div><div class="t2">Keeping your files off the rocks since today.</div>';
    return null;
  };
  window.lifeSearch = v => {
    if (v === 'fireworks') { window.lifeFireworks(); toast('Happy cleaning!'); return true; }
    if (v === 'ufo' && !RM && !L.ufo) { startUfo(); return true; }
    if (v === 'whale' && !RM && !L.whale) { L.whaleT = 1; return true; }
    return false;
  };
  /* ---------- nuclear demolish: the plane drops a bomb on the marked blocks ---------- */
  const B = { job: null, drops: [], queue: [], blasts: [], rings: [], rubble: [], flash: 0, shake: 0 };
  const cvEl = document.getElementById('cv');
  window.lifeBomb = (lots, then) => {
    if (RM || !lots.length) return then();
    B.job = { targets: lots.map(l => P((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2)), then, wait: 0 };
  };
  function boom(x, y, big) {
    B.blasts.push({ x, y, f: 0, big, dur: big ? 230 : 120 });
    B.rings.push({ x, y, r: 2, max: big ? 74 : 34 });
    if (window.SFX) SFX.boom(big);
    B.flash = Math.max(B.flash, big ? 1 : .4); B.shake = Math.max(B.shake, big ? 24 : 8);
    const cols = ['#8a8e98', '#5a5650', '#c46446', '#d8d0b8', '#22211c', '#6f99d0'];
    for (let i = 0; i < (big ? 44 : 16); i++) {
      const a = R() * Math.PI * 2, s = .6 + R() * 2.2;
      B.rubble.push({ x, y: y - 2, vx: Math.cos(a) * s, vy: -1.4 - R() * 2.6, gy: y + Math.sin(a) * s * 7, col: cols[i % cols.length], l: 1 });
    }
  }
  function stepBomb() {
    const j = B.job;
    if (j && !j.dropped && (!pl.fly || ++j.wait > 300)) {
      j.dropped = 1; const [tx, ty] = j.targets[0];
      B.drops.push({ x: pl.x, y: pl.y - ALT + 4, tx, ty, vy: .2 }); toast('Bombs away!'); if (window.SFX) SFX.whistle();
    }
    B.drops.forEach(d => {
      d.vy += .1; d.y += d.vy; d.x += (d.tx - d.x) * .1;
      if (d.y < d.ty) return;
      d.done = 1; boom(d.tx, d.ty, true);
      if (B.job) {
        B.job.targets.slice(1).forEach((t, i) => B.queue.push({ x: t[0], y: t[1], wait: 14 + i * 10 }));
        const then = B.job.then; B.job = null; setTimeout(then, 500);
      }
    });
    B.drops = B.drops.filter(d => !d.done);
    B.queue.forEach(q => { if (--q.wait === 0) boom(q.x, q.y, false); }); B.queue = B.queue.filter(q => q.wait > 0);
    B.blasts.forEach(b => b.f++); B.blasts = B.blasts.filter(b => b.f < b.dur);
    B.rings.forEach(r => r.r += r.max > 40 ? 2.4 : 1.6); B.rings = B.rings.filter(r => r.r < r.max);
    B.rubble.forEach(p => { if (p.y < p.gy || p.vy < 0) { p.vy += .1; p.x += p.vx; p.y += p.vy; } else p.l -= .008; }); B.rubble = B.rubble.filter(p => p.l > 0);
    B.flash *= .86; if (B.flash < .02) B.flash = 0;
    if (B.shake > .5) { B.shake *= .9; cvEl.style.transform = 'translate(' + Math.round((R() - .5) * B.shake) + 'px,' + Math.round((R() - .5) * B.shake * .6) + 'px)'; }
    else if (B.shake) { B.shake = 0; cvEl.style.transform = ''; }
  }
  function blob(cx, cy, r, col) { r = Math.max(1, Math.round(r)); for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y))); px(ctx, Math.round(cx - w), Math.round(cy + y * .8), w * 2 + 1, 1, col); } }
  const HEAT = [['#fffbe0', '#ffe39a', '#ffb347'], ['#ffb347', '#e0503f', '#a32d2d'], ['#d8d0b8', '#a8a39a', '#6e6a62'], ['#a8a39a', '#8a8e98', '#5a5650']];
  function drawBlast(b) {
    const s = b.big ? 1 : .55, f = b.f, t = f / b.dur, H = HEAT[t < .1 ? 0 : t < .3 ? 1 : t < .6 ? 2 : 3];
    const fade = f > b.dur - 60 ? qa((b.dur - f) / 60) : 1;
    alpha(ctx, fade, () => {
      const skirt = Math.min(34 * s, f * .9 * s);               // dust rolling out along the ground
      if (skirt > 2) { ctx.globalAlpha = fade * .6; for (let y = -skirt / 2.6; y <= skirt / 2.6; y++) { const w = Math.floor(skirt * Math.sqrt(Math.max(0, 1 - (y / (skirt / 2.6)) ** 2))); px(ctx, Math.round(b.x - w), Math.round(b.y + y), w * 2 + 1, 1, (y | 0) % 2 ? '#d8d0b8' : '#c9bfa2'); } ctx.globalAlpha = fade; }
      if (f < 16) { blob(b.x, b.y - 4 * s, (2 + f * .7) * s, H[1]); blob(b.x, b.y - 5 * s, (1 + f * .45) * s, H[0]); return; }
      const rise = Math.min(48 * s, (f - 10) * .75 * s), capR = (6 + Math.min(11, f * .22)) * s, cx = b.x, cy = b.y - 8 * s - rise;
      const sw = Math.max(1, Math.round((2 + Math.min(3, f * .04)) * s));   // the stem
      for (let y = Math.round(cy + capR * .5); y < b.y - 2; y++) px(ctx, cx - sw + ((y >> 2) % 2 ? 1 : 0), y, sw * 2, 1, (y >> 1) % 2 ? H[1] : H[2]);
      blob(cx, cy + capR * .55, capR * .85, H[2]);                // dark underside of the cap
      blob(cx, cy, capR, H[1]);
      blob(cx - capR * .3, cy - capR * .3, capR * .55, H[0]);     // lit top
      if (t < .3) for (let i = 0; i < 6; i++) px(ctx, Math.round(cx + (R() - .5) * capR * 2), Math.round(cy + (R() - .5) * capR), 1, 1, '#fffbe0');
    });
  }
  function drawBombs() {
    B.rubble.forEach(p => alpha(ctx, qa(p.l), () => px(ctx, Math.round(p.x), Math.round(p.y), 2, 2, p.col)));
    B.blasts.forEach(drawBlast);
    B.rings.forEach(r => alpha(ctx, qa(1 - r.r / r.max), () => { for (let a = 0; a < 6.283; a += 2 / Math.max(4, r.r)) px(ctx, Math.round(r.x + Math.cos(a) * r.r), Math.round(r.y + Math.sin(a) * r.r * .5), 1, 1, '#fffbe0'); }));
    B.drops.forEach(d => {
      const x = Math.round(d.x), y = Math.round(d.y);
      px(ctx, x - 2, y - 4, 5, 1, '#3a3a36'); px(ctx, x, y - 5, 1, 2, '#3a3a36');   // tail fins
      px(ctx, x - 1, y - 3, 3, 6, '#22211c'); px(ctx, x - 1, y - 3, 1, 4, '#6b7fa3');
      px(ctx, x, y + 3, 1, 1, (L.T >> 2) % 2 ? '#e0403a' : '#ffe39a');
      alpha(ctx, .6, () => px(ctx, x, y - 8 - ((L.T >> 1) % 3), 1, 1, '#ece7da'));
    });
    if (B.flash) alpha(ctx, Math.min(.85, B.flash), () => px(ctx, Math.floor(cam.x) - 2, Math.floor(cam.y) - 2, VW + 4, VH + 4, '#fff8e0'));
  }
  const baseUpdate = window.lifeUpdate, baseTop = window.lifeTop;
  window.lifeUpdate = () => { baseUpdate(); stepBomb(); };
  window.lifeTop = c2 => { baseTop(c2); drawBombs(); };

  const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  let kbuf = [];
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    kbuf.push(e.key.toLowerCase()); kbuf = kbuf.slice(-10);
    if (kbuf.join() === KONAMI.join() && !RM) { L.wave = 1; kbuf = []; toast('The city waves hello.'); }
  });
})();
