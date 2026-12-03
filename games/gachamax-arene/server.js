// server.js -- Gacha MAX — Arène (room game on the TV): RAIDS and PvP.
//
// v2 (déc. 2026): the fight is shown on EVERY phone (landscape) and played TURN BY TURN like
// Summoners War: when one of my heroes must act, my phone shows its skills and the targets I can
// tap (25 s, then the AI plays for me; an "Auto" switch lets the AI play all my turns). The TV is
// optional: the first player ("chef") can also pick the mode / boss and start from their phone.
//
// Phases:  setup  ->  battle  ->  result  -> (setup again)
//  setup : the host picks the mode (Raid / Duel 1v1 / 2v2) and the boss; each phone
//          logs into its profile, picks its units (how many depends on the number
//          of players), their row (front/back) and a tactic, then "Prêt".
//  battle: the server plays the fight ONE action at a time (the TV animates each).
//          In a raid, players beyond the 12 fighters are "soutien": they tap to
//          give the whole group a damage bonus.
//  result: victory/defeat, rewards written into each profile's Gacha MAX save.
//
// Characters come from the Gacha MAX save of each profile (games/gachamax).
const R = require("../gachamax/lib/rules");
const SV = require("../gachamax/lib/save");
const BOSSES = require("../gachamax/data/bosses");
const REWARDS = require("../gachamax/data/rewards");

const SAVE_GAME = "gachamax";
const MAX_FIELD = 12;          // at most 12 units on the field (all players together)
const STEP_MS = 650;           // time between two actions (every phone animates them)
const TURN_MS = 25000;         // a player has 25 s to choose; then the AI plays for them
const ST_SHOWN = ["burn", "poison", "bleed", "freeze", "chill", "shock", "curse", "stun", "taunt", "rage", "mark", "weak", "brittle", "slow", "fort"];
const TACTICS = { attaque: "Attaque", defense: "Défense", soin: "Soin d'abord", faiblesse: "Viser la faiblesse" };

// How many units each player brings, by number of players (doc § 6).
function quota(nPlayers) {
  if (nPlayers <= 4) return 3;
  if (nPlayers <= 6) return 2;
  return 1;
}

// ---------- state helpers ----------
function seat(st, id) {
  if (!st.seats[id]) st.seats[id] = { units: [], loading: false, pick: [], rows: {}, tactic: "attaque", ready: false, profile: null, noSave: false, auto: false };
  return st.seats[id];
}
function playersList(api) { return api.players(); }

// Units a bot brings (dev / solo tests): average level-12 characters.
function botUnits(seatId) {
  const classes = Object.keys(R.CLASSES);
  let h = 0; for (const c of seatId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return [0, 1, 2].map((i) => {
    const cls = classes[(h + i * 5) % classes.length];
    return { id: "bot" + i, name: R.CLASSES[cls].name, cls, stats: R.averageStats(cls, 12), level: 12, kind: "created", weapon: { type: R.forgeTypeOf(R.CLASSES[cls].weapon), tier: 1, quality: 0, plus: 0 }, art: null };
  });
}
// Summaries sent to phones / TV (no full save).
function summary(u) {
  const unit = R.makeUnit(u);
  return { id: u.id, name: u.name, cls: u.cls, className: unit.className, level: u.level, kind: u.kind, rarity: u.rarity || null, rarityName: u.rarity ? R.rarityOf(u.rarity).name : null,
    hp: unit.maxHp, might: unit.weapon.might, weaponName: unit.weapon.name, art: u.art || null };
}

// Load (async) the units of one seat from its profile.
function loadSeat(api, room, seatId) {
  const st = room.gameState;
  const s = seat(st, seatId);
  const p = api.players().find((x) => x.id === seatId);
  if (p && p.isBot) { s.units = botUnits(seatId); s.profile = { id: null, pseudo: p.name }; s.pick = s.units.map((u) => u.id); s.ready = true; s.auto = true; return; }
  const prof = api.profiles && api.profiles.of(seatId);
  s.profile = prof || null;
  s.units = []; s.noSave = false;
  if (!prof) { pushAll(api, room); return; }
  s.loading = true;
  api.profiles.loadSave(prof.id, SAVE_GAME).then((save) => {
    if (room.gameState !== st) return;
    s.loading = false;
    if (!save) { s.noSave = true; s.units = []; }
    else { s.units = SV.unitSources(SV.normalize(save, api.now())); }
    s.pick = s.pick.filter((id) => s.units.some((u) => u.id === id));
    pushAll(api, room);
  }).catch((e) => { s.loading = false; console.error("[arene] chargement :", e.message); pushAll(api, room); });
}

// Who fights / who supports (raid), or the two sides (PvP).
function roles(api, st) {
  const players = playersList(api);
  const ids = players.map((p) => p.id);
  if (st.mode === "raid") {
    const q = quota(ids.length);
    // the first players (by join order) fill the 12 places, the others support
    let room = MAX_FIELD;
    const out = {};
    ids.forEach((id) => { const n = Math.min(q, room); out[id] = n > 0 ? { role: "fighter", max: n, side: 0 } : { role: "support", max: 0, side: 0 }; room -= Math.max(0, n); });
    return out;
  }
  if (st.mode === "pvp1") {
    const duel = (st.duel || []).filter((id) => ids.includes(id));
    const [a, b] = duel.length === 2 ? duel : ids.slice(0, 2);
    const out = {};
    ids.forEach((id) => { out[id] = id === a ? { role: "fighter", max: 3, side: 0 } : id === b ? { role: "fighter", max: 3, side: 1 } : { role: "spectator", max: 0 }; });
    return out;
  }
  // pvp2: 2 vs 2 (teams by the host, default: alternating)
  const out = {};
  const four = ids.slice(0, 4);
  ids.forEach((id, i) => {
    if (!four.includes(id)) { out[id] = { role: "spectator", max: 0 }; return; }
    const side = st.teams[id] != null ? st.teams[id] : i % 2;
    out[id] = { role: "fighter", max: 3, side };
  });
  return out;
}

// ---------- what each screen receives ----------
function hostView(api, st) {
  const rl = roles(api, st);
  return {
    phase: st.phase, mode: st.mode, bossId: st.bossId, equalize: st.equalize,
    bosses: BOSSES.map((b) => ({ id: b.id, name: b.name, desc: b.desc, weak: b.weak, tags: b.tags, art: b.art, level: b.level, el: b.el || null, weakEl: b.weakEl || [], resistEl: b.resistEl || [], shieldEl: b.shieldEl || null })),
    profilesOn: !!(api.profiles && api.profiles.enabled()),
    players: playersList(api).map((p) => {
      const s = seat(st, p.id);
      return { id: p.id, name: p.name, avatar: p.avatar, isBot: p.isBot, profile: s.profile ? s.profile.pseudo : null, loading: s.loading,
        noSave: s.noSave, unitCount: s.units.length, picked: s.pick.length, ready: s.ready, tactic: s.tactic, role: (rl[p.id] || {}).role, max: (rl[p.id] || {}).max, side: (rl[p.id] || {}).side,
        units: s.units.filter((u) => s.pick.includes(u.id)).map((u) => Object.assign(summary(u), { row: s.rows[u.id] || "front" })) };
    }),
    battle: st.battle ? battleView(st) : null,
    result: st.result,
    tactics: TACTICS,
  };
}
function battleView(st) {
  const b = st.battle;
  return {
    round: b.round, over: b.over, winner: b.winner, bonus: b.bonus, stepMs: st.stepMs,
    units: b.units.map((u) => ({ uid: u.uid, owner: u.owner, ownerName: u.ownerName, name: u.name, cls: u.cls, className: u.className, weaponType: u.weaponType,
      side: u.side, row: u.row, hp: u.hp, maxHp: u.maxHp, alive: u.alive, boss: u.boss ? { phase: u.boss.phase } : null, art: u.art, rarity: u.rarity || null,
      st: ST_SHOWN.filter((k) => u.st && u.st[k]) })),
    await: awaitInfo(st),
  };
}
// the unit waiting for its player: its skills and the units it may target
const AREA = ["all", "front", "heal", "cleanse", "buff", "ward", "taunt"];
function awaitInfo(st) {
  const b = st.battle;
  if (!b || !b.pending) return null;
  const a = b.units.find((u) => u.uid === b.pending);
  if (!a) return null;
  const healer = R.isHealer(a);
  return { uid: a.uid, owner: a.owner, name: a.name, until: st.awaitUntil || null, healer,
    targets: R.reachOf(b, a).map((u) => u.uid), allies: R.aliveOf(b, a.side).filter((u) => !u.spectre).map((u) => u.uid),
    skills: (a.skills || []).map((sl, i) => { const sk = R.skillDef(sl); if (!sk) return null;
      return { i, name: sk.name, icon: sk.icon || null, cd: sl.cd || 0, kind: sk.kind, aim: !AREA.includes(sk.kind), text: R.skillText(sk, a.stats, a.weapon.might), targets: AREA.includes(sk.kind) ? [] : R.reachOf(b, a, sk.kind).map((u) => u.uid) }; }).filter(Boolean) };
}
function playerView(api, st, seatId) {
  const s = seat(st, seatId);
  const rl = roles(api, st)[seatId] || { role: "spectator", max: 0 };
  return {
    phase: st.phase, mode: st.mode, role: rl.role, max: rl.max, side: rl.side, me: seatId,
    profile: s.profile ? s.profile.pseudo : null, profilesOn: !!(api.profiles && api.profiles.enabled()),
    loading: s.loading, noSave: s.noSave, units: s.units.map(summary), pick: s.pick, rows: s.rows, tactic: s.tactic, ready: s.ready,
    tactics: TACTICS, boss: st.mode === "raid" ? (BOSSES.find((b) => b.id === st.bossId) || {}).name : null,
    mine: st.battle ? battleView(st).units.filter((u) => u.owner === seatId) : [],
    battle: st.battle && st.phase === "battle" ? battleView(st) : null, auto: !!s.auto,
    // the "chef" (first player) runs the setup from their phone: no TV needed
    leader: leaderOf(api) === seatId, bosses: BOSSES.map((x) => ({ id: x.id, name: x.name, level: x.level })), bossId: st.bossId, equalize: st.equalize,
    canStart: canStart(api, st), players: playersList(api).map((p) => ({ id: p.id, name: p.name, ready: seat(st, p.id).ready, role: (roles(api, st)[p.id] || {}).role, side: (roles(api, st)[p.id] || {}).side })),
    bonus: st.battle ? st.battle.bonus[0] : 0,
    result: st.result ? (st.result.perPlayer[seatId] || null) : null, winnerText: st.result ? st.result.text : null,
  };
}
const leaderOf = (api) => { const p = playersList(api).find((x) => !x.isBot); return p ? p.id : null; };
function pushAll(api, room) {
  const st = room.gameState;
  if (!st) return;
  api.toHost("arene:state", hostView(api, st));
  playersList(api).forEach((p) => api.toPlayer(p.id, "arene:you", playerView(api, st, p.id)));
}

// ---------- building the battle ----------
const PVP_HP = { pvp1: 2.5, pvp2: 2 }; // PvP HP multiplier
function buildUnits(api, st) {
  const rl = roles(api, st);
  const sides = [[], []];
  playersList(api).forEach((p) => {
    const r = rl[p.id];
    if (!r || r.role !== "fighter") return;
    const s = seat(st, p.id);
    s.units.filter((u) => s.pick.includes(u.id)).slice(0, r.max).forEach((u) => {
      let unit = R.makeUnit(Object.assign({}, u, { uid: p.id + ":" + u.id, owner: p.id, row: s.rows[u.id] || "front", tactic: s.tactic }));
      if (st.mode !== "raid" && st.equalize) unit = R.equalized(unit);
      unit.owner = p.id; unit.ownerName = p.name; // (equalized() rebuilds the unit)
      unit.rarity = u.rarity || null; // for the rarity frame on the phones and the TV
      if (p.isBot) unit.auto = true;
      // PvP (v0.50): more HP, so a duel is not won by whoever hits first (less luck, more choices)
      if (st.mode !== "raid") { const m = PVP_HP[st.mode] || 1; unit.maxHp = Math.round(unit.maxHp * m); unit.hp = unit.maxHp; }
      sides[r.side || 0].push(unit);
    });
  });
  if (st.mode === "raid") {
    const B = BOSSES.find((b) => b.id === st.bossId) || BOSSES[0];
    const n = Math.max(1, sides[0].length);
    const stats = Object.assign({}, B.stats);
    stats.hp = Math.round(B.stats.hp * Math.max(0.25, n / MAX_FIELD));       // HP adapt to the number of units
    // elemental weakness per phase, resistances, shield (phase 2) and the element of its blows (lib/rules.js)
    const boss = R.makeUnit({ uid: "boss", name: B.name, cls: "armure", stats, art: B.art,
      weakEl: B.weakEl ? [B.weakEl[0]] : [], resistEl: B.resistEl || [], perks: B.el ? { element: B.el } : {},
      boss: { phase: 1, weak: B.weak, phaseText: B.phaseText, special: B.special, id: B.id, weakByPhase: B.weakEl || null, shieldEl: B.shieldEl || null } });
    boss.tags = (B.tags || []).slice();
    boss.weaponType = B.weapon; boss.weapon = Object.assign(R.weaponStats(null, B.weapon), { might: 6 + B.level * 2 });
    boss.className = "Boss"; boss.ownerName = "";
    sides[1].push(boss);
  }
  return sides;
}
function canStart(api, st) {
  const rl = roles(api, st);
  const fighters = playersList(api).filter((p) => rl[p.id] && rl[p.id].role === "fighter");
  const ready = fighters.filter((p) => seat(st, p.id).ready && seat(st, p.id).pick.length);
  if (st.mode === "raid") return ready.length >= 1 ? null : "Au moins un joueur prêt avec ses unités.";
  const sidesOk = [0, 1].every((side) => ready.some((p) => rl[p.id].side === side));
  return sidesOk ? null : "Chaque camp doit avoir un joueur prêt.";
}

function startBattle(api, room) {
  const st = room.gameState;
  const sides = buildUnits(api, st);
  if (!sides[0].length || !sides[1].length) return;
  const seed = (Math.random() * 4294967296) >>> 0;
  const opts = { seed, maxRounds: st.mode === "raid" ? 30 : 25, timeoutWinner: st.mode === "raid" ? 1 : null };
  st.stepMs = STEP_MS;
  st.battle = R.createBattle(sides, opts);
  // turn by turn: the players' sides wait for their choice (the raid boss is played by the AI)
  st.battle.manual = st.mode === "raid" ? [0] : [0, 1];
  st.phase = "battle";
  st.result = null;
  st.supportTaps = {};
  st.awaitUntil = null;
  pushAll(api, room);
  st.timer = setTimeout(() => tick(api, room), 1200);
}
// send one action to every screen (TV + phones)
function emit(api, st, ev) {
  const view = battleView(st);
  api.toAll("arene:events", { events: ev, battle: view });
}
function tick(api, room) {
  const st = room.gameState;
  if (!st || st.phase !== "battle" || !st.battle) return;
  if (api.paused && api.paused()) { st.timer = setTimeout(() => tick(api, room), 500); return; }
  const b = st.battle;
  if (b.pending) return waitFor(api, room);
  const ev = R.step(b);
  if (b.over) { emit(api, st, ev); return finishBattle(api, room); }
  if (b.pending) return waitFor(api, room, ev);
  if (ev.length) emit(api, st, ev);
  st.timer = setTimeout(() => tick(api, room), st.fast ? 120 : st.stepMs);
}
// a player's hero must act: wait for its owner (the AI plays if they are away, on "Auto", or too slow)
function waitFor(api, room, ev) {
  const st = room.gameState, b = st.battle;
  const a = b.units.find((u) => u.uid === b.pending);
  const s = a && a.owner ? st.seats[a.owner] : null;
  if (!a || !s || s.auto || !api.connected(a.owner)) { if (ev && ev.length) emit(api, st, ev); return play(api, room, { auto: true }); }
  st.awaitUntil = api.now() + TURN_MS;
  emit(api, st, ev || []);
  clearTimeout(st.timer);
  st.timer = setTimeout(() => play(api, room, { auto: true }), TURN_MS + 300);
}
// play the waiting hero's action (the player's choice, or { auto: true })
function play(api, room, choice) {
  const st = room.gameState, b = st && st.battle;
  if (!b || !b.pending || st.phase !== "battle") return;
  clearTimeout(st.timer);
  st.awaitUntil = null;
  const ev = R.step(b, choice);
  emit(api, st, ev);
  if (b.over) return finishBattle(api, room);
  st.timer = setTimeout(() => tick(api, room), st.fast ? 120 : st.stepMs);
}

// ---------- end: rewards into the profiles ----------
function finishBattle(api, room) {
  const st = room.gameState;
  const b = st.battle;
  st.phase = "result";
  const rl = roles(api, st);
  const perPlayer = {};
  // damage done by each player (for the "MVP")
  const players = playersList(api);
  let text;
  const jobs = [];
  if (st.mode === "raid") {
    const win = b.winner === 0;
    const B = BOSSES.find((x) => x.id === st.bossId) || BOSSES[0];
    text = win ? `Victoire ! ${B.name} est vaincu.` : `Défaite… ${B.name} a tenu bon.`;
    players.forEach((p) => {
      const r = rl[p.id];
      if (!r || (r.role !== "fighter" && r.role !== "support")) return;
      const s = seat(st, p.id);
      if (!win) { perPlayer[p.id] = { win: false, rewards: [] }; return; }
      const rewards = REWARDS.always.slice();
      const pickRandom = () => {
        const total = REWARDS.random.reduce((a, x) => a + x.weight, 0);
        let x = Math.random() * total;
        for (const it of REWARDS.random) { x -= it.weight; if (x < 0) return it; }
        return REWARDS.random[0];
      };
      if (REWARDS.random.length) rewards.push(pickRandom());
      perPlayer[p.id] = { win: true, rewards: rewards.map(rewardText) };
      if (s.profile && s.profile.id && api.profiles) {
        const pid = s.profile.id;
        jobs.push(api.profiles.updateSave(pid, SAVE_GAME, (save) => {
          save = SV.normalize(save, api.now());
          rewards.forEach((rw) => R.applyReward(save, rw));
          save.stats.raids = (save.stats.raids || 0) + 1;
          save.raidWins = save.raidWins || {};
          const first = !save.raidWins[B.id];
          save.raidWins[B.id] = (save.raidWins[B.id] || 0) + 1;
          if (first) (REWARDS.firstWin[B.id] || []).forEach((c) => {
            api.profiles.grantCosmetic(pid, c).catch(() => {});
            perPlayer[p.id].rewards.push("Cosmétique : " + c.label);
          });
          SV.addLog(save, `Raid gagné contre ${B.name} !`, api.now());
          const sec = SV.secretRoll(save, api.now(), R.GACHA.secretBoss, "boss de raid");
          if (sec) perPlayer[p.id].rewards.push("SECRET : " + sec.name);
          const uw = SV.dropUnique(save, api.now(), R.UNIQUE_DROP.raid, "boss de raid " + B.name);
          if (uw) perPlayer[p.id].rewards.push((uw.slot ? "Armure unique : " + SV.ARMOR.name(uw) : "Arme unique : " + uw.uname));
          const rn = SV.dropRenown(save, api.now(), 30, "boss de raid " + B.name, 40); // a renowned item (data/renown.js)
          if (rn) perPlayer[p.id].rewards.push("Renommé : " + (rn.slot ? SV.ARMOR.name(rn) : SV.FORGE.name(rn)));
          // real loot: boss components (2 + its level), better with the boss level (lib/loot.js)
          const LOOT = require("../gachamax/lib/loot"), FORGE = SV.FORGE;
          const rr = R.rng((Date.now() ^ (pid.length * 7919)) >>> 0);
          // a radius jewel for the tree (lib/armor.js), 15 %
          if (rr() < 0.15) { const rj = SV.ARMOR.randomRadiusJewel("j" + Date.now().toString(36) + pid.length, "chest", rr, 3); save.jewels = save.jewels || []; save.jewels.push(rj); perPlayer[p.id].rewards.push("Joyau à rayon : " + SV.ARMOR.jewelName(rj)); }
          for (let i = 0; i < 2 + (B.level || 1); i++) {
            const id = LOOT.pickComponent(LOOT.rollRarity("boss", rr, B.level || 1, 30), 3, rr, { boss: true, map: true });
            save.comps[id] = (save.comps[id] || 0) + 1;
            const c = FORGE.compById[id];
            perPlayer[p.id].rewards.push("Butin : " + c.name + " (" + FORGE.D.RARITY_NAMES[c.rarity] + ")");
          }
          return save;
        }).catch((e) => console.error("[arene] récompense :", e.message)));
      }
    });
  } else {
    const winSide = b.winner;
    const names = players.filter((p) => rl[p.id] && rl[p.id].role === "fighter" && rl[p.id].side === winSide).map((p) => p.name);
    text = `Victoire de ${names.join(" et ") || "?"} !`;
    players.forEach((p) => {
      const r = rl[p.id];
      if (!r || r.role !== "fighter") return;
      const won = r.side === winSide;
      perPlayer[p.id] = { win: won, rewards: won ? REWARDS.pvpWin.map(rewardText) : [] };
      const s = seat(st, p.id);
      if (won && s.profile && s.profile.id && api.profiles) {
        jobs.push(api.profiles.updateSave(s.profile.id, SAVE_GAME, (save) => {
          save = SV.normalize(save, api.now());
          REWARDS.pvpWin.forEach((rw) => R.applyReward(save, rw));
          return save;
        }).catch((e) => console.error("[arene] récompense :", e.message)));
      }
    });
  }
  // MVP = most damage
  const dmg = {};
  (st.dmgLog || []).forEach(([owner, d]) => { dmg[owner] = (dmg[owner] || 0) + d; });
  st.result = { win: b.winner === 0, text, perPlayer, mode: st.mode };
  Promise.all(jobs).finally(() => pushAll(api, room));
  pushAll(api, room);
}
function rewardText(rw) {
  if (rw.type === "orbs") return `+${rw.amount} Orbes`;
  if (rw.type === "gold") return `+${rw.amount} or`;
  if (rw.type === "material") { const m = R.MATERIALS.find((x) => x.id === rw.id); return `+${rw.amount} ${m ? m.name.toLowerCase() : rw.id}`; }
  return "";
}

// Mode changed / new fight: everyone confirms again (bots stay ready).
function unready(api, st) {
  const bots = new Set(playersList(api).filter((p) => p.isBot).map((p) => p.id));
  Object.entries(st.seats).forEach(([id, s]) => { s.ready = bots.has(id); });
}

// ---------- module contract ----------
module.exports = {
  minPlayers: 1,
  allowLateJoin: () => true,

  start(api, room) {
    room.gameState = { phase: "setup", mode: "raid", bossId: BOSSES[0].id, equalize: true, teams: {}, duel: [], seats: {}, battle: null, result: null, stepMs: 600 };
    playersList(api).forEach((p) => loadSeat(api, room, p.id));
    pushAll(api, room);
  },
  onPlayerJoin(api, room, seatId) { loadSeat(api, room, seatId); pushAll(api, room); },
  onPlayerUpdate(api, room, seatId) {
    const st = room.gameState;
    if (!st || seatId === "__host__") return;
    const s = seat(st, seatId);
    const prof = api.profiles && api.profiles.of(seatId);
    if ((prof && prof.id) !== (s.profile && s.profile.id)) { s.pick = []; s.ready = false; loadSeat(api, room, seatId); }
    pushAll(api, room);
  },
  onPlayerLeave(api, room, seatId) { const st = room.gameState; if (st) delete st.seats[seatId]; pushAll(api, room); },
  onReconnect(api, room, who) {
    const st = room.gameState;
    if (!st) return;
    if (who.isHost) api.toHost("arene:state", hostView(api, st));
    else api.toPlayer(who.seatId, "arene:you", playerView(api, st, who.seatId));
  },
  onClose(api, room) { const st = room.gameState; if (st && st.timer) clearTimeout(st.timer); },

  handle(api, actor, room, type, payload) {
    const st = room.gameState;
    if (!st) return;
    payload = payload || {};
    // ----- host (TV) -----
    // The TV may also sit at the table (engine "host seat": actor.seatId set): its
    // PLAYER actions (pick, act, auto…) go to the players' part below.
    const HOST_TYPES = ["mode", "boss", "equalize", "team", "duel", "start", "again"];
    if (actor.isHost && (HOST_TYPES.includes(type) || !actor.seatId)) {
      if (st.phase === "setup") {
        if (type === "mode" && ["raid", "pvp1", "pvp2"].includes(payload.mode)) { st.mode = payload.mode; unready(api, st); }
        else if (type === "boss" && BOSSES.some((b) => b.id === payload.id)) st.bossId = payload.id;
        else if (type === "equalize") st.equalize = !!payload.on;
        else if (type === "team" && typeof payload.seatId === "string") st.teams[payload.seatId] = (st.teams[payload.seatId] != null ? st.teams[payload.seatId] : 0) ? 0 : 1;
        else if (type === "duel" && Array.isArray(payload.ids)) st.duel = payload.ids.slice(0, 2).map(String);
        else if (type === "start") {
          const why = canStart(api, st);
          if (why) return api.toHost("game:error", { message: why });
          return startBattle(api, room);
        }
      } else if (st.phase === "result" && type === "again") {
        st.phase = "setup"; st.battle = null; st.result = null;
        unready(api, st);
        playersList(api).forEach((p) => loadSeat(api, room, p.id)); // fresh units (rewards, level-ups)
      }
      return pushAll(api, room);
    }
    // ----- players (phones) -----
    const sid = actor.seatId;
    const s = seat(st, sid);
    // the chef runs the setup from their phone (same actions as the TV)
    if (leaderOf(api) === sid && ["mode", "boss", "equalize", "start", "again"].includes(type)) {
      if (st.phase === "setup") {
        if (type === "mode" && ["raid", "pvp1", "pvp2"].includes(payload.mode)) { st.mode = payload.mode; unready(api, st); }
        else if (type === "boss" && BOSSES.some((b) => b.id === payload.id)) st.bossId = payload.id;
        else if (type === "equalize") st.equalize = !!payload.on;
        else if (type === "start") { const why = canStart(api, st); if (why) return api.toPlayer(sid, "game:error", { message: why }); return startBattle(api, room); }
      } else if (st.phase === "result" && type === "again") {
        st.phase = "setup"; st.battle = null; st.result = null; unready(api, st);
        playersList(api).forEach((p) => loadSeat(api, room, p.id));
      }
      return pushAll(api, room);
    }
    if (st.phase === "battle" && type === "act") {
      const b = st.battle, a = b && b.pending && b.units.find((u) => u.uid === b.pending);
      if (!a || a.owner !== sid) return;
      return play(api, room, { skill: Number.isInteger(payload.skill) ? payload.skill : null, target: typeof payload.target === "string" ? payload.target : null });
    }
    if (type === "auto") {
      s.auto = !!payload.on;
      api.toPlayer(sid, "arene:you", playerView(api, st, sid));
      const b = st.battle, a = b && b.pending && b.units.find((u) => u.uid === b.pending);
      if (s.auto && a && a.owner === sid) play(api, room, { auto: true });
      return;
    }
    if (st.phase === "setup") {
      const r = roles(api, st)[sid] || { max: 0 };
      if (type === "pick") {
        const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : [];
        s.pick = ids.filter((id) => s.units.some((u) => u.id === id)).slice(0, r.max);
        s.ready = false;
      } else if (type === "row" && s.units.some((u) => u.id === payload.id)) {
        s.rows[payload.id] = payload.row === "back" ? "back" : "front";
      } else if (type === "tactic" && TACTICS[payload.tactic]) {
        s.tactic = payload.tactic;
      } else if (type === "ready") {
        s.ready = !!payload.ready && s.pick.length > 0;
      } else if (type === "reload") {
        loadSeat(api, room, sid);
      }
      return pushAll(api, room);
    }
    if (st.phase === "battle" && type === "support") {
      // supporters (and everyone in a raid) can cheer: +0.1 % per tap, group bonus max +20 %
      if (st.mode !== "raid") return;
      const n = Math.max(0, Math.min(10, Number(payload.n) || 0));
      const now = api.now();
      const last = st.supportTaps[sid] || { t: now, budget: 10 };
      last.budget = Math.min(10, last.budget + ((now - last.t) / 1000) * 8); last.t = now;
      const ok = Math.min(n, Math.floor(last.budget));
      last.budget -= ok; st.supportTaps[sid] = last;
      const rl = roles(api, st)[sid] || {};
      const per = rl.role === "support" ? 0.002 : 0.0005; // supporters count more
      st.battle.bonus[0] = Math.min(0.2, st.battle.bonus[0] + ok * per);
    }
  },

  onCheat(api, room, cheatId) {
    const st = room.gameState;
    if (!st || !st.battle || st.phase !== "battle") return;
    const b = st.battle;
    if (cheatId === "heal-all") b.units.filter((u) => u.side === 0 && u.alive).forEach((u) => { u.hp = u.maxHp; });
    else if (cheatId === "boss-half") b.units.filter((u) => u.side === 1 && u.alive).forEach((u) => { u.hp = Math.max(1, Math.round(u.hp / 2)); });
    else if (cheatId === "speed") st.fast = true;
    else if (cheatId === "win") b.units.filter((u) => u.side === 1).forEach((u) => { u.hp = 0; u.alive = false; });
    if (cheatId === "win") { const ev = []; b.over = true; b.winner = 0; b.pending = null; ev.push({ t: "end", winner: 0 }); clearTimeout(st.timer); emit(api, st, ev); finishBattle(api, room); return; }
    emit(api, st, []);
  },

  // exposed for the tests
  _quota: quota,
};
