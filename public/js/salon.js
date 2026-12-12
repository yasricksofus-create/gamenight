// salon.js -- "Le Salon": listen to music (Deezer excerpts / full Deezer player),
// watch YouTube videos, and make PLAYLISTS that mix both.
// A page of the PLATFORM, not a game: no room, no code, no Socket.IO. It only
// uses the engine's generic HTTP routes:
//   /api/music/tracks?ids=…   songs from their ids (dz:… / it:…)
//   /api/music/search, /api/music/charts, /api/music/preview
//   /api/video/info?ids=…     title of YouTube videos (no key needed)
//   /api/video/status, /api/video/search   (optional YouTube search)
//   /api/playlists            SHARED playlists (stored on the server)
//
// Where playlists live:
//   - "Mes playlists" = on THIS device (localStorage). A shared playlist is
//     also stored on the server; the device keeps its link (id + secret key).
// Links:
//   /salon.html?t=dz:1,yt:abc…&n=Nom   -> a COPY (the receiver gets their own list)
//   /salon.html?p=<id>&k=<key>          -> a SHARED list (everyone may change it)
//
// Safety rules followed everywhere below:
//   - every text coming from Deezer / iTunes / YouTube / other people goes through esc()
//   - an iframe address is only built from an id checked by a strict pattern
//   - localStorage is always read and written inside try/catch
(function () {
  "use strict";

  // ---------- small helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // YouTube titles arrive with HTML entities (&#39;, &amp;): decode them to plain
  // text WITHOUT running any HTML, then escape them like everything else.
  const decodeEntities = (s) => {
    const t = document.createElement("textarea");
    t.innerHTML = String(s || "").replace(/</g, "&lt;");
    return t.value;
  };
  const TRACK_ID = /^(dz|it):(\d{1,15})$/;
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const ITEM_ID = /^(?:(?:dz|it):\d{1,15}|yt:[A-Za-z0-9_-]{11})$/;
  const MAX_IDS = 40;        // in a link / one server request
  const MAX_ITEMS = 100;     // in a playlist
  const isVideo = (it) => !!it && it.kind === "video";
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  let toastTimer = null;
  function toast(msg) {
    const t = $("s-toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
  }
  const fmt = (sec) => { sec = Math.max(0, Math.floor(sec || 0)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };
  const dateFr = (iso) => { try { return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); } catch (e) { return ""; } };

  // ---------- talking to our server (with "the server is waking up") ----------
  // Render's free server sleeps after 15 min; the first request then waits up to
  // ~1 min. If a request fails or takes too long, we show a banner and retry
  // on our own, instead of a broken page.
  let waking = 0;
  function setWaking(d) { waking = Math.max(0, waking + d); $("s-wake").hidden = waking === 0; }
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  async function fetchJson(url, ms, opts) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 10000);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal, cache: "no-store" }, opts || {}));
      // 502/504 (and 503 outside the playlists service) = server asleep / restarting
      if (r.status === 502 || r.status === 504 || (r.status === 503 && !/^\/api\/playlists/.test(url))) throw new Error("HTTP " + r.status);
      const j = await r.json().catch(() => ({}));
      j._status = r.status;
      return j;
    } finally { clearTimeout(t); }
  }
  async function api(url, opts) {
    let shown = false;
    try {
      for (let i = 0; i < 30; i++) { // ~3 minutes at most
        try { return await fetchJson(url, i === 0 ? 9000 : 15000, opts); }
        catch (e) {
          if (!navigator.onLine) { toast("Pas de connexion internet."); return null; }
          if (!shown) { shown = true; setWaking(+1); }
          await sleep(4000);
        }
      }
      toast("Le serveur ne répond pas. Réessaie plus tard.");
      return null;
    } finally { if (shown) setWaking(-1); }
  }
  const sendJson = (url, method, body) => api(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  // Turns a list of ids (songs + videos, mixed) into displayable items, in order.
  // Returns { items, lost } (lost = ids nobody could find), or null if offline.
  async function resolveIds(ids) {
    const music = ids.filter((x) => TRACK_ID.test(x));
    const vids = ids.filter((x) => /^yt:/.test(x));
    const byId = {};
    let lost = 0;
    for (let i = 0; i < music.length; i += MAX_IDS) {
      const d = await api("/api/music/tracks?ids=" + encodeURIComponent(music.slice(i, i + MAX_IDS).join(",")));
      if (!d) return null;
      (d.results || []).forEach((t) => (byId[t.id] = t));
    }
    for (let i = 0; i < vids.length; i += MAX_IDS) {
      const d = await api("/api/video/info?ids=" + encodeURIComponent(vids.slice(i, i + MAX_IDS).join(",")));
      if (!d) return null;
      (d.results || []).forEach((v) => (byId["yt:" + v.id] = videoItem(v)));
    }
    const items = [];
    ids.forEach((id) => { if (byId[id]) items.push(byId[id]); else lost++; });
    return { items, lost };
  }
  function videoItem(v) {
    const vid = String(v.id || "").replace(/^yt:/, "");
    return { id: "yt:" + vid, vid, kind: "video", title: decodeEntities(v.title || "Vidéo YouTube"), artist: decodeEntities(v.channel || ""),
      cover: v.thumb || "", coverSmall: v.thumb || "", missing: !!v.missing };
  }

  // ---------- "Mes playlists": on THIS device ----------
  // [{ id, name, items:[ids], at, up, from:"soiree"|null, shared:{id,key,version}|null }]
  const LISTS_KEY = "salon_listes_v1";
  const OLD_KEY = "salon_soirees_v1"; // the first version kept evenings here (read once, never erased)
  function newLocalId() { return "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function loadLists() {
    try {
      const raw = localStorage.getItem(LISTS_KEY);
      if (raw == null) return migrateOld();
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.filter((x) => x && typeof x.id === "string" && Array.isArray(x.items)) : [];
    } catch (e) { return []; }
  }
  function migrateOld() {
    let old = [];
    try { old = JSON.parse(localStorage.getItem(OLD_KEY) || "[]"); } catch (e) {}
    const lists = (Array.isArray(old) ? old : []).filter((x) => x && Array.isArray(x.ids)).map((x) => ({
      id: newLocalId(), name: "Soirée du " + dateFr(x.at), items: x.ids.filter((i) => ITEM_ID.test(i)).slice(0, MAX_ITEMS),
      at: x.at || new Date().toISOString(), up: x.at || new Date().toISOString(), from: "soiree", shared: null }));
    writeLists(lists);
    return lists;
  }
  function writeLists(lists) { try { localStorage.setItem(LISTS_KEY, JSON.stringify(lists.slice(0, 200))); } catch (e) { toast("Mémoire du téléphone pleine : playlist non gardée."); } }
  function getList(id) { return loadLists().find((l) => l.id === id) || null; }
  function putList(list) {
    const lists = loadLists().filter((l) => l.id !== list.id);
    list.up = new Date().toISOString();
    lists.unshift(list);
    writeLists(lists);
    return list;
  }
  function removeList(id) { writeLists(loadLists().filter((l) => l.id !== id)); }
  function cleanName(n) { return String(n || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) || "Ma playlist"; }
  function createList(name, items, extra) {
    return putList(Object.assign({ id: newLocalId(), name: cleanName(name), items: (items || []).filter((i) => ITEM_ID.test(i)).slice(0, MAX_ITEMS),
      at: new Date().toISOString(), from: null, shared: null }, extra || {}));
  }

  // A Kietkoutsa evening (link ?t=) becomes a playlist "Soirée du …" (once).
  // A copy link (?t=…&n=Name) becomes a playlist with that name.
  function saveEvening(items, name) {
    const ids = items.map((t) => t.id).filter((id) => ITEM_ID.test(id)).slice(0, MAX_ITEMS);
    if (!ids.length) return null;
    const key = ids.join(",");
    const same = loadLists().find((l) => l.items.join(",") === key);
    if (same) return same;
    return createList(name || ("Soirée du " + dateFr(new Date().toISOString())), ids, { from: name ? null : "soiree" });
  }

  // ---------- state ----------
  const S = {
    source: "trends",    // "evening" | "lists" | "list" | "trends" | "search"
    evening: null,       // items of the link (?t=)
    list: [],            // what the list shows
    queue: [],           // what the player plays (the list when an item was chosen)
    idx: -1,             // index in queue
    openId: null,        // id of the local playlist shown (source "list")
    editing: false,      // playlist in "edit" mode (move / remove / rename)
    tab: "listen",
    fullFor: null,       // id of the track shown in the Deezer player
    videoEnabled: null,  // does the server have a YouTube key?
    sheetItem: null,     // the item being added to a playlist
  };
  const current = () => S.queue[S.idx] || null;

  // ---------- audio: excerpt player + visualiser ----------
  // The excerpt goes THROUGH our server (/api/music/preview) so the page may
  // analyse the sound (the visualiser); if that fails, the direct link is used
  // (sound OK, bars at rest).
  const audio = new Audio();
  audio.preload = "auto";
  audio.crossOrigin = "anonymous";
  let viaProxy = true, triedFresh = {}, skips = 0;
  let actx = null, analyser = null, freq = null, raf = 0;

  function connectViz() {
    if (actx || !viaProxy) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
      analyser = actx.createAnalyser();
      analyser.fftSize = 128;
      freq = new Uint8Array(analyser.frequencyBinCount);
      actx.createMediaElementSource(audio).connect(analyser);
      analyser.connect(actx.destination);
    } catch (e) { actx = null; analyser = null; }
  }

  // Square black bars, no glow, no gradient (the zine look).
  function drawViz() {
    const c = $("s-viz");
    if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = cssVar("--z-ink") || "#151515"; // ink of the current theme
    const N = 24, gap = 4, bw = (w - gap * (N - 1)) / N;
    const live = analyser && !audio.paused;
    if (live) analyser.getByteFrequencyData(freq);
    for (let i = 0; i < N; i++) {
      const v = live ? freq[Math.min(freq.length - 1, Math.floor(i * (freq.length * 0.72) / N))] / 255 : 0;
      const bh = Math.max(3, Math.round(v * (h - 2)));
      g.fillRect(Math.round(i * (bw + gap)), h - bh, Math.max(2, Math.floor(bw)), bh);
    }
  }
  function vizLoop() {
    cancelAnimationFrame(raf);
    drawViz();
    if (!audio.paused && !reduceMotion) raf = requestAnimationFrame(vizLoop);
  }

  function srcFor(t) { return viaProxy ? "/api/music/preview?u=" + encodeURIComponent(t.preview) : t.preview; }

  async function freshPreview(t) {
    if (!t || triedFresh[t.id] || !TRACK_ID.test(t.id)) return false;
    triedFresh[t.id] = true;
    const d = await api("/api/music/tracks?fresh=1&ids=" + encodeURIComponent(t.id));
    const nt = d && d.results && d.results[0];
    if (nt && nt.preview) { t.preview = nt.preview; return true; }
    return false;
  }

  async function playIdx(i, userAction) {
    if (i < 0 || i >= S.queue.length) { stopAll(); return; }
    S.idx = i;
    const t = current();
    renderNow(); renderList(); renderBar();
    if (isVideo(t)) return playVideoItem(t, userAction);
    hidePv();
    if (!t.preview && !(await freshPreview(t))) return skipNoPreview(t, userAction);
    pauseOthers("audio");
    connectViz();
    if (actx && actx.state === "suspended") actx.resume().catch(() => {});
    audio.src = srcFor(t);
    try { await audio.play(); skips = 0; }
    catch (e) {
      if (e && e.name === "NotAllowedError") { setBlocked(true); return; } // autoplay blocked
      // other errors are handled by the "error" event below
    }
  }
  function next(userAction) {
    if (S.idx + 1 < S.queue.length) return playIdx(S.idx + 1, userAction);
    renderBar(); vizLoop();
  }
  function skipNoPreview(t, userAction) {
    skips++;
    if (userAction) toast("Pas d'extrait pour ce morceau : essaie « Morceau entier ».");
    if (!userAction && skips < S.queue.length && S.idx + 1 < S.queue.length) return playIdx(S.idx + 1, false);
    renderBar();
  }
  function stopAll() { audio.pause(); if (pv && pv.pauseVideo) { try { pv.pauseVideo(); } catch (e) {} } renderBar(); vizLoop(); }
  function setBlocked(on) { $("s-play").classList.toggle("z-hl", !!on); renderBar(); }

  audio.addEventListener("play", () => { setBlocked(false); pauseOthers("audio"); renderBar(); renderList(); vizLoop(); mediaSync(); });
  audio.addEventListener("pause", () => { renderBar(); vizLoop(); mediaSync(); });
  audio.addEventListener("timeupdate", renderProgress);
  audio.addEventListener("ended", () => next(false));
  audio.addEventListener("error", async () => {
    const t = current();
    if (!t || isVideo(t) || !audio.src) return;
    if (viaProxy) { viaProxy = false; return playIdx(S.idx, false); } // proxy failed -> direct link
    if (await freshPreview(t)) return playIdx(S.idx, false);        // link expired -> new link
    toast("Extrait illisible, morceau suivant.");
    next(false);
  });

  // Lock-screen / headset controls (phones), when the browser supports it.
  function mediaSession(t) {
    if (!("mediaSession" in navigator) || !t) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: "Le Salon",
        artwork: t.cover ? [{ src: t.cover, sizes: "250x250" }] : [] });
      navigator.mediaSession.setActionHandler("previoustrack", () => playIdx(S.idx - 1, true));
      navigator.mediaSession.setActionHandler("nexttrack", () => playIdx(S.idx + 1, true));
    } catch (e) {}
  }

  // ---------- YouTube: official IFrame API ----------
  let ytApi = null; // promise of the official IFrame API
  function loadYtApi() {
    if (ytApi) return ytApi;
    ytApi = new Promise((resolve, reject) => {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) try { prev(); } catch (e) {} resolve(window.YT); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => reject(new Error("api"));
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("timeout")), 6000);
    });
    ytApi.catch(() => { ytApi = null; });
    return ytApi;
  }

  // Videos INSIDE a playlist: one player, kept in the page (#s-pv), that goes
  // to the next item when a video ends.
  let pv = null, pvReady = null, pvState = -1, pvTimer = null, pvWatch = null;
  function hidePv() {
    if (pv && pv.pauseVideo) { try { pv.pauseVideo(); } catch (e) {} }
    $("s-pv").hidden = true;
    clearInterval(pvTimer);
  }
  function ensurePv() {
    if (pvReady) return pvReady;
    pvReady = loadYtApi().then((YT) => new Promise((resolve) => {
      pv = new YT.Player("s-pv-slot", {
        host: "https://www.youtube-nocookie.com",
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => resolve(pv),
          onStateChange: (e) => {
            pvState = e.data;
            if (e.data === 1) { setBlocked(false); pauseOthers("pv"); }  // 1 = playing
            if (e.data === 0 && isVideo(current())) next(false);        // 0 = ended
            renderBar(); mediaSync();
          },
          onError: () => { if (isVideo(current())) { toast("Vidéo illisible ici, élément suivant."); next(false); } },
        },
      });
    }));
    pvReady.catch(() => { pvReady = null; });
    return pvReady;
  }
  async function playVideoItem(t, userAction) {
    audio.pause();
    if (S.fullFor) closeFull();
    if (t.missing) { toast("Vidéo indisponible, élément suivant."); return userAction ? renderBar() : next(false); }
    $("s-pv").hidden = false;
    try {
      const p = await ensurePv();
      if (current() !== t) return;
      pauseOthers("pv");
      p.loadVideoById(t.vid); // official player; it starts the video
      mediaSession(t);
      clearInterval(pvTimer);
      pvTimer = setInterval(renderProgress, 500);
      // phones may refuse to start a video without a tap: show the big button
      clearTimeout(pvWatch);
      pvWatch = setTimeout(() => { if (current() === t && pvState !== 1) setBlocked(true); }, 4000);
    } catch (e) {
      $("s-pv").hidden = true;
      toast("Le lecteur YouTube ne charge pas.");
    }
  }

  // ---------- one source at a time ----------
  let yt = null, ytState = -1; // player of the "Regarder" tab
  // Tells the theme music whether something plays (it stays silent meanwhile).
  function mediaSync() {
    const on = !audio.paused || pvState === 1 || ytState === 1 || !!S.fullFor;
    if (window.ThemeFx) ThemeFx.media(on);
  }
  function pauseOthers(who) {
    if (who !== "audio" && !audio.paused) audio.pause();
    if (who !== "video" && yt && yt.pauseVideo) { try { yt.pauseVideo(); } catch (e) {} }
    if (who !== "video" && !yt && $("s-yt-frame")) { // plain iframe fallback: ask it to pause
      try { $("s-yt-frame").contentWindow.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), "*"); } catch (e) {}
    }
    if (who !== "pv" && pv && pv.pauseVideo && pvState === 1) { try { pv.pauseVideo(); } catch (e) {} }
    if (who !== "deezer" && S.fullFor) closeFull();
  }

  // ---------- rendering: "now playing" card ----------
  function renderNow() {
    const t = current() || S.list[0] || null;
    const el = $("s-now");
    if (!t) {
      el.innerHTML = `<p class="z-eyebrow s-empty">En attente</p><p class="s-empty">Choisis un morceau dans la liste, ou cherche-en un.</p>`;
      return;
    }
    const dz = TRACK_ID.exec(t.id || "");
    const playing = current() === t;
    const vid = isVideo(t);
    el.innerHTML =
      (t.cover ? `<img class="z-img z-img--tilt" src="${esc(t.cover)}" alt="" width="112" height="112" />`
        : `<div class="z-img z-img--tilt s-cover-empty" aria-hidden="true">♪</div>`) +
      `<div class="s-now-txt"><p class="z-eyebrow">${playing ? (S.idx + 1) + " / " + S.queue.length : "À écouter"}${t.source === "itunes" ? " · iTunes" : ""}${vid ? " · vidéo" : ""}</p>
        <p class="s-now-t">${esc(t.title)}</p><p class="s-now-a">${esc(t.artist)}</p></div>
      <canvas class="s-viz" id="s-viz" aria-hidden="true"></canvas>
      <div class="s-actions">
        ${dz && dz[1] === "dz" ? `<button class="z-btn z-btn--sm" type="button" id="s-full-btn">Morceau entier</button>` : ""}
        ${vid ? "" : `<button class="z-btn z-btn--sec z-btn--sm" type="button" data-clip="now">Clip</button>`}
        ${t.link ? `<a class="z-btn z-btn--sec z-btn--sm" href="${esc(t.link)}" target="_blank" rel="noopener">${t.source === "itunes" ? "Apple Music ↗" : "Deezer ↗"}</a>` : ""}
        ${vid ? `<a class="z-btn z-btn--sec z-btn--sm" href="https://www.youtube.com/watch?v=${esc(t.vid)}" target="_blank" rel="noopener">YouTube ↗</a>` : ""}
        <button class="z-btn z-btn--sec z-btn--sm" type="button" data-add="now">+ Playlist</button>
      </div>`;
    const fb = $("s-full-btn");
    if (fb) fb.onclick = () => openFull(t);
    if (playing) mediaSession(t);
    vizLoop();
  }

  // ---------- full track: the official Deezer player ----------
  function openFull(t) {
    const m = TRACK_ID.exec((t && t.id) || "");
    if (!m || m[1] !== "dz") return;
    pauseOthers("deezer");
    S.fullFor = t.id;
    // "light" widget = the light theme of Deezer's player; id = digits only (checked above)
    $("s-full").innerHTML = `<div class="s-full">
      <iframe class="z-frame" title="Lecteur Deezer" src="https://widget.deezer.com/widget/light/track/${m[2]}"
        allow="encrypted-media; clipboard-write" loading="lazy"></iframe>
      <p class="s-note z-mute">Titre entier seulement si tu es connecté(e) à Deezer dans ce navigateur. Sinon, Deezer s'arrête à 30 s.
        ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener" style="color:inherit;font-weight:600">Ouvrir dans Deezer ↗</a>` : ""}</p>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" id="s-full-close">Fermer le lecteur Deezer</button></div>`;
    $("s-full-close").onclick = closeFull;
    mediaSync(); // Deezer's player is open: the theme music stays quiet
  }
  function closeFull() { S.fullFor = null; $("s-full").innerHTML = ""; mediaSync(); }

  // ---------- rendering: sources, list, bar ----------
  function renderSources() {
    const n = loadLists().length;
    const chips = [];
    if (S.evening) chips.push(["evening", "La soirée (" + S.evening.length + ")"]);
    chips.push(["lists", "Mes playlists" + (n ? " (" + n + ")" : "")]);
    chips.push(["trends", "Tendances"]);
    const on = S.source === "list" ? "lists" : S.source;
    $("s-sources").innerHTML = chips.map(([k, l]) =>
      `<button class="z-chip" type="button" data-src="${k}" aria-pressed="${on === k}">${esc(l)}</button>`).join("");
  }

  function itemRow(t, i) {
    const cur = current();
    const on = cur && cur.id === t.id && S.queue === S.list;
    const vid = isVideo(t);
    const noPrev = !vid && !t.preview;
    const off = (vid && t.missing) || (!vid && !t.preview && !TRACK_ID.test(t.id));
    const playingNow = on && (vid ? pvState === 1 : !audio.paused);
    const edit = S.source === "list" && S.editing;
    const right = edit
      ? `<span class="s-edit"><button class="z-btn z-btn--sec z-btn--icon" type="button" data-move="${i}" data-dir="-1" ${i === 0 ? "disabled" : ""} aria-label="Monter">▲</button>
         <button class="z-btn z-btn--sec z-btn--icon" type="button" data-move="${i}" data-dir="1" ${i === S.list.length - 1 ? "disabled" : ""} aria-label="Descendre">▼</button>
         <button class="z-btn z-btn--sec z-btn--icon" type="button" data-remove="${i}" aria-label="Retirer ${esc(t.title)}">✕</button></span>`
      : (S.source === "list" ? "" : `<button class="z-btn z-btn--sec z-btn--icon" type="button" data-add="${i}" aria-label="Ajouter ${esc(t.title)} à une playlist">+</button>`) +
        (vid ? "" : `<button class="z-btn z-btn--sec z-btn--sm" type="button" data-clip="${i}" aria-label="Clip de ${esc(t.title)}">Clip</button>`);
    return `<li class="s-track z-tag ${on ? "z-hl" : ""} ${noPrev || off ? "z-off" : ""} ${edit ? "s-editing" : ""}">
      <button class="s-track-main" type="button" data-play="${i}" ${off || edit ? "disabled" : ""} aria-label="${vid ? "Regarder" : "Écouter"} ${esc(t.title)}">
        <span class="s-num" aria-hidden="true">${playingNow ? "♪" : i + 1}</span>
        ${t.coverSmall || t.cover ? `<img src="${esc(t.coverSmall || t.cover)}" alt="" loading="lazy" width="48" height="48" />` : `<span class="s-ph"></span>`}
        <span class="s-track-txt"><span class="s-track-t">${vid ? `<span class="s-tagv">VIDÉO</span>` : ""}${esc(t.title)}</span>
        <span class="s-track-a">${esc(t.artist)}${noPrev ? " · pas d'extrait" : ""}${vid && t.missing ? " · indisponible" : ""}</span></span>
      </button>${right}
    </li>`;
  }
  function renderList(msg) {
    const title = { evening: "La playlist de la soirée", trends: "Tendances du moment", search: "Résultats",
      lists: "Mes playlists (sur cet appareil)", list: "Playlist" }[S.source];
    $("s-list-title").textContent = title || "";
    renderListHead();
    const el = $("s-list");
    if (msg) { el.innerHTML = `<li class="z-tag z-off s-msg">${esc(msg)}</li>`; return; }
    if (S.source === "lists") return renderLists();
    if (S.source === "list" && !S.list.length) {
      el.innerHTML = `<li class="z-tag z-off s-msg">Playlist vide. Ajoute des sons avec « + » (Tendances, recherche) et des vidéos depuis l'onglet Regarder.</li>`;
      return;
    }
    el.innerHTML = S.list.length ? S.list.map(itemRow).join("") : `<li class="z-tag z-off s-msg">Rien ici pour l'instant.</li>`;
  }
  function renderLists() {
    const lists = loadLists();
    $("s-list").innerHTML = `<li class="s-pl s-pl-new z-tag"><button class="z-btn z-btn--sec" type="button" data-newlist style="width:100%">+ Nouvelle playlist</button></li>` +
      (lists.length ? lists.map((l) => `<li class="s-eve z-tag"><button class="s-eve-main" type="button" data-open="${esc(l.id)}">
        <span class="s-eve-d">${esc(l.name)}</span>
        <span class="s-eve-l">${l.items.length} élément${l.items.length > 1 ? "s" : ""}${l.shared ? " · commune" : ""} · ${esc(dateFr(l.up || l.at))}</span></button></li>`).join("")
        : `<li class="z-tag z-off s-msg">Aucune playlist pour l'instant. Une soirée Kietkoutsa ouverte dans le Salon devient aussi une playlist.</li>`);
  }
  function renderListHead() {
    const box = $("s-listhead");
    const l = S.source === "list" && S.openId ? getList(S.openId) : null;
    if (!l) { box.innerHTML = ""; return; }
    const n = l.items.length;
    // keep what is being typed in the name field when the list is redrawn
    const typing = S.editing && $("s-rename") ? $("s-rename").value : null;
    box.innerHTML = S.editing
      ? `<div class="s-lh z-card"><label class="z-eyebrow" for="s-rename">Nom de la playlist</label>
          <input class="z-input" id="s-rename" maxlength="60" value="${esc(typing != null ? typing : l.name)}" />
          <div class="s-lh-row"><button class="z-btn z-btn--sm" type="button" data-edit-done>Terminé</button>
          <button class="z-btn z-btn--sec z-btn--sm" type="button" data-dellist>${l.shared ? "Retirer de mes playlists" : "Supprimer la playlist"}</button></div></div>`
      : `<div class="s-lh z-card"><p class="s-lh-name">${esc(l.name)}</p>
          <p class="s-lh-meta">${n} élément${n > 1 ? "s" : ""}${l.shared ? " · commune : tes amis peuvent la modifier" : " · sur cet appareil"}</p>
          <div class="s-lh-row"><button class="z-btn z-btn--sm" type="button" data-playall ${n ? "" : "disabled"}>▶ Lire</button>
          <button class="z-btn z-btn--sec z-btn--sm" type="button" data-sharelist>Partager</button>
          <button class="z-btn z-btn--sec z-btn--sm" type="button" data-edit>Modifier</button></div></div>`;
  }
  const isPlaying = () => (isVideo(current()) ? pvState === 1 : !audio.paused);
  function renderProgress() {
    let cur = 0, d = 30;
    if (isVideo(current())) {
      try { if (pv && pv.getDuration) { cur = pv.getCurrentTime() || 0; d = pv.getDuration() || 0; } } catch (e) {}
    } else {
      cur = audio.currentTime || 0;
      d = audio.duration && isFinite(audio.duration) ? audio.duration : 30;
    }
    const p = d ? Math.min(1, cur / d) : 0;
    $("s-prog").firstElementChild.style.width = (p * 100).toFixed(1) + "%";
    $("s-prog").setAttribute("aria-valuemax", Math.round(d || 30));
    $("s-prog").setAttribute("aria-valuenow", Math.round(cur));
    $("s-bar-time").textContent = current() ? fmt(cur) + " / " + fmt(d) : "";
  }
  function renderBar() {
    const t = current();
    const play = $("s-play");
    const on = t && isPlaying();
    play.textContent = on ? "❚❚ Pause" : (isVideo(t) ? "▶ Regarder" : "▶ Écouter");
    play.setAttribute("aria-label", on ? "Pause" : "Lecture");
    $("s-prev").disabled = !t || S.idx <= 0;
    $("s-next").disabled = !t || S.idx + 1 >= S.queue.length;
    $("s-bar-t").textContent = t ? t.title + (t.artist ? " — " + t.artist : "") : "Extraits de 30 s";
    renderProgress();
  }

  // ---------- loading lists ----------
  function setList(source, items) {
    S.source = source;
    S.list = items || [];
    if (source !== "list") { S.openId = null; S.editing = false; }
    renderSources(); renderList();
    if (!current()) renderNow();
  }
  async function showTrends() {
    S.source = "trends"; S.openId = null; renderSources(); renderList("Chargement…");
    const d = await api("/api/music/charts");
    if (S.source !== "trends") return;
    if (!d) return renderList("Deezer ne répond pas. Réessaie dans un instant.");
    setList("trends", d.results || []);
    if (!(d.results || []).length) renderList("Pas de tendances pour l'instant.");
  }
  async function doSearch(q) {
    q = String(q || "").trim().slice(0, 100);
    if (!q) return;
    S.source = "search"; S.openId = null; renderSources(); renderList("Recherche…");
    const d = await api("/api/music/search?q=" + encodeURIComponent(q));
    if (S.source !== "search") return;
    if (!d) return renderList("Recherche indisponible. Réessaie dans un instant.");
    setList("search", d.results || []);
    if (!(d.results || []).length) renderList(d.error || "Aucun résultat.");
  }
  function showLists() { S.source = "lists"; S.openId = null; S.editing = false; renderSources(); renderList(); }

  // Opens one of "Mes playlists" (resolves its ids into songs / videos).
  let openSeq = 0;
  async function openList(id, opts) {
    opts = opts || {};
    const l = getList(id);
    if (!l) return showLists();
    const seq = ++openSeq;
    S.source = "list"; S.openId = id; S.editing = false;
    renderSources(); renderList(l.items.length ? "Chargement de la playlist…" : null);
    if (!l.items.length) { S.list = []; return renderList(); }
    const r = await resolveIds(l.items);
    if (seq !== openSeq || S.openId !== id) return;
    if (!r) return renderList("Impossible de charger la playlist pour l'instant.");
    S.list = r.items;
    renderList();
    if (r.lost) toast(r.lost + (r.lost > 1 ? " éléments introuvables" : " élément introuvable") + " pour l'instant.");
    if (opts.play && S.list.length) { S.queue = S.list; S.idx = 0; renderNow(); renderBar(); }
    if (l.shared) watchShared(id);
  }

  // Parses ?t= : keeps valid, unique ids (max 40), counts the others.
  function idsFromUrl() {
    const q = new URLSearchParams(location.search);
    const raw = q.get("t");
    if (raw == null) return null;
    const ids = []; let bad = 0;
    String(raw).slice(0, 2000).split(",").map((x) => x.trim()).filter(Boolean).forEach((p) => {
      if (ITEM_ID.test(p) && !ids.includes(p) && ids.length < MAX_IDS) ids.push(p); else bad++;
    });
    const name = q.get("n") ? cleanName(q.get("n")) : null;
    return { ids, bad, name };
  }
  async function loadEvening(ids, opts) {
    opts = opts || {};
    S.source = "evening"; renderSources(); renderList("On reconstruit la playlist…");
    const r = await resolveIds(ids);
    if (!r) { S.source = "evening"; return renderList("Impossible de charger la playlist pour l'instant."); }
    if (!r.items.length) { S.evening = null; renderSources(); return renderList("Aucun élément de ce lien n'a été retrouvé."); }
    S.evening = r.items;
    setList("evening", r.items);
    S.queue = S.list; S.idx = 0;
    renderNow(); renderList(); renderBar();
    if (opts.save) { saveEvening(r.items, opts.name); renderSources(); }
    const lost = r.lost + (opts.bad || 0);
    if (lost) toast(lost + (lost > 1 ? " éléments ignorés" : " élément ignoré") + " (introuvable ou lien abîmé).");
  }

  // ---------- changing a playlist (local, and on the server if shared) ----------
  // A change is an "operation" (add / remove / move / rename). For a shared list
  // the operation is re-applied on the server's latest version if a friend
  // changed it meanwhile (answer 409), so nobody's change is lost.
  function applyOp(items, name, op) {
    items = items.slice();
    if (op.t === "add" && !items.includes(op.id) && items.length < MAX_ITEMS) items.push(op.id);
    if (op.t === "remove") items = items.filter((x) => x !== op.id);
    if (op.t === "move") {
      const i = items.indexOf(op.id), j = i + op.dir;
      if (i >= 0 && j >= 0 && j < items.length) { items[i] = items[j]; items[j] = op.id; }
    }
    if (op.t === "rename") name = cleanName(op.name);
    return { items, name };
  }
  async function changeList(id, op) {
    const l = getList(id);
    if (!l) return null;
    if (op.t === "add" && l.items.includes(op.id)) { toast("Déjà dans « " + l.name + " »."); return l; }
    if (op.t === "add" && l.items.length >= MAX_ITEMS) { toast("Playlist pleine (" + MAX_ITEMS + " éléments)."); return l; }
    const v = applyOp(l.items, l.name, op);
    l.items = v.items; l.name = v.name;
    putList(l);
    if (l.shared) await pushShared(l, op);
    return getList(id);
  }
  async function pushShared(l, op) {
    let base = { version: l.shared.version || 0, items: l.items, name: l.name };
    for (let tries = 0; tries < 4; tries++) {
      const d = await sendJson("/api/playlists/" + encodeURIComponent(l.shared.id), "PUT",
        { key: l.shared.key, version: base.version, name: base.name, items: base.items });
      if (!d) { toast("Pas de réseau : la modification est gardée sur ce téléphone seulement."); return; }
      if (d._status === 200) { syncFromServer(l.id, d); return; }
      if (d._status === 409 && d.current) {
        const v = applyOp(d.current.items, d.current.name, op);
        base = { version: d.current.version, items: v.items, name: v.name };
        continue;
      }
      toast(d.error || "La playlist commune n'a pas pu être modifiée.");
      return;
    }
  }
  // Server answer -> local copy. Returns true if something changed.
  function syncFromServer(localId, d) {
    const l = getList(localId);
    if (!l || !l.shared) return false;
    const items = (d.items || []).filter((i) => ITEM_ID.test(i));
    const changed = l.items.join(",") !== items.join(",") || l.name !== cleanName(d.name);
    l.items = items; l.name = cleanName(d.name); l.shared.version = d.version;
    putList(l);
    return changed;
  }
  // While a shared list is open, look for friends' changes every 20 s.
  let watchTimer = null;
  function watchShared(localId) {
    clearInterval(watchTimer);
    watchTimer = setInterval(async () => {
      if (document.hidden || S.openId !== localId || S.editing) return;
      const l = getList(localId);
      if (!l || !l.shared) return clearInterval(watchTimer);
      let d;
      try { d = await fetchJson("/api/playlists/" + encodeURIComponent(l.shared.id), 8000); } catch (e) { return; }
      if (d && d._status === 200 && syncFromServer(localId, d) && S.openId === localId && !S.editing) {
        const r = await resolveIds(getList(localId).items);
        if (r && S.openId === localId && !S.editing) { S.list = r.items; renderList(); toast("Playlist mise à jour par un ami."); }
      }
    }, 20000);
  }
  // Opening a shared link ?p=<id>&k=<key>: keep it in "Mes playlists" and open it.
  async function openSharedLink(id, key) {
    S.source = "lists"; renderSources(); renderList("Chargement de la playlist commune…");
    const d = await api("/api/playlists/" + encodeURIComponent(id));
    if (!d) return renderList("Impossible de charger la playlist pour l'instant.");
    if (d._status !== 200) { renderList(d.error || "Playlist introuvable."); return; }
    let l = loadLists().find((x) => x.shared && x.shared.id === id);
    if (!l) l = createList(d.name, d.items, { shared: { id, key, version: d.version } });
    else { l.shared.key = key; putList(l); syncFromServer(l.id, d); }
    try { history.replaceState(null, "", "/salon.html"); } catch (e) {} // the key does not stay in the address bar
    await openList(l.id, { play: true });
  }

  // ---------- bottom sheet ----------
  function openSheet(html) { $("s-sheet-body").innerHTML = html; $("s-sheet").hidden = false; }
  function closeSheet() { $("s-sheet").hidden = true; $("s-sheet-body").innerHTML = ""; S.sheetItem = null; }
  function sheetAdd(item) {
    if (!item || !ITEM_ID.test(item.id)) return toast("Cet élément ne peut pas aller dans une playlist.");
    S.sheetItem = item;
    const lists = loadLists();
    openSheet(`<h2 class="z-subtitle" id="s-sheet-title">Ajouter à…</h2>
      <p class="z-mute" style="margin:-4px 0 12px">${isVideo(item) ? "Vidéo" : "Son"} : ${esc(item.title)}</p>
      ${lists.length ? `<ul class="s-sheet-list">${lists.map((l) => `<li><button class="z-btn z-btn--sec" type="button" data-addto="${esc(l.id)}">${esc(l.name)} · ${l.items.length}${l.shared ? " · commune" : ""}</button></li>`).join("")}</ul>` : ""}
      <form class="s-sheet-row" id="s-newlist-form"><input class="z-input" id="s-newlist-name" maxlength="60" placeholder="Nouvelle playlist…" aria-label="Nom de la nouvelle playlist" />
        <button class="z-btn" type="submit">Créer</button></form>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" data-sheet-close style="margin-top:12px">Annuler</button>`);
    $("s-newlist-form").onsubmit = (e) => {
      e.preventDefault();
      const l = createList($("s-newlist-name").value, [item.id]);
      closeSheet(); toast("Ajouté à « " + l.name + " »."); afterListChange(l.id);
    };
  }
  function sheetNewList() {
    openSheet(`<h2 class="z-subtitle" id="s-sheet-title">Nouvelle playlist</h2>
      <form class="s-sheet-row" id="s-newlist-form"><input class="z-input" id="s-newlist-name" maxlength="60" placeholder="Nom de la playlist" aria-label="Nom de la playlist" />
        <button class="z-btn" type="submit">Créer</button></form>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" data-sheet-close style="margin-top:12px">Annuler</button>`);
    $("s-newlist-form").onsubmit = (e) => { e.preventDefault(); const l = createList($("s-newlist-name").value, []); closeSheet(); openList(l.id); };
  }
  function sheetShare(l) {
    openSheet(`<h2 class="z-subtitle" id="s-sheet-title">Partager « ${esc(l.name)} »</h2>
      <button class="z-btn z-btn--sec s-share-opt" type="button" data-share-copy>Envoyer une copie
        <small>Ton ami reçoit sa propre playlist. Ses changements ne touchent pas la tienne.</small></button>
      <button class="z-btn s-share-opt" type="button" data-share-common>${l.shared ? "Lien de la playlist commune" : "En faire une playlist commune"}
        <small>Toute personne qui a ce lien peut ajouter, retirer et déplacer des éléments.</small></button>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" data-sheet-close>Annuler</button>`);
  }
  function afterListChange(id) { renderSources(); if (S.source === "lists") renderList(); if (S.openId === id) openList(id); }

  // ---------- share ----------
  async function shareUrl(url, text) {
    if (navigator.share) {
      try { await navigator.share({ title: "Le Salon", text: text || "Une playlist du Salon", url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    copy(url);
  }
  function copyLink(ids, name) {
    return location.origin + "/salon.html?t=" + ids.slice(0, MAX_IDS).join(",") + (name ? "&n=" + encodeURIComponent(name) : "");
  }
  function share() {
    const l = S.source === "list" && S.openId ? getList(S.openId) : null;
    if (l) return sheetShare(l);
    const list = (S.queue.length ? S.queue : S.list);
    const ids = list.map((t) => t.id).filter((id) => ITEM_ID.test(id)).slice(0, MAX_IDS);
    if (!ids.length) return toast("Rien à partager : choisis d'abord des morceaux.");
    shareUrl(copyLink(ids), "La playlist de la soirée");
  }
  async function shareCommon(l) {
    if (!l.items.length) { closeSheet(); return toast("Ajoute d'abord des éléments à la playlist."); }
    if (!l.shared) {
      const d = await sendJson("/api/playlists", "POST", { name: l.name, items: l.items });
      if (!d || d._status !== 200 || !d.key) { closeSheet(); return toast((d && d.error) || "Impossible de créer la playlist commune."); }
      l.shared = { id: d.id, key: d.key, version: d.version };
      putList(l);
      renderListHead();
      watchShared(l.id);
    }
    closeSheet();
    shareUrl(location.origin + "/salon.html?p=" + l.shared.id + "&k=" + l.shared.key, "Ajoute tes sons à « " + l.name + " »");
  }
  function copy(text) {
    const done = () => toast("Lien copié ✓");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
    else fallback();
    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Copie impossible : " + text); }
      ta.remove();
    }
  }

  // ---------- themes (look of the page; chosen per device) ----------
  // A theme only changes CSS variables (css/themes.css). Keep this list in step
  // with the little script in the <head> of salon.html.
  const THEMES = [
    { id: "zine", name: "Zine" },
    { id: "noel", name: "Noël" },
    { id: "anniv", name: "Anniversaire" },
    { id: "whimsy", name: "Whimsical" },
  ];
  const THEME_KEY = "salon_theme";
  function currentTheme() { return document.documentElement.getAttribute("data-theme") || "zine"; }
  function setTheme(id) {
    if (!THEMES.some((t) => t.id === id)) id = "zine";
    if (id === "zine") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", id);
    try { localStorage.setItem(THEME_KEY, id); } catch (e) {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", cssVar("--z-paper") || "#f2efe6");
    drawViz();
    if (window.ThemeFx) ThemeFx.setTheme(id);
  }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function sheetThemes() {
    const cur = currentTheme();
    openSheet(`<h2 class="z-subtitle" id="s-sheet-title">Thème</h2>
      <div class="s-themes">${THEMES.map((t) => `<button class="s-theme-card" type="button" data-theme-pick="${t.id}" data-theme="${t.id}" aria-pressed="${t.id === cur}">
        <span class="s-theme-name">${esc(t.name)}</span>
        <span class="s-theme-sw" aria-hidden="true"><i style="background:var(--z-red)"></i><i style="background:var(--z-hl)"></i><i style="background:var(--z-sel-bg)"></i><i style="background:var(--z-card)"></i></span>
        <span class="s-theme-btn">${t.id === cur ? "Choisi" : "Choisir"}</span></button>`).join("")}</div>
      ${window.ThemeFx && ThemeFx.hasMusic(cur) ? `<div class="s-music z-tag"><span><b>Musique d'ambiance</b><br><span class="z-mute">Se coupe quand un son ou une vidéo démarre.</span></span>
        <button class="z-switch" type="button" role="switch" data-music aria-checked="${ThemeFx.musicOn}" aria-label="Musique d'ambiance"></button></div>` : ""}
      <p class="z-mute" style="margin:0 0 12px">Le thème est gardé sur cet appareil.</p>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" data-sheet-close>Fermer</button>`);
  }

  // ---------- tabs ----------
  function setTab(tab) {
    S.tab = tab;
    $("tab-btn-listen").setAttribute("aria-selected", tab === "listen");
    $("tab-btn-watch").setAttribute("aria-selected", tab === "watch");
    $("tab-listen").hidden = tab !== "listen";
    $("tab-watch").hidden = tab !== "watch";
    if (tab === "listen") vizLoop();
  }

  // ---------- "Regarder" tab ----------
  // Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/, /live/, or a bare id.
  function youtubeId(input) {
    const s = String(input || "").trim();
    if (VIDEO_ID.test(s)) return s;
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (e) { return null; }
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    let id = null;
    if (host === "youtu.be") id = u.pathname.split("/")[1];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else { const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/); if (m) id = m[2]; }
    }
    return id && VIDEO_ID.test(id) ? id : null;
  }
  let watchVideo = null; // the video shown in the Regarder tab (to add it to a playlist)
  async function showVideo(id) {
    if (!VIDEO_ID.test(id || "")) return toast("Lien YouTube non reconnu.");
    setTab("watch");
    pauseOthers("video");
    if (yt && yt.destroy) { try { yt.destroy(); } catch (e) {} }
    yt = null; ytState = -1;
    watchVideo = { id: "yt:" + id, vid: id, kind: "video", title: "Vidéo YouTube", artist: "" };
    $("s-video").innerHTML = `<div class="s-video"><div class="z-frame"><div id="s-yt-slot"></div></div>
      <p class="s-note z-mute">Lecteur officiel YouTube. La vidéo s'arrête quand l'écran s'éteint.</p>
      <button class="z-btn z-btn--sm" type="button" data-add="watch" style="margin-top:10px">+ Ajouter à une playlist</button></div>`;
    api("/api/video/info?ids=" + id).then((d) => { const v = d && d.results && d.results[0]; if (v && watchVideo && watchVideo.vid === id) watchVideo = videoItem(v); });
    try {
      const YT = await loadYtApi();
      yt = new YT.Player("s-yt-slot", {
        host: "https://www.youtube-nocookie.com",
        videoId: id,
        playerVars: { playsinline: 1, rel: 0 },
        events: { onStateChange: (e) => { ytState = e.data; if (e.data === 1) pauseOthers("video"); mediaSync(); } }, // 1 = playing
      });
    } catch (e) {
      // the API script could not load: plain official iframe (id checked above)
      const slot = $("s-yt-slot");
      ytState = 1; mediaSync(); // no player events here: count the video as playing
      if (slot) slot.outerHTML = `<iframe id="s-yt-frame" title="Vidéo YouTube" src="https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&enablejsapi=1"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    }
  }

  // "Clip" button: with a server key, a few videos are proposed; otherwise a
  // YouTube search opens in a new tab.
  let clipList = [];
  async function clipFor(t) {
    if (!t) return;
    const q = (t.title + " " + t.artist).trim();
    if (S.videoEnabled === null) { const st = await api("/api/video/status"); S.videoEnabled = !!(st && st.enabled); }
    if (!S.videoEnabled) {
      window.open("https://www.youtube.com/results?search_query=" + encodeURIComponent(q), "_blank", "noopener");
      return;
    }
    setTab("watch");
    const box = $("s-clips");
    box.innerHTML = `<p class="z-eyebrow">Clips pour : ${esc(q)}</p><p class="z-mute">Recherche…</p>`;
    const d = await api("/api/video/search?q=" + encodeURIComponent(q));
    clipList = ((d && d.results) || []).filter((v) => VIDEO_ID.test(v.id || "")).map(videoItem);
    if (!clipList.length) {
      box.innerHTML = `<p class="z-eyebrow">Clips pour : ${esc(q)}</p><p class="z-mute">${esc((d && d.error) || "Aucune vidéo trouvée.")}</p>
        <a class="z-btn z-btn--sec z-btn--sm" href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Chercher sur YouTube ↗</a>`;
      return;
    }
    box.innerHTML = `<p class="z-eyebrow">Clips pour : ${esc(q)}</p><ol class="s-list z-tags">` + clipList.map((v, i) =>
      `<li class="s-clip z-tag"><button class="s-track-main" type="button" data-video="${esc(v.vid)}">
        ${v.cover ? `<img src="${esc(v.cover)}" alt="" loading="lazy" />` : ""}
        <span class="s-track-txt"><span class="s-track-t">${esc(v.title)}</span><span class="s-track-a">${esc(v.artist)}</span></span>
      </button><button class="z-btn z-btn--sec z-btn--icon" type="button" data-add="clip${i}" aria-label="Ajouter à une playlist">+</button></li>`).join("") + `</ol>`;
  }

  // ---------- events ----------
  function itemFor(ref) {
    if (ref === "now") return current() || S.list[0];
    if (ref === "watch") return watchVideo;
    if (/^clip\d+$/.test(ref)) return clipList[+ref.slice(4)];
    return S.list[+ref];
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button,[data-sheet-close]");
    if (!b) return;
    const d = b.dataset;
    if (d.sheetClose != null) return closeSheet();
    if (d.src) {
      if (d.src === "evening" && S.evening) return setList("evening", S.evening);
      if (d.src === "lists") return showLists();
      if (d.src === "trends") return showTrends();
    }
    if (d.play != null) { S.queue = S.list; return playIdx(+d.play, true); }
    if (d.clip != null) return clipFor(itemFor(d.clip));
    if (d.video) return showVideo(d.video);
    if (d.add != null) return sheetAdd(itemFor(d.add));
    if (d.addto) {
      const item = S.sheetItem;
      closeSheet();
      if (!item) return;
      const before = getList(d.addto);
      const l = await changeList(d.addto, { t: "add", id: item.id });
      if (l && before && !before.items.includes(item.id)) toast("Ajouté à « " + l.name + " ».");
      return afterListChange(d.addto);
    }
    if (d.newlist != null) return sheetNewList();
    if (d.themePick) { setTheme(d.themePick); return sheetThemes(); }
    if (d.music != null) { ThemeFx.music(!ThemeFx.musicOn); mediaSync(); return sheetThemes(); }
    if (d.open) return openList(d.open);
    if (d.playall != null) { if (S.list.length) { S.queue = S.list; return playIdx(0, true); } return; }
    if (d.sharelist != null) { const l = getList(S.openId); if (l) sheetShare(l); return; }
    if (d.shareCopy != null) {
      const l = getList(S.openId); closeSheet();
      if (!l || !l.items.length) return toast("Playlist vide.");
      if (l.items.length > MAX_IDS) toast("Le lien de copie garde les " + MAX_IDS + " premiers éléments.");
      return shareUrl(copyLink(l.items, l.name), "Ma playlist « " + l.name + " »");
    }
    if (d.shareCommon != null) { const l = getList(S.openId); if (l) shareCommon(l); return; }
    if (d.edit != null) { S.editing = true; return renderList(); }
    if (d.editDone != null) {
      const inp = $("s-rename");
      const l = getList(S.openId);
      S.editing = false;
      if (l && inp && cleanName(inp.value) !== l.name) await changeList(l.id, { t: "rename", name: inp.value });
      renderSources(); return renderList();
    }
    if (d.dellist != null) {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Sûr ? Touche encore"; return; }
      removeList(S.openId); toast("Playlist retirée de cet appareil."); return showLists();
    }
    if (d.move != null || d.remove != null) {
      const it = S.list[+(d.move != null ? d.move : d.remove)];
      if (!it) return;
      const op = d.remove != null ? { t: "remove", id: it.id } : { t: "move", id: it.id, dir: +d.dir };
      // the screen changes at once (a NEW array: what is playing keeps its own order)
      const v = applyOp(S.list.map((x) => x.id), "", op);
      const byId = {}; S.list.forEach((x) => (byId[x.id] = x));
      S.list = v.items.map((id) => byId[id]).filter(Boolean);
      renderList();
      await changeList(S.openId, op);
      return;
    }
  });
  $("tab-btn-listen").onclick = () => setTab("listen");
  $("tab-btn-watch").onclick = () => setTab("watch");
  $("s-share").onclick = share;
  $("s-theme").onclick = sheetThemes;
  $("s-play").onclick = () => {
    const t = current();
    if (!t) { if (S.list.length && S.source !== "lists") { S.queue = S.list; return playIdx(0, true); } return toast("Choisis d'abord un morceau."); }
    if (isVideo(t)) {
      if (!pv || !pv.playVideo) return playIdx(S.idx, true);
      if (pvState === 1) pv.pauseVideo(); else { pauseOthers("pv"); pv.playVideo(); }
      return;
    }
    if (audio.paused) { if (audio.src) { pauseOthers("audio"); connectViz(); if (actx) actx.resume().catch(() => {}); audio.play().catch(() => setBlocked(true)); } else playIdx(S.idx, true); }
    else audio.pause();
  };
  $("s-prev").onclick = () => playIdx(S.idx - 1, true);
  $("s-next").onclick = () => playIdx(S.idx + 1, true);
  function seekTo(frac) {
    frac = Math.max(0, Math.min(1, frac));
    if (isVideo(current())) { try { pv.seekTo(frac * pv.getDuration(), true); } catch (e) {} return; }
    if (audio.duration && isFinite(audio.duration)) audio.currentTime = frac * audio.duration;
  }
  $("s-prog").addEventListener("click", (ev) => { const r = $("s-prog").getBoundingClientRect(); seekTo((ev.clientX - r.left) / r.width); });
  $("s-prog").addEventListener("keydown", (e) => {
    if (isVideo(current())) return;
    if (e.key === "ArrowRight") audio.currentTime = Math.min(audio.duration || 30, audio.currentTime + 5);
    if (e.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 5);
  });
  $("s-search").addEventListener("submit", (e) => { e.preventDefault(); doSearch($("s-q").value); });
  $("s-yt").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = youtubeId($("s-yt-url").value);
    if (!id) return toast("Lien YouTube non reconnu.");
    showVideo(id);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("s-sheet").hidden) closeSheet(); });
  window.addEventListener("resize", () => drawViz());

  // ---------- start ----------
  async function start() {
    if (window.ThemeFx) ThemeFx.setTheme(currentTheme());
    renderNow(); renderBar(); renderSources();
    const q = new URLSearchParams(location.search);
    const pid = q.get("p"), pkey = q.get("k");
    if (pid || pkey) {
      if (/^[a-z0-9]{10}$/.test(pid || "") && /^[a-z0-9]{16}$/.test(pkey || "")) return openSharedLink(pid, pkey);
      toast("Ce lien de playlist commune est abîmé.");
    }
    const parsed = idsFromUrl();
    if (parsed && parsed.ids.length) return loadEvening(parsed.ids, { save: true, bad: parsed.bad, name: parsed.name });
    if (parsed && !parsed.ids.length) toast("Ce lien de playlist est vide ou abîmé.");
    await showTrends();
  }
  start();

  // exposed for the automated browser test only
  window.__salon = { S, youtubeId, idsFromUrl, audio, loadLists, setTheme, THEMES, mediaSync };
})();
