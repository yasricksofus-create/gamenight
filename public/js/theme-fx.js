// theme-fx.js -- GENERIC scenery, moving effects and music of the site's THEMES
// (css/themes.css). Used by the Salon page and by games (Kietkoutsa). It knows no
// game rule: a page only tells it which theme is on and whether media plays.
//   ThemeFx.setTheme(id, {music})  -> scenery + effect of a theme (snow, confetti, sparkles);
//                                     music:false = never play the theme music here
//                                     (e.g. phones in a game: only the shared screen plays it)
//   ThemeFx.media(playing)         -> the page says "a song / video is playing" (true/false)
//   ThemeFx.music(on)              -> background music on/off (remembered on the device)
//   ThemeFx.celebrate({name, sound}) -> birthday animation: "Joyeux anniversaire <name>",
//                                     confetti burst, and (sound:true) the tune
//
// Scenery: a fixed layer (.gn-deco) drawn by css/themes.css.
// Effects: a <canvas> BEHIND the page content (cards stay perfectly readable),
// paused when the tab is hidden, and switched OFF for people who ask their
// phone for less motion (prefers-reduced-motion).
//
// Music: no sound file. The browser plays it itself with Web Audio (a soft
// "music box"), on TRADITIONAL tunes that belong to everyone (Jingle Bells, 1857;
// Deck the Halls, traditional Welsh carol; Happy Birthday / "Good Morning to
// All", 1893, public domain).
// It only plays while nothing else plays: it fades out as soon as a song or a
// video starts, and comes back softly a few seconds after everything stopped.
// Browsers only allow sound after a first tap on the page: it starts then.
window.ThemeFx = (function () {
  "use strict";
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let theme = "zine";

  // ======================= EFFECTS (canvas) =======================
  const canvas = document.createElement("canvas");
  canvas.className = "gn-fx";
  canvas.setAttribute("aria-hidden", "true");
  // scenery layer (pictures come from css/themes.css)
  const deco = document.createElement("div");
  deco.className = "gn-deco";
  deco.setAttribute("aria-hidden", "true");
  deco.innerHTML = '<i class="gn-deco-a"></i><i class="gn-deco-b"></i><i class="gn-deco-c"></i><i class="gn-deco-d"></i><i class="gn-deco-e"></i>';
  function ensureLayers() {
    if (!document.body) return;
    if (!deco.isConnected) document.body.prepend(deco);
    if (!canvas.isConnected) deco.after(canvas);
  }
  let ctx = null, parts = [], raf = 0, W = 0, H = 0, last = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const COLORS = {
    anniv: ["#ff5fa2", "#38bdf8", "#ffd84d", "#34d399", "#a78bfa"],
    whimsy: ["#b9a6ff", "#ffb3c7", "#8fe3c6", "#ffe3a3"],
  };
  function spawn(top) {
    const y = top ? rnd(-H * 0.2, -10) : rnd(0, H);
    if (theme === "noel") return { k: "noel", x: rnd(0, W), y, r: rnd(1.8, 4.4), vy: rnd(18, 45), sway: rnd(0.4, 1.4), ph: rnd(0, 6.3) };
    if (theme === "anniv") return { k: "anniv", x: rnd(0, W), y, w: rnd(5, 9), h: rnd(8, 14), vy: rnd(30, 60), rot: rnd(0, 6.3), vr: rnd(-2.5, 2.5),
      sway: rnd(0.5, 1.5), ph: rnd(0, 6.3), c: COLORS.anniv[Math.floor(Math.random() * COLORS.anniv.length)] };
    return { k: "whimsy", x: rnd(0, W), y: rnd(0, H), r: rnd(2, 5), vy: rnd(-10, -4), ph: rnd(0, 6.3), tw: rnd(0.6, 1.6),
      c: COLORS.whimsy[Math.floor(Math.random() * COLORS.whimsy.length)] };
  }
  function star(g, x, y, r) { // 4-point sparkle
    g.beginPath();
    g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill();
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    const g = ctx;
    g.clearRect(0, 0, W, H);
    const time = t / 1000;
    let gone = false;
    for (const p of parts) {
      const was = theme; // a particle respawns as its own kind
      if (p.k === "noel") {
        p.y += p.vy * dt; p.x += Math.sin(time * p.sway + p.ph) * 12 * dt;
        if (p.y > H + 5) { theme = "noel"; Object.assign(p, spawn(true)); theme = was; }
        g.fillStyle = "rgba(255,255,255,.95)"; g.strokeStyle = "rgba(29,43,34,.28)"; g.lineWidth = 1;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); g.stroke();
      } else if (p.k === "anniv") {
        p.y += p.vy * dt; p.x += Math.sin(time * p.sway + p.ph) * 20 * dt; p.rot += p.vr * dt;
        if (p.y > H + 15) { if (p.party) { p.dead = true; gone = true; continue; } theme = "anniv"; Object.assign(p, spawn(true)); theme = was; }
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.abs(Math.cos(time * 2 + p.ph)) * 0.8 + 0.2);
        g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
      } else if (p.k === "whimsy") {
        p.y += p.vy * dt; p.x += Math.sin(time * 0.5 + p.ph) * 6 * dt;
        if (p.y < -10) { theme = "whimsy"; Object.assign(p, spawn(false)); theme = was; p.y = H + 10; }
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * p.tw * 2 + p.ph));
        g.globalAlpha = a; g.fillStyle = p.c; star(g, p.x, p.y, p.r * 1.6); g.globalAlpha = 1;
      }
    }
    if (gone) parts = parts.filter((p) => !p.dead);
    if (!parts.length) { cancelAnimationFrame(raf); raf = 0; g.clearRect(0, 0, W, H); }
  }
  function startFx() {
    stopFx();
    ensureLayers();
    if (reduceMotion || !["noel", "anniv", "whimsy"].includes(theme)) return;
    ctx = canvas.getContext("2d");
    resize();
    const n = { noel: 55, anniv: 34, whimsy: 26 }[theme] * (W < 500 ? 0.7 : 1);
    parts = Array.from({ length: Math.round(n) }, () => spawn(false));
    last = 0;
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }
  function stopFx() { cancelAnimationFrame(raf); raf = 0; parts = []; if (ctx) ctx.clearRect(0, 0, W, H); }
  window.addEventListener("resize", () => { if (parts.length) resize(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (parts.length && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    if (document.hidden) duck(true, "hidden"); else duck(false, "hidden");
  });

  // ======================= CHRISTMAS MUSIC BOX =======================
  const MUSIC_KEY = "salon_music";
  let musicOn = (function () { try { return localStorage.getItem(MUSIC_KEY) !== "0"; } catch (e) { return true; } })();
  let actx = null, master = null, playing = false, timer = null, songIdx = 0, unlocked = false, allowed = true;
  const reasons = new Set(); // why the music is silent right now ("media", "hidden")
  let resumeTimer = null;

  const NOTE = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
  const freq = (n) => { const m = /^([A-G]#?)(\d)$/.exec(n); return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };
  // [note, beats] ; traditional tunes (public domain)
  const JINGLE_A = [["E5",1],["E5",1],["E5",2],["E5",1],["E5",1],["E5",2],["E5",1],["G5",1],["C5",1.5],["D5",.5],["E5",4]];
  const SONGS = [
    { name: "Jingle Bells", bpm: 104, notes: JINGLE_A.concat([["F5",1],["F5",1],["F5",1.5],["F5",.5],["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5],
      ["E5",1],["D5",1],["D5",1],["E5",1],["D5",2],["G5",2]], JINGLE_A, [["F5",1],["F5",1],["F5",1],["F5",1],["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5],
      ["G5",1],["G5",1],["F5",1],["D5",1],["C5",4]]) },
    { name: "Deck the Halls", bpm: 96, notes: (function () {
      const a = [["G5",1.5],["F5",.5],["E5",1],["D5",1],["C5",1],["D5",1],["E5",1],["C5",1],["D5",.5],["E5",.5],["F5",.5],["D5",.5],["E5",1.5],["D5",.5],["C5",1],["B4",1],["C5",2]];
      return a.concat(a, [["D5",1.5],["E5",.5],["F5",1],["D5",1],["E5",1.5],["F5",.5],["G5",1],["D5",1],["E5",.5],["F#5",.5],["G5",1],["A5",.5],["B5",.5],["C6",1],["B5",1],["A5",1],["G5",2],
        ["G5",1.5],["F5",.5],["E5",1],["D5",1],["C5",1],["D5",1],["E5",1],["C5",1],["A5",.5],["A5",.5],["A5",.5],["A5",.5],["G5",1.5],["F5",.5],["E5",1],["D5",1],["C5",2]]);
    })() },
  ];
  // a soft low note at the start of each bar, from the chord that fits the melody
  function bassFor(n) {
    const pc = n.replace(/\d/, "");
    if (["C", "E", "G"].includes(pc)) return "C3";
    if (["F", "A"].includes(pc)) return "F3";
    return "G2"; // D, B, F#
  }
  function bell(t, f, vol, len) {
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(master);
    [[1, 1], [2, 0.32], [4.2, 0.08]].forEach(([mul, amp]) => { // a sine "music box" with 2 soft overtones
      const o = actx.createOscillator(), og = actx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(f * mul, t); og.gain.value = amp;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + len + 0.05);
    });
  }
  function scheduleSong() {
    if (!actx || !playing) return;
    const song = SONGS[songIdx % SONGS.length]; songIdx++;
    const beat = 60 / song.bpm;
    let t = actx.currentTime + 0.15, beats = 0;
    song.notes.forEach(([n, b]) => {
      bell(t, freq(n), 0.16, Math.max(0.6, b * beat * 1.6));
      if (beats % 4 === 0) bell(t, freq(bassFor(n)), 0.07, beat * 3.5);
      t += b * beat; beats += b;
    });
    const total = (t - actx.currentTime) * 1000 + 3500; // a short silence between tunes
    timer = setTimeout(scheduleSong, total);
  }
  function audioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!actx) { actx = new AC(); master = actx.createGain(); master.connect(actx.destination); }
    if (actx.state === "suspended") actx.resume().catch(() => {});
    return actx;
  }
  function startMusic() {
    if (playing || theme !== "noel" || !musicOn || !allowed || !unlocked || reasons.size) return;
    try {
      if (!audioCtx()) return;
      const vol = (window.Sound && Sound.getMaster) ? Sound.getMaster() : 1;
      master.gain.cancelScheduledValues(actx.currentTime);
      master.gain.setValueAtTime(0.0001, actx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.5 * vol + 0.0001, actx.currentTime + 2.5); // fades in softly
      playing = true;
      scheduleSong();
    } catch (e) { playing = false; }
  }
  function stopMusic(fast) {
    clearTimeout(timer);
    if (!playing || !actx) { playing = false; return; }
    playing = false;
    const now = actx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + (fast ? 0.25 : 0.8));
    // notes already scheduled die out under the faded volume; new ones start fresh later
    const old = master;
    setTimeout(() => { try { old.disconnect(); } catch (e) {} }, 1200);
    master = actx.createGain(); master.gain.value = 0.0001; master.connect(actx.destination);
  }
  // silence for a reason (media playing, tab hidden); comes back when no reason is left
  function duck(on, why) {
    clearTimeout(resumeTimer);
    if (on) { reasons.add(why); stopMusic(why === "media"); return; }
    reasons.delete(why);
    if (!reasons.size) resumeTimer = setTimeout(startMusic, why === "media" ? 6000 : 500);
  }
  // first tap anywhere = sound allowed
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    startMusic();
  }
  ["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, unlock, { capture: true, passive: true }));

  // ======================= BIRTHDAY ANIMATION =======================
  // Happy Birthday ("Good Morning to All", Hill sisters, 1893): public domain.
  // 3/4 time; the 4 lines light up one after the other like karaoke.
  const BIRTHDAY = [
    [["G4",.75],["G4",.25],["A4",1],["G4",1],["C5",1],["B4",2]],
    [["G4",.75],["G4",.25],["A4",1],["G4",1],["D5",1],["C5",2]],
    [["G4",.75],["G4",.25],["G5",1],["E5",1],["C5",1],["B4",1],["A4",2.5]],
    [["F5",.75],["F5",.25],["E5",1],["C5",1],["D5",1],["C5",3]],
  ];
  const BDAY_BPM = 100;
  const lineMs = (l) => l.reduce((a, [, b]) => a + b, 0) * 60000 / BDAY_BPM;
  let party = null;
  // extra confetti for the party, whatever the theme of the page
  function burst(n) {
    ensureLayers();
    if (reduceMotion) return;
    if (!ctx) { ctx = canvas.getContext("2d"); resize(); }
    const was = theme; theme = "anniv";
    for (let i = 0; i < n; i++) { const p = spawn(true); p.y = rnd(-H, 0); p.vy *= 1.6; p.party = true; parts.push(p); }
    theme = was;
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function celebrate(o) {
    o = o || {};
    const name = String(o.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24);
    if (party) party.close();
    const el = document.createElement("div");
    el.className = "gn-party";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Joyeux anniversaire " + name);
    el.innerHTML = '<div class="gn-party-card"><div class="gn-party-cake" aria-hidden="true">🎂</div>' +
      '<p class="gn-party-kicker">Joyeux anniversaire</p><p class="gn-party-name"></p><ol class="gn-party-lines"></ol>' +
      '<button type="button" class="gn-party-close">Fermer</button></div>';
    el.querySelector(".gn-party-name").textContent = name || "🎉";   // textContent: never read as HTML
    const ol = el.querySelector(".gn-party-lines");
    ["Joyeux anniversaire", "Joyeux anniversaire", "Joyeux anniversaire " + name, "Joyeux anniversaire !"].forEach((t) => {
      const li = document.createElement("li"); li.textContent = t; ol.appendChild(li);
    });
    document.body.appendChild(el);
    const timers = [];
    let gain = null;
    const close = () => {
      timers.forEach(clearTimeout);
      if (gain && actx) { try { gain.gain.setTargetAtTime(0.0001, actx.currentTime, 0.05); } catch (e) {} }
      el.remove();
      if (party && party.el === el) party = null;
      duck(false, "party");
    };
    el.querySelector(".gn-party-close").onclick = close;
    el.addEventListener("click", (e) => { if (e.target === el) close(); });
    party = { el, close };
    burst(120);
    duck(true, "party"); // the theme music steps aside
    // the lines light up with the tune (with or without sound)
    let t = 400;
    const lis = ol.querySelectorAll("li");
    BIRTHDAY.forEach((line, i) => { timers.push(setTimeout(() => { lis.forEach((x, k) => x.classList.toggle("on", k === i)); if (i === 2) burst(60); }, t)); t += lineMs(line); });
    timers.push(setTimeout(() => { lis.forEach((x) => x.classList.add("on")); burst(80); }, t));
    timers.push(setTimeout(close, t + 6000));
    if (o.sound && audioCtx()) {
      const vol = (window.Sound && Sound.getMaster) ? Sound.getMaster() : 1;
      gain = actx.createGain(); gain.gain.value = 0.9 * vol + 0.0001; gain.connect(actx.destination);
      const keep = master; master = gain; // bell() plays into `master`
      const beat = 60 / BDAY_BPM;
      let at = actx.currentTime + 0.4;
      BIRTHDAY.forEach((line) => line.forEach(([n, b]) => {
        bell(at, freq(n), 0.22, Math.max(0.7, b * beat * 1.5));
        bell(at, freq(n) / 2, 0.06, b * beat * 1.2);
        at += b * beat;
      }));
      master = keep;
    }
    return close;
  }

  return {
    setTheme(id, opts) {
      theme = id || "zine";
      allowed = !(opts && opts.music === false);
      startFx();
      if (theme === "noel" && allowed) startMusic(); else stopMusic(false);
    },
    celebrate,
    get partyOpen() { return !!party; },
    media(isPlaying) { duck(!!isPlaying, "media"); },
    music(on) {
      musicOn = !!on;
      try { localStorage.setItem(MUSIC_KEY, on ? "1" : "0"); } catch (e) {}
      if (on) { unlocked = true; startMusic(); } else stopMusic(false);
    },
    get musicOn() { return musicOn; },
    get musicPlaying() { return playing; },
    hasMusic: (id) => id === "noel",
    _songs: SONGS, // for the tests
  };
})();
