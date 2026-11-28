// rules.js -- Gacha MAX: ALL the shared rules (classes, stats, weapons, combat,
// dungeon, mine, forge, gacha, daily challenges). Pure functions, no network.
//
// Used by:
//   - games/gachamax/server.js        (the incremental part, on the phone)
//   - games/gachamax-arene/server.js  (raids + PvP on the TV)
//   - the browsers (same file loaded as /games/gachamax/lib/rules.js -> window.GMRules)
// so the numbers shown on the phone are exactly the ones the server uses.
//
// The SERVER is the only one that changes a save; the browser only displays.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GMRules = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ======================================================================
  // 1. Random numbers we can SAVE (a save must replay the same way)
  // ======================================================================
  // mulberry32: tiny generator; its whole state is one number (easy to store).
  function rng(state) {
    let s = state >>> 0;
    const next = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.state = () => s;
    next.int = (a, b) => a + Math.floor(next() * (b - a + 1));
    next.pick = (arr) => arr[Math.floor(next() * arr.length)];
    return next;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const round1 = (v) => Math.round(v * 10) / 10;

  // ======================================================================
  // 2. Stats, weapons, classes
  // ======================================================================
  const STATS = ["hp", "str", "mag", "skl", "spd", "lck", "def", "res"];
  const STAT_NAMES = { hp: "PV", str: "Force", mag: "Magie", skl: "Technique", spd: "Vitesse", lck: "Chance", def: "Défense", res: "Résistance" };

  // Weapon types. dmg: physical (vs Défense) or magical (vs Résistance).
  // ranged: can hit the back row. heal: a staff heals instead of attacking.
  const WEAPONS = {
    sword:  { name: "Épée",   dmg: "phys", ranged: false, might: 5, hit: 90, crit: 0 },
    lance:  { name: "Lance",  dmg: "phys", ranged: false, might: 6, hit: 80, crit: 0 },
    axe:    { name: "Hache",  dmg: "phys", ranged: false, might: 8, hit: 70, crit: 0 },
    bow:    { name: "Arc",    dmg: "phys", ranged: true,  might: 6, hit: 85, crit: 0 },
    tome:   { name: "Tome",   dmg: "mag",  ranged: true,  might: 5, hit: 90, crit: 0 },
    dark:   { name: "Grimoire", dmg: "mag", ranged: true, might: 6, hit: 80, crit: 0 },
    staff:  { name: "Bâton",  dmg: "heal", ranged: true,  might: 10, hit: 100, crit: 0 },
    dagger: { name: "Dague",  dmg: "phys", ranged: false, might: 4, hit: 95, crit: 5 },
  };
  // Weapon triangle: sword > axe > lance > sword (a dagger counts as a sword).
  const BEATS = { sword: "axe", axe: "lance", lance: "sword" };
  const triKind = (t) => (t === "dagger" ? "sword" : t);
  function triangle(att, def) {
    const a = triKind(att), d = triKind(def);
    if (BEATS[a] === d) return 1;   // advantage
    if (BEATS[d] === a) return -1;  // disadvantage
    return 0;
  }

  const CLASS_COLORS = {
    epeiste: "#d8434e", lancier: "#3f7fd6", hachier: "#d7843a", mage: "#4fa8ff", soigneur: "#f2e48a", chaman: "#8d5ad6",
    archer: "#4fbf6a", voleur: "#9aa3b4", cavalier: "#c9a35a", pegase: "#9fe3f0", wyverne: "#4f7a5a", armure: "#7d8796",
  };

  // Base classes: stats at level 1, growth rates (% chance per level), weapon,
  // tags (flying, armored, mounted, healer, debuff, loot, first, crit, antiAir).
  const C = (name, weapon, base, growth, tags, promo, family, desc) => ({ name, weapon, base, growth, tags, promo, family, desc, tier: 1 });
  const S = (hp, str, mag, skl, spd, lck, def, res) => ({ hp, str, mag, skl, spd, lck, def, res });
  const CLASSES = {
    epeiste:  C("Épéiste", "sword", S(18, 5, 1, 8, 9, 5, 4, 2), S(70, 40, 5, 55, 60, 45, 25, 20), ["crit"], ["bretteur", "heros"], "Triangle", "Rapide, gros taux de critique."),
    lancier:  C("Lancier", "lance", S(20, 6, 0, 6, 6, 4, 6, 2), S(80, 45, 0, 45, 40, 35, 40, 20), [], ["hallebardier", "sentinelle"], "Triangle", "Équilibré."),
    hachier:  C("Hachier", "axe", S(24, 8, 0, 4, 5, 3, 4, 0), S(95, 55, 0, 35, 35, 30, 30, 10), ["clumsy"], ["guerrier", "berserker"], "Triangle", "Beaucoup de PV et de force, peu précis."),
    mage:     C("Mage", "tome", S(16, 0, 7, 5, 6, 4, 2, 6), S(50, 5, 60, 40, 45, 35, 15, 45), [], ["sage", "mage_bataille"], "Magie", "Dégâts magiques, efficace contre les armures."),
    soigneur: C("Soigneur", "staff", S(16, 0, 6, 4, 5, 6, 1, 7), S(50, 0, 55, 35, 40, 50, 15, 50), ["healer"], ["eveque", "valkyrie"], "Magie", "Soigne l'équipe. Seul, il avance lentement au donjon."),
    chaman:   C("Chaman", "dark", S(17, 0, 6, 5, 4, 3, 3, 5), S(55, 0, 55, 40, 35, 25, 20, 40), ["debuff"], ["druide", "sorcier"], "Magie", "Magie noire, affaiblit l'ennemi."),
    archer:   C("Archer", "bow", S(18, 5, 0, 7, 6, 4, 3, 1), S(65, 45, 0, 55, 50, 40, 25, 15), ["antiAir"], ["tireur", "arc_cavalier"], "Distance", "Dégâts ×3 contre les volants."),
    voleur:   C("Voleur", "dagger", S(16, 3, 0, 7, 11, 8, 2, 2), S(55, 30, 0, 50, 70, 60, 15, 20), ["loot"], ["assassin", "filou"], "Agilité", "Très rapide, bonus de butin."),
    cavalier: C("Cavalier", "lance", S(20, 6, 0, 5, 6, 4, 6, 2), S(75, 45, 0, 40, 45, 35, 35, 20), ["mounted", "first"], ["paladin", "grand_chevalier"], "Montures", "Agit en premier."),
    pegase:   C("Chevalier Pégase", "lance", S(16, 4, 2, 6, 8, 6, 3, 7), S(55, 35, 15, 45, 60, 50, 20, 50), ["flying"], ["faucon", "seraphin"], "Montures", "Volant, résiste à la magie, faible aux arcs."),
    wyverne:  C("Chevalier Wyverne", "axe", S(22, 7, 0, 4, 4, 3, 8, 1), S(80, 50, 0, 35, 30, 25, 45, 10), ["flying"], ["seigneur_wyverne", "griffon"], "Montures", "Volant, fort et solide, faible aux arcs."),
    armure:   C("Chevalier en armure", "lance", S(24, 7, 0, 4, 2, 2, 11, 1), S(85, 45, 0, 35, 20, 25, 55, 10), ["armored"], ["general", "forteresse"], "Montures", "Énorme défense, faible à la magie."),
  };
  // Promoted classes: bonus added at promotion, growth bonus, extra tags.
  const P = (name, from, weapon, bonus, growthAdd, tags) => ({ name, from, weapon, bonus, growthAdd, tags, tier: 2 });
  const PROMOTIONS = {
    bretteur:         P("Bretteur", "epeiste", "sword", S(3, 1, 1, 3, 3, 1, 1, 2), S(0, 0, 0, 5, 10, 5, 0, 5), ["crit"]),
    heros:            P("Héros", "epeiste", "sword", S(5, 3, 0, 2, 1, 1, 3, 1), S(10, 10, 0, 5, 0, 0, 5, 0), ["crit"]),
    hallebardier:     P("Hallebardier", "lancier", "lance", S(4, 3, 0, 2, 2, 1, 2, 1), S(5, 10, 0, 5, 5, 0, 5, 0), []),
    sentinelle:       P("Sentinelle", "lancier", "lance", S(5, 1, 0, 1, 1, 1, 4, 3), S(10, 0, 0, 0, 0, 5, 10, 5), []),
    guerrier:         P("Guerrier", "hachier", "axe", S(5, 3, 0, 2, 2, 1, 2, 1), S(5, 10, 0, 10, 5, 0, 5, 0), ["clumsy"]),
    berserker:        P("Berserker", "hachier", "axe", S(6, 4, 0, 1, 3, 0, 1, 0), S(10, 10, 0, 0, 10, 0, 0, 0), ["clumsy", "crit"]),
    sage:             P("Sage", "mage", "tome", S(3, 0, 3, 2, 1, 2, 1, 3), S(5, 0, 10, 5, 0, 5, 0, 10), []),
    mage_bataille:    P("Mage de bataille", "mage", "tome", S(5, 2, 2, 2, 3, 1, 2, 1), S(10, 10, 5, 5, 5, 0, 5, 0), []),
    eveque:           P("Évêque", "soigneur", "staff", S(3, 0, 3, 2, 1, 2, 1, 4), S(5, 0, 10, 0, 0, 5, 0, 10), ["healer"]),
    valkyrie:         P("Valkyrie", "soigneur", "staff", S(4, 0, 2, 2, 3, 2, 1, 3), S(5, 0, 5, 5, 10, 0, 0, 5), ["healer", "battleHealer", "mounted"]),
    druide:           P("Druide", "chaman", "dark", S(3, 0, 3, 2, 1, 1, 2, 3), S(5, 0, 10, 5, 0, 0, 5, 5), ["debuff"]),
    sorcier:          P("Sorcier", "chaman", "dark", S(4, 0, 4, 2, 1, 0, 2, 2), S(5, 0, 15, 5, 0, 0, 0, 5), ["debuff"]),
    tireur:           P("Tireur d'élite", "archer", "bow", S(3, 2, 0, 4, 2, 1, 2, 1), S(5, 5, 0, 10, 5, 0, 5, 0), ["antiAir", "crit"]),
    arc_cavalier:     P("Arc-cavalier", "archer", "bow", S(4, 2, 0, 2, 3, 1, 1, 2), S(5, 5, 0, 5, 10, 0, 0, 5), ["antiAir", "mounted"]),
    assassin:         P("Assassin", "voleur", "dagger", S(3, 2, 0, 3, 3, 1, 1, 1), S(5, 5, 0, 5, 10, 0, 0, 0), ["loot", "crit"]),
    filou:            P("Filou", "voleur", "dagger", S(4, 1, 1, 2, 2, 4, 1, 2), S(5, 0, 5, 5, 5, 15, 0, 5), ["loot"]),
    paladin:          P("Paladin", "cavalier", "lance", S(4, 2, 1, 2, 2, 2, 2, 3), S(5, 5, 0, 5, 5, 5, 5, 10), ["mounted", "first"]),
    grand_chevalier:  P("Grand chevalier", "cavalier", "lance", S(5, 3, 0, 1, 0, 1, 4, 1), S(10, 10, 0, 0, 0, 0, 10, 0), ["mounted", "first", "armored"]),
    faucon:           P("Chevalier Faucon", "pegase", "lance", S(4, 2, 1, 2, 2, 2, 2, 3), S(5, 5, 5, 5, 5, 0, 5, 5), ["flying"]),
    seraphin:         P("Séraphin", "pegase", "staff", S(3, 0, 4, 2, 2, 3, 1, 4), S(5, 0, 15, 0, 5, 5, 0, 10), ["flying", "healer", "battleHealer"]),
    seigneur_wyverne: P("Seigneur Wyverne", "wyverne", "axe", S(5, 3, 0, 2, 1, 1, 3, 1), S(10, 10, 0, 5, 0, 0, 5, 0), ["flying"]),
    griffon:          P("Chevalier Griffon", "wyverne", "axe", S(3, 2, 0, 3, 4, 2, 1, 2), S(0, 5, 0, 10, 10, 5, 0, 5), ["flying"]),
    general:          P("Général", "armure", "lance", S(6, 3, 0, 2, 1, 1, 4, 3), S(10, 5, 0, 5, 0, 0, 10, 5), ["armored"]),
    forteresse:       P("Forteresse", "armure", "lance", S(8, 2, 0, 1, 0, 1, 6, 2), S(15, 0, 0, 0, 0, 0, 15, 5), ["armored"]),
  };
  const CAPS = { 1: { hp: 60, other: 26 }, 2: { hp: 80, other: 40 } };
  const MAX_LEVEL = 20;

  function classInfo(id) {
    if (CLASSES[id]) return Object.assign({ id }, CLASSES[id]);
    const p = PROMOTIONS[id];
    if (!p) return null;
    const base = CLASSES[p.from];
    const growth = {};
    STATS.forEach((s) => { growth[s] = base.growth[s] + (p.growthAdd[s] || 0); });
    return { id, name: p.name, weapon: p.weapon, tags: p.tags, growth, tier: 2, from: p.from, family: base.family, desc: base.desc, bonus: p.bonus };
  }
  const familyOf = (id) => (CLASSES[id] ? id : PROMOTIONS[id] ? PROMOTIONS[id].from : id);
  const classColor = (id) => CLASS_COLORS[familyOf(id)] || "#888";

  // ======================================================================
  // 3. Created characters (they level up) and gacha characters (fixed stats)
  // ======================================================================
  function xpToNext(level) { return Math.round(25 * Math.pow(level, 1.8)); }

  function newCharacter(id, name, cls) {
    const c = CLASSES[cls];
    if (!c) return null;
    return { id, name, cls, level: 1, xp: 0, stats: Object.assign({}, c.base), weaponId: null, kind: "created" };
  }
  // Each stat goes up with its growth chance. At least one stat always goes up.
  function levelUp(ch, r) {
    const info = classInfo(ch.cls);
    const cap = CAPS[info.tier];
    const gained = {};
    STATS.forEach((s) => {
      const max = s === "hp" ? cap.hp : cap.other;
      if (ch.stats[s] < max && r() * 100 < info.growth[s]) { ch.stats[s]++; gained[s] = 1; }
    });
    if (!Object.keys(gained).length) {
      const open = STATS.filter((s) => ch.stats[s] < (s === "hp" ? cap.hp : cap.other));
      if (open.length) { const s = open[Math.floor(r() * open.length)]; ch.stats[s]++; gained[s] = 1; }
    }
    ch.level++;
    return gained;
  }
  // Give XP; returns the list of level-ups (for the phone's animation).
  function giveXp(ch, amount, r) {
    if (ch.kind !== "created") return [];
    const ups = [];
    ch.xp += amount;
    while (ch.level < MAX_LEVEL && ch.xp >= xpToNext(ch.level)) {
      ch.xp -= xpToNext(ch.level);
      ups.push({ level: ch.level + 1, gained: levelUp(ch, r) });
    }
    if (ch.level >= MAX_LEVEL) ch.xp = 0;
    return ups;
  }
  // XP for a gacha unit ({ level, xp }): its stats come from its level, nothing to roll
  function giveXpGacha(g, amount, maxLevel) {
    const ups = [];
    g.xp = (g.xp || 0) + amount;
    while (g.level < maxLevel && g.xp >= xpToNext(g.level)) { g.xp -= xpToNext(g.level); g.level++; ups.push({ level: g.level }); }
    if (g.level >= maxLevel) g.xp = 0;
    return ups;
  }
  function canPromote(ch) { return ch.kind === "created" && ch.level >= MAX_LEVEL && !!CLASSES[ch.cls]; }
  function promote(ch, to) {
    if (!canPromote(ch) || !CLASSES[ch.cls].promo.includes(to)) return false;
    const p = PROMOTIONS[to];
    STATS.forEach((s) => { ch.stats[s] += p.bonus[s] || 0; });
    ch.cls = to; ch.level = 1; ch.xp = 0;
    return true;
  }

  // Gacha characters: rarity tier -> "virtual level", a flat bonus, fragments for a
  // duplicate and the chance (in %) to get that tier in one pull. Stats are fixed.
  // "secret" is never pulled normally: only during an event that announces it (drops).
  const RARITIES = [
    // level: only used to convert old saves (gacha units used to have a fixed level)
    // mult: all stats x mult (on top of the class and level) -> higher tiers are stronger at the same level
    { id: "commun",     name: "Commun",     color: "#b9bdc9", level: 8,  bonus: 0, mult: 1,    frag: 1,  rate: 62 },
    { id: "rare",       name: "Rare",       color: "#4fa8ff", level: 11, bonus: 1, mult: 1.06, frag: 2,  rate: 28 },
    { id: "epique",     name: "Épique",     color: "#b067ff", level: 14, bonus: 1, mult: 1.12, frag: 4,  rate: 7.5 },
    { id: "legendaire", name: "Légendaire", color: "#ffb43a", level: 18, bonus: 2, mult: 1.2,  frag: 8,  rate: 2 },
    { id: "mythique",   name: "Mythique",   color: "#ff4f6d", level: 20, bonus: 3, mult: 1.3,  frag: 15, rate: 0.4 },
    { id: "celeste",    name: "Céleste",    color: "#7ff3ff", level: 20, bonus: 5, mult: 1.42, frag: 25, rate: 0.1 },
    { id: "secret",     name: "Secret",     color: "#ffffff", level: 20, bonus: 6, mult: 1.5,  frag: 40, rate: 0 },
  ];
  const RARITY = {};
  RARITIES.forEach((t, i) => { RARITY[t.id] = Object.assign({ rank: i }, t); });
  // old saves / old roster used 3, 4, 5 stars
  RARITY[3] = RARITY.commun; RARITY[4] = RARITY.rare; RARITY[5] = RARITY.legendaire;
  const rarityOf = (r) => RARITY[r] || RARITY.commun;
  const AWAKEN_COST = [5, 10, 20, 35, 50];   // fragments for awakening 1..5
  const AWAKEN_MAX = 5;
  // average stats of a class at a level (growth applied as an average)
  function averageStats(cls, level) {
    const info = classInfo(cls);
    const baseCls = CLASSES[info.tier === 1 ? cls : info.from];
    const out = {};
    STATS.forEach((s) => {
      // gacha units can go past level 20 (awakening): they keep growing
      let v = baseCls.base[s] + (baseCls.growth[s] / 100) * (Math.min(level, MAX_LEVEL) - 1);
      if (info.tier === 2) v += (info.bonus[s] || 0) + (info.growth[s] / 100) * (4 + Math.max(0, level - MAX_LEVEL)); // a few promoted levels
      else v += (baseCls.growth[s] / 100) * Math.max(0, level - MAX_LEVEL);
      out[s] = Math.round(v);
    });
    return out;
  }
  // Gacha units level up too: level 1 to 20, +5 levels per awakening (max 45).
  const gachaMaxLevel = (awaken) => MAX_LEVEL + 5 * (awaken || 0);
  function gachaStats(entry, awaken, level) {
    const r = rarityOf(entry.rarity);
    const st = averageStats(entry.cls, level || r.level);
    const mult = r.mult * (1 + 0.05 * (awaken || 0));
    STATS.forEach((s) => { st[s] = Math.round((st[s] + r.bonus + ((entry.bonus || {})[s] || 0)) * mult); });
    return st;
  }

  // ======================================================================
  // 4. Weapons (forge)
  // ======================================================================
  const TIERS = [
    { id: "bronze", name: "Bronze", mat: "cuivre" },
    { id: "fer", name: "Fer", mat: "fer" },
    { id: "argent", name: "Argent", mat: "argent" },
    { id: "mithril", name: "Mithril", mat: "mithril" },
    { id: "cristal", name: "Cristal", mat: "cristal" },
  ];
  const QUALITIES = [
    { id: "commune", name: "Commune", rate: 60, mult: 1.0, crit: 0, color: "#b8b8c8" },
    { id: "peu", name: "Peu commune", rate: 25, mult: 1.15, crit: 0, color: "#5fd36a" },
    { id: "rare", name: "Rare", rate: 10, mult: 1.3, crit: 5, color: "#4fa8ff" },
    { id: "epique", name: "Épique", rate: 4, mult: 1.5, crit: 10, color: "#b067ff" },
    { id: "legendaire", name: "Légendaire", rate: 1, mult: 1.8, crit: 15, color: "#ffb43a" },
    // only with a mythic component (data/forge.js) or a map chest: never rolled at the forge
    { id: "mythique", name: "Mythique", rate: 0, mult: 2.1, crit: 20, color: "#ff4fd8" },
  ];
  const MAX_PLUS = 10;
  const UNIQUE_MULT = 2.1 * 1.08;   // mythic quality x a little more: always above what the forge makes
  const UNIQUE_DROP = { guardian: 15, raid: 10 }; // % chance per guardian beaten (first time) / per raid won
  // The 6 types the forge makes (the dagger of the Thief and the grimoire of the
  // Shaman share the sword / tome recipes: same type families).
  const FORGE_TYPES = ["sword", "lance", "axe", "bow", "tome", "staff"];
  const forgeTypeOf = (weaponType) => (weaponType === "dagger" ? "sword" : weaponType === "dark" ? "tome" : weaponType);

  function weaponStats(w, weaponType) {
    // w: a forged weapon {type, tier, quality, plus} or null (basic weapon)
    const t = WEAPONS[weaponType];
    if (!w) return { might: t.might - 1, hit: t.hit, crit: t.crit, name: t.name + " de base" };
    if (w.unique) {
      // a unique weapon: a bit above a legendary Cristal one, plus its own bonus
      const b = w.ubonus || {};
      return {
        might: Math.round((t.might + 12) * UNIQUE_MULT) + w.plus,
        hit: t.hit + 8 + (b.hit || 0),
        crit: t.crit + 20 + (b.crit || 0),
        stats: b.stats || null,
        name: (w.uname || "Arme unique") + (w.plus ? " +" + w.plus : ""),
      };
    }
    const q = QUALITIES[w.quality] || QUALITIES[0];
    const m = w.bmod || {}; // weapon model + components (lib/forge.js)
    return {
      might: Math.max(1, Math.round((t.might + w.tier * 3 + (m.might || 0)) * q.mult) + w.plus),
      hit: t.hit + w.tier * 2 + (m.hit || 0),
      crit: Math.max(0, t.crit + q.crit + (w.tier >= 3 ? 5 : 0) + (m.crit || 0)),
      name: (w.bname ? w.bname + " · " + TIERS[w.tier].name : TIERS[w.tier].name + " " + t.name.toLowerCase()) + (w.plus ? " +" + w.plus : ""),
    };
  }
  function craftCost(tier) {
    const mats = {};
    mats[TIERS[tier].mat] = 15 + tier * 5;
    if (tier > 0) mats[TIERS[tier - 1].mat] = 10 + tier * 5;
    return { gold: 30 * (tier + 1) * (tier + 1), mats, seconds: 20 * (tier + 1) * (tier + 1) };
  }
  function upgradeCost(w) {
    const mats = {}; mats[TIERS[w.tier].mat] = 3 * (w.plus + 1);
    return { gold: 25 * (w.plus + 1) * (w.plus + 1) * (w.tier + 1), mats };
  }
  // skill: the best Technique among the player's characters -> skill/2 % chance of one quality step up
  function rollQuality(r, skill) {
    let x = r() * 100, q = 0;
    for (let i = 0; i < QUALITIES.length; i++) { x -= QUALITIES[i].rate; if (x < 0) { q = i; break; } }
    if (skill && q < QUALITIES.length - 1 && r() * 100 < skill / 2) q++;
    return q;
  }

  // ======================================================================
  // 5. Combat units + the battle simulator (shared by dungeon estimates and arena)
  // ======================================================================
  // Build a fighting unit from a character (created or gacha) + its weapon.
  function makeUnit(src, opts) {
    opts = opts || {};
    const info = classInfo(src.cls);
    const wType = info.weapon;
    const ws = weaponStats(src.weapon || null, wType);
    const stats = Object.assign({}, src.stats);
    if (ws.stats) Object.keys(ws.stats).forEach((k) => { stats[k] = (stats[k] || 0) + ws.stats[k]; }); // unique weapon bonus
    return {
      uid: src.uid || src.id, owner: src.owner || null, name: src.name, cls: src.cls, className: info.name,
      tags: info.tags.slice(), weaponType: wType, weapon: ws,
      stats, maxHp: stats.hp, hp: stats.hp, row: src.row === "back" ? "back" : "front",
      tactic: src.tactic || "attaque", side: src.side || 0, debuff: { def: 0, res: 0 }, alive: true,
      boss: src.boss || null, art: src.art || null,
      perks: Object.assign({ dmg: 0, heal: 0, hit: 0, crit: 0, mine: 0 }, src.perks || {}), // awakening tree (lib/tree.js)
      // class skills (ready after 1 round). A unit without a level (old code) gets the 1st only.
      skills: src.boss || src.cls === "monster" ? [] : skillsFor(src.cls, src.level || 1).map(({ i }) => ({ id: familyOf(src.cls), i, cd: 1 }))
        .concat(src.weaponSkill ? [{ id: "w", def: src.weaponSkill, cd: 1 }] : []), // the skill of the weapon (lib/forge.js)
      st: {},                                                          // status effects (burn, freeze…)
      weakEl: src.weakEl || [], resistEl: src.resistEl || [], immune: src.immune || [], // monsters
      affixes: src.affixes || [],
    };
  }

  // ---------- elements, statuses, combos ----------
  // Every attack has an element: "phys", "mag", or the style from the awakening tree.
  const ELEMENT_NAMES = { phys: "Physique", mag: "Magie", feu: "Feu", glace: "Glace", foudre: "Foudre", poison: "Poison", sacre: "Sacré", ombre: "Ombre" };
  function elementMult(d, el) {
    if (d.immune && d.immune.includes(el)) return 0;
    if (d.weakEl && d.weakEl.includes(el)) return 1.5;
    if (d.resistEl && d.resistEl.includes(el)) return 0.5;
    return 1;
  }
  // the element guide shown on the phone (what each element does, and the combos)
  const ELEMENT_GUIDE = [
    ["phys", "Frappe la Défense. Un coup critique fait saigner (2 tours)."],
    ["mag", "Frappe la Résistance. Puissance x2 contre les ennemis en armure."],
    ["feu", "Brûlure 3 tours. Frappe la Résistance."],
    ["glace", "Peut geler (tour sauté, rare sur un boss), sinon ralentit (-15 précision). Chaque perso Glace fait viser les ennemis 5 de moins."],
    ["foudre", "Choc 2 tours (+15 % de dégâts subis) et un éclair rebondit sur un autre ennemi."],
    ["poison", "Frappe la Défense et en ignore la moitié. Jusqu'à 5 doses qui blessent à chaque tour : parfait contre les boss et les tanks."],
    ["sacre", "+30 % de dégâts contre les boss."],
    ["ombre", "Vole 8 % des dégâts en PV et maudit la cible (elle fait -15 % de dégâts)."],
  ];
  const COMBOS = [
    ["Vapeur", "glace", "feu", "Feu sur un ennemi gelé ou ralenti : +50 % du coup."],
    ["Choc thermique", "feu", "glace", "Glace sur un ennemi qui brûle : +40 % du coup."],
    ["Explosion toxique", "poison", "feu", "Feu sur un ennemi empoisonné : 15 % du coup par dose, sur tout son groupe."],
    ["Toxine électrique", "poison", "foudre", "Foudre sur un ennemi empoisonné : le poison passe à tous les autres."],
    ["Éclipse", "ombre", "sacre", "Sacré sur un ennemi maudit : +30 % du coup, puis il prend +30 % de dégâts (2 tours)."],
  ];
  const STATUS_NAMES = { burn: "Brûlure", poison: "Poison", bleed: "Saignement", freeze: "Gelé", chill: "Ralenti", shock: "Choc", curse: "Malédiction", mark: "Éclipse", stun: "Étourdi", taunt: "Provocation" };

  // Class skills: TWO per class family (the 2nd at level 10, or right away for a promoted
  // hero). Their power comes from the unit's STATS: `scale` adds stat x coef to the attack
  // (e.g. { mag: 0.4 } = +40 % of the Magie), so every character hits differently.
  //   kind: one / all / front / back (enemies) · heal / cleanse / buff / taunt (allies)
  //   hits: several blows · sure: never misses · drain: % of the damage healed · stun: base %
  //   heal: { mag, res } coefs · buff: % damage for 2 rounds (+ buffStat / 2)
  // Cooldown in rounds; Vitesse 20+ = -1 round, 40+ = -2 rounds (never under 1).
  const SK = (name, kind, cd, o) => Object.assign({ name, kind, cd, mult: 1, lvl: 1 }, o);
  const SKILLS = {
    epeiste:  [SK("Lame tournoyante", "front", 3, { mult: 0.7, scale: { spd: 0.5 } }),
               SK("Danse des lames", "one", 4, { mult: 0.45, hits: 3, scale: { skl: 0.4 }, lvl: 10 })],
    lancier:  [SK("Percée", "one", 3, { mult: 1.2, pierce: 30, scale: { str: 0.3, skl: 0.3 } }),
               SK("Balayage", "front", 4, { mult: 0.8, stun: 15, scale: { str: 0.4 }, lvl: 10 })],
    hachier:  [SK("Fendoir", "one", 4, { mult: 1.8, scale: { str: 0.6 } }),
               SK("Cri de guerre", "buff", 5, { buff: 20, buffStat: "str", lvl: 10 })],
    mage:     [SK("Boule de feu", "all", 3, { mult: 0.55, el: "feu", scale: { mag: 0.4 } }),
               SK("Javelot de glace", "one", 3, { mult: 1.4, el: "glace", scale: { mag: 0.6 }, lvl: 10 })],
    soigneur: [SK("Soin de groupe", "heal", 4, { heal: { mag: 0.6, res: 0.3 } }),
               SK("Purification", "cleanse", 4, { heal: { mag: 0.3, lck: 0.3 }, lvl: 10 })],
    chaman:   [SK("Nuée toxique", "all", 4, { mult: 0.35, el: "poison", scale: { mag: 0.3 } }),
               SK("Drain d'âme", "one", 4, { mult: 1.2, el: "ombre", drain: 50, scale: { mag: 0.5 }, lvl: 10 })],
    archer:   [SK("Pluie de flèches", "all", 3, { mult: 0.45, scale: { skl: 0.4 } }),
               SK("Tir visé", "one", 4, { mult: 1.6, sure: true, crit: 10, scale: { skl: 0.6, lck: 0.2 }, lvl: 10 })],
    voleur:   [SK("Coup sournois", "one", 4, { mult: 1.3, crit: 100, scale: { spd: 0.4 } }),
               SK("Lames empoisonnées", "one", 3, { mult: 0.8, el: "poison", stacks: 2, scale: { lck: 0.4 }, lvl: 10 })],
    cavalier: [SK("Charge", "one", 4, { mult: 1.4, stun: 20, scale: { str: 0.3, spd: 0.3 } }),
               SK("Étendard", "buff", 5, { buff: 15, buffStat: "lck", lvl: 10 })],
    pegase:   [SK("Piqué", "back", 3, { mult: 1.3, scale: { spd: 0.5 } }),
               SK("Vent céleste", "heal", 5, { heal: { res: 0.5, spd: 0.2 }, lvl: 10 })],
    wyverne:  [SK("Souffle", "front", 4, { mult: 0.7, el: "feu", scale: { str: 0.3 } }),
               SK("Écrasement", "one", 4, { mult: 1.5, stun: 15, scale: { def: 0.5 }, lvl: 10 })],
    armure:   [SK("Provocation", "taunt", 4, { fort: { def: 0.6 } }),
               SK("Riposte", "one", 3, { mult: 1.0, scale: { def: 0.8 }, lvl: 10 })],
  };
  // 3rd and 4th skills (levels 20 and 30)
  const MORE = {
    epeiste:  [SK("Mille entailles", "one", 5, { mult: 0.35, hits: 5, scale: { spd: 0.25 }, lvl: 20 }), SK("Frappe du héros", "one", 6, { mult: 2.2, crit: 30, scale: { str: 0.4, skl: 0.3 }, lvl: 30 })],
    lancier:  [SK("Rempart de lances", "taunt", 5, { fort: { def: 0.4 }, lvl: 20 }), SK("Lance céleste", "all", 5, { mult: 0.7, pierce: 30, scale: { str: 0.3 }, lvl: 30 })],
    hachier:  [SK("Brise-crâne", "one", 4, { mult: 1.6, stun: 30, scale: { str: 0.4 }, lvl: 20 }), SK("Massacre", "all", 6, { mult: 0.8, drain: 20, scale: { str: 0.4 }, lvl: 30 })],
    mage:     [SK("Chaîne d'éclairs", "all", 4, { mult: 0.5, el: "foudre", scale: { mag: 0.4 }, lvl: 20 }), SK("Météore", "all", 6, { mult: 0.9, el: "feu", scale: { mag: 0.5 }, lvl: 30 })],
    soigneur: [SK("Bouclier de foi", "ward", 5, { ward: { mag: 0.5 }, lvl: 20 }), SK("Miracle", "heal", 6, { heal: { mag: 1.0, res: 0.5 }, lvl: 30 })],
    chaman:   [SK("Malédiction", "all", 4, { mult: 0.3, el: "ombre", scale: { mag: 0.3 }, lvl: 20 }), SK("Peste", "all", 6, { mult: 0.5, el: "poison", stacks: 3, scale: { mag: 0.3 }, lvl: 30 })],
    archer:   [SK("Flèche empoisonnée", "one", 3, { mult: 1.0, el: "poison", stacks: 2, scale: { skl: 0.4 }, lvl: 20 }), SK("Pluie d'étoiles", "all", 6, { mult: 0.8, crit: 15, scale: { skl: 0.5 }, lvl: 30 })],
    voleur:   [SK("Pas de l'ombre", "one", 4, { mult: 1.5, el: "ombre", crit: 40, scale: { spd: 0.4 }, lvl: 20 }), SK("Danse mortelle", "all", 6, { mult: 0.6, hits: 2, scale: { spd: 0.3, lck: 0.2 }, lvl: 30 })],
    cavalier: [SK("Piétinement", "front", 5, { mult: 0.9, stun: 25, scale: { str: 0.3, spd: 0.2 }, lvl: 20 }), SK("Charge de cavalerie", "all", 6, { mult: 0.8, scale: { str: 0.3, spd: 0.3 }, lvl: 30 })],
    pegase:   [SK("Plongeon", "one", 4, { mult: 1.6, crit: 20, scale: { spd: 0.5 }, lvl: 20 }), SK("Tempête d'ailes", "all", 5, { mult: 0.6, el: "foudre", scale: { spd: 0.4 }, lvl: 30 })],
    wyverne:  [SK("Morsure", "one", 4, { mult: 1.6, drain: 30, scale: { str: 0.4 }, lvl: 20 }), SK("Souffle infernal", "all", 6, { mult: 0.8, el: "feu", scale: { str: 0.3, def: 0.3 }, lvl: 30 })],
    armure:   [SK("Forteresse", "ward", 5, { ward: { def: 0.5 }, lvl: 20 }), SK("Bélier", "one", 5, { mult: 1.8, stun: 35, scale: { def: 0.7 }, lvl: 30 })],
  };
  // an id per skill (its sound: games/gachamax/sounds/sk-<id>.mp3)
  const slug = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // the icon of a skill (ui/skill-<key>.png, PixelLab): from its kind, element and weapon
  const WEAPON_ICON = { sword: "sword", dagger: "dagger", lance: "spear", axe: "axe", bow: "arrow", tome: "magic", dark: "magic", staff: "holystrike" };
  function skillIcon(sk, weapon) {
    const k = sk.kind;
    if (k === "heal") return "heal";
    if (k === "cleanse") return "purify";
    if (k === "buff") return "warcry";
    if (k === "taunt") return "shield";
    if (k === "ward") return "barrier";
    if (sk.drain) return "drain";
    if (sk.el) return sk.el;
    if (/charge/i.test(sk.name)) return "charge";
    if (k === "back") return "charge";
    if (sk.stun) return "smash";
    if (k === "all" || k === "front") return weapon === "bow" ? "arrow" : "whirl";
    if ((sk.hits || 0) > 1) return "multi";
    if ((sk.crit || 0) >= 40) return "crit";
    if (sk.pierce) return "spear";
    return WEAPON_ICON[weapon] || "sword";
  }
  Object.keys(SKILLS).forEach((f) => { SKILLS[f].push(...(MORE[f] || [])); SKILLS[f].forEach((sk) => { sk.id = "c-" + slug(sk.name); sk.icon = "skill-" + skillIcon(sk, classInfo(f) ? classInfo(f).weapon : "sword") + ".png"; }); });
  // the definition behind a skill slot of a unit (class skill, or the skill of its weapon)
  const skillDef = (slot) => slot.def || (SKILLS[slot.id] && SKILLS[slot.id][slot.i]);
  const skillFlat = (sk, stats) => Math.round(Object.entries(sk.scale || {}).reduce((t, [k, c]) => t + (stats[k] || 0) * c, 0));
  const skillCd = (sk, stats) => Math.max(1, sk.cd - (stats.spd >= 40 ? 2 : stats.spd >= 20 ? 1 : 0));
  const healOf = (sk, a) => Math.round(Object.entries(sk.heal || {}).reduce((t, [k, c]) => t + (a.stats[k] || 0) * c, 0) + a.weapon.might * 0.5);
  // the skills a unit can use (level 10 unlocks the 2nd, a promoted hero has both)
  function skillsFor(cls, level, created) {
    const list = SKILLS[familyOf(cls)] || [];
    const info = classInfo(cls);
    return list.map((sk, i) => ({ i, sk })).filter(({ sk }) => (info && info.tier === 2) || (level || 1) >= sk.lvl);
  }
  // text for the phone, with the numbers of THIS unit
  const KIND_TEXT = { ward: "protège toute l'équipe (2 tours)", one: "un ennemi", all: "tous les ennemis", front: "le rang avant", back: "le rang arrière", heal: "soigne toute l'équipe", cleanse: "retire les malus de l'équipe et la soigne", buff: "bonus de dégâts à l'équipe (2 tours)", taunt: "attire les coups sur lui (2 tours)" };
  const pctTxt = (v) => Math.round(v * 100) + " %";
  function skillText(sk, stats, might) {
    const parts = [KIND_TEXT[sk.kind]];
    if (sk.scale) parts.push(`${pctTxt(sk.mult)} des dégâts + ${Object.entries(sk.scale).map(([k, c]) => pctTxt(c) + " " + STAT_NAMES[k]).join(" + ")} (+${skillFlat(sk, stats)})`);
    if (sk.hits) parts.push(sk.hits + " coups");
    if (sk.el) parts.push("élément " + ELEMENT_NAMES[sk.el]);
    if (sk.pierce) parts.push(`ignore ${sk.pierce} % de la Défense`);
    if (sk.crit) parts.push(sk.crit >= 100 ? "critique assuré" : `+${sk.crit} critique`);
    if (sk.sure) parts.push("ne rate jamais");
    if (sk.stun) parts.push(`étourdit (${sk.stun} % + Force/2)`);
    if (sk.drain) parts.push(`rend ${sk.drain} % des dégâts en PV`);
    if (sk.stacks) parts.push(`${sk.stacks} doses de poison`);
    if (sk.heal) parts.push(`${Object.entries(sk.heal).map(([k, c]) => pctTxt(c) + " " + STAT_NAMES[k]).join(" + ")} (≈ ${Math.round(Object.entries(sk.heal).reduce((t, [k, c]) => t + (stats[k] || 0) * c, 0) + (might || 0) * 0.5)} PV)`);
    if (sk.buff) parts.push(`+${sk.buff + Math.floor((stats[sk.buffStat] || 0) / 2)} % (${sk.buff} + ${STAT_NAMES[sk.buffStat]}/2)`);
    if (sk.ward) parts.push(`-${Math.min(50, Math.round(Object.entries(sk.ward).reduce((t, [k, c]) => t + (stats[k] || 0) * c, 0)))} % de dégâts subis (${Object.entries(sk.ward).map(([k, c]) => STAT_NAMES[k] + " x" + c).join(" + ")})`);
    if (sk.fort) parts.push(`-${Math.min(60, Math.round((stats.def || 0) * sk.fort.def))} % de dégâts subis (Défense x${sk.fort.def})`);
    const cd = skillCd(sk, stats);
    parts.push(`recharge ${cd} tour${cd > 1 ? "s" : ""}${cd < sk.cd ? " (Vitesse)" : ""}`);
    return parts.join(" · ");
  }

  // Rare monsters' affixes (dungeon)
  const AFFIXES = {
    blinde:  { name: "Blindé" },
    rapide:  { name: "Rapide" },
    reflet:  { name: "Renvoie les coups" },
    regen:   { name: "Se régénère" },
    immun:   { name: "Immunisé" },
    invoc:   { name: "Invocateur" },
    enrage:  { name: "Enragé" },
    vampire: { name: "Vampirique" },
  };

  // Expected / rolled numbers of one attack. o (optional, skills): { el, mult, pierce, crit, noDouble }
  // Awakening-tree perks (lib/tree.js) change the damage STYLE here:
  //   conv: "mag" (Magie vs Résistance), "phys" (Force vs Défense), "def" (hit with Défense)
  //   element: every element but poison hits the Résistance; poison ignores half the defense.
  function attackPreview(a, d, battleBonus, o) {
    o = o || {};
    const w = WEAPONS[a.weaponType];
    const pk = a.perks || {}, dk = d.perks || {}, ast = a.st || {}, dst = d.st || {};
    const tri = triangle(a.weaponType, d.weaponType);
    let kind = w.dmg === "phys" ? "phys" : "mag";
    if (pk.conv === "mag") kind = "mag";
    if (pk.conv === "phys" || pk.conv === "def") kind = "phys";
    const el = o.el || pk.element || kind;
    const elemental = el !== "phys" && el !== "mag";
    let might = a.weapon.might;
    if (a.weaponType === "bow" && d.tags.includes("flying")) might *= 3;          // arcs x3 contre les volants
    if (kind === "mag" && d.tags.includes("armored")) might *= 2;                 // magie efficace contre les armures
    if (d.boss && d.boss.weak && d.boss.weak.includes(a.weaponType)) might = Math.round(might * 1.5);
    const atkStat = pk.conv === "def" ? a.stats.def : kind === "mag" ? a.stats.mag : a.stats.str;
    const atk = atkStat + might + tri + (o.flat || 0);
    const guard = d.guarding ? 1.3 : 1;
    const useRes = kind === "mag" || (elemental && el !== "poison");
    let defv = (useRes ? Math.max(0, d.stats.res - d.debuff.res) : Math.max(0, d.stats.def - d.debuff.def)) * guard;
    if (el === "poison") defv *= 0.5;
    const pierce = (pk.pierce || 0) + (o.pierce || 0);
    if (pierce) defv *= Math.max(0, 1 - pierce / 100);
    let dmg = Math.max(1, Math.round(atk - defv));
    if (battleBonus) dmg = Math.round(dmg * (1 + battleBonus));
    let mult = (1 + (pk.dmg || 0) / 100) * (o.mult || 1) * elementMult(d, el);
    if (el === "sacre" && d.boss) mult *= 1.3;
    if (pk.execute && d.maxHp && d.hp < d.maxHp * 0.3) mult *= 1 + pk.execute / 100;
    if (dk.armor) mult *= Math.max(0.2, 1 - dk.armor / 100);
    if (dst.shock) mult *= 1.15;
    if (dst.mark) mult *= 1.3;
    if (ast.curse) mult *= 0.85;
    if (ast.rage) mult *= 1 + (ast.ragePct || 0) / 100;                       // "Cri de guerre", "Étendard"
    if (dst.fort) mult *= 1 - Math.min(60, dst.fortPct || 0) / 100;           // "Provocation"
    if (a.enraged) mult *= a.boss ? 2 : 1.5;
    dmg = mult === 0 ? 0 : Math.max(1, Math.round(dmg * mult));
    let hit = (pk.hit || 0) + a.weapon.hit + a.stats.skl * 2 + Math.floor(a.stats.lck / 2) + tri * 15 - (a.tags.includes("clumsy") ? 10 : 0) - (a.guarding ? 15 : 0) - (ast.chill ? 15 : 0);
    hit -= d.stats.spd * 2 + d.stats.lck + (dk.dodge || 0);
    hit = pk.alwaysHit || o.sure || o.crit >= 100 ? 100 : clamp(Math.round(hit), 5, 100);
    let crit = (pk.crit || 0) + (o.crit || 0) + a.weapon.crit + Math.floor(a.stats.skl / 2) + (a.tags.includes("crit") ? 15 : 0) - d.stats.lck;
    crit = pk.noCrit ? 0 : clamp(Math.round(crit), 0, 100);
    const doubles = !o.noDouble && (!!pk.multi || a.stats.spd >= d.stats.spd + 4);
    return { dmg, hit, crit, doubles, el };
  }
  // average damage of one action (dungeon estimates)
  function expectedDamage(a, d) {
    const p = attackPreview(a, d, 0);
    const pk = a.perks || {};
    let v = (p.hit / 100) * p.dmg * (1 + 2 * (p.crit / 100)) * (p.doubles ? 2 : 1);
    if (pk.execute && !d.maxHp) v *= 1 + pk.execute / 100 * 0.25;
    if (p.el === "feu") v *= 1.3;            // burn
    if (p.el === "poison") v *= 1.25;        // stacks
    if (p.el === "foudre") v *= 1 + (35 + (pk.chain || 0)) / 100 * 0.4;
    return v;
  }
  const isHealer = (u) => WEAPONS[u.weaponType].dmg === "heal";
  const isHealerClass = (cls) => { try { return WEAPONS[classInfo(cls).weapon].dmg === "heal"; } catch (e) { return false; } };

  // ---------- step-by-step battle (the TV and the phone show one action at a time) ----------
  // sides: [unitsOfSide0, unitsOfSide1]. opts: { seed, maxRounds, timeoutWinner }
  function createBattle(sides, opts) {
    opts = opts || {};
    const units = [];
    sides.forEach((list, side) => list.forEach((u) => {
      u.side = side; units.push(u);
      // units built elsewhere (monsters, old saves) get the fields the engine reads
      u.st = u.st || {}; u.affixes = u.affixes || []; u.weakEl = u.weakEl || []; u.resistEl = u.resistEl || []; u.immune = u.immune || []; u.perks = u.perks || {};
      if (!Array.isArray(u.skills)) u.skills = [];
    }));
    return { units, round: 0, queue: [], rng: (opts.seed >>> 0) || 1, maxRounds: opts.maxRounds || 40,
      timeoutWinner: opts.timeoutWinner == null ? null : opts.timeoutWinner, over: false, winner: null, bonus: [0, 0], summons: 0 };
  }
  const aliveOf = (b, side) => b.units.filter((u) => u.alive && u.side === side);
  function startRound(b, r, ev) {
    b.round++;
    const order = b.units.filter((u) => u.alive).map((u) => ({ u, k: (u.tags.includes("first") ? 1000 : 0) + u.stats.spd + (u.affixes.includes("rapide") ? 8 : 0) + r() }));
    order.sort((x, y) => y.k - x.k);
    b.queue = order.map((x) => x.u.uid);
    // a boss in phase 2+ and "Rapide" monsters act twice per round
    b.units.filter((u) => u.alive && ((u.boss && u.boss.phase >= 2) || u.affixes.includes("rapide"))).forEach((u) => b.queue.push(u.uid));
    b.units.forEach((u) => { u.guarding = false; (u.skills || []).forEach((k) => { if (k.cd > 0) k.cd--; }); });
    // "regen" perks (tree): each unit heals its whole side a little at the start of a round
    b.units.filter((u) => u.alive && u.perks && u.perks.regen).forEach((u) => {
      aliveOf(b, u.side).forEach((x) => { x.hp = Math.min(x.maxHp, x.hp + u.perks.regen); });
    });
    // bosses get angry after 20 rounds
    if (b.round === 21) b.units.filter((u) => u.alive && u.boss && !u.enraged).forEach((u) => { u.enraged = true; ev.push({ t: "special", a: u.uid, text: `${u.name} entre en rage ! (dégâts x2)` }); });
  }
  function chooseTarget(b, a, r, kind) {
    const foes = aliveOf(b, 1 - a.side);
    if (!foes.length) return null;
    const front = foes.filter((u) => u.row === "front");
    const reach = kind === "back" ? (foes.filter((u) => u.row === "back").length ? foes.filter((u) => u.row === "back") : foes)
      : WEAPONS[a.weaponType].ranged || !front.length ? foes : front;
    const taunt = reach.filter((u) => u.st && u.st.taunt);
    if (taunt.length) return taunt[0];
    if (a.tactic === "faiblesse") return reach.slice().sort((x, y) => expectedDamage(a, y) - expectedDamage(a, x))[0];
    if (a.boss || a.cls === "monster") return r.pick(reach);
    return reach.slice().sort((x, y) => x.hp - y.hp)[0]; // focus the weakest
  }
  // damage that does not come from a normal swing (thorns, bolts, burns, combos)
  function hurt(b, src, d, dmg, ev, extra) {
    if (!d.alive || dmg <= 0) return;
    dmg = absorb(b, d, dmg, extra && extra.el, ev);
    d.hp = Math.max(0, d.hp - dmg);
    ev.push(Object.assign({ t: "attack", a: src.uid, d: d.uid, hit: true, crit: false, dmg, hp: d.hp }, extra));
    if (d.hp <= 0) { d.alive = false; ev.push({ t: "ko", u: d.uid }); }
  }
  // boss shield: only its element breaks it fast; everything else does 25 %
  function absorb(b, d, dmg, el, ev) {
    const sh = d.boss && d.boss.shield;
    if (!sh || sh.hp <= 0 || dmg <= 0) return dmg;
    const toShield = el === sh.el ? dmg * 2 : Math.round(dmg * 0.25);
    sh.hp = Math.max(0, sh.hp - toShield);
    ev.push({ t: "shield", u: d.uid, hp: sh.hp, max: sh.max, el: sh.el });
    if (sh.hp <= 0) { d.st.stun = 1; ev.push({ t: "special", a: d.uid, text: `Bouclier brisé ! ${d.name} est étourdi.` }); }
    return 0;
  }
  // status after a hit, and the COMBOS when two elements meet on the same target
  function applyElement(b, a, d, el, dmg, crit, r, ev, stacks) {
    if (!d.alive && el !== "feu") return;
    const st = d.st, foesOfD = () => aliveOf(b, d.side).filter((u) => u !== d);
    const combo = (name, extraDmg, targets) => {
      ev.push({ t: "combo", name, d: d.uid });
      (targets || [d]).forEach((x) => hurt(b, a, x, Math.max(1, Math.round(extraDmg)), ev, { combo: name }));
    };
    if (el === "feu") {
      if (st.freeze || st.chill) { delete st.freeze; delete st.chill; combo("Vapeur", dmg * 0.5); }
      else if (st.poison) { const n = st.poison.n; delete st.poison; combo("Explosion toxique", dmg * 0.15 * n, aliveOf(b, d.side)); }
      // burn: 20 % of the hit + Magie / 4 per turn
      if (d.alive) { st.burn = { t: 3, dmg: Math.max(1, Math.round(dmg * 0.2 + a.stats.mag / 4)) }; ev.push({ t: "status", u: d.uid, s: "burn" }); }
    } else if (el === "glace") {
      if (st.burn) { delete st.burn; combo("Choc thermique", dmg * 0.4); }
      // freeze chance: 15 % + (Technique + Chance) / 4 - target's Résistance / 3 (bosses: a third)
      const fz = clamp(15 + (a.stats.skl + a.stats.lck) / 4 - d.stats.res / 3, 5, 60) * (d.boss ? 0.35 : 1);
      if (d.alive && r() * 100 < fz) { st.freeze = 1; ev.push({ t: "status", u: d.uid, s: "freeze" }); }
      else if (d.alive) { st.chill = 2; ev.push({ t: "status", u: d.uid, s: "chill" }); }
    } else if (el === "foudre") {
      if (st.poison) { const p = st.poison; foesOfD().forEach((x) => { x.st.poison = { n: p.n, t: 3, dmg: p.dmg }; }); combo("Toxine électrique", dmg * 0.2, foesOfD()); }
      if (d.alive) { st.shock = 2; ev.push({ t: "status", u: d.uid, s: "shock" }); }
      const other = foesOfD();
      if (other.length) hurt(b, a, r.pick(other), Math.max(1, Math.round(dmg * (35 + ((a.perks || {}).chain || 0)) / 100)), ev, { chain: true, el: "foudre" });
    } else if (el === "poison") {
      // poison: up to 5 doses, each 10 % of the hit + Magie / 5 per turn
      const p = st.poison || { n: 0, t: 3, dmg: 0 };
      p.n = Math.min(5, p.n + (stacks || 1)); p.t = 3; p.dmg = Math.max(p.dmg, Math.max(1, Math.round(dmg * 0.1 + a.stats.mag / 5)));
      st.poison = p; ev.push({ t: "status", u: d.uid, s: "poison", n: p.n });
    } else if (el === "sacre") {
      if (st.curse) { delete st.curse; st.mark = 2; combo("Éclipse", dmg * 0.3); }
    } else if (el === "ombre") {
      st.curse = 2; ev.push({ t: "status", u: d.uid, s: "curse" });
    } else if (el === "phys" && crit) {
      st.bleed = { t: 2, dmg: Math.max(1, Math.round(dmg * 0.25 + a.stats.str / 5)) }; ev.push({ t: "status", u: d.uid, s: "bleed" });
    }
  }
  function strike(b, a, d, r, ev, mult, o) {
    o = Object.assign({}, o || {});
    if (mult) o.mult = (o.mult || 1) * mult;
    const pv = attackPreview(a, d, a.side === 0 ? b.bonus[0] : b.bonus[1], o);
    const pk = a.perks || {}, dk = d.perks || {};
    const swings = pv.doubles ? 2 : 1;
    for (let i = 0; i < swings && d.alive; i++) {
      // GLACE: each ice unit of the other side makes this attacker aim worse (-5, up to -20)
      const ice = Math.min(4, b.units.filter((u) => u.alive && u.side !== a.side && (u.perks || {}).element === "glace").length);
      const hit = r() * 100 < (pv.hit >= 100 ? 100 : Math.max(5, pv.hit - 5 * ice));
      const crit = hit && r() * 100 < pv.crit;
      let dmg = hit ? pv.dmg * (crit ? 3 : 1) : 0;
      dmg = absorb(b, d, dmg, pv.el, ev);
      d.hp = Math.max(0, d.hp - dmg);
      ev.push({ t: "attack", a: a.uid, d: d.uid, hit, crit, dmg, hp: d.hp, second: i > 0, el: pv.el, skill: o.skill || undefined, weak: elementMult(d, pv.el) });
      if (hit) {
        if (a.tags.includes("debuff")) { const cap = d.boss ? 4 : 6, step = d.boss ? 1 : 2; d.debuff.def = Math.min(cap, d.debuff.def + step); d.debuff.res = Math.min(cap, d.debuff.res + step); ev.push({ t: "debuff", d: d.uid }); }
        if (d.hp <= 0) { d.alive = false; ev.push({ t: "ko", u: d.uid }); }
        if (dmg > 0) {
          const leech = (pk.leech || 0) + (pv.el === "ombre" ? 8 : 0) + (a.affixes.includes("vampire") ? 20 : 0);
          if (leech && a.alive && a.hp < a.maxHp) { const amount = Math.min(a.maxHp - a.hp, Math.max(1, Math.round(dmg * leech / 100))); a.hp += amount; ev.push({ t: "heal", a: a.uid, d: a.uid, amount, hp: a.hp, leech: true }); }
          applyElement(b, a, d, pv.el, dmg, crit, r, ev, o.stacks);
          // stun chance: the skill's base + Force / 2 - target's Défense / 3 (bosses: a third)
          const stun = o.stun ? clamp(o.stun + a.stats.str / 2 - d.stats.def / 3, 5, 80) * (d.boss ? 0.35 : 1) : 0;
          if (stun && d.alive && r() * 100 < stun) { d.st.stun = 1; ev.push({ t: "status", u: d.uid, s: "stun" }); }
          const thorns = (dk.thorns || 0) + (d.affixes.includes("reflet") ? 30 : 0);
          if (thorns && a.alive) hurt(b, d, a, Math.max(1, Math.round(dmg * thorns / 100)), ev, { thorns: true });
        }
      } else if (d.hp <= 0) { d.alive = false; ev.push({ t: "ko", u: d.uid }); }
    }
  }
  // start of a unit's action: damage over time, frozen/stunned units lose their turn
  function tickStatus(b, u, ev) {
    const st = u.st;
    ["burn", "poison", "bleed"].forEach((k) => {
      if (!st[k] || !u.alive) return;
      // Résistance softens burn and poison, Défense softens bleeding (down to 40 %)
      const soft = Math.max(0.4, 1 - (k === "bleed" ? u.stats.def : u.stats.res) / 150);
      const dmg = Math.max(1, Math.round(st[k].dmg * (k === "poison" ? st[k].n : 1) * soft));
      u.hp = Math.max(0, u.hp - dmg);
      ev.push({ t: "dot", u: u.uid, s: k, dmg, hp: u.hp });
      if (--st[k].t <= 0) delete st[k];
      if (u.hp <= 0) { u.alive = false; ev.push({ t: "ko", u: u.uid }); }
    });
    if (u.alive && u.affixes.includes("regen") && u.hp < u.maxHp) { const amount = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.05)); u.hp += amount; ev.push({ t: "heal", a: u.uid, d: u.uid, amount, hp: u.hp }); }
    if (u.alive && u.affixes.includes("enrage") && !u.enraged && u.hp < u.maxHp / 2) { u.enraged = true; ev.push({ t: "special", a: u.uid, text: `${u.name} s'enrage !` }); }
    let skip = null;
    if (st.freeze) { skip = "freeze"; delete st.freeze; }
    else if (st.stun) { skip = "stun"; delete st.stun; }
    ["chill", "shock", "curse", "mark", "taunt", "rage", "fort"].forEach((k) => { if (st[k] && --st[k] <= 0) { delete st[k]; delete st[k + "Pct"]; } });
    if (skip && u.alive) ev.push({ t: "skip", u: u.uid, s: skip });
    return !u.alive || !!skip;
  }
  const BAD = ["burn", "poison", "bleed", "freeze", "chill", "stun", "curse", "shock", "mark"];
  // a class skill (also used by the ultimate, with power x1.5). slot: an entry of a.skills
  function useSkill(b, a, r, ev, power, slot) {
    const sk = skillDef(slot);
    if (!sk) return false;
    const foes = aliveOf(b, 1 - a.side), allies = aliveOf(b, a.side);
    const pw = power || 1;
    if (sk.kind === "ward") { // "Bouclier de foi", "Forteresse": the whole team takes less damage
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      const pct = Math.min(50, Math.round(Object.entries(sk.ward).reduce((t, [k, c]) => t + (a.stats[k] || 0) * c, 0) * pw));
      allies.forEach((u) => { u.st.fort = 2; u.st.fortPct = Math.max(u.st.fortPct || 0, pct); ev.push({ t: "status", u: u.uid, s: "fort" }); });
      slot.cd = skillCd(sk, a.stats);
      return true;
    }
    if (sk.kind === "heal" || sk.kind === "cleanse") {
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      const base = healOf(sk, a) * pw * (1 + ((a.perks || {}).heal || 0) / 100);
      allies.forEach((u) => {
        if (sk.kind === "cleanse") { const had = BAD.filter((k) => u.st[k]); had.forEach((k) => delete u.st[k]); if (had.length) ev.push({ t: "cleanse", u: u.uid }); }
        const amount = Math.min(u.maxHp - u.hp, Math.max(1, Math.round(base)));
        if (amount > 0) { u.hp += amount; ev.push({ t: "heal", a: a.uid, d: u.uid, amount, hp: u.hp }); }
      });
    } else if (sk.kind === "buff") {
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      const pct = Math.round((sk.buff + Math.floor((a.stats[sk.buffStat] || 0) / 2)) * pw);
      allies.forEach((u) => { u.st.rage = 2; u.st.ragePct = pct; ev.push({ t: "status", u: u.uid, s: "rage" }); });
    } else if (sk.kind === "taunt") {
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      a.st.taunt = 2; a.guarding = true; ev.push({ t: "status", u: a.uid, s: "taunt" });
      if (sk.fort) { a.st.fort = 2; a.st.fortPct = Math.round(a.stats.def * sk.fort.def * pw); }
    } else {
      if (!foes.length) return false;
      let targets;
      if (sk.kind === "all") targets = foes;
      else if (sk.kind === "front") { const f = foes.filter((u) => u.row === "front"); targets = f.length ? f : foes; }
      else { const t = chooseTarget(b, a, r, sk.kind); targets = t ? [t] : []; }
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      // the awakening-tree style wins over the skill's own element (a frost mage's fireball is made of ice)
      const o = { skill: sk.name, el: (a.perks || {}).element || sk.el, pierce: sk.pierce, crit: sk.crit, stun: sk.stun, sure: sk.sure, stacks: sk.stacks,
        flat: skillFlat(sk, a.stats), noDouble: true };
      // healers' skills that hit use light magic
      const att = isHealer(a) ? Object.assign({}, a, { weaponType: "tome" }) : a;
      const from = ev.length;
      targets.forEach((d) => { for (let h = 0; h < (sk.hits || 1) && d.alive; h++) strike(b, att, d, r, ev, sk.mult * pw, o); });
      if (sk.drain && a.alive) {
        const dealt = ev.slice(from).filter((e) => e.t === "attack" && e.a === a.uid && e.hit).reduce((t, e) => t + e.dmg, 0);
        const amount = Math.min(a.maxHp - a.hp, Math.round(dealt * sk.drain / 100));
        if (amount > 0) { a.hp += amount; ev.push({ t: "heal", a: a.uid, d: a.uid, amount, hp: a.hp, leech: true }); }
      }
    }
    slot.cd = skillCd(sk, a.stats);
    // global cooldown: after a skill, the unit's other skills wait at least 2 rounds (skills ≈ half of the damage, not all)
    (a.skills || []).forEach((o) => { if (o !== slot) o.cd = Math.max(o.cd, GCD); });
    return true;
  }
  const GCD = 2;
  // which ready skill is worth using now? (null = none)
  function pickSkill(b, a, any) {
    const allies = aliveOf(b, a.side), foes = aliveOf(b, 1 - a.side);
    let best = null, bestScore = 0;
    (a.skills || []).forEach((slot) => {
      if (!any && slot.cd > 0) return;
      const sk = skillDef(slot);
      if (!sk) return;
      let score = 0;
      if (sk.kind === "heal") score = allies.some((u) => u.hp < u.maxHp * 0.6) ? 3 : 0;
      else if (sk.kind === "cleanse") score = allies.some((u) => BAD.some((k) => u.st[k])) ? 2.5 : allies.some((u) => u.hp < u.maxHp * 0.5) ? 1 : 0;
      else if (sk.kind === "buff") score = allies.some((u) => u.st.rage) ? 0 : 2;
      else if (sk.kind === "ward") score = allies.some((u) => u.st.fort) ? 0 : allies.some((u) => u.hp < u.maxHp * 0.7) ? 2.2 : 1;
      else if (sk.kind === "taunt") score = allies.length > 1 && !a.st.taunt ? 1.5 : 0;
      else score = sk.mult * (sk.hits || 1) * (sk.kind === "all" ? foes.length : sk.kind === "front" ? Math.max(1, foes.filter((u) => u.row === "front").length) : 1);
      if (score > bestScore) { bestScore = score; best = slot; }
    });
    return best;
  }
  // ULTIMATE (dungeon, the player taps it): every unit of the side uses its best skill at once, x1.5
  function ultimate(b, side, ev) {
    const r = rng(b.rng);
    ev.push({ t: "ult", side });
    aliveOf(b, side).forEach((u) => {
      if (b.over) return;
      const slot = pickSkill(b, u, true) || (u.skills || [])[0];
      if (slot) useSkill(b, u, r, ev, 1.5, slot);
    });
    b.units.filter((u) => u.boss && u.alive).forEach((u) => bossPhase(b, u, ev));
    if (!aliveOf(b, 0).length || !aliveOf(b, 1).length) finish(b, ev, false);
    b.rng = r.state();
  }
  function bossPhase(b, u, ev) {
    if (!u.boss) return;
    const ratio = u.hp / u.maxHp;
    const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (phase > u.boss.phase) {
      u.boss.phase = phase;
      ev.push({ t: "phase", u: u.uid, phase, text: (u.boss.phaseText || [])[phase - 1] || "" });
      // its weakness changes with the phase
      if (u.boss.weakByPhase && u.boss.weakByPhase[phase - 1]) { u.weakEl = [u.boss.weakByPhase[phase - 1]]; ev.push({ t: "weak", u: u.uid, el: u.weakEl[0] }); }
      // phase 2: elemental shield (only its element breaks it fast)
      if (phase === 2 && u.boss.shieldEl) { const max = Math.round(u.maxHp * 0.15); u.boss.shield = { el: u.boss.shieldEl, hp: max, max }; ev.push({ t: "shield", u: u.uid, hp: max, max, el: u.boss.shieldEl, up: true }); }
    }
  }
  // Summoner rares: a small minion every 3 rounds (2 at most per battle)
  function summon(b, a, ev) {
    if (!a.affixes.includes("invoc") || b.round % 3 !== 0 || b.summons >= 2) return;
    b.summons++;
    const m = { uid: a.uid + "-s" + b.summons, name: "Sbire", cls: "monster", tags: [], weaponType: "axe", weapon: { might: 0, hit: 70, crit: 0 },
      stats: Object.assign({}, a.stats, { hp: Math.round(a.maxHp * 0.25) }), maxHp: Math.round(a.maxHp * 0.25), hp: Math.round(a.maxHp * 0.25),
      row: "front", side: a.side, debuff: { def: 0, res: 0 }, alive: true, boss: null, art: a.art, perks: {}, st: {}, weakEl: a.weakEl, resistEl: a.resistEl, immune: [], affixes: [], skills: [], img: a.img };
    b.units.push(m);
    ev.push({ t: "summon", a: a.uid, u: { uid: m.uid, name: m.name, hp: m.hp, maxHp: m.maxHp, img: m.img, side: m.side, row: m.row } });
  }
  // One action of the next unit in the queue. Returns the events of that action.
  function step(b) {
    const r = rng(b.rng);
    const ev = [];
    if (b.over) return ev;
    while (!b.queue.length) {
      if (b.round >= b.maxRounds) { finish(b, ev, true); b.rng = r.state(); return ev; }
      startRound(b, r, ev);
      ev.push({ t: "round", n: b.round });
    }
    const nextId = b.queue.shift();
    const a = b.units.find((u) => u.uid === nextId);
    if (!a || !a.alive) { b.rng = r.state(); return ev; }
    a.st = a.st || {};
    if (tickStatus(b, a, ev)) { endStep(b, ev); b.rng = r.state(); return ev; }
    const allies = aliveOf(b, a.side);
    if (a.tactic === "defense") a.guarding = true;
    summon(b, a, ev);
    // a class skill when one is ready and useful (lib: pickSkill)
    const slot = pickSkill(b, a, false);
    if (slot && useSkill(b, a, r, ev, 1, slot)) { endStep(b, ev); b.rng = r.state(); return ev; }
    // healers: heal the most hurt ally (tactic "soin" heals sooner)
    if (isHealer(a)) {
      const limit = a.tactic === "soin" ? 0.9 : 0.7;
      const hurtAlly = allies.filter((u) => u.hp < u.maxHp * limit).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
      if (hurtAlly) {
        const amount = Math.min(hurtAlly.maxHp - hurtAlly.hp, Math.round((a.stats.mag + a.weapon.might) * (1 + ((a.perks || {}).heal || 0) / 100)));
        hurtAlly.hp += amount;
        ev.push({ t: "heal", a: a.uid, d: hurtAlly.uid, amount, hp: hurtAlly.hp });
        b.rng = r.state(); return ev;
      }
      const smite = (a.perks || {}).smite;
      if (!a.tags.includes("battleHealer") && !smite) { ev.push({ t: "wait", a: a.uid }); b.rng = r.state(); return ev; }
      // battle healers (Valkyrie, Séraphin, or "Châtiment" from the tree) hit with light magic when nobody is hurt
      const t = chooseTarget(b, Object.assign({}, a, { weaponType: "tome" }), r);
      if (t) strike(b, Object.assign({}, a, { weaponType: "tome", weapon: { might: Math.round(a.weapon.might / (smite ? 1 : 2)), hit: 90, crit: 0 } }), t, r, ev);
    } else if (a.boss && a.boss.phase >= 3 && r() < 0.5) {
      // phase 3: sweeping attack on the whole front row (everyone if no front row)
      const foes = aliveOf(b, 1 - a.side);
      const front = foes.filter((u) => u.row === "front");
      ev.push({ t: "special", a: a.uid, text: a.boss.special || "Attaque de zone !" });
      (front.length ? front : foes).forEach((d) => strike(b, a, d, r, ev, 0.6));
    } else {
      const t = chooseTarget(b, a, r);
      if (t) strike(b, a, t, r, ev);
    }
    endStep(b, ev);
    b.rng = r.state();
    return ev;
  }
  function endStep(b, ev) {
    b.units.filter((u) => u.boss && u.alive).forEach((u) => bossPhase(b, u, ev));
    if (!b.over && (!aliveOf(b, 0).length || !aliveOf(b, 1).length)) finish(b, ev, false);
  }
  function finish(b, ev, timeout) {
    b.over = true;
    const a0 = aliveOf(b, 0), a1 = aliveOf(b, 1);
    if (!a0.length && a1.length) b.winner = 1;
    else if (!a1.length && a0.length) b.winner = 0;
    else if (timeout && b.timeoutWinner != null) b.winner = b.timeoutWinner;
    else {
      const pct = (side) => { const all = b.units.filter((u) => u.side === side); return all.reduce((s, u) => s + u.hp / u.maxHp, 0) / Math.max(1, all.length); };
      b.winner = pct(0) >= pct(1) ? 0 : 1;
    }
    ev.push({ t: "end", winner: b.winner, timeout: !!timeout });
  }
  // Run a whole battle at once (tests, quick results).
  function runBattle(b, maxSteps) {
    const all = [];
    for (let i = 0; i < (maxSteps || 5000) && !b.over; i++) all.push(...step(b));
    return all;
  }

  // ======================================================================
  // 6. Dungeon (incremental): monsters, rewards, mini-bosses
  // ======================================================================
  const DUNGEON = { perFloor: 5, roundSeconds: 1.2, bossEvery: 10, bossMaxRounds: 30, tapShare: 0.25,
    foePower: 0.35, healPower: 0.3, restOnFloor: 0.3 }; // monster damage factor, heal factor, HP regained per new floor
  // names match the pictures in games/gachamax/ui/monster-<first word>.png
  const MONSTER_NAMES = ["Gobelin", "Goule", "Squelette géant", "Ondin", "Minotaure", "Bourreau", "Démon", "Barbare", "Troll", "Chaman"];
  function monster(floor) {
    const n = Math.max(1, floor);
    const boss = n % DUNGEON.bossEvery === 0;
    const stats = {
      hp: Math.round(20 * Math.pow(1.15, n) * (boss ? 5 : 1)),
      str: Math.round(3 + n * 0.85 * (boss ? 1.3 : 1)), mag: 0, skl: Math.round(2 + n * 0.4),
      spd: Math.round(2 + n * 0.45), lck: Math.round(n * 0.2),
      def: Math.round(1 + n * 0.55 * (boss ? 1.2 : 1)), res: Math.round(0.5 + n * 0.4),
    };
    const name = (boss ? "Gardien : " : "") + MONSTER_NAMES[(n - 1) % MONSTER_NAMES.length];
    return { uid: "m" + n, name, cls: "monster", tags: [], weaponType: "axe", weapon: { might: 0, hit: 75, crit: 0 },
      stats, maxHp: stats.hp, hp: stats.hp, row: "front", side: 1, debuff: { def: 0, res: 0 }, alive: true, boss: boss ? { phase: 1 } : null, floor: n };
  }
  function killRewards(floor, team) {
    const n = Math.max(1, floor);
    // gold: thieves +20 %, tree "or gagné", and the team's average Chance (+1 % per point)
    const avgLck = team.length ? team.reduce((s, u) => s + (u.stats.lck || 0), 0) / team.length : 0;
    const loot = (team.some((u) => u.tags.includes("loot")) ? 1.2 : 1) * (1 + team.reduce((s, u) => s + ((u.perks || {}).gold || 0), 0) / 100) * (1 + avgLck / 100);
    const boss = n % DUNGEON.bossEvery === 0 ? 5 : 1;
    return { xp: Math.round((4 + n * 1.2) * boss), gold: Math.round((2 + n) * loot * boss) };
  }
  // Damage per second of a team against a monster (expected value).
  function teamDps(team, m) {
    let perRound = 0;
    team.forEach((u) => {
      // healers hit with light magic in the dungeon (weakly), so a team of only a
      // healer can still climb; battle healers (Valkyrie, Séraphin) hit harder.
      const smite = (u.perks || {}).smite;
      if (isHealer(u)) perRound += expectedDamage(Object.assign({}, u, { weaponType: "tome", weapon: { might: Math.round(u.weapon.might / (smite ? 1 : 2)), hit: 90, crit: 0 } }), m) * (smite ? 1 : u.tags.includes("battleHealer") ? 0.5 : 0.3);
      else perRound += expectedDamage(u, m);
      // thorns: part of the damage this unit takes goes back to the monster
      if ((u.perks || {}).thorns) perRound += expectedDamage(m, u) / team.length * DUNGEON.foePower * u.perks.thorns / 100;
    });
    return perRound / DUNGEON.roundSeconds;
  }
  // Can the team beat the mini-boss? It must fall in less than 30 rounds AND the
  // team must survive that long (healers help).
  function bossCheck(team, m) {
    const dps = teamDps(team, m);
    if (dps <= 0) return { ok: false, rounds: Infinity, reason: "Ton équipe ne fait aucun dégât." };
    const rounds = m.hp / (dps * DUNGEON.roundSeconds);
    // same health model as the fight (teamSustain), the team starts with full HP
    const sus = teamSustain(team, m);
    const survive = sus.lossPerSec <= 0 ? Infinity : sus.maxHp / (sus.lossPerSec * DUNGEON.roundSeconds);
    if (rounds > DUNGEON.bossMaxRounds) return { ok: false, rounds, reason: "Pas assez de dégâts : il faut le battre en moins de 30 tours." };
    if (survive < rounds) return { ok: false, rounds, reason: "Ton équipe tombe avant lui : plus de défense ou un soigneur." };
    return { ok: true, rounds };
  }

  // Team health in the dungeon: all the team's HP in one bar. The monster hits
  // once per round (average over the team); healers heal once per round each.
  // lossPerSec < 0 means the team heals faster than it is hurt.
  function teamSustain(team, m) {
    const maxHp = team.reduce((s, u) => s + u.maxHp, 0);
    if (!team.length) return { maxHp: 0, lossPerSec: 0, hit: 0, heal: 0 };
    let hit = 0;
    team.forEach((u) => { hit += expectedDamage(m, u) / team.length; });
    hit *= DUNGEON.foePower;
    // glace: a frozen monster aims worse (-10 % of its damage per ice unit, down to -40 %)
    const ice = team.filter((u) => (u.perks || {}).element === "glace").length;
    hit *= Math.max(0.6, 1 - 0.1 * ice);
    let heal = team.filter(isHealer).reduce((s, u) => s + (u.stats.mag + u.weapon.might / 2) * DUNGEON.healPower * (1 + ((u.perks || {}).heal || 0) / 100), 0);
    team.forEach((u) => {
      const pk = u.perks || {};
      const leech = (pk.leech || 0) + (pk.element === "ombre" ? 8 : 0);
      if (leech && !isHealer(u)) heal += expectedDamage(u, m) * leech / 100 * DUNGEON.foePower;
      heal += pk.regen || 0;
    });
    return { maxHp, lossPerSec: (hit - heal) / DUNGEON.roundSeconds, hit, heal };
  }

  // ======================================================================
  // 7. Mine
  // ======================================================================
  const MATERIALS = [
    { id: "cuivre", name: "Cuivre", depth: 1, weight: 1, color: "#d7843a" },
    { id: "fer", name: "Fer", depth: 3, weight: 0.45, color: "#9aa3b4" },
    { id: "argent", name: "Argent", depth: 6, weight: 0.22, color: "#e6eef5" },
    { id: "mithril", name: "Mithril", depth: 10, weight: 0.1, color: "#6fd3ff" },
    { id: "cristal", name: "Cristal", depth: 15, weight: 0.04, color: "#d58bff" },
  ];
  const MINE_MAX = { depth: 20, pick: 30, carts: 20, slots: 6 };
  function mineRates(mine, miners) {
    // miners: units assigned to the mine (gacha characters)
    const unlocked = MATERIALS.filter((m) => mine.depth >= m.depth);
    const wsum = unlocked.reduce((s, m) => s + m.weight, 0);
    let total = 0.25 * (1 + 0.25 * (mine.pick - 1));
    // each miner: +40 % and +1.2 % per point of Force (thieves +15 %)
    total *= 1 + miners.reduce((s, u) => s + 0.4 + (u.stats.str || 0) * 0.012, 0) + 0.15 * miners.filter((u) => u.tags.includes("loot")).length;
    total *= 1 + miners.reduce((s, u) => s + ((u.perks || {}).mine || 0), 0) / 100; // "Filon" (awakening tree)
    const out = {};
    unlocked.forEach((m) => { out[m.id] = total * m.weight / wsum; });
    return out; // per second
  }
  const mineCap = (mine) => Math.round(150 * Math.pow(mine.carts, 1.5));
  function mineUpgradeCost(mine, what) {
    if (what === "pick") return { gold: Math.round(40 * Math.pow(1.55, mine.pick - 1)), mats: {} };
    if (what === "carts") return { gold: Math.round(60 * Math.pow(1.6, mine.carts - 1)), mats: { cuivre: 10 * mine.carts } };
    if (what === "slots") return { gold: Math.round(150 * Math.pow(2.5, mine.slots)), mats: {} };
    if (what === "depth") {
      const prev = MATERIALS.filter((m) => mine.depth >= m.depth).pop();
      const mats = {}; mats[prev.id] = 20 * mine.depth;
      return { gold: Math.round(100 * Math.pow(1.9, mine.depth - 1)), mats };
    }
    return null;
  }

  // ======================================================================
  // 8. Gacha
  // ======================================================================
  // pity: after `pity` pulls without a Légendaire (or better), the next one is.
  const GACHA = { cost: 5, pity: 80, pityFrom: "legendaire",
    secretPull: 0.5, secretBoss: 2, secretOther: 0.5 }; // % chances of the Secret unit during its event
  function rollRarity(r, pityCount) {
    const minRank = pityCount + 1 >= GACHA.pity ? RARITY[GACHA.pityFrom].rank : 0;
    const pool = RARITIES.filter((t) => t.rate > 0 && RARITY[t.id].rank >= minRank);
    const total = pool.reduce((a, t) => a + t.rate, 0);
    let x = r() * total;
    for (const t of pool) { if (x < t.rate) return t.id; x -= t.rate; }
    return pool[pool.length - 1].id;
  }
  const isPityTier = (id) => rarityOf(id).rank >= RARITY[GACHA.pityFrom].rank;

  // ======================================================================
  // 9. Daily challenges + unlocks
  // ======================================================================
  const DAILY_POOL = [
    { id: "kills", text: "Bats {n} monstres", n: 100 },
    { id: "floors", text: "Monte {n} étages", n: 3 },
    { id: "ore", text: "Récolte {n} minerais", n: 150 },
    { id: "forge", text: "Forge {n} arme", n: 1 },
    { id: "pull", text: "Fais {n} tirage", n: 1 },
    { id: "taps", text: "Tape {n} fois", n: 200 },
  ];
  const DAILY_REWARD = 5, DAILY_BONUS = 5;
  function dayKey(now) { return new Date(now).toISOString().slice(0, 10); }
  function dailyFor(day) {
    // the same 3 challenges for everybody on the same day
    let h = 0; for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = rng(h);
    const pool = DAILY_POOL.slice();
    const out = [];
    for (let i = 0; i < 3; i++) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    return out.map((c) => ({ id: c.id, text: c.text.replace("{n}", c.n), goal: c.n, progress: 0, done: false }));
  }
  const CREATE_UNLOCK = [0, 15, 40];   // best floor needed for the 1st, 2nd, 3rd created character
  const TEAM_MAX = 4;
  const OFFLINE_MAX_MS = 12 * 3600 * 1000;

  // ======================================================================
  // 10. Rewards (raids) applied to a save
  // ======================================================================
  // reward: { type: "orbs"|"gold"|"material", amount, id? } (cosmetics are given
  // by the engine, not stored in the save)
  function applyReward(save, rw) {
    if (!save || !rw) return;
    if (rw.type === "orbs") save.orbs = (save.orbs || 0) + rw.amount;
    else if (rw.type === "gold") save.gold = (save.gold || 0) + rw.amount;
    else if (rw.type === "material" && MATERIALS.some((m) => m.id === rw.id)) save.mats[rw.id] = (save.mats[rw.id] || 0) + rw.amount;
  }

  // Same unit at an EQUAL level for fair PvP: average stats of its class at level 10
  // (or level 5 of a promoted class) + a standard iron weapon.
  function equalized(u) {
    const info = classInfo(u.cls);
    const st = averageStats(u.cls, info.tier === 1 ? 10 : 20);
    const copy = Object.assign({}, u, { stats: st, weapon: weaponStats({ tier: 1, quality: 0, plus: 0 }, u.weaponType), maxHp: st.hp, hp: st.hp });
    return copy;
  }

  return {
    rng, clamp, round1, STATS, STAT_NAMES, WEAPONS, triangle, CLASSES, PROMOTIONS, CLASS_COLORS, CAPS, MAX_LEVEL,
    classInfo, familyOf, classColor, xpToNext, newCharacter, levelUp, giveXp, canPromote, promote,
    ELEMENT_GUIDE, COMBOS, SKILLS, skillDef, skillIcon, skillsFor, skillText, skillCd, skillFlat, AFFIXES, ELEMENT_NAMES, STATUS_NAMES, elementMult, ultimate, RARITY, RARITIES, rarityOf, gachaMaxLevel, giveXpGacha, AWAKEN_COST, AWAKEN_MAX, averageStats, gachaStats,
    TIERS, QUALITIES, MAX_PLUS, UNIQUE_MULT, UNIQUE_DROP, FORGE_TYPES, forgeTypeOf, weaponStats, craftCost, upgradeCost, rollQuality,
    makeUnit, attackPreview, expectedDamage, isHealer, createBattle, step, runBattle, aliveOf,
    DUNGEON, monster, killRewards, teamDps, bossCheck, teamSustain, isHealerClass,
    MATERIALS, MINE_MAX, mineRates, mineCap, mineUpgradeCost,
    GACHA, rollRarity, isPityTier, DAILY_POOL, DAILY_REWARD, DAILY_BONUS, dayKey, dailyFor, CREATE_UNLOCK, TEAM_MAX, OFFLINE_MAX_MS,
    applyReward, equalized,
  };
});
