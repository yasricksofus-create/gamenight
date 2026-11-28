// save.js -- Gacha MAX: the player's SAVE (what is stored in the profile) and the
// time-based progress (dungeon, mine, forge, offline gains). Server side only.
// Shared by the incremental part (gachamax/server.js) and the arena
// (gachamax-arene/server.js reads the units, and writes raid rewards).
const R = require("./rules");
const ROSTER = require("../data/roster");
const EVENTS = require("../data/events");
const UNIQUES = require("../data/uniques");
const TREE = require("./tree");
const uniqueById = (id) => UNIQUES.find((u) => u.id === id) || null;
// A unique weapon keeps a copy of its name and bonus (refreshed from data/uniques.js on load).
function stampUnique(w, def) { w.uname = def.name; w.ubonus = def.bonus || {}; w.utext = def.text || ""; return w; }
// Rare loot: `pct` % chance to get a unique weapon the player doesn't have yet.
function dropUnique(s, now, pct, why) {
  if (Math.random() * 100 >= pct) return null;
  const missing = UNIQUES.filter((u) => !s.weapons.some((w) => w.unique === u.id));
  if (!missing.length) return null;
  const def = missing[Math.floor(Math.random() * missing.length)];
  const w = stampUnique({ id: uid(s, "w"), type: def.type, tier: R.TIERS.length - 1, quality: R.QUALITIES.length - 1, plus: 0, unique: def.id }, def);
  s.weapons.push(w);
  addLog(s, `ARME UNIQUE ! ${def.name} (${why}) : ${def.text}`, now);
  return w;
}
const rosterById = (id) => ROSTER.find((e) => e.id === id) || null;

// ---------- gacha events (data/events.js) ----------
const dayStart = (d) => Date.parse(d + "T00:00:00Z");
function activeEvents(now) {
  return EVENTS.filter((ev) => rosterById(ev.unit) && dayStart(ev.start) <= now && now < dayStart(ev.end));
}
// Give a gacha unit to the player (a duplicate becomes fragments). Returns what happened.
function grantUnit(s, e, now) {
  const t = R.rarityOf(e.rarity);
  const owned = s.gacha.find((g) => g.rosterId === e.id);
  if (owned) { s.fragments[e.id] = (s.fragments[e.id] || 0) + t.frag; return { dup: true, frag: t.frag }; }
  s.gacha.push({ id: uid(s, "g"), rosterId: e.id, awaken: 0, weaponId: null, level: 1, xp: 0 });
  return { dup: false };
}
// The Secret unit of a running event: `pct` % chance to get it (boss, pull, forge…).
function secretRoll(s, now, pct, why) {
  for (const ev of activeEvents(now)) {
    const e = rosterById(ev.unit);
    if (R.rarityOf(e.rarity).id !== "secret" || Math.random() * 100 >= pct) continue;
    const g = grantUnit(s, e, now);
    addLog(s, g.dup ? `SECRET : ${e.name} encore une fois (${why}) ! +${g.frag} fragments` : `SECRET !!! ${e.name} te rejoint (${why}) !`, now);
    return Object.assign({ dup: g.dup }, e);
  }
  return null;
}

const SAVE_VERSION = 1;

function emptySave(now) {
  return {
    v: SAVE_VERSION, seed: (Math.random() * 4294967296) >>> 0, t: now, createdAt: now, uidSeq: 0,
    gold: 50, orbs: 10, mats: { cuivre: 0, fer: 0, argent: 0, mithril: 0, cristal: 0 },
    chars: [], gacha: [], fragments: {}, pity: 0,
    team: [], weapons: [], forge: { job: null },
    dungeon: { floor: 1, kills: 0, mhp: null, best: 0, farming: false, blocked: null, recheck: true, thp: null, retreats: 0 },
    mine: { depth: 1, pick: 1, carts: 1, slots: 0, miners: [], secretClock: 0 },
    daily: { day: "", list: [], bonus: false },
    stats: { kills: 0, taps: 0, ore: 0, pulls: 0, forged: 0, raids: 0 },
    tap: { budget: 20, t: now },
    log: [],
  };
}
// Older / damaged saves are repaired field by field (never thrown away).
function normalize(s, now) {
  const e = emptySave(now);
  if (!s || typeof s !== "object") return e;
  for (const k of Object.keys(e)) if (s[k] === undefined || s[k] === null) s[k] = e[k];
  for (const k of ["mats", "dungeon", "mine", "daily", "stats", "tap", "forge"]) s[k] = Object.assign({}, e[k], s[k]);
  // unique weapons: name and bonus follow data/uniques.js
  s.weapons.forEach((w) => { if (w.unique) { const def = uniqueById(w.unique); if (def) stampUnique(w, def); } });
  // gacha units used to have a fixed level: they keep it and now level up from there
  s.gacha.forEach((g) => {
    if (g.level == null) { const e = rosterById(g.rosterId); g.level = e ? R.rarityOf(e.rarity).level : 1; }
    if (g.xp == null) g.xp = 0;
  });
  // awakening tree: a list of node ids, always a connected path within the unit's points
  const fixTree = (u, cls, kind) => {
    u.tree = TREE.clean(cls, Array.isArray(u.tree) ? u.tree : []);
    const pts = TREE.points({ cls, level: u.level, kind, awaken: u.awaken });
    if (u.tree.length > pts) u.tree = TREE.clean(cls, u.tree.slice(0, pts));
  };
  s.chars.forEach((c) => fixTree(c, c.cls, "created"));
  s.gacha.forEach((g) => { const e = rosterById(g.rosterId); if (e) fixTree(g, e.cls, "gacha"); });
  s.v = SAVE_VERSION;
  return s;
}
const uid = (s, p) => p + (++s.uidSeq).toString(36);
const rngOf = (s) => { const r = R.rng(s.seed); return { r, done: () => { s.seed = r.state(); } }; };
function addLog(s, text, now) { s.log.unshift({ at: now, text }); if (s.log.length > 25) s.log.length = 25; }

// ---------- every unit the player owns, in "unit source" form ----------
function weaponOf(s, id) { return id ? s.weapons.find((w) => w.id === id) || null : null; }
function unitSources(s) {
  const out = [];
  s.chars.forEach((c) => { const t = TREE.apply(c.stats, c.tree); out.push({ id: c.id, name: c.name, cls: c.cls, stats: t.stats, perks: t.perks, tree: c.tree || [], level: c.level,
    kind: "created", weapon: weaponOf(s, c.weaponId), weaponId: c.weaponId, art: c.art || null }); });
  s.gacha.forEach((g) => {
    const e = rosterById(g.rosterId);
    if (!e) return;
    const t = TREE.apply(R.gachaStats(e, g.awaken, g.level || 1), g.tree);
    out.push({ id: g.id, name: e.name, cls: e.cls, stats: t.stats, perks: t.perks, tree: g.tree || [], level: g.level || 1,
      kind: "gacha", rarity: e.rarity, awaken: g.awaken, rosterId: e.id, weapon: weaponOf(s, g.weaponId), weaponId: g.weaponId, art: e.art || null });
  });
  return out;
}
function teamUnits(s) {
  const src = unitSources(s);
  return s.team.map((id) => src.find((u) => u.id === id)).filter(Boolean).map((u) => R.makeUnit(u));
}
function minerUnits(s) {
  const src = unitSources(s);
  return s.mine.miners.map((id) => src.find((u) => u.id === id)).filter(Boolean).map((u) => R.makeUnit(u));
}

// ---------- daily challenges ----------
function refreshDaily(s, now) {
  const day = R.dayKey(now);
  if (s.daily.day !== day) s.daily = { day, list: R.dailyFor(day), bonus: false };
}
function bumpDaily(s, id, n, now) {
  refreshDaily(s, now);
  s.daily.list.forEach((c) => {
    if (c.id !== id || c.done) return;
    c.progress = Math.min(c.goal, c.progress + n);
    if (c.progress >= c.goal) { c.done = true; s.orbs += R.DAILY_REWARD; addLog(s, `Défi réussi : ${c.text} (+${R.DAILY_REWARD} Orbes)`, now); secretRoll(s, now, R.GACHA.secretOther, "défi du jour"); }
  });
  if (!s.daily.bonus && s.daily.list.length && s.daily.list.every((c) => c.done)) {
    s.daily.bonus = true; s.orbs += R.DAILY_BONUS; addLog(s, `Tous les défis du jour ! (+${R.DAILY_BONUS} Orbes)`, now);
  }
}

// ---------- dungeon fight over `secs` seconds ----------
// The team has ONE health bar (sum of its HP). The monster hurts it, healers heal
// it. At 0 the team steps back one floor, heals fully and starts again.
function fight(s, secs, now, gains) {
  const team = teamUnits(s);
  if (!team.length || secs <= 0) return;
  const D = s.dungeon;
  const { r, done } = rngOf(s);
  let guard = 0, retreatLogged = false;
  const levelOf = (id) => { const c = s.chars.find((x) => x.id === id); if (c) return { u: c, max: R.MAX_LEVEL, gacha: false };
    const g = s.gacha.find((x) => x.id === id); return g ? { u: g, max: R.gachaMaxLevel(g.awaken), gacha: true } : null; };
  const growing = () => s.team.map(levelOf).filter((x) => x && x.u.level < x.max);
  const heal = (maxHp, amount) => { D.thp = R.clamp(D.thp + amount, 0, maxHp); };
  while (secs > 1e-9 && guard++ < 20000) {
    const bossFloor = D.floor % R.DUNGEON.bossEvery === 0;
    // the guardian is (re)checked when something changed, and every minute of training
    if (bossFloor && D.farming && (D.farmSecs || 0) >= 60) { D.farmSecs = 0; D.recheck = true; }
    if (bossFloor && D.recheck) {
      const chk = R.bossCheck(teamUnits(s), R.monster(D.floor));
      D.recheck = false;
      if (!chk.ok) {
        if (!D.farming || D.blocked !== chk.reason) addLog(s, `Le gardien de l'étage ${D.floor} est trop fort : ${chk.reason}`, now);
        D.farming = true; D.blocked = chk.reason; D.mhp = null;
      } else {
        if (D.farming) { D.farming = false; D.mhp = null; addLog(s, `Ton équipe est prête : elle affronte le gardien de l'étage ${D.floor} !`, now); }
        D.blocked = null;
        D.thp = null; // the guardian waits until the team is rested
      }
    }
    const floor = D.farming ? Math.max(1, D.floor - 1) : D.floor;
    const m = R.monster(floor);
    const units = teamUnits(s);
    const dps = R.teamDps(units, m);
    if (dps <= 0) break;
    const sus = R.teamSustain(units, m);
    if (D.thp == null) D.thp = sus.maxHp;
    D.thp = Math.min(D.thp, sus.maxHp);
    const loss = sus.lossPerSec;
    if (D.mhp == null || D.mhp <= 0 || D.mhp > m.hp) D.mhp = m.hp;
    const tFirst = D.mhp / dps;
    const tDown = loss > 0 ? D.thp / loss : Infinity;
    // the team falls before this monster (or before the time is up)
    if (tDown < Math.min(tFirst, secs)) {
      secs -= tDown;
      if (D.farming) D.farmSecs = (D.farmSecs || 0) + tDown;
      D.thp = sus.maxHp; D.mhp = null; D.kills = 0; D.retreats = (D.retreats || 0) + 1;
      if (!D.farming && bossFloor) { D.farming = true; D.blocked = "Ton équipe tombe avant lui : plus de défense, de PV ou un soigneur."; D.farmSecs = 0; }
      else if (!D.farming && D.floor > 1) { D.floor--; D.recheck = true; }
      if (gains) gains.retreats = (gains.retreats || 0) + 1;
      if (!retreatLogged) { retreatLogged = true; addLog(s, `Ton équipe est à bout de forces : elle recule à l'étage ${D.farming ? floor : D.floor} pour se soigner.`, now); }
      continue;
    }
    if (tFirst > secs) { D.mhp -= dps * secs; heal(sus.maxHp, -loss * secs); if (D.farming) D.farmSecs = (D.farmSecs || 0) + secs; secs = 0; break; }
    secs -= tFirst;
    if (D.farming) D.farmSecs = (D.farmSecs || 0) + tFirst;
    heal(sus.maxHp, -loss * tFirst);
    const full = m.hp / dps;
    const rw = R.killRewards(floor, units);
    // how many MORE monsters can we chain before something changes?
    const perFloor = floor % R.DUNGEON.bossEvery === 0 ? 1 : R.DUNGEON.perFloor;
    let more = Math.floor(secs / full);
    if (!D.farming) more = Math.min(more, perFloor - D.kills - 1);
    if (loss > 0) more = Math.min(more, Math.floor(D.thp / (loss * full)));
    growing().forEach(({ u }) => {
      more = Math.min(more, Math.max(0, Math.ceil((R.xpToNext(u.level) - u.xp) / rw.xp) - 1));
    });
    if (D.farming) more = Math.min(more, Math.max(0, Math.floor((60 - (D.farmSecs || 0)) / full))); // recheck every minute
    more = Math.max(0, Math.min(more, 100000));
    const k = 1 + more;
    secs -= more * full;
    if (D.farming) D.farmSecs = (D.farmSecs || 0) + more * full;
    heal(sus.maxHp, -loss * full * more);
    D.mhp = m.hp;
    s.gold += rw.gold * k;
    s.stats.kills += k;
    if (gains) { gains.gold += rw.gold * k; gains.kills += k; }
    bumpDaily(s, "kills", k, now);
    let leveled = false;
    s.team.map(levelOf).filter(Boolean).forEach(({ u, max, gacha }) => {
      const ups = gacha ? R.giveXpGacha(u, rw.xp * k, max) : R.giveXp(u, rw.xp * k, r);
      const name = gacha ? (rosterById(u.rosterId) || {}).name : u.name;
      ups.forEach((x) => { leveled = true; if (gains) gains.levels++; addLog(s, `${name} passe niveau ${x.level} !`, now); });
    });
    if (leveled && D.farming) D.recheck = true;
    if (!D.farming) {
      D.kills += k;
      if (D.kills >= perFloor) {
        D.kills = 0;
        const cleared = D.floor;
        if (cleared % R.DUNGEON.bossEvery === 0) secretRoll(s, now, R.GACHA.secretBoss, "gardien vaincu");
        if (cleared > D.best && cleared % R.DUNGEON.bossEvery === 0) dropUnique(s, now, R.UNIQUE_DROP.guardian, `gardien de l'étage ${cleared}`);
        if (cleared > D.best) {
          D.best = cleared;
          if (cleared % 10 === 0) { s.orbs += 10; addLog(s, `Gardien de l'étage ${cleared} vaincu ! +10 Orbes`, now); }
          else if (cleared % 5 === 0) { s.orbs += 2; addLog(s, `Étage ${cleared} atteint : +2 Orbes`, now); }
          bumpDaily(s, "floors", 1, now);
          if (gains) gains.floors++;
        }
        D.floor++;
        D.recheck = true;
        D.blocked = null;
        D.mhp = null;
        heal(sus.maxHp, sus.maxHp * R.DUNGEON.restOnFloor); // a short rest between floors
      }
    }
  }
  done();
}

// ---------- the whole world moves forward to `now` ----------
function advance(s, now) {
  refreshDaily(s, now);
  const dt = R.clamp(now - (s.t || now), 0, R.OFFLINE_MAX_MS);
  s.t = now;
  const secs = dt / 1000;
  const gains = { secs, gold: 0, kills: 0, floors: 0, levels: 0, ore: 0, forged: null };
  // forge
  if (s.forge.job && now >= s.forge.job.endsAt) {
    const j = s.forge.job;
    const w = { id: uid(s, "w"), type: j.type, tier: j.tier, quality: j.quality, plus: 0 };
    s.weapons.push(w); s.forge.job = null; s.stats.forged++;
    gains.forged = w;
    addLog(s, `Forge : ${R.weaponStats(w, j.type).name} (${R.QUALITIES[w.quality].name}) terminée !`, now);
    bumpDaily(s, "forge", 1, now);
    secretRoll(s, now, R.GACHA.secretOther, "forge");
  }
  // mine
  if (secs > 0) {
    const rates = R.mineRates(s.mine, minerUnits(s));
    const cap = R.mineCap(s.mine);
    let ore = 0;
    for (const id of Object.keys(rates)) {
      const before = s.mats[id] || 0;
      const after = Math.min(cap, before + rates[id] * secs);
      s.mats[id] = after; ore += Math.max(0, after - before);
    }
    gains.ore = ore;
    s.stats.ore += ore;
    const whole = Math.floor(s.stats.ore) - Math.floor(s.stats.ore - ore);
    if (whole > 0) bumpDaily(s, "ore", whole, now);
    // every full hour of mining: a chance for the Secret unit of an event
    s.mine.secretClock = (s.mine.secretClock || 0) + secs;
    while (s.mine.secretClock >= 3600) { s.mine.secretClock -= 3600; if (secretRoll(s, now, R.GACHA.secretOther, "mine")) break; }
  }
  // dungeon
  fight(s, secs, now, gains);
  return gains;
}

// What the phone needs to draw (the save + computed numbers).
function view(s, now) {
  const src = unitSources(s);
  const team = teamUnits(s);
  const D = s.dungeon;
  const floor = D.farming ? Math.max(1, D.floor - 1) : D.floor;
  const m = R.monster(floor);
  const dps = R.teamDps(team, m);
  const units = src.map((u) => {
    const unit = R.makeUnit(u);
    const ch = u.kind === "created" ? s.chars.find((c) => c.id === u.id) : null;
    const g = u.kind === "gacha" ? s.gacha.find((x) => x.id === u.id) : null;
    return Object.assign({}, u, {
      className: unit.className, weaponType: unit.weaponType, weaponName: unit.weapon.name, might: unit.weapon.might,
      weaponIcon: u.weapon ? (u.weapon.unique ? "weapon-" + u.weapon.unique + ".png" : "weapon-" + u.weapon.type + "-" + R.TIERS[u.weapon.tier].id + ".png") : null,
      xp: ch ? ch.xp : g ? g.xp : null, xpNext: ch || g ? R.xpToNext(u.level) : null,
      maxLevel: ch ? R.MAX_LEVEL : g ? R.gachaMaxLevel(g.awaken) : null,
      canPromote: ch ? R.canPromote(ch) : false, promos: ch && R.canPromote(ch) ? R.CLASSES[ch.cls].promo : [],
      inTeam: s.team.includes(u.id), mining: s.mine.miners.includes(u.id),
      fragments: u.rosterId ? (s.fragments[u.rosterId] || 0) : 0,
      treePoints: TREE.points(u), treeFree: TREE.points(u) - u.tree.length, treeSector: TREE.sectorOf(u.cls), treeReset: TREE.resetCost(u.tree.length),
      treeSum: TREE.summary(u.tree),
    });
  });
  return {
    gold: Math.floor(s.gold), orbs: s.orbs, mats: Object.fromEntries(Object.entries(s.mats).map(([k, v]) => [k, Math.floor(v)])),
    units, team: s.team, weapons: s.weapons.map((w) => Object.assign({}, w, { name: R.weaponStats(w, w.type).name,
      icon: w.unique ? "weapon-" + w.unique + ".png" : "weapon-" + w.type + "-" + R.TIERS[w.tier].id + ".png",
      stats: R.weaponStats(w, w.type), quality: w.quality, owner: (src.find((u) => u.weaponId === w.id) || {}).id || null })),
    forge: s.forge.job ? Object.assign({}, s.forge.job, { left: Math.max(0, s.forge.job.endsAt - now) }) : null,
    dungeon: { floor: D.floor, fighting: floor, kills: D.kills, perFloor: floor % 10 === 0 ? 1 : R.DUNGEON.perFloor,
      best: D.best, farming: D.farming, blocked: D.blocked, monster: { name: m.name, hp: m.hp, cur: Math.max(0, Math.round(D.mhp == null ? m.hp : D.mhp)), boss: !!m.boss },
      dps: Math.round(dps * 10) / 10, tapDamage: Math.round(dps * R.DUNGEON.roundSeconds * R.DUNGEON.tapShare * 10) / 10,
      team: (() => { const sus = R.teamSustain(team, m); return { hp: Math.round(D.thp == null ? sus.maxHp : Math.min(D.thp, sus.maxHp)), max: sus.maxHp,
        lossPerSec: Math.round(sus.lossPerSec * 100) / 100, hit: Math.round(sus.hit * 10) / 10, heal: Math.round(sus.heal * 10) / 10 }; })() },
    mine: Object.assign({}, s.mine, { rates: R.mineRates(s.mine, minerUnits(s)), cap: R.mineCap(s.mine),
      costs: { pick: R.mineUpgradeCost(s.mine, "pick"), carts: R.mineUpgradeCost(s.mine, "carts"), slots: R.mineUpgradeCost(s.mine, "slots"), depth: R.mineUpgradeCost(s.mine, "depth") } }),
    pity: s.pity, fragments: s.fragments,
    events: activeEvents(now).map((ev) => { const e = rosterById(ev.unit); return { id: ev.id, name: ev.name, text: ev.text || "", end: ev.end, boost: ev.boost || 0,
      unit: { id: e.id, name: e.name, cls: e.cls, rarity: R.rarityOf(e.rarity).id, art: e.art || null, owned: s.gacha.some((g) => g.rosterId === e.id) } }; }), daily: s.daily, stats: s.stats, log: s.log.slice(0, 12),
    createSlots: R.CREATE_UNLOCK.map((need, i) => ({ unlocked: D.best >= need, need, used: !!s.chars[i] })),
    now,
  };
}

module.exports = { TREE, UNIQUES, dropUnique, activeEvents, grantUnit, secretRoll, emptySave, normalize, advance, fight, view, unitSources, teamUnits, rosterById, ROSTER, uid, rngOf, addLog, bumpDaily, refreshDaily, weaponOf, SAVE_VERSION };
