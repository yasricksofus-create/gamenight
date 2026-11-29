// sfx.js -- Gacha MAX: sound effects and ambiences (phone + TV arena).
// Game-specific (games/gachamax/). The sounds are in games/gachamax/sounds/ (made
// with ElevenLabs Sound Effects, see sounds/README.txt).
//
// Why not the engine's Sound manager (public/js/sound.js)? It is made for music:
// one audio element per sound and the music is lowered for 2 s before each effect.
// A fight plays several sounds per second, often the same one twice at once, so
// this file uses Web Audio: each sound is decoded once, then any number of copies
// can play together. Same rule as the engine: nothing plays before the first tap
// (browsers block sound until then).
//
//   GMSfx.play("hit-sword", { vol: 0.8, rate: 1, fallback: "skill" })   a short effect (fallback: played if the file is missing)
//   GMSfx.ambience("amb-donjon")  /  GMSfx.ambience(null)   looping background noise
//   GMSfx.music("music-donjon")  /  GMSfx.music(null)   looping music (Stable Audio), cross-faded
//   GMSfx.setMusicOn(bool), GMSfx.musicOn()   music can be switched off alone
//   GMSfx.setVolume(0..1), GMSfx.volume(), GMSfx.setMuted(bool), GMSfx.muted()
//   GMSfx.setAllowed(bool)   false = the game is not seen (drawer closed): silence
(function () {
  if (window.GMSfx) return;
  const DIR = "/games/gachamax/sounds/";
  const KEY = "gm_sound"; // { v: volume, m: muted } kept in this browser
  let prefs = { v: 0.6, m: false, mu: true, mv: 0.6 }; // v: effects volume, mv: music volume
  try { prefs = Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {} };

  let ctx = null, master = null, fxBus = null, musBus = null, allowed = true;
  const buffers = {};   // name -> Promise<AudioBuffer|null>
  const lastAt = {};    // name -> time (ms) it last started: the same sound 40 times a second is noise
  let playing = 0;      // effects playing right now (max 8)
  // two looping channels: "amb" (background noise) and "mus" (music), each cross-faded
  const loops = { amb: { cur: null, name: null, want: null, vol: 0.55 }, mus: { cur: null, name: null, want: null, vol: 0.45 } };

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    fxBus = ctx.createGain(); fxBus.connect(master);   // effects + ambience
    musBus = ctx.createGain(); musBus.connect(master); // music (own volume)
    applyGain();
    return ctx;
  }
  function applyGain() {
    if (master) { master.gain.value = prefs.m || !allowed ? 0 : 1; fxBus.gain.value = prefs.v; musBus.gain.value = prefs.mv; }
    if (typeof keepAliveSync === "function") keepAliveSync();
  }
  // browsers allow sound only after a tap / click / key.
  // Phones are stricter than computers:
  //  - Android / Chrome: a finger "pointerdown" does not count, only touchend / click;
  //  - iPhone: a sound must START inside the tap (we play 1 silent sample), the context
  //    can be "interrupted" (call, app in background), and the silent switch mutes Web
  //    Audio... unless the page says it plays media (audioSession) or an <audio> element
  //    plays (older iOS): the "unmute" trick below.
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
  let keepAlive = null; // iOS only: a looping silent <audio>
  function silentWav() {
    const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); // 0.1 s of silence, 16 bits mono 44.1 kHz
    const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  }
  function keepAliveSync() {
    if (!IOS || navigator.audioSession) return;
    const on = allowed && !prefs.m;
    if (on && !keepAlive) { try { keepAlive = new Audio(silentWav()); keepAlive.loop = true; keepAlive.setAttribute("playsinline", ""); } catch (e) { return; } }
    if (!keepAlive) return;
    if (on) keepAlive.play().catch(() => {}); else keepAlive.pause();
  }
  let primed = false;
  const unlock = (ev) => {
    if (ev && ev.type === "pointerdown" && ev.pointerType && ev.pointerType !== "mouse") return; // not a gesture for a finger
    const c = ensure();
    if (!c) return;
    if (c.state !== "running") c.resume().catch(() => {});
    if (!primed || c.state !== "running") { // a silent sample started INSIDE the tap (iPhone)
      try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); primed = true; } catch (e) {}
    }
    keepAliveSync();
    Object.keys(loops).forEach((k) => { const L = loops[k]; if (L.want && !L.cur) startLoop(k); });
  };
  ["pointerdown", "touchend", "click", "keydown"].forEach((t) => window.addEventListener(t, unlock, { passive: true, capture: true }));
  // back from the background: the phone may have paused the sound
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx && ctx.state !== "running") ctx.resume().catch(() => {}); });
  // true when the browser still waits for a tap before any sound (the game can show a hint)
  const needsTap = () => !prefs.m && (!ctx || ctx.state !== "running");

  function load(name) {
    if (!buffers[name]) {
      const c = ensure();
      buffers[name] = !c ? Promise.resolve(null) : fetch(DIR + name + ".mp3")
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => (b ? new Promise((ok) => c.decodeAudioData(b, ok, () => ok(null))) : null))
        .catch(() => null);
    }
    return buffers[name];
  }
  function play(name, o) {
    o = o || {};
    if (prefs.m || !allowed || !name) return;
    const c = ensure();
    if (!c || c.state !== "running") return;
    const now = performance.now();
    if (now - (lastAt[name] || 0) < (o.gap || 70) || playing >= 8) return;
    lastAt[name] = now;
    load(name).then((buf) => {
      if (!buf) { if (o.fallback) play(o.fallback, Object.assign({}, o, { fallback: null })); return; } // e.g. a skill without its own sound yet
      const src = c.createBufferSource();
      src.buffer = buf;
      // a small random pitch so repeated hits do not sound copied
      src.playbackRate.value = (o.rate || 1) * (o.exact ? 1 : 0.94 + Math.random() * 0.12);
      const g = c.createGain();
      g.gain.value = o.vol == null ? 1 : o.vol;
      src.connect(g); g.connect(fxBus);
      playing++;
      src.onended = () => { playing--; };
      src.start();
    });
  }
  function startLoop(ch) {
    const L = loops[ch], name = L.want, c = ensure();
    if (!c || c.state !== "running" || !name) return;
    if (ch === "mus" && !prefs.mu) return;
    load(name).then((buf) => {
      if (!buf || L.want !== name || L.cur) return;
      const src = c.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = c.createGain();
      g.gain.setValueAtTime(0, c.currentTime);
      g.gain.linearRampToValueAtTime(L.vol, c.currentTime + 1.5);
      src.connect(g); g.connect(ch === "mus" ? musBus : fxBus);
      src.start();
      L.cur = { src, g }; L.name = name;
    });
  }
  function stopLoop(ch) {
    const L = loops[ch];
    if (!L.cur) return;
    const old = L.cur, c = ctx;
    L.cur = null; L.name = null;
    try { old.g.gain.setValueAtTime(old.g.gain.value, c.currentTime); old.g.gain.linearRampToValueAtTime(0, c.currentTime + 1.2); old.src.stop(c.currentTime + 1.3); } catch (e) {}
  }
  function setLoop(ch, name) {
    const L = loops[ch];
    L.want = name || null;
    if (L.name === L.want && L.cur) return;
    stopLoop(ch);
    if (L.want) startLoop(ch);
  }
  const ambience = (name) => setLoop("amb", name);
  const music = (name) => setLoop("mus", name);
  window.GMSfx = {
    play, ambience, music, load, needsTap,
    musicOn: () => prefs.mu,
    setMusicOn(on) { prefs.mu = !!on; save(); if (on) setLoop("mus", loops.mus.want); else stopLoop("mus"); },
    volume: () => prefs.v, muted: () => prefs.m,
    setVolume(v) { prefs.v = Math.max(0, Math.min(1, v)); save(); applyGain(); },
    musicVolume: () => prefs.mv,
    setMusicVolume(v) { prefs.mv = Math.max(0, Math.min(1, v)); save(); applyGain(); },
    setMuted(m) { prefs.m = !!m; save(); applyGain(); },
    setAllowed(a) { allowed = !!a; applyGain(); },
  };
})();
