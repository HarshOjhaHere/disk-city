'use strict';
/* Disk City: small, quiet sound effects, made on the fly with Web Audio (no sound files).
   Only on actions that mean something: picking a block, going inside, switching tabs, ticking junk,
   the confirm pop-up, the bomb, the volcano, the pirate cannon and an update being ready.
   Turn them off in Customize → Sound effects. Loaded after city.js; it wraps a few of its functions. */
(function () {
  let ac = null, master = null, noiseBuf = null;
  const on = () => SET.sound !== false;
  function ctx() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      ac = new A(); master = ac.createGain(); master.gain.value = .22; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  // one note: shape, start and end pitch, length, loudness, delay
  function tone(type, f0, f1, len, vol, at) {
    const a = ctx(); if (!a) return; const t = a.currentTime + (at || 0);
    const o = a.createOscillator(), g = a.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + .02);
  }
  // filtered noise: booms, rumbles, puffs
  function noise(len, vol, f0, f1, at) {
    const a = ctx(); if (!a) return; const t = a.currentTime + (at || 0);
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noiseBuf;
    f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len + .05);
  }
  const play = fn => (...a) => { if (on()) try { fn(...a); } catch (e) { /* no audio here */ } };
  const SFX = window.SFX = {
    tick: play(() => tone('square', 1500, 1500, .03, .05)),
    select: play(() => { tone('triangle', 620, 620, .06, .18); tone('triangle', 930, 930, .08, .14, .05); }),
    enter: play(() => { [523, 659, 784].forEach((f, i) => tone('triangle', f, f, .09, .16, i * .055)); }),
    tab: play(() => tone('triangle', 440, 520, .05, .14)),
    ask: play(() => { tone('sine', 330, 330, .12, .2); tone('sine', 247, 247, .16, .16, .09); }),
    whistle: play(() => tone('sine', 1500, 420, 1.1, .06)),
    boom: play(big => { const now = performance.now(); if (!big && now - (SFX._lb || 0) < 160) return; SFX._lb = now; noise(big ? 1.6 : .7, big ? .9 : .45, big ? 900 : 700, 60); tone('sine', big ? 70 : 90, 32, big ? .9 : .4, big ? .7 : .35); }),
    rumble: play(v => { noise(1.8, .5 * (v || 1), 220, 40); tone('sine', 48, 30, 1.4, .3 * (v || 1)); }),
    cannon: play(() => { noise(.45, .5, 1200, 80); tone('sine', 110, 45, .3, .35); }),
    chime: play(() => { tone('sine', 880, 880, .5, .12); tone('sine', 1318, 1318, .7, .09, .12); }),
    done: play(() => { tone('triangle', 784, 784, .08, .12); tone('triangle', 1046, 1046, .14, .12, .07); }),
  };

  // Hook into the actions. These are the city's own global functions, so wrapping them here is enough.
  const wrap = (name, before) => { const f = window[name]; if (typeof f !== 'function') return; window[name] = function () { before.apply(this, arguments); return f.apply(this, arguments); }; };
  wrap('select', n => { if (n) SFX.select(); });
  wrap('setCur', n => { if (n && n !== S.cur && !n.pseudo && !n.f) SFX.enter(); });
  wrap('setMode', m => { if (m !== S.mode) SFX.tab(); });
  wrap('ask', () => SFX.ask());
  // ticking junk in the list, or marking it on the map
  document.addEventListener('click', e => { if (e.target.closest('[data-jck],[data-gck]')) SFX.tick(); }, true);
})();
