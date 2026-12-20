'use strict';
/* Disk City: bombing mode. Pure play: nothing here touches a file, and the city is never a target.
   Turn it on with BATTLE (or B). Enemy targets float in the sea around the city. Click targets to pick them,
   or click open water to aim there, then press DROP BOMB HERE: the plane flies the run.
   Each plane has its own bomb, look and sound. Loaded after qol.js. */
(function () {
  const RMB = matchMedia('(prefers-reduced-motion: reduce)').matches || SET.motion === 'reduced';
  const rnd = Math.random;
  const B = window.BATTLE = { on: false, targets: [], picks: [], runs: [], fx: [], bombs: [], score: 0, wave: 0, busy: null, cool: 0, nextWave: 0 };

  /* ---------- the five bombs, one per plane ---------- */
  const WEAPON = {
    biplane: { name: 'Hand bombs', hint: 'Two small bombs, tossed over the side' },
    fighter: { name: 'Dive strafe', hint: 'A gun run, then one bomb' },
    airliner: { name: 'Cluster carpet', hint: 'Eight bomblets in a wide spread' },
    jumbo: { name: 'Parachute mega-bomb', hint: 'Slow to fall, huge blast' },
    stealth: { name: 'Laser-guided strike', hint: 'Paints the target, never misses' },
  };
  const weapon = () => WEAPON[SET.craft] ? SET.craft : 'biplane';

  /* ---------- enemy targets ---------- */
  const KINDS = {
    patrol: { name: 'Patrol boat', hp: 1, pts: 100, r: 7, speed: .25 },
    sub: { name: 'Submarine', hp: 1, pts: 150, r: 7, speed: .18 },
    freighter: { name: 'Convoy freighter', hp: 1, pts: 60, r: 6, speed: .2 },
    fort: { name: 'Sea fort', hp: 2, pts: 250, r: 9, speed: 0 },
    zeppelin: { name: 'Zeppelin', hp: 1, pts: 200, r: 9, speed: .15 },
    rig: { name: 'Oil rig', hp: 2, pts: 180, r: 8, speed: 0 },
    gunboat: { name: 'Gunboat', hp: 1, pts: 120, r: 7, speed: .3 },
    kraken: { name: 'Kraken', hp: 3, pts: 500, r: 10, speed: .1 },
  };
  // a point of open water, away from the city's edge
  function seaPoint() {
    const pts = (window.ISL && ISL.seaPts) || [];
    const cityC = P(G / 2, G / 2);
    for (let i = 0; i < 60; i++) {
      let p;
      if (pts.length) p = pts[Math.floor(rnd() * pts.length)];
      else { const a = rnd() * Math.PI * 2, d = 0.62 + rnd() * .25; p = [cityC[0] + Math.cos(a) * WW / 2 * d, cityC[1] + Math.sin(a) * WH / 2 * d]; }
      if (p[0] < 30 || p[0] > WW - 30 || p[1] < 40 || p[1] > WH - 20) continue;
      if (hit(p[0], p[1])) continue; // never on the city
      if (B.targets.some(t => Math.hypot(t.x - p[0], t.y - p[1]) < 30)) continue;
      return [p[0], p[1]];
    }
    return null;
  }
  function spawn(kind) {
    const p = seaPoint(); if (!p) return;
    const k = KINDS[kind], a = rnd() * Math.PI * 2;
    const t = { kind, x: p[0], y: p[1], ox: p[0], oy: p[1], hp: k.hp, a, t: rnd() * 100, dir: Math.cos(a) >= 0 ? 1 : -1, sink: 0, hitT: 0 };
    B.targets.push(t);
    if (kind === 'freighter') for (let i = 1; i < 3; i++) B.targets.push(Object.assign({}, t, { x: p[0] - Math.cos(a) * 14 * i, y: p[1] - Math.sin(a) * 7 * i, ox: p[0] - Math.cos(a) * 14 * i, oy: p[1] - Math.sin(a) * 7 * i, t: t.t - i * 6 }));
  }
  function newWave() {
    B.wave++;
    const pool = ['patrol', 'patrol', 'sub', 'freighter', 'fort', 'zeppelin', 'rig', 'gunboat'];
    const n = Math.min(4 + B.wave, 9);
    for (let i = 0; i < n; i++) spawn(pool[Math.floor(rnd() * pool.length)]);
    if (B.wave >= 2 && rnd() < .55) spawn('kraken');
    hud(); if (B.wave > 1) toast('Wave ' + B.wave + ' is on the horizon.');
  }

  /* ---------- turning it on and off ---------- */
  function setOn(on) {
    B.on = on; B.picks = []; B.runs = []; B.busy = null;
    if (on) { B.targets = []; B.score = 0; B.wave = 0; newWave(); toast('Bombing mode: click targets (or open water), then DROP BOMB HERE. Nothing on your disk is touched.'); }
    else { B.targets = []; B.fx = []; B.bombs = []; toast('Bombing mode off. Final score ' + B.score + '.'); }
    $('battleBtn').classList.toggle('on', on); $('battleBtn').setAttribute('aria-pressed', on);
    hud();
  }
  window.battleToggle = () => setOn(!B.on);
  const pw = document.querySelector('.plane-w');
  (pw || $('custBtn')).insertAdjacentHTML(pw ? 'afterend' : 'beforebegin', '<button class="pbtn cbtn" id="battleBtn" aria-pressed="false" title="Bombing mode: pick targets in the sea and let the plane bomb them  (B)" aria-label="Bombing mode">✸<span class="bl"> BATTLE</span></button>');
  $('battleBtn').onclick = () => setOn(!B.on);
  $('map').insertAdjacentHTML('beforeend', '<div class="bhud" id="bhud" hidden></div>');
  function hud() {
    const el = $('bhud'); el.hidden = !B.on; if (!B.on) return;
    const w = WEAPON[weapon()], live = B.targets.filter(t => !t.sink).length, n = B.picks.length;
    el.innerHTML = '<div class="bh-top"><b>WAVE ' + B.wave + '</b><span>SCORE ' + B.score + '</span><span>' + live + ' left</span></div>' +
      '<div class="bh-w">' + esc(w.name) + ' <small>' + esc(w.hint) + '</small></div>' +
      '<div class="bh-a"><button class="pbtn primary" id="bhDrop"' + (n && !B.busy ? '' : ' disabled') + '>DROP BOMB HERE' + (n ? ' (' + n + ')' : '') + '</button>' +
      '<button class="pbtn" id="bhClear"' + (n && !B.busy ? '' : ' disabled') + '>CLEAR</button><button class="pbtn" id="bhEnd">END</button></div>' +
      '<div class="bh-n">' + (B.busy ? 'Bombing run in progress…' : n ? 'Pick more, or drop.' : 'Click a target, or open water to aim.') + '</div>';
    $('bhDrop').onclick = drop; $('bhClear').onclick = () => { B.picks = []; hud(); }; $('bhEnd').onclick = () => setOn(false);
  }

  /* ---------- picking ---------- */
  const tAt = (wx, wy) => B.targets.filter(t => !t.sink).find(t => { const k = KINDS[t.kind], ty = t.kind === 'zeppelin' ? t.y - 24 : t.y; return Math.hypot(wx - t.x, (wy - ty) * 1.6) < k.r + 5 || Math.hypot(wx - t.x, (wy - t.y) * 1.6) < k.r + 3; });
  const baseClick = window.lifePlaneClick;
  window.lifePlaneClick = (wx, wy) => {
    if (!B.on) return baseClick ? baseClick(wx, wy) : false;
    const t = tAt(wx, wy);
    if (t) {
      const i = B.picks.findIndex(p => p.t === t);
      if (i >= 0) B.picks.splice(i, 1); else B.picks.push({ t });
      if (window.SFX) SFX.tick(); hud(); return true;
    }
    if (hit(wx, wy)) return false; // a building: normal selection, never a target
    if (B.picks.length < 12) { B.picks.push({ x: wx, y: wy }); if (window.SFX) SFX.tick(); hud(); }
    return true;
  };
  const baseHover = window.lifeHover;
  window.lifeHover = (wx, wy) => {
    if (B.on) { const t = tAt(wx, wy); if (t) { const k = KINDS[t.kind]; return '<div class="t1">' + k.name + ' · ' + k.pts + ' pts</div><div class="t2">' + (t.hp > 1 ? t.hp + ' hits to sink · ' : '') + (B.picks.some(p => p.t === t) ? 'Picked. Click again to drop it.' : 'Click to pick it as a target.') + '</div>'; } }
    return baseHover ? baseHover(wx, wy) : null;
  };
  document.addEventListener('keydown', e => {
    if (/input|textarea|select/i.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal,.cust,.tour')) return;
    if (e.key === 'b' || e.key === 'B') { e.preventDefault(); setOn(!B.on); }
    else if (B.on && e.key === 'Enter' && B.picks.length && !B.busy && e.target === document.body) { e.preventDefault(); drop(); }
  });

  /* ---------- the run ---------- */
  const aim = p => p.t ? [p.t.x, p.t.y] : [p.x, p.y];
  function drop() {
    if (!B.picks.length || B.busy) return;
    // nearest first from where the plane is
    let from = [pl.x, pl.y]; const left = B.picks.slice(), order = [];
    while (left.length) { left.sort((a, b) => Math.hypot(aim(a)[0] - from[0], aim(a)[1] - from[1]) - Math.hypot(aim(b)[0] - from[0], aim(b)[1] - from[1])); const p = left.shift(); order.push(p); from = aim(p); }
    B.runs = order; B.picks = []; B.busy = { w: weapon(), stage: 'fly', wait: 0 }; S.follow = true;
    toast(WEAPON[B.busy.w].name + ': ' + order.length + (order.length === 1 ? ' target.' : ' targets.')); hud(); next();
  }
  function next() {
    const p = B.runs[0]; if (!p) { B.busy = null; S.follow = false; hud(); return; }
    if (p.t && p.t.sink) { B.runs.shift(); return next(); }
    const [x, y] = aim(p); pl.fly = true; pl.tx = x; pl.ty = y; B.busy.stage = 'fly'; B.busy.wait = 0;
  }
  function stepRun() {
    const r = B.busy; if (!r) return;
    const p = B.runs[0]; if (!p) { next(); return; }
    if (r.stage === 'fly') {
      if (p.t && !p.t.sink) { pl.tx = p.t.x; pl.ty = p.t.y; } // follow a moving target
      if (!pl.fly || ++r.wait > 600) { r.stage = 'cool'; r.wait = 0; release(r.w, aim(p), p.t); }
    } else if (++r.wait > (r.w === 'jumbo' ? 150 : r.w === 'stealth' ? 70 : 55)) { B.runs.shift(); next(); }
  }
  const S_ = k => window.SFX && SFX[k];
  function release(w, [x, y], tgt) {
    const top = y - ALT + 4;
    if (S_('drop_' + w)) SFX['drop_' + w]();
    if (w === 'biplane') { [0, 12].forEach((d, i) => B.bombs.push({ x: x + (i ? 5 : -4), y: top, gy: y + (i ? 2 : -1), vy: .3, delay: d, kind: 'hand', r: 12, dmg: 1 })); }
    else if (w === 'fighter') {
      const a = Math.atan2(pl.vy, pl.vx);
      for (let i = 0; i < 7; i++) B.bombs.push({ x: x - Math.cos(a) * (34 - i * 5), y: y - Math.sin(a) * (34 - i * 5) - 1, gy: y - Math.sin(a) * (34 - i * 5), vy: 99, delay: i * 3, kind: 'bullet', r: 5, dmg: .5 });
      B.bombs.push({ x, y: top, gy: y, vy: .6, delay: 18, kind: 'bomb', r: 14, dmg: 1 });
    }
    else if (w === 'airliner') { for (let i = 0; i < 8; i++) B.bombs.push({ x: x - 22 + i * 6 + (rnd() - .5) * 4, y: top - rnd() * 4, gy: y + (rnd() - .5) * 10, vy: .25, delay: i * 3, kind: 'bomblet', r: 9, dmg: 1 }); }
    else if (w === 'jumbo') { B.bombs.push({ x, y: top, gy: y, vy: .22, fixed: true, delay: 0, kind: 'mega', r: 30, dmg: 3 }); }
    else { // stealth: paint the target with a laser, then a fast missile
      B.fx.push({ k: 'laser', t: tgt, x, y, l: 40 });
      B.bombs.push({ x: pl.x, y: pl.y - ALT, sx: pl.x, sy: pl.y - ALT, tx: x, ty: y, gy: y, vy: 0, delay: 34, kind: 'missile', f: 0, r: 12, dmg: 2, tgt });
    }
  }
  function blast(x, y, r, dmg, kind) {
    let hitAny = false;
    B.targets.forEach(t => {
      if (t.sink) return;
      if (Math.hypot(t.x - x, (t.y - y) * 1.5) > r + KINDS[t.kind].r) return;
      hitAny = true; t.hp -= dmg; t.hitT = 16;
      if (t.hp <= 0) { t.sink = 1; B.score += KINDS[t.kind].pts; B.fx.push({ k: 'sinkpop', x: t.x, y: t.y, l: 1 }); if (S_('sink')) setTimeout(() => SFX.sink(), 260); toast('Sunk the ' + KINDS[t.kind].name.toLowerCase() + '! +' + KINDS[t.kind].pts); }
    });
    const big = kind === 'mega';
    B.fx.push({ k: 'boom', x, y, f: 0, r, big, dur: big ? 70 : kind === 'bullet' ? 10 : 30 });
    B.fx.push({ k: 'splash', x, y, f: 0, h: big ? 26 : kind === 'bullet' ? 5 : 12 });
    if (big) B.fx.push({ k: 'ring', x, y, rr: 2, max: 60 });
    if (kind !== 'bullet' && S_('hit_' + weapon())) SFX['hit_' + weapon()](hitAny);
    else if (kind === 'bullet' && S_('splash')) SFX.splash();
    if (!RMB && big && window.LIFE) { /* a gentle shake comes from life.js when it is enabled */ }
    for (let i = 0; i < (big ? 30 : kind === 'bullet' ? 2 : 9); i++) { const a = rnd() * Math.PI * 2, s = .4 + rnd() * (big ? 2 : 1.2); B.fx.push({ k: 'bit', x, y: y - 2, vx: Math.cos(a) * s, vy: -1 - rnd() * (big ? 2.4 : 1.4), gy: y + Math.sin(a) * s * 4, col: hitAny ? (i % 3 ? '#5a5650' : '#ffb347') : '#e6f1fb', l: 1 }); }
    hud();
  }

  /* ---------- every frame (called from the city's draw) ---------- */
  function step() {
    if (!B.on) return;
    B.targets.forEach(t => {
      t.t++; const k = KINDS[t.kind];
      if (t.sink) { t.sink += .012; return; }
      if (k.speed) { // patrol back and forth along a short lane
        const s = Math.sin(t.t * k.speed * .02) * 26; t.x = t.ox + Math.cos(t.a) * s; t.y = t.oy + Math.sin(t.a) * s * .5;
        t.dir = Math.cos(t.t * k.speed * .02) * Math.cos(t.a) >= 0 ? 1 : -1;
      }
      if (t.hitT) t.hitT--;
      if (t.kind === 'gunboat' && t.t % 90 === 0) B.fx.push({ k: 'flak', x: t.x + rnd() * 30 - 15, y: t.y - 30 - rnd() * 20, l: 1 });
    });
    B.targets = B.targets.filter(t => t.sink < 1.2);
    if (!B.targets.some(t => !t.sink) && !B.nextWave) B.nextWave = 150;
    if (B.nextWave && --B.nextWave === 0) newWave();
    B.bombs.forEach(b => {
      if (b.delay > 0) { b.delay--; return; }
      if (b.kind === 'bullet') { b.done = true; blast(b.x, b.gy, b.r, b.dmg, 'bullet'); return; }
      if (b.kind === 'missile') { b.f = Math.min(1, b.f + .14); b.x = b.sx + (b.tx - b.sx) * b.f; b.y = b.sy + (b.ty - b.sy) * b.f; if (b.tgt && !b.tgt.sink) { b.tx = b.tgt.x; b.ty = b.tgt.y; } if (b.f >= 1) { b.done = true; blast(b.tx, b.ty, b.r, b.dmg, 'missile'); } return; }
      if (b.fixed) b.y += b.vy; else { b.vy += .1; b.y += b.vy; }
      if (b.y >= b.gy) { b.done = true; blast(b.x, b.gy, b.r, b.dmg, b.kind); }
    });
    B.bombs = B.bombs.filter(b => !b.done);
    B.fx.forEach(f => {
      if (f.k === 'boom' || f.k === 'splash') f.f++;
      else if (f.k === 'ring') f.rr += 1.6;
      else if (f.k === 'bit') { f.x += f.vx; f.y += f.vy; f.vy += .1; if (f.y > f.gy) f.l = 0; else f.l -= .02; }
      else if (f.k === 'laser') f.l--;
      else { f.l -= .02; f.y -= .2; }
    });
    B.fx = B.fx.filter(f => (f.k === 'boom' ? f.f < f.dur : f.k === 'splash' ? f.f < 28 : f.k === 'ring' ? f.rr < f.max : f.l > 0));
    stepRun();
  }

  /* ---------- pixel art ---------- */
  let c;
  const R = (x, y, w, h, col) => px(c, Math.round(x), Math.round(y), w, h, col);
  function ship(x, y, d, len, hull, deck, cabin) {
    for (let i = 0; i < len; i++) { const taper = (d > 0 ? i : len - 1 - i) > len - 4 ? 1 : 0; R(x - len / 2 + i, y - 2 + taper, 1, 3 - taper, hull); }
    R(x - len / 2 + 1, y - 3, len - 3, 1, deck);
    R(x - 3 - d * 2, y - 6, 5, 3, cabin); R(x - 2 - d * 2, y - 5, 3, 1, '#7fd3e6');
    R(x - len / 2 - 2, y + 1, len + 4, 1, '#e6f1fb'); // wake
  }
  const DRAW = {
    patrol: t => { ship(t.x, t.y, t.dir, 14, '#4c5568', '#8a95ad', '#c9ccd4'); R(t.x + t.dir * 4, t.y - 5, 1, 2, '#22211c'); },
    gunboat: t => { ship(t.x, t.y, t.dir, 16, '#5a6a4a', '#8f9c78', '#c4c9b0'); R(t.x + t.dir * 3, t.y - 5, 5 * t.dir || 5, 1, '#22211c'); R(t.x - t.dir * 5, t.y - 8, 1, 3, '#22211c'); },
    freighter: t => { ship(t.x, t.y, t.dir, 15, '#8c3b2b', '#b5653f', '#ece7d2'); R(t.x - 3, t.y - 6, 3, 3, '#e0a33a'); R(t.x + 1, t.y - 6, 3, 3, '#3d7bb8'); },
    sub: t => {
      const up = Math.sin(t.t * .02) > -.3;
      if (up) { R(t.x - 8, t.y - 1, 16, 2, '#2d3445'); R(t.x - 6, t.y - 2, 12, 1, '#4c5568'); R(t.x - 1, t.y - 5, 4, 3, '#2d3445'); R(t.x, t.y - 7, 1, 2, '#4c5568'); }
      else { R(t.x, t.y - 4, 1, 3, '#4c5568'); R(t.x - 2, t.y, 5, 1, '#e6f1fb'); }
    },
    fort: t => {
      R(t.x - 9, t.y - 3, 18, 4, '#8a8e98'); R(t.x - 8, t.y - 9, 16, 6, '#a9acb4'); R(t.x - 8, t.y - 10, 2, 1, '#a9acb4'); R(t.x - 2, t.y - 10, 2, 1, '#a9acb4'); R(t.x + 4, t.y - 10, 2, 1, '#a9acb4');
      R(t.x - 1, t.y - 7, 2, 3, '#22211c'); R(t.x - 10, t.y + 1, 20, 1, '#e6f1fb'); R(t.x + 5, t.y - 16, 1, 6, '#22211c'); R(t.x + 6, t.y - 16, 4, 2, '#e0403a');
    },
    rig: t => {
      R(t.x - 7, t.y - 2, 1, 4, '#22211c'); R(t.x + 6, t.y - 2, 1, 4, '#22211c'); R(t.x - 8, t.y - 4, 16, 2, '#6b6f78'); R(t.x - 6, t.y - 9, 6, 5, '#c46446'); R(t.x + 2, t.y - 14, 2, 10, '#8a8e98');
      if ((t.t >> 3) % 2) R(t.x + 2, t.y - 17, 2, 3, '#ffb347'); else R(t.x + 1, t.y - 16, 4, 2, '#ffe066');
    },
    zeppelin: t => {
      const y = t.y - 24 + Math.sin(t.t * .03) * 1.5;
      c.globalAlpha = .25; R(t.x - 9, t.y - 1, 18, 2, '#22211c'); c.globalAlpha = 1; // shadow on the water
      R(t.x - 10, y - 2, 20, 5, '#b9a98a'); R(t.x - 8, y - 3, 16, 1, '#d8cbb0'); R(t.x - 8, y + 3, 16, 1, '#8f8266'); R(t.x - 12 * t.dir, y - 3, 2, 7, '#8f8266');
      R(t.x - 3, y + 4, 6, 2, '#5a5650');
    },
    kraken: t => {
      for (let i = 0; i < 5; i++) {
        const bx = t.x - 12 + i * 6, ph = Math.sin(t.t * .08 + i);
        for (let j = 0; j < 7; j++) R(bx + Math.round(Math.sin(t.t * .06 + i + j * .5) * 2), t.y - 2 - j * 2 + ph, 2, 2, j > 4 ? '#c46ab0' : '#8f3f86');
      }
      R(t.x - 5, t.y - 4, 10, 4, '#8f3f86'); R(t.x - 3, t.y - 3, 1, 1, '#ffe066'); R(t.x + 2, t.y - 3, 1, 1, '#ffe066');
      R(t.x - 14, t.y + 1, 28, 1, '#e6f1fb');
    },
  };
  function drawTarget(t) {
    if (t.sink) { c.save(); c.beginPath(); c.rect(t.x - 30, t.y - 60, 60, 61); c.clip(); c.translate(0, Math.round(t.sink * 10)); c.globalAlpha = Math.max(0, 1 - t.sink * .7); DRAW[t.kind](t); c.restore(); c.globalAlpha = 1; if ((t.t >> 2) % 2) R(t.x - 2 + (t.t % 5), t.y - 1, 1, 1, '#e6f1fb'); return; }
    if (t.hitT && (t.hitT >> 1) % 2) c.globalAlpha = .5;
    DRAW[t.kind](t); c.globalAlpha = 1;
    if (KINDS[t.kind].hp > 1) for (let i = 0; i < KINDS[t.kind].hp; i++) R(t.x - KINDS[t.kind].hp * 2 + i * 4, t.y + 4, 3, 1, i < t.hp ? '#e0403a' : '#5a5650');
  }
  function reticle(x, y, col, n) {
    const s = 7 + ((S.time >> 3) % 2);
    R(x - s, y - s, 3, 1, col); R(x - s, y - s, 1, 3, col); R(x + s - 2, y - s, 3, 1, col); R(x + s, y - s, 1, 3, col);
    R(x - s, y + s, 3, 1, col); R(x - s, y + s - 2, 1, 3, col); R(x + s - 2, y + s, 3, 1, col); R(x + s, y + s - 2, 1, 3, col);
    if (n) { R(x + s + 2, y - s - 1, 5, 7, '#22211c'); digit(n, x + s + 3, y - s); }
  }
  const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
  function digit(n, x, y) { const d = DIG[n % 10]; for (let i = 0; i < 15; i++) if (d[i] === '1') R(x + i % 3, y + Math.floor(i / 3), 1, 1, '#ffe066'); }
  function drawFx() {
    B.fx.forEach(f => {
      if (f.k === 'splash') { const h = Math.round(f.h * Math.sin(Math.min(1, f.f / 28) * Math.PI)); R(f.x - 1, f.y - h, 3, h, '#e6f1fb'); R(f.x - 3, f.y - Math.round(h * .6), 1, Math.round(h * .6), '#bcd7ee'); R(f.x + 3, f.y - Math.round(h * .6), 1, Math.round(h * .6), '#bcd7ee'); }
      else if (f.k === 'boom') {
        const p = f.f / f.dur, rr = Math.max(1, Math.round(f.r * (.3 + p * .7) * (1 - p * .3)));
        c.globalAlpha = 1 - p;
        for (let a = 0; a < 18; a++) { const ang = a / 18 * Math.PI * 2, d = rr * (.6 + ((a * 7) % 5) / 10); R(f.x + Math.cos(ang) * d - 1, f.y - rr * .5 + Math.sin(ang) * d * .55 - 1, 3, 3, p < .3 ? '#fff8e0' : p < .6 ? '#ffb347' : '#5a5650'); }
        R(f.x - rr / 2, f.y - rr * .5 - rr / 3, rr, Math.max(1, rr / 1.5), p < .4 ? '#ffe066' : '#e0403a');
        if (f.big) { R(f.x - 2, f.y - rr * 2.2, 5, rr * 1.7, p < .5 ? '#ffb347' : '#8a8e98'); R(f.x - rr * .7, f.y - rr * 2.6, rr * 1.4, rr * .6, p < .5 ? '#ffe066' : '#a9acb4'); }
        c.globalAlpha = 1;
      }
      else if (f.k === 'ring') { c.globalAlpha = 1 - f.rr / f.max; for (let a = 0; a < 40; a++) { const ang = a / 40 * Math.PI * 2; R(f.x + Math.cos(ang) * f.rr, f.y + Math.sin(ang) * f.rr * .5, 1, 1, '#fff8e0'); } c.globalAlpha = 1; }
      else if (f.k === 'bit') { c.globalAlpha = Math.max(0, f.l); R(f.x, f.y, 1, 1, f.col); c.globalAlpha = 1; }
      else if (f.k === 'laser') {
        const tx = f.t && !f.t.sink ? f.t.x : f.x, ty = f.t && !f.t.sink ? f.t.y : f.y, sx = pl.x, sy = pl.y - ALT, n = Math.ceil(Math.hypot(tx - sx, ty - sy) / 2);
        for (let i = 0; i < n; i += ((S.time >> 1) % 2) + 1) R(sx + (tx - sx) * i / n, sy + (ty - sy) * i / n, 1, 1, '#e0403a');
        reticle(tx, ty, (S.time >> 2) % 2 ? '#e0403a' : '#ff8a7a', 0);
      }
      else if (f.k === 'flak') { c.globalAlpha = f.l; R(f.x - 2, f.y - 2, 4, 4, '#5a5650'); R(f.x - 1, f.y - 3, 2, 1, '#8a8e98'); c.globalAlpha = 1; }
      else if (f.k === 'sinkpop') { c.globalAlpha = f.l; R(f.x - 6, f.y - 14 - (1 - f.l) * 20, 12, 1, '#ffe066'); c.globalAlpha = 1; }
    });
  }
  function drawBombs() {
    B.bombs.forEach(b => {
      if (b.delay > 0 || b.kind === 'bullet') { if (b.kind === 'bullet' && b.delay < 3) R(b.x, b.gy - 1, 1, 1, '#ffe066'); return; }
      if (b.kind === 'missile') { R(b.x - 1, b.y - 1, 3, 2, '#e8e8e8'); R(b.x - 1 - Math.sign(b.tx - b.sx) * 3, b.y, 2, 1, '#ffb347'); return; }
      if (b.kind === 'mega') { // parachute
        R(b.x - 6, b.y - 14, 13, 2, '#e0403a'); R(b.x - 7, b.y - 12, 2, 1, '#e0403a'); R(b.x + 6, b.y - 12, 2, 1, '#e0403a'); R(b.x - 5, b.y - 12, 11, 1, '#ece7d2');
        R(b.x - 5, b.y - 11, 1, 7, '#8a8e98'); R(b.x + 5, b.y - 11, 1, 7, '#8a8e98'); R(b.x - 2, b.y - 4, 5, 6, '#4c5568'); R(b.x - 1, b.y - 3, 3, 1, '#ffe066');
        c.globalAlpha = .25; R(b.x - 4, b.gy, 9, 2, '#22211c'); c.globalAlpha = 1; return;
      }
      const big = b.kind === 'bomb';
      R(b.x - 1, b.y - (big ? 3 : 2), big ? 3 : 2, big ? 4 : 3, '#22211c'); R(b.x - 1, b.y - (big ? 5 : 3), big ? 3 : 2, 1, '#8a8e98');
      c.globalAlpha = .2; R(b.x - 1, b.gy, 3, 1, '#22211c'); c.globalAlpha = 1;
    });
  }
  window.battleDraw = cc => {
    if (!B.on && !B.fx.length) return;
    c = cc; step();
    B.targets.slice().sort((a, b) => a.y - b.y).forEach(drawTarget);
    B.picks.forEach((p, i) => { const [x, y] = aim(p); reticle(x, p.t && p.t.kind === 'zeppelin' ? y - 24 : y - 3, (S.time >> 3) % 2 ? '#ffe066' : '#e0403a', i + 1); });
    B.runs.forEach(p => { const [x, y] = aim(p); reticle(x, y - 3, '#ff8a7a', 0); });
    drawBombs(); drawFx();
  };
  window.battleWeapon = () => WEAPON[weapon()];
})();
