// host.js -- Gacha MAX — Arène on the TV: setup (mode, boss, players), the animated
// fight (one action at a time, sent by the server), and the result.
(function () {
  const { esc, art, upgrade, play } = window.ARN;
  const socket = window.socket;
  const root = document.getElementById("game-root");
  // the TV uses the whole width (the default game area is phone-sized)
  root.style.maxWidth = "1200px"; root.style.alignItems = "stretch"; root.style.textAlign = "left";
  let S = null;            // host view from the server
  let units = {};          // uid -> unit (live during the battle)
  let lastBattle = null;
  const send = (type, payload) => socket.emit("game:action", { type, payload });

  socket.on("arene:state", (s) => {
    S = s;
    if (s.battle) { lastBattle = s.battle; s.battle.units.forEach((u) => { units[u.uid] = u; }); }
    render();
    tvMusic();
  });
  // music on the TV: boss theme while a battle with a boss runs, battle theme for PvP, calm theme otherwise
  function tvMusic() {
    if (!window.GMSfx) return setTimeout(tvMusic, 500);
    const b = S && S.battle;
    GMSfx.music(b && !b.over ? (b.units.some((u) => u.boss) ? "music-boss" : "music-pvp") : "music-menu"); // PvP: its own theme
  }
  socket.on("arene:events", ({ events, battle }) => {
    lastBattle = battle;
    battle.units.forEach((u) => { units[u.uid] = u; });
    if (!HB || !document.getElementById("arn-tvfield")) { root.innerHTML = battleView(); mountBattle(battle); bind(); }
    HB.push(events, battle);
    HB.turn(battle.await ? battle.await.uid : null);
    const bo = document.getElementById("arn-bonus"); if (bo) bo.textContent = "+" + Math.round(battle.bonus[0] * 100) + " %";
    const tw = document.getElementById("arn-tvwho");
    if (tw) { const a = battle.await, u = a && units[a.uid]; tw.textContent = a ? `Au tour de ${u ? u.name : "?"}${u && u.ownerName ? " (" + u.ownerName + ")" : ""} : le joueur choisit sur son téléphone…` : ""; }
  });
  let HB = null; // the battle drawing (common.js ARN.battle), shared with the phones
  function mountBattle(b) { HB = ARN.battle(document.getElementById("arn-tvfield"), { mySide: 0 }); if (b) { HB.set(b); HB.turn(b.await ? b.await.uid : null); } }

  // ---------- views ----------
  // a raid boss's elements: what it hits with, its weakness per phase, what it resists, its shield
  const ELN = { phys: "Physique", mag: "Magie", feu: "Feu", glace: "Glace", foudre: "Foudre", poison: "Poison", sacre: "Sacré", ombre: "Ombre" };
  const ELC = { phys: "#fff", mag: "#c9a8ff", feu: "#ff7a2f", glace: "#7fe0ff", foudre: "#ffe14a", poison: "#8de04f", sacre: "#fff3b0", ombre: "#b06bff" };
  const elt = (e) => `<b style="color:${ELC[e] || "#fff"}">${ELN[e] || e}</b>`;
  function bossEls(b) {
    if (!b.weakEl || !b.weakEl.length) return "";
    return `<br><span class="arn-mut" style="font-weight:400;font-size:.8rem">${b.el ? "Frappe : " + elt(b.el) + " · " : ""}Faible : ${b.weakEl.map((e, i) => "P" + (i + 1) + " " + elt(e)).join(", ")}${b.resistEl.length ? " · Résiste : " + b.resistEl.map(elt).join(", ") : ""}${b.shieldEl ? " · Bouclier : " + elt(b.shieldEl) : ""}</span>`;
  }
  function render() {
    if (!S) return;
    // let the last blows of the fight play before showing the result
    if (S.phase === "result" && HB && HB.busy()) { setTimeout(render, 400); return; }
    if (S.phase === "battle" && HB && document.getElementById("arn-tvfield")) return; // the drawing lives on
    if (S.phase === "setup") { HB = null; root.innerHTML = setupView(); }
    else if (S.phase === "battle") { root.innerHTML = battleView(); mountBattle(lastBattle || S.battle); }
    else { HB = null; root.innerHTML = resultView(); }
    upgrade(root); // animated sprites, when a sheet exists
    bind();
  }

  function setupView() {
    const modes = [["raid", "⚔️ Raid de boss"], ["pvp1", "🤺 Duel 1 contre 1"], ["pvp2", "👥 2 contre 2"]];
    const players = S.players.map((p) => {
      const status = !S.profilesOn ? "profils désactivés"
        : p.isBot ? "bot (équipe prêtée)"
        : !p.profile ? "pas connecté à un profil"
        : p.loading ? "chargement…"
        : p.noSave || !p.unitCount ? "aucun héros (Gacha MAX)"
        : `${p.picked}/${p.max} unité(s)`;
      const role = p.role === "support" ? " · <b style='color:var(--gold)'>soutien</b>" : p.role === "spectator" ? " · regarde" : "";
      const side = S.mode !== "raid" && p.role === "fighter" ? ` · camp <b>${p.side === 0 ? "bleu" : "rouge"}</b>` : "";
      const teamBtn = S.mode === "pvp2" && p.role === "fighter" ? `<button class="arn-btn alt" data-team="${esc(p.id)}">Changer de camp</button>` : "";
      const duelBtn = S.mode === "pvp1" ? `<button class="arn-btn alt" data-duel="${esc(p.id)}">Duel</button>` : "";
      return `<div class="arn-unit" style="margin-bottom:6px;justify-content:space-between">
        <span><b>${esc(p.name)}</b>${p.profile && p.profile !== p.name ? ` <span class="arn-mut">(${esc(p.profile)})</span>` : ""} — <span class="arn-mut">${esc(status)}</span>${role}${side}</span>
        <span class="arn-row">${p.units.map((u) => art(u, 28)).join("")}${p.ready ? "<b style='color:var(--ok)'>✓ prêt</b>" : ""}${teamBtn}${duelBtn}</span></div>`;
    }).join("") || '<p class="arn-mut">Personne pour l\'instant.</p>';
    const bosses = S.mode === "raid" ? `<div class="arn-card"><h3>Boss</h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">${S.bosses.map((b) =>
      `<button class="arn-btn alt arn-bossc ${S.bossId === b.id ? "on" : ""}" data-boss="${b.id}" style="text-align:left">
        <span class="arn-row">${art(b, 44, true)}<span><b>${esc(b.name)}</b> <span class="arn-mut">(${"★".repeat(b.level)})</span><br><span class="arn-mut" style="font-weight:400">${esc(b.desc)}</span>${bossEls(b)}</span></span></button>`).join("")}</div></div>` : "";
    const eq = S.mode !== "raid" ? `<div class="arn-card"><label class="arn-row"><input type="checkbox" id="arn-eq" ${S.equalize ? "checked" : ""}> <b>Niveaux égalisés</b> <span class="arn-mut">(tout le monde au même niveau, armes en fer : la stratégie compte plus que le temps de jeu)</span></label></div>` : "";
    return `<div class="arn">
      <div class="arn-card"><h2>Gacha MAX — Arène</h2><div class="arn-row">${modes.map(([id, l]) => `<button class="arn-btn ${S.mode === id ? "gold" : "alt"}" data-mode="${id}">${l}</button>`).join("")}</div>
      <p class="arn-mut">${S.mode === "raid" ? "Tout le monde contre le boss. 12 unités maximum : de 1 à 4 joueurs, 3 unités chacun ; 5-6 joueurs : 2 ; 7 à 12 : 1. Au-delà, les joueurs en plus tapent sur leur téléphone pour aider le groupe." : "Chaque joueur choisit 3 unités. Le combat se joue tour par tour : chacun choisit les actions de ses héros sur son téléphone."}</p></div>
      ${bosses}${eq}
      <div class="arn-card"><h3>Joueurs</h3><p class="arn-mut">Sur leur téléphone : se connecter à son profil, choisir ses unités, leur rang (devant / derrière) et une tactique. Le premier joueur peut aussi tout lancer depuis son téléphone.</p>${players}</div>
      <button class="arn-btn gold" id="arn-start" style="font-size:1.2rem;padding:14px 26px">▶ Lancer le combat</button></div>`;
  }

  function battleView() {
    const isRaid = S && S.mode === "raid";
    return `<div class="arn" style="padding-top:44px">
      <div class="arn-row" style="justify-content:space-between;margin-bottom:8px;padding-right:150px"><span class="arn-mut" id="arn-tvwho"></span>
      ${isRaid ? `<span>Bonus du soutien : <b id="arn-bonus">+0 %</b></span>` : ""}</div>
      <div id="arn-tvfield"></div>
      <p class="arn-mut" style="margin-top:8px">Tour par tour : chaque joueur choisit les actions de ses héros sur son téléphone (ou l'IA joue après 25 s). Cet écran est facultatif.</p></div>`;
  }
  function resultView() {
    const r = S.result || {};
    const lines = S.players.filter((p) => r.perPlayer && r.perPlayer[p.id]).map((p) => {
      const pp = r.perPlayer[p.id];
      return `<div class="arn-unit" style="margin-bottom:6px"><b>${esc(p.name)}</b> <span class="arn-mut">${pp.rewards.length ? esc(pp.rewards.join(" · ")) : pp.win ? "" : "pas de récompense"}</span></div>`;
    }).join("");
    return `<div class="arn"><div class="arn-card" style="text-align:center"><h2 style="font-size:2rem">${r.win || r.mode !== "raid" ? "🏆" : "💀"} ${esc(r.text || "")}</h2></div>
      <div class="arn-card"><h3>Récompenses (ajoutées aux profils)</h3>${lines || '<p class="arn-mut">Aucune.</p>'}</div>
      <button class="arn-btn gold" id="arn-again">↻ Nouveau combat</button></div>`;
  }

  function bind() {
    root.querySelectorAll("[data-mode]").forEach((b) => { b.onclick = () => send("mode", { mode: b.dataset.mode }); });
    root.querySelectorAll("[data-boss]").forEach((b) => { b.onclick = () => send("boss", { id: b.dataset.boss }); });
    root.querySelectorAll("[data-team]").forEach((b) => { b.onclick = () => send("team", { seatId: b.dataset.team }); });
    let duel = [];
    root.querySelectorAll("[data-duel]").forEach((b) => { b.onclick = () => { duel = duel.filter((x) => x !== b.dataset.duel).concat([b.dataset.duel]).slice(-2); b.classList.add("on"); if (duel.length === 2) send("duel", { ids: duel }); }; });
    const eq = root.querySelector("#arn-eq"); if (eq) eq.onchange = () => send("equalize", { on: eq.checked });
    const st = root.querySelector("#arn-start"); if (st) st.onclick = () => send("start");
    const ag = root.querySelector("#arn-again"); if (ag) ag.onclick = () => send("again");
  }

})();