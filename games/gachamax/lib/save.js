// save.js -- Gacha MAX: the player's SAVE (what is stored in the profile) and the
// time-based progress (dungeon, mine, forge, offline gains). Server side only.
// Shared by the incremental part (gachamax/server.js) and the arena
// (gachamax-arene/server.js reads the units, and writes raid rewards).
const R = require("./rules");
const ROSTER = require("../data/roster");
const EVENTS = require("../data/events");
const UNIQUES = require("../data/uniques");
const ARMOR = require("./armor");
const ASC = require("../data/ascend");
const TREE = require("./tree");
const DG = require("./dungeon");
const FORGE = require("./forge");
const uniqueById = (id) => UNIQUES.find((u) => u.id === id) || null;
// A unique weapon keeps a copy of its name and bonus (refreshed from data/uniques.js on load).
function stampUnique(w, def) { w.uname = def.name; w.ubonus = def.bonus || {}; w.utext = def.text || ""; w.upassive = def.passive || (def.bonus && def.bonus.passive) || null; w.signature = def.signature || null; w.signame = def.signature ? (ROSTER.find((e) => e.id === def.signature) || {}).name || null : null; return w; } // (bonus.passive: the old place, it was never read: fixed)
// Rare loot: `pct` % chance to get a unique weapon the player doesn't have yet.
function dropUnique(s, now, pct, why) {
  if (Math.random() * 100 >= pct) return null;
  const missing = UNIQUES.filter((u) => !s.weapons.some((w) => w.unique === u.id));
  const missingA = ARMOR.allUniques().filter((x) => !(s.armors || []).some((a) => a.unique === x.passive));
  if (!missing.length && !missingA.length) return null;
  // half of the time a unique ARMOUR piece (sets), when some are missing
  if (missingA.length && (!missing.length || Math.random() < 0.5)) {
    const x = missingA[Math.floor(Math.random() * missingA.length)];
    const a = ARMOR.uniquePiece(uid(s, "a"), x.set, x.slot);
    s.armors.push(a);
    const P = require("../data/passives").BY_ID[x.passive];
    addLog(s, `ARMURE UNIQUE ! ${ARMOR.name(a)} (${why})${P ? " : " + P.text.replace(/^UNIQUE : /, "") : ""}`, now);
    return a;
  }
  // during the event of a special unit, its SIGNATURE weapon comes out more often (1 time in 3)
  const evUnits = activeEvents(now).map((ev) => ev.unit);
  const sig = missing.find((u) => u.signature && evUnits.includes(u.signature));
  const def = sig && Math.random() < 0.35 ? sig : missing[Math.floor(Math.random() * missing.length)];
  const w = stampUnique({ id: uid(s, "w"), type: def.type, tier: R.TIERS.length - 1, quality: R.QUALITIES.findIndex((q) => q.id === "legendaire"), plus: 0, unique: def.id }, def);
  s.weapons.push(w);
  addLog(s, `ARME UNIQUE ! ${def.name} (${why}) : ${def.text}`, now);
  return w;
}
// RENOWNED items (data/renown.js): `pct` % chance of a named weapon or armour piece
// with its fixed pair of passives. Not unique: the same one can drop again.
function dropRenown(s, now, pct, why, floor) {
  if (Math.random() * 100 >= pct) return null;
  const RN = require("../data/renown").LIST;
  const def = RN[Math.floor(Math.random() * RN.length)];
  const { r, done } = rngOf(s);
  const tier = Math.min(R.TIERS.length - 1, Math.floor((floor || 1) / 12) + 1);
  const quality = r() < 0.25 ? 4 : 3; // Épique, sometimes Légendaire
  let it;
  if (def.kind === "weapon") { it = FORGE.makeWeapon(uid(s, "w"), def.base, tier, quality, [], r); it.passives = def.passives.slice(); it.renown = def.id; s.weapons.push(it); }
  else { it = ARMOR.make(uid(s, "a"), def.slot, def.armor, tier, quality, [], r); it.passives = def.passives.slice(); it.renown = def.id; s.armors.push(it); }
  done();
  const PS = require("../data/passives");
  addLog(s, `RENOMMÉ ! ${def.name} (${why}) : ${def.passives.map((id) => PS.BY_ID[id].name).join(" + ")}`, now);
  return it;
}
const rosterById = (id) => ROSTER.find((e) => e.id === id) || null;

// ---------- gacha events (data/events.js) ----------
const dayStart = (d) => Date.parse(d + "T00:00:00Z");
function activeEvents(now) {
  return EVENTS.filter((ev) => rosterById(ev.unit) && dayStart(ev.start) <= now && now < dayStart(ev.end));
}
// CATCH-UP: a gacha unit is never far behind your best hero. Its rarity says how close
// (R.RARITIES catch: Commun 50 %, Légendaire 80 %, Secret 100 % of the best level).
function catchUp(s) {
  const best = Math.max(1, ...s.chars.map((c) => c.level || 1), ...s.gacha.map((g) => g.level || 1));
  s.gacha.forEach((g) => {
    const e = rosterById(g.rosterId); if (!e) return;
    const want = Math.min(R.gachaMaxLevel(g.awaken), Math.floor(best * (R.rarityOf(e.rarity).catch || 0)));
    if ((g.level || 1) < want) { g.level = want; g.xp = 0; }
  });
}
// Give a gacha unit to the player (a duplicate becomes fragments). Returns what happened.
function grantUnit(s, e, now) {
  const t = R.rarityOf(e.rarity);
  const owned = s.gacha.find((g) => g.rosterId === e.id);
  if (owned) { s.fragments[e.id] = (s.fragments[e.id] || 0) + t.frag; return { dup: true, frag: t.frag }; }
  s.gacha.push({ id: uid(s, "g"), rosterId: e.id, awaken: 0, weaponId: null, level: 1, xp: 0 });
  catchUp(s);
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

const SAVE_VERSION = 4; // 4: tree styles are new nodes again (append only), their style given back · 2: level cap 60 + awakening tree v2 · 3: level 100 (150 with fragments), tree v3 labyrinth (all trees and ascendances reset)

function emptySave(now) {
  return {
    v: SAVE_VERSION, seed: (Math.random() * 4294967296) >>> 0, t: now, createdAt: now, uidSeq: 0,
    gold: 50, orbs: 10, mats: { cuivre: 0, fer: 0, argent: 0, mithril: 0, cristal: 0 },
    chars: [], gacha: [], fragments: {}, pity: 0,
    team: [], weapons: [], armors: [], jewels: [], comps: {}, forge: { job: null },
    order: {}, // player-chosen order of lists ("Mon ordre"): { heroes: [ids], w: [ids], a: [ids], j: [ids] }
    ench: { scroll: {}, chaos: 0, seal: 0, core: 0, dust: 0 }, // Enchanteur materials
    dungeon: { floor: 1, kills: 0, best: 0, farming: false, blocked: null, recheck: true, retreats: 0, hp: {}, enc: null, ult: 0, farmSecs: 0 },
    maps: { active: null, done: 0, best: 0 },
    mine: { depth: 1, pick: 1, carts: 1, slots: 0, miners: [], secretClock: 0 },
    daily: { day: "", list: [], bonus: false },
    stats: { kills: 0, taps: 0, ore: 0, pulls: 0, forged: 0, raids: 0 },
    tap: { budget: 20, t: now },
    log: [], lootLog: [],
  };
}
// Older / damaged saves are repaired field by field (never thrown away).
function normalize(s, now) {
  const e = emptySave(now);
  if (!s || typeof s !== "object") return e;
  for (const k of Object.keys(e)) if (s[k] === undefined || s[k] === null) s[k] = e[k];
  for (const k of ["mats", "dungeon", "mine", "daily", "stats", "tap", "forge", "maps"]) s[k] = Object.assign({}, e[k], s[k]);
  if (s.dungeon.enc && !(s.dungeon.enc.setup && Array.isArray(s.dungeon.enc.events))) s.dungeon.enc = null;
  // loot: components (data/forge.js) and forged weapons with a model and passives (lib/forge.js)
  if (!s.comps || typeof s.comps !== "object") s.comps = {};
  if (!Array.isArray(s.lootLog)) s.lootLog = [];
  { const { r, done } = rngOf(s); s.weapons.forEach((w) => FORGE.normalize(w, r)); done(); }
  delete s.dungeon.thp; delete s.dungeon.mhp;
  // unique weapons: name and bonus follow data/uniques.js
  s.weapons.forEach((w) => { if (w.unique) { const def = uniqueById(w.unique); if (def) stampUnique(w, def); } });
  // jewels (tree sockets), attribute choices, ascendances
  if (!Array.isArray(s.jewels)) s.jewels = [];
  s.ench = Object.assign({ scroll: {}, chaos: 0, seal: 0, core: 0, dust: 0 }, s.ench || {});
  if (!s.ench.scroll || typeof s.ench.scroll !== "object") s.ench.scroll = {};
  s.weapons.concat(s.armors || []).forEach((it) => { if (!Array.isArray(it.ench)) it.ench = []; });
  { const ids = new Set(s.jewels.map((j) => j.id)), used = new Set();
    s.chars.concat(s.gacha).forEach((u) => {
      if (!u.attrs || typeof u.attrs !== "object") u.attrs = {};
      const jm = u.jewels && typeof u.jewels === "object" ? u.jewels : {}; u.jewels = {};
      Object.entries(jm).forEach(([sock, jid]) => { if (ids.has(jid) && !used.has(jid) && TREE.byId[sock] && TREE.byId[sock].socket) { u.jewels[sock] = jid; used.add(jid); } });
      if (u.asc && typeof u.asc === "object") { if (u.asc.id && !ASC.byId[u.asc.id]) u.asc.id = null; u.asc.nodes = u.asc.id ? ASC.clean(ASC.byId[u.asc.id], Array.isArray(u.asc.nodes) ? u.asc.nodes : []) : []; } else u.asc = { trial: false, id: null, nodes: [] };
    }); }
  // armour (lib/armor.js): pieces, and what each hero wears (one piece per slot, one owner per piece)
  if (!Array.isArray(s.armors)) s.armors = [];
  s.armors.forEach((a) => ARMOR.normalize(a));
  { const byId = new Map(s.armors.map((a) => [a.id, a])), worn = new Set();
    s.chars.concat(s.gacha).forEach((u) => {
      const m = u.armor && typeof u.armor === "object" ? u.armor : {}; u.armor = {};
      ARMOR.SLOT_IDS.forEach((slot) => { const a = byId.get(m[slot]); if (a && a.slot === slot && !worn.has(a.id)) { u.armor[slot] = a.id; worn.add(a.id); } });
    }); }
  // gacha units used to have a fixed level: they keep it and now level up from there
  s.gacha.forEach((g) => {
    if (g.level == null) { const e = rosterById(g.rosterId); g.level = e ? R.rarityOf(e.rarity).level : 1; }
    if (g.xp == null) g.xp = 0;
  });
  catchUp(s);
  // awakening tree: a list of node ids, always a connected path within the unit's points
  const fixTree = (u, cls, kind) => {
    const free = freeNodes(s, u);
    if (u.treeStart && !TREE.SECTORS.some((x) => x.id === u.treeStart)) u.treeStart = null;
    u.tree = TREE.clean(cls, Array.isArray(u.tree) ? u.tree : [], free, u.treeStart);
    const pts = TREE.points({ cls, level: u.level, kind, awaken: u.awaken });
    if (u.tree.length > pts) u.tree = TREE.clean(cls, u.tree.slice(0, pts), free, u.treeStart);
  };
  // ---- version 2: promoted heroes used to restart at level 1 -> they keep 20 + that level;
  // the awakening tree was rebuilt: every tree is emptied (points back, jewels back in the bag)
  if ((s.v || 1) < 2) {
    s.chars.forEach((c) => { if ((R.classInfo(c.cls) || {}).tier === 2) c.level = Math.min(R.LEVEL_CAP, (c.level || 1) + R.MAX_LEVEL); });
    s.chars.concat(s.gacha).forEach((u) => { u.tree = []; u.attrs = {}; u.jewels = {}; u.masteries = {}; });
    addLog(s, "L'arbre d'éveil a été refait : tous tes points sont rendus. Niveau maximum : 60 !", now || Date.now());
  }
  // ---- version 3: tree v3 (labyrinth, bridges, masteries per family) and new ascendances: everything is given back
  if ((s.v || 1) < 3) {
    s.chars.concat(s.gacha).forEach((u) => { u.tree = []; u.attrs = {}; u.jewels = {}; u.masteries = {}; u.aff = {}; u.sp = {}; u.asc = { trial: false, id: null, nodes: [] }; });
    addLog(s, "Nouvel arbre d'éveil (labyrinthe, ponts, maîtrises par famille) et nouvelles ascendances : tous tes points sont rendus. Niveau max 100, jusqu'à 150 avec les fragments !", now || Date.now());
  }
  // ---- version 4 (APPEND ONLY): from v0.45 to v0.47, 3 attribute nodes had become styles. They are
  // attribute nodes again (stat chosen kept) and each style is a NEW node next to them. A hero who took one
  // of them as a style (no stat chosen) gets the new style node too, if he has a point left. Nothing removed.
  if ((s.v || 1) < 4) {
    const GIVE = { v1g: "xs-mages-1", vs7: "xs-mages-2", v1c: "xs-soigneurs-1" };
    s.chars.map((c) => [c, c.cls, "created"]).concat(s.gacha.map((g) => [g, (rosterById(g.rosterId) || {}).cls, "gacha"])).forEach(([u, cls, kind]) => {
      if (!cls || !Array.isArray(u.tree)) return;
      Object.entries(GIVE).forEach(([anchor, leaf]) => {
        const pts = TREE.points({ cls, level: u.level, kind, awaken: u.awaken });
        if (u.tree.includes(anchor) && !(u.attrs && u.attrs[anchor]) && !u.tree.includes(leaf) && TREE.byId[leaf] && TREE.allowed(cls, TREE.byId[leaf]) && u.tree.length < pts) u.tree.push(leaf);
      });
    });
  }
  s.chars.forEach((c) => fixTree(c, c.cls, "created"));
  s.gacha.forEach((g) => { const e = rosterById(g.rosterId); if (e) fixTree(g, e.cls, "gacha"); });
  // affinity jewels (a family on a TAKEN socket) and stat points (levels 101-150)
  s.chars.concat(s.gacha).forEach((u) => {
    const a = u.aff && typeof u.aff === "object" ? u.aff : {}; u.aff = {};
    Object.entries(a).forEach(([sock, f]) => { if (TREE.byId[sock] && TREE.byId[sock].socket && u.tree.includes(sock) && TREE.MASTERY[f]) u.aff[sock] = f; });
    const sp = u.sp && typeof u.sp === "object" ? u.sp : {}; u.sp = {}; let left = TREE.statPoints(u);
    R.STATS.forEach((st) => { const n = Math.max(0, Math.min(left, Math.floor(Number(sp[st]) || 0))); if (n) { u.sp[st] = n; left -= n; } });
  });
  // masteries: only the tiers still open (enough notables in the family) keep their choice
  s.chars.concat(s.gacha).forEach((u) => {
    const m = u.masteries && typeof u.masteries === "object" ? u.masteries : {}, open = TREE.masteryOpen(u.tree, u.aff).open;
    u.masteries = {}; Object.entries(m).forEach(([k, i]) => { if (open.includes(k) && [0, 1, 2].includes(i)) u.masteries[k] = i; });
  });
  if (!s.links || typeof s.links !== "object") s.links = {};
  s.v = SAVE_VERSION;
  return s;
}
const uid = (s, p) => p + (++s.uidSeq).toString(36);
const rngOf = (s) => { const r = R.rng(s.seed); return { r, done: () => { s.seed = r.state(); } }; };
// two journals: the important things, and the loot (it would push everything else out)
const LOOT_RE = /^(Butin :|Arme trouvée|Armure trouvée|Joyau trouvé|Forge :|Recyclage auto)/;
function addLog(s, text, now) {
  const list = LOOT_RE.test(text) ? (s.lootLog = s.lootLog || []) : s.log;
  list.unshift({ at: now, text }); if (list.length > 30) list.length = 30;
}
// unspent awakening-tree points of the team (to tell the player)
function freePoints(s) {
  return teamUnits(s).reduce((a, u) => { const src = unitSources(s).find((x) => x.id === u.id); return a + (src ? Math.max(0, TREE.points(src) - (src.tree || []).length) : 0); }, 0);
}
// nodes a hero may take without a link: inside the circle of a "Fil d'espoir" radius jewel
// set in one of its TAKEN sockets (lib/armor.js)
function freeNodes(s, rec) {
  const out = new Set();
  Object.entries((rec && rec.jewels) || {}).forEach(([sock, jid]) => {
    if (!(rec.tree || []).includes(sock)) return;
    const j = (s.jewels || []).find((x) => x.id === jid);
    if (j && j.radius && j.radius.kind === "fil") ARMOR.inRadius(sock, j.radius.size).forEach((id) => out.add(id));
  });
  return out;
}
// enchantments of an item, for the phone
const ROMAN = ["", "I", "II", "III", "IV", "V"];
function enchView(it) {
  const PSD = require("../data/passives");
  return (it.ench || []).map((e) => { const p = PSD.BY_ID[e.id]; return { id: e.id, tier: e.tier, roman: ROMAN[e.tier] || "", locked: !!e.locked, name: p ? p.name : e.id, fam: p ? p.fam[0] : null, text: p ? p.text : "" }; });
}
// too many weapons: the oldest Commune / Peu commune ones nobody holds are recycled
const WEAPON_MAX = 120;
function capWeapons(s, now, gains) {
  if (s.weapons.length <= WEAPON_MAX) return;
  const held = new Set(s.chars.map((c) => c.weaponId).concat(s.gacha.map((g) => g.weaponId)).filter(Boolean));
  let n = 0;
  for (const w of s.weapons.slice()) {
    if (s.weapons.length <= WEAPON_MAX) break;
    if (w.unique || held.has(w.id) || w.quality > 1 || w.locked) continue;
    s.weapons = s.weapons.filter((x) => x !== w);
    const mat = R.TIERS[w.tier].mat;
    s.mats[mat] = (s.mats[mat] || 0) + 5 + (w.plus || 0) * 2;
    s.comps.ferraille = (s.comps.ferraille || 0) + 2 + w.tier;
    n++;
  }
  if (n) { addLog(s, `Recyclage auto : ${n} arme${n > 1 ? "s" : ""} commune${n > 1 ? "s" : ""} (inventaire plein, ${WEAPON_MAX} max)`, now); if (gains) gains.scrapped = n; }
  // the same for the armour pieces
  if ((s.armors || []).length > WEAPON_MAX) {
    const worn = new Set(s.chars.concat(s.gacha).flatMap((u) => Object.values(u.armor || {})));
    let m = 0;
    for (const a of s.armors.slice()) {
      if (s.armors.length <= WEAPON_MAX) break;
      if (a.unique || worn.has(a.id) || a.quality > 1 || a.locked) continue;
      s.armors = s.armors.filter((x) => x !== a); s.comps.ferraille = (s.comps.ferraille || 0) + 1 + a.tier; m++;
    }
    if (m) addLog(s, `Recyclage auto : ${m} armure(s) commune(s) (inventaire plein, ${WEAPON_MAX} max)`, now);
  }
}

// ---------- every unit the player owns, in "unit source" form ----------
function weaponOf(s, id) { return id ? s.weapons.find((w) => w.id === id) || null : null; }
// stats = base + awakening tree + weapon passives; the weapon also gives a skill and maybe an element
function withGear(s, baseStats, tree, cls, weaponId, armorMap, rec) {
  const w = weaponOf(s, weaponId);
  // armour: its stats join the base (so the tree's conversions see them), its passives join the weapon's
  const pieces = Object.values(armorMap || {}).map((id) => (s.armors || []).find((a) => a.id === id)).filter(Boolean);
  const worn = ARMOR.wornStats(pieces);
  const base = Object.assign({}, baseStats);
  Object.entries(worn).forEach(([k, v]) => { base[k] = Math.max(0, (base[k] || 0) + v); });
  const tag = (src) => (fx) => (fx.passive ? Object.assign({}, fx, { src: fx.src || src }) : fx);
  const extra = FORGE.passiveFx(w).map(tag("arme")).concat(ARMOR.passiveFx(pieces).map(tag("armure")));
  if (w && w.unique && w.upassive) [].concat(w.upassive).forEach((id) => extra.push({ passive: id, pk: 1 + 0.05 * (w.plus || 0), src: "arme" }));
  // signature KIT of a special gacha unit (data/roster.js "kit"): always active, grows with awakening
  const ent = rec && rec.rosterId ? rosterById(rec.rosterId) : null;
  if (ent && Array.isArray(ent.kit)) ent.kit.forEach((id) => extra.push({ passive: id, pk: 1 + 0.1 * (rec.awaken || 0), src: "kit" }));
  // jewels in the TAKEN sockets of the tree
  if (rec && rec.jewels) Object.entries(rec.jewels).forEach(([sock, jid]) => {
    if (!(tree || []).includes(sock)) return;
    const j = (s.jewels || []).find((x) => x.id === jid);
    ARMOR.jewelFx(j).forEach((fx) => extra.push(Object.assign(fx, { src: "joyau" })));
    ARMOR.radiusFx(j, sock, tree, rec.attrs).forEach((fx) => extra.push(fx)); // radius jewels
  });
  // ascendance nodes
  if (rec && rec.asc && rec.asc.id && ASC.byId[rec.asc.id]) { const A = ASC.byId[rec.asc.id]; rec.asc.nodes.forEach((nid) => { const n = A.nodes.find((x) => x.id === nid); if (n) extra.push({ passive: n.passive, pk: n.k, src: "ascendance" }); }); }
  const t = TREE.apply(base, tree, extra, rec && rec.attrs, rec && rec.masteries, rec && rec.aff, rec && rec.sp);
  if (w && w.el && !t.perks.element) t.perks.element = w.el; // the tree's style wins over the weapon's
  return { w, stats: t.stats, perks: t.perks, weaponSkill: FORGE.skillOf(w, R.classInfo(cls).weapon) };
}
function unitSources(s) {
  const out = [];
  s.chars.forEach((c) => { const g = withGear(s, c.stats, c.tree, c.cls, c.weaponId, c.armor, c); out.push({ id: c.id, name: c.name, cls: c.cls, stats: g.stats, perks: g.perks, tree: c.tree || [], level: c.level,
    kind: "created", weapon: g.w, weaponId: c.weaponId, armor: c.armor || {}, attrs: c.attrs || {}, jewels: c.jewels || {}, masteries: c.masteries || {}, aff: c.aff || {}, sp: c.sp || {}, asc: c.asc || null, treeStart: c.treeStart || null, weaponSkill: g.weaponSkill, art: c.art || null }); });
  s.gacha.forEach((ga) => {
    const e = rosterById(ga.rosterId);
    if (!e) return;
    const g = withGear(s, R.gachaStats(e, ga.awaken, ga.level || 1), ga.tree, e.cls, ga.weaponId, ga.armor, ga); // ga.rosterId -> kit
    // rarity also multiplies the FINAL stats (tree and gear included): rare units stay ahead
    const post = R.rarityOf(e.rarity).post || 1;
    if (post !== 1) R.STATS.forEach((k) => { if (typeof g.stats[k] === "number") g.stats[k] = Math.round(g.stats[k] * post); });
    out.push({ id: ga.id, name: e.name, cls: e.cls, stats: g.stats, perks: g.perks, tree: ga.tree || [], level: ga.level || 1,
      kind: "gacha", rarity: e.rarity, awaken: ga.awaken, rosterId: e.id, weapon: g.w, weaponId: ga.weaponId, armor: ga.armor || {}, attrs: ga.attrs || {}, jewels: ga.jewels || {}, masteries: ga.masteries || {}, aff: ga.aff || {}, sp: ga.sp || {}, asc: ga.asc || null, treeStart: ga.treeStart || null, weaponSkill: g.weaponSkill, art: e.art || null, portrait: e.portrait || null });
  });
  return out;
}
// HIDDEN TEAM LINKS (data/links.js): which links a team switches on, and for whom
const LINKS = require("../data/links");
function teamLinks(list) {
  const roles = (u) => R.rolesOf(u.cls) || [];
  const has = (u, r) => (r === "support" ? roles(u).some((x) => x === "soutien" || x === "soin")
    : r === "carry" ? roles(u).some((x) => x === "dps" || x === "nuker") && !roles(u).some((x) => x === "soutien" || x === "soin")
    : r.startsWith("tag:") ? ((R.classInfo(u.cls) || {}).tags || []).includes(r.slice(4)) : roles(u).includes(r));
  const pow = (u) => Math.max(u.stats.str || 0, u.stats.mag || 0) + (u.weapon ? R.weaponStats(u.weapon, u.weapon.type).might : 0);
  const out = [];
  if (list.length < 2) return out;
  LINKS.forEach((L) => {
    if (!Object.entries(L.need).every(([r, n]) => list.filter((u) => has(u, r)).length >= n)) return;
    const carry = list.slice().sort((a, b) => pow(b) - pow(a))[0];
    const to = L.to === "all" ? list : L.to === "carry" ? [carry] : list.filter((u) => has(u, L.to));
    out.push({ link: L, ids: to.map((u) => u.id) });
  });
  return out;
}
// discover: true only when a real fight starts (lib/dungeon.js newEncounter), never for a preview
function teamUnits(s, discover) {
  const src = unitSources(s);
  const list = s.team.map((id) => src.find((u) => u.id === id)).filter(Boolean);
  const links = teamLinks(list);
  // first fight with a link on: discovered (journal + Codex)
  s.links = s.links || {};
  if (discover) links.forEach(({ link }) => { if (!s.links[link.id]) { s.links[link.id] = Date.now(); addLog(s, `Lien découvert : « ${link.name} » !`, Date.now()); } });
  return list.map((u) => {
    const mine = links.filter((x) => x.ids.includes(u.id));
    if (!mine.length) return R.makeUnit(u);
    const perks = Object.assign({}, u.perks, { pass: (u.perks.pass || []).concat(mine.map((x) => ({ id: x.link.passive, k: 1, src: "lien" }))) });
    return R.makeUnit(Object.assign({}, u, { perks }));
  });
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

// ---------- dungeon: real battles, one encounter after the other (lib/dungeon.js) ----------
const H = { teamUnits: (s, discover) => teamUnits(s, discover), addLog: (...a) => addLog(...a), bumpDaily: (...a) => bumpDaily(...a),
  secretRoll: (...a) => secretRoll(...a), freePoints: (s) => freePoints(s), dropUnique: (...a) => dropUnique(...a), dropRenown: (...a) => dropRenown(...a), rosterById: (id) => rosterById(id), rngOf: (s) => rngOf(s), uid: (s, p) => uid(s, p) };
function fight(s, secs, now, gains, away) { DG.fight(s, secs, now, gains, H, away); }

// ---------- the whole world moves forward to `now` ----------
function advance(s, now) {
  refreshDaily(s, now);
  const dt = R.clamp(now - (s.t || now), 0, R.OFFLINE_MAX_MS);
  s.t = now;
  const secs = dt / 1000;
  const gains = { secs, gold: 0, kills: 0, floors: 0, levels: 0, ore: 0, forged: null };
  const orbs0 = s.orbs, weapons0 = s.weapons.length, maps0 = s.maps.done || 0;
  // forge
  if (s.forge.job && now >= s.forge.job.endsAt) {
    const j = s.forge.job;
    if (j.armor) {
      const a = Object.assign({}, j.armor, { id: uid(s, "a") });
      s.armors.push(a); s.forge.job = null; s.stats.forged++;
      gains.forged = { bname: ARMOR.name(a) };
      addLog(s, `Forge : ${ARMOR.name(a)} (${R.QUALITIES[a.quality].name}) terminée !`, now);
      bumpDaily(s, "forge", 1, now);
    } else {
    // the weapon was decided when the job started (model, components, passives: lib/forge.js)
    const w = j.weapon ? Object.assign({}, j.weapon, { id: uid(s, "w") }) : { id: uid(s, "w"), type: j.type, tier: j.tier, quality: j.quality, plus: 0 };
    if (!j.weapon) { const { r, done } = rngOf(s); FORGE.normalize(w, r); done(); }
    s.weapons.push(w); s.forge.job = null; s.stats.forged++;
    gains.forged = w;
    addLog(s, `Forge : ${FORGE.name(w)} (${R.QUALITIES[w.quality].name}) terminée !`, now);
    bumpDaily(s, "forge", 1, now);
    secretRoll(s, now, R.GACHA.secretOther, "forge");
    }
  }
  // mine
  if (secs > 0) {
    const rates = R.mineRates(s.mine, minerUnits(s));
    const cap = R.mineCap(s.mine);
    let ore = 0;
    // reserve full: what does not fit is SOLD at the ore's price (R.MATERIALS price).
    // Ore above the cap (recycled metal…) is kept, never cut down.
    let sold = 0;
    for (const id of Object.keys(rates)) {
      const before = s.mats[id] || 0, made = rates[id] * secs;
      const after = Math.max(before, Math.min(cap, before + made));
      s.mats[id] = after; ore += Math.max(0, after - before);
      const extra = made - Math.max(0, after - before);
      if (extra > 0) sold += extra * ((R.MATERIALS.find((m) => m.id === id) || {}).price || 1);
    }
    if (sold > 0) {
      s.mine.saleFrac = (s.mine.saleFrac || 0) + sold;
      const g = Math.floor(s.mine.saleFrac);
      s.mine.saleFrac -= g; s.gold += g; s.stats.oreGold = (s.stats.oreGold || 0) + g;
      gains.oreGold = (gains.oreGold || 0) + g;
    }
    gains.ore = ore;
    s.stats.ore += ore;
    const whole = Math.floor(s.stats.ore) - Math.floor(s.stats.ore - ore);
    if (whole > 0) bumpDaily(s, "ore", whole, now);
    // every full hour of mining: a chance for the Secret unit of an event
    s.mine.secretClock = (s.mine.secretClock || 0) + secs;
    while (s.mine.secretClock >= 3600) { s.mine.secretClock -= 3600; if (secretRoll(s, now, R.GACHA.secretOther, "mine")) break; }
  }
  // dungeon. The fight speed (x2, x3) counts only while the game is open (updates every few
  // seconds), never for the time away.
  // Away: fights count at their old length (dungeon.js PACE), so the slower display costs nothing offline.
  const open = secs <= 30;
  const sp = open ? Math.max(1, Math.min(6, s.dungeon.speed || 1)) : 1;
  fight(s, secs * sp, now, gains, !open);
  // for the "Pendant ton absence…" summary
  gains.orbs = s.orbs - orbs0; gains.maps = (s.maps.done || 0) - maps0; gains.weapons = Math.max(0, s.weapons.length - weapons0);
  capWeapons(s, now, gains);
  return gains;
}

// What the phone needs to draw (the save + computed numbers).
function view(s, now) {
  const src = unitSources(s);
  const team = teamUnits(s);
  const D = s.dungeon;
  const map = s.maps.active;
  const floor = map ? map.floor : D.farming ? Math.max(1, D.floor - 1) : D.floor;
  const units = src.map((u) => {
    const unit = R.makeUnit(u);
    const ch = u.kind === "created" ? s.chars.find((c) => c.id === u.id) : null;
    const g = u.kind === "gacha" ? s.gacha.find((x) => x.id === u.id) : null;
    return Object.assign({}, u, {
      className: unit.className, weaponType: unit.weaponType, weaponName: u.weapon ? FORGE.name(u.weapon) : unit.weapon.name, might: unit.weapon.might,
      weaponIcon: u.weapon ? FORGE.look(u.weapon).icon : null, weaponTint: u.weapon ? FORGE.look(u.weapon).tint : "",
      xp: ch ? ch.xp : g ? g.xp : null, xpNext: ch || g ? R.xpToNext(u.level) : null,
      maxLevel: ch ? R.levelCap(Object.assign({ kind: "created" }, ch)) : g ? R.gachaMaxLevel(g.awaken) : null,
      canPromote: ch ? R.canPromote(ch) : false, promos: ch && R.canPromote(ch) ? R.CLASSES[ch.cls].promo : [],
      inTeam: s.team.includes(u.id), mining: s.mine.miners.includes(u.id),
      fragments: u.rosterId ? (s.fragments[u.rosterId] || 0) : 0,
      treePoints: TREE.points(u), treeFree: TREE.points(u) - u.tree.length, treeSector: TREE.startOf(u.cls, u.treeStart).replace(/-start$/, ""), treeHome: TREE.sectorOf(u.cls), treeReset: TREE.resetCost(u.tree.length),
      treeSum: TREE.summary(u.tree, u.masteries, u.aff), masteries: u.masteries || {}, mastery: TREE.masteryOpen(u.tree, u.aff), aff: u.aff || {},
      statPoints: TREE.statPoints(u), sp: u.sp || {}, spFree: TREE.statPoints(u) - Object.values(u.sp || {}).reduce((t, v) => t + v, 0),
      ascInfo: (() => { const grp = TREE.sectorOf(u.cls), a = u.asc || {}; const pts = ASC.points(a, s.dungeon.best);
        return { group: grp, unlocked: !!a.trial, trials: ASC.trialsDone(a, s.dungeon.best), id: a.id || null, nodes: a.nodes || [], points: pts, used: (a.nodes || []).reduce((t, nid) => { const A = ASC.byId[a.id]; const n = A && A.nodes.find((x) => x.id === nid); return t + (n ? n.cost : 0); }, 0) }; })(),
      wskill: u.weaponSkill ? { name: u.weaponSkill.name, icon: u.weaponSkill.icon, text: R.skillText(u.weaponSkill, u.stats, R.weaponStats(u.weapon || null, R.classInfo(u.cls).weapon).might) } : null,
    });
  });
  return {
    gold: Math.floor(s.gold), orbs: s.orbs, mats: Object.fromEntries(Object.entries(s.mats).map(([k, v]) => [k, Math.floor(v)])),
    // hidden links: name and effect once discovered, a riddle before
    links: LINKS.map((L) => ((s.links || {})[L.id] ? { id: L.id, name: L.name, text: (require("../data/passives").BY_ID[L.passive] || {}).text || "", found: s.links[L.id] } : { hint: L.hint })),
    units, team: s.team, comps: s.comps, order: s.order || {}, weapons: s.weapons.map((w) => { const lk = FORGE.look(w), sk = FORGE.skillOf(w, w.type); return Object.assign({}, w, { name: FORGE.name(w),
      icon: lk.icon, tint: lk.tint, stats: R.weaponStats(w, w.type), quality: w.quality, owner: (src.find((u) => u.weaponId === w.id) || {}).id || null,
      skill: sk ? { name: sk.name, text: R.skillText(sk, {}, 0).replace(/ \(\+0\)/g, "") } : null,
      ptext: FORGE.passiveFx(Object.assign({}, w, { ench: [] })).concat(w.unique && w.upassive ? [].concat(w.upassive).map((id) => ({ passive: id })) : []).map((fx) => TREE.fxText(fx)), eltext: w.el ? R.ELEMENT_NAMES[w.el] : null, etext: enchView(w) }); }),
    ench: s.ench, dummy: s.lastDummy || null,
    jewels: (s.jewels || []).map((j) => Object.assign({}, j, { name: ARMOR.jewelName(j), rtext: j.radius ? ARMOR.radiusText(j.radius) : null, rpx: j.radius ? ARMOR.RADIUS[j.radius.size] : 0, owner: (src.find((u) => Object.values(u.jewels || {}).includes(j.id)) || {}).id || null,
      ptext: ARMOR.jewelFx(j).map((fx) => TREE.fxText(fx)) })),
    armors: (s.armors || []).map((a) => { const st = ARMOR.stats(a);
      return Object.assign({}, a, { name: ARMOR.name(a), icon: ARMOR.D.SLOTS[a.slot].icon, img: "arm-" + a.slot + ".png", stats: st, stext: ARMOR.statText(st),
        owner: (src.find((u) => u.armor && u.armor[a.slot] === a.id) || {}).id || null,
        ptext: ARMOR.passiveFx([Object.assign({}, a, { ench: [] })]).filter((fx) => !String(fx.passive || "").startsWith("set-")).map((fx) => TREE.fxText(fx)), etext: enchView(a),
        upcost: a.plus < R.MAX_PLUS ? ARMOR.upgradeCost(a) : null }); }),
    forge: s.forge.job ? Object.assign({}, s.forge.job, { left: Math.max(0, s.forge.job.endsAt - now) }) : null,
    dungeon: { floor: D.floor, fighting: floor, kills: D.kills, perFloor: floor % 10 === 0 && !D.farming ? 1 : DG.PER_FLOOR,
      best: D.best, speed: D.speed || 1, farming: D.farming, blocked: D.blocked, zone: DG.zoneOf(floor).name, ult: Math.floor(D.ult || 0), ultMax: DG.ULT_MAX,
      enc: DG.encView(s, now), guardian: DG.guardianOf(D.floor), treeFree: freePoints(s),
      maps: { unlocked: D.best >= DG.MAP_UNLOCK, unlockAt: DG.MAP_UNLOCK, active: map ? Object.assign({ packs: DG.MAP_PACKS, loot: DG.mapLoot(map.mods), modNames: map.mods.map((m) => DG.MAP_MODS[m].name) }, map) : null,
        best: s.maps.best || 0, done: s.maps.done || 0, mods: DG.MAP_MODS, last: s.maps.last || null,
        tiers: Array.from({ length: Math.min(20, (s.maps.best || 0) + 1) }, (_, i) => ({ tier: i + 1, floor: DG.mapFloor(i + 1), cost: DG.mapCost(i + 1) })) } },
    mine: Object.assign({}, s.mine, { rates: R.mineRates(s.mine, minerUnits(s)), cap: R.mineCap(s.mine),
      costs: { pick: R.mineUpgradeCost(s.mine, "pick"), carts: R.mineUpgradeCost(s.mine, "carts"), slots: R.mineUpgradeCost(s.mine, "slots"), depth: R.mineUpgradeCost(s.mine, "depth") } }),
    pity: s.pity, fragments: s.fragments,
    events: activeEvents(now).map((ev) => { const e = rosterById(ev.unit); return { id: ev.id, name: ev.name, text: ev.text || "", end: ev.end, boost: ev.boost || 0,
      unit: { id: e.id, name: e.name, cls: e.cls, rarity: R.rarityOf(e.rarity).id, art: e.art || null, owned: s.gacha.some((g) => g.rosterId === e.id) } }; }), daily: s.daily, stats: s.stats, log: s.log.slice(0, 15), lootLog: (s.lootLog || []).slice(0, 15), weaponMax: WEAPON_MAX,
    createSlots: R.CREATE_UNLOCK.map((need, i) => ({ unlocked: D.best >= need, need, used: !!s.chars[i] })),
    now,
  };
}

module.exports = { LINKS, teamLinks, freeNodes, dropRenown, ASC, ARMOR, freePoints, capWeapons, WEAPON_MAX, FORGE, TREE, UNIQUES, dropUnique, activeEvents, grantUnit, secretRoll, emptySave, normalize, advance, fight, view, unitSources, teamUnits, rosterById, ROSTER, uid, rngOf, addLog, bumpDaily, refreshDaily, weaponOf, SAVE_VERSION };
