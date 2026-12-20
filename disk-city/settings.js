'use strict';
/* Disk City: the Customize panel. Themes, colors, text, map options.
   Saved on this computer only (localStorage). Loaded before life.js and city.js. */
(function () {
  const KEY = 'dc.settings';
  const DEF = { v: 2, theme: 'classic', accent: '', water: '', panel: '', text: 'm', font: 'clear', palette: 'normal', craft: 'biplane', islands: false, blast: true, sound: true, motion: 'auto', plane: 'circle' };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* start fresh */ }
  // Before v2 every copy saved font 'pixel' (the old default). The readable font is the new default.
  if (!saved.v) { if (saved.font === 'pixel') delete saved.font; saved.v = 2; }
  const cfg = Object.assign({}, DEF, saved);
  if (!('blast' in saved) && localStorage.getItem('blast') === '0') cfg.blast = false;
  window.SET = cfg;
  const save = () => { const o = Object.assign({}, cfg); delete o.reduce; localStorage.setItem(KEY, JSON.stringify(o)); };

  /* ---------- themes: panel colors + a recolor rule for every pixel of the map ---------- */
  const THEMES = {
    classic: { name: 'Classic', hint: 'Cream paper, green headers',
      ui: { ink: '#22211c', paper: '#efe6c8', paper2: '#f8f2dc', paper3: '#e4d9b2', line: '#b9ad82', green: '#2f7a3a', 'green-ink': '#f8f4e0', muted: '#514b3b', red: '#c2362b', red2: '#e0503f', amber: '#8f5812', white: '#ffffff' } },
    night: { name: 'Night City', hint: 'Dark panels, lit windows',
      ui: { ink: '#ece7d2', paper: '#1b2030', paper2: '#232a3d', paper3: '#2e3650', line: '#4f5978', green: '#6d4fd0', 'green-ink': '#f5f1ff', muted: '#bcb6cc', red: '#e0503f', red2: '#ff6a55', amber: '#f2b04c', white: '#12161f' } },
    pocket: { name: 'Pocket', hint: 'Four shades of green',
      ui: { ink: '#0f380f', paper: '#c4d2a0', paper2: '#d6e2b6', paper3: '#adbf80', line: '#6f8a3a', green: '#306230', 'green-ink': '#e2ebc6', muted: '#24472a', red: '#0f380f', red2: '#306230', amber: '#306230', white: '#e8f0cc' } },
    pastel: { name: 'Pastel', hint: 'Soft colors, gentle on the eyes',
      ui: { ink: '#45374e', paper: '#f7eef3', paper2: '#fff8fb', paper3: '#ecdcea', line: '#cfb6cc', green: '#7c5fb8', 'green-ink': '#fff8fb', muted: '#5f5069', red: '#c9446c', red2: '#e0628a', amber: '#93591a', white: '#ffffff' } },
    contrast: { name: 'High Contrast', hint: 'Black on white, strongest colors',
      ui: { ink: '#000000', paper: '#ffffff', paper2: '#ffffff', paper3: '#e6e6e6', line: '#000000', green: '#000000', 'green-ink': '#ffffff', muted: '#1a1a1a', red: '#b00020', red2: '#d0002a', amber: '#6b4000', white: '#ffffff' } },
  };
  const SWATCH = { classic: ['#efe6c8', '#2f7a3a', '#6f99d0', '#c46446'], night: ['#1b2030', '#6d4fd0', '#ffe39a', '#27406e'], pocket: ['#9bbc0f', '#8bac0f', '#306230', '#0f380f'], pastel: ['#f7eef3', '#c3b6f2', '#f4b6c9', '#a7e0ee'], contrast: ['#ffffff', '#000000', '#0050ff', '#ff2a00'] };

  const hex = c => { if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const mixc = (a, b, t) => toHex(...hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
  const LIGHTS = new Set(['#ffe39a', '#fff1c2', '#fff3b0', '#ffe066', '#fffbe0', '#7fd3e6', '#ffb347', '#e0403a', '#ff8a7a', '#fff8e0']);
  const GB = ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'];
  const RULES = {
    classic: c => c,
    night: c => { if (LIGHTS.has(c)) return c; const [r, g, b] = hex(c); return toHex(r * .34 + 8, g * .38 + 12, b * .5 + 34); },
    pocket: c => { const l = lum(hex(c)); return GB[l < .28 ? 0 : l < .5 ? 1 : l < .74 ? 2 : 3]; },
    pastel: c => mixc(c, '#ffffff', .36),
    contrast: c => { const [r, g, b] = hex(c), m = (r + g + b) / 3; const s = v => (m + (v - m) * 1.6 - 128) * 1.18 + 128; return toHex(s(r), s(g), s(b)); },
  };
  /* Buildings keep their own hue in every theme, so folders and files stay easy to tell apart. */
  const desat = (c, k) => { const [r, g, b] = hex(c), m = (r + g + b) / 3; return toHex(r + (m - r) * k, g + (m - g) * k, b + (m - b) * k); };
  const BRULES = {
    classic: c => c,
    night: c => LIGHTS.has(c) ? c : mixc(desat(c, .15), '#141a30', .42),
    pocket: c => mixc(desat(c, .2), '#0f380f', .14),
    pastel: c => mixc(c, '#ffffff', .3),
    contrast: RULES.contrast,
  };
  let bcache = new Map();
  window.TXB = c => {
    let o = bcache.get(c); if (o) return o;
    if (typeof c !== 'string' || c[0] !== '#') return c;
    o = (BRULES[cfg.theme] || BRULES.classic)(c.toLowerCase()); bcache.set(c, o); return o;
  };
  const WATER = { '#3b78c2': 0, '#3f7ec7': .05, '#6aa3dd': .3, '#2c5f9c': -.18 };
  let cache = new Map();
  /* Every map color goes through here (city.js px()). */
  window.TX = c => {
    let o = cache.get(c); if (o) return o;
    if (typeof c !== 'string' || c[0] !== '#') return c;
    const lc = c.toLowerCase();
    if (cfg.water && lc in WATER) { const k = WATER[lc]; o = k >= 0 ? mixc(cfg.water, '#ffffff', k) : mixc(cfg.water, '#000000', -k); }
    else o = (RULES[cfg.theme] || RULES.classic)(lc);
    cache.set(c, o); return o;
  };

  /* Interface color: one color in, a readable set of panel colors out (text flips dark or light to match). */
  const PANELS = [['', 'Theme'], ['#efe6c8', 'Cream'], ['#ffffff', 'White'], ['#d9dbe0', 'Grey'], ['#e8d6b0', 'Sand'], ['#cfe8d4', 'Mint'], ['#cfe0f2', 'Sky'], ['#f2d4dc', 'Rose'], ['#2a3142', 'Slate'], ['#161616', 'Black']];
  function panelColors(p) {
    const dark = lum(hex(p)) < .45, ink = dark ? '#ece7d2' : '#22211c';
    return {
      paper: p, paper2: dark ? mixc(p, '#ffffff', .07) : mixc(p, '#ffffff', .5), paper3: dark ? mixc(p, '#ffffff', .14) : mixc(p, '#000000', .08),
      line: dark ? mixc(p, '#ffffff', .32) : mixc(p, '#000000', .28), ink, muted: mixc(ink, p, .28), white: dark ? mixc(p, '#000000', .35) : '#ffffff',
    };
  }
  const SIZES = { m: [16, 14, 18], l: [18, 16, 20], xl: [20, 18, 23] };
  function apply() {
    cache = new Map(); bcache = new Map();
    const t = THEMES[cfg.theme] || THEMES.classic, root = document.documentElement.style;
    const ui = Object.assign({}, t.ui, cfg.panel ? panelColors(cfg.panel) : {});
    Object.entries(ui).forEach(([k, v]) => root.setProperty('--' + k, v));
    if (cfg.accent) root.setProperty('--green', cfg.accent);
    // accent-colored numbers must stay readable on a custom interface color
    document.documentElement.classList.toggle('haspanel', !!cfg.panel);
    if (cfg.panel) { const acc = cfg.accent || t.ui.green || '#2e7d4f'; root.setProperty('--gtext', Math.abs(lum(hex(acc)) - lum(hex(cfg.panel))) < .3 ? ui.ink : acc); }
    const [a, b, c] = SIZES[cfg.text] || SIZES.m;
    root.setProperty('--t', a + 'px'); root.setProperty('--ts', b + 'px'); root.setProperty('--tl', c + 'px');
    // Readable: clean system text, pixel headings. Pixel: the full 90s look. Plain: no pixel fonts at all.
    const SYS = "'Segoe UI Variable Text','Segoe UI',-apple-system,BlinkMacSystemFont,system-ui,sans-serif";
    const f = cfg.font === 'pixel' || cfg.font === 'plain' ? cfg.font : 'clear';
    root.setProperty('--font', f === 'pixel' ? "'DotGothic16', monospace" : SYS);
    root.setProperty('--font-s', f === 'plain' ? SYS : "'Pixelify Sans', monospace");
    document.documentElement.dataset.font = f;
    document.documentElement.dataset.palette = cfg.palette === 'cb' ? 'cb' : 'normal';
    root.setProperty('--bev-hi', mixc(ui.paper2, '#ffffff', .5)); root.setProperty('--bev-lo', mixc(ui.paper, '#000000', .3));
    const acc = cfg.accent || t.ui.green; root.setProperty('--hd-hi', mixc(acc, '#ffffff', .3)); root.setProperty('--hd-lo', mixc(acc, '#000000', .35));
    root.setProperty('--water', window.TX('#3b78c2')); root.setProperty('--water2', window.TX('#2c5f9c'));
    document.documentElement.dataset.theme = cfg.theme;
    if (window.setCraft && window.__cityReady) setCraft(cfg.craft);
    if (typeof renderWorld === 'function' && window.__cityReady) { renderWorld(); renderPane(); renderInfo(); }
  }
  window.applySettings = apply;
  apply();

  /* ---------- the panel ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const seg = (key, opts) => '<div class="seg" role="radiogroup">' + opts.map(([v, label]) => '<button role="radio" aria-checked="' + (cfg[key] === v) + '" class="' + (cfg[key] === v ? 'on' : '') + '" data-k="' + key + '" data-v="' + v + '">' + label + '</button>').join('') + '</div>';
  const tog = (key, label, sub) => '<label class="tg"><input type="checkbox" data-t="' + key + '"' + (cfg[key] ? ' checked' : '') + '><span><b>' + label + '</b><small>' + sub + '</small></span></label>';
  const field = (label, body) => '<div class="field"><div class="flabel">' + label + '</div>' + body + '</div>';
  function panelHtml() {
    return '<div class="cust-card" role="dialog" aria-modal="true" aria-labelledby="custT">' +
      '<div class="hd" id="custT">CUSTOMIZE<button class="pbtn" data-close="1" aria-label="Close">✕</button></div><div class="cust-in">' +
      '<section><h3>Theme</h3><div class="themes">' + Object.entries(THEMES).map(([k, t]) =>
        '<button class="th' + (cfg.theme === k ? ' on' : '') + '" data-theme="' + k + '" aria-pressed="' + (cfg.theme === k) + '"><span class="chips">' + SWATCH[k].map(c => '<i style="background:' + c + '"></i>').join('') + '</span><b>' + esc(t.name) + '</b><small>' + esc(t.hint) + '</small></button>').join('') + '</div></section>' +
      '<section><h3>Colors</h3>' +
      field('Building colors', seg('palette', [['normal', 'Standard'], ['cb', 'Colorblind-safe']]) + '<p class="fhint">Colorblind-safe uses colors most people can tell apart and adds patterns to buildings.</p>') +
      '<div class="colors"><label class="cl"><input type="color" data-c="accent" value="' + (cfg.accent || THEMES[cfg.theme].ui.green) + '"><span>Header and accent</span></label>' +
      '<label class="cl"><input type="color" data-c="water" value="' + (cfg.water || '#3b78c2') + '"><span>Water</span></label></div>' +
      field('Interface', '<div class="panels" role="radiogroup">' + PANELS.map(([v, n]) => '<button role="radio" class="pc' + (cfg.panel === v ? ' on' : '') + '" aria-checked="' + (cfg.panel === v) + '" data-panel="' + v + '" title="' + n + '"><i style="background:' + (v || THEMES[cfg.theme].ui.paper) + '"></i><small>' + n + '</small></button>').join('') +
        '<label class="pc pcx" title="Any color"><input type="color" data-c="panel" value="' + (cfg.panel || THEMES[cfg.theme].ui.paper) + '"><small>Custom</small></label></div><p class="fhint">The color of the panels and bars. Text turns dark or light so it stays readable.</p>') +
      '<button class="pbtn" data-reset="1">Reset colors to theme</button></section>' +
      '<section><h3>Text</h3>' + field('Size', seg('text', [['m', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']])) +
      field('Font', seg('font', [['clear', 'Readable'], ['pixel', 'Pixel'], ['plain', 'Plain']])) + '</section>' +
      '<section><h3>Plane</h3>' + (window.hangarHtml ? hangarHtml(cfg.craft) : '') +
      field('Flight path', seg('plane', [['circle', 'Circle'], ['cursor', 'Follow cursor'], ['eight', 'Figure 8'], ['tour', 'Tour'], ['wander', 'Wander'], ['stunts', 'Air show']])) + '</section>' +
      '<section><h3>Map</h3><div class="tgs">' +
      tog('islands', 'Split into islands', 'Each folder becomes its own island with water between, easier to tell apart.') +
      tog('blast', 'Nuclear demolish', 'The plane bombs what you remove. Off: buildings just sink.') +
      tog('sound', 'Sound effects', 'Quiet clicks and booms on selecting, tabs, the bomb and the islands.') +
      tog('reduce', 'Reduce motion', 'Calmer map: no bombs, fireworks, whale or wave. Reloads the city.') +
      '</div></section>' +
      '<section><h3>Help</h3><div class="btnrow"><button class="pbtn" data-tour="1">Replay the tour</button><button class="pbtn" data-keys="1">Keyboard shortcuts</button></div></section>' +
      '<section><h3>Layout</h3><p class="cust-note">Drag a panel edge to resize it. « and » fold panels to icons, ▾ folds a section.</p><button class="pbtn" data-relayout="1">Reset panel layout</button></section><p class="cust-note">Saved on this computer only.</p></div></div>';
  }
  function openPanel() {
    let m = document.getElementById('cust'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'cust'; m.className = 'cust';
    cfg.reduce = cfg.motion === 'reduced';
    m.innerHTML = panelHtml(); document.body.appendChild(m);
    const reopen = () => { const st = m.querySelector('.cust-in').scrollTop; openPanel(); document.querySelector('#cust .cust-in').scrollTop = st; };
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-close]')) return m.remove();
      const th = e.target.closest('.th[data-theme]'); if (th) { cfg.theme = th.dataset.theme; save(); apply(); return reopen(); }
      const sg = e.target.closest('[data-k]'); if (sg) { cfg[sg.dataset.k] = sg.dataset.v; save(); if (sg.dataset.k === 'plane' && window.setPlaneMode) setPlaneMode(sg.dataset.v); if (sg.dataset.k === 'palette' && window.setPalette) setPalette(); apply(); return reopen(); }
      if (e.target.closest('[data-relayout]') && window.uiReset) { uiReset(); return reopen(); }
      const cr = e.target.closest('[data-craft]'); if (cr) { cfg.craft = cr.dataset.craft; save(); if (window.setCraft) setCraft(cfg.craft); return reopen(); }
      if (e.target.closest('[data-tour]') && window.startTour) { m.remove(); return startTour(); }
      if (e.target.closest('[data-keys]') && window.showKeys) { m.remove(); return showKeys(); }
      const pc = e.target.closest('[data-panel]'); if (pc) { cfg.panel = pc.dataset.panel; save(); apply(); return reopen(); }
      if (e.target.closest('[data-reset]')) { cfg.accent = ''; cfg.water = ''; cfg.panel = ''; save(); apply(); return reopen(); }
    });
    m.addEventListener('input', e => { const c = e.target.dataset.c; if (c) { cfg[c] = e.target.value; save(); apply(); } });
    m.addEventListener('change', e => {
      const k = e.target.dataset.t; if (!k) return;
      if (k === 'reduce') { cfg.motion = e.target.checked ? 'reduced' : 'auto'; save(); location.reload(); return; }
      cfg[k] = e.target.checked; save();
      if (k === 'islands' && typeof setCur === 'function') setCur(S.cur);
    });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); m.remove(); } });
    m.querySelector('.th.on, .th').focus();
  }
  window.openCustomize = openPanel;
  window.saveSettings = save;
  document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('custBtn'); if (b) b.onclick = openPanel; });
  const b = document.getElementById('custBtn'); if (b) b.onclick = openPanel;
})();
