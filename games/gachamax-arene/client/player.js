// player.js -- Gacha MAX — Arène on the phone.
// Setup: log in, pick units / rows / tactic, "Prêt" (the chef also picks the mode, the boss, and starts).
// Battle (v2, déc. 2026): the WHOLE fight on my phone, in landscape, played turn by turn like
// Summoners War: when one of my heroes must act, I pick a skill (or the attack) then tap a
// glowing target. 25 s max, then the AI plays for me. "Auto" lets the AI play all my turns.
(function () {
  const { esc, art, upgrade } = window.ARN;
  const socket = window.socket;
  const root = document.getElementById("game-root");
  root.style.alignItems = "stretch"; root.style.textAlign = "left";
  let Y = null;            // my view from the server
  let B = null;            // the battle drawing (common.js)
  let W = null;            // MY hero waiting for a choice (server "await")
  let pick = null;         // chosen action: null = attack, or a skill index
  let pendingTaps = 0, portraitOk = false;
  const send = (type, payload) => socket.emit("game:action", { type, payload });

  socket.on("arene:you", (y) => { Y = y; render(); });
  socket.on("arene:events", ({ events, battle }) => {
    if (!Y) return;
    Y.battle = battle;
    if (Y.phase !== "battle") Y.phase = "battle";
    ensureBattle();
    B.push(events, battle);
    setAwait(battle.await);
  });

  // ---------- setup / result (portrait) ----------
  function render() {
    if (!Y) return;
    document.body.classList.toggle("arn-fight", Y.phase === "battle");
    if (Y.phase === "battle") { renderBattle(); return; }
    B = null; W = null;
    root.innerHTML = Y.phase === "setup" ? setupView() : resultView();
    upgrade(root);
    bindSetup();
  }
  function leaderCard() {
    if (!Y.leader) return "";
    const modes = [["raid", "⚔️ Raid"], ["pvp1", "🤺 Duel"], ["pvp2", "👥 2 contre 2"]];
    return `<div class="arn-card"><h3>Tu es le chef de la partie</h3><p class="arn-mut">Pas besoin d'écran partagé : chacun voit le combat sur son téléphone.</p>
      <div class="arn-row">${modes.map(([id, l]) => `<button class="arn-btn ${Y.mode === id ? "gold" : "alt"}" data-mode="${id}">${l}</button>`).join("")}</div>
      ${Y.mode === "raid" ? `<div class="arn-row" style="margin-top:8px">${Y.bosses.map((b) => `<button class="arn-btn ${Y.bossId === b.id ? "gold" : "alt"}" data-boss="${esc(b.id)}">${esc(b.name)} ${"★".repeat(b.level)}</button>`).join("")}</div>`
        : `<label class="arn-row" style="margin-top:8px"><input type="checkbox" id="arn-eq" ${Y.equalize ? "checked" : ""}> Niveaux égalisés</label>`}
      <p class="arn-mut" style="margin-top:8px">${Y.players.map((p) => `${esc(p.name)} ${p.ready ? "✓" : "…"}${Y.mode !== "raid" && p.role === "fighter" ? " (" + (p.side === 0 ? "bleu" : "rouge") + ")" : ""}`).join(" · ")}</p>
      <button class="arn-btn gold" id="arn-start" ${Y.canStart ? "disabled" : ""}>▶ Lancer le combat</button>${Y.canStart ? `<span class="arn-mut"> ${esc(Y.canStart)}</span>` : ""}</div>`;
  }
  function setupView() {
    if (!Y.profilesOn) return `<div class="arn"><div class="arn-card"><h3>Profils pas encore activés</h3><p class="arn-mut">Ce site n'a pas de base de données : impossible d'amener tes héros. (Le host peut ajouter des bots pour tester.)</p></div></div>`;
    if (!Y.profile) return `<div class="arn"><div class="arn-card"><h3>Connecte ton profil</h3><p class="arn-mut">Tes héros de Gacha MAX sont dans ton profil.</p><button class="arn-btn gold" id="arn-login">Me connecter / créer un profil</button></div></div>`;
    if (Y.loading) return `<div class="arn"><div class="arn-card"><p>Chargement de tes héros…</p></div></div>`;
    if (Y.role === "spectator") return `<div class="arn">${leaderCard()}<div class="arn-card"><h3>Tu regardes ce combat</h3><p class="arn-mut">Ce mode n'a de la place que pour ${Y.mode === "pvp1" ? "2" : "4"} combattants. Tu verras le combat sur ton téléphone.</p></div></div>`;
    if (Y.role === "support") return `<div class="arn">${leaderCard()}<div class="arn-card"><h3>Tu es en soutien</h3><p class="arn-mut">Le terrain est plein (12 unités). Pendant le combat, tape sur « Encourager » pour donner un bonus de dégâts à tout le groupe !</p></div></div>`;
    if (!Y.units.length) return `<div class="arn">${leaderCard()}<div class="arn-card"><h3>Aucun héros</h3><p class="arn-mut">Ouvre Gacha MAX (bouton en bas de l'écran) pour créer ton premier héros, puis reviens.</p><button class="arn-btn alt" id="arn-reload">J'ai créé un héros</button></div></div>`;
    const full = Y.pick.length >= Y.max;
    return `<div class="arn">${leaderCard()}
      <div class="arn-card"><h3>${Y.mode === "raid" ? "Raid : " + esc(Y.boss || "") : Y.mode === "pvp1" ? "Duel" : "2 contre 2"}${Y.side != null && Y.mode !== "raid" ? ` — camp ${Y.side === 0 ? "bleu" : "rouge"}` : ""}</h3>
        <p class="arn-mut">Choisis jusqu'à <b>${Y.max}</b> unité(s) (${Y.pick.length}/${Y.max}). Devant : elles prennent les coups. Derrière : protégées tant que quelqu'un tient la première ligne. En combat, <b>tu choisis l'action de chacune à son tour</b>.</p>
        ${Y.units.map((u) => {
          const on = Y.pick.includes(u.id), row = Y.rows[u.id] || "front";
          return `<div class="arn-unit" style="margin-bottom:6px;${on ? "border-color:var(--gold)" : ""}">${art(u, 48, false, { mini: true })}<div style="flex:1;min-width:0"><b>${esc(u.name)}</b><br><span class="arn-mut" style="font-size:.8rem">${esc(u.className)} · ${u.kind === "gacha" ? esc(u.rarityName || "") : "Niv. " + u.level} · ${u.hp} PV · ${esc(u.weaponName)}</span></div>
            <div style="display:flex;flex-direction:column;gap:4px"><button class="arn-btn ${on ? "gold" : "alt"}" data-pick="${esc(u.id)}" ${!on && full ? "disabled" : ""}>${on ? "✓" : "+"}</button>
            ${on ? `<button class="arn-btn alt" data-row="${esc(u.id)}" style="font-size:.75rem;padding:6px 8px">${row === "back" ? "Derrière" : "Devant"}</button>` : ""}</div></div>`;
        }).join("")}</div>
      <div class="arn-card"><h3>Tactique (quand l'IA joue pour toi)</h3><div class="arn-row">${Object.entries(Y.tactics).map(([id, l]) => `<button class="arn-btn ${Y.tactic === id ? "gold" : "alt"}" data-tactic="${id}">${esc(l)}</button>`).join("")}</div></div>
      <button class="arn-btn ${Y.ready ? "alt" : "gold"}" id="arn-ready" style="width:100%;font-size:1.15rem;padding:14px" ${Y.pick.length ? "" : "disabled"}>${Y.ready ? "✓ Prêt (annuler)" : "Je suis prêt"}</button></div>`;
  }
  function resultView() {
    const r = Y.result;
    return `<div class="arn"><div class="arn-card" style="text-align:center"><h2>${esc(Y.winnerText || "")}</h2>
      ${r ? (r.rewards.length ? `<p>Tu gagnes : <b>${esc(r.rewards.join(" · "))}</b></p><p class="arn-mut">C'est déjà dans ton profil (Gacha MAX).</p>` : `<p class="arn-mut">${r.win ? "" : "Pas de récompense cette fois."}</p>`) : ""}
      ${Y.leader ? `<button class="arn-btn gold" id="arn-again">↻ Nouveau combat</button>` : ""}</div></div>`;
  }
  function bindSetup() {
    const $ = (s) => root.querySelector(s);
    const lg = $("#arn-login"); if (lg) lg.onclick = () => window.GNProfile && GNProfile.ensure(socket);
    const rl = $("#arn-reload"); if (rl) rl.onclick = () => send("reload");
    root.querySelectorAll("[data-pick]").forEach((b) => { b.onclick = () => { const id = b.dataset.pick; send("pick", { ids: Y.pick.includes(id) ? Y.pick.filter((x) => x !== id) : Y.pick.concat([id]) }); }; });
    root.querySelectorAll("[data-row]").forEach((b) => { b.onclick = () => send("row", { id: b.dataset.row, row: (Y.rows[b.dataset.row] || "front") === "front" ? "back" : "front" }); });
    root.querySelectorAll("[data-tactic]").forEach((b) => { b.onclick = () => send("tactic", { tactic: b.dataset.tactic }); });
    root.querySelectorAll("[data-mode]").forEach((b) => { b.onclick = () => send("mode", { mode: b.dataset.mode }); });
    root.querySelectorAll("[data-boss]").forEach((b) => { b.onclick = () => send("boss", { id: b.dataset.boss }); });
    const eq = $("#arn-eq"); if (eq) eq.onchange = () => send("equalize", { on: eq.checked });
    const st = $("#arn-start"); if (st) st.onclick = () => send("start");
    const ag = $("#arn-again"); if (ag) ag.onclick = () => send("again");
    const rd = $("#arn-ready"); if (rd) rd.onclick = () => send("ready", { ready: !Y.ready });
  }

  // ---------- battle (landscape, full screen) ----------
  const mySide = () => (Y.side != null ? Y.side : 0);
  function renderBattle() {
    if (B && document.getElementById("arn-play")) { syncBar(); return; }
    root.innerHTML = `<div class="arn" id="arn-play">
      <div id="arn-pfield"></div>
      <div id="arn-pbar"></div>
      <div id="arn-turn" class="arn-turnov" hidden><div><b>📱 ↻</b><p>Tourne ton téléphone<br>(format paysage)</p><button class="arn-btn alt" id="arn-portrait">Rester comme ça</button></div></div></div>`;
    B = ARN.battle(document.getElementById("arn-pfield"), { mySide: mySide(), compact: true });
    if (Y.battle) { B.set(Y.battle); setAwait(Y.battle.await); }
    const po = document.getElementById("arn-portrait"); if (po) po.onclick = () => { portraitOk = true; orient(); tryLandscape(); };
    orient(); syncBar();
  }
  function ensureBattle() { if (!B || !document.getElementById("arn-play")) { document.body.classList.add("arn-fight"); B = null; renderBattle(); } }
  // landscape: an overlay asks for it in portrait; when the browser allows, full screen + lock
  function orient() { const t = document.getElementById("arn-turn"); if (t) t.hidden = portraitOk || window.innerWidth >= window.innerHeight; }
  function tryLandscape() {
    try { const d = document.documentElement; const p = d.requestFullscreen ? d.requestFullscreen() : null;
      if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {})).catch(() => {}); } catch (e) {}
  }
  window.addEventListener("resize", orient);
  window.addEventListener("orientationchange", () => setTimeout(orient, 200));

  function setAwait(w) {
    const mine = w && w.owner === Y.me && !Y.auto;
    if (!mine) { W = null; if (B) { B.aim(null); B.turn(w ? w.uid : null); } syncBar(w || null); return; }
    if (!W || W.uid !== w.uid) pick = null; // a new turn: the attack is selected
    W = w;
    B.turn(w.uid);
    aimNow();
    syncBar(w);
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
  }
  // the units that can be tapped for the chosen action
  function aimNow() {
    if (!W || !B) return;
    let list;
    if (pick == null) list = W.healer ? W.allies.concat(W.targets) : W.targets;
    else { const sk = W.skills.find((x) => x.i === pick); list = sk && sk.aim ? sk.targets : null; }
    B.aim(list, (uid) => act(uid));
  }
  function act(target) {
    if (!W) return;
    send("act", { skill: pick, target: target || null });
    const was = W; W = null; B.aim(null); syncBar(was ? Object.assign({}, was, { sent: true }) : null);
  }
  let timerI = null;
  function syncBar(w) {
    const bar = document.getElementById("arn-pbar"); if (!bar) return;
    if (w === undefined) w = (Y.battle && Y.battle.await) || null;
    clearInterval(timerI);
    const cheer = Y.mode === "raid" ? `<button class="arn-btn gold arn-cheer" id="arn-cheer" aria-label="Encourager">📣</button>` : "";
    const auto = Y.role === "fighter" ? `<button class="arn-btn ${Y.auto ? "gold" : "alt"}" id="arn-auto">${Y.auto ? "Auto ✓" : "Auto"}</button>` : "";
    if (W) {
      const sel = pick == null ? null : W.skills.find((x) => x.i === pick);
      const help = sel ? (sel.aim ? "Touche une cible qui brille." : "Touche « Lancer ».") : W.healer ? "Touche un allié à soigner (ou un ennemi)." : "Touche une cible qui brille.";
      bar.innerHTML = `<div class="arn-pb-l"><b>À toi : ${esc(W.name)}</b> <span class="arn-mut" id="arn-timer"></span><br><small class="arn-mut">${esc(sel ? sel.text : help)}</small></div>
        <div class="arn-pb-a"><button class="arn-btn ${pick == null ? "gold" : "alt"}" data-act="atk">${W.healer ? "✚ Soin / Attaque" : "⚔ Attaque"}</button>
        ${W.skills.map((k) => `<button class="arn-btn ${pick === k.i ? "gold" : "alt"}" data-act="${k.i}" ${k.cd > 0 ? "disabled" : ""}>${k.icon ? `<img src="/games/gachamax/ui/${esc(k.icon)}" alt="" class="arn-ski">` : ""}${esc(k.name)}${k.cd > 0 ? ` <small>(${k.cd})</small>` : ""}</button>`).join("")}
        ${sel && !sel.aim ? `<button class="arn-btn gold" id="arn-cast">Lancer !</button>` : ""}${auto}</div>`;
      bar.querySelectorAll("[data-act]").forEach((b) => { b.onclick = () => { pick = b.dataset.act === "atk" ? null : +b.dataset.act; aimNow(); syncBar(W); }; });
      const c = bar.querySelector("#arn-cast"); if (c) c.onclick = () => act(null);
      const tEl = bar.querySelector("#arn-timer");
      const tick = () => { if (!W || !W.until || !tEl) return; tEl.textContent = Math.max(0, Math.ceil((W.until - Date.now()) / 1000)) + " s"; };
      tick(); timerI = setInterval(tick, 500);
    } else {
      const who = w && B && B.units()[w.uid];
      const line = !w ? `<span class="arn-mut">Le combat continue…</span>`
        : w.sent ? `<b>${esc(w.name)}</b> : c'est parti !`
        : `Au tour de <b>${esc(who ? who.name : "?")}</b>${who && who.ownerName ? ` <span class="arn-mut">(${esc(who.ownerName)})</span>` : ""}…`;
      bar.innerHTML = `<div class="arn-pb-l">${line}<br><small class="arn-mut">${Y.role === "fighter" ? (Y.auto ? "Auto : l'IA joue tes héros." : "Quand un de tes héros doit agir, ses compétences apparaissent ici.") : "Tu regardes le combat."}${Y.mode === "raid" ? ` Bonus du groupe : +${Math.round(((Y.battle && Y.battle.bonus && Y.battle.bonus[0]) || 0) * 100)} %` : ""}</small></div><div class="arn-pb-a">${cheer}${auto}</div>`;
    }
    const au = bar.querySelector("#arn-auto"); if (au) au.onclick = () => { Y.auto = !Y.auto; send("auto", { on: Y.auto }); if (Y.auto) { W = null; if (B) B.aim(null); } syncBar(); };
    const ch = bar.querySelector("#arn-cheer"); if (ch) ch.addEventListener("pointerdown", (e) => { e.preventDefault(); pendingTaps++; });
  }
  setInterval(() => { if (pendingTaps > 0) { const n = Math.min(10, pendingTaps); pendingTaps -= n; send("support", { n }); } }, 400);

  if (!document.getElementById("arn-pcss")) {
    const st = document.createElement("style"); st.id = "arn-pcss";
    st.textContent = `
body.arn-fight #game-root{position:fixed;inset:0;z-index:50;max-width:none!important;margin:0;padding:0;background:#07060f}
body.arn-fight .sd-fab,body.arn-fight .gn-fb-btn{display:none!important}
body.arn-fight .leave-btn{z-index:60;opacity:.55;top:4px;left:50%;right:auto;bottom:auto;transform:translateX(-50%) scale(.75);transform-origin:top center}
body.arn-fight .arn-mid{padding-top:30px}
#arn-play{position:absolute;inset:0;display:flex;flex-direction:column;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
#arn-pfield{flex:1 1 auto;min-height:0;display:flex}
#arn-pfield>.arn-field{flex:1}
#arn-pbar{flex:0 0 auto;display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 8px;background:#14121f;border-top:2px solid #6b4a1f;min-height:64px}
.arn-pb-l{min-width:0;flex:1 1 30%;font-size:.55rem;line-height:1.6}
.arn-pb-l small{font-size:.45rem}
.arn-pb-a{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;flex:2 1 60%}
.arn-pb-a .arn-btn{font-size:.5rem;min-height:30px;padding:0 6px;display:inline-flex;align-items:center;gap:4px}
.arn-ski{width:18px;height:18px;image-rendering:pixelated}
.arn-cheer{font-size:.9rem!important;min-width:56px;touch-action:manipulation}
.arn-turnov{position:absolute;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(7,6,15,.94);text-align:center}
.arn-turnov b{font-size:2rem;display:block;margin-bottom:12px}
.arn-turnov[hidden]{display:none}
@media (max-height:420px){#arn-pbar{min-height:54px;padding:4px 8px}}`;
    document.head.appendChild(st);
  }
})();
