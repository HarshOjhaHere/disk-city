'use strict';
/* Disk City viewer. In a browser it reads a saved scan and never touches files.
   In the desktop app (window.APP) it can move junk to the Recycle Bin or the Trash, after you confirm. */
const DATA = window.DISK;
const NATIVE = !!(window.APP && APP.native);
/* Windows or macOS: path separator and the names people know. Older scans have neither field: Windows. */
const SEP = DATA.sep || '\\', MAC = DATA.os === 'mac';
const OSN = MAC ? 'macOS' : 'Windows', BINN = MAC ? 'Trash' : 'Recycle Bin', FM = MAC ? 'Finder' : 'Explorer';
const joinP = (a, b) => a.endsWith(SEP) ? a + b : a + SEP + b;
const baseName = p => p.split(SEP).filter(Boolean).pop() || p;
const inside = (p, dir) => p === dir || p.startsWith(joinP(dir, ''));
const rootLabel = () => MAC ? (DRIVE.label || ROOT.n) : ROOT.n + '\\';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = mb => mb < 0.001 ? '0 GB' : mb >= 1024 ? (mb / 1024).toFixed(mb >= 102400 ? 0 : 1) + ' GB' : mb >= 1 ? Math.round(mb) + ' MB' : Math.max(1, Math.round(mb * 1024)) + ' KB';
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const h2 = (a, b, c) => (Math.imul(a * 73856093 ^ b * 19349663 ^ c * 83492791, 2654435761) >>> 0);

/* ---------- data ---------- */
const ROOT = DATA.tree;
(function prep(n, parent, path, depth) {
  n.parent = parent; n.path = path; n.depth = depth; n.c = n.c || [];
  n.c.forEach(k => prep(k, n, joinP(path, k.n), depth + 1));
})(ROOT, null, ROOT.n, 0);
const ALL = [];
(function walk(n) { if (n !== ROOT) ALL.push(n); n.c.forEach(walk); })(ROOT);
const byPath = new Map([[ROOT.path.toLowerCase(), ROOT]]);
ALL.forEach(n => byPath.set(n.path.toLowerCase(), n));
DATA.big.forEach(b => {
  if (byPath.has(b.p.toLowerCase())) return;
  const name = baseName(b.p);
  const n = { n: name, s: b.s, m: b.m, k: 1, f: 1, c: [], path: b.p, loose: 1 };
  ALL.push(n);
});
function chain(path) {
  const out = [ROOT]; let cur = ROOT;
  if (!inside(path.toLowerCase(), ROOT.path.toLowerCase())) return out;
  const segs = path.slice(ROOT.path.length).split(SEP).filter(Boolean);
  for (let i = 0; i < segs.length; i++) {
    const nx = cur.c.find(k => k.n.toLowerCase() === segs[i].toLowerCase());
    if (!nx) break; out.push(nx); cur = nx;
  }
  return out;
}
const PROT = MAC ? /^\/(system|library|usr|bin|sbin|private|cores|applications|opt)(\/|$)/i : /^c:\\(windows|program files|program files \(x86\)|programdata|\$recycle\.bin|system volume information|recovery|pagefile\.sys|hiberfil\.sys|swapfile\.sys|dumpstack\.log\.tmp)(\\|$)/i;
const isProt = p => PROT.test(p || '');
const KNOWN_CACHE = /^(d3dscache|dxcache|nv_cache|gpucache|code cache|shadercache|grshadercache|inetcache|crashdumps|cache_data)$/i;
const checkFirst = j => (j.cat === 'Caches' && j.s > 2048 && !KNOWN_CACHE.test(j.name)) || (j.cat === 'Old installers' && /\.(zip|rar|7z)$/i.test(j.name));
const CATS = ['Practice files', 'Temp files', 'Caches', 'Developer junk', 'Old installers'];
const JUNK = DATA.junk.map(j => ({ ...j })).concat(DATA.installers.map(j => ({ ...j, cat: 'Old installers' })));
JUNK.forEach((j, i) => { j.id = i; j.name = baseName(j.p); j.dir = j.p.slice(0, j.p.length - j.name.length - 1); j.sel = false; j.removed = false; });
const BIN_DIR = MAC ? 'Trash' : '$Recycle.Bin';
let binNode = ROOT.c.find(k => k.n.toLowerCase() === BIN_DIR.toLowerCase());
if (!binNode) { binNode = { n: BIN_DIR, s: 0, k: 0, m: '', c: [], parent: ROOT, path: joinP(ROOT.path, BIN_DIR), depth: 1 }; ROOT.c.push(binNode); }
const DRIVE = DATA.drives.find(d => d.n.toUpperCase() === DATA.root.toUpperCase()) || { n: DATA.root, total: ROOT.s, free: 0 };
let removedMB = 0;
/* Puts a folder into the tree (making missing parents). counted: its bytes are already inside the
   parents' totals (it was on disk at scan time); otherwise the parents grow by its size. */
function graft(path, sizeMB, counted) {
  const ch = chain(path), segs = path.slice(ROOT.path.length).split(SEP).filter(Boolean);
  let n = ch[ch.length - 1]; const made = [];
  for (let i = ch.length - 1; i < segs.length; i++) {
    const k = { n: segs[i], s: 0, k: 0, m: '', c: [], parent: n, path: joinP(n.path, segs[i]), depth: n.depth + 1 };
    n.c.push(k); ALL.push(k); byPath.set(k.path.toLowerCase(), k); made.push(k); n = k;
  }
  const d = sizeMB - n.s;
  if (d) for (let p = n; p; p = p.parent) { if (counted && !made.includes(p)) break; p.s = Math.max(0, p.s + d); }
  for (let p = n; p.parent; p = p.parent) p.parent.c.sort((a, b) => b.s - a.s);
  return n;
}
/* Practice files: made by the app (or simulated in the browser preview), always safe to blow up. */
const isPractice = p => !!(window.PRACTICE && p && inside(p.toLowerCase(), PRACTICE.toLowerCase()));
function addPractice(info, counted) {
  if (!info || !info.path) return 0;
  window.PRACTICE = info.path; let added = 0;
  info.items.forEach(it => {
    const old = JUNK.find(j => j.p.toLowerCase() === it.p.toLowerCase());
    if (old && !old.removed) return;
    graft(it.p, it.s, counted);
    const j = old || { id: JUNK.length, p: it.p, s: it.s, m: '', cat: 'Practice files' };
    j.s = it.s; j.name = baseName(it.p); j.dir = it.p.slice(0, it.p.length - j.name.length - 1); j.sel = false; j.removed = false;
    if (old) { if (old.at) { binNode.s = Math.max(0, binNode.s - it.s); removedMB -= it.s; } old.at = 0; } else JUNK.push(j);
    added++;
  });
  return added;
}
window.makePractice = async () => {
  let info;
  if (NATIVE) { try { info = await APP.makePractice(); } catch (e) { toast('Couldn’t make practice files: ' + e); return false; } }
  else {
    const base = joinP(joinP(joinP(joinP(ROOT.path, MAC ? 'Users' : 'Users'), 'You'), 'Documents'), 'Disk City Practice');
    info = { path: base, items: [['Old Downloads', 19], ['Screen Recordings', 18], ['Game Replays', 11], ['Temp Junk', 2]].map(([n, s]) => ({ p: joinP(base, n), s })) };
  }
  if (window.markOwn) markOwn([info.path]); // the watcher will see these files being written: already counted
  addPractice(info, false);
  JUNK.forEach(j => { if (j.cat === 'Practice files' && !j.removed) j.sel = true; });
  S.open['Practice files'] = true;
  const ch = chain(info.path), host = ch[Math.max(0, ch.length - 3)];
  setCur(host, () => { setMode('cleanup'); const n = byPath.get(info.path.toLowerCase()); if (n) select(n); toast('Practice files are ready and marked. Press DEMOLISH to see the bomb. They are only filler.'); });
  return true;
};
function applyRemove(j, sign) {
  chain(j.p).slice(1).forEach(n => { n.s = Math.max(0, n.s - sign * j.s); });
  binNode.s += sign * j.s; removedMB += sign * j.s; j.removed = sign > 0; j.sel = false;
}

/* ---------- palettes ---------- */
const PAL = [
  { t: '#9cc9f0', l: '#46699c', r: '#6f99d0', rim: '#d6ecff', roof: '#5d86c4', g: '#d5dee6', gl: '#b7c4d1', win: '#2e4a74', win2: '#4a72a8', sh: '#2c3f5c' },
  { t: '#f2a982', l: '#8e3f2c', r: '#c46446', rim: '#ffe0cf', roof: '#b8513a', g: '#e8dccc', gl: '#cdbba5', win: '#5e2618', win2: '#8f3b27', sh: '#4d2218' },
  { t: '#9fdcc8', l: '#276b58', r: '#4fa48a', rim: '#dcfaf0', roof: '#3e8f78', g: '#d5e7dd', gl: '#b4cfc1', win: '#173f34', win2: '#2f6f5d', sh: '#163a30' },
  { t: '#c3b6f2', l: '#55449e', r: '#8676d2', rim: '#ece6ff', roof: '#7a66c8', g: '#e0dcec', gl: '#c4bdd9', win: '#352a6e', win2: '#5a4aa6', sh: '#2e2557' },
  { t: '#f0d89a', l: '#8c6a25', r: '#c49f4f', rim: '#fff3cf', roof: '#b08a3c', g: '#ebe1c4', gl: '#d2c49d', win: '#5a4312', win2: '#8a6a2a', sh: '#4a3810' },
  { t: '#f4b6c9', l: '#933c5e', r: '#c96a8c', rim: '#ffe4ee', roof: '#b85579', g: '#ecdbe1', gl: '#d6bcc6', win: '#5c2038', win2: '#923e5e', sh: '#4c1b2f' },
  { t: '#a7e0ee', l: '#27708a', r: '#4fa5bd', rim: '#e0f7fc', roof: '#3b90aa', g: '#d4e6eb', gl: '#b2ccd4', win: '#164556', win2: '#2c6f86', sh: '#143c4a' },
  { t: '#dcb48a', l: '#6b4626', r: '#9c6a3e', rim: '#fbe9d4', roof: '#875a30', g: '#e8dac6', gl: '#cdb89c', win: '#3b2412', win2: '#684222', sh: '#321e0e' },
  { t: '#cfe09a', l: '#56691f', r: '#82963f', rim: '#f2f9d6', roof: '#6f8530', g: '#e0e6c9', gl: '#c6cea8', win: '#34400f', win2: '#5a6c25', sh: '#2d370d' },
];
/* Colorblind-safe set: hues from the Okabe-Ito palette, each with its own wall pattern,
   so neighbours differ in pattern as well as color. */
const mixH = (h, t, k) => { const p = q => [1, 3, 5].map(i => parseInt(q.slice(i, i + 2), 16)), A = p(h), B = p(t); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const PAL_CB = ['#0072b2', '#e69f00', '#56b4e9', '#d55e00', '#009e73', '#cc79a7', '#f0e442', '#8c8c8c', '#7a5c3a'].map((b, i) => ({
  t: mixH(b, '#ffffff', .4), l: mixH(b, '#1a1a24', .45), r: b, rim: mixH(b, '#ffffff', .75), roof: mixH(b, '#000000', .2), g: mixH(b, '#e8e8e8', .8), gl: mixH(b, '#c8c8c8', .7),
  win: mixH(b, '#000000', .6), win2: mixH(b, '#000000', .4), sh: mixH(b, '#000000', .65), pat: i + 1 }));
const pals = () => SET.palette === 'cb' ? PAL_CB : PAL;
window.setPalette = () => { if (!window.__cityReady) return; buildCity(); renderWorld(); renderPane(); renderInfo(); };
const SLATE = { t: '#b9c2d6', l: '#48516a', r: '#6f7a96', rim: '#e6ebf4', roof: '#5f6a86', g: '#d3d6de', gl: '#b3b8c5', win: '#2a3145', win2: '#47506b', sh: '#262c3c' };
const monoPal = p => ({ t: mix(p.l, '#141821', .3), l: mix(p.l, '#0e1118', .55), r: mix(p.r, '#0e1118', .45), rim: p.rim, roof: p.l, g: p.g, gl: p.gl, win: p.t, win2: p.t, sh: '#141821', glow: p.t, s1: mix(p.l, '#0e1118', .2), s2: p.r });
const MONO = { t: '#4c5568', l: '#1f2431', r: '#2d3445', rim: '#7fd3e6', roof: '#4c5568', g: '#c9ccd4', gl: '#aeb3bf', win: '#7fd3e6', win2: '#7fd3e6', sh: '#141821' };

/* ---------- geometry ---------- */
const G = 28, L = G - 5, SEAW = 15, OY = 76 + SEAW * 8, OX = (G + 2 * SEAW) * 8 + 8, WW = (G + 2 * SEAW) * 16 + 16, WH = (G + 2 * SEAW) * 8 + 76 + 24; // SEAW: tiles of open sea around the city, where the islands live
const P = (x, y) => [(x - y) * 8 + OX, (x + y) * 4 + OY];
const corners = (x0, y0, x1, y1) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
const yU = (x, A, D) => x < A[0] ? D[1] - Math.floor((x - D[0]) / 2) : A[1] + Math.floor((x - A[0]) / 2);
const yL = (x, C, D) => x < C[0] ? D[1] + Math.floor((x - D[0]) / 2) : C[1] - Math.floor((x - C[0]) / 2);

/* ---------- state ---------- */
const S = { cur: ROOT, mode: 'space', sel: null, hover: null, zoom: 2, q: '', open: { 'Practice files': true, 'Temp files': true, 'Caches': false, 'Developer junk': true, 'Old installers': true }, follow: false, time: 0 };
let city = null, tiles = [], objs = [], waterPts = [], roadSet = new Set(), cars = [];
const world = document.createElement('canvas'); world.width = WW; world.height = WH;
const g = world.getContext('2d');
const cv = $('cv'), ctx = cv.getContext('2d');
const mm = $('mm'), mctx = mm.getContext('2d'); mm.width = Math.round(WW / 2); mm.height = Math.round(WH / 2);
const cam = { x: 0, y: 0 };
let VW = 300, VH = 200;

function squarify(items, x, y, w, h) {
  const out = []; let rest = items.slice();
  while (rest.length) {
    const short = Math.min(w, h);
    const worst = r => { const s = r.reduce((a, b) => a + b.a, 0); const mx = Math.max(...r.map(q => q.a)), mn = Math.min(...r.map(q => q.a)); return Math.max(short * short * mx / (s * s), (s * s) / (short * short * mn)); };
    const row = [rest[0]]; let i = 1;
    while (i < rest.length && worst(row.concat(rest[i])) <= worst(row)) { row.push(rest[i]); i++; }
    const s = row.reduce((a, b) => a + b.a, 0);
    if (w >= h) { const cw = s / h; let cy = y; row.forEach(r => { const rh = r.a / cw; out.push({ it: r.it, x, y: cy, w: cw, h: rh }); cy += rh; }); x += cw; w -= cw; }
    else { const ch = s / w; let cx = x; row.forEach(r => { const rw = r.a / ch; out.push({ it: r.it, x: cx, y, w: rw, h: ch }); cx += rw; }); y += ch; h -= ch; }
    rest = rest.slice(i);
  }
  return out;
}
const pseudo = (n, s, parent, extra) => ({ n, s, k: 0, m: '', c: [], pseudo: 1, parent, path: joinP(parent.path, '(' + n + ')'), ...extra });

/* ---------- city layout: area follows data ---------- */
function buildCity() {
  const cur = S.cur;
  let items = cur.c.filter(k => k.s >= 0.5).map(k => ({ node: k, s: k.s }));
  const loose = cur.s - items.reduce((a, b) => a + b.s, 0);
  if (loose > Math.max(1, cur.s * 0.01)) items.push({ node: pseudo('Files here', loose, cur, { files: 1 }), s: loose });
  if (!items.length) items = [{ node: pseudo('Empty folder', 1, cur), s: 1 }];
  items.sort((a, b) => b.s - a.s);
  const A = L * L, tot = items.reduce((a, b) => a + b.s, 0) || 1;
  const keep = [], rest = [];
  items.forEach(it => (it.s / tot * A >= 6 && keep.length < 18 ? keep : rest).push(it));
  if (rest.length === 1) keep.push(rest[0]); else if (rest.length) { const s = rest.reduce((a, b) => a + b.s, 0); keep.push({ node: pseudo(rest.length + ' small folders', s, cur, { members: rest.map(r => r.node) }), s }); }
  const rects = squarify(keep.map(it => ({ it, a: it.s / tot * A })).filter(q => q.a > 0), 2, 2, L, L);
  tiles = []; for (let x = 0; x < G; x++) { tiles[x] = []; for (let y = 0; y < G; y++) tiles[x][y] = { t: base(x, y) }; }
  const dists = []; let pi = 0;
  rects.forEach(r => {
    let x0 = Math.round(r.x), x1 = Math.round(r.x + r.w), y0 = Math.round(r.y), y1 = Math.round(r.y + r.h);
    if (x1 <= x0 || y1 <= y0) return;
    if (SET.islands) { if (x1 - x0 >= 4) x0++; if (y1 - y0 >= 4) y0++; } // islands: a channel on the near side too
    const n = r.it.node;
    const PL = pals(), pal = isProt(n.path) ? SLATE : n.pseudo ? (n.files ? PL[4] : PL[8]) : PL[pi++ % PL.length];
    const d = { node: n, x0, y0, x1, y1, ix1: x1 - x0 >= 2 ? x1 - 1 : x1, iy1: y1 - y0 >= 2 ? y1 - 1 : y1, pal, lots: [], maxH: 0, junk: 0 };
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) {
      const inner = x < d.ix1 && y < d.iy1;
      tiles[x][y] = inner ? { t: 'plaza', d } : SET.islands ? { t: 'water' } : { t: 'road', d };
    }
    dists.push(d);
  });
  for (let x = 0; x < G; x++) for (let y = 0; y < G; y++) if (tiles[x][y].t === 'road') roadSet.add(x + ',' + y);
  dists.forEach(layoutLots);
  let dmax = 0; dists.forEach(d => d.lots.forEach(l => { dmax = Math.max(dmax, l.dens); }));
  objs = [];
  dists.forEach(d => d.lots.forEach(l => fillLot(l, dmax)));
  for (let x = 0; x < G; x++) for (let y = 0; y < G; y++) {
    const t = tiles[x][y];
    if (t.t === 'grass' && h2(x, y, 7) % 5 < 2) objs.push({ kind: 'tree', x0: x, y0: y, x1: x + 1, y1: y + 1, v: h2(x, y, 3) % 2 });
    if (t.t === 'plaza' && !t.lot) objs.push({ kind: 'tree', x0: x, y0: y, x1: x + 1, y1: y + 1, v: 0, d: t.d });
  }
  objs.sort((a, b) => (a.x0 + a.y0 + a.x1 + a.y1) - (b.x0 + b.y0 + b.x1 + b.y1) || a.x0 - b.x0);
  objs.forEach(o => { if (o.lot) { o.lot.maxH = Math.max(o.lot.maxH, o.h); o.lot.d.maxH = Math.max(o.lot.d.maxH, o.h); } });
  // junk lives on lots
  JUNK.forEach(j => {
    if (j.removed) return;
    const lp = j.p.toLowerCase();
    const inP = (p) => inside(lp, p);
    const d = dists.find(d => d.node.members ? d.node.members.some(m => inP(m.path.toLowerCase())) : !d.node.pseudo && inP(d.node.path.toLowerCase()));
    if (!d) return;
    const lot = d.lots.find(l => !l.node.pseudo && inP(l.node.path.toLowerCase())) || d.lots.find(l => l.node.members && l.node.members.some(m => inP(m.path.toLowerCase()))) || d.lots[0];
    if (!lot) return;
    lot.junk.push(j); d.junk += j.s;
  });
  roadSet = new Set(); for (let x = 0; x < G; x++) for (let y = 0; y < G; y++) if (tiles[x][y].t === 'road') roadSet.add(x + ',' + y);
  waterPts = []; for (let x = 0; x < G; x++) for (let y = 0; y < G; y++) if (tiles[x][y].t === 'water') waterPts.push(P(x + .5, y + .5));
  spawnCars();
  city = { dists };
}
function base(x, y) {
  if (x >= G - 2 || y >= G - 2) return 'water';
  if (SET.islands) return y === G - 3 ? 'sand' : 'water'; // islands: open water, plus the sand causeway the train runs on
  if (x === G - 3 || y === G - 3) return 'sand';
  if (x === 0 || y === 0) return 'grass';
  if (x === 1 || y === 1) return 'road';
  return 'grass';
}
function layoutLots(d) {
  const dn = d.node;
  let iw = d.ix1 - d.x0, ih = d.iy1 - d.y0;
  if (SET.islands) { if (iw >= 5) iw--; if (ih >= 5) ih--; } // islands: keep a strip of shore land in front
  const area = iw * ih;
  let sub = [];
  if (dn.members) sub = dn.members.map(m => ({ node: m, s: m.s }));
  else if (!dn.pseudo && dn.c.length) sub = dn.c.filter(k => k.s >= 0.5).map(k => ({ node: k, s: k.s }));
  const ss = sub.reduce((a, b) => a + b.s, 0), rem = dn.s - ss;
  if (sub.length && rem > dn.s * 0.03) sub.push({ node: pseudo('Other files', rem, dn, { files: 1 }), s: rem });
  if (!sub.length || area < 2) sub = [{ node: dn, s: Math.max(dn.s, 0.01) }];
  sub.sort((a, b) => b.s - a.s);
  const tot = sub.reduce((a, b) => a + b.s, 0) || 1;
  const kp = [], rs = [];
  sub.forEach(it => (it.s / tot * area >= 1 && kp.length < area ? kp : rs).push(it));
  if (rs.length) { const s = rs.reduce((a, b) => a + b.s, 0); if (kp.length < area) kp.push({ node: pseudo(rs.length + ' more', s, dn, { members: rs.map(r => r.node) }), s }); else kp[kp.length - 1].s += s; }
  const t2 = kp.reduce((a, b) => a + b.s, 0) || 1;
  squarify(kp.map(it => ({ it, a: it.s / t2 * area })), d.x0, d.y0, iw, ih).forEach(r => {
    const x0 = Math.round(r.x), x1 = Math.round(r.x + r.w), y0 = Math.round(r.y), y1 = Math.round(r.y + r.h);
    if (x1 <= x0 || y1 <= y0) return;
    const lot = { node: r.it.node, d, x0, y0, x1, y1, n: (x1 - x0) * (y1 - y0), maxH: 0, junk: [] };
    lot.dens = r.it.s / lot.n;
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) if (tiles[x] && tiles[x][y] && tiles[x][y].d === d) tiles[x][y].lot = lot;
    d.lots.push(lot);
  });
}
const mix = (h, t, k) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(h), B = p(t); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
// only the colors are shaded: a palette can also carry other values (the colorblind pattern number)
const variant = (pal, k) => { const o = {}; for (const key in pal) o[key] = typeof pal[key] === 'string' && pal[key][0] === '#' ? mix(pal[key], k > 0 ? '#ffffff' : '#1a1a24', Math.abs(k)) : pal[key]; return o; };
function fillLot(l, dmax) {
  const r = rng(hash(l.node.path || l.node.n));
  const li = l.d.lots.indexOf(l);
  const H = Math.round(4 + (SET.islands ? 16 : 30) * Math.pow(l.dens / (dmax || 1), 0.6)); // islands: lower skyline so the channels show
  const pal = li % 3 === 1 ? variant(l.d.pal, .16) : li % 3 === 2 ? variant(l.d.pal, -.12) : l.d.pal;
  if (l.node.f) { objs.push({ kind: 'mono', x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, h: Math.max(10, H), pal: monoPal(l.d.pal), lot: l, s: 1 }); return; }
  const used = new Set();
  const w = l.x1 - l.x0, hh = l.y1 - l.y0;
  if (w >= 2 && hh >= 2 && H >= 14) {
    const ax = l.x0 + Math.floor((w - 2) / 2), ay = l.y0 + Math.floor((hh - 2) / 2);
    objs.push({ kind: 'tower', x0: ax, y0: ay, x1: ax + 2, y1: ay + 2, h: Math.min(46, Math.round(H * 1.3) + 4), pal, lot: l, s: Math.floor(r() * 99), land: 1 });
    for (let x = ax; x < ax + 2; x++) for (let y = ay; y < ay + 2; y++) used.add(x + ',' + y);
  }
  const park = H <= 5 && l.dens < (dmax || 1) * 0.002;
  for (let x = l.x0; x < l.x1; x++) for (let y = l.y0; y < l.y1; y++) {
    if (used.has(x + ',' + y)) continue;
    const q = r();
    if (park) { if (q < 0.55) objs.push({ kind: 'tree', x0: x, y0: y, x1: x + 1, y1: y + 1, v: q < .2 ? 1 : 0, lot: l, h: 8 }); continue; }
    const h = Math.max(4, Math.round(H * (0.45 + 0.6 * r())));
    if (h <= 8) { if (q < 0.78) objs.push({ kind: 'house', x0: x, y0: y, x1: x + 1, y1: y + 1, h: Math.min(h, 6), pal, lot: l, s: Math.floor(r() * 99) }); else objs.push({ kind: 'tree', x0: x, y0: y, x1: x + 1, y1: y + 1, v: 0, lot: l, h: 8 }); }
    else objs.push({ kind: 'tower', x0: x, y0: y, x1: x + 1, y1: y + 1, h, pal, lot: l, s: Math.floor(r() * 99) });
  }
}

/* ---------- pixel drawing ---------- */
let BLD = false; // true while drawing buildings and block paving: those keep their own hue in every theme
function px(c, x, y, w, h, col) { c.fillStyle = BLD ? TXB(col) : TX(col); c.fillRect(x, y, w, h); }
function groundSpan(c, x0, y0, x1, y1, col) {
  const [A, , C, D] = corners(x0, y0, x1, y1), B = P(x1, y0);
  for (let x = D[0]; x < B[0]; x++) { const t = yU(x, A, D), b = yL(x, C, D); px(c, x, t, 1, b - t + 1, col); }
}
function edge(c, x, y, side, col) {
  const [A, B, C, D] = corners(x, y, x + 1, y + 1);
  const xs = side === 0 ? [D[0], A[0]] : side === 1 ? [A[0], B[0]] : side === 2 ? [C[0], B[0]] : [D[0], C[0]];
  for (let i = xs[0]; i < xs[1]; i++) px(c, i, side < 2 ? yU(i, A, D) : yL(i, C, D), 1, 1, col);
}
function drawGround(x, y) {
  const t = tiles[x][y], [A, B, C, D] = corners(x, y, x + 1, y + 1);
  const spot = (col, k) => { const sx = D[0] + 3 + h2(x, y, k) % 10, sy0 = yU(sx, A, D) + 1, sy1 = yL(sx, C, D) - 1; if (sy1 > sy0) px(g, sx, sy0 + h2(x, y, k + 9) % (sy1 - sy0), 1, 1, col); };
  if (t.t === 'water') { groundSpan(g, x, y, x + 1, y + 1, (x + y) % 2 ? '#3b78c2' : '#3f7ec7'); if (h2(x, y, 1) % 3 === 0) { const cx = D[0] + 5 + h2(x, y, 2) % 5, cy = A[1] + 3 + h2(x, y, 4) % 3; px(g, cx, cy, 3, 1, '#6aa3dd'); } }
  else if (t.t === 'sand') { groundSpan(g, x, y, x + 1, y + 1, '#e6d49c'); spot('#d3bd7f', 1); spot('#f3e5b8', 2); }
  else if (t.t === 'grass') { groundSpan(g, x, y, x + 1, y + 1, (x + y) % 2 ? '#86c46e' : '#7dbb66'); spot('#6aa957', 1); spot('#9bd47f', 2); spot('#6aa957', 3); }
  else if (t.t === 'road') {
    groundSpan(g, x, y, x + 1, y + 1, '#5f636e');
    const R = (a, b) => roadSet.has(a + ',' + b);
    if (!R(x - 1, y)) edge(g, x, y, 0, '#a9adb6'); if (!R(x, y - 1)) edge(g, x, y, 1, '#a9adb6');
    if (!R(x + 1, y)) edge(g, x, y, 2, '#8a8e98'); if (!R(x, y + 1)) edge(g, x, y, 3, '#8a8e98');
    const [cx, cy] = P(x + .5, y + .5);
    const hx = R(x - 1, y) && R(x + 1, y), hy = R(x, y - 1) && R(x, y + 1);
    if (hx && !hy) { px(g, cx - 2, cy - 1, 2, 1, '#d8c76a'); px(g, cx, cy, 2, 1, '#d8c76a'); }
    else if (hy && !hx) { px(g, cx, cy - 1, 2, 1, '#d8c76a'); px(g, cx - 2, cy, 2, 1, '#d8c76a'); }
  } else if (t.t === 'plaza' && !t.lot && SET.islands) {
    groundSpan(g, x, y, x + 1, y + 1, (x + y) % 2 ? '#86c46e' : '#7dbb66'); spot('#6aa957', 1); spot('#9bd47f', 2); spot('#e6d49c', 3);
  } else if (t.t === 'plaza') {
    const pal = t.d.pal; BLD = true; groundSpan(g, x, y, x + 1, y + 1, pal.g);
    const lot = t.lot, other = (a, b) => !tiles[a] || !tiles[a][b] || tiles[a][b].lot !== lot;
    if (other(x - 1, y)) edge(g, x, y, 0, pal.gl); if (other(x, y - 1)) edge(g, x, y, 1, pal.gl);
    if (h2(x, y, 5) % 4 === 0) spot(pal.gl, 6);
    BLD = false;
    if (SET.islands) { // grass verge between blocks
      const vg = (h2(x, y, 8) % 2) ? '#86c46e' : '#7dbb66';
      if (other(x - 1, y)) { edge(g, x, y, 0, vg); } if (other(x, y - 1)) { edge(g, x, y, 1, vg); }
    }
  }
  if (window.lifeGround) lifeGround(x, y, t);
}
/* Islands stand on real ground: a sandy beach along the waterline and an earth cliff below the near edges. */
function drawShores() {
  const wet = (a, b) => !tiles[a] || !tiles[a][b] || tiles[a][b].t === 'water';
  const land = (a, b) => tiles[a] && tiles[a][b] && tiles[a][b].t === 'plaza';
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    if (!land(x, y)) continue;
    const [A, B, C, D] = corners(x, y, x + 1, y + 1);
    if (wet(x - 1, y)) { edge(g, x, y, 0, '#f0dfa8'); for (let i = D[0]; i < A[0]; i++) px(g, i, yU(i, A, D) + 1, 1, 1, '#e6d49c'); }
    if (wet(x, y - 1)) { edge(g, x, y, 1, '#f0dfa8'); for (let i = A[0]; i < B[0]; i++) px(g, i, yU(i, A, D) + 1, 1, 1, '#e6d49c'); }
    const cliff = (x0, x1) => { for (let i = x0; i < x1; i++) { const b = yL(i, C, D); px(g, i, b, 1, 1, '#e6d49c'); px(g, i, b + 1, 1, 2, i < C[0] ? '#8a6a3e' : '#a7834e'); px(g, i, b + 3, 1, 2, i < C[0] ? '#6a4f2c' : '#8a6a3e'); px(g, i, b + 5, 1, 1, '#cfe3f5'); } };
    if (wet(x, y + 1)) cliff(D[0], C[0]);
    if (wet(x + 1, y)) cliff(C[0], B[0]);
  }
}
function box(c, o, hOverride) {
  BLD = true;
  const i = o.kind === 'house' ? .25 : .125;
  const h = Math.max(1, Math.round(hOverride != null ? hOverride : o.h));
  const [A, B, C, D] = corners(o.x0 + i, o.y0 + i, o.x1 - i, o.y1 - i), pal = o.pal;
  for (let x = D[0]; x < C[0]; x++) { const b = yL(x, C, D); px(c, x, b - h, 1, h + 1, pal.l); }
  for (let x = C[0]; x < B[0]; x++) { const b = yL(x, C, D); px(c, x, b - h, 1, h + 1, pal.r); }
  if (pal.pat && o.kind !== 'mono' && h > 2) {                     // colorblind mode: a pattern per district
    const pt = pal.pat, on = (x, k) => pt === 1 ? x % 3 === 0 : pt === 2 ? k % 3 === 0 : pt === 3 ? x % 3 === 0 && k % 3 === 0 : pt === 4 ? (x + k) % 4 === 0 : pt === 5 ? (x - k) % 4 === 0 : pt === 6 ? (x % 4 === 0 || k % 4 === 0) : pt === 7 ? x % 4 < 2 && k % 4 < 2 : pt === 8 ? (x + k) % 6 === 0 || (x - k) % 6 === 0 : false;
    for (let x = D[0] + 1; x < B[0] - 1; x++) { const b = yL(x, C, D); for (let k = 1; k < h; k++) if (on(x, k)) px(c, x, b - k, 1, 1, pal.sh); }
  }
  if (o.kind === 'mono') {
    for (let k = 4; k < h - 1; k += 5) for (let x = D[0] + 1; x < B[0] - 1; x++) if ((x + k) % 3) px(c, x, yL(x, C, D) - k, 1, 1, x < C[0] ? pal.s1 : pal.s2);
  } else if (o.kind === 'tower') {
    for (let k = 3; k <= h - 3; k += 4) {
      for (let x = D[0] + 2; x < C[0] - 1; x += 2) px(c, x, yL(x, C, D) - k - 1, 1, 2, h2(x, k, o.s) % 6 === 0 ? '#ffe39a' : pal.win);
      for (let x = C[0] + 2; x < B[0] - 1; x += 2) px(c, x, yL(x, C, D) - k - 1, 1, 2, h2(x, k, o.s + 1) % 7 === 0 ? '#fff1c2' : pal.win2);
    }
  } else if (o.kind === 'house') {
    const mx = Math.floor((D[0] + C[0]) / 2); px(c, mx, yL(mx, C, D) - 3, 1, 3, pal.sh);
    const wx = Math.floor((C[0] + B[0]) / 2); px(c, wx, yL(wx, C, D) - 3, 1, 1, '#ffe39a');
  }
  const top = o.kind === 'house' ? pal.roof : pal.t;
  for (let x = D[0]; x < B[0]; x++) { const t = yU(x, A, D) - h, b = yL(x, C, D) - h; px(c, x, t, 1, b - t + 1, top); }
  for (let x = D[0]; x < B[0]; x++) px(c, x, yL(x, C, D) - h, 1, 1, pal.rim);
  px(c, C[0], C[1] - h, 1, h, o.kind === 'mono' ? pal.glow : pal.rim);
  for (let x = D[0]; x < B[0]; x++) px(c, x, yL(x, C, D), 1, 1, pal.sh);
  if (o.kind === 'house') { const my = A[1] - h + Math.floor((C[1] - A[1]) / 2); px(c, D[0] + 3, my, B[0] - D[0] - 6, 1, pal.rim); }
  if (o.kind === 'tower' && h >= 16 && hOverride == null) {
    const cx = A[0], cy = Math.floor((A[1] + C[1]) / 2) - h;
    px(c, cx - 3, cy - 1, 4, 2, '#c9ccd4'); px(c, cx - 3, cy + 1, 4, 1, '#8a8e98');
    if (o.land) { px(c, cx + 2, cy - 7, 1, 7, '#22211c'); px(c, cx + 2, cy - 8, 1, 1, '#e0403a'); }
  }
  if (o.kind === 'mono') { for (let x = D[0]; x < B[0]; x++) { px(c, x, yU(x, A, D) - h, 1, 1, pal.glow); } }
  BLD = false;
}
const TREES = [
  ['..aab..', '.aaabb.', 'aaaabbb', 'aaabbbc', '.abbbc.', '..bcc..', '...t...', '...t...'],
  ['...a...', '..aab..', '..abb..', '.aabbc.', '.abbbc.', 'aabbbcc', '...t...', '...t...'],
];
const TC = { a: '#7cc95f', b: '#4f9e3e', c: '#2f6e2b', t: '#6b4a2b' };
function tree(c, o) {
  const [cx, cy] = P(o.x0 + .5, o.y0 + .5), m = TREES[o.v || 0];
  const put = (ox, oy) => m.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const k = row[i]; if (k !== '.') px(c, ox + i, oy + j, 1, 1, TC[k]); } });
  if (h2(o.x0, o.y0, 11) % 2) { put(cx - 6, cy - 9); put(cx, cy - 6); } else put(cx - 3, cy - 8);
}
let sinkJob = null;
function renderWorld() {
  g.fillStyle = TX('#3b78c2'); g.fillRect(0, 0, WW, WH);
  if (window.isleSea) isleSea(g);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) drawGround(x, y);
  if (SET.islands) drawShores();
  if (window.isleLand) isleLand(g);
  const lotK = sinkJob ? sinkJob.lots : null;
  objs.forEach(o => {
    if (o.kind === 'tree') return tree(g, o);
    let hh = null;
    if (lotK && lotK.has(o.lot)) hh = o.h * (1 - lotK.get(o.lot) * sinkJob.t);
    if (window.waveMul) { const m = waveMul(o); if (m !== 1) hh = (hh == null ? o.h : hh) * m; }
    box(g, o, hh);
  });
  if (window.lifeStatic) lifeStatic(g);
  drawMini();
}

/* ---------- sprites ---------- */
function mkPlane(dark) {
  const s = document.createElement('canvas'); s.width = 22; s.height = 14; const c = s.getContext('2d');
  const W = dark ? '#000' : '#ffffff', R = dark ? '#000' : '#d23a2e', K = dark ? '#000' : '#22211c';
  px(c, 3, 6, 15, 2, W); px(c, 6, 6, 2, 2, R); px(c, 12, 6, 2, 2, R); px(c, 16, 6, 2, 2, R);
  px(c, 9, 0, 4, 14, R); px(c, 10, 0, 1, 14, W); px(c, 9, 0, 4, 1, K); px(c, 9, 13, 4, 1, K);
  px(c, 2, 3, 3, 8, R); px(c, 3, 3, 1, 8, W);
  px(c, 18, 5, 2, 4, R); px(c, 11, 6, 2, 2, K);
  return s;
}
let PLANE = mkPlane(false), PSHADOW = mkPlane(true);
/* The plane picked in the hangar (planes.js). */
window.setCraft = id => { if (!window.craftSprite) return; if (window.resetCraftCache) resetCraftCache(); PLANE = craftSprite(id); PSHADOW = craftSprite(id, true); };
setCraft(SET.craft);
const pl = { x: 0, y: 0, vx: 1, vy: 0, fly: false, tx: 0, ty: 0, ax: 0, ay: 0, oa: 0 };
let trail = [], dust = [];
const ALT = 34;
const snapA = a => Math.round(a / (Math.PI / 8)) * (Math.PI / 8);
function drawSprite(img, x, y, ang, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(snapA(ang)); ctx.drawImage(img, -Math.floor(img.width / 2), -Math.floor(img.height / 2)); ctx.restore();
}

/* ---------- cars ---------- */
function spawnCars() {
  const roads = [...roadSet].map(s => s.split(',').map(Number));
  cars = []; const r = rng(hash(S.cur.path));
  for (let i = 0; i < Math.min(18, Math.floor(roads.length / 6)); i++) {
    const [x, y] = roads[Math.floor(r() * roads.length)];
    cars.push({ x, y, dx: 1, dy: 0, t: r(), sp: .015 + r() * .02, col: ['#f4f0d8', '#e0403a', '#f2c94c', '#4f78b0', '#3f9a4c'][i % 5] });
  }
  cars.forEach(turn);
}
function turn(c) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => roadSet.has((c.x + dx) + ',' + (c.y + dy)));
  if (!dirs.length) return;
  const fwd = dirs.find(([dx, dy]) => dx === c.dx && dy === c.dy);
  const nonBack = dirs.filter(([dx, dy]) => !(dx === -c.dx && dy === -c.dy));
  const pick = fwd && Math.random() < .7 ? fwd : (nonBack.length ? nonBack : dirs)[Math.floor(Math.random() * (nonBack.length || dirs.length))];
  c.dx = pick[0]; c.dy = pick[1];
}

/* ---------- camera, zoom, resize ---------- */
const mapEl = $('map');
function resize() {
  const w = mapEl.clientWidth, h = mapEl.clientHeight;
  VW = Math.max(60, Math.floor(w / S.zoom)); VH = Math.max(60, Math.floor(h / S.zoom));
  cv.width = VW; cv.height = VH; cv.style.width = VW * S.zoom + 'px'; cv.style.height = VH * S.zoom + 'px';
  ctx.imageSmoothingEnabled = false; $('zoomLbl').textContent = S.zoom + '×';
}
const ZOOMS = [1, 1.5, 2, 2.5, 3, 3.5, 4];
new ResizeObserver(() => { const cx = cam.x + VW / 2, cy = cam.y + VH / 2; resize(); cam.x = cx - VW / 2; cam.y = cy - VH / 2; }).observe(mapEl);
/* Zoom to z, keeping the world point under screen point (sx, sy) still: the cursor, or the middle. */
function setZoom(z, sx, sy) {
  z = Math.max(1, Math.min(4, z)); if (z === S.zoom) return;
  if (sx == null) { sx = mapEl.clientWidth / 2; sy = mapEl.clientHeight / 2; }
  const wx = cam.x + sx / S.zoom, wy = cam.y + sy / S.zoom;
  S.zoom = z; resize(); cam.x = wx - sx / z; cam.y = wy - sy / z; S.follow = false; clampCam();
}
const zoomStep = (dir, sx, sy) => { const i = ZOOMS.indexOf(S.zoom), j = Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 2 : i) + dir)); setZoom(ZOOMS[j], sx, sy); };
function clampCam() { const m = 40; cam.x = Math.max(-m, Math.min(WW - VW + m, cam.x)); cam.y = Math.max(-m, Math.min(WH - VH + m, cam.y)); }
function centerCam() { cam.x = WW / 2 - VW / 2; cam.y = (WH + OY / 2) / 2 - VH / 2; clampCam(); }

/* ---------- navigation ---------- */
let fadeTimer = null;
function setCur(node, then) {
  if (!node || node.pseudo || node.f) return;
  let skipped = [];
  while (node.c.length && node.c[0].c.length && !node.c[0].f && node.c.slice().sort((a, b) => b.s - a.s)[0].s >= node.s * 0.92) { skipped.push(node.n); node = node.c.slice().sort((a, b) => b.s - a.s)[0]; }
  $('fade').classList.add('on'); clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    S.cur = node; S.sel = null; S.follow = false; target = null;
    buildCity(); renderWorld(); centerCam();
    const dd = city.dists[0]; if (dd) { const [x, y] = P((dd.x0 + dd.ix1) / 2, (dd.y0 + dd.iy1) / 2); pl.x = pl.ax = x; pl.y = pl.ay = y; pl.fly = false; }
    trail = []; renderCrumbs(); renderPane(); renderInfo(); renderMoney();
    $('fade').classList.remove('on');
    if (skipped.length) toast('Went straight into ' + node.n + ' · ' + skipped.join(' › ') + ' holds almost nothing else');
    if (then) then();
  }, 190);
}
let target = null;
function flyTo(t) {
  target = t; const [x, y] = P((t.x0 + (t.ix1 || t.x1)) / 2, (t.y0 + (t.iy1 || t.y1)) / 2);
  pl.fly = true; pl.tx = x; pl.ty = y; S.follow = true;
}
function findIn(node) {
  if (!city) return null;
  for (const d of city.dists) { if (d.node === node) return d; for (const l of d.lots) if (l.node === node) return l; }
  const lp = (node.path || '').toLowerCase();
  for (const d of city.dists) for (const l of d.lots) if (!l.node.pseudo && inside(lp, l.node.path.toLowerCase()) && lp !== l.node.path.toLowerCase()) return l;
  for (const d of city.dists) if (!d.node.pseudo && inside(lp, d.node.path.toLowerCase()) && lp !== d.node.path.toLowerCase()) return d;
  for (const d of city.dists) for (const l of d.lots) if (l.node.members && l.node.members.includes(node)) return l;
  return null;
}
function select(node) {
  S.sel = node; const t = findIn(node); if (t) flyTo(t);
  renderInfo(); if (S.mode === 'space') renderPane();
}
function goTo(node) {
  let n = node;
  if (node.loose) { const ch = chain(node.path); n = ch[ch.length - 1]; }
  const view = n.depth >= 2 ? n.parent.parent : ROOT;
  const show = () => { select(node.loose ? node : n); toast((node.loose ? 'Inside ' + n.n + ': ' : 'Found ') + node.n + ' · ' + fmt(node.s)); };
  if (view !== S.cur) setCur(view, show); else show();
}
const up = () => { if (S.cur.parent) setCur(S.cur.parent); };

/* ---------- input on map ---------- */
let down = null, dragged = false;
const wpos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / S.zoom + cam.x, (e.clientY - r.top) / S.zoom + cam.y, r]; };
function hit(wx, wy) {
  for (let k = objs.length - 1; k >= 0; k--) {
    const o = objs[k]; if (!o.lot && !o.d) continue;
    const [A, B, C, D] = corners(o.x0, o.y0, o.x1, o.y1), h = o.h || 6;
    if (wx < D[0] || wx >= B[0]) continue;
    const x = Math.floor(wx);
    if (wy >= yU(x, A, D) - h && wy <= yL(x, C, D)) return o.lot || o.d.lots[0] || null;
  }
  const fx = ((wx - OX) / 8 + (wy - OY) / 4) / 2, fy = ((wy - OY) / 4 - (wx - OX) / 8) / 2;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  if (tx < 0 || ty < 0 || tx >= G || ty >= G) return null;
  const t = tiles[tx][ty]; return t.lot || (t.d ? (t.d.lots[0] || null) : null);
}
mapEl.addEventListener('mousedown', e => { if (e.button !== 0) return; down = [e.clientX, e.clientY]; dragged = false; });
window.addEventListener('mousemove', e => {
  if (down) {
    const dx = e.clientX - down[0], dy = e.clientY - down[1];
    if (dragged || Math.abs(dx) + Math.abs(dy) > 4) { dragged = true; S.follow = false; mapEl.classList.add('drag'); cam.x -= dx / S.zoom; cam.y -= dy / S.zoom; clampCam(); down = [e.clientX, e.clientY]; }
  }
  if (e.target !== cv) { if (S.hover) { S.hover = null; $('tip').hidden = true; } return; }
  const [wx, wy, r] = wpos(e); const tip = $('tip'); S.mouse = [wx, wy];
  const egg = !dragged && window.lifeHover && lifeHover(wx, wy);
  if (egg) { S.hover = null; tip.innerHTML = egg; tip.hidden = false; const mr = mapEl.getBoundingClientRect(); tip.style.left = Math.min(e.clientX - mr.left + 14, mapEl.clientWidth - 290) + 'px'; tip.style.top = (e.clientY - mr.top + 16) + 'px'; return; }
  const l = hit(wx, wy); S.hover = l;
  if (l && !dragged) {
    const n = l.node, d = l.d, share = d.node.s ? Math.round(n.s / Math.max(d.node.s, n.s) * 100) : 0;
    let t2 = n === d.node ? 'Folder in ' + S.cur.n : 'in ' + d.node.n + (n.pseudo ? '' : ' · ' + share + '% of it');
    if (n.members) t2 = n.members.slice(0, 3).map(m => m.n).join(', ') + (n.members.length > 3 ? '…' : '');
    tip.innerHTML = '<div class="t1">' + esc(n.n) + ' · ' + fmt(n.s) + '</div><div class="t2">' + esc(t2) + '</div>' +
      (isProt(n.path) ? '<div class="t2">Protected · ' + OSN + ' needs it</div>' : '') +
      (isPractice(n.path) ? '<div class="t2 safe">Practice files · safe to blow up</div>' : '') +
      (S.mode === 'cleanup' && l.junk.length ? '<div style="color:#a8681a">Junk inside: ' + fmt(l.junk.reduce((a, j) => a + j.s, 0)) + ' · click to mark</div>' : '') +
      '<div class="t2">' + (n.c && n.c.length && !n.pseudo ? 'Double-click to go inside' : 'Click for details') + '</div>';
    tip.hidden = false;
    const mx = e.clientX - mapEl.getBoundingClientRect().left, my = e.clientY - mapEl.getBoundingClientRect().top;
    tip.style.left = Math.min(mx + 14, mapEl.clientWidth - 290) + 'px'; tip.style.top = Math.min(my + 16, mapEl.clientHeight - 90) + 'px';
  } else tip.hidden = true;
});
window.addEventListener('mouseup', e => {
  if (down && !dragged && e.target === cv) {
    const [wx, wy] = wpos(e); const l = (window.lifePlaneClick && lifePlaneClick(wx, wy)) ? null : hit(wx, wy);
    if (l) {
      if (S.mode === 'cleanup' && l.junk.length) { if (window.SFX) SFX.tick(); const on = !l.junk.every(j => j.sel); l.junk.forEach(j => j.sel = on); renderPane(); toast((on ? 'Marked ' : 'Unmarked ') + fmt(l.junk.reduce((a, j) => a + j.s, 0)) + ' of junk in ' + l.node.n); S.sel = l.node; renderInfo(); }
      else select(l.node);
    }
  }
  down = null; dragged = false; mapEl.classList.remove('drag');
});
cv.addEventListener('dblclick', e => {
  const [wx, wy] = wpos(e); const l = hit(wx, wy); if (!l) return;
  const n = l.node.c && l.node.c.length && !l.node.pseudo ? l.node : (!l.d.node.pseudo ? l.d.node : null);
  if (n) setCur(n);
});
/* Touchpads: pinch (sent as ctrl + wheel) zooms toward the fingers, two-finger scroll pans.
   A mouse wheel (whole notches of 120) zooms one step toward the cursor. */
let pinch = 0, pinchT = 0;
mapEl.addEventListener('wheel', e => {
  e.preventDefault();
  const r = mapEl.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  if (e.ctrlKey) {
    if (e.timeStamp - pinchT > 300) pinch = 0; pinchT = e.timeStamp;
    pinch -= e.deltaY * k;
    if (Math.abs(pinch) >= 28) { zoomStep(pinch > 0 ? 1 : -1, sx, sy); pinch = 0; }
    return;
  }
  const wd = e.wheelDeltaY, notch = wd ? wd % 120 === 0 && e.deltaX === 0 : e.deltaMode !== 0;
  if (notch) return zoomStep(e.deltaY < 0 ? 1 : -1, sx, sy);
  S.follow = false; cam.x += e.deltaX * k / S.zoom; cam.y += e.deltaY * k / S.zoom; clampCam();
}, { passive: false });
// Safari on a Mac sends pinch as gesture events instead.
let gScale = 1;
mapEl.addEventListener('gesturestart', e => { e.preventDefault(); gScale = 1; });
mapEl.addEventListener('gesturechange', e => { e.preventDefault(); const r = mapEl.getBoundingClientRect(); if (e.scale / gScale > 1.25 || e.scale / gScale < .8) { zoomStep(e.scale > gScale ? 1 : -1, e.clientX - r.left, e.clientY - r.top); gScale = e.scale; } });
cv.addEventListener('mouseleave', () => { S.hover = null; $('tip').hidden = true; });
mapEl.addEventListener('mouseleave', () => { S.mouse = null; });
mm.addEventListener('click', e => { const r = mm.getBoundingClientRect(); S.follow = false; cam.x = (e.clientX - r.left) / r.width * WW - VW / 2; cam.y = (e.clientY - r.top) / r.height * WH - VH / 2; clampCam(); });
$('zoomIn').onclick = () => zoomStep(1); $('zoomOut').onclick = () => zoomStep(-1);
/* ---------- keyboard ---------- */
cv.tabIndex = 0; cv.setAttribute('aria-label', 'City map. Arrow keys pick a building, Enter goes inside, Delete demolishes junk.');
// Arrow keys: jump to the nearest building on screen in that direction.
function stepSel(dx, dy) {
  if (!city) return;
  const lots = []; city.dists.forEach(d => d.lots.forEach(l => lots.push(l)));
  if (!lots.length) return;
  const cur = S.sel ? findIn(S.sel) : null, from = cur && cur.lots === undefined ? cur : null;
  if (!from) { const big = city.dists.slice().sort((a, b) => b.node.s - a.node.s)[0]; return select((big.lots[0] || big).node); }
  const c = l => P((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2), [fx, fy] = c(from);
  let best = null, bs = 1e9;
  lots.forEach(l => {
    if (l === from) return;
    const [x, y] = c(l), vx = x - fx, vy = y - fy, d = Math.hypot(vx, vy); if (!d) return;
    const cos = (vx * dx + vy * dy) / d; if (cos < .35) return;
    const sc = d * (2.2 - cos); if (sc < bs) { bs = sc; best = l; }
  });
  if (best) { select(best.node); if (window.SFX) SFX.select && SFX.select(); }
}
function keyDemolish() {
  const t = S.sel ? findIn(S.sel) : null, js = t && Array.isArray(t.junk) ? t.junk : [];
  if (js.length) { js.forEach(j => j.sel = true); if (S.mode !== 'cleanup') setMode('cleanup'); else renderPane(); return demolish(); }
  if (JUNK.some(j => j.sel && !j.removed)) return demolish();
  toast('Nothing to demolish here. Only junk and practice files can be blown up: see CLEANUP.');
}
document.addEventListener('keydown', e => {
  const t = e.target, typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal,.cust,.tour')) return;
  if (t.classList && t.classList.contains('row') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault(); const ck = t.querySelector('[data-jck],[data-gck]');
    (e.key === ' ' && ck ? ck : t).click(); return;
  }
  if (t.classList && t.classList.contains('row') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {  // walk the list
    e.preventDefault(); const rows = [...t.closest('.listbox, .pane, body').querySelectorAll('.row')], k = rows.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1);
    if (rows[k]) rows[k].focus(); return;
  }
  const own = t.closest && t.closest('[role=separator],.rsz,.seg,.hangar,.pmenu,select');
  const onMap = t === document.body || t === cv || t === mapEl;
  const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir && !own && (onMap || t.classList.contains('row') === false && t.tagName !== 'BUTTON')) { e.preventDefault(); stepSel(...dir); return; }
  if (e.key === 'Enter' && onMap && S.sel) { e.preventDefault(); const n = S.sel; if (!n.pseudo && !n.f && n.c && n.c.length) setCur(n); else toast(n.n + ' has nothing more inside to show.'); return; }
  if (e.key === 'Delete') { e.preventDefault(); keyDemolish(); return; }
  if (e.key === '?') { e.preventDefault(); if (window.showKeys) showKeys(); return; }
  if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomStep(1); return; }
  if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomStep(-1); return; }
});
document.addEventListener('keydown', e => {
  const typing = e.target.tagName === 'INPUT';
  if (e.key === '/' && !typing) { e.preventDefault(); setMode('search'); }
  else if (e.key === 'Escape' && !typing) up();
  else if (e.key === 'Backspace' && !typing) up();
});

/* ---------- panels ---------- */
let toastT = null;
function toast(s) { const t = $('toast'); t.textContent = s; clearTimeout(toastT); }
function renderCrumbs() {
  const ch = []; let n = S.cur; while (n) { ch.unshift(n); n = n.parent; }
  const el = $('crumbs'); el.innerHTML = '';
  ch.forEach((n, i) => {
    if (i) { const s = document.createElement('span'); s.className = 'sep'; s.textContent = '›'; el.appendChild(s); }
    const b = document.createElement('button'); b.textContent = i === 0 ? rootLabel() : n.n; if (n === S.cur) b.className = 'cur';
    b.onclick = () => setCur(n); el.appendChild(b);
  });
}
function renderDrives() {
  const el = $('drives'); const seen = ROOT.s;
  el.innerHTML = DATA.drives.map(d => {
    const on = d.n.toUpperCase() === DATA.root.toUpperCase(), used = d.total - d.free, pct = Math.round(used / d.total * 100);
    return '<div class="drive ' + (on ? 'on' : 'off') + '" data-n="' + esc(d.n) + '"><div class="dicon"></div><div>' +
      '<div class="dname"><b>' + (MAC ? esc(d.label || d.n) : esc(d.n) + ' Local disk') + '</b><span>' + pct + '% full</span></div>' +
      '<div class="meter' + (pct > 85 ? ' hot' : '') + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="dsub">' + (on ? fmt(d.free) + ' free of ' + fmt(d.total) : 'Not scanned yet') + '</div></div></div>';
  }).join('') + (DATA.drives.length === 1 ? '' : '<div class="note">Click a drive to switch.</div>');
  el.querySelectorAll('.drive.off').forEach(d => d.onclick = () => NATIVE ? APP.switchDrive(d.dataset.n) : toast('Scanning ' + d.dataset.n + ' needs the desktop app.'));
  const used = DRIVE.total - DRIVE.free;
  if (seen < used * 0.95) el.insertAdjacentHTML('beforeend', '<div class="note">The scan could read ' + fmt(seen) + ' of the ' + fmt(used) + ' in use. ' + (MAC ? 'The rest is in folders macOS protects. To see them, give Disk City Full Disk Access in System Settings › Privacy & Security.' : 'The rest is in system folders that need admin rights.') + '</div>');
}
function setMode(m) {
  S.mode = m; document.querySelectorAll('.mb').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  renderPane();
  toast({ space: 'Click a district to see it · double-click to go inside', search: 'Type a name · the plane flies to it', cleanup: 'Junk blinks on the map · click it or tick it to mark', bin: 'Everything here can be restored', apps: 'Pick an app to uninstall it · biggest first' }[m]);
  if (m === 'search') setTimeout(() => { const i = $('q'); if (i) i.focus(); }, 0);
}
document.querySelectorAll('.mb').forEach(b => b.onclick = () => setMode(b.dataset.m));
function row(o) {
  return '<div class="row' + (o.sel ? ' sel' : '') + (o.cls ? ' ' + o.cls : '') + '" tabindex="0"' + (o.attr || '') + '>' + (o.lead || '<span></span>') +
    '<span class="nmw" title="' + esc(o.title || o.name) + '"><span class="nm">' + o.nameHtml + '</span>' + (o.tag ? '<span class="tag">' + o.tag + '</span>' : '') + '</span><span class="sz">' + (o.size || '') + '</span><span class="go">' + (o.go || '') + '</span>' +
    (o.sub ? '<span class="sub">' + esc(o.sub) + '</span>' : '') + (o.share != null ? '<span class="share"><i style="width:' + o.share + '%;background:' + o.col + '"></i></span>' : '') + '</div>';
}
function renderPane() {
  const pane = $('pane'), foot = $('paneFoot'), act = $('modeAct'); foot.innerHTML = ''; act.innerHTML = '';
  if (window.uiRails) uiRails();
  if (S.mode === 'apps') { if (window.renderApps) renderApps(pane, foot, act); return; }
  if (S.mode === 'space') {
    $('modeTitle').textContent = 'FOLDERS';
    if (S.cur.parent) { act.innerHTML = '<button class="pbtn" id="upBtn">↑ UP</button>'; $('upBtn').onclick = up; }
    const ds = city.dists.slice().sort((a, b) => b.node.s - a.node.s), mx = Math.max(...ds.map(d => d.node.s), 1);
    pane.innerHTML = '<div class="note">' + esc(S.cur.path === ROOT.path ? rootLabel() : S.cur.path) + ' · ' + fmt(S.cur.s) + ' in ' + ds.length + ' districts</div>' +
      ds.map((d, i) => {
        const n = d.node, enter = !n.pseudo && n.c.length;
        return row({ attr: ' data-i="' + city.dists.indexOf(d) + '"', sel: S.sel === n, lead: '<span class="sw' + (d.pal.pat ? ' pt' + d.pal.pat : '') + '" style="background-color:' + TXB(n.f ? monoPal(d.pal).r : d.pal.r) + '"></span>', name: n.n, nameHtml: esc(n.n), tag: isProt(n.path) ? 'LOCKED' : '', size: fmt(n.s), go: enter ? '›' : '', share: Math.round(n.s / mx * 100), col: TXB(d.pal.r) });
      }).join('');
    pane.querySelectorAll('.row').forEach(r => {
      const d = city.dists[+r.dataset.i];
      r.onclick = e => { if (e.target.classList.contains('go') && d.node.c.length && !d.node.pseudo) setCur(d.node); else select(d.node); };
      r.ondblclick = () => setCur(d.node);
    });
  } else if (S.mode === 'search') {
    $('modeTitle').textContent = 'FIND FILES';
    pane.innerHTML = '<div class="sbox"><input id="q" placeholder="Type a file or folder name" autocomplete="off" spellcheck="false" value="' + esc(S.q) + '"><div class="hint">Try <b>invoice</b>, <b>ext:mp4</b> or <b>size:>1gb</b></div></div><div id="res"></div><div class="note">Searches folders and files over 100 MB from the last scan.</div>';
    const q = $('q'); q.oninput = () => { S.q = q.value; doSearch(); };
    q.onkeydown = e => { if (e.key === 'Enter' && results[0]) goTo(results[0]); if (e.key === 'Escape') { q.value = ''; S.q = ''; doSearch(); } };
    doSearch();
  } else if (S.mode === 'cleanup') {
    $('modeTitle').textContent = 'FREE SPACE';
    const live = JUNK.filter(j => !j.removed), total = live.reduce((a, j) => a + j.s, 0);
    let html = '<div class="summary">You could free about<div class="big">' + fmt(total) + '</div>from ' + live.length + ' things that are usually safe to remove. Items tagged CHECK FIRST may hold an app’s data.</div>';
    CATS.forEach(cat => {
      const its = live.filter(j => j.cat === cat); if (!its.length) return;
      const s = its.reduce((a, j) => a + j.s, 0), nsel = its.filter(j => j.sel).length;
      html += row({ cls: 'group', attr: ' data-g="' + cat + '"', lead: '<span class="ck ' + (nsel === its.length ? 'on' : nsel ? 'some' : '') + '" data-gck="1"></span>', name: cat, nameHtml: esc(cat), size: fmt(s), go: S.open[cat] ? '▾' : '▸', sub: its.length + (its.length === 1 ? ' item' : ' items') + (nsel ? ' · ' + nsel + ' marked' : '') });
      if (S.open[cat]) its.forEach(j => { html += row({ cls: 'item', attr: ' data-j="' + j.id + '"', lead: '<span class="ck ' + (j.sel ? 'on' : '') + '" data-jck="1"></span>', name: j.name, nameHtml: esc(j.name), tag: j.cat === 'Practice files' ? 'PRACTICE' : checkFirst(j) ? 'CHECK FIRST' : '', size: fmt(j.s), sub: j.dir, title: j.p }); });
    });
    if (!live.length) html += '<div class="empty">No junk left. Nice and tidy.</div>';
    pane.innerHTML = html;
    pane.querySelectorAll('[data-g]').forEach(r => r.onclick = e => {
      const cat = r.dataset.g;
      if (e.target.dataset.gck) { const its = live.filter(j => j.cat === cat), on = !its.every(j => j.sel); its.forEach(j => j.sel = on); }
      else S.open[cat] = !S.open[cat];
      renderPane();
    });
    pane.querySelectorAll('[data-j]').forEach(r => r.onclick = e => {
      const j = JUNK[+r.dataset.j];
      if (e.target.dataset.jck) { j.sel = !j.sel; renderPane(); }
      else { const ch = chain(j.p); const n = ch[ch.length - 1]; goTo(n === ROOT ? ROOT : n); }
    });
    const sel = live.filter(j => j.sel), ss = sel.reduce((a, j) => a + j.s, 0);
    foot.innerHTML = '<div class="foot"><div class="line"><span>Marked</span><b>' + fmt(ss || 0.0001).replace(/^1 KB$/, '0 GB') + '</b></div>' +
      '<button class="pbtn primary wide" id="demo">DEMOLISH → ' + BINN.toUpperCase() + '</button><div class="fnote">' + (NATIVE ? (MAC ? 'Goes to the Trash. Use Put Back in Finder to bring it back.' : 'Goes to the Windows Recycle Bin. You can bring it back from BIN.') : 'Browser preview: nothing on your disk is changed.') + '</div></div>';
    foot.firstChild.insertAdjacentHTML('beforeend', '<label class="calm"><input type="checkbox" id="blast"' + (SET.blast ? ' checked' : '') + '> Nuclear demolish (off: buildings just sink)</label>');
    $('blast').onchange = e => { SET.blast = e.target.checked; localStorage.setItem('dc.settings', JSON.stringify(SET)); };
    $('demo').onclick = demolish;
  } else {
    $('modeTitle').textContent = 'RECYCLE YARD';
    const gone = JUNK.filter(j => j.removed);
    pane.innerHTML = '<div class="summary">The ' + BINN + ' holds<div class="big">' + fmt(binNode.s) + '</div>' + fmt(DATA.bin) + ' was already there before you started.</div>' +
      (gone.length ? gone.map(j => row({ attr: ' data-j="' + j.id + '"', name: j.name, nameHtml: esc(j.name), size: fmt(j.s), go: '↺', sub: 'Restore to ' + j.dir, title: j.p })).join('') : '<div class="empty">Nothing demolished yet. Marked junk ends up here, and you can bring any of it back.</div>') +
      '<div class="note">Space only comes back once you empty the ' + BINN + (MAC ? '' : ' in Windows') + '. Disk City never empties it for you.</div>';
    pane.querySelectorAll('[data-j]').forEach(r => r.onclick = async () => {
      const j = JUNK[+r.dataset.j];
      if (NATIVE) {
        try {
          markOwn([j.p]);
          const n = await APP.restore([{ p: j.p, since: j.at || 0 }]);
          if (!n) { toast('Couldn’t find ' + j.name + ' in the ' + BINN + '. It may have been emptied.'); return; }
        } catch (e) { toast('Couldn’t restore ' + j.name + ': ' + e); return; }
      }
      applyRemove(j, -1); buildCity(); renderWorld(); renderPane(); renderMoney(); toast('Restored ' + j.name + ' · ' + fmt(j.s));
    });
  }
}
let results = [];
function doSearch() {
  const v = S.q.toLowerCase().trim(), out = $('res'); if (!out) return;
  if (!v) { results = []; out.innerHTML = ''; return; }
  if (window.lifeSearch) lifeSearch(v);
  let ext = null, gt = null, lt = null; const words = [];
  v.split(/\s+/).forEach(t => {
    let m;
    if (t.startsWith('ext:')) ext = t.slice(4).replace(/^\./, '');
    else if ((m = t.match(/^size:([<>])(\d+(?:\.\d+)?)(gb|mb|kb)?$/))) { const mult = m[3] === 'gb' ? 1024 : m[3] === 'kb' ? 1 / 1024 : 1; (m[1] === '>' ? (gt = +m[2] * mult) : (lt = +m[2] * mult)); }
    else words.push(t);
  });
  results = ALL.filter(n => {
    const nm = n.n.toLowerCase();
    return !n.pseudo && words.every(w => nm.includes(w)) && (!ext || nm.endsWith('.' + ext)) && (gt == null || n.s > gt) && (lt == null || n.s < lt);
  }).sort((a, b) => b.s - a.s).slice(0, 60);
  out.innerHTML = results.length ? results.map((n, i) => row({ attr: ' data-r="' + i + '"', lead: '<span class="fi' + (n.f ? ' file' : '') + '"></span>', name: n.n, nameHtml: esc(n.n), size: fmt(n.s), sub: n.path.slice(0, n.path.length - n.n.length - 1), title: n.path })).join('')
    : '<div class="empty">No matches in the saved scan.</div>';
  out.querySelectorAll('[data-r]').forEach(r => r.onclick = () => goTo(results[+r.dataset.r]));
}
function renderInfo() {
  const el = $('info'), n = S.sel;
  if (!n) { el.innerHTML = '<div class="nm">' + esc(S.cur.n === ROOT.n ? ROOT.n + '\\' : S.cur.n) + '</div><div class="kv"><span>Size</span><span>' + fmt(S.cur.s) + '</span></div><div class="kv"><span>Files</span><span>' + (S.cur.k || 0).toLocaleString() + '</span></div><p style="color:var(--muted);margin:8px 0 0">Click a building to see what it is. Double-click to go inside.</p>'; return; }
  const par = n.parent || S.cur, share = par && par.s ? Math.round(n.s / par.s * 100) : 0, enter = !n.pseudo && !n.f && n.c && n.c.length;
  const t = findIn(n), junkS = !t ? 0 : Array.isArray(t.junk) ? t.junk.reduce((a, j) => a + j.s, 0) : (t.junk || 0);
  el.innerHTML = '<div class="pt"><canvas id="ptc" width="112" height="84" aria-hidden="true"></canvas><div><div class="nm">' + esc(n.n) + '</div><div class="pt-k">' + (n.f ? 'Single file' : n.pseudo ? 'Group' : 'Folder') + ' · ' + fmt(n.s) + '</div></div></div>' +
    '<div class="kv"><span>Kind</span><span>' + (n.f ? 'File' : n.pseudo ? 'Group' : 'Folder') + '</span></div>' +
    '<div class="kv"><span>Size</span><span>' + fmt(n.s) + '</span></div>' +
    (par ? '<div class="kv"><span>Share of ' + esc((p => p.length > 12 ? p.slice(0, 11) + '…' : p)(par === ROOT ? rootLabel() : par.n)) + '</span><span>' + share + '%</span></div>' : '') +
    (n.k ? '<div class="kv"><span>Files</span><span>' + n.k.toLocaleString() + '</span></div>' : '') +
    (n.m ? '<div class="kv"><span>Changed</span><span>' + esc(n.m) + '</span></div>' : '') +
    (n.members ? '<div class="path">Includes ' + esc(n.members.slice(0, 6).map(m => m.n).join(', ')) + (n.members.length > 6 ? ' and ' + (n.members.length - 6) + ' more' : '') + '</div>' : '') +
    (!n.pseudo ? '<div class="path">' + esc(n.path) + '</div>' : '') +
    (isProt(n.path) ? '<div class="lockd">Protected. ' + OSN + ' needs this, so Disk City won\'t touch it.</div>' : isPractice(n.path) ? '<div class="safe">Practice files made by Disk City. Safe to blow up.</div>' : junkS ? '<div class="warn">' + fmt(junkS) + ' of junk inside. See Cleanup.</div>' : '') +
    '<div class="btns">' + (enter ? '<button class="pbtn" id="goIn">GO INSIDE</button>' : '') + (!n.pseudo ? '<button class="pbtn" id="cp">COPY PATH</button>' : '') + (NATIVE && !n.pseudo ? '<button class="pbtn" id="rv">SHOW IN ' + FM.toUpperCase() + '</button>' : '') + '</div>';
  drawPortrait($('ptc'), t);
  if (enter) $('goIn').onclick = () => setCur(n);
  if (NATIVE && !n.pseudo) $('rv').onclick = () => APP.reveal(n.path).catch(e => toast('Couldn’t open ' + FM + ': ' + e));
  if (!n.pseudo) $('cp').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(n.path).then(() => toast('Copied ' + n.path), () => toast(n.path)); };
}
/* A framed close-up of the selected block, drawn with the same pixel code as the map. */
const PTW = document.createElement('canvas'); PTW.width = WW; PTW.height = WH;
function drawPortrait(cnv, t) {
  if (!cnv || !t) return;
  const pc = PTW.getContext('2d'); pc.clearRect(0, 0, WW, WH);
  const lots = t.lots ? t.lots : [t], set = new Set(lots), x0 = t.x0, y0 = t.y0, x1 = t.ix1 || t.x1, y1 = t.iy1 || t.y1;
  const pal = (t.d || t).pal; BLD = true; groundSpan(pc, x0, y0, x1, y1, pal.g); BLD = false;
  let top = 0; objs.forEach(o => { if (o.lot && set.has(o.lot)) { if (o.kind === 'tree') tree(pc, o); else { box(pc, o); top = Math.max(top, o.h); } } });
  const [A, B, C, D] = corners(x0, y0, x1, y1), bx = D[0] - 2, by = A[1] - top - 12, bw = B[0] - D[0] + 4, bh = C[1] - by + 3;
  const c2 = cnv.getContext('2d'); c2.imageSmoothingEnabled = false;
  c2.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--water').trim() || '#3b78c2'; c2.fillRect(0, 0, cnv.width, cnv.height);
  const k = Math.max(.5, Math.min(cnv.width / bw, cnv.height / bh)), s = k >= 1 ? Math.floor(k) : k;
  const dw = bw * s, dh = bh * s; c2.drawImage(PTW, bx, by, bw, bh, Math.round((cnv.width - dw) / 2), Math.round((cnv.height - dh) / 2), dw, dh);
}
function renderMoney() {
  const used = DRIVE.total - DRIVE.free;
  const res = (ic, label, val) => '<span class="res" title="' + label + '"><i class="ic ic-' + ic + '"></i><small>' + label + '</small><b>' + val + '</b></span>';
  $('money').innerHTML = res('free', 'FREE', fmt(DRIVE.free)) + res('used', 'USED', fmt(used)) + res('bin', BINN.toUpperCase(), fmt(binNode.s)) + res('files', 'FILES', DATA.files.toLocaleString()) +
    '<span class="m-note">' + (window.LIVE ? '<span class="live" title="The city follows changes on the drive as they happen">● LIVE</span> ' : '') + 'Scanned ' + esc(DATA.at) + ' in ' + DATA.secs + 's' + (window.TURBO ? ' (turbo)' : '') +
    (NATIVE ? ' <button class="pbtn" id="rescan">RESCAN</button>' + (APP.windows ? '<button class="pbtn" id="turbo" title="Reads the drive’s file table directly. Much faster; Windows asks for admin permission first.">TURBO</button>' : '') : ' · browser preview') + '</span>';
  if (NATIVE) { $('rescan').onclick = () => APP.rescan(); if ($('turbo')) $('turbo').onclick = () => APP.turbo(); }
}

/* ---------- live updates ---------- */
// What Disk City itself just moved: the watcher sees that too, and it is already counted.
let ownUntil = 0; const ownPaths = [];
const markOwn = window.markOwn = ps => { ownUntil = Date.now() + 45000; ps.forEach(p => ownPaths.push(p.toLowerCase())); };
let liveT = null, liveBig = 0;
window.applyDiskChanges = ev => {
  const now = Date.now(); if (now > ownUntil) ownPaths.length = 0;
  let mine = 0;
  (ev.changes || []).forEach(c => {
    const lp = c.p.toLowerCase();
    if (now < ownUntil && (ownPaths.some(o => inside(lp, o) || inside(o, lp)) || inside(lp, binNode.path.toLowerCase()))) return;
    const ch = chain(c.p); ch.forEach(n => { n.s = Math.max(0, n.s + c.d); });
    if (ch.includes(S.cur)) { mine += Math.abs(c.d); if (Math.abs(c.d) >= 100) liveBig = c; }
  });
  if (ev.drives) { DATA.drives = ev.drives; const d = ev.drives.find(x => x.n.toUpperCase() === DATA.root.toUpperCase()); if (d) Object.assign(DRIVE, d); }
  renderMoney();
  if (mine > Math.max(5, S.cur.s * .002)) {
    clearTimeout(liveT);
    liveT = setTimeout(function redraw() {
      if (busy || sinkJob || (window.LIFE && LIFE.bomb)) { liveT = setTimeout(redraw, 1500); return; }
      const sel = S.sel; buildCity(); renderWorld(); S.sel = sel; renderPane(); renderInfo();
      if (liveBig) { toast(baseName(liveBig.p) + (liveBig.d > 0 ? ' grew by ' : ' shrank by ') + fmt(Math.abs(liveBig.d))); liveBig = 0; }
    }, 1200);
  }
};

/* ---------- confirm dialog ---------- */
function ask(title, body, okLabel) {
  return new Promise(done => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mdl" role="dialog" aria-modal="true" aria-labelledby="mdlT"><div class="hd" id="mdlT">' + esc(title) + '</div><div class="mdl-b">' + body + '</div>' +
      '<div class="mdl-a"><button class="pbtn" data-a="0">CANCEL</button><button class="pbtn primary" data-a="1">' + esc(okLabel) + '</button></div></div>';
    const close = v => { m.remove(); document.removeEventListener('keydown', key, true); done(v); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } };
    m.addEventListener('click', e => { if (e.target === m) close(false); const a = e.target.closest('[data-a]'); if (a) close(a.dataset.a === '1'); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(m); m.querySelector('[data-a="1"]').focus();
  });
}

/* ---------- demolish ---------- */
let busy = false;
async function demolish() {
  if (busy) return;
  let sel = JUNK.filter(j => j.sel && !j.removed); if (!sel.length) { toast('Mark some junk first: tick it here or click a blinking building.'); return; }
  let note = ' (browser preview: your files are untouched). Restore it any time from BIN.';
  // One question before anything is removed, every time.
  const sum = sel.reduce((a, j) => a + j.s, 0);
  const list = sel.slice(0, 6).map(j => '<li>' + esc(j.name) + ' <span>' + fmt(j.s) + '</span></li>').join('') + (sel.length > 6 ? '<li>and ' + (sel.length - 6) + ' more</li>' : '');
  const yes = await ask('ARE YOU SURE?', '<p>Move ' + sel.length + (sel.length === 1 ? ' item' : ' items') + ', <b>' + fmt(sum) + '</b>, to the ' + BINN + '?</p><ul class="mdl-l">' + list + '</ul>' +
    (NATIVE ? '<p>Temp and cache folders stay, and only what’s inside them moves. Files in use are skipped. ' + (MAC ? 'You can bring everything back with Put Back in the Trash in Finder.' : 'You can bring everything back from BIN or from the Recycle Bin in Windows.') + '</p>'
      : '<p>This is the browser preview, so nothing on your disk will change.</p>'), 'YES, MOVE TO BIN');
  if (!yes) return;
  if (NATIVE) {
    busy = true; toast('Moving ' + sel.length + (sel.length === 1 ? ' item…' : ' items…'));
    let res;
    markOwn(sel.map(j => j.p));
    try { res = await APP.trash(sel.map(j => ({ p: j.p, contents: j.cat === 'Temp files' || j.cat === 'Caches' }))); }
    catch (e) { busy = false; toast('Nothing was moved: ' + e); return; }
    const bad = [], partial = [];
    res.forEach((r, i) => { const j = sel[i]; if (r.ok) { j.at = r.at; if (r.failed) partial.push(j); } else { j.sel = false; bad.push(j.name + ': ' + (r.err || 'couldn’t be moved')); } });
    sel = sel.filter(j => j.at);
    note = '.' + (partial.length ? ' Some files were in use and stayed.' : '') + (bad.length ? ' ' + bad.length + ' couldn’t be moved (' + bad[0] + ').' : '') + ' Restore it any time from BIN.';
    busy = false;
    if (!sel.length) { renderPane(); toast('Nothing was moved. ' + bad[0]); return; }
  }
  const lots = new Map();
  city.dists.forEach(d => d.lots.forEach(l => { const s = l.junk.filter(j => j.sel).reduce((a, j) => a + j.s, 0); if (s > 0) lots.set(l, Math.min(0.92, s / Math.max(l.node.s, s))); }));
  const total = sel.reduce((a, j) => a + j.s, 0);
  const finish = () => { if (total >= 10240 && window.lifeFireworks) lifeFireworks(); sel.forEach(j => applyRemove(j, 1)); window.LASTBOMB = { items: sel.slice(), at: Date.now() }; sinkJob = null; buildCity(); renderWorld(); renderPane(); renderMoney(); renderInfo(); toast(fmt(total) + ' moved to the ' + BINN + note); };
  if (!lots.size) { // small junk with no marked building in view: aim at the block or district that holds it
    const under = (a, b) => inside(b.toLowerCase(), a.toLowerCase());
    sel.forEach(j => {
      let hit = null;
      city.dists.forEach(d => d.lots.forEach(l => { if (!hit && l.node.path && under(l.node.path, j.p)) hit = l; }));
      if (!hit) city.dists.forEach(d => { if (!hit && d.lots.length && d.node.path && under(d.node.path, j.p)) hit = d.lots[0]; });
      if (hit && !lots.has(hit)) lots.set(hit, 0.04);
    });
  }
  if (!lots.size) return finish();
  const first = lots.keys().next().value; flyTo(first);
  const sink = () => { sinkJob = { lots, t: 0, done: finish }; };
  if (window.lifeBomb && SET.blast) lifeBomb([...lots.keys()], sink); else sink();
}

/* ---------- frame loop ---------- */
// Next stop for the touring and wandering plane: district centres (biggest first) or a random block.
function waypoint(mode) {
  const ds = city.dists.filter(d => d.lots.length); if (!ds.length) return [pl.ax, pl.ay];
  if (mode === 'tour') { pl.ti = ((pl.ti || 0) + 1) % ds.length; const d = ds[pl.ti]; return P((d.x0 + d.ix1) / 2, (d.y0 + d.iy1) / 2); }
  const d = ds[Math.floor(Math.random() * ds.length)], l = d.lots[Math.floor(Math.random() * d.lots.length)];
  return P((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2);
}
function update() {
  S.time++;
  if (!(window.LIFE && LIFE.loop > 0)) {
  let gx, gy, sp, k = .06;
  const mode = SET.plane || 'circle';
  if (pl.fly) { gx = pl.tx; gy = pl.ty; sp = 2.6; }
  else if (mode === 'cursor' && S.mouse && !down) {
    // chase the mouse; once there, circle tightly round it
    const mx = S.mouse[0], my = S.mouse[1] + ALT, d = Math.hypot(mx - pl.x, my - pl.y);
    if (d < 14) { pl.oa += .1; gx = mx + Math.cos(pl.oa) * 9; gy = my + Math.sin(pl.oa) * 4.5; sp = 1.4; }
    else { gx = mx; gy = my; sp = Math.min(4.4, 1.3 + d * .028); pl.oa = Math.atan2(pl.y - my, pl.x - mx); }
    k = .1; pl.ax = mx; pl.ay = my;
  } else if (mode === 'eight') { pl.oa += .011; const a = pl.oa + .35; gx = pl.ax + Math.sin(a) * 74; gy = pl.ay + Math.sin(a * 2) * 24; sp = 1.5; }
  else if (mode === 'tour' || mode === 'wander') {
    if (!pl.wp || Math.hypot(pl.wp[0] - pl.x, pl.wp[1] - pl.y) < 14) pl.wp = waypoint(mode);
    [gx, gy] = pl.wp; sp = mode === 'tour' ? 2 : 1.25; k = mode === 'tour' ? .05 : .035;
  } else {
    pl.oa += .02; gx = pl.ax + Math.cos(pl.oa) * 26; gy = pl.ay + Math.sin(pl.oa) * 13; sp = 1.1;
    if (mode === 'stunts' && SET.motion !== 'reduced' && window.LIFE && S.time % 360 === 180) { LIFE.loop = 70; LIFE.loopA = Math.atan2(pl.vy, pl.vx); }
  }
  const dx = gx - pl.x, dy = gy - pl.y, dd = Math.hypot(dx, dy) || 1;
  pl.vx += (dx / dd * sp - pl.vx) * k; pl.vy += (dy / dd * sp - pl.vy) * k; pl.x += pl.vx; pl.y += pl.vy;
  if (pl.fly && dd < 6) { pl.fly = false; pl.ax = pl.tx; pl.ay = pl.ty; pl.oa = Math.atan2((pl.y - pl.ay) / 13, (pl.x - pl.ax) / 26); pl.wp = null; if (mode === 'cursor') S.follow = false; }
  }
  if (S.time % 2 === 0) trail.push({ x: pl.x - pl.vx * 6, y: pl.y - ALT - pl.vy * 6, l: 1 });
  trail.forEach(t => { t.l -= .018; t.y -= .05; }); trail = trail.filter(t => t.l > 0);
  if (S.follow) { cam.x += (pl.x - VW / 2 - cam.x) * .05; cam.y += (pl.y - ALT - VH / 2 - cam.y) * .05; clampCam(); }
  cars.forEach(c => { c.t += c.sp; if (c.t >= 1) { c.t = 0; c.x += c.dx; c.y += c.dy; turn(c); } });
  if (sinkJob) {
    sinkJob.t = Math.min(1, sinkJob.t + .015);
    sinkJob.lots.forEach((f, l) => { const [x, y] = P((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2); for (let i = 0; i < 3; i++) dust.push({ x: x - 10 + Math.random() * 20, y: y - Math.random() * 8, vx: (Math.random() - .5) * .8, vy: -Math.random() * .6, l: 1 }); });
    renderWorld();
    if (sinkJob.t >= 1) { const f = sinkJob.done; setTimeout(f, 250); sinkJob.t = 1.0001; sinkJob.done = () => { }; }
  }
  dust.forEach(p => { p.x += p.vx; p.y += p.vy; p.l -= .025; }); dust = dust.filter(p => p.l > 0);
  if (window.lifeUpdate) lifeUpdate();
  if (window.isleUpdate) isleUpdate();
}
function outlineLot(l, col, dashed) {
  objs.forEach(o => {
    if (o.lot !== l || o.kind === 'tree') return;
    const i = o.kind === 'house' ? .25 : .125, [A, B, C, D] = corners(o.x0 + i, o.y0 + i, o.x1 - i, o.y1 - i), h = o.h;
    for (let x = D[0]; x < B[0]; x++) { if (dashed && (x >> 1) % 2) continue; px(ctx, x, yU(x, A, D) - h, 1, 1, col); px(ctx, x, yL(x, C, D) - h, 1, 1, col); }
  });
  if (!objs.some(o => o.lot === l && o.kind !== 'tree')) {
    const [A, B, C, D] = corners(l.x0, l.y0, l.x1, l.y1);
    for (let x = D[0]; x < B[0]; x++) { if (dashed && (x >> 1) % 2) continue; px(ctx, x, yU(x, A, D), 1, 1, col); px(ctx, x, yL(x, C, D), 1, 1, col); }
  }
}
function barrier(x, y) {
  for (let i = 0; i < 9; i++) { px(ctx, x + i, y, 1, 3, (i >> 1) % 2 ? '#22211c' : '#f2c94c'); }
  px(ctx, x, y + 3, 1, 3, '#22211c'); px(ctx, x + 8, y + 3, 1, 3, '#22211c');
}
function draw() {
  const cx = Math.round(cam.x), cy = Math.round(cam.y);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = TX('#3b78c2'); ctx.fillRect(0, 0, VW, VH);
  ctx.drawImage(world, -cx, -cy);
  ctx.translate(-cx, -cy);
  const fr = Math.floor(S.time / 20);
  for (let i = 0; i < 26 && waterPts.length; i++) { const p = waterPts[h2(i, fr, 3) % waterPts.length]; px(ctx, p[0] - 3 + h2(i, fr, 5) % 7, p[1] - 1 + h2(i, fr, 6) % 3, 1, 1, '#e6f1fb'); }
  if (window.isleDraw) isleDraw(ctx);
  if (window.lifeCars) lifeCars(ctx); else cars.forEach(c => { const [x, y] = P(c.x + .5 + c.dx * c.t, c.y + .5 + c.dy * c.t); px(ctx, Math.round(x) - 1, Math.round(y) - 1, 3, 2, c.col); px(ctx, Math.round(x) - 1, Math.round(y) + 1, 3, 1, '#22211c'); });
  if (window.lifeDraw) lifeDraw(ctx);
  if (S.mode === 'cleanup' && city) city.dists.forEach(d => d.lots.forEach(l => {
    if (!l.junk.length) return;
    const marked = l.junk.some(j => j.sel);
    if (marked) outlineLot(l, (S.time >> 4) % 2 ? '#e0403a' : '#ff8a7a', false);
    if (((S.time >> 4) + l.x0) % 3) { const [x, y] = P((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2); barrier(x - 4, y - l.maxH - 10); }
  }));
  if (window.qolDraw) qolDraw(ctx);
  if (S.hover) outlineLot(S.hover, '#ffffff', false);
  const selT = S.sel ? findIn(S.sel) : null;
  if (selT && selT.lots === undefined && (S.time >> 4) % 2) outlineLot(selT, '#ffe066', true);
  dust.forEach(p => { const a = p.l > .66 ? .9 : p.l > .33 ? .6 : .3; ctx.globalAlpha = a; px(ctx, Math.round(p.x), Math.round(p.y), 2, 2, '#c9b894'); }); ctx.globalAlpha = 1;
  const ang = Math.atan2(pl.vy, pl.vx);
  drawSprite(PSHADOW, pl.x, pl.y, ang, .22);
  trail.forEach(t => { const a = t.l > .66 ? .85 : t.l > .33 ? .55 : .25, s = t.l > .5 ? 2 : 3; ctx.globalAlpha = a; px(ctx, Math.round(t.x - s / 2), Math.round(t.y - s / 2), s, s, t.col || '#ffffff'); }); ctx.globalAlpha = 1;
  drawSprite(PLANE, pl.x, pl.y - ALT, ang, 1);
  // spinning propellers, at each engine of the chosen plane
  const pr = (S.time >> 1) % 2, sa = snapA(ang), ca = Math.cos(sa), sn = Math.sin(sa), cr = PLANE.craft;
  if (cr) cr.props.forEach(([qx, qy]) => {
    const ox = qx - Math.floor(cr.w / 2) + .5, oy = qy - Math.floor(cr.h / 2) + .5, hx = pl.x + ox * ca - oy * sn, hy = pl.y - ALT + ox * sn + oy * ca;
    for (let k = -(pr ? 3 : 1); k <= (pr ? 3 : 1); k++) px(ctx, Math.round(hx - sn * k), Math.round(hy + ca * k), 1, 1, '#22211c');
  });
  if (window.battleDraw) battleDraw(ctx);
  if (window.lifeTop) lifeTop(ctx);
  if (window.isleTop) isleTop(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  placeOverlays();
}
function toScreen(wx, wy) { return [(wx - cam.x) * S.zoom, (wy - cam.y) * S.zoom]; }
const labelEls = [];
function placeOverlays() {
  const box = $('labels'), placed = [];
  const ds = city ? city.dists.slice().sort((a, b) => b.node.s - a.node.s) : [];
  let n = 0;
  ds.forEach(d => {
    const area = (d.ix1 - d.x0) * (d.iy1 - d.y0); if (area < 4 || n >= 14) return;
    const [wx, wy] = P((d.x0 + d.ix1) / 2, (d.y0 + d.iy1) / 2), [sx, sy] = toScreen(wx, wy - d.maxH - 6);
    const nm = d.node.n.length > 18 ? d.node.n.slice(0, 17) + '…' : d.node.n, w = (nm.length + fmt(d.node.s).length) * 7.5 + 24, rect = [sx - w / 2, sy - 22, sx + w / 2, sy];
    if (placed.some(r => !(rect[2] < r[0] || rect[0] > r[2] || rect[3] < r[1] || rect[1] > r[3]))) return;
    if (sx < -50 || sy < 0 || sx > mapEl.clientWidth + 50 || sy > mapEl.clientHeight + 30) return;
    placed.push(rect);
    let el = labelEls[n]; if (!el) { el = document.createElement('div'); el.className = 'lbl'; box.appendChild(el); labelEls[n] = el; }
    const html = '<b>' + esc(nm) + '</b><s>' + fmt(d.node.s) + '</s>';
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
    el.className = 'lbl' + (isProt(d.node.path) ? ' lock' : isPractice(d.node.path) ? ' safe' : '');
    el.style.left = Math.round(sx) + 'px'; el.style.top = Math.round(sy) + 'px'; el.style.display = '';
    n++;
  });
  for (let i = n; i < labelEls.length; i++) labelEls[i].style.display = 'none';
  const mk = $('marker');
  if (target && (pl.fly || S.sel)) {
    const [wx, wy] = P((target.x0 + (target.ix1 || target.x1)) / 2, (target.y0 + (target.iy1 || target.y1)) / 2);
    const [sx, sy] = toScreen(wx, wy - (target.maxH || 0) - 4 + Math.round(Math.sin(S.time / 8) * 2));
    mk.hidden = false; mk.style.left = Math.round(sx) + 'px'; mk.style.top = Math.round(sy) + 'px';
    const txt = pl.fly ? Math.round(Math.hypot(pl.x - wx, pl.y - wy) * 2.5) + ' M' : target.node.n.slice(0, 22) + ' · ' + fmt(target.node.s);
    if ($('mkTxt').textContent !== txt) $('mkTxt').textContent = txt;
  } else mk.hidden = true;
}
function drawMini() {
  mctx.imageSmoothingEnabled = true; mctx.drawImage(world, 0, 0, mm.width, mm.height);
}
function drawMiniView() {
  drawMini(); mctx.strokeStyle = '#fff'; mctx.lineWidth = 2;
  mctx.strokeRect(cam.x / 2, cam.y / 2, VW / 2, VH / 2);
  mctx.fillStyle = TX('#d23a2e'); mctx.fillRect(pl.x / 2 - 2, pl.y / 2 - 2, 4, 4);
}
let lastT = 0, acc = 0;
function loop(now) {
  // Fixed 60 Hz simulation so motion speed is the same on 60, 144 or 160 Hz screens.
  if (!lastT) lastT = now || 0;
  acc = Math.min(acc + ((now || 0) - lastT), 100); lastT = now || 0;
  let stepped = false;
  while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; stepped = true; if (S.time % 6 === 0) drawMiniView(); }
  if (stepped) draw();
  requestAnimationFrame(loop);
}

/* ---------- clock ---------- */
function tick() { const d = new Date(); $('clock').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
tick(); setInterval(tick, 15000);

/* ---------- start ---------- */
resize(); buildCity(); renderWorld(); centerCam();
{ const d = city.dists[0]; if (d) { const [x, y] = P((d.x0 + d.ix1) / 2, (d.y0 + d.iy1) / 2); pl.x = pl.ax = x; pl.y = pl.ay = y; } }
renderCrumbs(); renderDrives(); renderPane(); renderInfo(); renderMoney();
toast('Click a district to see it · double-click to go inside · drag to look around');
requestAnimationFrame(loop);
window.__cityReady = true;
// Practice files already on disk from an earlier run: list them in Cleanup again.
if (NATIVE && APP.practiceInfo) APP.practiceInfo().then(i => { if (i && i.items.length && addPractice(i, true)) { buildCity(); renderWorld(); renderPane(); } }).catch(() => { });
