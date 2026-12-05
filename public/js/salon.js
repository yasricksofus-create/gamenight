// salon.js -- "Le Salon": listen to music (Deezer excerpts / full Deezer player)
// and watch YouTube videos. A page of the PLATFORM, not a game: no room, no
// code, no Socket.IO. It only uses the engine's generic HTTP routes:
//   /api/music/tracks?ids=…   rebuild a playlist from a link (?t=dz:1,it:2)
//   /api/music/search, /api/music/charts, /api/music/preview
//   /api/video/status, /api/video/search   (optional YouTube search)
//
// Safety rules followed everywhere below:
//   - every text coming from Deezer / iTunes / YouTube goes through esc()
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
  const MAX_IDS = 40;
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

  // ---------- talking to our server (with "the server is waking up") ----------
  // Render's free server sleeps after 15 min; the first request then waits up to
  // ~1 min. If a request fails or takes too long, we show a banner and retry
  // on our own, instead of a broken page.
  let waking = 0;
  function setWaking(d) { waking = Math.max(0, waking + d); $("s-wake").hidden = waking === 0; }
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  async function fetchJson(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 10000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
      if (r.status >= 500) throw new Error("HTTP " + r.status); // asleep / restarting
      return await r.json().catch(() => ({}));
    } finally { clearTimeout(t); }
  }
  async function api(url) {
    let shown = false;
    try {
      for (let i = 0; i < 30; i++) { // ~3 minutes at most
        try { return await fetchJson(url, i === 0 ? 9000 : 15000); }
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

  // ---------- "Mes soirées": playlists saved on THIS device ----------
  const SAVE_KEY = "salon_soirees_v1";
  function loadSaved() {
    try {
      const v = JSON.parse(localStorage.getItem(SAVE_KEY) || "[]");
      return Array.isArray(v) ? v.filter((x) => x && Array.isArray(x.ids)) : [];
    } catch (e) { return []; }
  }
  function writeSaved(list) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(list.slice(0, 20))); } catch (e) {} }
  function saveEvening(tracks) {
    const ids = tracks.map((t) => t.id).filter((id) => TRACK_ID.test(id)).slice(0, MAX_IDS);
    if (!ids.length) return;
    const key = ids.join(",");
    const list = loadSaved().filter((x) => x.ids.join(",") !== key); // same evening = moved to the top
    list.unshift({
      ids, at: new Date().toISOString(), n: ids.length,
      label: tracks.slice(0, 2).map((t) => String(t.title || "").slice(0, 40)).join(" · "),
    });
    writeSaved(list);
  }

  // ---------- state ----------
  const S = {
    source: "trends",    // "evening" | "saved" | "trends" | "search"
    evening: null,       // tracks of the link (?t=)
    list: [],            // what the list shows
    queue: [],           // what the player plays (the list when a song was chosen)
    idx: -1,             // index in queue
    tab: "listen",
    videoOn: false,
    fullFor: null,       // id of the track shown in the Deezer player
    videoEnabled: null,  // does the server have a YouTube key?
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
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#151515";
    const N = 24, gap = 4, bw = (w - gap * (N - 1)) / N;
    const live = analyser && !audio.paused;
    if (live) analyser.getByteFrequencyData(freq);
    for (let i = 0; i < N; i++) {
      let v;
      if (live) v = freq[Math.min(freq.length - 1, Math.floor(i * (freq.length * 0.72) / N))] / 255;
      else v = 0; // at rest: a flat line of small stubs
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
    if (i < 0 || i >= S.queue.length) { stopAudio(); return; }
    S.idx = i;
    const t = current();
    renderNow(); renderList(); renderBar();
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
  function skipNoPreview(t, userAction) {
    skips++;
    if (userAction) toast("Pas d'extrait pour ce morceau : essaie « Morceau entier ».");
    if (!userAction && skips < S.queue.length && S.idx + 1 < S.queue.length) return playIdx(S.idx + 1, false);
    renderBar();
  }
  function stopAudio() { audio.pause(); renderBar(); vizLoop(); }
  function setBlocked(on) { $("s-play").classList.toggle("z-hl", !!on); renderBar(); }

  audio.addEventListener("play", () => { setBlocked(false); pauseOthers("audio"); renderBar(); renderList(); vizLoop(); });
  audio.addEventListener("pause", () => { renderBar(); vizLoop(); });
  audio.addEventListener("timeupdate", renderProgress);
  audio.addEventListener("ended", () => { if (S.idx + 1 < S.queue.length) playIdx(S.idx + 1, false); else { renderBar(); vizLoop(); } });
  audio.addEventListener("error", async () => {
    const t = current();
    if (!t || !audio.src) return;
    if (viaProxy) { viaProxy = false; return playIdx(S.idx, false); } // proxy failed -> direct link
    if (await freshPreview(t)) return playIdx(S.idx, false);        // link expired -> new link
    toast("Extrait illisible, morceau suivant.");
    if (S.idx + 1 < S.queue.length) playIdx(S.idx + 1, false);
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

  // ---------- one source at a time ----------
  let yt = null; // YouTube player (official IFrame API) when available
  function pauseOthers(who) {
    if (who !== "audio" && !audio.paused) audio.pause();
    if (who !== "video" && yt && yt.pauseVideo) { try { yt.pauseVideo(); } catch (e) {} }
    if (who !== "video" && !yt && $("s-yt-frame")) { // plain iframe fallback: ask it to pause
      try { $("s-yt-frame").contentWindow.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), "*"); } catch (e) {}
    }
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
    el.innerHTML =
      (t.cover ? `<img class="z-img z-img--tilt" src="${esc(t.cover)}" alt="" width="112" height="112" />`
        : `<div class="z-img z-img--tilt s-cover-empty" aria-hidden="true">♪</div>`) +
      `<div class="s-now-txt"><p class="z-eyebrow">${playing ? (S.idx + 1) + " / " + S.queue.length : "À écouter"}${t.source === "itunes" ? " · iTunes" : ""}</p>
        <p class="s-now-t">${esc(t.title)}</p><p class="s-now-a">${esc(t.artist)}</p></div>
      <canvas class="s-viz" id="s-viz" aria-hidden="true"></canvas>
      <div class="s-actions">
        ${dz && dz[1] === "dz" ? `<button class="z-btn z-btn--sm" type="button" id="s-full-btn">Morceau entier</button>` : ""}
        <button class="z-btn z-btn--sec z-btn--sm" type="button" data-clip="now">Clip</button>
        ${t.link ? `<a class="z-btn z-btn--sec z-btn--sm" href="${esc(t.link)}" target="_blank" rel="noopener">${t.source === "itunes" ? "Apple Music ↗" : "Deezer ↗"}</a>` : ""}
      </div>`;
    const fb = $("s-full-btn");
    if (fb) fb.onclick = () => openFull(t);
    mediaSession(t);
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
  }
  function closeFull() { S.fullFor = null; $("s-full").innerHTML = ""; }

  // ---------- rendering: sources, list, bar ----------
  function renderSources() {
    const saved = loadSaved();
    const chips = [];
    if (S.evening) chips.push(["evening", "La soirée (" + S.evening.length + ")"]);
    chips.push(["saved", "Mes soirées" + (saved.length ? " (" + saved.length + ")" : "")]);
    chips.push(["trends", "Tendances"]);
    $("s-sources").innerHTML = chips.map(([k, l]) =>
      `<button class="z-chip" type="button" data-src="${k}" aria-pressed="${S.source === k}">${esc(l)}</button>`).join("");
  }

  function trackRow(t, i) {
    const cur = current();
    const on = cur && cur.id === t.id && S.queue === S.list;
    const off = !t.preview && !TRACK_ID.test(t.id);
    const noPrev = !t.preview;
    return `<li class="s-track z-tag ${on ? "z-hl" : ""} ${noPrev ? "z-off" : ""}">
      <button class="s-track-main" type="button" data-play="${i}" ${off ? "disabled" : ""} aria-label="Écouter ${esc(t.title)}">
        <span class="s-num" aria-hidden="true">${on && !audio.paused ? "♪" : i + 1}</span>
        ${t.coverSmall || t.cover ? `<img src="${esc(t.coverSmall || t.cover)}" alt="" loading="lazy" width="48" height="48" />` : `<span class="s-ph"></span>`}
        <span class="s-track-txt"><span class="s-track-t">${esc(t.title)}</span>
        <span class="s-track-a">${esc(t.artist)}${noPrev ? " · pas d'extrait" : ""}</span></span>
      </button>
      <button class="z-btn z-btn--sec z-btn--sm" type="button" data-clip="${i}" aria-label="Clip de ${esc(t.title)}">Clip</button>
    </li>`;
  }
  function renderList(msg) {
    const title = { evening: "La playlist de la soirée", trends: "Tendances du moment", search: "Résultats", saved: "Mes soirées (sur cet appareil)" }[S.source];
    $("s-list-title").textContent = title || "";
    const el = $("s-list");
    if (msg) { el.innerHTML = `<li class="z-tag z-off s-msg">${esc(msg)}</li>`; return; }
    if (S.source === "saved") return renderSaved();
    el.innerHTML = S.list.length ? S.list.map(trackRow).join("") : `<li class="z-tag z-off s-msg">Rien ici pour l'instant.</li>`;
  }
  function renderSaved() {
    const saved = loadSaved();
    const el = $("s-list");
    if (!saved.length) { el.innerHTML = `<li class="z-tag z-off s-msg">Aucune soirée gardée. Ouvre le Salon depuis la fin d'une partie de Kietkoutsa : la playlist sera gardée ici.</li>`; return; }
    el.innerHTML = saved.map((x, i) => {
      let d = "";
      try { d = new Date(x.at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }); } catch (e) {}
      return `<li class="s-eve z-tag"><button class="s-eve-main" type="button" data-eve="${i}">
        <span class="s-eve-d">${esc(d || "Soirée")} · ${esc(x.n)} sons</span><span class="s-eve-l">${esc(x.label || "")}</span></button>
        <button class="z-btn z-btn--sec z-btn--icon" type="button" data-eve-del="${i}" aria-label="Oublier cette soirée">✕</button></li>`;
    }).join("");
  }
  function renderProgress() {
    const d = audio.duration && isFinite(audio.duration) ? audio.duration : 30;
    const p = Math.min(1, (audio.currentTime || 0) / d);
    $("s-prog").firstElementChild.style.width = (p * 100).toFixed(1) + "%";
    $("s-prog").setAttribute("aria-valuenow", Math.round(audio.currentTime || 0));
    $("s-bar-time").textContent = current() ? fmt(audio.currentTime) + " / " + fmt(d) : "";
  }
  function renderBar() {
    const t = current();
    const play = $("s-play");
    play.textContent = audio.paused ? "▶ Écouter" : "❚❚ Pause";
    play.setAttribute("aria-label", audio.paused ? "Lecture" : "Pause");
    $("s-prev").disabled = !t || S.idx <= 0;
    $("s-next").disabled = !t || S.idx + 1 >= S.queue.length;
    $("s-bar-t").textContent = t ? t.title + " — " + t.artist : "Extraits de 30 s";
    renderProgress();
  }

  // ---------- loading lists ----------
  function setList(source, tracks) {
    S.source = source;
    S.list = tracks || [];
    renderSources(); renderList();
    if (!current()) renderNow();
  }
  async function showTrends() {
    S.source = "trends"; renderSources(); renderList("Chargement…");
    const d = await api("/api/music/charts");
    if (S.source !== "trends") return;
    if (!d) return renderList("Deezer ne répond pas. Réessaie dans un instant.");
    setList("trends", d.results || []);
    if (!(d.results || []).length) renderList("Pas de tendances pour l'instant.");
  }
  async function doSearch(q) {
    q = String(q || "").trim().slice(0, 100);
    if (!q) return;
    S.source = "search"; renderSources(); renderList("Recherche…");
    const d = await api("/api/music/search?q=" + encodeURIComponent(q));
    if (S.source !== "search") return;
    if (!d) return renderList("Recherche indisponible. Réessaie dans un instant.");
    setList("search", d.results || []);
    if (!(d.results || []).length) renderList(d.error || "Aucun résultat.");
  }

  // Parses ?t= : keeps valid, unique ids (max 40), counts the others.
  function idsFromUrl() {
    const raw = new URLSearchParams(location.search).get("t");
    if (raw == null) return null;
    const ids = []; let bad = 0;
    String(raw).slice(0, 2000).split(",").map((x) => x.trim()).filter(Boolean).forEach((p) => {
      if (TRACK_ID.test(p) && !ids.includes(p) && ids.length < MAX_IDS) ids.push(p); else bad++;
    });
    return { ids, bad };
  }
  async function loadEvening(ids, opts) {
    opts = opts || {};
    S.source = "evening"; renderSources(); renderList("On reconstruit la playlist…");
    const d = await api("/api/music/tracks?ids=" + encodeURIComponent(ids.join(",")));
    if (!d) { S.source = "evening"; return renderList("Impossible de charger la playlist pour l'instant."); }
    const tracks = d.results || [];
    if (!tracks.length) { S.evening = null; renderSources(); return renderList("Aucun morceau de ce lien n'a été retrouvé."); }
    S.evening = tracks;
    setList("evening", tracks);
    S.queue = S.list; S.idx = 0;
    renderNow(); renderList(); renderBar();
    if (opts.save) saveEvening(tracks);
    const lost = (d.missing || []).length + (d.failed || []).length + (opts.bad || 0);
    if (lost) toast(lost + (lost > 1 ? " morceaux ignorés" : " morceau ignoré") + " (introuvable ou lien abîmé).");
    if (opts.setUrl) { try { history.replaceState(null, "", "/salon.html?t=" + tracks.map((t) => t.id).join(",")); } catch (e) {} }
  }

  // ---------- share ----------
  async function share() {
    const list = (S.queue.length ? S.queue : S.list);
    const ids = list.map((t) => t.id).filter((id) => TRACK_ID.test(id)).slice(0, MAX_IDS);
    if (!ids.length) return toast("Rien à partager : choisis d'abord des morceaux.");
    const url = location.origin + "/salon.html?t=" + ids.join(",");
    if (navigator.share) {
      try { await navigator.share({ title: "Le Salon", text: "La playlist de la soirée", url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    copy(url);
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

  // ---------- tabs ----------
  function setTab(tab) {
    S.tab = tab;
    $("tab-btn-listen").setAttribute("aria-selected", tab === "listen");
    $("tab-btn-watch").setAttribute("aria-selected", tab === "watch");
    $("tab-listen").hidden = tab !== "listen";
    $("tab-watch").hidden = tab !== "watch";
    if (tab === "listen") vizLoop();
  }

  // ---------- YouTube ----------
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
  async function showVideo(id) {
    if (!VIDEO_ID.test(id || "")) return toast("Lien YouTube non reconnu.");
    setTab("watch");
    pauseOthers("video");
    if (yt && yt.destroy) { try { yt.destroy(); } catch (e) {} }
    yt = null;
    $("s-video").innerHTML = `<div class="s-video"><div class="z-frame"><div id="s-yt-slot"></div></div>
      <p class="s-note z-mute">Lecteur officiel YouTube. La vidéo s'arrête quand l'écran s'éteint.</p></div>`;
    try {
      const YT = await loadYtApi();
      yt = new YT.Player("s-yt-slot", {
        host: "https://www.youtube-nocookie.com",
        videoId: id,
        playerVars: { playsinline: 1, rel: 0 },
        events: { onStateChange: (e) => { if (e.data === 1) pauseOthers("video"); } }, // 1 = playing
      });
    } catch (e) {
      // the API script could not load: plain official iframe (id checked above)
      const slot = $("s-yt-slot");
      if (slot) slot.outerHTML = `<iframe id="s-yt-frame" title="Vidéo YouTube" src="https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&enablejsapi=1"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    }
  }

  // "Clip" button: with a server key, a few videos are proposed; otherwise a
  // YouTube search opens in a new tab.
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
    const list = ((d && d.results) || []).filter((v) => VIDEO_ID.test(v.id || ""));
    if (!list.length) {
      box.innerHTML = `<p class="z-eyebrow">Clips pour : ${esc(q)}</p><p class="z-mute">${esc((d && d.error) || "Aucune vidéo trouvée.")}</p>
        <a class="z-btn z-btn--sec z-btn--sm" href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Chercher sur YouTube ↗</a>`;
      return;
    }
    box.innerHTML = `<p class="z-eyebrow">Clips pour : ${esc(q)}</p><ol class="s-list z-tags">` + list.map((v) =>
      `<li class="s-clip z-tag"><button class="s-track-main" type="button" data-video="${esc(v.id)}">
        ${v.thumb ? `<img src="${esc(v.thumb)}" alt="" loading="lazy" />` : ""}
        <span class="s-track-txt"><span class="s-track-t">${esc(decodeEntities(v.title))}</span><span class="s-track-a">${esc(decodeEntities(v.channel))}</span></span>
      </button></li>`).join("") + `</ol>`;
  }

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.src) {
      const k = b.dataset.src;
      if (k === "evening" && S.evening) return setList("evening", S.evening);
      if (k === "saved") { S.source = "saved"; renderSources(); return renderList(); }
      if (k === "trends") return showTrends();
    }
    if (b.dataset.play != null) { S.queue = S.list; return playIdx(+b.dataset.play, true); }
    if (b.dataset.clip != null) return clipFor(b.dataset.clip === "now" ? (current() || S.list[0]) : S.list[+b.dataset.clip]);
    if (b.dataset.video) return showVideo(b.dataset.video);
    if (b.dataset.eve != null) {
      const x = loadSaved()[+b.dataset.eve];
      if (x) loadEvening(x.ids, { setUrl: true, save: true });
      return;
    }
    if (b.dataset.eveDel != null) {
      const list = loadSaved(); list.splice(+b.dataset.eveDel, 1); writeSaved(list);
      renderSources(); return renderList();
    }
  });
  $("tab-btn-listen").onclick = () => setTab("listen");
  $("tab-btn-watch").onclick = () => setTab("watch");
  $("s-share").onclick = share;
  $("s-play").onclick = () => {
    if (!current()) { if (S.list.length) { S.queue = S.list; return playIdx(0, true); } return toast("Choisis d'abord un morceau."); }
    if (audio.paused) { if (audio.src) { pauseOthers("audio"); connectViz(); if (actx) actx.resume().catch(() => {}); audio.play().catch(() => setBlocked(true)); } else playIdx(S.idx, true); }
    else audio.pause();
  };
  $("s-prev").onclick = () => playIdx(S.idx - 1, true);
  $("s-next").onclick = () => playIdx(S.idx + 1, true);
  function seekFrom(ev) {
    if (!audio.duration || !isFinite(audio.duration)) return;
    const r = $("s-prog").getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * audio.duration;
  }
  $("s-prog").addEventListener("click", seekFrom);
  $("s-prog").addEventListener("keydown", (e) => {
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
  window.addEventListener("resize", () => drawViz());

  // ---------- start ----------
  async function start() {
    renderNow(); renderBar(); renderSources();
    const parsed = idsFromUrl();
    if (parsed && parsed.ids.length) return loadEvening(parsed.ids, { save: true, bad: parsed.bad });
    if (parsed && !parsed.ids.length) toast("Ce lien de playlist est vide ou abîmé.");
    await showTrends();
  }
  start();

  // exposed for the automated browser test only
  window.__salon = { S, youtubeId, idsFromUrl, audio };
})();
