'use strict';
/* Disk City: the islands around the city. Small islets close in, bigger islands further out, each with
   something going on: a working volcano, a fishing village, a windmill farm, a castle, a waterfall, a temple,
   a harbour, hot springs, a farm with sheep and more. A pirate ship sails the lane between the rings; clouds,
   gulls, parrots and dolphins pass by. Coastlines are organic (half-tile cells) with shallow water and surf.
   Islands are drawn once into their own layer; only the moving parts are drawn every frame.
   Loaded after life.js and before city.js; it only uses city.js globals inside functions city.js calls later. */
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches || (window.SET && SET.motion === 'reduced');
  const I = window.ISL = { list: [], T: 0, layer: null, key: '', seaPts: [], smoke: [], fx: [], clouds: [], ship: null, dolphin: null, erupt: 0, eruptT: 900, spots: {} };
  const R = Math.random;
  const al = (c, a, fn) => { c.globalAlpha = a; fn(); c.globalAlpha = 1; };
  const qa = a => a > .66 ? .9 : a > .33 ? .6 : .3;
  function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const LANE = 6.3; // the pirate ship's sea lane, in tiles from the city's edge

  /* ---------- which islands, where ---------- */
  // [kind, names (one per copy), what's going on, ring, min radius, max radius]
  const KINDS = [
    ['volcano', ['Ember Peak'], 'An active volcano. It rumbles now and then. Click it if you dare.', 'out', 3.3, 3.8],
    ['village', ['Cod Harbour'], 'A fishing village. The boats go out every morning.', 'out', 2.8, 3.3],
    ['harbor', ['Port Ravel'], 'A cargo port. The crane never seems to stop.', 'out', 2.6, 3.1],
    ['windmill', ['Millbrook'], 'Wheat fields and a windmill that never stops.', 'out', 2.6, 3.1],
    ['farm', ['Clover Farm'], 'A red barn and a few sheep who own the place.', 'out', 2.4, 2.9],
    ['castle', ['Old Keep'], 'Ruins of a keep. The flag still flies.', 'out', 2.4, 2.9],
    ['falls', ['Misty Falls'], 'A plateau with a waterfall into a green pool.', 'out', 2.4, 2.9],
    ['temple', ['Sun Temple'], 'An old stepped temple. Its fire has never gone out.', 'out', 2.4, 2.9],
    ['jungle', ['Parrot Jungle'], 'Palms, vines and very loud parrots.', 'out', 2.5, 3],
    ['treasure', ['Skull Cay'], 'X marks the spot. The pirates keep coming back.', 'out', 2.1, 2.6],
    ['forest', ['Greenwood'], 'Thick forest. Nobody has mapped the middle.', 'out', 2.6, 3.2],
    ['hotspring', ['Steam Isle'], 'Hot springs between the rocks. Bring a towel.', 'out', 2, 2.4],
    ['observatory', ['Stargazer Isle'], 'An observatory with a radio mast.', 'out', 2, 2.5],
    ['balloon', ['Balloon Meadow'], 'Hot-air balloon rides, weather permitting.', 'out', 2.3, 2.8],
    ['rocks', ['Gull Rocks', 'Barnacle Rocks'], 'Bare rocks. The gulls like it here.', 'out', 1, 1.4],
    ['resort', ['Sunny Sands'], 'Beach umbrellas and a campfire at night.', 'in', 1.6, 1.9],
    ['lighthouse', ['Beacon Rock'], 'A small lighthouse on a rock.', 'in', 1.1, 1.3],
    ['seals', ['Seal Rock'], 'Seals sunbathing. They are not moving for anyone.', 'in', 1, 1.25],
    ['palms', ['Two Palms'], 'Just two palm trees and a lot of sand.', 'in', 1.1, 1.4],
    ['sandbar', ['Starfish Bar', 'Shell Spit'], 'A sandbar that comes and goes with the tide.', 'in', .8, 1.1],
  ];
  const ring = (x, y) => Math.max(-x, x - G, -y, y - G, 0); // tiles from the city's square

  // Coastline: a wobbly circle, so no two islands share a shape.
  const radAt = (o, th) => o.r * (1 + .16 * Math.sin(2 * th + o.ph[0]) + .1 * Math.sin(3 * th + o.ph[1]) + .05 * Math.sin(5 * th + o.ph[2]));
  const edgeOf = (o, x, y) => radAt(o, Math.atan2(y - o.y, x - o.x)) - Math.hypot(x - o.x, y - o.y); // > 0 on land, tiles from the shore
  const nearest = (o, x, y) => Math.hypot(x - o.x, y - o.y) < o.r * 1.35 + 1.3;

  // A new archipelago each launch; it stays put for the rest of the session.
  function generate() {
    let best = null;
    for (let k = 0; k < 24; k++) {
      const out = place(rng((Date.now() + k * 7919) | 0));
      if (out.some(o => o.kind === 'volcano') && (!best || out.length > best.length)) best = out;
      if (best && best.length >= 21) break;
    }
    finish(best || place(rng(12345)));
  }
  function place(rand) {
    const out = [];
    for (const [kind, names, desc, band, r0, r1] of KINDS) for (const name of names) {
      for (let tries = 0; tries < 900; tries++) {
        const r = r0 + rand() * (r1 - r0), span = G + 2 * SEAW + 10, x = -SEAW - 5 + rand() * span, y = -SEAW - 5 + rand() * span, d = ring(x, y);
        if (band === 'in' ? (d - r * 1.3 < 2.2 || d + r * 1.3 > LANE - 1.1) : (d - r * 1.3 < LANE + 1.3)) continue;
        const [sx, sy] = P(x, y), w = r * 11 + 12;
        if (sx < w || sx > WW - w || sy < (kind === 'volcano' ? 96 : 50) + r * 5 || sy > WH - r * 6 - 16) continue;
        if (kind === 'volcano' && x + y > G * .55) continue;               // keep the tall one behind the city
        if (x < 1.5 && y > G - 9 && y < G + 4) continue;                      // leave the rail tunnel's hill alone
        if (out.some(o => Math.hypot(o.x - x, o.y - y) < (o.r + r) * 1.3 + 2.2)) continue;
        out.push({ kind, name, desc, x, y, r, ph: [rand() * 6.3, rand() * 6.3, rand() * 6.3], cells: new Set() });
        break;
      }
    }
    return out;
  }
  function finish(out) {
    for (const o of out) {
      const ext = o.r * 1.35 + .5;
      for (let i = Math.floor((o.x - ext) * 2); i <= Math.ceil((o.x + ext) * 2); i++) for (let j = Math.floor((o.y - ext) * 2); j <= Math.ceil((o.y + ext) * 2); j++)
        if (edgeOf(o, (i + .5) / 2, (j + .5) / 2) > 0) o.cells.add(i + ',' + j);
    }
    I.list = out;
    // sea sparkle points: open water outside the city and off the islands
    const rand = rng(99); I.seaPts = [];
    for (let k = 0; k < 700; k++) {
      const x = -SEAW - 4 + rand() * (G + 2 * SEAW + 8), y = -SEAW - 4 + rand() * (G + 2 * SEAW + 8);
      if (ring(x, y) < .5 || isleAt(x, y)) continue;
      const p = P(x, y); if (p[0] > 4 && p[0] < WW - 4 && p[1] > 4 && p[1] < WH - 4) I.seaPts.push(p);
    }
  }
  const isleAt = (x, y) => I.list.find(o => o.cells.has(Math.floor(x * 2) + ',' + Math.floor(y * 2)));
  const all = k => I.list.filter(o => o.kind === k);

  /* ---------- drawing helpers (static layer) ---------- */
  const cc = (i, j) => corners(i / 2, j / 2, (i + 1) / 2, (j + 1) / 2);
  function cell(c, i, j, col) {
    const [A, , C, D] = cc(i, j), B = P((i + 1) / 2, j / 2);
    for (let x = D[0]; x < B[0]; x++) { const t = yU(x, A, D), b = yL(x, C, D); px(c, x, t, 1, b - t + 1, col); }
  }
  function ibox(c, x0, y0, x1, y1, h, top, l, r, rim) {
    const [A, B, C, D] = corners(x0, y0, x1, y1);
    for (let x = D[0]; x < C[0]; x++) px(c, x, yL(x, C, D) - h, 1, h + 1, l);
    for (let x = C[0]; x < B[0]; x++) px(c, x, yL(x, C, D) - h, 1, h + 1, r);
    for (let x = D[0]; x < B[0]; x++) { const t = yU(x, A, D) - h, b = yL(x, C, D) - h; px(c, x, t, 1, b - t + 1, top); }
    if (rim) for (let x = D[0]; x < B[0]; x++) px(c, x, yL(x, C, D) - h, 1, 1, rim);
    return [A, B, C, D];
  }
  const at = (x, y) => P(x, y).map(Math.round);
  function palm(c, x, y, k) {
    const [X, Y] = at(x, y), lean = (k || 0) % 2 ? 1 : -1;
    px(c, X - 2, Y, 5, 1, '#c9b582');
    for (let n = 0; n < 9; n++) px(c, X + (n > 5 ? lean : 0) + (n > 7 ? lean : 0), Y - n, 1, 1, n % 2 ? '#8a6a3e' : '#a7834e');
    const tx = X + lean * 2, ty = Y - 10;
    const frond = (dx, dy, col) => { for (let s = 1; s <= 5; s++) px(c, tx + Math.round(dx * s), ty + Math.round(dy * s + (s > 3 ? (s - 3) * .8 : 0)), 1, 1, col); };
    frond(-1, -.15, '#2f6e2b'); frond(1, -.15, '#2f6e2b'); frond(-.8, .35, '#4f9e3e'); frond(.8, .35, '#4f9e3e'); frond(-.5, -.6, '#7cc95f'); frond(.5, -.6, '#7cc95f'); frond(0, -.8, '#4f9e3e');
    px(c, tx - 1, ty + 1, 1, 1, '#7a4f22'); px(c, tx + 1, ty + 1, 1, 1, '#7a4f22');
  }
  function bush(c, x, y, k) {
    const [X, Y] = at(x, y), a = k % 3 === 0 ? '#5aa84a' : '#4f9e3e';
    px(c, X - 2, Y - 2, 5, 2, a); px(c, X - 1, Y - 3, 3, 1, '#7cc95f'); px(c, X - 2, Y, 5, 1, '#2f6e2b');
    if (k % 4 === 1) { px(c, X - 1, Y - 2, 1, 1, '#f06292'); px(c, X + 1, Y - 3, 1, 1, '#ffe066'); }
  }
  function flowers(c, x, y, k) { const [X, Y] = at(x, y), cols = ['#f06292', '#ffe066', '#ffffff', '#b39ddb']; for (let n = 0; n < 4; n++) px(c, X - 3 + h2(n, k, 3) % 7, Y - 1 + h2(n, k, 4) % 3, 1, 1, cols[(n + k) % 4]); }
  function rock(c, x, y, s, dark) {
    const [X, Y] = at(x, y), a = dark ? '#6f6a62' : '#8f8a80';
    px(c, X - s, Y - s + 1, s * 2, s, a); px(c, X - s + 1, Y - s, s * 2 - 2, 1, '#b5afa2'); px(c, X, Y - s + 1, s, s, dark ? '#55514a' : '#6f6a62'); px(c, X - s, Y, s * 2, 1, '#45413b');
  }
  function hut(c, x, y, roof) {
    const [, B, C, D] = ibox(c, x - .3, y - .3, x + .3, y + .3, 5, '#d8b77c', '#c9a36a', '#a88350');
    for (let k = 0; k < 5; k++) px(c, D[0] - 1 + k * 2, D[1] - 6 - k, B[0] - D[0] + 2 - k * 4, 1, k % 2 ? roof : '#8e3f2c');
    px(c, Math.round((D[0] + C[0]) / 2), Math.round((D[1] + C[1]) / 2) - 3, 1, 3, '#4d3820');
    px(c, Math.round((C[0] + B[0]) / 2), Math.round((C[1] + B[1]) / 2) - 3, 1, 1, '#ffe39a');
    const [X, Y] = at(x, y); return [X + 2, Y - 12];
  }
  const ROCKY = { volcano: 1, lighthouse: 1, seals: 1, rocks: 1, hotspring: 1 };
  const SANDY = { resort: 1, palms: 1, sandbar: 1, treasure: 1 };

  /* ---------- the static layer: shallows, ground, shores, then everything that doesn't move ---------- */
  function drawLayer() {
    const cv = I.layer || (I.layer = document.createElement('canvas'));
    cv.width = WW; cv.height = WH; const c = cv.getContext('2d'); c.clearRect(0, 0, WW, WH);
    I.spots = { gulls: [], sheep: [], steam: [], parrots: [], hooks: [], fires: [], stars: [] }; I.chimneys = [];
    // shallow water and surf around every island first, so no island's shallows cover another's land
    for (const o of I.list) {
      const ext = o.r * 1.35 + 1.6;
      for (let i = Math.floor((o.x - ext) * 2); i <= Math.ceil((o.x + ext) * 2); i++) for (let j = Math.floor((o.y - ext) * 2); j <= Math.ceil((o.y + ext) * 2); j++) {
        const e = edgeOf(o, (i + .5) / 2, (j + .5) / 2); if (e > 0 || e < -1.15) continue;
        cell(c, i, j, e > -.45 ? '#6db9e6' : (i + j) % 2 ? '#4e93d2' : '#5299d6');
        if (e > -.25 && h2(i, j, 5) % 3 === 0) { const [A, , , D] = cc(i, j); px(c, D[0] + 2 + h2(i, j, 6) % 4, A[1] + 2, 2, 1, '#a9dbf4'); }
      }
    }
    for (const o of I.list.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y))) {
      const has = (i, j) => o.cells.has(i + ',' + j);
      const cl = [...o.cells].map(s => s.split(',').map(Number)).sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
      const rocky = ROCKY[o.kind], sandy = SANDY[o.kind];
      for (const [i, j] of cl) {
        const x = (i + .5) / 2, y = (j + .5) / 2, e = edgeOf(o, x, y), n = Math.sin(x * 1.7 + y * .6 + o.ph[0]) + Math.sin(y * 1.3 - x * .8 + o.ph[1]);
        let col;
        if (e < .28) col = rocky ? '#9a8f7e' : '#dcc58c';                    // wet edge
        else if (e < .62 || (sandy && (o.kind !== 'treasure' || e < 1))) col = rocky ? '#a89c88' : (i + j) % 3 ? '#ead7a2' : '#f1e1b2';
        else if (rocky) col = n > .6 ? '#7d7062' : n < -.6 ? '#6c6154' : '#857868';
        else if (o.kind === 'windmill' || o.kind === 'farm') col = (Math.floor(x * 2 + y * 2) % 3 === 0) ? '#86c46e' : (o.kind === 'farm' ? '#9bd47f' : (i % 2 ? '#e3c45c' : '#d8b44a'));
        else col = n > .8 ? '#6faf5a' : n < -.7 ? '#93cc76' : (i + j) % 2 ? '#86c46e' : '#7dbb66';
        cell(c, i, j, col);
        const [A, , Cc, D] = cc(i, j);
        if (h2(i, j, 7) % 3 === 0) px(c, D[0] + 2 + h2(i, j, 8) % 4, A[1] + 1 + h2(i, j, 9) % 2, 1, 1, col === '#dcc58c' || col.startsWith('#e') || col.startsWith('#f') ? '#c9b07a' : rocky ? '#5c5348' : '#5f9e4e');
        // surf on the far edges, cliffs on the near ones
        if (!has(i - 1, j)) for (let xx = D[0]; xx < A[0]; xx++) px(c, xx, yU(xx, A, D) - 1, 1, 1, '#eef7fd');
        if (!has(i, j - 1)) { const B = P((i + 1) / 2, j / 2); for (let xx = A[0]; xx < B[0]; xx++) px(c, xx, yU(xx, A, D) - 1, 1, 1, '#eef7fd'); }
        const cliff = (x0, x1, left) => { for (let xx = x0; xx < x1; xx++) { const b = yL(xx, Cc, D); px(c, xx, b + 1, 1, 1, rocky ? (left ? '#6a5f52' : '#7d7062') : (left ? '#9a7444' : '#b8915a')); px(c, xx, b + 2, 1, 1, rocky ? '#4d443a' : (left ? '#6a4f2c' : '#8a6a3e')); px(c, xx, b + 3, 1, 1, '#eef7fd'); } };
        if (!has(i, j + 1)) cliff(D[0], Cc[0], true);
        if (!has(i + 1, j)) { const B = P((i + 1) / 2, j / 2); cliff(Cc[0], B[0], false); }
      }
      // little things on open ground, before the island's own buildings
      if (!rocky && !sandy && o.kind !== 'windmill') for (const [i, j] of cl) {
        const x = (i + .5) / 2, y = (j + .5) / 2; if (edgeOf(o, x, y) < .8 || Math.hypot(x - o.x, y - o.y) < o.r * .45) continue;
        const k = h2(i, j, 21) % 23; if (k === 0) bush(c, x, y, i + j); else if (k === 1 || k === 2) flowers(c, x, y, i * 7 + j); else if (k === 3) rock(c, x, y, 1);
      }
      if (sandy) for (const [i, j] of cl) { const x = (i + .5) / 2, y = (j + .5) / 2; if (edgeOf(o, x, y) < .3) continue; const k = h2(i, j, 22) % 31; if (k === 0) { const [X, Y] = at(x, y); px(c, X, Y, 1, 1, '#f8f2dc'); px(c, X + 1, Y, 1, 1, '#e8b4a0'); } }
      props(c, o);
    }
  }
  function props(c, o) {
    const { x, y, r } = o, [X, Y] = at(x, y), sk = Math.round(x * 13 + y * 7);
    const inLand = (tx, ty) => edgeOf(o, tx, ty) > .45;
    const trees = (n, rr, k) => { for (let i = 0; i < n; i++) { const a = h2(i, k, 5) % 628 / 100, d = rr * (.3 + (h2(i, k, 6) % 70) / 100); const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d; if (inLand(tx, ty)) tree(c, { x0: tx - .5, y0: ty - .5, v: i % 2 }); } };
    const palms = (n, rr, k) => { for (let i = 0; i < n; i++) { const a = h2(i, k, 9) % 628 / 100, d = rr * (.35 + (h2(i, k, 10) % 60) / 100), tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d; if (inLand(tx, ty)) palm(c, tx, ty, i); } };
    switch (o.kind) {
      case 'volcano': {
        // A cone with a flat, open crater on top, cooled lava ridges, and three lava channels.
        const H = 44, w0 = Math.round(r * 7.4), cw = 7, cy0 = Y - H - 2;
        trees(6, r * 1.05, 1);
        for (let dx = -w0; dx <= w0; dx++) {
          const e = Math.max(Math.abs(dx) - cw, 0) / (w0 - cw), t = 1 - e;
          const top = Y - Math.round(H * Math.pow(Math.max(t, 0), .85)) - 2, bot = Y + Math.round(Math.sqrt(Math.max(0, 1 - (dx / w0) ** 2)) * w0 * .45);
          for (let yy = top; yy <= bot; yy++) {
            const hi = (yy - top) / Math.max(1, bot - top), rid = (dx + Math.round((yy - top) * .3)) % 7 === 0;
            let col = dx < -2 ? (hi < .3 ? '#4f4038' : '#655246') : (hi < .3 ? '#6e5a4c' : '#80695a');
            if (rid) col = dx < 0 ? '#45372f' : '#6a5648';
            if (hi > .78) col = dx < 0 ? '#5f7a44' : '#73904f';
            if (hi > .9) col = dx < 0 ? '#4f9e3e' : '#6aa957';
            if (h2(dx, yy, 13) % 11 === 0) col = '#3d3129';
            if (yy - top < 2 && Math.abs(dx) <= cw + 2) col = '#7a6656';        // the crater rim catches the light
            px(c, X + dx, yy, 1, 1, col);
          }
        }
        for (let dx = -cw + 1; dx < cw; dx++) { const d = Math.round(Math.sqrt(1 - (dx / cw) ** 2) * 2.6); px(c, X + dx, cy0 + 1, 1, d + 1, '#2a1d18'); }
        const lava = [];
        [[-1, 0, 24], [1, 1, 30], [.35, 2, 36]].forEach(([sd, n, len]) => {
          let lx = X + n * 2 - 2, ly = cy0 + 3; const pts = [];
          for (let k = 0; k < len; k++) {
            lx += (h2(k, n, 17) % 3 - 1) * .6 + sd * .6; ly += 1;
            const xx = Math.round(lx); pts.push([xx, ly]);
            px(c, xx - 1, ly, 3, 1, '#3a2620'); px(c, xx, ly, 1, 1, k % 3 ? '#8e2a22' : '#b5452f');      // cooled crust around a hot core
          }
          lava.push(pts);
        });
        I.spots.crater = [X, cy0]; I.spots.craterW = cw; I.spots.lava = lava; I.spots.volcano = o;
        break;
      }
      case 'village': {
        const dock = [x + r * .95, y - .2]; groundSpanSafe(c, dock[0] - .6, dock[1] - .14, dock[0] + 1.5, dock[1] + .14, '#9a7444');
        for (let k = 0; k < 4; k++) { const [dx, dy] = at(dock[0] - .3 + k * .55, dock[1] + .15); px(c, dx, dy - 1, 1, 3, '#4d3820'); }
        I.spots.dock = [dock[0] + 1.6, dock[1]];
        [[-1, -.8, '#c2362b'], [.2, -1.2, '#4f78b0'], [-.9, .4, '#c49f4f'], [.5, .3, '#c2362b'], [-.3, -.1, '#4f78b0']].forEach(([a, b, rf]) => { if (inLand(x + a, y + b)) I.chimneys.push(hut(c, x + a, y + b, rf)); });
        trees(4, r * .95, 2);
        const [nx, ny] = at(x + 1.1, y + 1); px(c, nx, ny - 5, 1, 5, '#6b4a2b'); px(c, nx + 6, ny - 2, 1, 5, '#6b4a2b'); for (let k = 0; k < 6; k++) px(c, nx + k, ny - 4 + (k >> 1), 1, 3, k % 2 ? '#c9ccd4' : '#a9adb6');
        I.spots.village = [X, Y - 30];
        break;
      }
      case 'harbor': {
        trees(3, r, 11);
        const pier = [x + .2, y + r * .9]; groundSpanSafe(c, pier[0] - .2, pier[1] - .8, pier[0] + .2, pier[1] + 1.4, '#9a7444');
        // container stacks
        const cols = [['#c2362b', '#8e2a22', '#a32d2d'], ['#4f78b0', '#36557d', '#456a9c'], ['#e3c45c', '#b8942e', '#c9a33a'], ['#4f9e3e', '#2f6e2b', '#3f8a33']];
        [[-1, -.4, 0, 1], [-1, .2, 1, 2], [-.4, -.9, 2, 1], [-.4, -.3, 3, 2]].forEach(([a, b, k, n]) => { for (let s = 0; s < n; s++) { const p = cols[(k + s) % 4]; ibox(c, x + a, y + b, x + a + .5, y + b + .4, 3 + s * 3, p[0], p[1], p[2]); } });
        // crane
        const [cx, cy] = at(x + .6, y + .4); for (let k = 0; k < 24; k++) px(c, cx + (k % 3 === 0 ? -1 : 0), cy - k, k % 3 === 0 ? 3 : 1, 1, k % 2 ? '#e3c45c' : '#c9a33a');
        for (let k = 0; k < 16; k++) px(c, cx - 4 + k, cy - 24, 1, 2, k % 2 ? '#e3c45c' : '#22211c');
        I.spots.hooks.push([cx + 10, cy - 22]);
        const [wx, wy] = at(x + .9, y - .5); ibox(c, x + .7, y - .8, x + 1.3, y - .3, 6, '#9fa3ab', '#80848c', '#8e929a', '#b9bdc4'); px(c, wx, wy - 9, 1, 3, '#4d4640');
        break;
      }
      case 'windmill': {
        for (let k = 0; k < 18; k++) { const w = Math.round(4 - k / 6); px(c, X - w, Y - k, w, 1, '#e7e1cf'); px(c, X, Y - k, w, 1, '#c9c3b0'); }
        px(c, X - 2, Y - 4, 2, 4, '#6b4a2b'); px(c, X - 1, Y - 10, 1, 2, '#ffe39a'); px(c, X - 2, Y - 20, 4, 3, '#a32d2d'); px(c, X - 1, Y - 21, 2, 1, '#c2362b');
        I.spots.mill = [X, Y - 18];
        if (inLand(x + 1, y + .8)) hut(c, x + 1, y + .8, '#4f78b0');
        [[-1.2, .6], [-.6, 1.3], [.9, -.9]].forEach(([a, b]) => { if (!inLand(x + a, y + b)) return; const [hx, hy] = at(x + a, y + b); px(c, hx - 2, hy - 3, 4, 3, '#e3c45c'); px(c, hx - 2, hy - 3, 4, 1, '#f2d98a'); px(c, hx, hy - 2, 2, 2, '#c9a33a'); });
        break;
      }
      case 'farm': {
        trees(3, r, 12);
        const [A, B, C, D] = ibox(c, x - .7, y - .6, x + .3, y + .1, 8, '#7a2a22', '#a8352b', '#c2362b');
        const rx = Math.round((D[0] + C[0]) / 2), ry = Math.round((D[1] + C[1]) / 2); px(c, rx - 2, ry - 6, 4, 6, '#f8f2dc'); px(c, rx - 1, ry - 5, 2, 5, '#6b2a22');
        for (let x2 = D[0]; x2 < B[0]; x2++) px(c, x2, yL(x2, C, D) - 8, 1, 1, '#f8f2dc');
        const [sx, sy] = at(x + .55, y - .7); for (let k = 0; k < 12; k++) px(c, sx - 2, sy - k, 4, 1, k % 4 ? '#c9ccd4' : '#a9adb6'); px(c, sx - 2, sy - 13, 4, 1, '#8a8e98');
        // fence around the meadow
        for (let a = 0; a < 6.28; a += .32) { const fx = x + .3 + Math.cos(a) * r * .55, fy = y + .5 + Math.sin(a) * r * .5; if (!inLand(fx, fy)) continue; const [p, q] = at(fx, fy); px(c, p, q - 3, 1, 3, '#8a6a3e'); px(c, p - 1, q - 2, 3, 1, '#b8915a'); }
        for (let k = 0; k < 4; k++) I.spots.sheep.push({ cx: x + .3 + Math.cos(k * 1.7) * r * .3, cy: y + .5 + Math.sin(k * 1.7) * r * .28, ph: k * 1.9 });
        break;
      }
      case 'castle': {
        trees(5, r, 3);
        const wl = '#8f8b80', wr = '#b9b5aa', top = '#c9c5ba';
        ibox(c, x - 1, y - 1, x + 1, y - .75, 8, top, wl, wr, '#d9d5ca'); ibox(c, x - 1, y - .75, x - .75, y + 1, 8, top, wl, wr, '#d9d5ca');
        ibox(c, x + .75, y - .75, x + 1, y + .6, 6, top, wl, wr, '#d9d5ca');
        [[-1.15, -1.15, 14], [.85, -1.15, 12], [-1.15, .85, 12], [.85, .7, 9]].forEach(([a, b, h]) => {
          const [Aa, Bb, , Dd] = ibox(c, x + a, y + b, x + a + .4, y + b + .4, h, top, wl, wr, '#d9d5ca');
          for (let xx = Dd[0]; xx < Bb[0]; xx += 2) px(c, xx, yU(xx, Aa, Dd) - h - 2, 1, 2, '#a9a59a');
          px(c, Math.round((Aa[0] + Bb[0]) / 2), Aa[1] - h + 3, 1, 2, '#22211c');
        });
        const [fx, fy] = at(x - .95, y - .95); px(c, fx, fy - 24, 1, 10, '#4d4640');
        I.spots.flag = [fx + 1, fy - 24];
        break;
      }
      case 'falls': {
        const H = 18, [A, B, C, D] = ibox(c, x - 1.3, y - 1.3, x + .9, y + .9, H, '#7dbb66', '#7d7468', '#958b7c', '#86c46e');
        for (let k = 0; k < 50; k++) { const xx = D[0] + h2(k, 1, 4) % (B[0] - D[0]), yy = yL(xx, C, D) - h2(k, 2, 4) % H; px(c, xx, yy, 1, 1, '#6a6258'); }
        for (let k = 0; k < 14; k++) { const xx = D[0] + h2(k, 3, 4) % (B[0] - D[0]); px(c, xx, yL(xx, C, D) - H + 1 + h2(k, 4, 4) % 5, 1, 2, '#4f9e3e'); }
        c.save(); c.translate(0, -H); for (let i = 0; i < 4; i++) tree(c, { x0: x - 1.2 + (i % 2) * 1.1, y0: y - 1.2 + (i >> 1) * 1.1, v: i % 2 }); c.restore();
        const fx0 = Math.round(C[0] + (B[0] - C[0]) * .35), fTop = Math.round(yL(fx0, C, D) - H);
        I.spots.falls = { x: fx0, top: fTop, bot: Math.round(yL(fx0, C, D)) + 1 };
        for (let k = -5; k <= 7; k++) px(c, fx0 + k, I.spots.falls.bot + 2 + (Math.abs(k - 1) > 4 ? 1 : 0), 1, 2, '#6fb7c9');
        break;
      }
      case 'temple': {
        trees(6, r * 1.05, 13);
        const st = [['#c9b58a', '#a8956a', '#b9a57a'], ['#d4c196', '#b3a076', '#c4b086'], ['#dfcca2', '#bead82', '#cfbc92']];
        let h = 0; [[1.1, 4], [.8, 4], [.5, 4]].forEach(([s, dh], k) => { h += dh; const p = st[k]; const [A, B, C, D] = ibox(c, x - s, y - s, x + s, y + s, h, p[0], p[1], p[2], '#efe0b8'); for (let q = 0; q < 6; q++) { const xx = D[0] + h2(q, k, 31) % (B[0] - D[0]); px(c, xx, yL(xx, C, D) - h + 1 + h2(q, k, 32) % 3, 1, 2, '#4f9e3e'); } });
        // stairs up the front
        const [sx, sy] = at(x + .2, y + .2); for (let k = 0; k < 12; k++) px(c, sx - 2 + (k >> 2), sy - k, 4, 1, k % 2 ? '#efe0b8' : '#bead82');
        I.spots.fires.push([X, Y - h - 4]);
        break;
      }
      case 'jungle': palms(9, r, 14); trees(6, r * .7, 15); I.spots.parrots.push({ x: X, y: Y - 18, r: r * 8 }); break;
      case 'treasure': {
        palms(4, r * .9, 4);
        const [tx, ty] = at(x + .3, y + .2);
        for (let k = -3; k <= 2; k++) { px(c, tx + k, ty + k, 1, 1, '#c2362b'); px(c, tx - k - 1, ty + k, 1, 1, '#c2362b'); }
        const [cx2, cy2] = at(x - .7, y + .6); px(c, cx2 - 3, cy2 - 4, 6, 4, '#7a4f22'); px(c, cx2 - 3, cy2 - 5, 6, 1, '#a7834e'); px(c, cx2 - 3, cy2 - 3, 6, 1, '#4d3820'); px(c, cx2 - 1, cy2 - 3, 2, 1, '#ffe066');
        I.spots.chest = [cx2, cy2 - 5];
        const [sx, sy] = at(x - .8, y - .9); px(c, sx - 4, sy - 7, 8, 7, '#d8d0b8'); px(c, sx - 3, sy - 8, 6, 1, '#e8e2d0'); px(c, sx - 2, sy - 5, 1, 2, '#22211c'); px(c, sx + 1, sy - 5, 1, 2, '#22211c'); px(c, sx - 1, sy - 2, 2, 1, '#8a8e98');
        const [ox, oy] = at(x + .9, y - .6); px(c, ox, oy - 6, 1, 6, '#6b4a2b'); px(c, ox - 3, oy - 7, 7, 1, '#6b4a2b');  // a shovel stuck in the sand
        break;
      }
      case 'forest': trees(20, r * 1.05, 5); trees(9, r * .5, 6); break;
      case 'hotspring': {
        rock(c, x - .9, y - .5, 3, true); rock(c, x + .8, y - .8, 2); rock(c, x + .2, y + 1, 2, true);
        [[-.2, -.1, .45], [.6, .4, .3], [-.8, .6, .28]].forEach(([a, b, s]) => {
          groundSpanSafe(c, x + a - s - .08, y + b - s - .08, x + a + s + .08, y + b + s + .08, '#b5afa2');
          groundSpanSafe(c, x + a - s, y + b - s, x + a + s, y + b + s, '#5cc8cf'); const [p, q] = at(x + a, y + b); px(c, p - 2, q - 1, 3, 1, '#a8eef0');
          I.spots.steam.push([p, q - 2]);
        });
        trees(2, r * .9, 16);
        break;
      }
      case 'observatory': {
        trees(4, r, 7);
        const [A, , C] = ibox(c, x - .45, y - .45, x + .45, y + .45, 6, '#d9d5ca', '#b9b5aa', '#c9c5ba');
        const tx = A[0], ty = Math.round((A[1] + C[1]) / 2) - 6;
        for (let k = 0; k < 6; k++) { const w = Math.round(Math.sqrt(36 - k * k)); px(c, tx - w, ty - k, w, 1, '#e8e4da'); px(c, tx, ty - k, w, 1, '#c9c5ba'); }
        px(c, tx - 1, ty - 6, 2, 6, '#22211c'); px(c, tx, ty - 7, 3, 2, '#4f78b0');
        const [mx, my] = at(x + 1, y - .6); for (let k = 0; k < 22; k++) px(c, mx + (k % 4 === 0 ? -1 : 0), my - k, k % 4 === 0 ? 3 : 1, 1, '#8a8e98');
        I.spots.mast = [mx, my - 23];
        break;
      }
      case 'balloon': {
        trees(4, r, 8);
        px(c, X - 4, Y - 1, 8, 2, '#9a7444'); px(c, X - 4, Y - 2, 8, 1, '#b8915a');
        hut(c, x + .9, y - .7, '#e3c45c');
        I.spots.balloon = [x, y];
        break;
      }
      case 'rocks': rock(c, x - .3, y - .2, 3, true); rock(c, x + .4, y + .3, 2); if (o.r > 1.15) rock(c, x - .5, y + .5, 2); I.spots.gulls.push([X, Y - 14]); break;
      case 'resort': {
        palms(3, r * .75, 9);
        [[-.5, -.3, '#e0403a'], [.4, .2, '#4f78b0'], [-.2, .6, '#f2c94c']].forEach(([a, b, col]) => {
          const [ux, uy] = at(x + a, y + b); px(c, ux, uy - 7, 1, 7, '#6b4a2b');
          px(c, ux - 1, uy - 9, 3, 1, col); px(c, ux - 3, uy - 8, 7, 1, col); px(c, ux - 4, uy - 7, 9, 1, '#f8f2dc'); px(c, ux + 1, uy, 4, 1, col);
        });
        const [fx, fy] = at(x + .55, y - .55); px(c, fx - 2, fy, 5, 1, '#6a4f2c'); I.spots.fire = [fx, fy - 1];
        break;
      }
      case 'lighthouse': {
        rock(c, x - .5, y + .3, 3, true); rock(c, x + .4, y + .4, 2);
        for (let k = 0; k < 13; k++) { const red = Math.floor(k / 3) % 2 === 1; px(c, X - 2, Y - 2 - k, 2, 1, red ? '#a32d2d' : '#d8d0b8'); px(c, X, Y - 2 - k, 2, 1, red ? '#e0403a' : '#f8f2dc'); }
        px(c, X - 3, Y - 15, 6, 1, '#22211c'); px(c, X - 2, Y - 18, 4, 3, '#22211c'); px(c, X - 1, Y - 20, 2, 2, '#e0403a');
        I.spots.lamp = [X, Y - 17];
        break;
      }
      case 'seals': rock(c, x - .4, y - .3, 3, true); rock(c, x + .5, y + .2, 3); rock(c, x - .2, y + .6, 2); I.spots.seals = [[x - .4, y - .3], [x + .5, y + .2], [x - .2, y + .6]]; break;
      case 'palms': palm(c, x - .3, y - .2, 0); palm(c, x + .3, y + .3, 1); break;
      case 'sandbar': { if (sk % 2) palm(c, x, y, sk); const [sx, sy] = at(x + .3, y + .3); px(c, sx, sy - 2, 1, 3, '#f08a4b'); px(c, sx - 1, sy - 1, 3, 1, '#f08a4b'); I.spots.stars.push([sx, sy]); break; }
    }
  }
  function groundSpanSafe(c, x0, y0, x1, y1, col) { const [A, , C, D] = corners(x0, y0, x1, y1), B = P(x1, y0); for (let x = Math.round(D[0]); x < Math.round(B[0]); x++) { const t = yU(x, A, D), b = yL(x, C, D); if (b >= t) px(c, x, t, 1, b - t + 1, col); } }

  /* ---------- hooks city.js calls ---------- */
  window.isleSea = c => { for (let k = 0; k < 520; k++) { const x = h2(k, 1, 77) % WW, y = h2(k, 2, 77) % WH; px(c, x, y, 2 + h2(k, 3, 77) % 3, 1, '#4a88cc'); } };
  window.isleLand = c => {
    if (!I.list.length) generate();
    const key = ['#3b78c2', '#86c46e', '#e6d49c', '#8a6a3e', '#e0403a'].map(TX).join('|') + WW;
    if (I.key !== key || !I.layer) { drawLayer(); I.key = key; setupLife(); }
    c.drawImage(I.layer, 0, 0);
  };

  function setupLife() {
    I.clouds = Array.from({ length: 6 }, (_, k) => ({ x: (k * WW / 6 + R() * 60) % WW, y: 30 + R() * (WH - 110), s: .7 + R() * .7, v: .04 + R() * .05 }));
    I.boats = I.spots.dock ? [0, 1].map(k => ({ t: k * .5, sp: .0012 + k * .0004, a: -.6 + k * 1.2 })) : [];
    I.gullsV = I.spots.village ? Array.from({ length: 5 }, (_, k) => ({ a: k * 1.25, r: 18 + k * 4, sp: .02 + k * .004 })) : [];
    I.ship = I.ship || { th: 2.2, cool: 400 };
    I.balloon = I.spots.balloon ? { t: 0 } : null;
  }

  // Position on the pirate lane: a rounded square around the city.
  function lane(th) {
    const c = Math.cos(th), s = Math.sin(th), n = 2 / 8, rr = G / 2 + LANE;
    return [G / 2 + rr * Math.sign(c) * Math.pow(Math.abs(c), n), G / 2 + rr * Math.sign(s) * Math.pow(Math.abs(s), n)];
  }

  window.isleUpdate = () => {
    if (!I.list.length || RM) return;
    I.T++;
    const cr = I.spots.crater;
    if (cr) {
      // a lazy plume all the time; a dark ash column, lava bombs and glowing flows when it erupts
      if (I.T % (I.erupt ? 2 : 6) === 0) I.smoke.push({ x: cr[0] + (R() - .5) * 6, y: cr[1] - 1, vx: .05 + R() * .07, vy: I.erupt ? -.45 - R() * .25 : -.2 - R() * .08, l: 1, s: I.erupt ? 3 : 2, grow: 1, col: I.erupt ? (R() < .5 ? '#7a726b' : '#8f8780') : (R() < .5 ? '#b9b3aa' : '#cfcac2') });
      if (--I.eruptT <= 0 && !I.erupt) { I.erupt = 260; I.eruptT = 1800 + R() * 2400; if (window.SFX) SFX.rumble(.35); }
      if (I.erupt) {
        I.erupt--;
        const hot = Math.min(1, I.erupt / 60);
        if (I.T % 2 === 0) for (let k = 0; k < 1 + Math.round(hot * 2); k++) I.fx.push({ x: cr[0] + (R() - .5) * 8, y: cr[1], y0: cr[1], vx: (R() - .5) * 2.2, vy: -2 - R() * 2.4 * hot, l: 1, big: R() < .4, col: ['#ffb347', '#e0403a', '#ffe066'][(k + I.T) % 3] });
      }
      if (I.spots.lava && I.T % 40 === 0) I.spots.lava.forEach(pts => { const e = pts[pts.length - 1]; I.smoke.push({ x: e[0], y: e[1] - 1, vx: .03, vy: -.14, l: .7, s: 2, col: '#f4f1ea' }); });
    }
    I.fx.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.vy += .07; p.l -= .01;
      if (p.y0 != null && p.vy > 0 && p.y > p.y0 + 34) { p.l = 0; if (R() < .5) I.smoke.push({ x: p.x, y: p.y - 2, vx: .02, vy: -.12, l: .6, s: 1, col: '#ddd6cc' }); }   // lands and smokes
    });
    I.fx = I.fx.filter(p => p.l > 0);
    for (const ch of I.chimneys) if (I.T % 50 === (ch[0] % 50)) I.smoke.push({ x: ch[0], y: ch[1], vx: .06, vy: -.12, l: 1, s: 1, col: '#ece7da' });
    if (I.spots.fire && I.T % 30 === 0) I.smoke.push({ x: I.spots.fire[0], y: I.spots.fire[1] - 3, vx: .05, vy: -.14, l: 1, s: 1, col: '#ece7da' });
    I.spots.steam.forEach((p, k) => { if ((I.T + k * 13) % 22 === 0) I.smoke.push({ x: p[0] + (R() - .5) * 3, y: p[1], vx: .03, vy: -.16, l: .8, s: 2, col: '#f4f1ea' }); });
    I.spots.fires.forEach(p => { if (I.T % 26 === 0) I.smoke.push({ x: p[0], y: p[1] - 4, vx: .05, vy: -.15, l: .8, s: 1, col: '#d9d3c7' }); });
    I.smoke.forEach(s => { s.x += s.vx; s.y += s.vy; s.l -= .006; if (s.grow) { s.vy *= .995; if (s.l < .75) s.s = Math.max(s.s, 3); if (s.l < .45) s.s = 4; } else if (s.s > 1 && s.l < .6) s.s = 3; }); I.smoke = I.smoke.filter(s => s.l > 0).slice(-320);
    const sh = I.ship; sh.th += .00055; sh.cool--;
    if (sh.cool <= 0) { sh.cool = 700 + R() * 900; sh.fire = 40; }
    if (sh.fire) sh.fire--;
    I.boats && I.boats.forEach(b => b.t = (b.t + b.sp) % 1);
    I.gullsV.forEach(gu => gu.a += gu.sp);
    I.clouds.forEach(cl => { cl.x += cl.v; if (cl.x > WW + 80) { cl.x = -80; cl.y = 30 + R() * (WH - 110); } });
    if (!I.dolphin && I.seaPts.length && I.T % 700 === 350) I.dolphin = { p: I.seaPts[Math.floor(R() * I.seaPts.length)], f: 0 };
    if (I.dolphin && ++I.dolphin.f > 150) I.dolphin = null;
    if (I.balloon) I.balloon.t = (I.balloon.t + 1) % 3000;
  };

  /* ---------- per-frame drawing ---------- */
  function drawShip(c) {
    const sh = I.ship; if (!sh) return;
    const [lx, ly] = lane(sh.th), [nx] = lane(sh.th + .01), [x, y] = P(lx, ly), x2 = P(nx, lane(sh.th + .01)[1])[0];
    const ux = Math.sign(x2 - x) || 1, X = Math.round(x), Y = Math.round(y), bob = (I.T >> 5) % 2;
    for (let j = 1; j <= 8; j++) if ((j + (I.T >> 3)) % 2) al(c, qa(1 - j / 9), () => { px(c, X - ux * (9 + j * 2), Y + 1 + (j % 2), 1, 1, '#e6f1fb'); px(c, X - ux * (9 + j * 2), Y - 1 - (j % 2), 1, 1, '#e6f1fb'); });
    // hull: dark wood with a gold stripe, a raised stern and a bowsprit
    for (let i = -8; i <= 8; i++) { const h = Math.abs(i) > 6 ? 2 : 4; px(c, X + i, Y - h + bob, 1, h, '#3e2615'); px(c, X + i, Y - h + bob, 1, 1, '#5a3a22'); if (h > 2) px(c, X + i, Y - 2 + bob, 1, 1, '#c49f4f'); }
    px(c, X - ux * 9, Y - 7 + bob, 4, 3, '#3e2615'); px(c, X - ux * 9, Y - 7 + bob, 4, 1, '#c49f4f');
    for (let k = 0; k < 5; k++) px(c, X + ux * (8 + k), Y - 3 - (k >> 1) + bob, 1, 1, '#2b1d12');
    for (let i = -5; i <= 5; i += 3) px(c, X + i, Y - 3 + bob, 1, 1, '#1a120b'); // gun ports
    [[-3, 15, 6], [3, 12, 5]].forEach(([dx, h, w]) => {
      const mx = X + dx * ux; px(c, mx, Y - h - 3 + bob, 1, h, '#2b1d12');
      for (let k = 0; k < h - 5; k++) { const bw = w - (k < 2 ? 1 : 0) + (k > 3 && k < h - 7 ? 1 : 0); px(c, mx - bw, Y - h + k + bob, bw * 2 + 1, 1, k % 4 === 3 ? '#2a2a2a' : '#1c1c1c'); }
      px(c, mx - w, Y - h - 1 + bob, w * 2 + 1, 1, '#2b1d12');
    });
    const skx = X - 3 * ux, sky = Y - 11 + bob; px(c, skx - 1, sky, 3, 2, '#f8f2dc'); px(c, skx, sky + 2, 1, 1, '#f8f2dc'); px(c, skx - 2, sky + 3, 1, 1, '#f8f2dc'); px(c, skx + 2, sky + 3, 1, 1, '#f8f2dc');
    const wave = (I.T >> 3) % 2; px(c, X - 3 * ux + (ux > 0 ? 1 : -3), Y - 19 + wave + bob, 3, 2, '#e0403a');
    if (sh.fire) {
      const f = 40 - sh.fire, sx = X + ux * 2, sy = Y + 3;
      al(c, qa(1 - f / 40), () => { px(c, sx - 2 - f / 6, sy - 2 - f / 8, 4 + f / 4, 3, '#ece7da'); });
      if (f < 4) px(c, sx - 1, sy - 3, 2, 2, '#ffb347');
      if (f > 10 && f < 30) { const k = f - 10; px(c, sx - 1, sy + 6 + Math.round(k / 3), 1, Math.max(1, 6 - Math.abs(10 - k) / 2), '#e6f1fb'); }
    }
    sh.pos = [X, Y];
  }
  const gull = (c, x, y, up, col) => { px(c, x, y + up, 1, 1, col); px(c, x + 1, y + 1 - up, 1, 1, col); px(c, x + 2, y + up, 1, 1, col); };
  function drawVillageLife(c) {
    const d = I.spots.dock; if (d && I.boats) I.boats.forEach(b => {
      const k = b.t < .5 ? b.t * 2 : 2 - b.t * 2, dist = k * 3.2, [x, y] = P(d[0] + dist * Math.cos(b.a) + .2, d[1] + dist * Math.sin(b.a)).map(Math.round), s = b.t < .5 ? 1 : -1;
      for (let i = -2; i <= 2; i++) px(c, x + i, y - 1, 1, 2, '#f4f0d8'); px(c, x - 2, y + 1, 5, 1, '#2b4f7c'); px(c, x + s, y - 3, 1, 2, '#2c6f86');
      if (b.t > .45 && b.t < .55) px(c, x + 3 * s, y - 2, 1, 3, '#8a8e98');
    });
    const v = I.spots.village; if (v) I.gullsV.forEach(gu => gull(c, Math.round(v[0] + Math.cos(gu.a) * gu.r), Math.round(v[1] + Math.sin(gu.a) * gu.r * .4), (I.T >> 3) % 2, '#f8f2dc'));
    I.spots.gulls.forEach(([gx, gy], k) => { for (let n = 0; n < 3; n++) { const a = I.T * (.018 + n * .004) + n * 2 + k; gull(c, Math.round(gx + Math.cos(a) * (10 + n * 4)), Math.round(gy + Math.sin(a) * (4 + n)), ((I.T >> 3) + n) % 2, '#f8f2dc'); } });
    I.spots.parrots.forEach(p => { const cols = ['#e0403a', '#4f9e3e', '#f2c94c', '#4f78b0']; for (let n = 0; n < 4; n++) { const a = I.T * (.025 + n * .006) + n * 1.6; gull(c, Math.round(p.x + Math.cos(a) * (p.r + n * 3)), Math.round(p.y + Math.sin(a * 1.3) * 6), ((I.T >> 2) + n) % 2, cols[n]); } });
  }
  function drawSpots(c) {
    const s = I.spots;
    if (s.mill) { const a = I.T * .035, [mx, my] = s.mill; for (let k = 0; k < 4; k++) { const an = a + k * Math.PI / 2; for (let d = 1; d < 11; d++) px(c, Math.round(mx + Math.cos(an) * d), Math.round(my + Math.sin(an) * d * .9), d > 3 ? 2 : 1, 1, d > 3 ? '#f8f2dc' : '#6b4a2b'); } px(c, mx - 1, my - 1, 2, 2, '#4d3820'); }
    if (s.crater) {
      const [cx, cy] = s.crater, cw = s.craterW || 6, hot = I.erupt ? 1 : 0, pulse = (Math.sin(I.T * .05) + 1) / 2;
      al(c, .16 + pulse * .1 + hot * .2, () => { for (let k = 0; k < 3; k++) px(c, cx - cw - 4 + k * 2, cy - 5 - k * 3 - hot * 4, (cw + 4 - k * 2) * 2 + 1, 4, '#ffb347'); });   // glow on the plume
      for (let dx = -cw + 2; dx < cw - 1; dx++) {                       // the lava lake bubbles
        const k = h2(dx, I.T >> 3, 21) % 7;
        px(c, cx + dx, cy + 2, 1, 1, k === 0 ? '#ffe066' : k < 3 ? '#ffb347' : '#e0403a');
      }
      if (h2(I.T >> 4, 3, 5) % 3 === 0) px(c, cx + (h2(I.T >> 4, 1, 2) % (cw * 2 - 3)) - cw + 2, cy + 1, 1, 1, '#ffe066');
      if (hot) { px(c, cx - cw + 1, cy, cw * 2 - 1, 2, '#ffb347'); px(c, cx - 3, cy - 1, 7, 1, '#ffe066'); }
      (s.lava || []).forEach((pts, n) => pts.forEach(([x, y], i) => {          // hot lava creeping down each channel
        const k = ((i - (I.T >> 2) - n * 5) % 9 + 9) % 9;
        if (hot && i < pts.length * Math.min(1, (260 - I.erupt) / 120 + .2)) px(c, x, y, 1, 1, k < 3 ? '#ffe066' : '#ffb347');
        else if (k === 0 && i < pts.length * .85) px(c, x, y, 1, 1, '#ffb347');
      }));
    }
    if (s.flag) { const [fx, fy] = s.flag, w = (I.T >> 3) % 3; px(c, fx, fy, 5, 1, '#c2362b'); px(c, fx, fy + 1, 5 - (w === 1 ? 1 : 0), 1, '#e0403a'); px(c, fx, fy + 2, 4 + (w === 2 ? 1 : 0), 1, '#c2362b'); }
    if (s.mast && (I.T >> 4) % 4 === 0) px(c, s.mast[0] - 1, s.mast[1] - 1, 3, 3, '#e0403a');
    if (s.lamp) { const on = (I.T >> 5) % 2; px(c, s.lamp[0] - 1, s.lamp[1] - 1, 2, 2, on ? '#ffe066' : '#8a6a3e'); if (on) al(c, .3, () => { const a = I.T * .02; for (let d = 3; d < 26; d++) px(c, Math.round(s.lamp[0] + Math.cos(a) * d), Math.round(s.lamp[1] + Math.sin(a) * d * .45), 1, 1, '#fff3b0'); }); }
    const flame = (p, big) => { const f = (I.T >> 2) % 3; px(c, p[0] - 1, p[1] - 2, 3, 2, '#e0403a'); px(c, p[0] - 1 + (f === 1 ? 1 : 0), p[1] - 3 - (f === 2 ? 1 : 0), 1 + (f === 0 ? 1 : 0), 2, '#ffb347'); px(c, p[0], p[1] - 4 - f % 2 - (big ? 1 : 0), 1, 1, '#ffe066'); };
    if (s.fire) flame(s.fire); s.fires.forEach(p => flame(p, true));
    if (s.chest && (I.T >> 4) % 5 === 0) { px(c, s.chest[0] + 2, s.chest[1] - 2, 1, 3, '#fff8e0'); px(c, s.chest[0] + 1, s.chest[1] - 1, 3, 1, '#fff8e0'); }
    s.stars.forEach(([sx, sy], k) => { if (((I.T >> 4) + k) % 6 === 0) px(c, sx + 2, sy - 3, 1, 1, '#fff8e0'); });
    s.hooks.forEach(([hx, hy]) => { const d = 6 + Math.round((Math.sin(I.T * .015) + 1) * 6); px(c, hx, hy, 1, d, '#22211c'); px(c, hx - 1, hy + d, 3, 1, '#22211c'); if (Math.sin(I.T * .015) > 0) { px(c, hx - 2, hy + d + 1, 5, 3, '#4f78b0'); px(c, hx - 2, hy + d + 1, 5, 1, '#6b8fc4'); } });
    s.sheep.forEach((sp, k) => { const t = I.T * .004 + sp.ph, [x, y] = at(sp.cx + Math.sin(t) * .35, sp.cy + Math.cos(t * .7) * .3), hop = ((I.T >> 4) + k) % 9 === 0 ? 1 : 0; px(c, x - 2, y - 3 - hop, 4, 2, '#f8f6ef'); px(c, x - 1, y - 4 - hop, 2, 1, '#ffffff'); px(c, x + (Math.cos(t) > 0 ? 2 : -3), y - 3 - hop, 1, 1, '#3a3a3a'); px(c, x - 1, y - 1, 1, 1, '#3a3a3a'); px(c, x + 1, y - 1, 1, 1, '#3a3a3a'); });
    if (s.falls) { const f = s.falls; for (let yy = f.top; yy < f.bot; yy++) { const k = (yy + (I.T >> 1)) % 4; px(c, f.x, yy, 3, 1, k === 0 ? '#f8fbff' : k === 2 ? '#a9cdee' : '#cfe6fb'); } al(c, .6, () => { const k = (I.T >> 3) % 3; px(c, f.x - 2 - k, f.bot + 1, 7 + k * 2, 1, '#f8fbff'); }); }
    if (s.seals) s.seals.forEach(([sx2, sy2], k) => { const [x, y] = at(sx2, sy2), up = ((I.T >> 5) + k) % 4 === 0 ? 1 : 0; px(c, x - 3, y - 6 - up, 6, 2, '#5c5650'); px(c, x - 4, y - 5 - up, 1, 1, '#5c5650'); px(c, x + 2, y - 7 - up, 2, 2, '#6f6a62'); px(c, x + 3, y - 7 - up, 1, 1, '#22211c'); });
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
    for (let k = 0; k < 11; k++) { const w = Math.round(Math.sqrt(Math.max(0, 30 - (k - 5) ** 2))); for (let i = -w; i < w; i++) px(c, x + i, y - 14 + k, 1, 1, cols[Math.min(4, Math.floor((i + w) / Math.max(1, (2 * w) / 5)))]); }
    px(c, x - 3, y - 3, 1, 3, '#6b4a2b'); px(c, x + 2, y - 3, 1, 3, '#6b4a2b'); px(c, x - 2, y, 4, 3, '#9a7444');
  }
  function drawClouds(c, shadow) {
    I.clouds.forEach(cl => {
      const x = Math.round(cl.x), y = Math.round(cl.y + (shadow ? 54 : 0)), s = cl.s;
      const blob = (col, dy) => { for (let k = 0; k < 4; k++) { const bx = x + Math.round((k - 1.5) * 9 * s), r = Math.round((k === 1 || k === 2 ? 7 : 5) * s); for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j) * 1.6); px(c, bx - w, y + dy + Math.round(j * .55), w * 2, 1, col); } } };
      if (shadow) al(c, .12, () => blob('#0d2a4a', 0));
      else { al(c, .55, () => blob('#dde8f2', 2)); al(c, .7, () => blob('#f8fbff', 0)); }
    });
  }
  window.isleDraw = c => {
    if (!I.list.length) return;
    const fr = Math.floor(I.T / 20);
    for (let k = 0; k < 50 && I.seaPts.length; k++) { const p = I.seaPts[h2(k, fr, 9) % I.seaPts.length]; px(c, p[0] - 2 + h2(k, fr, 5) % 5, p[1], 1, 1, '#e6f1fb'); }
    if (!RM) drawClouds(c, true);
    drawSpots(c); drawVillageLife(c); drawShip(c); drawBalloon(c, false);
    I.smoke.forEach(s => al(c, qa(s.l) * .85, () => px(c, Math.round(s.x), Math.round(s.y), s.s, s.s, s.col)));
    I.fx.forEach(p => { const z = p.big ? 2 : p.l > .5 ? 2 : 1; px(c, Math.round(p.x), Math.round(p.y), z, z, p.col); if (p.big) al(c, .5, () => px(c, Math.round(p.x - p.vx * 2), Math.round(p.y - p.vy * 2), 1, 1, '#e0403a')); });
  };
  window.isleTop = c => { if (!I.list.length) return; drawBalloon(c, true); if (!RM) drawClouds(c, false); };

  /* ---------- hover and clicks ---------- */
  const toTile = (wx, wy) => [((wx - OX) / 8 + (wy - OY) / 4) / 2, ((wy - OY) / 4 - (wx - OX) / 8) / 2];
  const onShip = (wx, wy) => { const sh = I.ship && I.ship.pos; return sh && Math.abs(wx - sh[0]) < 10 && wy > sh[1] - 20 && wy < sh[1] + 3; };
  const onVolcano = (wx, wy) => { const cr = I.spots.crater; return cr && Math.abs(wx - cr[0]) < 26 && wy > cr[1] - 2 && wy < cr[1] + 46; };
  const baseHover = window.lifeHover;
  window.lifeHover = (wx, wy) => {
    const r = baseHover && baseHover(wx, wy); if (r) return r;
    if (onShip(wx, wy)) return '<div class="t1">The Saltbeard</div><div class="t2">A pirate ship. It sails the lane between the islands. Click it.</div>';
    const o = (onVolcano(wx, wy) && I.spots.volcano) || isleAt(...toTile(wx, wy));
    return o ? '<div class="t1">' + esc(o.name) + '</div><div class="t2">' + esc(o.desc) + '</div>' : null;
  };
  const baseClick = window.lifePlaneClick;
  window.lifePlaneClick = (wx, wy) => {
    if (onShip(wx, wy)) { I.ship.fire = 40; if (window.SFX) SFX.cannon(); toast('Arr! Yer files be safe with us.'); return true; }
    if (onVolcano(wx, wy) && !I.erupt && !RM) { I.erupt = 260; if (window.SFX) SFX.rumble(1); toast('You poked the volcano. It noticed.'); return true; }
    return baseClick ? baseClick(wx, wy) : false;
  };
})();
