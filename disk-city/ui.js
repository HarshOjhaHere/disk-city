'use strict';
/* Disk City: adjustable layout and the plane menu.
   Side panels can be dragged wider or narrower and folded to an icon rail; each section folds on its own;
   the bottom bar shrinks to icons. Everything is remembered on this computer (SET.ui).
   Keys: [ left panel · ] right panel · \ bottom bar · M map only · P plane mode. Loaded after city.js. */
(function () {
  const U = SET.ui = Object.assign({ lw: 300, rw: 250, lc: false, rc: false, bc: false, fold: {} }, SET.ui || {});
  const save = () => { const o = Object.assign({}, SET); delete o.reduce; localStorage.setItem('dc.settings', JSON.stringify(o)); };
  const main = document.querySelector('.main'), side = document.querySelector('.side'), right = document.querySelector('.right'), root = document.documentElement;
  const RAIL = 58;

  /* ---------- rails: what a folded panel shows ---------- */
  const MODE = { space: ['city', 'FOLDERS'], search: ['find', 'SEARCH'], cleanup: ['broom', 'CLEAN'], bin: ['bin', 'BIN'], apps: ['apps', 'APPS'] };
  const rb = (ic, label, tip, attr) => '<button class="rb" ' + attr + ' title="' + tip + '"><i class="ic ic-' + ic + '"></i><small>' + label + '</small></button>';
  function rails() {
    const m = MODE[S.mode] || MODE.space;
    const freeLbl = typeof DRIVE !== 'undefined' ? fmt(DRIVE.free).replace(' ', '') : '';
    side.querySelector('.rail').innerHTML = rb('open-r', 'OPEN', 'Show the left panel  [', 'data-open="l"') +
      rb('drive', freeLbl || 'DRIVE', 'Drives · ' + (freeLbl ? freeLbl + ' free' : ''), 'data-open="l" data-to="drives"') +
      rb(m[0], m[1], 'Show ' + m[1].toLowerCase(), 'data-open="l" data-to="pane"');
    right.querySelector('.rail').innerHTML = rb('open-l', 'OPEN', 'Show the right panel  ]', 'data-open="r"') +
      rb('sat', 'MAP', 'Satellite view', 'data-open="r" data-to="sat"') + rb('sel', 'INFO', 'What you selected', 'data-open="r" data-to="sel"') + rb('help', 'HELP', 'How to read the city', 'data-open="r" data-to="legend"');
  }

  /* ---------- apply ---------- */
  function apply() {
    U.lw = Math.max(220, Math.min(560, U.lw)); U.rw = Math.max(210, Math.min(520, U.rw));
    main.style.gridTemplateColumns = (U.lc ? RAIL : U.lw) + 'px minmax(0,1fr) ' + (U.rc ? RAIL : U.rw) + 'px';
    root.classList.toggle('lc', U.lc); root.classList.toggle('rc', U.rc); root.classList.toggle('bc', U.bc);
    document.querySelectorAll('[data-fold]').forEach(h => { const f = !!U.fold[h.dataset.fold]; h.classList.toggle('folded', f); const b = h.querySelector('.fb'); if (b) { b.textContent = f ? '▸' : '▾'; b.setAttribute('aria-expanded', !f); } });
    const on = (id, v) => { const b = document.getElementById(id); if (b) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); } };
    on('tgL', !U.lc); on('tgB', !U.bc); on('tgR', !U.rc); on('tgM', U.lc && U.rc && U.bc);
    rails(); save();
  }
  const toggle = k => { U[k] = !U[k]; apply(); };
  function mapOnly() { const all = U.lc && U.rc && U.bc; U.lc = U.rc = U.bc = !all; apply(); toast(all ? 'Panels are back' : 'Map only · press M to bring the panels back'); }

  /* ---------- build the controls ---------- */
  side.insertAdjacentHTML('afterbegin', '<div class="rail"></div>'); right.insertAdjacentHTML('afterbegin', '<div class="rail"></div>');
  side.insertAdjacentHTML('beforeend', '<div class="rsz" data-side="l" title="Drag to resize · double-click to reset"></div>');
  right.insertAdjacentHTML('beforeend', '<div class="rsz" data-side="r" title="Drag to resize · double-click to reset"></div>');
  const hds = side.querySelectorAll(':scope > .hd'), rhds = right.querySelectorAll(':scope > .hd');
  hds[0].dataset.fold = 'drives'; rhds[0].dataset.fold = 'sat'; rhds[1].dataset.fold = 'sel'; rhds[2].dataset.fold = 'legend';
  hds[1].dataset.to = 'pane';
  document.querySelectorAll('[data-fold]').forEach(h => {
    h.insertAdjacentHTML('beforeend', '<span class="hbtns"><button class="pbtn fb" title="Fold this section">▾</button></span>');
    h.querySelector('.fb').onclick = e => { e.stopPropagation(); U.fold[h.dataset.fold] = !U.fold[h.dataset.fold]; apply(); };
  });
  hds[0].querySelector('.hbtns').insertAdjacentHTML('beforeend', '<button class="pbtn cb" title="Fold the panel to icons  [">«</button>');
  rhds[0].querySelector('.hbtns').insertAdjacentHTML('afterbegin', '<button class="pbtn cb" title="Fold the panel to icons  ]">»</button>');
  hds[0].querySelector('.cb').onclick = e => { e.stopPropagation(); toggle('lc'); };
  rhds[0].querySelector('.cb').onclick = e => { e.stopPropagation(); toggle('rc'); };

  const ic = n => '<i class="ic ic-' + n + '"></i>';
  document.getElementById('custBtn').insertAdjacentHTML('beforebegin',
    '<div class="plane-w"><button class="pbtn cbtn" id="planeBtn" aria-haspopup="menu" title="How the plane flies  (P)">' + ic('plane') + '<span id="planeLbl"></span></button><div class="pmenu" id="pmenu" role="menu" hidden></div></div>' +
    '<div class="lay" role="group" aria-label="Panels">' +
    '<button class="pbtn sq" id="tgL" title="Left panel  [">' + ic('pl') + '</button><button class="pbtn sq" id="tgB" title="Bottom bar  \\">' + ic('pb') + '</button>' +
    '<button class="pbtn sq" id="tgR" title="Right panel  ]">' + ic('pr') + '</button><button class="pbtn sq" id="tgM" title="Map only  (M)">' + ic('focus') + '</button></div>');
  document.getElementById('tgL').onclick = () => toggle('lc');
  document.getElementById('tgR').onclick = () => toggle('rc');
  document.getElementById('tgB').onclick = () => toggle('bc');
  document.getElementById('tgM').onclick = mapOnly;
  document.querySelectorAll('.mb').forEach(b => b.title = b.querySelector('b').textContent + ' · ' + b.querySelector('small').textContent);

  // Rail buttons open the panel and bring the right section into view.
  document.addEventListener('click', e => {
    const b = e.target.closest('.rb'); if (!b) return;
    const s = b.dataset.open; if (s === 'l') U.lc = false; else U.rc = false;
    if (b.dataset.to) U.fold[b.dataset.to] = false;
    apply();
    const t = b.dataset.to && document.querySelector('[data-fold="' + b.dataset.to + '"], [data-to="' + b.dataset.to + '"]');
    if (t) setTimeout(() => t.scrollIntoView({ block: 'nearest' }), 0);
  });

  /* ---------- dragging a panel edge ---------- */
  document.querySelectorAll('.rsz').forEach(h => {
    const L = h.dataset.side === 'l';
    h.addEventListener('pointerdown', e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('on'); root.classList.add('resizing');
      const x0 = e.clientX, w0 = L ? (U.lc ? RAIL : U.lw) : (U.rc ? RAIL : U.rw);
      const mv = ev => {
        const w = w0 + (L ? ev.clientX - x0 : x0 - ev.clientX);
        if (w < 150) { if (!U[L ? 'lc' : 'rc']) { U[L ? 'lc' : 'rc'] = true; if (w0 > RAIL) U[L ? 'lw' : 'rw'] = w0; apply(); } return; }
        U[L ? 'lc' : 'rc'] = false; U[L ? 'lw' : 'rw'] = w; apply();
      };
      const upH = () => { h.classList.remove('on'); root.classList.remove('resizing'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', upH); h.removeEventListener('pointercancel', upH); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', upH); h.addEventListener('pointercancel', upH);
    });
    h.addEventListener('dblclick', () => { if (L) { U.lw = 300; U.lc = false; } else { U.rw = 250; U.rc = false; } apply(); });
    h.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = (e.key === 'ArrowRight') === L ? 20 : -20; U[L ? 'lw' : 'rw'] += d; apply(); } });
    h.tabIndex = 0; h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical'); h.setAttribute('aria-label', (L ? 'Left' : 'Right') + ' panel width');
  });

  /* ---------- plane modes ---------- */
  const PLANE = [
    ['circle', 'Circle', 'Circles what you picked'],
    ['cursor', 'Follow cursor', 'Chases your mouse around the map'],
    ['eight', 'Figure eight', 'Loops a big 8 over the city'],
    ['tour', 'Grand tour', 'Visits every district, biggest first'],
    ['wander', 'Wander', 'Drifts to random blocks'],
    ['stunts', 'Air show', 'Circles and pulls loop-the-loops'],
  ];
  if (!PLANE.some(p => p[0] === SET.plane)) SET.plane = 'circle';
  const pmenu = document.getElementById('pmenu');
  function setPlane(m, quiet) {
    SET.plane = m; pl.wp = null; pl.ti = 0; save();
    const p = PLANE.find(x => x[0] === m);
    document.getElementById('planeLbl').textContent = p[1].toUpperCase();
    if (!quiet) toast('Plane: ' + p[1] + ' · ' + p[2]);
    if (m === 'cursor') S.follow = false;
  }
  function openMenu(show) {
    pmenu.hidden = !show; document.getElementById('planeBtn').setAttribute('aria-expanded', show);
    if (show) {
      pmenu.innerHTML = PLANE.map(([k, n, d]) => '<button role="menuitemradio" aria-checked="' + (SET.plane === k) + '" class="' + (SET.plane === k ? 'on' : '') + '" data-pm="' + k + '"><b>' + n + '</b><small>' + d + '</small></button>').join('');
      pmenu.querySelector('.on').focus();
    }
  }
  document.getElementById('planeBtn').onclick = e => { e.stopPropagation(); openMenu(pmenu.hidden); };
  pmenu.onclick = e => { const b = e.target.closest('[data-pm]'); if (b) { setPlane(b.dataset.pm); openMenu(false); } };
  pmenu.onkeydown = e => {
    const items = [...pmenu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); openMenu(false); document.getElementById('planeBtn').focus(); }
  };
  document.addEventListener('click', e => { if (!pmenu.hidden && !e.target.closest('.plane-w')) openMenu(false); });
  setPlane(SET.plane, true);
  window.setPlaneMode = setPlane;

  /* ---------- keys ---------- */
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal, #cust')) return;
    if (e.key === '[') toggle('lc');
    else if (e.key === ']') toggle('rc');
    else if (e.key === '\\') toggle('bc');
    else if (e.key === 'm' || e.key === 'M') mapOnly();
    else if (e.key === 'p' || e.key === 'P') { const i = PLANE.findIndex(p => p[0] === SET.plane); setPlane(PLANE[(i + (e.shiftKey ? PLANE.length - 1 : 1)) % PLANE.length][0]); }
  });

  window.uiRails = rails;
  window.uiReset = () => { Object.assign(U, { lw: 300, rw: 250, lc: false, rc: false, bc: false, fold: {} }); apply(); };
  apply();
})();
