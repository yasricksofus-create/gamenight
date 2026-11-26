// player.js -- Gacha MAX — Arène on the phone: log in, pick units / rows / tactic,
// "Prêt"; during the fight: my units' HP (and the "soutien" tap button); result.
(function () {
  const { esc, art, upgrade } = window.ARN;
  const socket = window.socket;
  const root = document.getElementById("game-root");
  root.style.alignItems = "stretch"; root.style.textAlign = "left";
  let Y = null;
  let pendingTaps = 0;
  const send = (type, payload) => socket.emit("game:action", { type, payload });

  socket.on("arene:you", (y) => { Y = y; render(); });
  socket.on("arene:hp", ({ mine, bonus }) => {
    if (!Y || Y.phase !== "battle") return;
    Y.mine = mine; Y.bonus = bonus;
    const box = document.getElementById("arn-mine");
    if (box) { box.innerHTML = mineHtml(); upgrade(box); }
    const b = document.getElementById("arn-pbonus"); if (b) b.textContent = "+" + Math.round(bonus * 100) + " %";
  });

  function mineHtml() {
    return (Y.mine || []).map((u) => `<div class="arn-unit ${u.alive ? "" : "ko"}" style="margin-bottom:6px">${art(u, 48, false, { mini: true })}<div style="flex:1"><b>${esc(u.name)}</b>
      <div class="arn-bar"><i style="width:${Math.max(0, Math.round((u.hp / u.maxHp) * 100))}%"></i></div><span class="arn-mut" style="font-size:.8rem">${u.hp} / ${u.maxHp}</span></div></div>`).join("");
  }

  function render() {
    if (!Y) return;
    if (Y.phase === "setup") root.innerHTML = setupView();
    else if (Y.phase === "battle") root.innerHTML = battleView();
    else root.innerHTML = resultView();
    upgrade(root);
    bind();
  }

  function setupView() {
    if (!Y.profilesOn) return `<div class="arn"><div class="arn-card"><h3>Profils pas encore activés</h3><p class="arn-mut">Ce site n'a pas de base de données : impossible d'amener tes héros. (Le host peut ajouter des bots pour tester.)</p></div></div>`;
    if (!Y.profile) return `<div class="arn"><div class="arn-card"><h3>Connecte ton profil</h3><p class="arn-mut">Tes héros de Gacha MAX sont dans ton profil.</p><button class="arn-btn gold" id="arn-login">Me connecter / créer un profil</button></div></div>`;
    if (Y.loading) return `<div class="arn"><div class="arn-card"><p>Chargement de tes héros…</p></div></div>`;
    if (Y.role === "spectator") return `<div class="arn"><div class="arn-card"><h3>Tu regardes ce combat</h3><p class="arn-mut">Ce mode n'a de la place que pour ${Y.mode === "pvp1" ? "2" : "4"} combattants.</p></div></div>`;
    if (Y.role === "support") return `<div class="arn"><div class="arn-card"><h3>Tu es en soutien</h3><p class="arn-mut">Le terrain est plein (12 unités). Pendant le combat, tape sur ton écran pour donner un bonus de dégâts à tout le groupe !</p></div></div>`;
    if (!Y.units.length) return `<div class="arn"><div class="arn-card"><h3>Aucun héros</h3><p class="arn-mut">Ouvre Gacha MAX (bouton en bas de l'écran) pour créer ton premier héros, puis reviens.</p><button class="arn-btn alt" id="arn-reload">J'ai créé un héros</button></div></div>`;
    const full = Y.pick.length >= Y.max;
    return `<div class="arn">
      <div class="arn-card"><h3>${Y.mode === "raid" ? "Raid : " + esc(Y.boss || "") : Y.mode === "pvp1" ? "Duel" : "2 contre 2"}${Y.side != null && Y.mode !== "raid" ? ` — camp ${Y.side === 0 ? "bleu" : "rouge"}` : ""}</h3>
        <p class="arn-mut">Choisis jusqu'à <b>${Y.max}</b> unité(s) (${Y.pick.length}/${Y.max}). Devant : elles prennent les coups. Derrière : protégées tant que quelqu'un tient la première ligne (les arcs et la magie touchent quand même).</p>
        ${Y.units.map((u) => {
          const on = Y.pick.includes(u.id);
          const row = Y.rows[u.id] || "front";
          return `<div class="arn-unit" style="margin-bottom:6px;${on ? "border-color:var(--gold)" : ""}">${art(u, 48, false, { mini: true })}<div style="flex:1;min-width:0"><b>${esc(u.name)}</b><br><span class="arn-mut" style="font-size:.8rem">${esc(u.className)} · ${u.kind === "gacha" ? "★".repeat(u.rarity || 0) : "Niv. " + u.level} · ${u.hp} PV · ${esc(u.weaponName)}</span></div>
            <div style="display:flex;flex-direction:column;gap:4px"><button class="arn-btn ${on ? "gold" : "alt"}" data-pick="${esc(u.id)}" ${!on && full ? "disabled" : ""}>${on ? "✓" : "+"}</button>
            ${on ? `<button class="arn-btn alt" data-row="${esc(u.id)}" style="font-size:.75rem;padding:6px 8px">${row === "back" ? "Derrière" : "Devant"}</button>` : ""}</div></div>`;
        }).join("")}</div>
      <div class="arn-card"><h3>Tactique</h3><div class="arn-row">${Object.entries(Y.tactics).map(([id, l]) => `<button class="arn-btn ${Y.tactic === id ? "gold" : "alt"}" data-tactic="${id}">${esc(l)}</button>`).join("")}</div></div>
      <button class="arn-btn ${Y.ready ? "alt" : "gold"}" id="arn-ready" style="width:100%;font-size:1.15rem;padding:14px" ${Y.pick.length ? "" : "disabled"}>${Y.ready ? "✓ Prêt (annuler)" : "Je suis prêt"}</button></div>`;
  }
  function battleView() {
    const support = Y.mode === "raid";
    return `<div class="arn"><div class="arn-card"><h3>Combat en cours !</h3><p class="arn-mut">Regarde l'écran principal.</p><div id="arn-mine">${mineHtml()}</div></div>
      ${support ? `<div class="arn-card"><p>Bonus du groupe : <b id="arn-pbonus">+${Math.round((Y.bonus || 0) * 100)} %</b>${Y.role === "support" ? "" : " (les joueurs en soutien comptent plus)"}</p>
      <button id="arn-cheer" class="arn-btn gold" style="width:100%;font-size:1.4rem;padding:22px;touch-action:manipulation">📣 Encourager !</button></div>` : ""}</div>`;
  }
  function resultView() {
    const r = Y.result;
    return `<div class="arn"><div class="arn-card" style="text-align:center"><h2>${esc(Y.winnerText || "")}</h2>
      ${r ? (r.rewards.length ? `<p>Tu gagnes : <b>${esc(r.rewards.join(" · "))}</b></p><p class="arn-mut">C'est déjà dans ton profil (Gacha MAX).</p>` : `<p class="arn-mut">${r.win ? "" : "Pas de récompense cette fois."}</p>`) : ""}</div></div>`;
  }

  function bind() {
    const $ = (s) => root.querySelector(s);
    const lg = $("#arn-login"); if (lg) lg.onclick = () => window.GNProfile && GNProfile.ensure(socket);
    const rl = $("#arn-reload"); if (rl) rl.onclick = () => send("reload");
    root.querySelectorAll("[data-pick]").forEach((b) => { b.onclick = () => {
      const id = b.dataset.pick;
      const ids = Y.pick.includes(id) ? Y.pick.filter((x) => x !== id) : Y.pick.concat([id]);
      send("pick", { ids });
    }; });
    root.querySelectorAll("[data-row]").forEach((b) => { b.onclick = () => send("row", { id: b.dataset.row, row: (Y.rows[b.dataset.row] || "front") === "front" ? "back" : "front" }); });
    root.querySelectorAll("[data-tactic]").forEach((b) => { b.onclick = () => send("tactic", { tactic: b.dataset.tactic }); });
    const rd = $("#arn-ready"); if (rd) rd.onclick = () => send("ready", { ready: !Y.ready });
    const ch = $("#arn-cheer"); if (ch) ch.addEventListener("pointerdown", (e) => { e.preventDefault(); pendingTaps++; });
  }
  setInterval(() => { if (pendingTaps > 0) { const n = Math.min(10, pendingTaps); pendingTaps -= n; send("support", { n }); } }, 400);
})();
