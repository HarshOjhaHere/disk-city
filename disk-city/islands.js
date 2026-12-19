'use strict';
/* Disk City: the islands around the city. A ring of small islets close in and bigger islands further out,
   each with something going on: a working volcano, a fishing village, a windmill farm, a castle, a waterfall,
   a balloon field and more. A pirate ship sails the lane between the rings; clouds, gulls and dolphins pass by.
   Islands are drawn once into their own layer; only the moving parts are drawn every frame.
   Loaded after life.js and before city.js; it only uses city.js globals inside functions city.js calls later. */
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches || (window.SET && SET.motion === 'reduced');
  const I = window.ISL = { list: [], T: 0, layer: null, key: '', seaPts: [], smoke: [], fx: [], clouds: [], gulls: [], ship: null, dolphin: null, balloon: null, erupt: 0, eruptT: 900 };
  const R = Math.random;
  const al = (c, a, fn) => { c.globalAlpha = a; fn(); c.globalAlpha = 1; };
  const qa = a => a > .66 ? .9 : a > .33 ? .6 : .3;
  function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const LANE = 6.3; // the pirate ship's sea lane, in tiles from the city's edge

  /* ---------- which islands, where ---------- */
  // [kind, name, what's going on, ring, min radius, max radius]
  const KINDS = [
    ['volcano', 'Ember Peak', 'An active volcano. It rumbles now and then.', 'out', 3.3, 3.8],
    ['village', 'Cod Harbour', 'A fishing village. The boats go out every morning.', 'out', 2.8, 3.3],
    ['windmill', 'Millbrook', 'Wheat fields and a windmill that never stops.', 'out', 2.6, 3.1],
    ['castle', 'Old Keep', 'Ruins of a keep. The flag still flies.', 'out', 2.4, 2.9],
    ['falls', 'Misty Falls', 'A plateau with a waterfall into a green pool.', 'out', 2.4, 2.9],
    ['treasure', 'Skull Cay', 'X marks the spot. The pirates keep coming back.', 'out', 2.2, 2.7],
    ['forest', 'Greenwood', 'Thick forest. Nobody has mapped the middle.', 'out', 2.6, 3.2],
    ['observatory', 'Stargazer Isle', 'An observatory with a radio mast.', 'out', 2, 2.5],
    ['balloon', 'Balloon Meadow', 'Hot-air balloon rides, weather permitting.', 'out', 2.3, 2.8],
    ['resort', 'Sunny Sands', 'Beach umbrellas and a campfire at night.', 'in', 1.6, 1.9],
    ['lighthouse', 'Beacon Rock', 'A small lighthouse on a rock.', 'in', 1.1, 1.3],
    ['seals', 'Seal Rock', 'Seals sunbathing. They are not moving for anyone.', 'in', 1, 1.2],
    ['palms', 'Two Palms', 'Just two palm trees and a lot of sand.', 'in', 1.1, 1.4],
  ];
  const ring = (x, y) => Math.max(-x, x - G, -y, y - G, 0); // tiles from the city's square

  // A new archipelago each launch; it stays put for the rest of the session.
  function generate() {
    for (let k = 0; k < 20; k++) { const out = place(rng((Date.now() + k * 7919) | 0)); if (out.length >= 11 && out.some(o => o.kind === 'volcano')) { finish(out); return; } }
    finish(place(rng(12345)));
  }
  function place(rand) {
    const out = [];
    for (const [kind, name, desc, band, r0, r1] of KINDS) {
      for (let tries = 0; tries < 700; tries++) {
        const r = r0 + rand() * (r1 - r0), x = -SEAW + 1.5 + rand() * (G + 2 * SEAW - 3), y = -SEAW + 1.5 + rand() * (G + 2 * SEAW - 3), d = ring(x, y);
        if (band === 'in' ? (d - r < 2.4 || d + r > LANE - 1.3) : (d - r < LANE + 1.4)) continue;
        const [sx, sy] = P(x, y), w = r * 8 + 14;
        if (sx < w || sx > WW - w || sy < (kind === 'volcano' ? 92 : 46) + r * 4 || sy > WH - r * 4 - 18) continue;
        if (kind === 'volcano' && x + y > G * .55) continue;               // keep the tall one behind the city
        if (x < 1.5 && y > G - 9 && y < G + 4) continue;                      // leave the rail tunnel's hill alone
        if (out.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + 2.6)) continue;
        out.push({ kind, name, desc, x, y, r, tiles: new Set() });
        break;
      }
    }
    return out;
  }
  function finish(out) {
    const rand = rng(99);
    for (const o of out) {
      for (let i = Math.floor(o.x - o.r - 2); i <= Math.ceil(o.x + o.r + 2); i++) for (let j = Math.floor(o.y - o.r - 2); j <= Math.ceil(o.y + o.r + 2); j++) {
        const wob = ((h2(i, j, 41) % 100) / 100 - .5) * .9;
        if (Math.hypot(i + .5 - o.x, j + .5 - o.y) < o.r + wob || (i === Math.floor(o.x) && j === Math.floor(o.y))) o.tiles.add(i + ',' + j);
      }
    }
    I.list = out;
    // sea sparkle points: open water outside the city and off the islands
    I.seaPts = [];
    for (let k = 0; k < 500; k++) {
      const x = -SEAW + rand() * (G + 2 * SEAW), y = -SEAW + rand() * (G + 2 * SEAW);
      if (ring(x, y) < .5 || onIsle(x, y)) continue;
      const p = P(x, y); if (p[0] > 4 && p[0] < WW - 4 && p[1] > 4 && p[1] < WH - 4) I.seaPts.push(p);
    }
  }
  const onIsle = (x, y) => I.list.some(o => o.tiles.has(Math.floor(x) + ',' + Math.floor(y)));
  const isleAt = (x, y) => I.list.find(o => o.tiles.has(Math.floor(x) + ',' + Math.floor(y)));
  const by = k => I.list.find(o => o.kind === k);

  /* ---------- drawing helpers (static layer) ---------- */
  function ibox(c, x0, y0, x1, y1, h, top, l, r, rim) {
    const [A, B, C, D] = corners(x0, y0, x1, y1);
    for (let x = D[0]; x < C[0]; x++) px(c, x, yL(x, C, D) - h, 1, h + 1, l);
    for (let x = C[0]; x < B[0]; x++) px(c, x, yL(x, C, D) - h, 1, h + 1, r);
    for (let x = D[0]; x < B[0]; x++) { const t = yU(x, A, D) - h, b = yL(x, C, D) - h; px(c, x, t, 1, b - t + 1, top); }
    if (rim) for (let x = D[0]; x < B[0]; x++) px(c, x, yL(x, C, D) - h, 1, 1, rim);
    return [A, B, C, D];
  }
  function palm(c, x, y) {
    const [X, Y] = P(x, y).map(Math.round);
    for (let k = 0; k < 8; k++) px(c, X + (k > 4 ? 1 : 0), Y - k, 1, 1, k % 2 ? '#8a6a3e' : '#a7834e');
    const tx = X + 1, ty = Y - 8;
    px(c, tx - 4, ty, 4, 1, '#4f9e3e'); px(c, tx + 1, ty, 4, 1, '#4f9e3e'); px(c, tx - 5, ty + 1, 1, 2, '#2f6e2b'); px(c, tx + 5, ty + 1, 1, 2, '#2f6e2b');
    px(c, tx - 2, ty - 1, 5, 1, '#7cc95f'); px(c, tx - 3, ty - 2, 2, 1, '#4f9e3e'); px(c, tx + 2, ty - 2, 2, 1, '#4f9e3e'); px(c, tx, ty + 1, 1, 1, '#c49f4f');
    px(c, X - 2, Y + 1, 5, 1, '#c9b582');
  }
  function rock(c, x, y, s, col) {
    const [X, Y] = P(x, y).map(Math.round), a = col || '#8f8a80';
    px(c, X - s, Y - s + 1, s * 2, s, a); px(c, X - s + 1, Y - s, s * 2 - 2, 1, '#b5afa2'); px(c, X, Y - s + 1, s, s, '#6f6a62'); px(c, X - s, Y, s * 2, 1, '#55514a');
  }
  function hut(c, x, y, roof) {
    const [A, B, C, D] = ibox(c, x - .3, y - .3, x + .3, y + .3, 5, '#d8b77c', '#c9a36a', '#a88350');
    const [X, Y] = P(x, y).map(Math.round);
    for (let k = 0; k < 5; k++) px(c, D[0] - 1 + k * 2, D[1] - 6 - k, B[0] - D[0] + 2 - k * 4, 1, k % 2 ? roof : '#8e3f2c');
    px(c, Math.round((D[0] + C[0]) / 2), Math.round((D[1] + C[1]) / 2) - 3, 1, 3, '#4d3820');
    px(c, Math.round((C[0] + B[0]) / 2), Math.round((C[1] + B[1]) / 2) - 3, 1, 1, '#ffe39a');
    return [X + 2, Y - 12];
  }

  /* ---------- the static layer: ground, shores and everything that doesn't move ---------- */
  function drawLayer() {
    const cv = I.layer || (I.layer = document.createElement('canvas'));
    cv.width = WW; cv.height = WH; const c = cv.getContext('2d'); c.clearRect(0, 0, WW, WH);
    I.spots = {}; I.chimneys = [];
    const ROCKY = { volcano: 1, lighthouse: 1, seals: 1 };
    for (const o of I.list.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y))) {
      const has = (i, j) => o.tiles.has(i + ',' + j);
      const tl = [...o.tiles].map(s => s.split(',').map(Number)).sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
      // ground
      for (const [i, j] of tl) {
        const shore = Math.hypot(i + .5 - o.x, j + .5 - o.y) > o.r - .75 && (!has(i - 1, j) || !has(i + 1, j) || !has(i, j - 1) || !has(i, j + 1));
        const sandy = o.kind === 'resort' || o.kind === 'palms' || o.kind === 'treasure' && h2(i, j, 3) % 3 === 0;
        let col = shore ? (ROCKY[o.kind] ? '#a49a88' : '#e6d49c') : ROCKY[o.kind] ? '#7d7062' : sandy ? '#e6d49c' : (i + j) % 2 ? '#86c46e' : '#7dbb66';
        if (o.kind === 'windmill' && !shore) col = (i + j) % 3 === 0 ? '#86c46e' : (i + j) % 3 === 1 ? '#e3c45c' : '#d8b44a';
        groundSpan(c, i, j, i + 1, j + 1, col);
        if (o.kind === 'windmill' && !shore && (i + j) % 3) { const [A, , Cc, D] = corners(i, j, i + 1, j + 1); for (let x = D[0] + 1; x < Cc[0] + 7; x += 3) px(c, x, Math.round((yU(x, A, D) + yL(x, Cc, D)) / 2), 1, 1, '#b8942e'); }
        const [A, , , D] = corners(i, j, i + 1, j + 1);
        if (h2(i, j, 7) % 2) px(c, D[0] + 4 + h2(i, j, 8) % 7, yU(D[0] + 6, A, D) + 2, 1, 1, shore ? '#f3e5b8' : '#6aa957');
        if (!has(i - 1, j)) edge(c, i, j, 0, '#f3e5b8'); if (!has(i, j - 1)) edge(c, i, j, 1, '#f3e5b8');
      }
      // cliffs and foam on the near edges
      for (const [i, j] of tl) {
        const [, B, C, D] = corners(i, j, i + 1, j + 1);
        const cliff = (x0, x1) => { for (let x = x0; x < x1; x++) { const b = yL(x, C, D); px(c, x, b + 1, 1, 2, x < C[0] ? '#8a6a3e' : '#a7834e'); px(c, x, b + 3, 1, 1, x < C[0] ? '#6a4f2c' : '#8a6a3e'); px(c, x, b + 4, 1, 1, '#cfe3f5'); } };
        if (!has(i, j + 1)) cliff(D[0], C[0]);
        if (!has(i + 1, j)) cliff(C[0], B[0]);
      }
      props(c, o);
    }
  }
  function props(c, o) {
    const { x, y, r } = o, at = (dx, dy) => [x + dx, y + dy];
    const [X, Y] = P(x, y).map(Math.round);
    const trees = (n, rr, k) => { for (let i = 0; i < n; i++) { const a = h2(i, k, 5) % 628 / 100, d = rr * (.35 + (h2(i, k, 6) % 60) / 100); const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d; if (o.tiles.has(Math.floor(tx) + ',' + Math.floor(ty))) tree(c, { x0: tx - .5, y0: ty - .5, v: i % 2 }); } };
    const palms = (n, rr, k) => { for (let i = 0; i < n; i++) { const a = h2(i, k, 9) % 628 / 100, d = rr * (.4 + (h2(i, k, 10) % 50) / 100); palm(c, x + Math.cos(a) * d, y + Math.sin(a) * d); } };
    switch (o.kind) {
      case 'volcano': {
        const H = 40, w0 = Math.round(r * 7.6);
        trees(5, r * .95, 1);
        for (let dx = -w0; dx <= w0; dx++) {
          const t = 1 - Math.max(Math.abs(dx), 4) / w0, top = Y - Math.round(H * Math.pow(Math.max(t, 0), .85)) - 2, bot = Y + Math.round(Math.sqrt(Math.max(0, 1 - (dx / w0) ** 2)) * w0 * .45);
          for (let yy = top; yy <= bot; yy++) {
            const hi = (yy - top) / Math.max(1, bot - top);
            let col = dx < -2 ? (hi < .25 ? '#5a4a3e' : '#6e5a48') : (hi < .25 ? '#7a6656' : '#8a7460');
            if (hi > .8) col = dx < 0 ? '#6a7a4a' : '#7d8d55';
            if (h2(dx, yy, 13) % 9 === 0) col = '#4d3f34';
            px(c, X + dx, yy, 1, 1, col);
          }
        }
        const cy0 = Y - H - 2; px(c, X - 5, cy0, 11, 3, '#2a1d18'); px(c, X - 4, cy0 + 1, 9, 1, '#e0403a'); px(c, X - 2, cy0, 5, 1, '#ffb347');
        // lava streaks down the slope
        [[-1, 1], [1, 1], [.4, 1]].forEach(([s], n) => { let lx = X + n - 1, ly = cy0 + 3; for (let k = 0; k < 18 + n * 6; k++) { lx += (h2(k, n, 17) % 3 - 1) * .7 + s * .55; ly += 1; px(c, Math.round(lx), ly, 1, 1, k % 4 ? '#e0403a' : '#ffb347'); } });
        I.spots.crater = [X, cy0];
        break;
      }
      case 'village': {
        const dock = [x + r + .1, y - .2]; groundSpan(c, dock[0] - .6, dock[1] - .12, dock[0] + 1.4, dock[1] + .12, '#9a7444');
        const [dx, dy] = P(dock[0] + 1.4, dock[1]); px(c, Math.round(dx), Math.round(dy) - 1, 1, 3, '#4d3820');
        I.spots.dock = [dock[0] + 1.5, dock[1]];
        [[-1, -.8, '#c2362b'], [.2, -1.2, '#4f78b0'], [-.9, .4, '#c49f4f'], [.5, .3, '#c2362b']].forEach(([a, b, rf]) => { if (o.tiles.has(Math.floor(x + a) + ',' + Math.floor(y + b))) I.chimneys.push(hut(c, x + a, y + b, rf)); });
        rock(c, ...at(-r * .6, r * .55), 2);
        trees(3, r * .9, 2);
        // drying nets
        const [nx, ny] = P(x + 1.1, y + 1).map(Math.round); px(c, nx, ny - 5, 1, 5, '#6b4a2b'); px(c, nx + 6, ny - 2, 1, 5, '#6b4a2b'); for (let k = 0; k < 6; k++) px(c, nx + k, ny - 4 + (k >> 1), 1, 3, k % 2 ? '#c9ccd4' : '#a9adb6');
        I.spots.village = [X, Y - 30];
        break;
      }
      case 'windmill': {
        const [A, B, C, D] = corners(x - .25, y - .25, x + .25, y + .25);
        for (let k = 0; k < 18; k++) { const w = Math.round(4 - k / 6); px(c, X - w, Y - k, w, 1, '#e7e1cf'); px(c, X, Y - k, w, 1, '#c9c3b0'); }
        px(c, X - 2, Y - 4, 2, 4, '#6b4a2b'); px(c, X - 2, Y - 20, 4, 3, '#a32d2d'); px(c, X - 1, Y - 21, 2, 1, '#c2362b');
        I.spots.mill = [X, Y - 18];
        hut(c, x + 1, y + .8, '#4f78b0');
        // hay bales
        [[-1.2, .6], [-.6, 1.3]].forEach(([a, b]) => { const [hx, hy] = P(x + a, y + b).map(Math.round); px(c, hx - 2, hy - 3, 4, 3, '#e3c45c'); px(c, hx - 2, hy - 3, 4, 1, '#f2d98a'); px(c, hx, hy - 2, 2, 2, '#c9a33a'); });
        break;
      }
      case 'castle': {
        trees(4, r, 3);
        const wall = '#a9a59a', wl = '#8f8b80', wr = '#b9b5aa', top = '#c9c5ba';
        ibox(c, x - 1, y - 1, x + 1, y - .75, 8, top, wl, wr, '#d9d5ca'); ibox(c, x - 1, y - .75, x - .75, y + 1, 8, top, wl, wr, '#d9d5ca');
        ibox(c, x + .75, y - .75, x + 1, y + .6, 6, top, wl, wr, '#d9d5ca');
        [[-1.15, -1.15, 14], [.85, -1.15, 12], [-1.15, .85, 12], [.85, .7, 9]].forEach(([a, b, h]) => {
          const [Aa, Bb, , Dd] = ibox(c, x + a, y + b, x + a + .4, y + b + .4, h, top, wl, wr, '#d9d5ca');
          for (let xx = Dd[0]; xx < Bb[0]; xx += 2) px(c, xx, Math.min(yU(xx, Aa, Dd), 999) - h - 2, 1, 2, wall);
        });
        const [fx, fy] = P(x - .95, y - .95).map(Math.round); px(c, fx, fy - 24, 1, 10, '#4d4640');
        I.spots.flag = [fx + 1, fy - 24];
        break;
      }
      case 'falls': {
        const H = 18, [A, B, C, D] = ibox(c, x - 1.3, y - 1.3, x + .9, y + .9, H, '#7dbb66', '#7d7468', '#958b7c', '#86c46e');
        for (let k = 0; k < 40; k++) { const xx = D[0] + h2(k, 1, 4) % (B[0] - D[0]), yy = yL(xx, C, D) - h2(k, 2, 4) % H; px(c, xx, yy, 1, 1, '#6a6258'); }
        c.save(); c.translate(0, -H); for (let i = 0; i < 4; i++) tree(c, { x0: x - 1.2 + (i % 2) * 1.1, y0: y - 1.2 + (i >> 1) * 1.1, v: i % 2 }); c.restore(); // trees on top of the plateau
        const fx0 = Math.round(C[0] + (B[0] - C[0]) * .35), fTop = Math.round(yL(fx0, C, D) - H);
        I.spots.falls = { x: fx0, top: fTop, bot: Math.round(yL(fx0, C, D)) + 1 };
        // pool
        for (let k = -4; k <= 6; k++) px(c, fx0 + k, I.spots.falls.bot + 2 + (Math.abs(k) > 3 ? 1 : 0), 1, 2, '#6fb7c9');
        break;
      }
      case 'treasure': {
        palms(4, r * .9, 4);
        const [tx, ty] = P(x + .3, y + .2).map(Math.round);
        px(c, tx - 3, ty - 3, 1, 1, '#c2362b'); px(c, tx - 2, ty - 2, 1, 1, '#c2362b'); px(c, tx - 1, ty - 1, 2, 1, '#c2362b'); px(c, tx + 1, ty, 1, 1, '#c2362b'); px(c, tx + 2, ty + 1, 1, 1, '#c2362b');
        px(c, tx + 2, ty - 3, 1, 1, '#c2362b'); px(c, tx + 1, ty - 2, 1, 1, '#c2362b'); px(c, tx - 2, ty, 1, 1, '#c2362b'); px(c, tx - 3, ty + 1, 1, 1, '#c2362b');
        const [cx2, cy2] = P(x - .7, y + .6).map(Math.round); px(c, cx2 - 3, cy2 - 4, 6, 4, '#7a4f22'); px(c, cx2 - 3, cy2 - 5, 6, 1, '#a7834e'); px(c, cx2 - 1, cy2 - 3, 2, 1, '#ffe066');
        I.spots.chest = [cx2, cy2 - 5];
        const [sx, sy] = P(x - .8, y - .9).map(Math.round); px(c, sx - 4, sy - 7, 8, 7, '#d8d0b8'); px(c, sx - 3, sy - 8, 6, 1, '#e8e2d0'); px(c, sx - 2, sy - 5, 1, 2, '#22211c'); px(c, sx + 1, sy - 5, 1, 2, '#22211c'); px(c, sx - 1, sy - 2, 2, 1, '#8a8e98');
        break;
      }
      case 'forest': trees(16, r * 1.05, 5); trees(8, r * .5, 6); I.spots.forest = [X, Y - 14]; break;
      case 'observatory': {
        trees(3, r, 7);
        const [A, B, C, D] = ibox(c, x - .45, y - .45, x + .45, y + .45, 6, '#d9d5ca', '#b9b5aa', '#c9c5ba');
        const tx = A[0], ty = Math.round((A[1] + C[1]) / 2) - 6;
        for (let k = 0; k < 6; k++) { const w = Math.round(Math.sqrt(36 - k * k)); px(c, tx - w, ty - k, w, 1, '#e8e4da'); px(c, tx, ty - k, w, 1, '#c9c5ba'); }
        px(c, tx - 1, ty - 6, 2, 6, '#22211c');
        const [mx, my] = P(x + 1, y - .6).map(Math.round); for (let k = 0; k < 22; k++) px(c, mx + (k % 4 === 0 ? -1 : 0), my - k, k % 4 === 0 ? 3 : 1, 1, '#8a8e98');
        I.spots.mast = [mx, my - 23];
        break;
      }
      case 'balloon': {
        trees(3, r, 8);
        const [bx, by2] = P(x, y).map(Math.round); px(c, bx - 4, by2 - 1, 8, 2, '#9a7444'); px(c, bx - 4, by2 - 2, 8, 1, '#b8915a');
        I.spots.balloon = [x, y];
        break;
      }
      case 'resort': {
        palms(2, r * .7, 9);
        [[-.5, -.3, '#e0403a'], [.4, .2, '#4f78b0'], [-.2, .6, '#f2c94c']].forEach(([a, b, col]) => {
          const [ux, uy] = P(x + a, y + b).map(Math.round); px(c, ux, uy - 7, 1, 7, '#6b4a2b');
          px(c, ux - 1, uy - 9, 3, 1, col); px(c, ux - 3, uy - 8, 7, 1, col); px(c, ux - 4, uy - 7, 9, 1, '#f8f2dc'); px(c, ux - 2, uy, 4, 1, col);
        });
        const [fx, fy] = P(x + .55, y - .55).map(Math.round); px(c, fx - 2, fy, 5, 1, '#6a4f2c'); I.spots.fire = [fx, fy - 1];
        break;
      }
      case 'lighthouse': {
        rock(c, x - .5, y + .3, 3); rock(c, x + .4, y + .4, 2);
        for (let k = 0; k < 13; k++) { const red = Math.floor(k / 3) % 2 === 1; px(c, X - 2, Y - 2 - k, 2, 1, red ? '#a32d2d' : '#d8d0b8'); px(c, X, Y - 2 - k, 2, 1, red ? '#e0403a' : '#f8f2dc'); }
        px(c, X - 3, Y - 15, 6, 1, '#22211c'); px(c, X - 2, Y - 18, 4, 3, '#22211c'); px(c, X - 1, Y - 20, 2, 2, '#e0403a');
        I.spots.lamp = [X, Y - 17];
        break;
      }
      case 'seals': rock(c, x - .4, y - .3, 3); rock(c, x + .5, y + .2, 3); rock(c, x - .2, y + .6, 2); I.spots.seals = [[x - .4, y - .3], [x + .5, y + .2], [x - .2, y + .6]]; break;
      case 'palms': palm(c, x - .3, y - .2); palm(c, x + .3, y + .3); break;
    }
  }

  /* ---------- hooks city.js calls ---------- */
  // Sea texture behind everything (the city's own water tiles are drawn on top of it).
  window.isleSea = c => {
    const fr = (h, a, b) => h2(a, b, 77) % h;
    for (let k = 0; k < 420; k++) { const x = fr(WW, k, 1), y = fr(WH, k, 2); px(c, x, y, 2 + fr(3, k, 3), 1, '#5b93d3'); }
  };
  // The islands, drawn after the city's ground and before its buildings.
  window.isleLand = c => {
    if (!I.list.length) generate();
    const key = ['#3b78c2', '#86c46e', '#e6d49c', '#8a6a3e', '#e0403a'].map(TX).join('|') + WW;
    if (I.key !== key || !I.layer) { drawLayer(); I.key = key; setupLife(); }
    c.drawImage(I.layer, 0, 0);
  };

  function setupLife() {
    I.clouds = Array.from({ length: 5 }, (_, k) => ({ x: (k * WW / 5 + R() * 60) % WW, y: 40 + R() * (WH - 120), s: .7 + R() * .7, v: .05 + R() * .05, seed: k }));
    const v = by('village');
    I.boats = v && I.spots.dock ? [0, 1].map(k => ({ t: k * .5, sp: .0012 + k * .0004, a: -.6 + k * 1.2 })) : [];
    I.gulls = v ? Array.from({ length: 5 }, (_, k) => ({ a: k * 1.25, r: 18 + k * 4, sp: .02 + k * .004 })) : [];
    I.ship = I.ship || { th: 2.2, cool: 400 };
    I.balloon = by('balloon') ? { t: 0 } : null;
  }

  // Position on the pirate lane: a rounded square around the city.
  function lane(th) {
    const c = Math.cos(th), s = Math.sin(th), n = 2 / 8, rr = G / 2 + LANE;
    return [G / 2 + rr * Math.sign(c) * Math.pow(Math.abs(c), n), G / 2 + rr * Math.sign(s) * Math.pow(Math.abs(s), n)];
  }

  window.isleUpdate = () => {
    if (!I.list.length || RM) return;
    I.T++;
    // volcano: a steady plume, and now and then an eruption
    const cr = I.spots.crater;
    if (cr) {
      if (I.T % (I.erupt ? 3 : 9) === 0) I.smoke.push({ x: cr[0] + (R() - .5) * 3, y: cr[1] - 1, vx: .08 + R() * .06, vy: -.22 - R() * .1, l: 1, s: I.erupt ? 3 : 2, col: I.erupt ? '#6a625a' : '#a39d94' });
      if (--I.eruptT <= 0 && !I.erupt) { I.erupt = 200; I.eruptT = 1800 + R() * 2400; if (!I.told) { I.told = 1; toast('Ember Peak is erupting!'); } }
      if (I.erupt) { I.erupt--; if (I.T % 2 === 0) for (let k = 0; k < 2; k++) I.fx.push({ x: cr[0] + (R() - .5) * 4, y: cr[1], vx: (R() - .5) * 1.6, vy: -1.6 - R() * 1.6, l: 1, col: ['#ffb347', '#e0403a', '#ffe066'][k + (I.T % 3) % 2] }); }
    }
    I.fx.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .06; p.l -= .012; }); I.fx = I.fx.filter(p => p.l > 0);
    for (const ch of I.chimneys) if (I.T % 50 === (ch[0] % 50)) I.smoke.push({ x: ch[0], y: ch[1], vx: .06, vy: -.12, l: 1, s: 1, col: '#ece7da' });
    if (I.spots.fire && I.T % 30 === 0) I.smoke.push({ x: I.spots.fire[0], y: I.spots.fire[1] - 3, vx: .05, vy: -.14, l: 1, s: 1, col: '#ece7da' });
    I.smoke.forEach(s => { s.x += s.vx; s.y += s.vy; s.l -= .006; if (s.s > 1 && s.l < .6) s.s = 3; }); I.smoke = I.smoke.filter(s => s.l > 0).slice(-160);
    // pirate ship
    const sh = I.ship; sh.th += .00055; sh.cool--;
    if (sh.cool <= 0) { sh.cool = 700 + R() * 900; sh.fire = 40; }
    if (sh.fire) sh.fire--;
    I.boats && I.boats.forEach(b => b.t = (b.t + b.sp) % 1);
    I.gulls.forEach(gu => gu.a += gu.sp);
    I.clouds.forEach(cl => { cl.x += cl.v; if (cl.x > WW + 80) { cl.x = -80; cl.y = 40 + R() * (WH - 120); } });
    // dolphins now and then
    if (!I.dolphin && I.seaPts.length && I.T % 700 === 350) I.dolphin = { p: I.seaPts[Math.floor(R() * I.seaPts.length)], f: 0 };
    if (I.dolphin && ++I.dolphin.f > 150) I.dolphin = null;
    if (I.balloon) I.balloon.t = (I.balloon.t + 1) % 3000;
  };

  /* ---------- per-frame drawing ---------- */
  function drawShip(c) {
    const sh = I.ship; if (!sh) return;
    const [lx, ly] = lane(sh.th), [nx, ny] = lane(sh.th + .01), [x, y] = P(lx, ly), [x2, y2] = P(nx, ny);
    const ux = Math.sign(x2 - x) || 1, X = Math.round(x), Y = Math.round(y);
    for (let j = 1; j <= 7; j++) if ((j + (I.T >> 3)) % 2) al(c, qa(1 - j / 8), () => { px(c, X - ux * (8 + j * 2), Y + 1 + (j % 2), 1, 1, '#e6f1fb'); px(c, X - ux * (8 + j * 2), Y - 1 - (j % 2), 1, 1, '#e6f1fb'); });
    const bob = (I.T >> 5) % 2;
    for (let i = -7; i <= 7; i++) { const h = Math.abs(i) > 5 ? 2 : 3; px(c, X + i, Y - h + bob, 1, h, '#4a2e1a'); px(c, X + i, Y - h + bob, 1, 1, '#c49f4f'); }
    px(c, X - ux * 7, Y - 5 + bob, 3, 2, '#4a2e1a');
    [[-3, 13], [3, 11]].forEach(([dx, h]) => {
      const mx = X + dx * ux; px(c, mx, Y - h - 3 + bob, 1, h, '#2b1d12');
      for (let k = 0; k < h - 4; k++) { const w = 2 + Math.min(k, h - 5 - k, 3); px(c, mx - w, Y - h + k + bob, w * 2 + 1, 1, '#22211c'); }
      px(c, mx, Y - h + 3 + bob, 1, 1, '#f8f2dc'); px(c, mx - 1, Y - h + 4 + bob, 3, 1, '#f8f2dc');
    });
    const wave = (I.T >> 3) % 2; px(c, X - 3 * ux, Y - 17 + bob, 1, 1, '#2b1d12'); px(c, X - 3 * ux + (ux > 0 ? 1 : -3), Y - 17 + wave + bob, 3, 2, '#e0403a');
    if (sh.fire) {
      const f = 40 - sh.fire, sx = X + ux * 2, sy = Y + 3;
      al(c, qa(1 - f / 40), () => { px(c, sx - 2 - f / 6, sy - 2 - f / 8, 4 + f / 4, 3, '#ece7da'); });
      if (f > 10 && f < 30) { const k = f - 10; px(c, sx + ux * 0 - 1, sy + 6 + Math.round(k / 3), 1, Math.max(1, 6 - Math.abs(10 - k) / 2), '#e6f1fb'); }
    }
    sh.pos = [X, Y];
  }
  function drawVillageLife(c) {
    const d = I.spots.dock; if (!d || !I.boats) return;
    I.boats.forEach(b => {
      const k = b.t < .5 ? b.t * 2 : 2 - b.t * 2, dist = k * 3.2, [x, y] = P(d[0] + dist * Math.cos(b.a) + .2, d[1] + dist * Math.sin(b.a)).map(Math.round), s = b.t < .5 ? 1 : -1;
      for (let i = -2; i <= 2; i++) px(c, x + i, y - 1, 1, 2, '#f4f0d8'); px(c, x - 2, y + 1, 5, 1, '#2b4f7c'); px(c, x + s, y - 3, 1, 2, '#2c6f86');
      if (b.t > .45 && b.t < .55) px(c, x + 3 * s, y - 2, 1, 3, '#8a8e98');
    });
    const v = I.spots.village;
    I.gulls.forEach(gu => { const x = Math.round(v[0] + Math.cos(gu.a) * gu.r), y = Math.round(v[1] + Math.sin(gu.a) * gu.r * .4), up = (I.T >> 3) % 2; px(c, x, y + up, 1, 1, '#f8f2dc'); px(c, x + 1, y + 1 - up, 1, 1, '#f8f2dc'); px(c, x + 2, y + up, 1, 1, '#f8f2dc'); });
  }
  function drawSpots(c) {
    const s = I.spots;
    if (s.mill) { const a = I.T * .035, [mx, my] = s.mill; for (let k = 0; k < 4; k++) { const an = a + k * Math.PI / 2; for (let d = 1; d < 11; d++) px(c, Math.round(mx + Math.cos(an) * d), Math.round(my + Math.sin(an) * d * .9), d > 3 ? 2 : 1, 1, d > 3 ? '#f8f2dc' : '#6b4a2b'); } px(c, mx - 1, my - 1, 2, 2, '#4d3820'); }
    if (s.crater) { const [cx, cy] = s.crater, fl = (I.T >> 2) % 3; px(c, cx - 3 + fl, cy + 1, 3, 1, '#ffe066'); if (I.erupt) { px(c, cx - 4, cy - 1, 9, 2, '#ffb347'); px(c, cx - 2, cy - 2, 5, 1, '#ffe066'); } }
    if (s.flag) { const [fx, fy] = s.flag, w = (I.T >> 3) % 3; px(c, fx, fy, 5, 1, '#c2362b'); px(c, fx, fy + 1, 5 - (w === 1 ? 1 : 0), 1, '#e0403a'); px(c, fx, fy + 2, 4 + (w === 2 ? 1 : 0), 1, '#c2362b'); }
    if (s.mast && (I.T >> 4) % 4 === 0) { px(c, s.mast[0] - 1, s.mast[1] - 1, 3, 3, '#e0403a'); }
    if (s.lamp) { const on = (I.T >> 5) % 2; px(c, s.lamp[0] - 1, s.lamp[1] - 1, 2, 2, on ? '#ffe066' : '#8a6a3e'); if (on) al(c, .3, () => { const a = I.T * .02; for (let d = 3; d < 26; d++) px(c, Math.round(s.lamp[0] + Math.cos(a) * d), Math.round(s.lamp[1] + Math.sin(a) * d * .45), 1, 1, '#fff3b0'); }); }
    if (s.fire) { const f = (I.T >> 2) % 3; px(c, s.fire[0] - 1, s.fire[1] - 2, 3, 2, '#e0403a'); px(c, s.fire[0] - 1 + (f === 1 ? 1 : 0), s.fire[1] - 3 - (f === 2 ? 1 : 0), 1 + (f === 0 ? 1 : 0), 2, '#ffb347'); px(c, s.fire[0], s.fire[1] - 4 - f % 2, 1, 1, '#ffe066'); }
    if (s.chest && (I.T >> 4) % 5 === 0) { px(c, s.chest[0] + 2, s.chest[1] - 2, 1, 3, '#fff8e0'); px(c, s.chest[0] + 1, s.chest[1] - 1, 3, 1, '#fff8e0'); }
    if (s.falls) { const f = s.falls; for (let yy = f.top; yy < f.bot; yy++) { const k = (yy + (I.T >> 1)) % 4; px(c, f.x, yy, 3, 1, k === 0 ? '#f8fbff' : k === 2 ? '#a9cdee' : '#cfe6fb'); } al(c, .6, () => { const k = (I.T >> 3) % 3; px(c, f.x - 2 - k, f.bot + 1, 7 + k * 2, 1, '#f8fbff'); }); }
    if (s.seals) s.seals.forEach(([sx2, sy2], k) => { const [x, y] = P(sx2, sy2).map(Math.round), up = ((I.T >> 5) + k) % 4 === 0 ? 1 : 0; px(c, x - 3, y - 6 - up, 6, 2, '#5c5650'); px(c, x - 4, y - 5 - up, 1, 1, '#5c5650'); px(c, x + 2, y - 7 - up, 2, 2, '#6f6a62'); px(c, x + 3, y - 7 - up, 1, 1, '#22211c'); });
    if (I.dolphin) {
      const { p, f } = I.dolphin;
      for (let k = 0; k < 3; k++) { const ff = f - k * 18; if (ff < 0 || ff > 60) continue; const t = ff / 60, x = Math.round(p[0] + (t - .5) * 26 + k * 5), y = Math.round(p[1] - Math.sin(t * Math.PI) * 9 + k * 2); px(c, x - 2, y, 4, 2, '#5a6f8a'); px(c, x - 1, y - 1, 1, 1, '#5a6f8a'); px(c, x - 2, y + 1, 4, 1, '#c9d6e6'); if (t < .12 || t > .88) px(c, x - 3, y + 3, 7, 1, '#e6f1fb'); }
    }
  }
  function drawBalloon(c, top) {
    const b = I.balloon, sp = I.spots.balloon; if (!b || !sp) return;
    const t = b.t, [bx, by0] = P(sp[0], sp[1]);
    let alt = 0, off = 0;
    if (t < 300) alt = t / 300 * 46; else if (t < 1900) { alt = 46 + Math.sin(t / 90) * 4; off = Math.sin((t - 300) / 1600 * Math.PI) * 150; } else if (t < 2200) alt = (1 - (t - 1900) / 300) * 46;
    const x = Math.round(bx + off), y = Math.round(by0 - 3 - alt), gy = Math.round(by0 + off * .25);
    if (!top) { if (alt > 2) al(c, .25, () => px(c, x - 4, gy, 8, 2, '#22211c')); return; }
    const cols = ['#e0403a', '#f2c94c', '#4f78b0', '#f2c94c', '#e0403a'];
    for (let k = 0; k < 11; k++) { const w = Math.round(Math.sqrt(Math.max(0, 30 - (k - 5) ** 2)) ); for (let i = -w; i < w; i++) px(c, x + i, y - 14 + k, 1, 1, cols[Math.min(4, Math.floor((i + w) / Math.max(1, (2 * w) / 5)))]); }
    px(c, x - 3, y - 3, 1, 3, '#6b4a2b'); px(c, x + 2, y - 3, 1, 3, '#6b4a2b'); px(c, x - 2, y, 4, 3, '#9a7444');
  }
  function drawClouds(c, shadow) {
    I.clouds.forEach(cl => {
      const x = Math.round(cl.x), y = Math.round(cl.y + (shadow ? 54 : 0)), s = cl.s;
      const blob = col => { for (let k = 0; k < 4; k++) { const bx = x + Math.round((k - 1.5) * 9 * s), r = Math.round((k === 1 || k === 2 ? 7 : 5) * s); for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j) * 1.6); px(c, bx - w, y + Math.round(j * .55), w * 2, 1, col); } } };
      al(c, shadow ? .12 : .7, () => blob(shadow ? '#0d2a4a' : '#f8fbff'));
    });
  }
  window.isleDraw = c => {
    if (!I.list.length) return;
    // sea sparkle and shimmering foam
    const fr = Math.floor(I.T / 20);
    for (let k = 0; k < 40 && I.seaPts.length; k++) { const p = I.seaPts[h2(k, fr, 9) % I.seaPts.length]; px(c, p[0] - 2 + h2(k, fr, 5) % 5, p[1], 1, 1, '#e6f1fb'); }
    if (!RM) drawClouds(c, true);
    drawSpots(c); drawVillageLife(c); drawShip(c); drawBalloon(c, false);
    I.smoke.forEach(s => al(c, qa(s.l) * .85, () => px(c, Math.round(s.x), Math.round(s.y), s.s, s.s, s.col)));
    I.fx.forEach(p => px(c, Math.round(p.x), Math.round(p.y), p.l > .5 ? 2 : 1, p.l > .5 ? 2 : 1, p.col));
  };
  window.isleTop = c => { if (!I.list.length) return; drawBalloon(c, true); if (!RM) drawClouds(c, false); };

  /* ---------- hover and clicks ---------- */
  const baseHover = window.lifeHover;
  window.lifeHover = (wx, wy) => {
    const r = baseHover && baseHover(wx, wy); if (r) return r;
    const sh = I.ship && I.ship.pos;
    if (sh && Math.abs(wx - sh[0]) < 9 && wy > sh[1] - 18 && wy < sh[1] + 3) return '<div class="t1">The Saltbeard</div><div class="t2">A pirate ship. It sails the lane between the islands.</div>';
    const fx = ((wx - OX) / 8 + (wy - OY) / 4) / 2, fy = ((wy - OY) / 4 - (wx - OX) / 8) / 2;
    const o = isleAt(fx, fy) || (I.spots.crater && Math.abs(wx - I.spots.crater[0]) < 22 && wy > I.spots.crater[1] && wy < I.spots.crater[1] + 44 && by('volcano'));
    return o ? '<div class="t1">' + esc(o.name) + '</div><div class="t2">' + esc(o.desc) + '</div>' : null;
  };
  const baseClick = window.lifePlaneClick;
  window.lifePlaneClick = (wx, wy) => {
    const sh = I.ship && I.ship.pos;
    if (sh && Math.abs(wx - sh[0]) < 9 && wy > sh[1] - 18 && wy < sh[1] + 3) { I.ship.fire = 40; toast('Arr! Yer files be safe with us.'); return true; }
    if (I.spots.crater && Math.hypot(wx - I.spots.crater[0], (wy - I.spots.crater[1]) * 2) < 10 && !I.erupt && !RM) { I.erupt = 160; toast('You poked the volcano.'); return true; }
    return baseClick ? baseClick(wx, wy) : false;
  };
  window.isleCenters = () => I.list.map(o => P(o.x, o.y));
})();
