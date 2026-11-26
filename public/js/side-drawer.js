// side-drawer.js -- The "jeu d'à-côté" drawer on the player's phone (engine, generic).
//
// A button opens any side game (meta.kind = "side") in a drawer OVER the running
// game. The side game runs in its own small page (/side.html, in an iframe), so it
// never touches the main game's code or styles.
//
// Rule: the drawer must never make you miss the main game. We watch the main game
// area (#game-root): when new buttons appear there (= the game waits for you), the
// drawer shows "Le jeu t'attend !" and closes by itself.
(function () {
  let games = [];
  let current = null;      // open game id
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
.sd-panel iframe{flex:1;border:0;width:100%;background:#0d0b18}`;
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
      b.textContent = (g.emoji ? g.emoji + " " : "") + g.name;
      b.style.background = `linear-gradient(135deg, ${g.theme.primary}, ${g.theme.secondary})`;
      b.onclick = () => open(g.id);
      fab.appendChild(b);
    });
    document.body.appendChild(fab);

    panel = document.createElement("div");
    panel.className = "sd-panel";
    panel.setAttribute("aria-hidden", "true");
    panel.innerHTML = '<div class="sd-head"><span class="t"></span><button type="button" class="sd-close">Revenir au jeu ↓</button></div><div class="sd-alert" role="alert">Le jeu t\'attend !</div>';
    title = panel.querySelector(".t");
    alertEl = panel.querySelector(".sd-alert");
    panel.querySelector(".sd-close").onclick = close;
    document.body.appendChild(panel);
  }

  function open(id) {
    const g = games.find((x) => x.id === id);
    if (!g) return;
    current = id;
    title.textContent = (g.emoji ? g.emoji + " " : "") + g.name;
    Object.values(frames).forEach((f) => { f.style.display = "none"; });
    if (!frames[id]) {
      const f = document.createElement("iframe");
      f.src = "/side.html?embed=1&game=" + encodeURIComponent(id);
      f.title = g.name;
      frames[id] = f;
      panel.appendChild(f);
    }
    frames[id].style.display = "";
    alertEl.classList.remove("on");
    panel.classList.add("open");
    panel.setAttribute("aria-hidden", "false");
    snapshot = buttonsSignature();
  }
  function close() {
    current = null;
    panel.classList.remove("open");
    panel.setAttribute("aria-hidden", "true");
  }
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
      alertEl.classList.add("on");
      if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) {}
      setTimeout(() => { if (current) close(); }, 1300);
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
