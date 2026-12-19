'use strict';
/* Disk City: five planes from five eras, drawn pixel by pixel (seen from above, nose to the right),
   and the hangar in Customize that shows them off. Loaded before city.js. */
(function () {
  const CRAFT = [
    { id: 'biplane', name: 'Biplane', era: '1910s', w: 18, h: 17, props: [[17, 8]], draw(r) {
      r(6, 0, 5, 17, '#e6d6a2'); r(7, 0, 3, 17, '#f2e6bc'); r(6, 0, 1, 17, '#b8995a');
      for (let y = 1; y < 17; y += 3) r(6, y, 5, 1, '#d4c088');
      r(7, 2, 3, 2, '#c23b2e'); r(8, 2, 1, 2, '#f8f4e0'); r(7, 13, 3, 2, '#c23b2e'); r(8, 13, 1, 2, '#f8f4e0');
      r(1, 7, 14, 3, '#a8743e'); r(2, 8, 12, 1, '#c28a4c'); r(1, 9, 14, 1, '#7d5226');
      r(0, 5, 3, 7, '#e6d6a2'); r(0, 5, 1, 7, '#b8995a'); r(0, 8, 4, 1, '#8a5a2b');
      r(10, 8, 2, 1, '#3a2a1a'); r(15, 7, 2, 3, '#6a6a70'); r(17, 8, 1, 1, '#22211c');
    } },
    { id: 'fighter', name: 'Prop fighter', era: '1940s', w: 20, h: 17, props: [[19, 8]], draw(r) {
      const O = '#6b7a3a', D = '#4a5628';
      r(9, 0, 2, 17, O); r(8, 2, 4, 13, O); r(8, 2, 1, 13, D); r(9, 0, 2, 1, '#f2c94c'); r(9, 16, 2, 1, '#f2c94c');
      r(9, 3, 2, 2, '#f8f4e0'); r(9, 12, 2, 2, '#f8f4e0'); r(9, 4, 1, 1, '#2f5fa8'); r(9, 12, 1, 1, '#2f5fa8');
      r(1, 7, 17, 3, O); r(1, 9, 16, 1, D);
      r(10, 7, 2, 1, '#cfeaf6'); r(10, 8, 3, 1, '#9fd0e8');
      r(0, 5, 3, 7, O); r(0, 5, 1, 7, D); r(0, 8, 3, 1, D);
      r(17, 7, 1, 3, D); r(18, 8, 1, 1, '#e0403a');
    } },
    { id: 'airliner', name: 'Propliner', era: '1950s', w: 26, h: 23, props: [[18, 3], [18, 7], [18, 15], [18, 19]], draw(r) {
      const M = '#d6dbe2', N = '#9aa3af';
      r(11, 0, 4, 23, M); r(11, 0, 1, 23, N); r(12, 0, 2, 1, '#c23b2e'); r(12, 22, 2, 1, '#c23b2e');
      [3, 7, 15, 19].forEach(y => { r(15, y - 1, 3, 3, '#5f6670'); r(15, y - 1, 3, 1, '#7d8594'); });
      r(1, 10, 23, 3, M); r(1, 12, 23, 1, N); r(3, 11, 20, 1, '#2f5fa8');
      r(24, 10, 1, 3, M); r(25, 11, 1, 1, N); r(23, 11, 1, 1, '#2a3145');
      r(0, 7, 4, 9, M); r(0, 7, 1, 9, N); r(0, 11, 5, 1, '#c23b2e');
    } },
    { id: 'jumbo', name: 'Jumbo jet', era: '1970s', w: 32, h: 29, props: [], draw(r) {
      const W = '#eef0f4', N = '#aab2bf';
      for (let d = 1; d <= 13; d++) {                 // swept wings: tips sit further back
        const x0 = Math.round(14 - d * .75), len = Math.max(2, Math.round(8 - d * .4));
        r(x0, 14 - d, len, 1, W); r(x0, 14 + d, len, 1, W); r(x0, 14 - d, 1, 1, N); r(x0, 14 + d, 1, 1, N);
      }
      [[5, 4], [9, 4]].forEach(([d]) => { const x = Math.round(16 - d * .75); r(x, 14 - d, 4, 2, '#7d8594'); r(x, 13 + d, 4, 2, '#7d8594'); r(x + 3, 14 - d, 1, 2, '#3a3f48'); r(x + 3, 13 + d, 1, 2, '#3a3f48'); });
      r(1, 13, 29, 3, W); r(1, 15, 29, 1, N); r(4, 14, 24, 1, '#2f5fa8');
      r(22, 12, 6, 1, W); r(22, 16, 6, 1, W); r(26, 14, 1, 1, '#2a3145');   // upper deck hump
      r(30, 13, 1, 3, W); r(31, 14, 1, 1, N);
      for (let d = 1; d <= 6; d++) { const x0 = Math.round(4 - d * .4); r(x0, 14 - d, 3, 1, W); r(x0, 14 + d, 3, 1, W); }
      r(0, 14, 6, 1, '#2f5fa8');
    } },
    { id: 'stealth', name: 'Stealth jet', era: '2000s', w: 24, h: 23, props: [], draw(r) {
      for (let y = 0; y < 23; y++) {
        const d = Math.abs(y - 11), xr = Math.round(23 - d * 1.45), xl = 3 + ((d >> 1) & 1) * 2 + (d > 8 ? d - 8 : 0);
        if (xr > xl) { r(xl, y, xr - xl, 1, '#3b4048'); r(xr - 1, y, 1, 1, '#575d68'); r(xl, y, 1, 1, '#2a2e35'); }
      }
      r(8, 11, 13, 1, '#4a5059'); r(15, 10, 3, 3, '#c9a24a'); r(16, 11, 1, 1, '#e8cf7a');
      r(5, 7, 4, 1, '#575d68'); r(5, 15, 4, 1, '#575d68');
      r(3, 10, 1, 1, '#ffb347'); r(3, 12, 1, 1, '#ffb347');
    } },
  ];
  const byId = id => CRAFT.find(c => c.id === id) || CRAFT[0];
  const cache = new Map();
  /* A craft as a canvas; dark = its shadow. */
  function craftSprite(id, dark) {
    const c = byId(id), key = c.id + (dark ? ':d' : '');
    if (cache.has(key)) return cache.get(key);
    const s = document.createElement('canvas'); s.width = c.w; s.height = c.h; const x = s.getContext('2d');
    c.draw((a, b, w, h, col) => { x.fillStyle = dark ? '#000' : (window.TX ? TX(col) : col); x.fillRect(a, b, w, h); });
    s.craft = c; cache.set(key, s); return s;
  }
  window.CRAFT = CRAFT;
  window.craftSprite = craftSprite;
  window.craftInfo = byId;
  window.resetCraftCache = () => cache.clear();

  /* ---------- the hangar: every plane flying in its own little sky ---------- */
  window.hangarHtml = cur => '<div class="hangar" role="radiogroup" aria-label="Plane">' + CRAFT.map(c =>
    '<button class="hcard' + (c.id === cur ? ' on' : '') + '" role="radio" aria-checked="' + (c.id === cur) + '" data-craft="' + c.id + '">' +
    '<canvas data-hc="' + c.id + '" width="132" height="66" aria-hidden="true"></canvas><b>' + c.name + '</b><small>' + c.era + '</small></button>').join('') + '</div>';
  let running = false;
  function frame(t) {
    const cvs = document.querySelectorAll('canvas[data-hc]');
    if (!cvs.length) { running = false; return; }
    cvs.forEach((cv, i) => {
      const g = cv.getContext('2d'), c = byId(cv.dataset.hc), W = cv.width, H = cv.height;
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#8fc3ea'; g.fillRect(0, 0, W, H); g.fillStyle = '#a9d3f1'; g.fillRect(0, H * .55, W, H);
      for (let k = 0; k < 3; k++) {                       // clouds drift past, so the plane looks like it flies
        const cx = ((k * 61 + i * 23 - t / (22 + k * 6)) % (W + 40) + W + 40) % (W + 40) - 20, cy = 10 + k * 19;
        g.fillStyle = '#ffffff'; g.fillRect(Math.round(cx), cy, 18, 4); g.fillRect(Math.round(cx) + 4, cy - 3, 9, 3);
      }
      const sc = c.w > 26 ? 1.5 : 2, sp = craftSprite(c.id), bob = Math.round(Math.sin(t / 380 + i) * 2);
      const x0 = Math.round((W - c.w * sc) / 2), y0 = Math.round((H - c.h * sc) / 2) + bob;
      g.globalAlpha = .18; g.drawImage(craftSprite(c.id, true), x0 + 6, y0 + 10, c.w * sc, c.h * sc); g.globalAlpha = 1;
      g.drawImage(sp, x0, y0, c.w * sc, c.h * sc);
      const on = Math.floor(t / 60) % 2;
      c.props.forEach(([px, py]) => { g.fillStyle = '#22211c'; const L = on ? 4 : 1; g.fillRect(Math.round(x0 + px * sc), Math.round(y0 + (py - L) * sc), Math.ceil(sc), Math.round((L * 2 + 1) * sc)); });
    });
    requestAnimationFrame(frame);
  }
  const obs = new MutationObserver(() => { if (!running && document.querySelector('canvas[data-hc]')) { running = true; requestAnimationFrame(frame); } });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
