'use strict';
/* Disk City: the first-run tour (a spotlight on each part of the app) and the keyboard shortcut sheet.
   Loaded last. Replay the tour from Customize. */
(function () {
  const KEY = 'dc.tour';
  const STEPS = [
    { t: 'Welcome to Disk City', b: 'Your drive, drawn as a city. Every district is a folder. The more space a folder takes, the more land and the taller the buildings.' },
    { sel: '#drives', t: 'Your drives', b: 'Pick a drive here. The bar shows how full it is.' },
    { sel: '.listbox', t: 'The list', b: 'The same folders as the map, biggest first. Click one and the plane flies there. › goes inside.' },
    { sel: '#map', t: 'The map', b: 'Drag to look around. Scroll, pinch or use + and − to zoom. Double-click a district to go inside it.' },
    { sel: '.mb[data-m="cleanup"]', t: 'Blow up junk', b: 'CLEANUP finds temp files, caches and old installers. Mark them, press DEMOLISH, and the plane bombs them. Everything goes to the ' + (typeof MAC !== 'undefined' && MAC ? 'Trash' : 'Recycle Bin') + ' first, so you can bring it back.' },
    { sel: '.mb[data-m="apps"]', t: 'Apps', b: 'Every installed app, biggest first. Pick one to uninstall it. Disk City always asks before it does anything.' },
    { sel: '#updBtn', t: 'Updates', b: 'When a new version is out, this button turns green. One click and Disk City updates itself.' },
    { t: 'Try the bomb safely', b: 'Make a folder of about 50 MB of made-up files in Documents and blow them up for practice. Nothing real is touched.', practice: true },
  ];
  let i = 0, el = null;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function close(done) {
    if (el) { el.remove(); el = null; }
    document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', place);
    if (done) localStorage.setItem(KEY, 'done');
  }
  function onKey(e) {
    if (!el) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); }
  }
  function target() {
    const s = STEPS[i]; if (!s.sel) return null;
    const t = document.querySelector(s.sel); if (!t) return null;
    const r = t.getBoundingClientRect(); return r.width > 4 && r.height > 4 ? r : null;
  }
  function place() {
    if (!el) return;
    const r = target(), hole = el.querySelector('.tour-hole'), card = el.querySelector('.tour-card');
    const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, m = 12;
    if (!r) { hole.style.cssText = 'left:50%;top:50%;width:0;height:0'; card.style.left = Math.round((W - cw) / 2) + 'px'; card.style.top = Math.round((H - ch) / 2) + 'px'; return; }
    const p = 6; hole.style.cssText = 'left:' + (r.left - p) + 'px;top:' + (r.top - p) + 'px;width:' + (r.width + p * 2) + 'px;height:' + (r.height + p * 2) + 'px';
    // beside the target if there is room, otherwise above or below it
    let x, y;
    if (r.right + m + cw < W) { x = r.right + m + p; y = r.top; }
    else if (r.left - m - cw > 0) { x = r.left - m - cw - p; y = r.top; }
    else { x = r.left + r.width / 2 - cw / 2; y = r.bottom + m + ch < H ? r.bottom + m + p : r.top - ch - m - p; }
    card.style.left = Math.round(Math.max(m, Math.min(W - cw - m, x))) + 'px';
    card.style.top = Math.round(Math.max(m, Math.min(H - ch - m, y))) + 'px';
  }
  function render() {
    const s = STEPS[i], last = i === STEPS.length - 1;
    el.querySelector('.tour-card').innerHTML =
      '<div class="hd" id="tourT">' + esc(s.t.toUpperCase()) + '<span class="tour-n">' + (i + 1) + ' / ' + STEPS.length + '</span></div>' +
      '<div class="tour-b"><p>' + esc(s.b) + '</p>' +
      '<div class="tour-dots" aria-hidden="true">' + STEPS.map((_, k) => '<i class="' + (k === i ? 'on' : '') + '"></i>').join('') + '</div></div>' +
      '<div class="tour-a"><button class="pbtn" data-t="skip">' + (last ? 'CLOSE' : 'SKIP') + '</button><span></span>' +
      (i ? '<button class="pbtn" data-t="back">BACK</button>' : '') +
      (s.practice ? '<button class="pbtn primary" data-t="practice">MAKE PRACTICE FILES</button>' : '<button class="pbtn primary" data-t="next">NEXT</button>') + '</div>';
    place();
    const f = el.querySelector('[data-t="next"],[data-t="practice"]'); if (f) f.focus();
  }
  function go(d) { const n = i + d; if (n < 0) return; if (n >= STEPS.length) return close(true); i = n; render(); }
  window.startTour = () => {
    close(false); i = 0;
    if (window.uiReset && document.querySelector('.app.lc,.app.rc,.app.bc,.app.maponly')) uiReset();
    el = document.createElement('div'); el.className = 'tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'tourT');
    el.innerHTML = '<div class="tour-hole"></div><div class="tour-card mdl"></div>';
    el.addEventListener('click', async e => {
      const a = e.target.closest('[data-t]'); if (!a) return;
      const t = a.dataset.t;
      if (t === 'next') go(1); else if (t === 'back') go(-1); else if (t === 'skip') close(true);
      else if (t === 'practice') { close(true); if (window.makePractice) await makePractice(); }
    });
    document.body.appendChild(el);
    document.addEventListener('keydown', onKey, true); window.addEventListener('resize', place);
    render();
  };

  /* ---------- keyboard shortcuts ---------- */
  const KEYS = [
    ['Tab', 'Move between buttons and lists'], ['Enter or Space', 'Press the focused button or row'],
    ['← ↑ → ↓', 'Pick the next building on the map'], ['Enter', 'Go inside the picked building'],
    ['Backspace or Esc', 'Go up one folder'], ['Delete', 'Mark junk in the picked building, then demolish'],
    ['/', 'Search'], ['+ and −', 'Zoom in and out'], ['[  ]  \\', 'Fold the left, right and bottom panels'],
    ['M', 'Map only'], ['P', 'Change how the plane flies'], ['?', 'This list'],
  ];
  window.showKeys = () => {
    if (document.getElementById('keysM')) return;
    const m = document.createElement('div'); m.className = 'modal'; m.id = 'keysM';
    m.innerHTML = '<div class="mdl" role="dialog" aria-modal="true" aria-labelledby="keysT"><div class="hd" id="keysT">KEYBOARD SHORTCUTS</div><div class="mdl-b"><dl class="keys">' +
      KEYS.map(([k, d]) => '<dt><kbd>' + esc(k) + '</kbd></dt><dd>' + esc(d) + '</dd>').join('') + '</dl></div><div class="mdl-a"><button class="pbtn primary" data-x="1">CLOSE</button></div></div>';
    const shut = () => { m.remove(); document.removeEventListener('keydown', k, true); };
    const k = e => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopPropagation(); shut(); } };
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-x]')) shut(); });
    document.addEventListener('keydown', k, true);
    document.body.appendChild(m); m.querySelector('[data-x]').focus();
  };

  if (!localStorage.getItem(KEY)) setTimeout(() => { if (!document.querySelector('.modal,.cust')) window.startTour(); }, 900);
})();
