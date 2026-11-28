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
  // the sound of one battle event (lib/sfx.js; nothing plays before the first click on the TV)
  const HIT = { sword: "hit-sword", dagger: "hit-sword", lance: "hit-lance", axe: "hit-axe", bow: "hit-bow", tome: "hit-magic", staff: "hit-magic", dark: "hit-magic" };
  function tvSound(e) {
    if (!window.GMSfx) return;
    const p = (n, o) => GMSfx.play(n, o);
    const u = (id) => units[id] || {};
    if (e.t === "attack") {
      if (e.chain) return p("el-foudre", { vol: 0.6 });
      if (e.thorns) return;
      if (!e.hit) return p("miss", { vol: 0.6 });
      if (e.crit) p("crit", { vol: 0.9 });
      if (e.el && e.el !== "phys" && e.el !== "mag") return p("el-" + e.el, { vol: 0.8 });
      const a = u(e.a);
      return p(a.cls === "monster" || a.boss ? "hit-monster" : HIT[a.weaponType] || "hit-sword", { vol: 0.8 });
    }
    if (e.t === "heal" && !e.leech) return p("heal", { vol: 0.7 });
    if (e.t === "ko") return p(u(e.u).side === 0 ? "ko-hero" : "ko-monster");
    if (e.t === "skill") return p(e.sid ? "sk-" + e.sid : "skill", { vol: 0.85, fallback: "skill" });
    // the start of a PvP fight (no boss): gong and crowd
    if (e.t === "round" && e.n === 1 && !Object.values(units).some((x) => x.boss)) return p("pvp-start", { exact: true });
    if (e.t === "combo") return p("combo");
    if (e.t === "phase") return p("boss-phase", { exact: true });
    if (e.t === "shield") return p(e.up ? "shield" : e.hp <= 0 ? "shield-break" : null);
    if (e.t === "end") return p(e.winner === 0 ? "victory" : "defeat", { exact: true });
  }
  const queue = [];        // events waiting to be animated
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
    events.forEach((e) => queue.push(e));
    battle.units.forEach((u) => { units[u.uid] = u; });
    animate();
  });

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
    if (S.phase === "result" && (queue.length || busy)) { setTimeout(render, 400); return; }
    if (S.phase === "setup") root.innerHTML = setupView();
    else if (S.phase === "battle") root.innerHTML = battleView();
    else root.innerHTML = resultView();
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
      `<button class="arn-btn alt ${S.bossId === b.id ? "on" : ""}" data-boss="${b.id}" style="text-align:left">
        <span class="arn-row">${art(b, 44, true)}<span><b>${esc(b.name)}</b> <span class="arn-mut">(${"★".repeat(b.level)})</span><br><span class="arn-mut" style="font-weight:400">${esc(b.desc)}</span>${bossEls(b)}</span></span></button>`).join("")}</div></div>` : "";
    const eq = S.mode !== "raid" ? `<div class="arn-card"><label class="arn-row"><input type="checkbox" id="arn-eq" ${S.equalize ? "checked" : ""}> <b>Niveaux égalisés</b> <span class="arn-mut">(tout le monde au même niveau, armes en fer : la stratégie compte plus que le temps de jeu)</span></label></div>` : "";
    return `<div class="arn">
      <div class="arn-card"><h2>Gacha MAX — Arène</h2><div class="arn-row">${modes.map(([id, l]) => `<button class="arn-btn ${S.mode === id ? "gold" : "alt"}" data-mode="${id}">${l}</button>`).join("")}</div>
      <p class="arn-mut">${S.mode === "raid" ? "Tout le monde contre le boss. 12 unités maximum : de 1 à 4 joueurs, 3 unités chacun ; 5-6 joueurs : 2 ; 7 à 12 : 1. Au-delà, les joueurs en plus tapent sur leur téléphone pour aider le groupe." : "Chaque joueur choisit 3 unités. Le combat se joue tout seul."}</p></div>
      ${bosses}${eq}
      <div class="arn-card"><h3>Joueurs</h3><p class="arn-mut">Sur leur téléphone : se connecter à son profil, choisir ses unités, leur rang (devant / derrière) et une tactique.</p>${players}</div>
      <button class="arn-btn gold" id="arn-start" style="font-size:1.2rem;padding:14px 26px">▶ Lancer le combat</button></div>`;
  }

  function unitBox(u) {
    const boss = !!u.boss;
    const pct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    return `<div class="arn-unit ${u.alive ? "" : "ko"}" id="u-${cssId(u.uid)}" style="${boss ? "padding:12px" : ""}">
      ${art(u, boss ? 110 : 96, boss, { flip: !boss && u.side === 0 })}
      <div style="flex:1;min-width:0"><b style="${boss ? "font-size:1.3rem" : "font-size:.9rem"}">${esc(u.name)}</b>
        <div class="arn-mut" style="font-size:.75rem">${boss ? "Phase " + u.boss.phase : esc(u.ownerName || "") + " · " + esc(u.className || "")}</div>
        <div class="arn-bar ${boss ? "boss" : ""}"><i style="width:${pct}%"></i></div>
        <div class="arn-mut" style="font-size:.75rem" data-hp>${u.hp} / ${u.maxHp}</div></div></div>`;
  }
  const cssId = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, "_");
  function side(list, title) {
    const front = list.filter((u) => u.row !== "back"), back = list.filter((u) => u.row === "back");
    // compact grid: up to 12 units must fit on one TV screen
    const col = (arr, label) => arr.length ? `<div style="margin-bottom:8px"><div class="arn-mut" style="font-size:.8rem;margin-bottom:4px">${label}</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px">${arr.map(unitBox).join("")}</div></div>` : "";
    return `<div style="flex:1;min-width:0"><h3 style="margin:0 0 8px">${title}</h3>${col(front, "Devant")}${col(back, "Derrière")}</div>`;
  }
  function battleView() {
    const b = lastBattle || S.battle;
    if (!b) return "";
    const s0 = b.units.filter((u) => u.side === 0), s1 = b.units.filter((u) => u.side === 1);
    const isRaid = S.mode === "raid";
    return `<div class="arn" style="padding-top:44px">
      <div class="arn-row" style="justify-content:space-between;margin-bottom:10px;padding-right:150px"><b id="arn-round">Tour ${b.round}</b>
      ${isRaid ? `<span>Bonus du soutien : <b id="arn-bonus">+${Math.round(b.bonus[0] * 100)} %</b></span>` : ""}</div>
      <div class="arn-row arn-battle" style="align-items:flex-start;flex-wrap:nowrap;gap:24px">${side(s0, isRaid ? "Les héros" : "Camp bleu")}${isRaid ? `<div style="flex:0 0 36%">${s1.map(unitBox).join("")}</div>` : side(s1, "Camp rouge")}</div>
      <p class="arn-mut" id="arn-log" style="min-height:1.4em;font-size:1.05rem;margin-top:10px"></p></div>`;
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

  // ---------- animation of the events ----------
  let busy = false;
  function animate() {
    if (busy) return;
    if (!document.getElementById("arn-round") && lastBattle) { root.innerHTML = battleView(); upgrade(root); }
    const e = queue.shift();
    if (!e) return;
    busy = true;
    const log = document.getElementById("arn-log");
    const name = (uid) => (units[uid] ? units[uid].name : "?");
    const box = (uid) => document.getElementById("u-" + cssId(uid));
    const refresh = (uid) => {
      const u = units[uid], el = box(uid);
      if (!u || !el) return;
      el.querySelector(".arn-bar>i").style.width = Math.max(0, Math.round((u.hp / u.maxHp) * 100)) + "%";
      el.querySelector("[data-hp]").textContent = u.hp + " / " + u.maxHp;
      el.classList.toggle("ko", !u.alive);
      const ph = el.querySelector(".arn-mut"); if (u.boss && ph) ph.textContent = "Phase " + u.boss.phase;
    };
    const pop = (uid, text, cls) => { const el = box(uid); if (!el) return; const p = document.createElement("span"); p.className = "arn-pop " + (cls || ""); p.textContent = text; el.appendChild(p); setTimeout(() => p.remove(), 900); };
    let wait = 60;
    // visual effects over the whole TV screen (lib/fx.js)
    const FX = (fn, ...a) => { if (window.GMFX) GMFX[fn](document.body, ...a); };
    const shake = (strong) => { if (window.GMFX) GMFX.shake(root, strong); };
    tvSound(e);
    if (e.t === "round") { const r = document.getElementById("arn-round"); if (r) r.textContent = "Tour " + e.n; }
    else if (e.t === "attack") {
      const a = box(e.a), d = box(e.d);
      if (a) { a.classList.add("act"); setTimeout(() => a.classList.remove("act"), 260); play(a, "attack"); }
      if (units[e.d]) units[e.d].hp = e.hp;
      if (d && e.hit) { d.classList.add("hit"); setTimeout(() => d.classList.remove("hit"), 300); play(d, "hurt"); }
      const EL = { feu: "#ff7a2f", glace: "#7fe0ff", foudre: "#ffe14a", poison: "#8de04f", sacre: "#fff3b0", ombre: "#b06bff" };
      pop(e.d, e.hit ? (e.thorns ? "Épines " : e.chain ? "⚡ " : "") + (e.crit ? "CRITIQUE " : "") + "-" + e.dmg + (e.weak > 1 ? " !" : "") : "Raté", e.hit ? (e.crit ? "crit" : "") : "miss");
      if (e.hit && e.dmg > 0) { if (e.chain) FX("bolt", a, d); else FX("hit", d, e.thorns ? "phys" : e.el, e.crit || e.weak > 1); if (e.crit) shake(false); }
      if (e.hit && EL[e.el]) { const el = box(e.d); const last = el && el.querySelector(".arn-pop:last-child"); if (last) last.style.color = EL[e.el]; }
      refresh(e.d);
      if (log) log.textContent = `${name(e.a)} ${e.second ? "frappe encore" : "attaque"} ${name(e.d)}${e.hit ? (e.crit ? " — coup critique ! " : " : ") + e.dmg + " dégâts" : " — raté !"}`;
      wait = 140;
    } else if (e.t === "heal") {
      if (units[e.d]) units[e.d].hp = e.hp;
      play(box(e.a), "cast");
      pop(e.d, "+" + e.amount, "heal"); refresh(e.d); FX("heal", box(e.d));
      if (log) log.textContent = `${name(e.a)} soigne ${name(e.d)} (+${e.amount})`;
      wait = 120;
    } else if (e.t === "ko") { FX("ko", box(e.u)); if (units[e.u] && units[e.u].boss) shake(true); if (units[e.u]) units[e.u].alive = false; play(box(e.u), "death"); refresh(e.u); if (log) log.textContent = `${name(e.u)} est K.O. !`; wait = 200; }
    else if (e.t === "phase") { FX("flash", "#ff2040"); shake(true); if (units[e.u]) units[e.u].boss = { phase: e.phase }; refresh(e.u); banner(e.text || "Phase " + e.phase); wait = 300; }
    else if (e.t === "special") { banner(e.text); wait = 250; }
    else if (e.t === "debuff") { pop(e.d, "Affaibli", "miss"); }
    // awakening-tree styles, class skills and boss mechanics (lib/rules.js)
    else if (e.t === "dot") { FX("dot", box(e.u), e.s); if (units[e.u]) units[e.u].hp = e.hp; pop(e.u, ({ burn: "🔥", poison: "☠", bleed: "🩸" }[e.s] || "") + "-" + e.dmg, "miss"); refresh(e.u); wait = 100; }
    else if (e.t === "status") { pop(e.u, ({ burn: "Brûlure", poison: "Poison", bleed: "Saignement", freeze: "Gelé", chill: "Ralenti", shock: "Choc", curse: "Malédiction", stun: "Étourdi", taunt: "Provocation" }[e.s] || e.s), "miss"); }
    else if (e.t === "skip") { pop(e.u, e.s === "freeze" ? "Gelé !" : "Étourdi !", "miss"); if (log) log.textContent = `${name(e.u)} ne peut pas agir.`; wait = 120; }
    else if (e.t === "skill") { FX("ring", box(e.a), "#ffe14a", 50, 3); play(box(e.a), "cast"); if (log) log.textContent = `${name(e.a)} : ${e.name} !`; banner(e.name + " !"); wait = 200; }
    else if (e.t === "combo") { FX("ring", box(e.d), "#ff8ad8", 80, 4); FX("burst", box(e.d), ["#ff8ad8", "#ffffff", "#ffe14a"], 30); FX("flash", "#ff8ad8"); shake(false); banner("COMBO : " + e.name + " !"); wait = 250; }
    else if (e.t === "shield") { if (e.up) FX("ring", box(e.u), "#7fe0ff", 90, 4); else if (e.hp <= 0) { FX("burst", box(e.u), ["#7fe0ff", "#ffffff"], 40); shake(true); } if (e.up) banner("Bouclier élémentaire !"); }
    else if (e.t === "weak") { if (log) log.textContent = `${name(e.u)} change de point faible !`; }
    else if (e.t === "wait") { if (log) log.textContent = `${name(e.a)} se tient prêt à soigner.`; }
    if (lastBattle) { const bo = document.getElementById("arn-bonus"); if (bo) bo.textContent = "+" + Math.round(lastBattle.bonus[0] * 100) + " %"; }
    setTimeout(() => { busy = false; animate(); }, wait);
  }
  function banner(text) {
    if (!text) return;
    const b = document.createElement("div"); b.className = "arn-banner"; b.textContent = text;
    document.body.appendChild(b); setTimeout(() => b.remove(), 2300);
  }
})();
