// dungeon.js -- Gacha MAX: the dungeon, simulated blow by blow. Server side.
// Game-specific (games/gachamax/).
//
// The dungeon is a chain of ENCOUNTERS (a pack of 1-4 monsters, or a guardian
// every 10 floors). Each encounter is a real battle (lib/rules.js createBattle/step,
// the same engine as the arena), simulated at once when it starts. Its events get
// a time stamp, the phone plays them in real time ("enc" in the view), and the
// result is applied when the time is up. Statuses, skills, combos, weaknesses,
// rare monsters and boss mechanics all happen for real.
//
// Away from the game: at most MAX_SIM encounters are simulated per update; the
// rest of the time is counted at the average rate of the last ones (same floor).
//
// ULTIMATE: taps and wins fill a gauge; when the player triggers it, the current
// encounter is replayed up to "now" (same seed = same battle), every unit uses its
// skill at once, and the rest of the battle is simulated again.
//
// MAPS (end game, best floor >= 30): a run of 8 packs + a boss with modifiers
// chosen by the player for more loot. The normal dungeon waits during a map.
const R = require("./rules");
const LOOT = require("./loot");
const FORGE = require("./forge");
const ARMOR = require("./armor");

// ---------- zones (10 floors each, they come back stronger every 50 floors) ----------
// role: melee (front, axe), caster (back row, magic), archer (back row, bow), tank, fast
const M = (name, img, weakEl, resistEl, role) => ({ name, img, weakEl, resistEl, role });
const ZONES = [
  { name: "Catacombes", def: 1, res: 1, monsters: [
    M("Goule", "goule", ["sacre", "feu"], ["ombre", "poison"], "melee"),
    M("Squelette géant", "squelette", ["sacre", "phys"], ["poison", "glace"], "tank"),
    M("Gobelin", "gobelin", ["feu"], [], "fast")] },
  { name: "Marais", def: 0.9, res: 1.3, monsters: [
    M("Ondin", "ondin", ["foudre"], ["feu", "glace"], "caster"),
    M("Chaman", "chaman", ["phys"], ["mag", "poison"], "caster"),
    M("Gobelin", "gobelin", ["feu", "foudre"], [], "archer")] },
  { name: "Forteresse", def: 1.5, res: 0.8, monsters: [
    M("Barbare", "barbare", ["mag", "glace"], ["phys"], "melee"),
    M("Minotaure", "minotaure", ["foudre"], ["phys"], "tank"),
    M("Bourreau", "bourreau", ["sacre", "mag"], ["ombre"], "melee")] },
  { name: "Enfers", def: 1.1, res: 1.2, monsters: [
    M("Démon", "demon", ["sacre", "glace"], ["feu", "ombre"], "caster"),
    M("Bourreau", "bourreau", ["glace"], ["feu"], "melee"),
    M("Goule", "goule", ["sacre"], ["ombre", "feu"], "fast")] },
  { name: "Pics gelés", def: 1.2, res: 1.1, monsters: [
    M("Troll", "troll", ["feu"], ["glace", "phys"], "tank"),
    M("Barbare", "barbare", ["feu", "poison"], ["glace"], "melee"),
    M("Chaman", "chaman", ["feu", "phys"], ["glace"], "caster")] },
];
const zoneOf = (floor) => ZONES[Math.floor((Math.max(1, floor) - 1) / 10) % ZONES.length];
const ZONE_BOSS = ["Goule", "Ondin", "Minotaure", "Démon", "Troll"];
// the guardian of each zone: its own name and picture (ui/boss-*.png, PixelLab); elements from the zone's monster
const GUARDIANS = [
  { name: "Liche des catacombes", img: "boss-liche.png" }, { name: "Hydre du marais", img: "boss-hydre.png" },
  { name: "Golem de la forteresse", img: "boss-golem.png" }, { name: "Seigneur des enfers", img: "boss-demon.png" },
  { name: "Wyrm des cimes", img: "boss-dragon.png" },
];

const PER_FLOOR = 3;             // packs to beat on a normal floor
const MAX_SIM = 250;             // encounters simulated per update (the rest is averaged)
const ULT_MAX = 100;
const GUARD_SMALL = { 1: 0.65, 2: 0.85 }; // guardian HP with a team of 1 / 2 heroes
const FARM_SECS = 90;            // after losing to a guardian, train this long before trying again

// ---------- map modifiers ----------
const MAP_MODS = {
  pv:      { name: "Monstres +40 % PV", loot: 20 },
  dmg:     { name: "Monstres +30 % dégâts", loot: 20 },
  rares:   { name: "Deux fois plus de rares", loot: 25 },
  grand:   { name: "Groupes plus grands", loot: 20 },
  vite:    { name: "Monstres rapides", loot: 20 },
  resel:   { name: "Résistants au feu, à la glace et à la foudre", loot: 15 },
  resphys: { name: "Résistants au physique", loot: 20 },
  soin:    { name: "Tes soins -50 %", loot: 25 },
  bouclier:{ name: "Le boss a un bouclier dès le début", loot: 15 },
};
const MAP_UNLOCK = 30, MAP_PACKS = 8;
const mapFloor = (tier) => MAP_UNLOCK + 5 * (tier - 1); // tier 1 = the unlock floor
const mapCost = (tier) => Math.round(150 * tier * tier + 100);
const mapLoot = (mods) => mods.reduce((s, id) => s + (MAP_MODS[id] ? MAP_MODS[id].loot : 0), 0);

// ---------- monsters ----------
const ELS = ["feu", "glace", "foudre", "poison", "sacre", "ombre"];
const AFFIX_IDS = Object.keys(R.AFFIXES);
function makeFoe(floor, def, r, o) {
  o = o || {};
  const base = R.monster(floor);
  const st = Object.assign({}, base.stats);
  const z = zoneOf(floor), lap = Math.floor((floor - 1) / 50);
  st.def = Math.round(st.def * z.def * (1 + 0.15 * lap)); st.res = Math.round(st.res * z.res * (1 + 0.15 * lap));
  if (!o.boss && base.boss) { // a normal monster on a guardian floor: no boss bonus
    const nb = R.monster(floor - 1); Object.assign(st, nb.stats);
  }
  let hpMult = o.hpMult || 1, weaponType = "axe", row = "front";
  if (def.role === "caster") { weaponType = "tome"; st.mag = st.str; row = "back"; }
  if (def.role === "archer") { weaponType = "bow"; row = "back"; }
  if (def.role === "tank") { st.def = Math.round(st.def * 1.4); hpMult *= 1.2; }
  if (def.role === "fast") { st.spd += 4; hpMult *= 0.85; }
  if (o.mods && o.mods.includes("pv")) hpMult *= 1.4;
  if (o.mods && o.mods.includes("dmg")) { st.str = Math.round(st.str * 1.3); st.mag = Math.round(st.mag * 1.3); }
  const affixes = [], immune = [], perks = {};
  let name = def.name;
  if (o.rare) {
    hpMult *= 2.5; st.str = Math.round(st.str * 1.15); st.mag = Math.round(st.mag * 1.15);
    const n = floor >= 20 ? 2 : 1;
    while (affixes.length < n) { const a = r.pick(AFFIX_IDS); if (!affixes.includes(a)) affixes.push(a); }
    if (affixes.includes("immun")) immune.push(r.pick(ELS));
    if (affixes.includes("blinde")) perks.armor = 35;
    name = "Rare : " + name;
  }
  if (o.mods && o.mods.includes("vite") && !affixes.includes("rapide")) st.spd += 6;
  st.hp = Math.max(1, Math.round(st.hp * hpMult));
  const resistEl = def.resistEl.slice();
  if (o.mods && o.mods.includes("resel")) ["feu", "glace", "foudre"].forEach((e) => { if (!resistEl.includes(e)) resistEl.push(e); });
  if (o.mods && o.mods.includes("resphys") && !resistEl.includes("phys")) resistEl.push("phys");
  const weakEl = def.weakEl.filter((e) => !resistEl.includes(e));
  const u = {
    uid: o.uid, name: (o.boss ? "Gardien : " : "") + name, cls: "monster", tags: [], weaponType, weapon: { might: 0, hit: 75, crit: 0 },
    stats: st, maxHp: st.hp, hp: st.hp, row, side: 1, debuff: { def: 0, res: 0 }, alive: true, boss: null, floor,
    img: "monster-" + def.img + ".png", weakEl, resistEl, immune, affixes, perks, st: {}, skills: [], rare: !!o.rare,
  };
  if (o.boss) {
    const w = def.weakEl.length ? def.weakEl : ["sacre"];
    u.boss = { phase: 1, shieldEl: w[0], weakByPhase: [w[0], r.pick(ELS), w[w.length - 1]],
      phaseText: ["", `${u.name} se protège d'un bouclier !`, `${u.name} devient furieux !`], special: "Coup dévastateur !" };
    if (o.mods && o.mods.includes("bouclier")) { const max = Math.round(u.maxHp * 0.15); u.boss.shield = { el: w[0], hp: max, max }; }
  }
  return u;
}
// a pack for a floor (or a map step)
function makePack(floor, r, o) {
  o = o || {};
  const z = zoneOf(floor), foes = [];
  if (o.guardian) {
    const def = z.monsters.find((m) => m.name === ZONE_BOSS[ZONES.indexOf(z)]) || z.monsters[0];
    // a map ends on a lighter guardian (55 % HP): the map is a loot run, the real wall stays in the dungeon
    const g = makeFoe(floor, def, r, { boss: true, uid: "f0", mods: o.mods, hpMult: o.map ? 0.55 : 1 });
    const look = GUARDIANS[ZONES.indexOf(z)];
    if (look) { g.name = "Gardien : " + look.name; g.img = look.img; }
    foes.push(g);
    if (floor >= 20) [1, 2].forEach((i) => foes.push(makeFoe(floor, r.pick(z.monsters), r, { uid: "f" + i, hpMult: 0.4, mods: o.mods })));
    return foes;
  }
  let count = 1;
  if (floor > 2) {
    if (r() < Math.min(0.85, floor / 12)) count++;
    if (floor >= 12 && r() < 0.5) count++;
    if (floor >= 30 && r() < 0.4) count++;
  }
  if (o.mods && o.mods.includes("grand")) count = Math.min(5, count + 1);
  const rareChance = floor >= 5 ? (o.mods && o.mods.includes("rares") ? 0.24 : 0.12) : 0;
  const rareAt = r() < rareChance ? Math.floor(r() * count) : -1;
  for (let i = 0; i < count; i++) {
    foes.push(makeFoe(floor, r.pick(z.monsters), r, { uid: "f" + i, hpMult: count === 1 ? 1 : 0.65, rare: i === rareAt, mods: o.mods }));
  }
  return foes;
}

// ---------- one encounter, simulated at once ----------
const clone = (x) => JSON.parse(JSON.stringify(x));
// PACE (v0.51): fights play 2.2x slower so every attack and its damage can be seen.
// The time AWAY still counts at the old pace (each fight also knows its old length, `base`),
// so idle progress is unchanged; while the game is open the player picks x1 (to watch) .. x6.
const PACE = 2.2;
// extra hits of the same step (lightning bounces, multi-hits, area skills) land one after the other
const HIT_GAP = 260;
const extraHits = (ev) => Math.max(0, ev.filter((e) => e.t === "attack").length - 1);
// the step's length at the OLD pace (v0.50): the time away is counted with it
const baseMs = (ev) => {
  if (!ev.length) return 0;
  let ms = ev.some((e) => e.t === "attack" || e.t === "heal" || e.t === "dot" || e.t === "summon" || e.t === "wait" || e.t === "skip") ? 420 : 150;
  if (ev.some((e) => e.t === "skill" || e.t === "combo" || e.t === "special" || e.t === "phase")) ms += 300;
  if (ev.some((e) => e.t === "ult")) ms += 900;
  return ms;
};
const stepMs = (ev) => {
  if (!ev.length) return 0;
  let ms = ev.some((e) => e.t === "attack" || e.t === "heal" || e.t === "dot" || e.t === "summon" || e.t === "wait" || e.t === "skip") ? 420 : 150;
  if (ev.some((e) => e.t === "skill" || e.t === "combo" || e.t === "special" || e.t === "phase")) ms += 300;
  if (ev.some((e) => e.t === "ult")) ms += 900;
  return Math.round(ms * PACE) + Math.min(8, extraHits(ev)) * HIT_GAP;
};
// time stamps of one step's events; after a CINE skill (signature move: cut-in on the phone)
// the hits wait CINE_MS so they land when the cut-in ends. Returns the step's duration.
const CINE_MS = 1500;
function stamp(ev, at, k, events) {
  let off = 0;
  let hit = -1; // the n-th hit of the step waits n x HIT_GAP (max 8): bounces are visible
  ev.forEach((e) => {
    if (e.t === "attack") hit++;
    e.at = at + off + Math.max(0, Math.min(8, hit)) * HIT_GAP; e.k = k; events.push(e);
    if (e.t === "skill" && e.cine) off += CINE_MS;
  });
  stamp.base = baseMs(ev) + off;
  return stepMs(ev) + off;
}
// ults: step indexes where the player triggered the ultimate
// the fight's clock: after maxRounds the monsters win; from enrageAt they hit harder
// (deep guardians enrage sooner: a team that bursts them down wins, a slow one loses)
function limits(setup) {
  const enrageAt = setup.guardian && setup.floor >= 30 ? Math.max(10, 18 - Math.floor((setup.floor - 30) / 20)) : 21;
  return { maxRounds: setup.guardian ? 30 : 25, enrageAt };
}
function simulate(setup, seed, ults) {
  const L = limits(setup);
  const b = R.createBattle([clone(setup.team), clone(setup.foes)], { seed, maxRounds: L.maxRounds, timeoutWinner: 1, enrageAt: L.enrageAt });
  const events = [];
  let at = 0, k = 0, bat = 0;
  while (!b.over && k < 3000) {
    if (ults.includes(k)) { const ev = []; R.ultimate(b, 0, ev); at += stamp(ev, at, k, events); bat += stamp.base; if (b.over) break; }
    const ev = R.step(b);
    at += stamp(ev, at, k, events); bat += stamp.base; k++;
  }
  const hp = {};
  b.units.filter((u) => u.side === 0).forEach((u) => { hp[u.uid] = u.alive ? u.hp : 0; });
  const killed = b.units.filter((u) => u.side === 1 && !u.alive && !/-s\d+$/.test(u.uid));
  return { events, dur: Math.max(600, at + 500), base: Math.max(600, bat + 500), win: b.winner === 0, timeout: events.some((e) => e.t === "end" && e.timeout), hp,
    killed: killed.map((u) => ({ rare: !!u.rare, boss: !!u.boss })) };
}

// H: helpers from save.js (teamUnits, addLog, bumpDaily, secretRoll, dropUnique, rosterById, rngOf, uid)
function newEncounter(s, H) {
  const D = s.dungeon;
  const team = H.teamUnits(s, true); // a real fight: hidden links can be discovered
  if (!team.length) return null;
  D.hp = D.hp || {};
  const map = s.maps && s.maps.active;
  let floor, guardian;
  if (map) { floor = map.floor; guardian = map.step >= MAP_PACKS; }
  else { floor = D.farming ? Math.max(1, D.floor - 1) : D.floor; guardian = !D.farming && floor % 10 === 0; }
  team.forEach((u) => {
    // HP carried over from the last fight (a guardian is faced fully rested)
    const h = D.hp[u.uid];
    if (h != null && !guardian) u.hp = Math.max(1, Math.min(u.maxHp, h));
    // maps with the "soin" modifier: heals -50 %
    if (map && map.mods.includes("soin")) u.perks.heal = (u.perks.heal || 0) - 50;
  });
  const { r, done } = H.rngOf(s);
  const foes = makePack(floor, r, { guardian, mods: map ? map.mods : null, map: !!map });
  // a guardian faced by 1 or 2 heroes has less HP (v0.50): solo players were lost on time
  // at the 1st guardians (30 rounds) although their hero had nothing left to learn
  if (guardian && team.length < 3) {
    const m = GUARD_SMALL[team.length] || 1;
    foes.forEach((f) => { if (!f.boss) return; f.maxHp = Math.max(1, Math.round(f.maxHp * m)); f.hp = f.maxHp; if (f.boss.shield && f.boss.shield.hp) { f.boss.shield.hp = Math.round(f.boss.shield.hp * m); if (f.boss.shield.max) f.boss.shield.max = f.boss.shield.hp; } });
  }
  const seed = (r() * 4294967296) >>> 0;
  done();
  const setup = { team, foes, guardian, floor };
  const res = simulate(setup, seed, []);
  D.encSeq = (D.encSeq || 0) + 1;
  return Object.assign({ id: D.encSeq, setup, seed, ults: [], left: res.dur, floor, guardian, map: !!map }, res);
}

function giveXp(s, H, xp, now, gains) {
  let leveled = false;
  s.team.forEach((id) => {
    const c = s.chars.find((x) => x.id === id);
    const g = !c && s.gacha.find((x) => x.id === id);
    const { r, done } = H.rngOf(s);
    const ups = c ? R.giveXp(c, xp, r) : g ? R.giveXpGacha(g, xp, R.gachaMaxLevel(g.awaken)) : [];
    done();
    const name = c ? c.name : g ? (H.rosterById(g.rosterId) || {}).name : "";
    ups.forEach((x) => { leveled = true; if (gains) gains.levels++; H.addLog(s, `${name} passe niveau ${x.level} !`, now); });
  });
  return leveled;
}

// the time of an encounter is up: rewards, floors, HP
function finishEncounter(s, H, E, now, gains) {
  const D = s.dungeon, map = s.maps && s.maps.active;
  const teamNow = H.teamUnits(s);
  if (E.win) {
    const loot = map ? 1 + mapLoot(map.mods) / 100 : 1;
    let gold = 0, xp = 0;
    E.killed.forEach((k) => {
      const rw = R.killRewards(k.boss ? E.floor : (E.floor % 10 === 0 ? E.floor - 1 : E.floor), teamNow);
      const mult = k.rare ? 3 : 1;
      gold += rw.gold * mult * loot; xp += rw.xp * (k.rare ? 2 : 1);
    });
    gold = Math.round(gold);
    s.gold += gold; s.stats.kills += E.killed.length;
    if (gains) { gains.gold += gold; gains.kills += E.killed.length; }
    H.bumpDaily(s, "kills", E.killed.length, now);
    if (E.killed.some((k) => k.rare)) { s.stats.rares = (s.stats.rares || 0) + 1; H.dropUnique(s, now, 0.2, "monstre rare"); H.dropRenown(s, now, 3, "monstre rare", E.floor); }
    // LOOT: components, sometimes a weapon (lib/loot.js)
    { const { r, done } = H.rngOf(s);
      const zone = ZONES.indexOf(zoneOf(E.floor));
      const drop = LOOT.fightDrops(E.killed, zone, E.floor, r, map ? { map: { tier: map.tier, loot: mapLoot(map.mods) } } : null);
      const w = drop.weapon ? LOOT.randomWeapon(H.uid(s, "w"), "fight", r, map ? map.tier : 0, E.floor) : null;
      const arm = drop.armor ? ARMOR.random(H.uid(s, "a"), "fight", r, map ? map.tier : 0, E.floor) : null;
      if (map && r() < 0.3) s.orbs += 1; // every pack of a map: 3 chances in 10 of an Orbe
      done();
      giveComps(s, H, drop.comps, now, gains);
      if (w) { s.weapons.push(w); H.addLog(s, `Arme trouvée : ${FORGE.name(w)} (${R.QUALITIES[w.quality].name}) !`, now); }
      if (arm) { s.armors.push(arm); H.addLog(s, `Armure trouvée : ${ARMOR.name(arm)} (${R.QUALITIES[arm.quality].name}) !`, now); }
    }
    const leveled = giveXp(s, H, xp, now, gains);
    // HP: the living get a breath (+15 %), the fallen get up with 30 %
    Object.keys(E.hp).forEach((id) => {
      const u = teamNow.find((x) => x.uid === id); if (!u) return;
      D.hp[id] = E.hp[id] > 0 ? Math.min(u.maxHp, E.hp[id] + Math.round(u.maxHp * 0.15)) : Math.round(u.maxHp * 0.3);
    });
    D.ult = Math.min(ULT_MAX, (D.ult || 0) + 10);
    if (map) {
      map.step++;
      if (E.guardian) finishMap(s, H, now, true);
    } else if (D.farming) {
      if (leveled || (D.farmSecs || 0) >= FARM_SECS || D.recheck) { D.farming = false; D.blocked = null; D.farmSecs = 0; D.recheck = false; D.hp = {}; H.addLog(s, `Ton équipe retente le gardien de l'étage ${D.floor} !`, now); }
    } else {
      D.kills++;
      if (D.kills >= (E.guardian ? 1 : PER_FLOOR)) {
        D.kills = 0;
        const cleared = D.floor;
        if (cleared % 10 === 0) H.secretRoll(s, now, R.GACHA.secretBoss, "gardien vaincu");
        if (cleared > D.best && cleared % 10 === 0) H.dropUnique(s, now, R.UNIQUE_DROP.guardian, `gardien de l'étage ${cleared}`);
        if (cleared % 10 === 0) giveEnch(s, H, { scrolls: 1, chaos: 0.15 }, now);
        if (cleared % 10 === 0) H.dropRenown(s, now, 25, `gardien de l'étage ${cleared}`, cleared);
        if (cleared % 10 === 0) { const { r: jr, done: jd } = H.rngOf(s); if (jr() < 0.15) { const jw = ARMOR.randomJewel(H.uid(s, "j"), "fight", jr, 0); s.jewels.push(jw); H.addLog(s, `Joyau trouvé sur le gardien : ${ARMOR.jewelName(jw)} !`, now); } jd(); }
        if (cleared > D.best) {
          D.best = cleared;
          if (cleared % 10 === 0) { s.orbs += 10; H.addLog(s, `Gardien de l'étage ${cleared} vaincu ! +10 Orbes`, now); }
          else if (cleared % 5 === 0) { s.orbs += 2; H.addLog(s, `Étage ${cleared} atteint : +2 Orbes`, now); }
          if (cleared === MAP_UNLOCK) H.addLog(s, "Les CARTES sont débloquées (onglet Donjon) !", now);
          H.bumpDaily(s, "floors", 1, now);
          if (gains) gains.floors++;
        }
        D.floor++;
        D.blocked = null;
        // a short rest between floors (+30 %)
        teamNow.forEach((u) => { if (D.hp[u.uid] != null) D.hp[u.uid] = Math.min(u.maxHp, D.hp[u.uid] + Math.round(u.maxHp * 0.3)); });
      }
    }
  } else {
    D.retreats = (D.retreats || 0) + 1;
    if (gains) gains.retreats = (gains.retreats || 0) + 1;
    D.hp = {}; // back to camp: full heal
    if (map) { finishMap(s, H, now, false); }
    else if (E.guardian) {
      D.farming = true; D.farmSecs = 0; D.recheck = false;
      D.blocked = E.timeout ? "Pas assez de dégâts : il faut le battre en 30 tours." : "Ton équipe tombe avant lui : plus de défense, de PV, un soigneur ou son point faible.";
      const g = guardianOf(D.floor);
      if (g.weakEl.length) D.blocked += ` Point faible : ${g.weakEl.map((e) => R.ELEMENT_NAMES[e] || e).join(", ")}.`;
      const free = (H.freePoints ? H.freePoints(s) : 0);
      if (free > 0) D.blocked += ` Il te reste ${free} point${free > 1 ? "s" : ""} d'arbre à dépenser (onglet Équipe).`;
      H.addLog(s, `Le gardien de l'étage ${D.floor} est trop fort : ${D.blocked}`, now);
    } else {
      if (D.floor > 1 && !D.farming) D.floor--;
      D.kills = 0;
      if (!D.lastRetreatLog || now - D.lastRetreatLog > 60000) { D.lastRetreatLog = now; H.addLog(s, `Ton équipe est à bout de forces : elle recule à l'étage ${D.floor}.`, now); }
    }
  }
}

// components to the inventory; the épique ones and better are announced
function giveComps(s, H, comps, now, gains) {
  if (!s.comps) s.comps = {};
  Object.entries(comps).forEach(([id, n]) => {
    s.comps[id] = (s.comps[id] || 0) + n;
    const c = FORGE.compById[id];
    if (gains) gains.comps = (gains.comps || 0) + n;
    if (c && ["epique", "legendaire", "mythique"].includes(c.rarity)) H.addLog(s, `Butin : ${c.name} (${FORGE.D.RARITY_NAMES[c.rarity]}) !`, now);
  });
}
// the end of a map: the CHEST (components, a sure weapon, most of the game's Orbs, the Secret unit's chance)
function finishMap(s, H, now, won) {
  const m = s.maps.active;
  s.maps.active = null;
  s.dungeon.hp = {};
  if (!won) { H.addLog(s, `Carte palier ${m.tier} ratée : ton équipe est tombée (étape ${m.step + 1}/${MAP_PACKS + 1}).`, now); return; }
  const loot = mapLoot(m.mods);
  const { r, done } = H.rngOf(s);
  const box = LOOT.chest(m.tier, loot, ZONES.indexOf(zoneOf(m.floor)), r);
  const w = LOOT.randomWeapon(H.uid(s, "w"), "chest", r, m.tier, m.floor);
  const arm = r() < 0.5 ? ARMOR.random(H.uid(s, "a"), "chest", r, m.tier, m.floor) : null; // 1 chest in 2: an armour piece
  const jw = m.tier >= 3 && r() < 0.15 ? ARMOR.randomRadiusJewel(H.uid(s, "j"), "chest", r, m.tier) // a radius jewel (palier 3+)
    : r() < 0.35 + 0.03 * m.tier ? ARMOR.randomJewel(H.uid(s, "j"), "chest", r, m.tier) : null; // a jewel for the tree sockets
  done();
  if (jw) { s.jewels.push(jw); H.addLog(s, `Joyau trouvé dans le coffre : ${ARMOR.jewelName(jw)} (${R.QUALITIES[jw.quality].name}) !`, now); }
  giveEnch(s, H, { scrolls: 1 + Math.floor(m.tier / 2), chaos: 0.35 + 0.05 * m.tier, seal: 0.2, core: 0.08 + 0.02 * m.tier }, now);
  if (arm) { s.armors.push(arm); H.addLog(s, `Armure trouvée : ${ARMOR.name(arm)} (${R.QUALITIES[arm.quality].name}) dans le coffre !`, now); }
  s.orbs += box.orbs;
  s.weapons.push(w);
  s.maps.done = (s.maps.done || 0) + 1;
  s.maps.best = Math.max(s.maps.best || 0, m.tier);
  H.addLog(s, `Carte palier ${m.tier} terminée ! Coffre : +${box.orbs} Orbes, ${FORGE.name(w)} (${R.QUALITIES[w.quality].name}) et des composants (butin +${loot} %)`, now);
  giveComps(s, H, box.comps, now, null);
  H.dropUnique(s, now, 5 + m.tier + loot / 10, `carte palier ${m.tier}`);
  H.dropRenown(s, now, 20 + 3 * m.tier, `carte palier ${m.tier}`, m.floor);
  // the harder the map, the better the chance of the Secret unit (during its event)
  H.secretRoll(s, now, box.secretPct, `carte palier ${m.tier}`);
}

const compCount = (s) => Object.values(s.comps || {}).reduce((a, b) => a + b, 0);
// Enchanteur materials (server.js ench* actions): o = { scrolls: n, chaos/seal/core: chance }
function giveEnch(s, H, o, now) {
  const PSD = require("../data/passives");
  const fams = Object.keys(PSD.FAMILIES), got = [];
  const { r, done } = H.rngOf(s);
  s.ench = s.ench || { scroll: {}, chaos: 0, seal: 0, core: 0, dust: 0 };
  for (let i = 0; i < (o.scrolls || 0); i++) { const f = fams[Math.floor(r() * fams.length)]; s.ench.scroll[f] = (s.ench.scroll[f] || 0) + 1; got.push("parchemin " + PSD.FAMILIES[f].name); }
  if (r() < (o.chaos || 0)) { s.ench.chaos++; got.push("Orbe de chaos"); }
  if (r() < (o.seal || 0)) { s.ench.seal++; got.push("Rune de scellé"); }
  if (r() < (o.core || 0)) { s.ench.core++; got.push("Noyau raffiné"); }
  done();
  if (got.length) H.addLog(s, "Butin : " + got.join(", "), now);
}
// the guardian of a floor (its zone's boss): name and weak elements, shown before the fight
function guardianOf(floor) {
  const g = Math.ceil(floor / 10) * 10, z = zoneOf(g), zi = ZONES.indexOf(z);
  const def = z.monsters.find((m) => m.name === ZONE_BOSS[zi]) || z.monsters[0];
  const look = GUARDIANS[zi];
  return { floor: g, name: look ? look.name : def.name, img: look ? look.img : "monster-" + def.img + ".png", weakEl: (def.weakEl || []).filter((e) => !(def.resistEl || []).includes(e)), resistEl: def.resistEl || [] };
}
// time passes: play the encounters one after the other
// away = the game is closed: fights count at their old length (E.base), see PACE
function fight(s, secs, now, gains, H, away) {
  const D = s.dungeon;
  if (secs <= 0 || !s.team.length) return;
  let ms = secs * 1000, sims = 0;
  const t0 = Date.now();
  const recent = []; // {dur, gold, xp, kills} of the last encounters (to average the rest)
  while (ms > 0) {
    if (!D.enc) {
      // CPU budget (the server is shared with the room games): at most MAX_SIM encounters or
      // 400 ms, the rest is averaged. A map in progress is still finished (9 packs at most).
      const inMap = !!(s.maps && s.maps.active);
      if (!inMap && (sims >= MAX_SIM || (sims > 20 && Date.now() - t0 > 400))) break;
      if (inMap && sims >= MAX_SIM + MAP_PACKS + 1) break;
      D.enc = newEncounter(s, H);
      if (!D.enc) return;
      sims++;
    }
    const E = D.enc;
    const r = away && E.base ? E.dur / E.base : 1; // fight-ms per real ms
    const take = Math.min(ms * r, E.left);
    E.left -= take; ms = Math.max(0, ms - take / r);
    if (D.farming && !E.map) D.farmSecs = (D.farmSecs || 0) + take / 1000;
    if (E.left > 0) break;
    const before = { gold: s.gold, kills: s.stats.kills, comps: compCount(s), weapons: s.weapons.length };
    finishEncounter(s, H, E, now, gains);
    if (!E.map) recent.push({ dur: away && E.base ? E.base : E.dur, gold: s.gold - before.gold, kills: s.stats.kills - before.kills, xp: E.win ? 1 : 0,
      comps: compCount(s) - before.comps, weapons: s.weapons.length - before.weapons, floor: E.floor });
    if (recent.length > 40) recent.shift();
    D.enc = null;
  }
  // too long away: the rest is counted at the average rate (no new floors)
  if (ms > 0 && recent.length) {
    const dur = recent.reduce((a, x) => a + x.dur, 0);
    const k = ms / dur;
    const gold = Math.round(recent.reduce((a, x) => a + x.gold, 0) * k);
    const kills = Math.round(recent.reduce((a, x) => a + x.kills, 0) * k);
    const floor = D.farming ? Math.max(1, D.floor - 1) : D.floor;
    const xp = Math.round(R.killRewards(floor, H.teamUnits(s)).xp * kills);
    s.gold += gold; s.stats.kills += kills;
    if (gains) { gains.gold += gold; gains.kills += kills; }
    H.bumpDaily(s, "kills", kills, now);
    giveXp(s, H, xp, now, gains);
    // the loot of the averaged time too (components and weapons, at the same rate)
    const nComps = Math.round(recent.reduce((a, x) => a + x.comps, 0) * k);
    const nWeapons = recent.reduce((a, x) => a + x.weapons, 0) * k;
    const { r, done } = H.rngOf(s);
    const zone = ZONES.indexOf(zoneOf(floor)), comps = {};
    for (let i = 0; i < Math.min(500, nComps); i++) { const id = LOOT.pickComponent(LOOT.rollRarity("normal", r, 0, floor), zone, r, {}); comps[id] = (comps[id] || 0) + 1; }
    const weapons = [];
    for (let i = 0; i < Math.min(20, Math.floor(nWeapons) + (r() < nWeapons % 1 ? 1 : 0)); i++) weapons.push(LOOT.randomWeapon(H.uid(s, "w"), "fight", r, 0, floor));
    done();
    giveComps(s, H, comps, now, gains);
    weapons.forEach((w) => { s.weapons.push(w); H.addLog(s, `Arme trouvée : ${FORGE.name(w)} (${R.QUALITIES[w.quality].name}) !`, now); });
  }
  // always a fight on screen
  if (!D.enc) D.enc = newEncounter(s, H);
}

// the player triggers the ultimate: replay the current encounter up to now, then everybody's skill
function triggerUlt(s) {
  const D = s.dungeon, E = D.enc;
  if (!E || E.left <= 0) return "Pas de combat en cours.";
  if ((D.ult || 0) < ULT_MAX) return "La jauge d'ultime n'est pas pleine.";
  const elapsed = E.dur - E.left;
  const next = E.events.find((e) => e.at > elapsed);
  if (!next || E.events.some((e) => e.t === "end" && e.at <= elapsed)) return "Le combat est déjà fini.";
  if (E.ults.includes(next.k)) return "Ultime déjà lancé.";
  E.ults.push(next.k);
  const res = simulate(E.setup, E.seed, E.ults);
  Object.assign(E, res);
  E.left = Math.max(300, res.dur - elapsed);
  D.ult = 0;
  return null;
}

// a map run starts
function startMap(s, tier, mods) {
  if (s.dungeon.best < MAP_UNLOCK) return `Les cartes s'ouvrent après l'étage ${MAP_UNLOCK}.`;
  if (s.maps.active) return "Une carte est déjà en cours.";
  if (!s.team.length) return "Mets au moins 1 personnage dans l'équipe.";
  tier = Math.floor(Number(tier) || 0);
  if (tier < 1 || tier > (s.maps.best || 0) + 1 || tier > 20) return "Palier pas encore débloqué.";
  mods = [...new Set((mods || []).filter((m) => MAP_MODS[m]))].slice(0, 4);
  const cost = mapCost(tier);
  if (s.gold < cost) return `Il faut ${cost} or.`;
  s.gold -= cost;
  s.maps.active = { tier, mods, step: 0, floor: mapFloor(tier) };
  s.maps.last = { tier, mods };
  s.dungeon.enc = null; s.dungeon.hp = {};
  return null;
}

// what the phone needs to play the current encounter
function encView(s, now) {
  const E = s.dungeon.enc;
  if (!E) return null;
  const unit = (u) => ({ uid: u.uid, name: u.name, hp: u.hp, maxHp: u.maxHp, row: u.row, cls: u.cls, art: u.art || null, img: u.img || null,
    rare: !!u.rare, boss: !!u.boss, affixes: (u.affixes || []).map((a) => R.AFFIXES[a].name), weakEl: u.weakEl || [], resistEl: u.resistEl || [], immune: u.immune || [],
    shield: u.boss && u.boss.shield ? u.boss.shield : null });
  const L = limits(E.setup);
  return { id: E.id, floor: E.floor, guardian: E.guardian, map: E.map, dur: E.dur, elapsed: E.dur - E.left, win: E.win,
    maxRounds: L.maxRounds, enrageAt: L.enrageAt,
    team: E.setup.team.map(unit), foes: E.setup.foes.map(unit), events: E.events };
}

module.exports = { PACE, guardianOf, ZONES, zoneOf, MAP_MODS, MAP_UNLOCK, MAP_PACKS, mapFloor, mapCost, mapLoot, PER_FLOOR, ULT_MAX,
  makeFoe, makePack, simulate, limits, newEncounter, fight, triggerUlt, startMap, encView };
