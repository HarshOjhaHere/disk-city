'use strict';
/* Disk City: the Apps tab. Lists installed apps, biggest first, and uninstalls the one you pick.
   Windows runs the app's own uninstaller (the one Settings › Apps uses); a Mac moves the .app to the Trash.
   Loaded after city.js and uses its helpers (row, fmt, esc, ask, toast, chain, findIn, flyTo). */
(function () {
  const A = { list: null, loading: false, err: '', sort: 'size', q: '', sel: null, pending: new Map(), gone: new Set() };
  // Browser preview: made-up apps, nothing real is touched.
  const SAMPLE = [
    ['Starfall Racer', 'Nightjar Games', '1.8.2', 38200, 'C:\\Games\\Starfall Racer', '2025-11-02'],
    ['PixelPaint Studio', 'Brushwork Ltd', '24.1', 4100, 'C:\\Program Files\\PixelPaint Studio', '2026-03-14'],
    ['Frame Cutter Pro', 'Reelhouse', '7.0.3', 3050, 'C:\\Program Files\\Frame Cutter', '2026-01-20'],
    ['Lumen Photo', 'Lumen Labs', '3.2', 1240, 'C:\\Program Files\\Lumen Photo', '2024-06-11'],
    ['Echo Chat', 'Echo', '5.12.0', 410, 'C:\\Users\\Alex\\AppData\\Local\\EchoChat', '2026-10-30'],
    ['Old Game Launcher', 'Retro Hub', '2.0', 260, 'C:\\Program Files (x86)\\Retro Hub', '2021-02-08'],
    ['Tally Notes', 'Tally', '1.4.7', 96, '', '2025-08-19'],
    ['Visual C++ 2015-2022 Runtime (x64)', 'Microsoft Corporation', '14.40', 25, '', '2026-05-02'],
    ['Graphics Driver Control Panel', 'Example Graphics', '552.1', 880, 'C:\\Program Files\\Example Graphics', '2026-09-12'],
  ].map(([name, publisher, version, size, location, date], i) => ({ id: 'sample|' + i, name, publisher, version, size, location, date, caution: /runtime|driver/i.test(name) }));

  async function load(quiet) {
    if (A.loading) return;
    A.loading = true; A.err = '';
    try { A.list = NATIVE ? await APP.apps() : SAMPLE.filter(a => !A.gone.has(a.id)); }
    catch (e) { A.err = String(e); A.list = A.list || []; }
    A.loading = false;
    checkPending();
    if (S.mode === 'apps') renderPane();
    else if (!quiet) renderPane();
  }

  /* Windows uninstallers run on their own; watch the list to see when each app is really gone. */
  let watchT = null;
  function checkPending() {
    if (!A.list) return;
    for (const [id, at] of A.pending) {
      const a = A.list.find(x => x.id === id);
      if (!a) { const name = at.name; A.pending.delete(id); boom(at.app); toast('Uninstalled ' + name + ' · about ' + fmt(at.app.size) + ' freed. Press RESCAN to redraw the city.'); }
      else if (Date.now() - at.t > 15 * 60 * 1000) A.pending.delete(id);
    }
    clearTimeout(watchT);
    if (A.pending.size) watchT = setTimeout(() => load(true), 4000);
  }
  window.addEventListener('focus', () => { if (A.pending.size) load(true); });

  const color = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['#c46446', '#4f78b0', '#4fa48a', '#c49f4f', '#8a5fb8', '#d0708a', '#5f8f3a', '#2c6f86'][h % 8]; };
  const initials = s => (s.match(/[A-Za-z0-9]/g) || ['?']).slice(0, 1).join('').toUpperCase();

  // The app's install folder, if the scan drew it on the current map.
  function lotOf(a) {
    if (!a.location || typeof chain !== 'function') return null;
    const ch = chain(a.location), n = ch[ch.length - 1];
    // only the app's own folder: never a parent such as Program Files
    if (!n || n === ROOT || n === S.cur || n.path.toLowerCase() !== a.location.toLowerCase().replace(/[\\/]+$/, '')) return null;
    return findIn(n);
  }
  function boom(a) {
    const l = lotOf(a);
    if (l && l.x1 != null && window.lifeBomb && SET.blast && SET.motion !== 'reduced') lifeBomb([l], () => {});
  }

  function sorted() {
    const q = A.q.toLowerCase().trim();
    const list = (A.list || []).filter(a => !q || (a.name + ' ' + a.publisher).toLowerCase().includes(q));
    const by = { size: (a, b) => b.size - a.size, name: (a, b) => a.name.localeCompare(b.name), date: (a, b) => (b.date || '').localeCompare(a.date || '') }[A.sort];
    return list.sort(by);
  }

  window.renderApps = (pane, foot, act) => {
    $('modeTitle').textContent = 'APPS';
    act.innerHTML = '<button class="pbtn" id="aSort" title="Change the order">' + { size: 'BIGGEST', name: 'A–Z', date: 'NEWEST' }[A.sort] + '</button><button class="pbtn" id="aRe" title="Reload the list">↻</button>';
    $('aSort').onclick = () => { A.sort = { size: 'name', name: 'date', date: 'size' }[A.sort]; renderPane(); };
    $('aRe').onclick = () => { A.list = null; renderPane(); };
    if (!A.list) {
      pane.innerHTML = '<div class="empty">Looking for installed apps…</div>';
      load(); return;
    }
    const all = A.list, total = all.reduce((s, a) => s + (a.size || 0), 0), list = sorted(), max = Math.max(1, ...list.map(a => a.size || 0));
    let html = '<div class="summary sm"><b class="big">' + fmt(total) + '</b> in ' + all.length + ' apps · pick one to uninstall it</div>' +
      '<div class="sbox"><input id="aq" placeholder="Filter apps by name or maker" autocomplete="off" spellcheck="false" value="' + esc(A.q) + '"></div>';
    if (A.err) html += '<div class="note">Couldn’t read the app list: ' + esc(A.err) + '</div>';
    html += list.map(a => {
      const pend = A.pending.has(a.id);
      // CHECK FIRST goes on the second line so the name keeps its room
      const sub = [a.caution && !pend ? 'CHECK FIRST' : '', a.publisher, a.version && 'v' + a.version, a.date && 'installed ' + a.date].filter(Boolean).join(' · ');
      return row({ cls: 'item approw' + (A.sel === a.id ? ' sel' : ''), attr: ' data-app="' + esc(a.id) + '"', lead: '<span class="appic" style="background:' + TXB(color(a.name)) + '">' + esc(initials(a.name)) + '</span>',
        name: a.name, nameHtml: esc(a.name), tag: pend ? 'UNINSTALLING…' : '', size: a.size ? fmt(a.size) : '–', sub, title: a.name + (a.location ? '\n' + a.location : ''),
        share: Math.round((a.size || 0) / max * 100), col: TXB(color(a.name)) });
    }).join('') || '<div class="empty">' + (A.q ? 'No app matches “' + esc(A.q) + '”.' : 'No apps found.') + '</div>';
    html += '<div class="note">CHECK FIRST marks shared parts, like runtimes and drivers, that other apps may need. ' + (MAC ? 'Apps in your Applications folder. Apple’s own apps aren’t listed.' : 'Store apps aren’t listed here. Remove those in Settings › Apps.') + '</div>';
    pane.innerHTML = html;
    const q = $('aq'); q.oninput = () => { A.q = q.value; const pos = q.selectionStart; renderPane(); const n = $('aq'); n.focus(); n.setSelectionRange(pos, pos); };
    pane.querySelectorAll('[data-app]').forEach(r => r.onclick = () => {
      A.sel = r.dataset.app; const a = A.list.find(x => x.id === A.sel);
      const l = a && lotOf(a); if (l) flyTo(l);
      renderPane();
    });
    const sel = A.list.find(a => a.id === A.sel);
    if (!sel) { foot.innerHTML = '<div class="foot"><div class="fnote">Pick an app above to see what removing it frees.</div></div>'; return; }
    const pend = A.pending.has(sel.id);
    foot.innerHTML = '<div class="foot"><div class="line"><span>' + esc(sel.name.length > 26 ? sel.name.slice(0, 25) + '…' : sel.name) + '</span><b>' + (sel.size ? fmt(sel.size) : '–') + '</b></div>' +
      (sel.location ? '<div class="fnote" title="' + esc(sel.location) + '">' + esc(sel.location) + '</div>' : '') +
      (sel.caution ? '<div class="fnote warn">Other apps may rely on this. Only remove it if you know you don’t need it.</div>' : '') +
      '<button class="pbtn primary wide" id="unin"' + (pend ? ' disabled' : '') + '>' + (pend ? 'UNINSTALLER RUNNING…' : 'UNINSTALL ' + (MAC ? '→ TRASH' : 'APP')) + '</button>' +
      (sel.location && NATIVE ? '<button class="pbtn" id="aShow">SHOW IN ' + FM.toUpperCase() + '</button>' : '') +
      '<div class="fnote">' + (!NATIVE ? 'Browser preview: nothing is removed.' : MAC ? 'Goes to the Trash. Use Put Back in Finder to bring it back.' : 'Runs the app’s own uninstaller, like Settings › Apps does.') + '</div></div>';
    $('unin').onclick = () => uninstall(sel);
    if ($('aShow')) $('aShow').onclick = () => APP.reveal(sel.location).catch(e => toast('Couldn’t open ' + FM + ': ' + e));
  };

  async function uninstall(a) {
    const size = a.size ? ' It frees about <b>' + fmt(a.size) + '</b>.' : '';
    const body = (MAC
      ? '<p><b>' + esc(a.name) + '</b> goes to the Trash.' + size + '</p><p>Quit the app first. Use Put Back in Finder to bring it back. Its settings in your Library folder stay.</p>'
      : '<p>Disk City will start <b>' + esc(a.name) + '</b>’s own uninstaller.' + size + '</p><p>Windows may ask for permission first. Then follow the uninstaller’s steps.</p>') +
      (a.caution ? '<p class="warn">Other apps may rely on this one.</p>' : '') +
      (NATIVE ? '' : '<p>Browser preview: nothing is removed.</p>');
    if (!await ask('UNINSTALL ' + a.name.toUpperCase().slice(0, 28) + '?', body, 'UNINSTALL')) return;
    if (!NATIVE) {
      A.gone.add(a.id); A.list = A.list.filter(x => x.id !== a.id); A.sel = null; boom(a); renderPane();
      toast('Uninstalled ' + a.name + ' · ' + fmt(a.size) + ' (browser preview: nothing was removed)'); return;
    }
    try {
      const r = await APP.uninstall(a.id);
      if (r === 'trashed') { A.list = A.list.filter(x => x.id !== a.id); A.sel = null; boom(a); renderPane(); toast(a.name + ' moved to the Trash · ' + fmt(a.size) + '. Press RESCAN to redraw the city.'); }
      else { A.pending.set(a.id, { t: Date.now(), name: a.name, app: a }); renderPane(); toast('Follow ' + a.name + '’s uninstaller. Disk City notices when it’s gone.'); checkPending(); }
    } catch (e) { toast('Couldn’t uninstall ' + a.name + ': ' + e); }
  }
})();
