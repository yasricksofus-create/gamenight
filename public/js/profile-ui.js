// profile-ui.js -- Generic profile window (any page, any game).
//
// GNProfile.auto(socket)    -> silently logs in with the code saved on this phone (if any)
// GNProfile.ensure(socket)  -> Promise<profile>: logs in, or asks the player to
//                              create a profile / type their code (a small window)
// GNProfile.current()       -> the profile, or null
// GNProfile.openManager(socket) -> window to see the code, equip cosmetics, log out
//
// The secret code is kept on the phone (localStorage) so the player does not
// type it every time; it is shown again in "Mon profil" to note it down.
window.GNProfile = (function () {
  const KEY = "gn_profile_code";
  let profile = null;
  let enabled = null;
  const waiters = [];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const saved = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const keep = (c) => { try { c ? localStorage.setItem(KEY, c) : localStorage.removeItem(KEY); } catch (e) {} };

  function css() {
    if (document.getElementById("gnp-css")) return;
    const st = document.createElement("style");
    st.id = "gnp-css";
    st.textContent = `
.gnp-ov{position:fixed;inset:0;z-index:300;background:rgba(6,4,14,.82);display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.45 system-ui,sans-serif;color:#eef}
.gnp-box{background:#1b1930;border:1px solid #3a3566;border-radius:14px;max-width:420px;width:100%;padding:18px 18px 16px;box-shadow:0 10px 40px rgba(0,0,0,.5)}
.gnp-box h2{margin:0 0 6px;font-size:1.25rem}.gnp-box p{margin:6px 0;opacity:.9}
.gnp-box input{width:100%;box-sizing:border-box;font:inherit;font-size:1.05rem;padding:10px 12px;border-radius:10px;border:1px solid #4b4580;background:#0f0d1e;color:#fff;margin:6px 0}
.gnp-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.gnp-btn{font:inherit;font-weight:700;padding:10px 14px;border-radius:10px;border:none;cursor:pointer;background:#ffd54a;color:#1a1030;flex:1 1 auto}
.gnp-btn.alt{background:#2c2850;color:#eef;border:1px solid #4b4580}
.gnp-code{font:700 1.5rem/1.2 ui-monospace,monospace;letter-spacing:.08em;text-align:center;background:#0f0d1e;border:2px dashed #ffd54a;border-radius:10px;padding:12px;margin:10px 0;user-select:all}
.gnp-err{color:#ff8a8a;min-height:1.2em;font-size:.9rem}
.gnp-cos{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.gnp-cos button{font:inherit;font-size:.85rem;padding:6px 10px;border-radius:8px;border:1px solid #4b4580;background:#0f0d1e;color:#eef;cursor:pointer}
.gnp-cos button.on{border-color:#ffd54a;background:#3a3010}`;
    document.head.appendChild(st);
  }
  function modal(html) {
    css();
    const ov = document.createElement("div");
    ov.className = "gnp-ov";
    ov.innerHTML = '<div class="gnp-box" role="dialog" aria-modal="true">' + html + "</div>";
    document.body.appendChild(ov);
    return ov;
  }

  function bind(socket) {
    if (socket.__gnpBound) return;
    socket.__gnpBound = true;
    socket.on("profile:ok", ({ profile: p }) => { profile = p; flushWaiters(); window.dispatchEvent(new CustomEvent("gn:profile", { detail: p })); });
    socket.on("profile:created", ({ profile: p }) => { profile = p; window.dispatchEvent(new CustomEvent("gn:profile", { detail: p })); });
    socket.on("profile:loggedOut", () => { profile = null; window.dispatchEvent(new CustomEvent("gn:profile", { detail: null })); });
    socket.on("profile:status", ({ enabled: e }) => { enabled = e; });
    // after a reconnection the server forgot who we are: log in again silently
    socket.on("connect", () => { const c = saved(); if (c && profile) socket.emit("profile:login", { code: c }); });
  }
  function flushWaiters() { while (waiters.length) waiters.shift()(profile); }

  async function isEnabled() {
    if (enabled !== null) return enabled;
    try { enabled = !!(await (await fetch("/api/profiles/status")).json()).enabled; } catch (e) { enabled = false; }
    return enabled;
  }

  function auto(socket) {
    bind(socket);
    const c = saved();
    if (c) socket.emit("profile:login", { code: c });
    // The profile was created / changed in ANOTHER page of the site (e.g. the
    // side-game drawer): follow it here too.
    if (!socket.__gnpStorage) {
      socket.__gnpStorage = true;
      window.addEventListener("storage", (e) => {
        if (e.key !== KEY) return;
        if (e.newValue) socket.emit("profile:login", { code: e.newValue });
        else socket.emit("profile:logout");
      });
    }
  }

  // Login with a code; resolves true / false (and shows the error in `errEl`).
  function tryLogin(socket, code, errEl) {
    return new Promise((resolve) => {
      const ok = ({ profile: p }) => { off(); keep(code.toUpperCase()); profile = p; resolve(true); };
      const ko = ({ message }) => { off(); if (errEl) errEl.textContent = message; resolve(false); };
      const off = () => { socket.off("profile:ok", ok); socket.off("profile:error", ko); };
      socket.on("profile:ok", ok); socket.on("profile:error", ko);
      socket.emit("profile:login", { code });
    });
  }

  async function ensure(socket, opts) {
    opts = opts || {};
    bind(socket);
    if (profile) return profile;
    if (!(await isEnabled())) {
      const ov = modal('<h2>Profils pas encore activés</h2><p>Ce jeu garde ta progression dans un profil, mais le site n\'a pas encore de base de données.</p><div class="gnp-row"><button class="gnp-btn">OK</button></div>');
      ov.querySelector("button").onclick = () => ov.remove();
      return null;
    }
    const c = saved();
    if (c && (await tryLogin(socket, c))) return profile;
    return new Promise((resolve) => {
      const ov = modal(`<h2>${esc(opts.title || "Ton profil")}</h2>
        <p>${esc(opts.why || "Ta progression est gardée dans un profil : un pseudo + un code secret à noter.")}</p>
        <input id="gnp-pseudo" maxlength="16" placeholder="Ton pseudo" autocomplete="off">
        <div class="gnp-row"><button class="gnp-btn" id="gnp-new">Créer mon profil</button></div>
        <p style="margin-top:14px">Déjà un profil ? Tape ton code :</p>
        <input id="gnp-code" maxlength="16" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters">
        <div class="gnp-row"><button class="gnp-btn alt" id="gnp-login">Me connecter</button>${opts.cancel ? '<button class="gnp-btn alt" id="gnp-cancel">Plus tard</button>' : ""}</div>
        <div class="gnp-err" id="gnp-err"></div>`);
      const err = ov.querySelector("#gnp-err");
      const pseudo = ov.querySelector("#gnp-pseudo");
      if (opts.pseudo) pseudo.value = opts.pseudo;
      ov.querySelector("#gnp-login").onclick = async () => {
        if (await tryLogin(socket, ov.querySelector("#gnp-code").value, err)) { ov.remove(); resolve(profile); }
      };
      if (opts.cancel) ov.querySelector("#gnp-cancel").onclick = () => { ov.remove(); resolve(null); };
      ov.querySelector("#gnp-new").onclick = () => {
        const onCreated = ({ code, profile: p }) => { cleanup(); keep(code); profile = p; showCode(code, () => { ov.remove(); resolve(profile); }, ov); };
        const onErr = ({ message }) => { cleanup(); err.textContent = message; };
        const cleanup = () => { socket.off("profile:created", onCreated); socket.off("profile:error", onErr); };
        socket.on("profile:created", onCreated); socket.on("profile:error", onErr);
        socket.emit("profile:create", { pseudo: pseudo.value });
      };
    });
  }

  function showCode(code, done, ov) {
    ov.querySelector(".gnp-box").innerHTML = `<h2>Ton code secret</h2>
      <p>Note-le (photo, papier…). Il sert à retrouver ton profil sur un autre téléphone. Personne d'autre ne doit l'avoir.</p>
      <div class="gnp-code">${esc(code)}</div>
      <div class="gnp-row"><button class="gnp-btn alt" id="gnp-copy">Copier</button><button class="gnp-btn" id="gnp-done">C'est noté</button></div>`;
    ov.querySelector("#gnp-copy").onclick = (e) => { try { navigator.clipboard.writeText(code).then(() => { e.target.textContent = "Copié !"; }, () => {}); } catch (x) {} };
    ov.querySelector("#gnp-done").onclick = done;
  }

  // "Mon profil": code, cosmetics to equip, log out.
  function openManager(socket) {
    bind(socket);
    if (!profile) return ensure(socket);
    const cos = profile.cosmetics || { owned: [], equipped: {} };
    const kinds = { title: "Titres", color: "Couleurs du pseudo", frame: "Cadres d'avatar" };
    const blocks = Object.keys(kinds).map((k) => {
      const items = (cos.owned || []).filter((o) => o.kind === k);
      if (!items.length) return `<p><b>${kinds[k]}</b> : aucun pour l'instant.</p>`;
      const eq = (cos.equipped || {})[k];
      return `<p><b>${kinds[k]}</b></p><div class="gnp-cos">` +
        `<button data-k="${k}" data-id="" class="${eq ? "" : "on"}">Aucun</button>` +
        items.map((o) => `<button data-k="${k}" data-id="${esc(o.id)}" class="${eq === o.id ? "on" : ""}">${esc(o.label)}</button>`).join("") + "</div>";
    }).join("");
    const ov = modal(`<h2>${esc(profile.pseudo)}</h2>
      <p>Ton code : <span class="gnp-code" style="display:block;font-size:1.1rem">${esc(saved() || "—")}</span></p>
      ${blocks}
      <div class="gnp-row"><button class="gnp-btn alt" id="gnp-out">Me déconnecter</button><button class="gnp-btn" id="gnp-close">Fermer</button></div>`);
    ov.querySelectorAll(".gnp-cos button").forEach((b) => {
      b.onclick = () => { socket.emit("profile:equip", { kind: b.dataset.k, id: b.dataset.id || null }); ov.remove(); };
    });
    ov.querySelector("#gnp-close").onclick = () => ov.remove();
    ov.querySelector("#gnp-out").onclick = () => { keep(""); socket.emit("profile:logout"); ov.remove(); };
  }

  return { auto, ensure, openManager, current: () => profile, isEnabled };
})();
