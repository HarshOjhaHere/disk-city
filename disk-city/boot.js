'use strict';
/* Starts Disk City. In the desktop app it asks the Rust core for drives and a scan;
   in a plain browser it loads a saved scan (data.js) or the made-up sample. */
(async () => {
  const load = src => new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.body.appendChild(s);
  });
  const start = async () => { await load('life.js'); await load('islands.js'); await load('city.js'); await load('apps.js'); await load('ui.js'); await load('sound.js'); };
  await load('settings.js'); // themes and text size apply before anything draws
  const T = window.__TAURI__;

  if (!T) {
    try { await load('data.js'); } catch (e) { /* no scan of your own yet */ }
    if (!window.DISK) await load('data.sample.js');
    return start();
  }

  const invoke = T.core.invoke;
  window.APP = {
    native: true,
    trash: items => invoke('trash_paths', { items }),
    restore: items => invoke('restore_paths', { items }),
    reveal: path => invoke('reveal', { path }),
    apps: () => invoke('list_apps'),
    uninstall: id => invoke('uninstall_app', { id }),
    checkUpdate: () => invoke('check_update'),
    installUpdate: () => invoke('install_update'),
    version: () => invoke('app_version'),
    onUpdateProgress: fn => T.event.listen('update-progress', e => fn(e.payload)),
    switchDrive: d => { localStorage.setItem('drive', d); location.reload(); },
    rescan: () => { sessionStorage.setItem('rescan', '1'); location.reload(); },
  };

  const box = document.getElementById('scanbox');
  const say = (title, sub) => { box.hidden = false; box.querySelector('.sb-title').textContent = title; if (sub != null) box.querySelector('.sb-sub').textContent = sub; };
  try {
    const drives = await invoke('list_drives');
    if (!drives.length) { say('No drives found', 'Disk City could not see any drives on this computer.'); return; }
    let drive = localStorage.getItem('drive');
    if (!drives.some(d => d.n === drive)) drive = (drives.find(d => d.n === 'C:' || d.n === '/') || drives[0]).n;

    const fresh = sessionStorage.getItem('rescan'); sessionStorage.removeItem('rescan');
    let json = fresh ? null : await invoke('load_cache', { drive });
    if (!json) {
      say('Surveying ' + (drives.find(d => d.n === drive).label || drive + '\\'), 'Counting files…');
      const bar = box.querySelector('.sb-bar i'), path = box.querySelector('.sb-path');
      const stop = await T.event.listen('scan-progress', e => {
        const p = e.payload, pct = p.used ? Math.min(99, Math.round(p.bytes / p.used * 100)) : 0;
        bar.style.width = pct + '%';
        box.querySelector('.sb-sub').textContent = p.files.toLocaleString() + ' files · ' + (p.bytes / 1073741824).toFixed(1) + ' GB · ' + pct + '%';
        path.textContent = p.path;
      });
      json = await invoke('scan_drive', { drive });
      stop();
    }
    window.DISK = JSON.parse(json);
    window.DISK.drives = drives; // free space as it is right now
    box.hidden = true;
    await start();
  } catch (e) {
    say('Something went wrong', String(e));
  }
})();
