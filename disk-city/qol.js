'use strict';
/* Disk City: quality of life.
   Back / forward between folders · right-click menu on buildings and list rows · undo the last demolish ·
   what changed since the previous scan · instant search over every file (desktop app).
   Loaded after ui.js; it wraps a few of the city's global functions. */
(function () {
  const lowP = p => (p || '').toLowerCase();
  const parentOf = p => { const i = p.lastIndexOf(SEP); return i > 0 ? p.slice(0, i) : p; };
  const depthOf = p => p.slice(ROOT.path.length).split(SEP).filter(Boolean).length;

  /* ---------- back / forward ---------- */
  const H = { back: [], fwd: [] }; let nav = false;
  const baseSetCur = window.setCur;
  window.setCur = function (node) {
    if (!nav && node && node !== S.cur && !node.pseudo && !node.f) { H.back.push(S.cur); if (H.back.length > 60) H.back.shift(); H.fwd.length = 0; }
    nav = false; const r = baseSetCur.apply(this, arguments); setTimeout(navBtns, 230); return r;
  };
  function go(dir) {
    const from = dir < 0 ? H.back : H.fwd, to = dir < 0 ? H.fwd : H.back;
    let n = from.pop(); while (n && n === S.cur) n = from.pop();
    if (!n) return; to.push(S.cur); nav = true; setCur(n);
  }
  window.navGo = go;
  $('crumbs').insertAdjacentHTML('beforebegin', '<div class="navb"><button class="pbtn sq" id="navBack" title="Back  (Alt+←, mouse back button)" aria-label="Back">◀</button><button class="pbtn sq" id="navFwd" title="Forward  (Alt+→, mouse forward button)" aria-label="Forward">▶</button></div>');
  $('navBack').onclick = () => go(-1); $('navFwd').onclick = () => go(1);
  function navBtns() { $('navBack').disabled = !H.back.length; $('navFwd').disabled = !H.fwd.length; }
  navBtns();
  window.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); go(-1); } else if (e.button === 4) { e.preventDefault(); go(1); } });
  window.addEventListener('keydown', e => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); go(e.key === 'ArrowLeft' ? -1 : 1); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/input|textarea/i.test(e.target.tagName) && window.LASTBOMB) { e.preventDefault(); undo(); }
  });

  /* ---------- right-click menu ---------- */
  if (CATS.indexOf('Marked by you') < 0) CATS.push('Marked by you');
  S.open['Marked by you'] = true;
  const menu = document.createElement('div'); menu.className = 'ctx'; menu.setAttribute('role', 'menu'); menu.hidden = true; document.body.appendChild(menu);
  const closeMenu = () => { menu.hidden = true; };
  document.addEventListener('mousedown', e => { if (!menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); closeMenu(); } }, true);
  window.addEventListener('blur', closeMenu);

  const MAIN_DIRS = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'movies', 'onedrive', 'appdata', 'library', 'favorites', 'contacts', 'saved games', 'links', 'searches', '3d objects', 'applications'];
  // Why something can't be removed, or '' when it can.
  function blocked(t) {
    if (!t.path || t.pseudo) return 'A group of small folders';
    if (lowP(t.path) === lowP(ROOT.path)) return 'The whole drive';
    if (isProt(t.path)) return OSN + ' needs it';
    if (depthOf(t.path) < 2) return 'Top-level folders stay';
    if (inside(lowP(t.path), lowP(binNode.path))) return 'Already in the ' + BINN;
    // the same folders the desktop app's safety check refuses
    const parts = lowP(t.path).slice(ROOT.path.length).split(SEP).filter(Boolean);
    if (parts[0] === 'users' && parts.length <= 2) return 'A whole user folder';
    if (parts[0] === 'users' && parts.length === 3 && MAIN_DIRS.includes(parts[2])) return 'One of your main folders';
    if (parts[0] === 'users' && parts.length === 4 && parts[2] === 'appdata' && ['local', 'roaming', 'locallow'].includes(parts[3])) return 'A whole AppData folder';
    if (MAC && parts[0] === 'users' && parts.length === 4 && parts[2] === 'library') return 'Part of your Library';
    return '';
  }
  function markJunk(t) {
    let j = JUNK.find(x => lowP(x.p) === lowP(t.path) && !x.removed);
    if (!j) {
      const name = baseName(t.path);
      j = { id: JUNK.length, p: t.path, s: t.s, m: '', cat: 'Marked by you', name, dir: parentOf(t.path), sel: true, removed: false };
      JUNK.push(j);
    }
    j.sel = true;
    buildCity(); renderWorld(); renderPane(); renderInfo();
    return j;
  }
  async function demolishOne(t) {
    const before = JUNK.filter(x => x.sel && !x.removed);
    JUNK.forEach(x => { x.sel = false; });
    const j = markJunk(t);
    await demolish();
    before.forEach(x => { if (!x.removed && x !== j) x.sel = true; });
    if (!j.removed && j.cat === 'Marked by you') j.sel = false;
    renderPane();
  }
  function openMenu(t, x, y) {
    const why = blocked(t), dir = !t.f;
    const items = [
      ['Open', () => NATIVE ? APP.open(t.path).catch(e => toast('Couldn’t open it: ' + e)) : toast('Opening files needs the desktop app.'), t.pseudo],
      ['Show in ' + FM, () => NATIVE ? APP.reveal(t.path).catch(e => toast('Couldn’t open ' + FM + ': ' + e)) : toast('This needs the desktop app.'), t.pseudo],
      ['Copy path', () => { navigator.clipboard && navigator.clipboard.writeText(t.path).then(() => toast('Copied ' + t.path), () => toast(t.path)); }, t.pseudo],
      t.node && dir && t.node.c && t.node.c.length && !t.node.pseudo ? ['Go inside', () => setCur(t.node)] : null,
      '-',
      ['Mark as junk', () => { markJunk(t); toast('Marked ' + baseName(t.path) + ' · ' + fmt(t.s) + '. It’s in Cleanup under “Marked by you”.'); }, why],
      ['Demolish…', () => demolishOne(t), why],
    ].filter(Boolean);
    menu.innerHTML = '<div class="ctx-hd">' + esc(t.pseudo ? t.name : baseName(t.path)) + ' <span>' + fmt(t.s) + '</span></div>' + items.map((it, i) => it === '-' ? '<hr>' :
      '<button role="menuitem" data-k="' + i + '"' + (it[2] ? ' disabled title="' + esc(typeof it[2] === 'string' ? it[2] : '') + '"' : '') + '>' + esc(it[0]) + (typeof it[2] === 'string' && it[2] ? '<small>' + esc(it[2]) + '</small>' : '') + '</button>').join('');
    menu.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { closeMenu(); items[+b.dataset.k][1](); });
    menu.hidden = false;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.min(x, innerWidth - w - 6) + 'px'; menu.style.top = Math.min(y, innerHeight - h - 6) + 'px';
    const first = menu.querySelector('button:not([disabled])'); if (first) first.focus();
  }
  const fromNode = n => ({ path: n.path, name: n.n, s: n.s, f: !!n.f, pseudo: !!n.pseudo, node: n });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault(); if (window.BATTLE && BATTLE.on) return;
    const [wx, wy] = wpos(e); const l = hit(wx, wy); if (!l) return;
    select(l.node); openMenu(fromNode(l.node), e.clientX, e.clientY);
  });
  $('pane').addEventListener('contextmenu', e => {
    const r = e.target.closest('.row'); if (!r) return;
    let t = null;
    if (r.dataset.i != null && city) t = fromNode(city.dists[+r.dataset.i].node);
    else if (r.dataset.r != null && results[+r.dataset.r]) t = fromNode(results[+r.dataset.r]);
    else if (r.dataset.j != null) { const j = JUNK[+r.dataset.j]; t = { path: j.p, name: j.name, s: j.s, f: false }; }
    if (!t) return;
    e.preventDefault(); openMenu(t, e.clientX, e.clientY);
  });
  // keyboard: the context-menu key or Shift+F10 on a focused row
  $('pane').addEventListener('keydown', e => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { const r = e.target.closest('.row'); if (!r) return; e.preventDefault(); const b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 30, clientY: b.bottom })); }
  });

  /* ---------- undo the last demolish ---------- */
  let undoing = false;
  async function undo() {
    const lb = window.LASTBOMB; if (!lb || undoing) return;
    const items = lb.items.filter(j => j.removed); if (!items.length) { window.LASTBOMB = null; renderMoney(); return; }
    undoing = true; let back = 0;
    for (const j of items) {
      if (NATIVE) {
        try { markOwn([j.p]); const n = await APP.restore([{ p: j.p, since: j.at || 0 }]); if (!n) continue; } catch (e) { continue; }
      }
      applyRemove(j, -1); back++;
    }
    undoing = false; window.LASTBOMB = null;
    buildCity(); renderWorld(); renderPane(); renderMoney(); renderInfo();
    toast(back === items.length ? 'Put back ' + back + (back === 1 ? ' item' : ' items') + ' from the ' + BINN + '.' : 'Put back ' + back + ' of ' + items.length + '. The rest weren’t in the ' + BINN + ' any more.');
  }
  window.undoDemolish = undo; window.qolMarkJunk = markJunk; window.qolDemolishOne = demolishOne;

  /* ---------- what changed since the previous scan ---------- */
  let PREV = null; // { at, map: Map(lower path -> MB), names: Map(lower path -> path), used }
  async function loadPrev() {
    let d = null;
    if (NATIVE) { try { const js = await APP.loadPrev(DATA.root); if (js) d = JSON.parse(js); } catch (e) { d = null; } }
    else d = exampleScan();
    if (!d || !d.tree) return;
    const map = new Map(), names = new Map();
    (function walk(n, path, depth) {
      map.set(lowP(path), n.s); names.set(lowP(path), path);
      if (depth < 5) (n.c || []).forEach(k => { if (!k.f) walk(k, joinP(path, k.n), depth + 1); });
    })(d.tree, d.tree.n || ROOT.path, 0);
    const dr = (d.drives || []).find(x => x.n.toUpperCase() === DATA.root.toUpperCase());
    PREV = { at: d.at, map, names, used: dr ? dr.total - dr.free : null, example: !NATIVE };
    renderMoney();
  }
  // Browser preview: a made-up earlier scan, so the view can be tried.
  function exampleScan() {
    const r = rng(7);
    const copy = n => ({ n: n.n, s: n.s, f: n.f, c: (n.c || []).filter(k => !k.f).map(copy) });
    const t = copy(ROOT);
    (function jig(n, depth) { n.c.forEach(k => { if (depth < 3 && r() < .35) k.s = Math.max(0, k.s * (r() < .6 ? .7 + r() * .25 : 1.1 + r() * .3)); jig(k, depth + 1); }); n.s = Math.max(n.s, n.c.reduce((a, k) => a + k.s, 0)); })(t, 0);
    return { at: 'a week ago (example)', tree: t, drives: DATA.drives };
  }
  function changes() {
    if (!PREV) return [];
    const cur = new Map();
    (function walk(n, depth) { if (n.pseudo || n.f) return; cur.set(lowP(n.path), n); if (depth < 5) n.c.forEach(k => walk(k, depth + 1)); })(ROOT, 0);
    const keys = new Set([...cur.keys(), ...PREV.map.keys()]), out = [];
    keys.forEach(k => {
      if (k === lowP(ROOT.path)) return;
      const now = cur.get(k), was = PREV.map.get(k) || 0, d = (now ? now.s : 0) - was;
      if (Math.abs(d) >= 50) out.push({ k, path: now ? now.path : PREV.names.get(k), node: now, was, d, gone: !now });
    });
    // When one sub-folder explains most of a folder's change, show the sub-folder instead.
    const keep = out.filter(c => !out.some(o => o !== c && inside(o.k, c.k) && Math.sign(o.d) === Math.sign(c.d) && Math.abs(o.d) >= Math.abs(c.d) * .8));
    return keep.sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 40);
  }
  window.qolChanges = changes;
  const signed = d => (d > 0 ? '+' : '−') + fmt(Math.abs(d));
  function showChanges() {
    if (!PREV) { toast(NATIVE ? 'Changes show up after your next RESCAN or TURBO: there’s nothing earlier to compare with yet.' : 'Changes need the desktop app.'); return; }
    const list = changes(), used = DRIVE.total - DRIVE.free;
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mdl chg" role="dialog" aria-modal="true" aria-labelledby="chgT"><div class="hd" id="chgT">WHAT CHANGED</div><div class="mdl-b">' +
      '<p>Since the scan of <b>' + esc(PREV.at) + '</b>' + (PREV.used != null && Math.abs(used - PREV.used) >= 100 ? ', the drive went ' + (used >= PREV.used ? 'up' : 'down') + ' by <b>' + fmt(Math.abs(used - PREV.used)) + '</b>' : '') + '. Live changes since then are included.</p>' +
      (list.length ? '<div class="chg-l">' + list.map((c, i) => '<button class="chg-r" data-c="' + i + '"><span class="chg-n"><span class="chg-t">' + esc(baseName(c.path)) + '</span><small>' + esc(parentOf(c.path)) + '</small></span><b class="' + (c.d > 0 ? 'up' : 'down') + '">' + signed(c.d) + '</b><span class="chg-s">' + (c.gone ? 'gone' : 'now ' + fmt(c.node.s)) + '</span></button>').join('') + '</div>'
        : '<div class="empty">Nothing grew or shrank by 50 MB or more.</div>') +
      '</div><div class="mdl-a"><button class="pbtn primary" data-x="1">CLOSE</button></div></div>';
    const close = () => { m.remove(); document.removeEventListener('keydown', key, true); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-x]')) return close();
      const r = e.target.closest('[data-c]'); if (!r) return; const c = list[+r.dataset.c]; close();
      if (c.node) goTo(c.node); else toast(baseName(c.path) + ' is gone. It held ' + fmt(c.was) + '.');
    });
    document.addEventListener('keydown', key, true); document.body.appendChild(m); m.querySelector('[data-x]').focus();
  }
  window.showChanges = showChanges;

  /* the bottom bar: CHANGES and UNDO */
  const baseMoney = window.renderMoney;
  window.renderMoney = function () {
    baseMoney.apply(this, arguments);
    const note = document.querySelector('#money .m-note'); if (!note) return;
    const lb = window.LASTBOMB, can = lb && lb.items.some(j => j.removed);
    note.insertAdjacentHTML('afterbegin', (can ? '<button class="pbtn undo" id="undoBtn" title="Put the last demolish back  (Ctrl+Z)">↺ UNDO</button>' : '') +
      '<button class="pbtn" id="chgBtn" title="Folders that grew or shrank since the previous scan">CHANGES</button>');
    $('chgBtn').onclick = showChanges; if (can) $('undoBtn').onclick = undo;
  };
  renderMoney();
  loadPrev();

  /* ---------- instant search ---------- */
  let HITS = [], hitCity = null, hitLots = [];
  function setHits(paths) { HITS = paths.map(lowP); hitCity = null; }
  window.qolDraw = c => {
    if (S.mode !== 'search' || !HITS.length || !city) return;
    if (hitCity !== city) {
      hitCity = city; hitLots = [];
      city.dists.forEach(d => d.lots.forEach(l => {
        const ps = l.node.members ? l.node.members.map(m => m.path) : l.node.pseudo ? [] : [l.node.path];
        if (ps.some(p => { const lp = lowP(p); return HITS.some(h => inside(h, lp) || inside(lp, h)); })) hitLots.push(l);
      }));
    }
    const col = (S.time >> 3) % 2 ? '#ffe066' : '#ffb347';
    hitLots.forEach(l => outlineLot(l, col, true));
  };
  const asNode = h => byPath.get(lowP(h.p)) || { n: baseName(h.p), s: h.s, m: '', k: h.d ? 0 : 1, f: h.d ? 0 : 1, c: [], path: h.p, loose: 1 };
  let st = null, seq = 0, noIndex = false;
  const baseSearch = window.doSearch;
  window.doSearch = function () {
    if (!NATIVE || noIndex) { baseSearch.apply(this, arguments); setHits(results.map(n => n.path)); return; }
    const v = S.q.trim(), out = $('res'); if (!out) return;
    if (!v) { results = []; out.innerHTML = ''; setHits([]); return; }
    if (window.lifeSearch) lifeSearch(v.toLowerCase());
    clearTimeout(st); const my = ++seq;
    st = setTimeout(async () => {
      let hits;
      try { hits = await APP.searchFiles(DATA.root, v); }
      catch (e) { if (String(e) === 'no-index') { noIndex = true; window.doSearch(); paneNote(); } else out.innerHTML = '<div class="empty">Search failed: ' + esc(String(e)) + '</div>'; return; }
      if (my !== seq || !$('res')) return;
      results = hits.map(asNode); setHits(hits.map(h => h.p));
      const o = $('res');
      o.innerHTML = results.length ? '<div class="note">' + (hits.length >= 200 ? 'The 200 biggest matches' : hits.length + (hits.length === 1 ? ' match' : ' matches')) + ' · right-click one for more</div>' + results.map((n, i) => row({ attr: ' data-r="' + i + '"', lead: '<span class="fi' + (n.f ? ' file' : '') + '"></span>', name: n.n, nameHtml: esc(n.n), size: fmt(n.s), sub: parentOf(n.path), title: n.path })).join('')
        : '<div class="empty">Nothing on this drive matches.</div>';
      o.querySelectorAll('[data-r]').forEach(r => r.onclick = () => goTo(results[+r.dataset.r]));
    }, 90);
  };
  function paneNote() {
    if (S.mode !== 'search') return;
    const n = document.querySelector('#pane > .note'); if (!n) return;
    n.textContent = NATIVE && !noIndex ? 'Searches every file and folder from the last scan. RESCAN or TURBO brings it up to date.' : NATIVE ? 'Searches folders and files over 100 MB. Press RESCAN once to search every file.' : 'Searches folders and files over 100 MB from the last scan.';
  }
  const basePane = window.renderPane;
  window.renderPane = function () { const r = basePane.apply(this, arguments); paneNote(); if (S.mode !== 'search') setHits([]); return r; };
})();
