// common.js -- Shared helpers, NEON/club styles and reusable UI for
// "Kietkoutsa Reborn". Loaded for BOTH the host screen and the phones.
//
// What lives here:
//   kktEsc / kktAvatar / kktToast      small helpers
//   kktPatch                           update a block only if its HTML changed
//                                      (no flicker, inputs keep their focus)
//   kktAudio                           synced playback of the 30s previews
//   kktDrum                            synthesised drum roll (reveal)
//   KktSearch                          search + suggestions + my picks
//   kktVoteBlock / kktLeaderboard ...  reusable pieces of UI
(function () {
  window.kktEsc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  };

  // An avatar is the player's pixel-art face (made with the site's avatar
  // creator, managed by the engine). Drawn by PixelAvatar (public/js).
  window.kktAvatar = function (av, size) {
    size = size || 48;
    const url = window.PixelAvatar ? PixelAvatar.url(av || PixelAvatar.presets[0].parts) : "";
    return `<span class="kkt-av px" style="width:${size}px;height:${size}px"><img src="${url}" alt="" width="${size}" height="${size}"></span>`;
  };

  // Replace the content of #id only when it really changed.
  const patchCache = {};
  window.kktPatch = function (id, html) {
    const el = document.getElementById(id);
    if (!el) return null;
    if (patchCache[id] === html && el.innerHTML !== "") return null; // unchanged
    patchCache[id] = html;
    el.innerHTML = html;
    window.kktTickDirty = true; // the live counters must look for their elements again
    return el;
  };
  window.kktPatchReset = function () { Object.keys(patchCache).forEach((k) => delete patchCache[k]); window.kktTickDirty = true; };

  // Every animation duration of the game screens in one place. The reveal length
  // must match the server's (config.js): the server sends it as result.animMs.
  window.KKT_TIMING = {
    REVEAL_START_MS: 300,  // first vote arrow
    REVEAL_STEP_MS: 450,   // one more arrow every...
    DRUM_MS: 1600,         // drum roll, then the owner appears
    TOAST_MS: 2600,
  };

  // Server time. During a pause the game clock is FROZEN at the pause moment, so
  // countdowns and progress bars stop instead of running down.
  window.kktPausedAt = 0;
  window.kktNow = function () {
    if (window.kktPausedAt) return window.kktPausedAt;
    return window.ServerClock ? ServerClock.now() : Date.now();
  };
  const realNow = () => (window.ServerClock ? ServerClock.now() : Date.now());

  // Phone vibration (ignored by computers and iPhones, which cannot vibrate).
  window.kktBuzz = function (pattern) {
    try { if (navigator.vibrate && !document.hidden) navigator.vibrate(pattern || 60); } catch (e) {}
  };
  // Short synthesised "ding" (used when everybody has voted).
  window.kktDing = function () {
    try {
      const ctx = kktAudioCtx();
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume();
      const master = (window.Sound && Sound.getMaster) ? Sound.getMaster() : 0.5;
      [880, 1320].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.12;
        o.frequency.value = f; o.type = "triangle";
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * master, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.4);
      });
    } catch (e) {}
  };

  // High-contrast mode (remembered on this device): plain dark background,
  // brighter text, no moving equaliser. Good for projectors and sunlight.
  window.kktContrast = {
    get on() { try { return localStorage.getItem("kkt_contrast") === "1"; } catch (e) { return false; } },
    toggle() {
      const v = !this.on;
      try { localStorage.setItem("kkt_contrast", v ? "1" : "0"); } catch (e) {}
      document.body.classList.toggle("kkt-contrast", v);
      return v;
    },
    apply() { document.body.classList.toggle("kkt-contrast", this.on); },
  };

  // ---------- one shared Web Audio engine (visualiser + drum roll) ----------
  window.kktAudioCtx = function () {
    if (window._kktCtx) return window._kktCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    window._kktCtx = new AC();
    return window._kktCtx;
  };

  // ---------- synced audio ----------
  // A round is a list of "segments" {url, at, dur}: play `url` starting at server
  // time `at`. If we arrive late (reload, slow phone), we SEEK to the right
  // second so everybody hears the same thing at the same time.
  // On the host screen, the "viz" mode routes the preview through our own server
  // (/api/music/preview) -- first made for the old equaliser, kept because it is
  // the tested path; if that fails we fall back to the direct link automatically.
  // If the direct link fails too, the `failed` callback tells the game (the host
  // then asks to skip the song).
  // The search "preview" button uses its OWN player, so it never cuts a round.
  window.kktAudio = (function () {
    const els = {};
    let timers = [], segs = [], useViz = false, current = null, onBlocked = null, onFailed = null, onLate = null, lateSent = false, cache = [];
    function musicFlag() { document.body.classList.toggle("kkt-music", !!(current && !current.paused)); }
    // "Chargement du son…" badge while the browser is still downloading
    function loading(on) { document.body.classList.toggle("kkt-audio-wait", !!on); }
    function el(kind) {
      if (!els[kind]) {
        const a = new Audio();
        a.preload = "auto";
        if (kind === "viz") a.crossOrigin = "anonymous";
        if (window.Sound && Sound.attachExternal) Sound.attachExternal(a); else a.volume = 0.8;
        ["play", "pause", "ended"].forEach((ev) => a.addEventListener(ev, musicFlag));
        a.addEventListener("waiting", () => { if (segs.length && current === a) loading(true); });
        a.addEventListener("playing", () => {
          loading(false);
          // started late (slow download)? tell the game once, it can add the time back
          const seg = segs.find((x) => a._src && a._src.indexOf(encodeURIComponent(x.url)) >= 0 || a._src === x.url);
          if (!seg || lateSent || !onLate) return;
          const lateMs = (realNow() - seg.at) - a.currentTime * 1000;
          if (lateMs > 1500) { lateSent = true; onLate(Math.round(lateMs)); }
        });
        if (kind === "viz") a.addEventListener("error", () => { // proxy failed -> direct link
          if (!useViz || !a._src) return;
          useViz = false;
          const s = segs.find((x) => kktNow() < x.at + x.dur);
          if (s) play(s);
        });
        if (kind === "direct") a.addEventListener("error", () => { // the link itself is dead
          if (!a._src || !segs.length) return;
          if (onFailed) onFailed();
        });
        els[kind] = a;
      }
      return els[kind];
    }
    const srcOf = (url, viz) => (viz ? "/api/music/preview?u=" + encodeURIComponent(url) : url);
    function seekTo(a, seg) {
      const off = Math.max(0, (kktNow() - seg.at) / 1000);
      if (off < 0.25) return;
      try { a.currentTime = off; } catch (e) {}
    }
    function play(seg) {
      if (!seg || !seg.url) return;
      const viz = useViz;
      const a = el(viz ? "viz" : "direct");
      if (current && current !== a) { try { current.pause(); } catch (e) {} }
      if (els.search) { try { els.search.pause(); } catch (e) {} }
      current = a;
      const src = srcOf(seg.url, viz);
      if (a._src !== src) { a.src = src; a._src = src; }
      if (a.readyState < 3) loading(true);
      if (a.readyState >= 1) seekTo(a, seg);
      else a.addEventListener("loadedmetadata", () => seekTo(a, seg), { once: true });
      const p = a.play();
      if (p && p.catch) p.catch((err) => {
        if (err && err.name === "NotAllowedError") { if (onBlocked) onBlocked(); }
      });
    }
    function clear() { timers.forEach(clearTimeout); timers = []; }
    return {
      enableViz(on) { useViz = !!on; },
      // segs: [{url, at, dur}] ; blocked: browser refused autoplay ; failed: dead link
      // late(ms): the sound really started `ms` too late (host screen only)
      schedule(list, blocked, failed, late) {
        clear(); segs = list || []; onBlocked = blocked || null; onFailed = failed || null; onLate = late || null; lateSent = false;
        // the clock is not calibrated yet (page just opened): wait a moment, else
        // the song could start at the wrong second
        if (window.ServerClock && !ServerClock.ready) {
          const mine = segs;
          timers.push(setTimeout(() => { if (segs === mine) this.schedule(mine, blocked, failed, late); }, 400));
          return;
        }
        const now = kktNow();
        segs.forEach((seg, i) => {
          if (now >= seg.at + seg.dur) return;
          if (i === 0 || now >= seg.at) { // warm up the first one right away
            const a = el(useViz ? "viz" : "direct");
            const src = srcOf(seg.url, useViz);
            if (a._src !== src) { a.src = src; a._src = src; try { a.load(); } catch (e) {} }
          }
          if (now >= seg.at) play(seg);
          else timers.push(setTimeout(() => play(seg), seg.at - now));
        });
      },
      resume() { const s = segs.find((x) => kktNow() < x.at + x.dur) || segs[segs.length - 1]; if (s) play(s); },
      // simple preview (search results): its own player, plays from the start
      preview(url) {
        const a = el("search");
        if (a._src !== url) { a.src = url; a._src = url; }
        try { a.currentTime = 0; } catch (e) {}
        return a.play() || Promise.resolve();
      },
      stopPreview() { if (els.search) { try { els.search.pause(); } catch (e) {} } },
      // warm the browser cache with the next round's audio during the reveal
      preload(urls) {
        (urls || []).forEach((u) => {
          if (!u || cache.some((x) => x._u === u)) return;
          const x = new Audio(); x.preload = "auto"; x._u = u;
          x.src = srcOf(u, useViz);
          cache.push(x);
          if (cache.length > 4) { const old = cache.shift(); old.removeAttribute("src"); try { old.load(); } catch (e) {} }
        });
      },
      stop() { clear(); segs = []; onFailed = null; onLate = null; loading(false); Object.values(els).forEach((a) => { try { a.pause(); } catch (e) {} }); musicFlag(); },
      // "Réécouter 10 s": the start of a song again, on the search player
      replay(url, ms) {
        const a = el("search");
        if (a._src !== url) { a.src = url; a._src = url; }
        try { a.currentTime = 0; } catch (e) {}
        clearTimeout(a._stopT);
        a._stopT = setTimeout(() => { try { a.pause(); } catch (e) {} }, ms || 10000);
        return a.play() || Promise.resolve();
      },
      // phone came back from sleep / another app: the round sound must go on
      wake() {
        if (!segs.length || window.kktPausedAt) return;
        const s = segs.find((x) => kktNow() < x.at + x.dur);
        if (s && (!current || current.paused)) play(s);
        else if (s && current) seekTo(current, s);
      },
      get playing() { return !!(current && !current.paused); },
      get time() { return current ? current.currentTime : 0; }, // seconds into the excerpt
    };
  })();

  document.addEventListener("visibilitychange", () => { if (!document.hidden) kktAudio.wake(); });

  // ---------- synthesised drum roll (no sound file needed) ----------
  window.kktDrum = function (ms) {
    try {
      const ctx = kktAudioCtx();
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume();
      const master = (window.Sound && Sound.getMaster) ? Sound.getMaster() : 0.5;
      const noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      const t0 = ctx.currentTime, dur = (ms || 1600) / 1000;
      const hit = (t, vol, rate) => {
        const src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = rate || 1;
        const g = ctx.createGain(); g.gain.value = vol * master;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1800;
        src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t);
      };
      for (let t = 0; t < dur; t += 0.055) hit(t0 + t, 0.15 + 0.5 * (t / dur), 1);
      hit(t0 + dur, 0.9, 0.55); hit(t0 + dur + 0.02, 0.7, 0.35); // final crash
    } catch (e) {}
  };

  window.kktToast = function (msg) {
    let t = document.getElementById("kkt-toast");
    if (!t) { t = document.createElement("div"); t.id = "kkt-toast"; t.className = "kkt-toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), KKT_TIMING.TOAST_MS);
  };

  // Seconds left until `at` (server time), never negative.
  window.kktLeft = function (at) { return Math.max(0, Math.ceil((at - kktNow()) / 1000)); };

  // Fixed background layer behind everything (colour + screen lines, set in CSS).
  // The moving equaliser bars were removed on 11 Nov 2026 (user request).
  function ensureBg() {
    if (document.getElementById("kkt-bg")) return;
    const bg = document.createElement("div");
    bg.id = "kkt-bg";
    document.body.appendChild(bg);
  }

  window.kktInjectStyles = function () {
    ensureBg();
    if (document.getElementById("kkt-styles")) return;
    // the styles live in their own file (cached by the browser between visits)
    const l = document.createElement("link");
    l.id = "kkt-styles"; l.rel = "stylesheet"; l.href = "/games/kietkoutsa/client/style.css";
    document.head.appendChild(l);
  };

  // ---------- small UI builders ----------
  // On/off switch row for the settings.
  window.kktSwitch = function (key, on, label, desc, disabled) {
    return `<div class="kkt-sw"><div><div class="lb">${label}</div>${desc ? `<div class="ds">${desc}</div>` : ""}</div>
      <button class="kkt-switch ${on ? "on" : ""}" data-set="${key}" data-val="${on ? "0" : "1"}" ${disabled ? "disabled" : ""} aria-pressed="${on}" aria-label="${kktEsc(label)}"></button></div>`;
  };
  // Choice among values for the settings.
  window.kktChoice = function (key, cur, options) { // options: [[value,label],...]
    return `<div class="kkt-toggle">` + options.map(([v, l]) =>
      `<button data-set="${key}" data-val="${kktEsc(v)}" class="${String(cur) === String(v) ? "on" : ""}">${l}</button>`).join("") + `</div>`;
  };

  // "My avatar" block: preview + a button that opens the site's avatar creator
  // (window.editMyAvatar is provided by the host / player page of the engine).
  window.kktMyAvatar = function (av) {
    return `<div class="kkt-row">${kktAvatar(av, 64)}<button type="button" class="kkt-btn sm ghost" data-edit-avatar>Modifier mon avatar</button></div>`;
  };

  // Vote buttons for ONE part of the round.
  //   o = { part, suspects:[ids], players:[{id,name,avatar}], me, choice, second,
  //         eliminated:[ids], trend:{id:n}, locked, slot }
  window.kktVoteButtons = function (o) {
    const byId = {};
    (o.players || []).forEach((p) => (byId[p.id] = p));
    const list = (o.suspects || []).filter((id) => id !== o.me && byId[id]);
    return `<div class="kkt-votebtns ${list.length > 6 ? "compact" : ""}">` + list.map((id) => {
      const p = byId[id];
      const out = (o.eliminated || []).includes(id);
      const cls = [o.choice === id ? "on" : "", o.second === id ? "second" : "", out ? "out" : ""].join(" ");
      const tr = o.trend && o.trend[id] ? `<span class="tr">${o.trend[id]}</span>` : "";
      return `<button class="kkt-vb ${cls}" data-vote="${kktEsc(id)}" data-part="${o.part || 0}" data-slot="${o.slot || "first"}"
        ${out || o.locked ? "disabled" : ""}>${kktAvatar(p.avatar, 28)} ${kktEsc(p.name)}${p.ghost ? " 👻" : ""}${tr}</button>`;
    }).join("") + `</div>`;
  };

  // The full voting panel used by phones AND by the host's secret panel.
  window.kktVotePanel = function (s, you, me) {
    const v = you.vote || { p: [], second: null, bet: 1, locked: false };
    const locked = !!v.locked;
    let h = "";
    if (you.isOwner) {
      const which = s.parts.length > 1 ? " (extrait " + you.ownedParts.map((i) => i + 1).join(" + ") + ")" : "";
      h += `<div class="kkt-banner">🤫 C'est TON son${which}. Vote pour de faux pour ne pas te trahir !</div>`;
    }
    if (you.doubleOn) h += `<div class="kkt-banner gold">✖️2 Joker double actif sur cette manche</div>`;
    s.parts.forEach((_, i) => {
      h += `<div class="kkt-block">${s.parts.length > 1 ? `<h4>Extrait ${i + 1} : qui l'a mis ?</h4>` : `<h4>Qui a mis ce son ?</h4>`}` +
        kktVoteButtons({ part: i, suspects: s.suspects[i], players: s.players, me, choice: v.p[i], second: i === 0 ? v.second : null,
          eliminated: (s.eliminated || [])[i], trend: s.trend ? s.trend[i] : null, locked }) + `</div>`;
    });
    if (s.duo) {
      h += `<div class="kkt-block"><h4>2e choix (1 point si c'est lui)</h4>` +
        kktVoteButtons({ part: 0, slot: "second", suspects: s.suspects[0].filter((x) => x !== v.p[0]), players: s.players, me,
          choice: null, second: v.second, eliminated: (s.eliminated || [])[0], locked }) + `</div>`;
    }
    if (s.settings.mode === "truebluff") {
      h += `<div class="kkt-block"><h4>Ce son, c'est…</h4><div class="kkt-toggle">
        <button data-nature="sincere" class="${v.nature === "sincere" ? "on" : ""}" ${locked ? "disabled" : ""}>💖 Un vrai coup de cœur</button>
        <button data-nature="bluff" class="${v.nature === "bluff" ? "on" : ""}" ${locked ? "disabled" : ""}>🃏 Un bluff</button></div></div>`;
    }
    if (s.settings.bets) {
      h += `<div class="kkt-block"><h4>Ta mise</h4><div class="kkt-bets">` + [1, 2, 3].map((b) =>
        `<button data-bet="${b}" class="${(v.bet || 1) === b ? "on" : ""}" ${locked ? "disabled" : ""}>${b}🪙</button>`).join("") +
        `</div><div class="kkt-small">Juste = points × mise. Faux = tu perds mise − 1.</div></div>`;
    }
    const complete = s.parts.every((_, i) => v.p[i]);
    if (!locked && s.parts.some((_, i) => v.p[i])) h += `<p class="kkt-small" style="text-align:center">Touche à nouveau ton choix pour l'annuler.</p>`;
    h += `<div class="kkt-row kkt-center" style="margin-top:8px">` + (locked
      ? `<span class="kkt-voted">🔒 Vote verrouillé (+1 si juste)</span>`
      : `<button class="kkt-btn ghost sm" data-lock ${complete ? "" : "disabled"}>🔒 Je suis sûr (+1)</button>`) + `</div>`;
    if (you.jokers && s.settings.jokers) {
      const has = (j) => you.jokers.includes(j);
      h += `<div class="kkt-block"><h4>Jokers (1 fois par partie)</h4><div class="kkt-jokers">
        <button class="kkt-joker" data-joker="double" ${has("double") && !you.doubleOn ? "" : "disabled"}>✖️2 Double</button>
        <button class="kkt-joker" data-joker="spy" ${has("spy") ? "" : "disabled"}>🕵️ Espion</button>
        <button class="kkt-joker" data-joker="scramble" ${has("scramble") && !s.scrambled && !s.settings.blind ? "" : "disabled"}>🌀 Brouiller</button></div>
        <div id="kkt-spy-pick"></div></div>`;
    }
    return h;
  };
  // Hooks the buttons of kktVotePanel to actions.
  window.kktWireVotePanel = function (root, s, you, me, send) {
    root.querySelectorAll("[data-vote]").forEach((b) => (b.onclick = () => {
      const part = +b.getAttribute("data-part"), slot = b.getAttribute("data-slot");
      // tapping my current choice again cancels it
      if (slot === "first" && b.classList.contains("on")) return send("unvote", { part });
      kktBuzz(25);
      send("vote", { target: b.getAttribute("data-vote"), part, slot });
    }));
    root.querySelectorAll("[data-nature]").forEach((b) => (b.onclick = () => send("setNature", { nature: b.getAttribute("data-nature") })));
    root.querySelectorAll("[data-bet]").forEach((b) => (b.onclick = () => send("setBet", { bet: +b.getAttribute("data-bet") })));
    const lk = root.querySelector("[data-lock]"); if (lk) lk.onclick = () => send("lock");
    root.querySelectorAll("[data-joker]").forEach((b) => (b.onclick = () => {
      const kind = b.getAttribute("data-joker");
      if (kind !== "spy") return send("joker", { kind });
      const box = root.querySelector("#kkt-spy-pick");
      if (!box) return;
      box.innerHTML = `<p class="kkt-small">Espionner le vote de qui ?</p><div class="kkt-votebtns">` +
        s.players.filter((p) => p.id !== me && !p.ghost).map((p) => `<button class="kkt-vb" data-spy="${kktEsc(p.id)}">${kktAvatar(p.avatar, 24)} ${kktEsc(p.name)}</button>`).join("") + `</div>`;
      box.querySelectorAll("[data-spy]").forEach((x) => (x.onclick = () => { send("joker", { kind: "spy", target: x.getAttribute("data-spy") }); box.innerHTML = ""; }));
    }));
  };

  // Blind-test guess inputs (kept OUT of patched blocks so typing is never lost).
  // multi = two excerpts (Mashup): a switch chooses which one you are guessing.
  // mine = the excerpts that are MY songs (no guessing those).
  let guessPart = 0, guesses = [];
  window.kktGuessBox = function (multi, mine) {
    mine = mine || [];
    guessPart = mine.includes(0) && multi ? 1 : 0; guesses = [];
    const sw = multi ? `<div class="kkt-toggle" id="kkt-g-parts">${[0, 1].map((i) =>
      `<button data-gpart="${i}" class="${i === guessPart ? "on" : ""}" ${mine.includes(i) ? "disabled" : ""}>Extrait ${i + 1}</button>`).join("")}</div>` : "";
    return `<div class="kkt-block" id="kkt-guess"><h4>Blind test : trouve le titre / l'artiste (+1 chacun)</h4>${sw}
      <div class="kkt-row kkt-center"><input class="kkt-input" id="kkt-g-title" placeholder="Titre" autocomplete="off"/>
      <input class="kkt-input" id="kkt-g-artist" placeholder="Artiste" autocomplete="off"/>
      <button class="kkt-btn sm" id="kkt-g-send">Valider</button></div><p class="kkt-small" id="kkt-g-res"></p></div>`;
  };
  window.kktWireGuess = function (send) {
    const b = document.getElementById("kkt-g-send");
    if (!b) return;
    const go = () => send("guess", { part: guessPart, title: document.getElementById("kkt-g-title").value, artist: document.getElementById("kkt-g-artist").value });
    b.onclick = go;
    document.querySelectorAll("[data-gpart]").forEach((x) => (x.onclick = () => {
      guessPart = +x.getAttribute("data-gpart");
      document.querySelectorAll("[data-gpart]").forEach((y) => y.classList.toggle("on", y === x));
      ["title", "artist"].forEach((k) => { const i = document.getElementById("kkt-g-" + k); if (i) { i.value = ""; i.disabled = false; } });
      kktShowGuess(guesses);
    }));
    ["kkt-g-title", "kkt-g-artist"].forEach((id) => { const i = document.getElementById(id); if (i) i.onkeydown = (e) => { if (e.key === "Enter") go(); }; });
  };
  // g = the list of my guesses (one per excerpt) or one result {part, title, artist}
  window.kktShowGuess = function (g) {
    if (!g) return;
    if (Array.isArray(g)) guesses = g.slice();
    else { guesses[g.part || 0] = g; }
    g = guesses[guessPart] || { title: false, artist: false };
    const el = document.getElementById("kkt-g-res");
    if (!el) return;
    el.textContent = (g.title ? "✅ Titre trouvé " : "Titre : pas encore ") + " · " + (g.artist ? "✅ Artiste trouvé" : "Artiste : pas encore");
    ["title", "artist"].forEach((k) => { const i = document.getElementById("kkt-g-" + k); if (i && g[k]) i.disabled = true; });
  };

  // Leaderboard. opts: { me, key:"score"|"det"|"cam"|"total", gains:{id:n} }
  window.kktLeaderboard = function (lead, me, opts) {
    opts = opts || {};
    const key = opts.key || "score";
    const list = lead.slice().sort((a, b) => (b[key] || 0) - (a[key] || 0));
    return `<div class="kkt-lead">` + list.map((l) => {
      // same score = same rank (two players at 12 are both 1st, the next is 3rd)
      const i = list.filter((x) => (x[key] || 0) > (l[key] || 0)).length;
      const g = opts.gains && opts.gains[l.id];
      const gain = g ? `<span class="gain ${g < 0 ? "neg" : ""}">${g > 0 ? "+" : ""}${g}</span>` : "";
      return `<div class="kkt-le ${l.id === me ? "top" : ""}"><span class="rk">${i + 1}</span>${kktAvatar(l.avatar, 28)}
        <span class="nm">${kktEsc(l.name)}${l.id === me ? " (toi)" : ""}${l.left ? " <span class='ex'>(parti)</span>" : ""}${l.late ? " <span class='ex'>(arrivé en cours)</span>" : ""}</span>
        ${gain}<span class="sc">${l[key] || 0}</span></div>`;
    }).join("") + `</div>`;
  };

  // Reveal animation: votes appear one by one as "voter -> suspect", then the owner.
  // Calls done() at the end. Returns the total duration in ms.
  window.kktRevealArrows = function (el, result, startDelay, names) {
    names = names || {};
    if (!el) return 0;
    const parts = result.parts;
    el.innerHTML = result.votes.map((v) => {
      const picks = v.picks.map((pid, i) => {
        if (!pid) return "";
        const owner = parts[i] && parts[i].ownerId;
        const name = names[pid] || (parts.find((p) => p.ownerId === pid) || {}).ownerName || "?";
        return `<span>${parts.length > 1 ? "#" + (i + 1) + " " : ""}→ ${kktEsc(name)} ${pid === owner ? "✅" : "❌"}</span>`;
      }).join(" ");
      const good = v.picks.some((pid, i) => pid && parts[i] && pid === parts[i].ownerId);
      const extra = [v.bet > 1 ? v.bet + "🪙" : "", v.locked ? "🔒" : "", v.second ? "2e : " + kktEsc(names[v.second] || "?") : ""].filter(Boolean).join(" ");
      return `<div class="kkt-arrow ${good ? "good" : "bad"}">${kktAvatar(v.avatar, 26)} ${kktEsc(v.name)} ${picks} <span class="g">${extra}</span></div>`;
    }).join("") || `<p class="kkt-sub">Personne n'a voté…</p>`;
    const rows = el.querySelectorAll(".kkt-arrow");
    const step = KKT_TIMING.REVEAL_STEP_MS;
    rows.forEach((r, i) => setTimeout(() => r.classList.add("show"), (startDelay || 0) + i * step));
    return (startDelay || 0) + rows.length * step;
  };

  // ---------- search + suggestions + my picks (phones and host secret panel) ----------
  // ctx = { send, getState: () => state }   ; .update(you, state) patches it.
  const HISTORY_KEY = "gn_kkt_history";
  function history() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch (e) { return []; } }
  function remember(t) {
    try {
      const h = history().filter((x) => x.id !== t.id);
      h.unshift({ id: t.id, title: t.title, artist: t.artist, cover: t.cover, preview: t.preview, link: t.link, explicit: t.explicit, source: t.source });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 12)));
    } catch (e) {}
  }
  const GENRES = [["🔥 Tendances", "@charts"], ["🕘 Mes derniers", "@history"], ["Rap FR", "rap francais"], ["Pop", "pop hits"],
    ["Zouk", "zouk"], ["Maloya / Séga", "maloya"], ["Anime", "anime opening"], ["Années 2000", "hits 2000"], ["Rock", "rock classics"], ["Electro", "electro"]];

  window.KktSearch = function (el, send) {
    let timer = null, seq = 0, list = [], you = { subs: [], perPlayer: 1 }, st = null, mineSig = ""; const drafts = {}; // trackId -> note as typed (wins over the server copy)
    // Two columns on a wide screen (search ~2/3 left, my songs ~1/3 right),
    // one column on a phone: see .kkt-picker in style.css.
    el.innerHTML = `<div class="kkt-picker"><div class="kkt-pick-find">
      <input class="kkt-search" placeholder="Rechercher un titre, un artiste…" autocomplete="off"/>
      <div class="kkt-chips"><button class="kkt-chip" data-random>🎲 Un son au hasard</button>${GENRES.map(([l, q]) => `<button class="kkt-chip" data-q="${kktEsc(q)}">${l}</button>`).join("")}</div>
      <div class="kkt-results"></div></div>
      <aside class="kkt-pick-mine"><h3 class="kkt-h2">Mes morceaux <span class="kkt-pickc"></span></h3>
      <div class="kkt-mine"></div></aside></div>
      <div class="kkt-plbox" hidden>
        <div class="kkt-card"><h3 class="kkt-h2" style="margin-top:0">💿 Ta playlist</h3>
          <p class="kkt-sub">Le jeu y prend jusqu'à 42 sons au hasard (minimum 6). Les autres devront deviner qu'elle est à toi.
            <button class="kkt-btn ghost sm kkt-pl-rules" type="button">📖 Les règles</button></p>
          <h4 class="kkt-plh">Deezer</h4>
          <div class="kkt-row"><input class="kkt-input kkt-pl-url" style="flex:1;min-width:0" placeholder="Lien d'une playlist publique Deezer" autocomplete="off"/>
            <button class="kkt-btn kkt-pl-load">Charger</button></div>
          <h4 class="kkt-plh">Spotify <button class="kkt-btn ghost sm kkt-pl-tuto" type="button">❔ Ma playlist est sur Spotify</button></h4>
          <textarea class="kkt-input kkt-pl-sp" rows="3" placeholder="Colle ici les sons copiés depuis Spotify (Ctrl+A puis Ctrl+C dans la playlist)"></textarea>
          <div class="kkt-row"><button class="kkt-btn kkt-pl-spload">Charger depuis Spotify</button></div>
          <p class="kkt-pl-state kkt-sub" aria-live="polite"></p>
        </div></div>`;
    // playlist mode: the search is replaced by the playlist box
    const plbox = el.querySelector(".kkt-plbox"), picker = el.querySelector(".kkt-picker");
    const plUrl = el.querySelector(".kkt-pl-url"), plLoad = el.querySelector(".kkt-pl-load"), plState = el.querySelector(".kkt-pl-state");
    const plSp = el.querySelector(".kkt-pl-sp");
    const loadPl = () => { const u = plUrl.value.trim(); if (!u) return; plState.textContent = "Lecture de la playlist…"; send("loadPlaylist", { url: u }); };
    plLoad.onclick = loadPl;
    plUrl.onkeydown = (e) => { if (e.key === "Enter") loadPl(); };
    el.querySelector(".kkt-pl-spload").onclick = () => {
      const v = plSp.value.trim();
      if (!v) return kktPlTutorial();
      plState.textContent = "Je retrouve tes sons Spotify… (jusqu'à 30 s)";
      send("spotifyPaste", { text: v });
    };
    el.querySelector(".kkt-pl-tuto").onclick = () => kktPlTutorial();
    el.querySelector(".kkt-pl-rules").onclick = () => kktPlRules();
    const q = el.querySelector(".kkt-search");
    const results = el.querySelector(".kkt-results");
    const mine = el.querySelector(".kkt-mine");
    const pickc = el.querySelector(".kkt-pickc");
    const full = () => you.subs.length >= (you.perPlayer || 1);
    const noExplicit = () => !!(st && st.settings && st.settings.noExplicit);

    q.addEventListener("input", () => {
      const v = q.value.trim();
      clearTimeout(timer);
      if (!v) { results.innerHTML = ""; return; }
      timer = setTimeout(() => doSearch(v), 350);
    });
    el.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => {
      el.querySelectorAll("[data-q]").forEach((x) => x.classList.toggle("on", x === b));
      const v = b.getAttribute("data-q");
      if (v === "@history") return show(history(), "Pas encore d'historique sur cet appareil.");
      if (v === "@charts") return load("/api/music/charts");
      q.value = ""; doSearch(v);
    }));

    // "Un son au hasard": a random genre, then a random free song from it
    el.querySelector("[data-random]").onclick = () => {
      if (full()) return kktToast("Tu as déjà tous tes sons.");
      const pool = GENRES.filter(([, x]) => x[0] !== "@");
      const g = pool[Math.floor(Math.random() * pool.length)];
      results.innerHTML = `<p class="kkt-sub">Je cherche dans « ${kktEsc(g[0])} »…</p>`;
      fetch("/api/music/search?q=" + encodeURIComponent(g[1])).then((r) => r.json()).then((d) => {
        const ok = (d.results || []).filter((t) => !(noExplicit() && t.explicit));
        if (!ok.length) { results.innerHTML = `<p class="kkt-sub">Rien trouvé, réessaie.</p>`; return; }
        show(ok, "");
        const t = ok[Math.floor(Math.random() * Math.min(8, ok.length))];
        remember(t); send("submitTrack", { track: t });
        kktToast("🎲 " + t.title + " — tu peux le retirer avec ✕");
      }).catch(() => { results.innerHTML = `<p class="kkt-sub">Recherche indisponible.</p>`; });
    };

    let ctl = null;
    const memo = new Map(); // searches already done on this phone (5 min)
    function load(url) {
      const s = ++seq;
      if (ctl) ctl.abort(); // cancel the previous request for real
      const hit = memo.get(url);
      if (hit && Date.now() - hit.t < 300000) return show(hit.d.results || [], hit.d.error || "Aucun résultat.");
      ctl = new AbortController();
      results.innerHTML = `<p class="kkt-sub">Chargement…</p>`;
      fetch(url, { signal: ctl.signal }).then((r) => r.json()).then((d) => {
        if (!d.error) memo.set(url, { d, t: Date.now() });
        if (s === seq) show(d.results || [], d.error || "Aucun résultat.");
      }).catch((e) => { if (e.name !== "AbortError" && s === seq) results.innerHTML = `<p class="kkt-sub">Recherche indisponible.</p>`; });
    }
    function doSearch(query) { load("/api/music/search?q=" + encodeURIComponent(query)); }
    function show(l, emptyMsg) {
      list = l.filter((t) => !(noExplicit() && t.explicit));
      results.innerHTML = list.map((t, i) =>
        `<div class="kkt-res"><img src="${kktEsc(t.coverSmall || t.cover)}" loading="lazy" alt="" onerror="this.style.visibility='hidden'"/>
          <div class="info"><div class="t">${kktEsc(t.title)}${t.explicit ? '<span class="kkt-e">E</span>' : ""}</div><div class="a">${kktEsc(t.artist)}</div></div>
          <button class="kkt-mini" data-prev="${i}" aria-label="Écouter">▶</button>
          <button class="kkt-mini kkt-pick" data-pick="${i}" ${full() ? "disabled" : ""} aria-label="Choisir">+</button></div>`).join("")
        || `<p class="kkt-sub">${kktEsc(emptyMsg || "Aucun résultat.")}</p>`;
      results.querySelectorAll("[data-prev]").forEach((b) => (b.onclick = () => kktAudio.preview(list[+b.getAttribute("data-prev")].preview).catch(() => {})));
      results.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => {
        const t = list[+b.getAttribute("data-pick")];
        kktAudio.stopPreview(); remember(t); send("submitTrack", { track: t });
      }));
    }

    function update(y, state) {
      you = y || you; st = state || st;
      const plMode = !!(st && st.settings && st.settings.mode === "playlist");
      picker.hidden = plMode; plbox.hidden = !plMode;
      if (plMode) {
        const p = you.playlist;
        plState.innerHTML = p ? `✅ <b>${kktEsc(p.title)}</b> : ${p.n} sons gardés (${p.n / 6} manche${p.n > 6 ? "s" : ""} possible${p.n > 6 ? "s" : ""})` +
          (p.found != null && p.total ? ` · ${p.found} retrouvé${p.found > 1 ? "s" : ""} sur ${p.total}` : "") + `. Tu peux en charger une autre.` : "Pas encore de playlist.";
        return;
      }
      const max = you.perPlayer || 1, n = you.subs.length;
      pickc.textContent = n >= max ? `(${max}/${max} ✓)` : `(${n}/${max})`;
      const tb = st && st.settings && st.settings.mode === "truebluff";
      // rebuild "my picks" ONLY when the list itself changed. The secret notes are
      // NOT part of this signature: the server echoing a saved note must never
      // redraw the box you are typing in (that used to eat letters and spaces).
      const sig = JSON.stringify(you.subs.map((t) => [t.id, t.nature])) + tb;
      if (sig !== mineSig) {
        const focused = document.activeElement && document.activeElement.getAttribute("data-note");
        mineSig = sig;
        const many = you.subs.length > 1;
        mine.innerHTML = (many ? `<p class="kkt-small">Tes sons passent dans cet ordre (▲▼ pour changer).</p>` : "") + (you.subs.length ? you.subs.map((t, k) =>
          `<div class="kkt-res"><img src="${kktEsc(t.cover)}" alt="" onerror="this.style.visibility='hidden'"/>
            <div class="info"><div class="t">${many ? (k + 1) + ". " : ""}${kktEsc(t.title)}</div><div class="a">${kktEsc(t.artist)}</div></div>
            ${many ? `<button class="kkt-mini" data-mv="-1" data-id="${kktEsc(t.id)}" aria-label="Monter" ${k === 0 ? "disabled" : ""}>▲</button>
              <button class="kkt-mini" data-mv="1" data-id="${kktEsc(t.id)}" aria-label="Descendre" ${k === you.subs.length - 1 ? "disabled" : ""}>▼</button>` : ""}
            <button class="kkt-mini" data-prevm="${kktEsc(t.preview)}" aria-label="Écouter">▶</button>
            <button class="kkt-mini" data-rm="${kktEsc(t.id)}" aria-label="Retirer">✕</button>
            ${tb ? `<div class="kkt-toggle" style="flex:1 1 100%"><button data-nat="sincere" data-id="${kktEsc(t.id)}" class="${t.nature === "sincere" ? "on" : ""}">💖 Sincère</button>
              <button data-nat="bluff" data-id="${kktEsc(t.id)}" class="${t.nature === "bluff" ? "on" : ""}">🃏 Bluff</button></div>` : ""}
            <div class="note"><input class="kkt-input" data-note="${kktEsc(t.id)}" maxlength="120" placeholder="Message caché (révélé à la fin de la manche)" value="${kktEsc(t.id in drafts ? drafts[t.id] : (t.note || ""))}"/></div></div>`).join("")
          : `<p class="kkt-sub">Rien encore.</p>`);
        mine.querySelectorAll("[data-mv]").forEach((b) => (b.onclick = () => send("moveTrack", { trackId: b.getAttribute("data-id"), dir: +b.getAttribute("data-mv") })));
        mine.querySelectorAll("[data-prevm]").forEach((b) => (b.onclick = () => kktAudio.preview(b.getAttribute("data-prevm")).catch(() => {})));
        mine.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => send("removeTrack", { trackId: b.getAttribute("data-rm") })));
        mine.querySelectorAll("[data-nat]").forEach((b) => (b.onclick = () => send("setNature", { trackId: b.getAttribute("data-id"), nature: b.getAttribute("data-nat") })));
        mine.querySelectorAll("[data-note]").forEach((inp) => {
          // what you type stays in the box (drafts); it is sent once you pause
          // typing for 0.8 s, or when you leave the box
          const id = inp.getAttribute("data-note");
          let h = null;
          const push = () => { clearTimeout(h); h = null; send("setNote", { trackId: id, note: inp.value }); };
          inp.oninput = () => { drafts[id] = inp.value; clearTimeout(h); h = setTimeout(push, 800); };
          inp.onblur = () => { if (h) push(); };
          if (focused && focused === inp.getAttribute("data-note")) { inp.focus(); const L = inp.value.length; try { inp.setSelectionRange(L, L); } catch (e) {} }
        });
      }
      results.querySelectorAll("[data-pick]").forEach((b) => (b.disabled = full()));
    }
    return { update };
  };

  // Links to find a song on other apps (no account / API needed: search pages).
  window.kktStreamLinks = function (t) {
    const q = encodeURIComponent((t.title || "") + " " + (t.artist || ""));
    return `<a class="kkt-mini kkt-link" href="https://open.spotify.com/search/${q}" target="_blank" rel="noopener" aria-label="Chercher sur Spotify" title="Spotify">S</a>
      <a class="kkt-mini kkt-link" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener" aria-label="Chercher sur YouTube" title="YouTube">YT</a>` +
      (t.link ? `<a class="kkt-mini kkt-link" href="${kktEsc(t.link)}" target="_blank" rel="noopener" aria-label="Écouter" title="Deezer / Apple">↗</a>` : "");
  };

  // Podium picture (top 3 with avatars), drawn in a canvas, downloaded as PNG.
  window.kktPodiumImage = function (lead, title) {
    const W = 1080, H = 1080, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#1a0b33"); bg.addColorStop(1, "#05020c");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = "#ff2fb0"; g.font = "bold 76px sans-serif"; g.textAlign = "center";
    g.fillText("KIETKOUTSA REBORN", W / 2, 120);
    g.fillStyle = "#cbb8ff"; g.font = "36px sans-serif";
    g.fillText(title || new Date().toLocaleDateString("fr-FR"), W / 2, 180);
    const top = lead.slice().sort((a, b) => b.score - a.score).slice(0, 3);
    const spots = [[W / 2, 470, 300, "#ffd54a"], [W / 2 - 330, 560, 230, "#d9d9e8"], [W / 2 + 330, 610, 200, "#e09a5a"]];
    const loads = top.map((l, i) => new Promise((res) => {
      const [x, y, size, col] = spots[i];
      const img = new Image();
      img.onload = img.onerror = () => {
        g.fillStyle = col; g.beginPath(); g.arc(x, y, size / 2 + 10, 0, Math.PI * 2); g.fill();
        g.save(); g.beginPath(); g.arc(x, y, size / 2, 0, Math.PI * 2); g.clip();
        g.imageSmoothingEnabled = false;
        try { g.drawImage(img, x - size / 2, y - size / 2, size, size); } catch (e) {}
        g.restore();
        g.fillStyle = "#fff"; g.font = "bold 46px sans-serif";
        g.fillText((i + 1) + ". " + l.name, x, y + size / 2 + 70);
        g.fillStyle = col; g.font = "40px sans-serif";
        g.fillText(l.score + " pts", x, y + size / 2 + 120);
        res();
      };
      img.src = window.PixelAvatar ? PixelAvatar.url(l.avatar || PixelAvatar.presets[0].parts) : "";
    }));
    Promise.all(loads).then(() => {
      const a = document.createElement("a");
      a.download = "podium-kietkoutsa.png";
      a.href = c.toDataURL("image/png");
      document.body.appendChild(a); a.click(); a.remove();
      kktToast("Image du podium téléchargée");
    });
  };

  // "Mes soirées": a short summary of each finished game, kept on this device.
  window.kktEvenings = {
    list() { try { return JSON.parse(localStorage.getItem("kkt_evenings") || "[]"); } catch (e) { return []; } },
    save(s) {
      if (!s || !s.final || !s.leaderboard || !s.leaderboard.length) return;
      try {
        const id = (s.final.tracks || []).map((t) => t.title).join("|").slice(0, 200);
        const l = this.list().filter((x) => x.id !== id);
        const top = s.leaderboard.slice().sort((a, b) => b.score - a.score);
        l.unshift({ id, at: Date.now(), winner: top[0].name, players: top.length, songs: (s.final.tracks || []).length,
          best: s.final.trackRanking && s.final.trackRanking[0] ? s.final.trackRanking[0].title : "" });
        localStorage.setItem("kkt_evenings", JSON.stringify(l.slice(0, 10)));
      } catch (e) {}
    },
    html() {
      const l = this.list();
      if (!l.length) return "";
      return `<div class="kkt-card"><h2 class="kkt-h2" style="margin-top:0">Mes dernières soirées</h2>` + l.slice(0, 5).map((x) =>
        `<p class="kkt-small">${new Date(x.at).toLocaleDateString("fr-FR")} · 🏆 ${kktEsc(x.winner)} · ${x.players} joueurs · ${x.songs} sons${x.best ? " · top : " + kktEsc(x.best) : ""}</p>`).join("") + `</div>`;
    },
  };

  // Round by round recap (end of the game).
  window.kktHistoryHtml = function (hist) {
    if (!hist || !hist.length) return `<p class="kkt-sub">Pas d'historique.</p>`;
    return `<div class="kkt-hist">` + hist.map((h) => `<div class="kkt-card"><p class="kkt-eyebrow">Manche ${h.round}</p>` +
      h.parts.map((p) => `<div><b>${kktEsc(p.title)}</b> — ${kktEsc(p.artist)} · mis par <b>${kktEsc(p.owner)}</b> (${p.found} l'ont trouvé)</div>`).join("") +
      `<p class="kkt-small">${h.votes.map((v) => kktEsc(v.name) + " → " + v.picks.map(kktEsc).join(" / ")).join(" · ") || "Aucun vote"}</p></div>`).join("") + `</div>`;
  };

  // How to play (shown before the game, and to late arrivals).
  window.kktHowTo = function (mode) {
    return `<div class="kkt-howto">
      <p><b>1.</b> Chacun choisit en secret un ou plusieurs sons sur son téléphone.</p>
      <p><b>2.</b> Les sons passent un par un sur l'écran partagé.</p>
      <p><b>3.</b> Tout le monde vote : <b>qui a mis ce son ?</b> (même le propriétaire, pour ne pas se trahir).</p>
      <p><b>4.</b> +1 si tu trouves, bonus si tu es rapide ou sûr de toi. Le propriétaire gagne 1 point par personne trompée.</p>
      ${mode ? `<p><b>Mode ${kktEsc(mode.label)} :</b> ${kktEsc(mode.rule)}</p>` : ""}</div>`;
  };
  window.kktModal = function (title, html) {
    const m = document.createElement("div");
    m.className = "kkt-modal";
    m.innerHTML = `<div class="kkt-card kkt-modal-box" role="dialog" aria-modal="true"><h2 class="kkt-h2" style="margin-top:0">${kktEsc(title)}</h2>${html}
      <div class="kkt-row kkt-center"><button class="kkt-btn" data-close>OK</button></div></div>`;
    m.onclick = (e) => { if (e.target === m || e.target.hasAttribute("data-close")) m.remove(); };
    document.body.appendChild(m);
  };

  // ===================== PLAYLIST MODE (game-specific UI) =====================
  // A round = 6 hidden songs from ONE player's playlist. Each song: listen
  // (s.pl.song ms) then decide (s.pl.dec ms). Same clock maths as the server's
  // plClock(), so a pause (which shifts startsAt) moves everything.
  window.kktPlClock = function (s, now) {
    const p = s.pl, step = p.song + p.dec, el = (now || kktNow()) - s.startsAt;
    if (el < 0) return { step: 0, deciding: false, next: s.startsAt, end: s.startsAt + p.song };
    const i = Math.min(p.n - 1, Math.floor(el / step)), into = el - i * step;
    const deciding = into >= p.song;
    return { step: i, deciding, next: s.startsAt + i * step + (deciding ? step : p.song), end: s.startsAt + (i + 1) * step };
  };
  // Host + phone: the 6 song slots (points still on offer), lit by kktTick.
  window.kktPlRow = function (s, small) {
    const p = s.pl, sz = small ? 40 : 92;
    return `<div class="kkt-plrow-wrap" data-pl-start="${s.startsAt}" data-pl-song="${p.song}" data-pl-dec="${p.dec}" data-pl-acted="${kktEsc(JSON.stringify(p.acted))}" data-pl-g="${p.guessers}">
      <div class="kkt-plrow">${Array.from({ length: p.n }, (_, i) =>
        `<div class="kkt-plslot" data-pls="${i}"><div id="kkt-pls-${i}">${kktPlSlot(s, i, small)}</div>
          <span class="kkt-plpts">${p.n - i} pt${p.n - i > 1 ? "s" : ""}</span></div>`).join("")}</div>
      <p class="kkt-plst" data-pl-st></p></div>`;
  };
  // One slot: a spinning vinyl until the song's decision time is over, then
  // its cover, title and artist (the owner of the playlist stays secret).
  window.kktPlSlot = function (s, i, small) {
    const sz = small ? 40 : 92, t = (s.pl.shown || [])[i];
    if (!t) return `<div class="kkt-vinyl" style="width:${sz}px;height:${sz}px"></div><span class="kkt-small">Son ${i + 1}</span>`;
    return `<div class="kkt-plshown"><img src="${kktEsc(t.cover)}" alt="" style="width:${sz}px;height:${sz}px" onerror="this.style.visibility='hidden'"/>
      <span class="t">${kktEsc(t.title)}</span>${small ? "" : `<span class="a">${kktEsc(t.artist)}</span>`}</div>`;
  };
  // Called on every update: flips the slots of the songs now revealed.
  window.kktPlSlotsPatch = function (s, small) {
    if (s.pl) for (let i = 0; i < s.pl.n; i++) kktPatch("kkt-pls-" + i, kktPlSlot(s, i, small));
  };
  // Phone: what this player can do right now.
  //   owner      -> just bluff, +1 per player who misses
  //   listening  -> wait for the end of the song
  //   deciding   -> pass (keeps the try) / who owns it? / a title already heard
  window.kktPlPanel = function (s, you, me, last) {
    const p = you.pl || { tries: 2, foundAt: null, titles: [], acted: {} };
    if (p.owner) return `<div class="kkt-banner gold">💿 C'est TA playlist ! Fais une tête innocente : +1 point par joueur qui ne trouve pas.</div>`;
    const ck = kktPlClock(s), pts = s.pl.n - ck.step;
    const dots = `<span class="kkt-pltries">Essais ${"●".repeat(p.tries)}${"○".repeat(Math.max(0, 2 - p.tries))}</span>`;
    const found = p.foundAt != null ? `<p class="kkt-small">✅ Trouvé au son ${p.foundAt + 1}${p.titles.length ? " · titres : " + p.titles.map(kktEsc).join(", ") : ""}</p>`
      : p.titles.length ? `<p class="kkt-small">🎵 Titres trouvés : ${p.titles.map(kktEsc).join(", ")}</p>` : "";
    const msg = last && last.step === ck.step && last.msg ? `<p class="kkt-plmsg ${last.ok ? "ok" : last.ok === false ? "ko" : ""}">${kktEsc(last.msg)}</p>` : "";
    let h = `<div class="kkt-block kkt-plpanel"><div class="kkt-row" style="justify-content:space-between">${dots}<span class="kkt-small">Son ${ck.step + 1}/${s.pl.n}</span></div>`;
    if (!ck.deciding) return h + `<p class="kkt-pltitle">🎧 Écoute…</p><p class="kkt-small">Tu choisiras à la fin du son.</p>${found}${msg}</div>`;
    if (p.acted[ck.step] || p.tries <= 0) {
      return h + `<p class="kkt-pltitle">${p.tries <= 0 && !p.acted[ck.step] ? "Plus d'essai : tu écoutes la suite" : "✓ Choix envoyé"}</p>${msg}${found}
        <p class="kkt-small">Prochain son dans <span data-countdown="${ck.end}"></span></p></div>`;
    }
    const byId = {}; s.players.forEach((x) => (byId[x.id] = x));
    const sus = (s.suspects[0] || []).filter((id) => id !== me && byId[id]);
    h += `<p class="kkt-pltitle">🤔 À toi ! <span class="kkt-count" style="font-size:1.6rem" data-countdown="${ck.end}"></span></p>`;
    h += `<button class="kkt-btn ghost kkt-plpass" data-plpass>⏭️ Passer (je garde mon essai)</button>`;
    if (p.foundAt == null) {
      h += `<h4>C'est la playlist de qui ? <span class="kkt-plpts">${pts} pt${pts > 1 ? "s" : ""}</span></h4><div class="kkt-plwho">` +
        sus.map((id) => `<button class="kkt-vb" data-plown="${kktEsc(id)}">${kktAvatar(byId[id].avatar, 28)} ${kktEsc(byId[id].name)}</button>`).join("") + `</div>`;
    }
    h += `<h4>Ou le titre de ce son <span class="kkt-plpts">1 pt</span></h4>
      <div class="kkt-row"><input class="kkt-input" id="kkt-plt" style="flex:1;min-width:0" placeholder="Titre du son ${ck.step + 1}" autocomplete="off"/>
      <button class="kkt-btn sm" data-pltitle>OK</button></div>${found}</div>`;
    return h;
  };
  window.kktWirePlPanel = function (el, send) {
    if (!el) return;
    const t = el.querySelector("#kkt-plt");
    el.querySelectorAll("[data-plpass]").forEach((b) => (b.onclick = () => send("plPass", {})));
    el.querySelectorAll("[data-plown]").forEach((b) => (b.onclick = () => send("plOwner", { target: b.getAttribute("data-plown") })));
    const goT = () => { if (t && t.value.trim()) send("plTitle", { title: t.value }); };
    el.querySelectorAll("[data-pltitle]").forEach((b) => (b.onclick = goT));
    if (t) t.onkeydown = (e) => { if (e.key === "Enter") goT(); };
  };
  // Reveal (host + phone): whose playlist, its 6 songs, who found what.
  window.kktPlReveal = function (pr, small) {
    if (!pr) return "";
    return `<div class="kkt-card kkt-plreveal">
      <div class="kkt-owner ${small ? "" : "big"}">${kktAvatar(pr.ownerAvatar, small ? 36 : 52)} C'était la playlist de ${kktEsc(pr.owner)} ! <span class="kkt-small">(+${pr.ownerGain})</span></div>
      ${pr.title ? `<p class="kkt-sub">💿 ${kktEsc(pr.title)}</p>` : ""}
      <div class="kkt-trk">${pr.tracks.map((t, i) => `<div class="kkt-res"><img src="${kktEsc(t.cover)}" alt="" onerror="this.style.visibility='hidden'"/>
        <div class="info"><div class="t">${i + 1}. ${kktEsc(t.title)}</div><div class="a">${kktEsc(t.artist)}</div></div></div>`).join("")}</div>
      <table class="kkt-pltable"><tr><th>Joueur</th><th>Trouvé</th><th>Titres</th><th>Pts</th></tr>${pr.rows.map((r) =>
        `<tr><td>${kktAvatar(r.avatar, 22)} ${kktEsc(r.name)}</td><td>${r.foundAt ? "son " + r.foundAt + " (+" + r.ownPts + ")" : "—"}</td>
          <td>${r.titles.length ? r.titles.map(kktEsc).join(", ") : "—"}</td><td><b>+${r.gained}</b></td></tr>`).join("")}</table></div>`;
  };

  // "Ma playlist est sur Spotify": a step-by-step animated tutorial, in the
  // spirit of the "Ponder" scenes of the Minecraft mod Create: a small scene
  // plays each step, a timeline at the bottom lets you jump between steps.
  const ROWS = ["Song A — Artiste", "Song B — Artiste", "Song C — Artiste", "Song D — Artiste", "Song E — Artiste"];
  const win = (cls) => `<div class="pd-win ${cls || ""}"><div class="pd-bar"><i></i><i></i><i></i><span>Spotify · ordinateur</span></div>
    ${ROWS.map((r, i) => `<div class="pd-row" style="--i:${i}"><b>${i + 1}</b> ${r}</div>`).join("")}</div>`;
  const cursor = (x0, y0, x1, y1) => `<div class="pd-cursor" style="--x0:${x0}%;--y0:${y0}%;--x1:${x1}%;--y1:${y1}%"></div>`;
  const keys = (a, b) => `<div class="pd-keys"><kbd>${a}</kbd>+<kbd>${b}</kbd></div>`;
  const PONDER = [
    { t: "Sur un <b>ordinateur</b>, ouvre ta playlist dans l'appli Spotify (ou sur open.spotify.com).", h: win("in") + cursor(90, 90, 40, 34) },
    { t: "Clique sur un son, puis <b>Ctrl + A</b> (⌘ + A sur Mac) : tous les sons sont sélectionnés.", h: win("") + cursor(40, 34, 40, 34) + `<div class="pd-click"></div>` + keys("Ctrl", "A") },
    { t: "<b>Ctrl + C</b> (⌘ + C) : les liens de tous les sons sont copiés.", h: win("all") + keys("Ctrl", "C") +
      `<div class="pd-clip">📋</div>` + ROWS.map((_, i) => `<div class="pd-chip" style="--i:${i}">🔗</div>`).join("") },
    { t: "Reviens ici, colle (<b>Ctrl + V</b>) dans la case Spotify, puis « Charger ».", h: `<div class="pd-paste"><div class="pd-ta">${ROWS.map((_, i) =>
      `<span style="--i:${i}">https://open.spotify.com/track/…${i + 1}</span>`).join("")}</div><div class="pd-load">Charger</div></div>` + keys("Ctrl", "V") },
    { t: "Le jeu retrouve chaque son sur Deezer. Quelques-uns peuvent manquer : il te dit combien il en a trouvé.", h: `<div class="pd-found"><div class="pd-big">38 / 42</div>
      <div class="pd-gauge"><i></i></div><p>sons retrouvés ✓ · 36 gardés = 6 manches</p></div>` },
  ];
  // Phone version: the Spotify app cannot copy a whole playlist, so the
  // playlist is copied to Deezer with a free converter, then its link is pasted.
  const TMM = "https://www.tunemymusic.com/fr/transfer";
  const phone = (inner, bar) => `<div class="pd-phone"><div class="pd-pbar">${bar || ""}</div>${inner}</div>`;
  const sheet = (app) => `<div class="pd-sheet"><div>➕ Ajouter</div><div class="pd-hit">🔗 Copier le lien</div><div>✉️ Envoyer…</div></div>
    <div class="pd-share">⋯</div><div class="pd-click" style="left:82%;top:18%"></div><div class="pd-toast">Lien ${app} copié ✓</div>`;
  const PONDER_PHONE = [
    { t: "Dans l'appli <b>Spotify</b>, ouvre ta playlist, touche <b>⋯</b> puis <b>Partager → Copier le lien</b>.",
      h: phone(`<div class="pd-phead sp">Ma playlist</div>${ROWS.slice(0, 3).map((r) => `<div class="pd-prow">${r}</div>`).join("")}` + sheet("Spotify"), "Spotify") },
    { t: "Ouvre <b>TuneMyMusic</b> (bouton en bas), choisis <b>Spotify</b> comme source et colle le lien de ta playlist.",
      h: phone(`<div class="pd-tiles"><div class="pd-tile on">Spotify</div><div class="pd-tile">Apple</div><div class="pd-tile">YouTube</div><div class="pd-tile">Deezer</div></div>
        <div class="pd-field"><span>https://open.spotify.com/playlist/…</span></div><div class="pd-load sm">Charger</div>`, "🔒 tunemymusic.com") },
    { t: "Choisis <b>Deezer</b> comme destination, connecte ton compte Deezer (gratuit) et lance le transfert.",
      h: phone(`<p class="pd-cap">Destination</p><div class="pd-tiles"><div class="pd-tile">Spotify</div><div class="pd-tile">Apple</div><div class="pd-tile">YouTube</div><div class="pd-tile on">Deezer</div></div>
        <div class="pd-gauge"><i></i></div><p class="pd-cap">Transfert… 42 sons</p>`, "🔒 tunemymusic.com") },
    { t: "Dans l'appli <b>Deezer</b>, ouvre la nouvelle playlist (laisse-la <b>publique</b>), puis <b>⋯ → Partager → Copier le lien</b>.",
      h: phone(`<div class="pd-phead dz">Ma playlist · publique</div>${ROWS.slice(0, 3).map((r) => `<div class="pd-prow">${r}</div>`).join("")}` + sheet("Deezer"), "Deezer") },
    { t: "Reviens ici, colle le lien dans la case <b>Deezer</b>, puis « Charger ». C'est tout !",
      h: phone(`<p class="pd-cap">💿 Ta playlist · Deezer</p><div class="pd-field"><span>https://link.deezer.com/s/…</span></div><div class="pd-load sm">Charger</div>
        <p class="pd-cap pd-ok">✅ 36 sons gardés</p>`, "Game Night") },
  ];
  // Generic "Ponder"-like player: tabs of steps, one animated scene per step,
  // a clickable timeline, auto-advance. tabs = [{ id, label, steps, foot }].
  function kktPonder(title, tabs, startId) {
    const m = document.createElement("div");
    m.className = "kkt-modal";
    m.innerHTML = `<div class="kkt-card kkt-modal-box kkt-ponder" role="dialog" aria-modal="true">
      <h2 class="kkt-h2" style="margin-top:0">${title}</h2>
      ${tabs.length > 1 ? `<div class="pd-tabs">${tabs.map((t) => `<button data-pdtab="${t.id}">${t.label}</button>`).join("")}</div>` : ""}
      <p class="pd-text"></p><div class="pd-scene"></div>
      <div class="pd-time"></div>
      <div class="kkt-row kkt-center"><button class="kkt-btn ghost sm" data-pdprev>◀</button><button class="kkt-btn ghost sm" data-pdagain>⟲ Rejouer</button>
        <button class="kkt-btn ghost sm" data-pdnext>▶</button><button class="kkt-btn sm" data-close>J'ai compris</button></div>
      <p class="pd-foot kkt-small"></p></div>`;
    const text = m.querySelector(".pd-text"), scene = m.querySelector(".pd-scene"), time = m.querySelector(".pd-time"), foot = m.querySelector(".pd-foot");
    let steps = tabs[0].steps, cur = 0, timer = null;
    const STEP_MS = 4200;
    function show(i) {
      cur = Math.max(0, Math.min(steps.length - 1, i));
      text.innerHTML = `<span class="pd-n">${cur + 1}</span> ${steps[cur].t}`;
      scene.innerHTML = steps[cur].h;            // fresh elements = the CSS animations start again
      time.querySelectorAll("[data-pd]").forEach((b, k) => { b.className = k < cur ? "done" : k === cur ? "on" : ""; });
      clearTimeout(timer);
      if (cur < steps.length - 1) timer = setTimeout(() => show(cur + 1), STEP_MS);
    }
    function tab(id) {
      const t = tabs.find((x) => x.id === id) || tabs[0];
      steps = t.steps;
      m.querySelectorAll("[data-pdtab]").forEach((b) => b.classList.toggle("on", b.getAttribute("data-pdtab") === t.id));
      time.innerHTML = steps.map((_, i) => `<button data-pd="${i}" aria-label="Étape ${i + 1}"><i></i></button>`).join("");
      time.querySelectorAll("[data-pd]").forEach((b) => (b.onclick = () => show(+b.getAttribute("data-pd"))));
      foot.innerHTML = t.foot || "";
      show(0);
    }
    m.querySelectorAll("[data-pdtab]").forEach((b) => (b.onclick = () => tab(b.getAttribute("data-pdtab"))));
    m.querySelector("[data-pdprev]").onclick = () => show(cur - 1);
    m.querySelector("[data-pdnext]").onclick = () => show(cur + 1);
    m.querySelector("[data-pdagain]").onclick = () => show(0);
    m.onclick = (e) => { if (e.target === m || e.target.hasAttribute("data-close")) { clearTimeout(timer); m.remove(); } };
    document.body.appendChild(m);
    tab(startId || tabs[0].id);
  }
  window.kktPlTutorial = function () {
    let isPhone = false;
    try { isPhone = matchMedia("(pointer: coarse)").matches; } catch (e) {}
    kktPonder("Importer depuis Spotify", [
      { id: "pc", label: "💻 Sur ordinateur", steps: PONDER, foot: `📱 Tu n'as qu'un téléphone ? Regarde l'onglet « Sur téléphone ».` },
      { id: "phone", label: "📱 Sur téléphone", steps: PONDER_PHONE,
        foot: `<a class="kkt-btn sm" href="${TMM}" target="_blank" rel="noopener">Ouvrir TuneMyMusic ↗</a> Gratuit, sans rien installer. Il te faut juste un compte Deezer gratuit.` },
    ], isPhone ? "phone" : "pc");
  };

  // Rules of the Playlist mode, as an animated tutorial (same player).
  const AV = ["🦊", "🐸", "🐼", "🐙"];
  const slots = (hi) => `<div class="pd-slots">${[6, 5, 4, 3, 2, 1].map((p, i) =>
    `<div class="pd-slot ${hi === i ? "on" : ""}" style="--i:${i}"><div class="pd-vin"></div><b>${p} pt${p > 1 ? "s" : ""}</b></div>`).join("")}</div>`;
  const mini = (inner) => `<div class="pd-phone pd-phone-r">${`<div class="pd-pbar">Ton téléphone</div>`}${inner}</div>`;
  const PL_RULES = [
    { t: "Chacun envoie <b>sa playlist</b> (Deezer ou Spotify). Le jeu y pioche jusqu'à 42 sons, en secret.",
      h: `<div class="pd-avs">${AV.map((a, i) => `<div class="pd-av" style="--i:${i}">${a}<span class="pd-disc">💿</span></div>`).join("")}</div><div class="pd-pile">🎶</div>` },
    { t: "Une manche = <b>6 sons d'UNE seule playlist</b>, tirée au hasard. La question : <b>à qui est-elle ?</b>",
      h: slots(-1) + `<div class="pd-q">❓</div>` },
    { t: "On écoute un son… puis <b>tout le monde décide en même temps</b> sur son téléphone.",
      h: slots(0) + mini(`<p class="pd-cap">🤔 À toi ! 5s</p><div class="pd-opt">⏭️ Passer</div><div class="pd-opt">🦊🐸🐙 À qui ?</div><div class="pd-opt">🎵 Le titre</div>`) },
    { t: "Trouve le joueur <b>le plus tôt possible</b> : 6 pts après le son 1, 5 pts après le son 2… 1 pt après le son 6.",
      h: `<div class="pd-slots pd-run">${[6, 5, 4, 3, 2, 1].map((p, i) => `<div class="pd-slot" style="--i:${i}"><div class="pd-vin"></div><b>${p} pt${p > 1 ? "s" : ""}</b></div>`).join("")}</div>` },
    { t: "Tu reconnais le son qui vient de passer ? Donne son <b>titre</b> avant qu'il soit révélé : +1 pt.",
      h: mini(`<p class="pd-cap">🎵 Le titre de ce son</p><div class="pd-field"><span>Bohemian Rhapsody</span></div><p class="pd-cap pd-ok">✅ +1 pt !</p>`) },
    { t: "Le temps de décision fini, le son est <b>révélé</b> : titre et artiste. Mais toujours pas à qui est la playlist !",
      h: `<div class="pd-slots">${[0, 1, 2, 3, 4, 5].map((i) => `<div class="pd-slot" style="--i:${i}">${i < 2 ? `<div class="pd-cover" style="--i:${i}">🎵</div><b>Titre · Artiste</b>`
        : `<div class="pd-vin"></div><b>Son ${i + 1}</b>`}</div>`).join("")}</div><div class="pd-q">❓</div>` },
    { t: "<b>2 essais par manche.</b> Passer garde ton essai. Une erreur fait juste perdre l'essai, sans malus. Pas de choix à temps = tu passes.",
      h: `<div class="pd-tries"><div class="pd-try"><span>●●</span><small>⏭️ Passer</small><span>●●</span></div>
        <div class="pd-try ko"><span>●●</span><small>❌ Raté</small><span>●○</span></div></div>` },
    { t: "C'est <b>ta</b> playlist ? Tu ne joues pas : <b>bluffe</b> ! +1 pt par joueur qui ne te trouve pas.",
      h: `<div class="pd-owner">😇<div class="pd-plus" style="--i:0">+1</div><div class="pd-plus" style="--i:1">+1</div><div class="pd-plus" style="--i:2">+1</div></div>` },
    { t: "Après le son 6 : on révèle <b>la playlist, ses 6 sons et qui a trouvé quoi</b>. Puis manche suivante !",
      h: `<div class="pd-reveal"><div class="pd-big">🐸</div><p>C'était la playlist de Grenouille !</p><div class="pd-rows"><span>🦊 son 2 · +5</span><span>🐙 — · +1 titre</span></div></div>` },
  ];
  window.kktPlRules = function () {
    kktPonder("Mode Playlist : les règles", [{ id: "rules", label: "", steps: PL_RULES,
      foot: "Le host règle le nombre de manches, la durée d'un son et le temps de décision." }]);
  };
  // "Comment jouer ?": the Playlist mode has its own animated rules
  window.kktShowHowTo = function (s) {
    if (s && s.settings && s.settings.mode === "playlist") return kktPlRules();
    kktModal("Comment jouer ?", kktHowTo(s && s.mode));
  };

  // End of game, under each song: who found the owner, who was fooled (and by whom).
  window.kktVotesLine = function (t) {
    const ok = t.foundNames || [], ko = t.wrongVotes || [];
    if (!ok.length && !ko.length) return `<div class="kkt-votes kkt-small">Personne n'a voté</div>`;
    return `<div class="kkt-votes">` +
      (ok.length ? `<span class="ok">✅ ${ok.map(kktEsc).join(", ")}</span>` : "") +
      (ko.length ? `<span class="ko">❌ ${ko.map((v) => kktEsc(v.name) + " → " + kktEsc(v.picked)).join(", ")}</span>` : "") +
      `</div>`;
  };

  // Link to the site's "Salon" page (listen / watch, outside the game) with the
  // evening's songs, in play order. Only real catalogue ids are kept (dz:/it:
  // + digits, max 40). Returns "" when no song can be sent (button hidden).
  window.kktSalonUrl = function (tracks) {
    const ids = [];
    (tracks || []).forEach((t) => { const id = String((t && t.id) || ""); if (/^(dz|it):\d{1,15}$/.test(id) && !ids.includes(id) && ids.length < 40) ids.push(id); });
    return ids.length ? "/salon.html?t=" + ids.join(",") : "";
  };
  window.kktSalonButton = function (tracks) {
    const url = kktSalonUrl(tracks);
    return url ? `<a class="kkt-btn ghost" href="${kktEsc(url)}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-block">🛋️ Ouvrir dans le Salon</a>` : "";
  };

  // ---------- look of the game: one of the SITE's themes ----------
  // The host picks it (setting "da"); every screen applies it. The themes, their
  // scenery, effects, music and the birthday animation are the platform's
  // (public/css/themes.css + public/js/theme-fx.js); this game only adds
  // client/themes.css, which maps them onto its own classes.
  let daNow = null, daAssets = null;
  function loadDaAssets() {
    if (daAssets) return daAssets;
    const css = (href) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); };
    css("/css/themes.css");
    css("/games/kietkoutsa/client/themes.css");
    daAssets = new Promise((resolve) => {
      if (window.ThemeFx) return resolve();
      const sc = document.createElement("script");
      sc.src = "/js/theme-fx.js"; sc.onload = resolve; sc.onerror = resolve;
      document.head.appendChild(sc);
    });
    return daAssets;
  }
  // music: true only on the shared screen (phones never play the theme music)
  window.kktApplyDa = function (da, music) {
    da = ["noel", "anniv", "whimsy"].includes(da) ? da : "zine";
    if (da === daNow) return;
    daNow = da;
    if (da === "zine") {
      document.documentElement.removeAttribute("data-theme");
      if (window.ThemeFx) ThemeFx.setTheme("zine");
      return;
    }
    loadDaAssets().then(() => {
      if (daNow !== da) return;
      document.documentElement.setAttribute("data-theme", da);
      if (window.ThemeFx) ThemeFx.setTheme(da, { music: !!music });
    });
  };
  // "Joyeux anniversaire <name>": everyone sees it, the shared screen plays the tune
  window.kktBirthday = function (name, sound) {
    loadDaAssets().then(() => { if (window.ThemeFx) ThemeFx.celebrate({ name, sound: !!sound }); });
  };

  // Text version of the evening's playlist (to copy / share).
  window.kktPlaylistText = function (tracks) {
    return tracks.map((t, i) => `${i + 1}. ${t.title} — ${t.artist} (mis par ${t.ownerName})${t.link ? " " + t.link : ""}`).join("\n");
  };
  window.kktCopy = function (text) {
    const done = () => kktToast("Copié dans le presse-papier ✅");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
    else fallback();
    function fallback() {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { kktToast("Copie impossible"); }
      ta.remove();
    }
  };

  // Live counters, driven by data-attributes (server times), refreshed 4x/second:
  //   data-countdown="<ts>"           -> "12s" (and .low under 5s)
  //   data-bar-start / data-bar-end   -> fills an <i> progress bar
  //   data-prestart="<ts>"            -> "Ça commence dans 2s" (hidden after)
  //   data-seg-start / data-seg-len / data-seg="i" -> highlights the playing excerpt
  let tickEls = null;
  window.kktTick = function () {
    // elements are looked up only when the screen changed, not 4 times a second
    if (!tickEls || window.kktTickDirty) {
      window.kktTickDirty = false;
      tickEls = {
        count: document.querySelectorAll("[data-countdown]"), bars: document.querySelectorAll("[data-bar-end]"),
        pre: document.querySelectorAll("[data-prestart]"), segs: document.querySelectorAll("[data-seg-start]"),
        pl: document.querySelectorAll("[data-pl-start]"),
      };
    }
    if (!tickEls.count.length && !tickEls.bars.length && !tickEls.pre.length && !tickEls.segs.length && !tickEls.pl.length) return;
    const now = kktNow();
    tickEls.count.forEach((el) => {
      const left = kktLeft(+el.getAttribute("data-countdown"));
      const txt = left + "s";
      if (el.textContent !== txt) el.textContent = txt;
      el.classList.toggle("low", left <= 5);
    });
    tickEls.bars.forEach((el) => {
      const a = +el.getAttribute("data-bar-start"), b = +el.getAttribute("data-bar-end");
      const pct = b > a ? Math.max(0, Math.min(1, (b - now) / (b - a))) : 0;
      const i = el.querySelector("i"); if (i) i.style.width = (pct * 100).toFixed(1) + "%";
    });
    tickEls.pre.forEach((el) => {
      const left = kktLeft(+el.getAttribute("data-prestart"));
      el.hidden = left <= 0;
      if (left > 0) el.textContent = "Ça commence dans " + left + " s…";
    });
    tickEls.segs.forEach((box) => {
      const st = +box.getAttribute("data-seg-start"), len = +box.getAttribute("data-seg-len");
      const cur = now < st ? 0 : Math.floor((now - st) / len);
      box.querySelectorAll("[data-seg]").forEach((x) => x.classList.toggle("on", +x.getAttribute("data-seg") === cur));
    });
    // playlist round: light the current song, say "listen" or "choose (x/y)"
    tickEls.pl.forEach((box) => {
      const st = +box.getAttribute("data-pl-start"), song = +box.getAttribute("data-pl-song"), dec = +box.getAttribute("data-pl-dec");
      const el = now - st, i = el < 0 ? 0 : Math.min(5, Math.floor(el / (song + dec))), deciding = el >= 0 && el - i * (song + dec) >= song;
      box.querySelectorAll("[data-pls]").forEach((x) => { const k = +x.getAttribute("data-pls"); x.classList.toggle("on", k === i); x.classList.toggle("past", k < i); });
      const out = box.querySelector("[data-pl-st]"); if (!out) return;
      let acted = []; try { acted = JSON.parse(box.getAttribute("data-pl-acted") || "[]"); } catch (e) {}
      const g = box.getAttribute("data-pl-g");
      const left = Math.max(0, Math.ceil((st + i * (song + dec) + (deciding ? song + dec : song) - now) / 1000));
      const txt = el < 0 ? "" : deciding ? "🤔 Décision ! " + left + "s" + (g ? " · " + (acted[i] || 0) + "/" + g + " ont choisi" : "")
        : "🎧 Son " + (i + 1) + " — écoutez… " + left + "s";
      if (out.textContent !== txt) out.textContent = txt;
      out.classList.toggle("dec", deciding);
    });
  };
  // Builds the audio segments of a round from its public state.
  // Classic: one segment. Mashup: two halves, one after the other.
  window.kktSegments = function (s) {
    if (s.pl) { // playlist: 6 songs, each followed by its decision time (silence)
      const step = s.pl.song + s.pl.dec;
      return s.pl.previews.map((url, i) => ({ url, at: s.startsAt + i * step, dur: s.pl.song }));
    }
    const n = s.parts.length;
    const seg = n > 1 ? Math.floor(s.roundMs / n) : s.roundMs + 15000;
    return s.parts.map((p, i) => ({ url: p.preview, at: s.startsAt + i * Math.floor(s.roundMs / n), dur: seg }));
  };
})();
