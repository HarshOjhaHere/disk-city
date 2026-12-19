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
  // Small windows fold panels on their own (not saved); opening one by hand wins until the window grows back.
  const force = { l: false, r: false, b: false, d: false };
  const auto = () => ({ l: innerWidth < 760 && !force.l && !U.float, r: innerWidth < 1000 && !force.r, b: innerHeight < 640 && !force.b });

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
    const a = auto(), lc = U.lc || a.l, rc = U.rc || a.r, bc = U.bc || a.b;
    const lw = Math.min(U.lw, Math.max(220, innerWidth * .4)), rw = Math.min(U.rw, Math.max(210, innerWidth * .3));
    main.style.gridTemplateColumns = (lc ? RAIL : lw) + 'px minmax(0,1fr) ' + (rc ? RAIL : rw) + 'px';
    root.classList.toggle('lc', lc); root.classList.toggle('rc', rc); root.classList.toggle('bc', bc); root.classList.toggle('lfloat', !!U.float);
    const shortD = innerHeight < 700 && !force.d;
    document.querySelectorAll('[data-fold]').forEach(h => { const f = !!U.fold[h.dataset.fold] || (h.dataset.fold === 'drives' && shortD); h.classList.toggle('folded', f); const b = h.querySelector('.fb'); if (b) { b.textContent = f ? '▸' : '▾'; b.setAttribute('aria-expanded', !f); } });
    const on = (id, v) => { const b = document.getElementById(id); if (b) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); } };
    on('tgL', !lc); on('tgB', !bc); on('tgR', !rc); on('tgM', lc && rc && bc);
    rails(); placeFloat(); save();
  }
  const toggle = k => { const f = k[0] === 'l' ? 'l' : k[0] === 'r' ? 'r' : 'b'; if (!U[k] && auto()[f]) force[f] = true; else U[k] = !U[k]; apply(); };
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
    h.querySelector('.fb').onclick = e => { e.stopPropagation(); const k = h.dataset.fold; if (k === 'drives' && !U.fold[k] && innerHeight < 700 && !force.d) force.d = true; else U.fold[k] = !U.fold[k]; apply(); };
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
    const s = b.dataset.open; U[s + 'c'] = false; force[s] = true;
    if (b.dataset.to) { U.fold[b.dataset.to] = false; if (b.dataset.to === 'drives') force.d = true; }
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
        force[L ? 'l' : 'r'] = true;
        U[L ? 'lc' : 'rc'] = false; U[L ? 'lw' : 'rw'] = w; apply();
      };
      const upH = () => { h.classList.remove('on'); root.classList.remove('resizing'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', upH); h.removeEventListener('pointercancel', upH); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', upH); h.addEventListener('pointercancel', upH);
    });
    h.addEventListener('dblclick', () => { if (L) { U.lw = 300; U.lc = false; } else { U.rw = 250; U.rc = false; } apply(); });
    h.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = (e.key === 'ArrowRight') === L ? 20 : -20; U[L ? 'lw' : 'rw'] += d; apply(); } });
    h.tabIndex = 0; h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical'); h.setAttribute('aria-label', (L ? 'Left' : 'Right') + ' panel width');
  });

  /* ---------- the list as a window: pop it out of the panel, drag it anywhere, resize it ---------- */
  const lb = document.createElement('div'); lb.className = 'listbox'; lb.id = 'listbox';
  const mh = document.getElementById('modeHd'); side.insertBefore(lb, mh);
  lb.append(mh, document.getElementById('pane'), document.getElementById('paneFoot'));
  mh.insertAdjacentHTML('beforeend', '<span class="hbtns"><button class="pbtn fl" id="popBtn"></button></span>');
  lb.insertAdjacentHTML('beforeend', '<div class="grip" title="Drag to resize"></div>');
  const popBtn = document.getElementById('popBtn');
  side.insertBefore(Object.assign(document.createElement('div'), { className: 'lhint', innerHTML: '<p>The list is in its own window. Drag its title to move it, or its corner to resize it.</p><button class="pbtn" id="dockBtn">PUT IT BACK HERE</button>' }), side.querySelector('.rsz'));
  document.getElementById('dockBtn').onclick = () => setFloat(false);
  function placeFloat() {
    popBtn.innerHTML = U.float ? ic('dock') : ic('float');
    popBtn.title = U.float ? 'Put the list back in the side panel' : 'Pop the list out into its own window you can move';
    if (!U.float) { if (lb.parentNode !== side) side.insertBefore(lb, side.querySelector('.rsz')); lb.style.cssText = ''; return; }
    if (lb.parentNode !== document.body) document.body.appendChild(lb);
    // stays between the top bar and the stats bar, so the tabs are never covered
    const F = U.float, W = innerWidth, m = main.getBoundingClientRect(), T = m.top + 4, B = m.bottom - 4;
    F.w = Math.max(240, Math.min(F.w, W - 16)); F.h = Math.max(160, Math.min(F.h, B - T));
    F.x = Math.max(8, Math.min(F.x, W - F.w - 8)); F.y = Math.max(T, Math.min(F.y, B - F.h));
    Object.assign(lb.style, { left: F.x + 'px', top: F.y + 'px', width: F.w + 'px', height: F.h + 'px' });
  }
  function setFloat(on) {
    if (on) { const r = document.getElementById('map').getBoundingClientRect(); U.float = { x: r.left + 14, y: r.top + 14, w: 330, h: Math.min(560, r.height - 28) }; }
    else U.float = null;
    apply(); toast(on ? 'The list is a window now · drag its title to move it' : 'The list is back in the side panel');
  }
  popBtn.onclick = e => { e.stopPropagation(); setFloat(!U.float); };
  const drag = (el, fn) => el.addEventListener('pointerdown', e => {
    if (!U.float || e.button !== 0 || (el === mh && e.target.closest('button,input,select,a'))) return;
    e.preventDefault(); el.setPointerCapture(e.pointerId); root.classList.add('resizing');
    const x0 = e.clientX, y0 = e.clientY, F0 = Object.assign({}, U.float);
    const mv = ev => { fn(F0, ev.clientX - x0, ev.clientY - y0); placeFloat(); };
    const up = () => { root.classList.remove('resizing'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); save(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  drag(mh, (F0, dx, dy) => { U.float.x = F0.x + dx; U.float.y = F0.y + dy; });
  drag(lb.querySelector('.grip'), (F0, dx, dy) => { U.float.w = F0.w + dx; U.float.h = F0.h + dy; });
  mh.addEventListener('dblclick', e => { if (U.float && !e.target.closest('button,input')) setFloat(false); });
  // Picking a tab means you want its list: open the panel if it was folded away.
  document.getElementById('menu').addEventListener('click', e => { if (!e.target.closest('.mb') || U.float) return; if (U.lc || auto().l) { U.lc = false; force.l = true; apply(); } });
  let rq = 0; addEventListener('resize', () => { cancelAnimationFrame(rq); rq = requestAnimationFrame(apply); });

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
  /* ---------- updates: a button in the top bar; the app updates itself from GitHub releases ---------- */
  {
    const NATIVE = !!(window.APP && APP.native);
    let found = null, busy = false, ver = '';
    document.querySelector('.plane-w').insertAdjacentHTML('beforebegin', '<button class="pbtn cbtn updb" id="updBtn">' + ic('upd') + '<span>UPDATES</span></button>');
    const ub = document.getElementById('updBtn'), lbl = t => { ub.querySelector('span').textContent = t; };
    const idle = () => { ub.classList.remove('upd'); ub.disabled = false; lbl('UPDATES'); ub.title = 'Check for a new version' + (ver ? ' · you have v' + ver : ''); };
    const ready = () => { ub.classList.add('upd'); ub.disabled = false; lbl('UPDATE ' + found.version); ub.title = 'Disk City ' + found.version + ' is out · click to update (you have v' + ver + ')'; };
    if (NATIVE) APP.version().then(v => { ver = v; window.APP_VER = 'v' + v; if (!found) idle(); }).catch(() => { });
    window.checkUpdate = async loud => {
      if (busy) return;
      if (!NATIVE) { if (loud) toast('Updates work in the desktop app'); return; }
      busy = true; if (loud) { ub.disabled = true; lbl('CHECKING…'); }
      try {
        found = await APP.checkUpdate();
        if (found) { ready(); if (window.SFX) SFX.chime(); } else { idle(); if (loud) toast('You have the newest version · v' + ver); }
      } catch (e) { idle(); if (loud) toast("Couldn't reach the update server · try again later"); }
      busy = false;
      if (loud && found) install();
    };
    async function install() {
      if (!found || busy) return;
      const notes = found.notes ? '<p class="mb2">' + esc(found.notes).slice(0, 400).replace(/\n/g, '<br>') + '</p>' : '';
      if (!await ask('UPDATE TO ' + found.version + '?', '<p>You have ' + esc(found.current) + '. Disk City will download the new version, install it and restart. Your settings stay.</p>' + notes, 'UPDATE NOW')) return;
      busy = true; ub.disabled = true; lbl('DOWNLOADING…');
      const stop = await APP.onUpdateProgress(([got, total]) => lbl(total ? Math.round(got / total * 100) + '%' : fmt(got / 1048576)));
      try { await APP.installUpdate(); }
      catch (e) { toast('The update did not install · ' + String(e).slice(0, 80)); ready(); }
      finally { busy = false; stop(); }
    }
    ub.onclick = () => found ? install() : checkUpdate(true);
    idle();
    if (NATIVE) { setTimeout(() => checkUpdate(false), 4000); setInterval(() => checkUpdate(false), 6 * 3600 * 1000); }
  }

  window.uiReset = () => { Object.assign(U, { lw: 300, rw: 250, lc: false, rc: false, bc: false, fold: {}, float: null }); force.l = force.r = force.b = force.d = false; apply(); };
  apply();
})();
