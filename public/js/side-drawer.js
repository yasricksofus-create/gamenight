// side-drawer.js -- The "jeu d'à-côté" drawer on the player's phone (engine, generic).
//
// A button opens any side game (meta.kind = "side") in a drawer OVER the running
// game. The side game runs in its own small page (/side.html, in an iframe), so it
// never touches the main game's code or styles.
//
// Two sizes: the big drawer (88 % of the screen) and a small floating window
// ("Réduire") that stays over the main game, can be dragged, and keeps playing.
// The side page is told its size by a message {gnSide:"mode", mode:"mini"|"full"}
// so it can draw a compact view; a side game that ignores it still works (just small).
//
// Rule: the drawer must never make you miss the main game. We watch the main game
// area (#game-root): when new buttons appear there (= the game waits for you), the
// big drawer shows "Le jeu t'attend !" and shrinks to the small window by itself.
(function () {
  let games = [];
  let current = null;      // open game id
  let mode = "full";       // "full" (big drawer) or "mini" (small floating window)
  const POS_KEY = "gn_side_mini_pos";
  const frames = {};       // id -> iframe (kept alive: no reload when reopened)

  function css() {
    const st = document.createElement("style");
    st.textContent = `
.sd-fab{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:120;display:flex;flex-direction:column;gap:8px;align-items:flex-end}
.sd-fab button{font:700 14px system-ui,sans-serif;padding:10px 14px;border-radius:999px;border:2px solid rgba(255,255,255,.25);color:#fff;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.4)}
.sd-panel{position:fixed;left:0;right:0;bottom:0;height:88vh;z-index:130;background:#0d0b18;border-radius:16px 16px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.6);display:flex;flex-direction:column;transform:translateY(100%);transition:transform .22s ease}
.sd-panel.open{transform:none}
.sd-head{display:flex;align-items:center;gap:8px;padding:8px 10px;color:#fff;font:700 15px system-ui,sans-serif}
.sd-head .t{flex:1}
.sd-head button{font:inherit;font-size:13px;padding:7px 12px;border-radius:999px;border:none;background:#2c2850;color:#fff;cursor:pointer}
.sd-alert{display:none;margin:0 10px 8px;padding:10px;border-radius:10px;background:#ffd54a;color:#1a1030;font:700 15px system-ui,sans-serif;text-align:center}
.sd-alert.on{display:block;animation:sdp .5s ease 2}
@keyframes sdp{50%{transform:scale(1.04)}}
.sd-panel iframe{flex:1;border:0;width:100%;background:#0d0b18}
.sd-ico{width:24px;height:24px;object-fit:contain;image-rendering:pixelated;vertical-align:-6px;margin-right:6px}
.sd-fab button{display:inline-flex;align-items:center}
.sd-panel.mini .sd-ico{width:18px;height:18px;vertical-align:-4px;margin-right:4px}
.sd-head .sd-mini-btn{background:#3a3566}
/* small floating window */
.sd-panel.mini{left:auto;top:auto;right:10px;bottom:calc(84px + env(safe-area-inset-bottom,0px));width:236px;height:286px;border-radius:12px;transform:none;transition:none;border:2px solid #6b4a1f;box-shadow:0 8px 28px rgba(0,0,0,.65)}
.sd-panel.mini .sd-head{padding:3px 4px 3px 8px;font-size:12px;cursor:grab;touch-action:none;user-select:none;background:#1b1930;border-radius:10px 10px 0 0}
.sd-panel.mini .sd-head .t{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sd-panel.mini .sd-head button{font-size:12px;padding:4px 9px}
.sd-panel.mini .sd-alert{margin:0;border-radius:0;font-size:11px;padding:4px}
.sd-panel.mini.ping{animation:sdping .45s ease 3}
@keyframes sdping{50%{border-color:#ffd54a;box-shadow:0 0 0 4px rgba(255,213,74,.5),0 8px 28px rgba(0,0,0,.65)}}`;
    document.head.appendChild(st);
  }

  let panel, title, alertEl;
  function build() {
    css();
    const fab = document.createElement("div");
    fab.className = "sd-fab";
    games.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      if (g.icon) { const im = document.createElement("img"); im.src = g.icon; im.alt = ""; im.className = "sd-ico"; b.appendChild(im); b.appendChild(document.createTextNode(g.name)); }
      else b.textContent = (g.emoji ? g.emoji + " " : "") + g.name;
      b.style.background = `linear-gradient(135deg, ${g.theme.primary}, ${g.theme.secondary})`;
      b.onclick = () => open(g.id);
      fab.appendChild(b);
    });
    document.body.appendChild(fab);

    panel = document.createElement("div");
    panel.className = "sd-panel";
    panel.setAttribute("aria-hidden", "true");
    panel.innerHTML = '<div class="sd-head"><span class="t"></span><button type="button" class="sd-mini-btn">Réduire</button><button type="button" class="sd-close">Revenir au jeu ↓</button></div><div class="sd-alert" role="alert">Le jeu t\'attend !</div>';
    title = panel.querySelector(".t");
    alertEl = panel.querySelector(".sd-alert");
    panel.querySelector(".sd-close").onclick = close;
    panel.querySelector(".sd-mini-btn").onclick = () => setMode(mode === "mini" ? "full" : "mini");
    document.body.appendChild(panel);
    drag(panel.querySelector(".sd-head"));
  }

  function open(id) {
    const g = games.find((x) => x.id === id);
    if (!g) return;
    current = id;
    title.innerHTML = "";
    if (g.icon) { const im = document.createElement("img"); im.src = g.icon; im.alt = ""; im.className = "sd-ico"; title.appendChild(im); title.appendChild(document.createTextNode(g.name)); }
    else title.textContent = (g.emoji ? g.emoji + " " : "") + g.name;
    Object.entries(frames).forEach(([fid, f]) => { f.style.display = "none"; if (fid !== id) post(f, "hidden"); });
    if (!frames[id]) {
      const f = document.createElement("iframe");
      f.src = "/side.html?embed=1&game=" + encodeURIComponent(id);
      f.title = g.name;
      frames[id] = f;
      panel.appendChild(f);
    }
    frames[id].style.display = "";
    frames[id].onload = () => tellMode();
    alertEl.classList.remove("on");
    panel.classList.add("open");
    panel.setAttribute("aria-hidden", "false");
    setMode("full");
    snapshot = buttonsSignature();
  }
  function close() {
    // the game keeps running in its hidden frame: tell it it is not seen (no sound, etc.)
    Object.values(frames).forEach((f) => post(f, "hidden"));
    current = null;
    panel.classList.remove("open", "mini");
    panel.style.left = panel.style.top = panel.style.right = panel.style.bottom = "";
    panel.setAttribute("aria-hidden", "true");
  }
  // big drawer <-> small window (the iframe stays: the game keeps running)
  function setMode(m) {
    mode = m;
    panel.classList.toggle("mini", m === "mini");
    panel.querySelector(".sd-mini-btn").textContent = m === "mini" ? "⤢" : "Réduire";
    panel.querySelector(".sd-mini-btn").title = m === "mini" ? "Agrandir" : "Réduire en petite fenêtre";
    panel.querySelector(".sd-close").textContent = m === "mini" ? "✕" : "Revenir au jeu ↓";
    alertEl.classList.remove("on");
    if (m === "mini") placeMini(); else { panel.style.left = panel.style.top = panel.style.right = panel.style.bottom = ""; }
    tellMode();
  }
  // modes sent to the side game: "full" (big drawer), "mini" (small window), "hidden" (drawer closed)
  function post(f, m) { if (f && f.contentWindow) try { f.contentWindow.postMessage({ gnSide: "mode", mode: m }, location.origin); } catch (e) {} }
  function tellMode() { post(current && frames[current], mode); }
  // ---- the small window can be dragged by its title bar; its place is remembered ----
  function placeMini(pos) {
    if (!pos) { try { pos = JSON.parse(localStorage.getItem(POS_KEY) || "null"); } catch (e) { pos = null; } }
    if (!pos) { panel.style.left = panel.style.top = panel.style.right = panel.style.bottom = ""; return; }
    const w = panel.offsetWidth || 236, h = panel.offsetHeight || 286;
    const x = Math.max(0, Math.min(window.innerWidth - w, pos.x)), y = Math.max(0, Math.min(window.innerHeight - h, pos.y));
    panel.style.left = x + "px"; panel.style.top = y + "px"; panel.style.right = "auto"; panel.style.bottom = "auto";
  }
  function drag(handle) {
    let start = null;
    handle.addEventListener("pointerdown", (e) => {
      if (mode !== "mini" || e.target.closest("button")) return;
      const r = panel.getBoundingClientRect();
      start = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", (e) => { if (start) placeMini({ x: e.clientX - start.dx, y: e.clientY - start.dy }); });
    const end = () => {
      if (!start) return;
      start = null;
      const r = panel.getBoundingClientRect();
      try { localStorage.setItem(POS_KEY, JSON.stringify({ x: r.left, y: r.top })); } catch (e) {}
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }
  window.addEventListener("resize", () => { if (current && mode === "mini") placeMini(); });
  // the side page can ask to close itself
  window.addEventListener("message", (e) => {
    if (e.origin === location.origin && e.data && e.data.gnSide === "close") close();
  });

  // ---------- "the main game waits for you" ----------
  // Signature of the clickable buttons in the main game area: when it changes and
  // there is something to click, the game probably expects an action from you.
  function buttonsSignature() {
    const root = document.getElementById("game-root");
    if (!root || root.classList.contains("hidden")) return "";
    return [...root.querySelectorAll("button, input, select, textarea")]
      .filter((b) => !b.disabled && b.offsetParent !== null)
      .map((b) => (b.textContent || b.value || b.name || "").trim().slice(0, 20))
      .join("|");
  }
  let snapshot = "";
  let pending = null;
  function check() {
    pending = null;
    if (!current) return;
    const sig = buttonsSignature();
    if (sig && sig !== snapshot) {
      snapshot = sig;
      if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) {}
      if (mode === "full") {
        // big drawer: warn, then shrink to the small window (the game goes on)
        alertEl.classList.add("on");
        setTimeout(() => { if (current && mode === "full") setMode("mini"); }, 1300);
      } else {
        panel.classList.remove("ping"); void panel.offsetWidth; panel.classList.add("ping");
      }
    } else snapshot = sig;
  }
  function watch() {
    const root = document.getElementById("game-root");
    if (!root) return;
    new MutationObserver(() => { if (current && !pending) pending = setTimeout(check, 350); })
      .observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "class", "hidden"] });
  }

  fetch("/api/games").then((r) => r.json()).then((list) => {
    games = list.filter((g) => g.kind === "side" && g.playable);
    if (!games.length) return;
    build();
    watch();
  }).catch(() => {});
})();
