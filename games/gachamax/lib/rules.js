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
    archer: "#4fbf6a", voleur: "#9aa3b4", cavalier: "#c9a35a", pegase: "#9fe3f0", wyverne: "#4f7a5a", armure: "#7d8796", dechue: "#b06bff",
  };
  // ROLES (tags shown like a wiki: "Nuker", "Soutien", "Debuff"…). Only information: any team
  // works; the "meta" is 1-2 big damage dealers + "battlebots" that buff them (client/side.js).
  const ROLES = {
    dps: { name: "DPS", color: "#ff5a5a" }, nuker: { name: "Nuker", color: "#ff4fd8" }, zone: { name: "Zone", color: "#ff9a3c" },
    soutien: { name: "Soutien", color: "#ffd27a" }, soin: { name: "Soigneur", color: "#6fe0a0" }, tank: { name: "Tank", color: "#8fa6c8" },
    debuff: { name: "Debuff", color: "#b06bff" }, rapide: { name: "Rapide", color: "#7cf5ff" }, volant: { name: "Volant", color: "#bfe8ff" },
    butin: { name: "Butin", color: "#ffe14a" }, crit: { name: "Critique", color: "#ffc94a" }, antiair: { name: "Anti-air", color: "#4fbf6a" },
  };
  const CLASS_ROLES = {
    epeiste: ["dps", "crit", "rapide"], lancier: ["dps", "tank"], hachier: ["dps", "tank"], mage: ["dps", "zone"], soigneur: ["soin", "soutien"],
    chaman: ["debuff", "zone"], archer: ["dps", "antiair"], voleur: ["rapide", "butin", "crit"], cavalier: ["soutien", "rapide"],
    pegase: ["volant", "rapide"], wyverne: ["volant", "tank"], armure: ["tank"], dechue: ["nuker", "dps", "volant"],
    bretteur: ["dps", "crit", "rapide"], heros: ["dps", "crit"], hallebardier: ["dps", "zone"], sentinelle: ["tank", "soutien"],
    guerrier: ["dps", "tank"], berserker: ["dps", "nuker"], sage: ["dps", "zone"], mage_bataille: ["dps"], eveque: ["soin", "soutien"],
    valkyrie: ["soin", "soutien", "dps"], druide: ["debuff", "soutien"], sorcier: ["debuff", "dps"], tireur: ["dps", "antiair", "crit"],
    arc_cavalier: ["dps", "antiair", "rapide"], assassin: ["nuker", "crit", "rapide"], filou: ["butin", "debuff"], paladin: ["soutien", "tank"],
    grand_chevalier: ["tank"], faucon: ["volant", "dps"], seraphin: ["volant", "soin", "soutien"], seigneur_wyverne: ["volant", "dps"],
    griffon: ["volant", "rapide"], general: ["tank"], forteresse: ["tank", "soutien"],
  };
  const rolesOf = (cls) => CLASS_ROLES[cls] || CLASS_ROLES[(PROMOTIONS[cls] || {}).from] || [];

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
    // GACHA-ONLY classes (never in the creation screen): the kit of one special unit
    dechue:   Object.assign(C("Séraphine déchue", "tome", S(16, 0, 9, 6, 9, 5, 2, 6), S(55, 0, 70, 45, 60, 40, 15, 45), ["flying", "eclipse"], [], "Spéciale",
      "Nukeuse : ses coups alternent Sacré et Ombre, chaque coup charge l'Éclipse, son Jugement dépense tout."), { gachaOnly: true }),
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
  const CAPS = { 1: { hp: 60, other: 26 }, 2: { hp: 250, other: 125 } }; // tier 2 goes to level 100
  const MAX_LEVEL = 20;      // a created hero must be promoted at this level to go on
  const LEVEL_CAP = 100;     // the real maximum for every unit (promoted heroes, gacha units); gacha units: +10 per awakening (fragments) up to 150
  const levelCap = (u) => (u && u.kind === "created" && (classInfo(u.cls) || {}).tier !== 2 ? MAX_LEVEL : LEVEL_CAP);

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
  // XP for the next level. v0.46: exponent 1.8 -> 1.6 (level 100 in ~4 days of play instead of ~8;
  // 1.5 M XP from 1 to 100 instead of 3.5 M). Levels stay the same, only the next ones come faster.
  function xpToNext(level) { return Math.round(25 * Math.pow(level, 1.6)); }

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
    const top = levelCap(ch); // base class: 20 (then promotion), promoted: 60
    while (ch.level < top && ch.xp >= xpToNext(ch.level)) {
      ch.xp -= xpToNext(ch.level);
      ups.push({ level: ch.level + 1, gained: levelUp(ch, r) });
    }
    if (ch.level >= top) ch.xp = 0;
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
    ch.cls = to; ch.xp = 0; // the level goes on (21 -> 60) after the promotion
    return true;
  }

  // Gacha characters: rarity tier -> "virtual level", a flat bonus, fragments for a
  // duplicate and the chance (in %) to get that tier in one pull. Stats are fixed.
  // "secret" is never pulled normally: only during an event that announces it (drops).
  const RARITIES = [
    // level: only used to convert old saves (gacha units used to have a fixed level)
    // mult: all stats x mult (on top of the class and level) -> higher tiers are stronger at the same level
    // post: x on the FINAL stats (after tree, weapon, armour), so a rare unit stays ahead late too
    // catch: a new / lagging unit is raised to this share of your best hero's level (lib/save.js)
    { id: "commun",     name: "Commun",     color: "#b9bdc9", level: 8,  bonus: 0, mult: 1,    post: 1,    catch: 0.5,  frag: 1,  rate: 62 },
    { id: "rare",       name: "Rare",       color: "#4fa8ff", level: 11, bonus: 1, mult: 1.12, post: 1.04, catch: 0.6,  frag: 2,  rate: 28 },
    { id: "epique",     name: "Épique",     color: "#b067ff", level: 14, bonus: 2, mult: 1.26, post: 1.08, catch: 0.7,  frag: 4,  rate: 7.5 },
    { id: "legendaire", name: "Légendaire", color: "#ffb43a", level: 18, bonus: 3, mult: 1.45, post: 1.14, catch: 0.8,  frag: 8,  rate: 2 },
    { id: "mythique",   name: "Mythique",   color: "#ff4f6d", level: 20, bonus: 4, mult: 1.6,  post: 1.2,  catch: 0.9,  frag: 15, rate: 0.4 },
    { id: "celeste",    name: "Céleste",    color: "#7ff3ff", level: 20, bonus: 5, mult: 1.8,  post: 1.25, catch: 0.95, frag: 25, rate: 0.1 },
    { id: "secret",     name: "Secret",     color: "#ffffff", level: 20, bonus: 6, mult: 2,    post: 1.32, catch: 1,    frag: 40, rate: 0 },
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
  // awakening (fragments of duplicates) opens 10 more levels each: 110, 120 ... 150 (levels above 100 give stat points)
  const gachaMaxLevel = (awaken) => LEVEL_CAP + 10 * Math.max(0, Math.min(AWAKEN_MAX, awaken || 0));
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
    { id: "mythique", name: "Mythique", rate: 0, mult: 2.1, crit: 20, color: "#ff4f6d" },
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
        might: Math.round((t.might + 12 + (b.might || 0)) * UNIQUE_MULT) + w.plus,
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
  const STATUS_NAMES = { burn: "Brûlure", poison: "Poison", bleed: "Saignement", freeze: "Gelé", chill: "Ralenti", shock: "Choc", curse: "Malédiction", mark: "Éclipse", stun: "Étourdi", taunt: "Provocation",
    weak: "Affaibli", slow: "Lenteur", brittle: "Brisure" };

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
    dechue:   [SK("Lance d'aube", "one", 3, { mult: 1.5, el: "sacre", mark: 2, scale: { mag: 0.6 } }),
               SK("Pluie de plumes noires", "all", 4, { mult: 0.6, el: "ombre", scale: { mag: 0.35 }, lvl: 5 })],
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
    dechue:   [SK("Ailes du crépuscule", "one", 4, { mult: 0.45, hits: 4, el: "ombre", scale: { mag: 0.25, spd: 0.2 }, lvl: 10 }),
               SK("Jugement crépusculaire", "one", 6, { mult: 2.2, el: "sacre", spendCh: 20, cine: true, scale: { mag: 0.8 }, lvl: 15 })], // her kit opens early (gacha units cap at 20)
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
    if (sk.mark) parts.push(`pose Éclipse (${sk.mark} tours : +30 % de dégâts subis)`);
    if (sk.spendCh) parts.push(`dépense toutes les charges : +${sk.spendCh} % par charge ; à 10 charges, ignore Défense et résistances`);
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
    let el = o.el || pk.element || kind;
    // "eclipse" tag (Séraphine déchue): her plain hits alternate Sacré and Ombre
    if (!o.el && a.tags && a.tags.includes("eclipse")) { a._ecl = !a._ecl; el = a._ecl ? "sacre" : "ombre"; }
    const elemental = el !== "phys" && el !== "mag";
    a._el = el;
    const pm = (a.pas && a.pas.length) || (d.pas && d.pas.length) ? passiveMods(a, d) : null;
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
    const pierce = (pk.pierce || 0) + (o.pierce || 0) + (pm ? pm.pierce : 0);
    if (pierce) defv *= Math.max(0, 1 - pierce / 100);
    let dmg = Math.max(1, Math.round(atk - defv));
    if (battleBonus) dmg = Math.round(dmg * (1 + battleBonus));
    let mult = (1 + (pk.dmg || 0) / 100) * (o.mult || 1) * (o.noResist ? Math.max(1, elementMult(d, el)) : elementMult(d, el));
    if (el === "sacre" && d.boss) mult *= 1.3;
    if (pk.execute && d.maxHp && d.hp < d.maxHp * 0.3) mult *= 1 + pk.execute / 100;
    if (dk.armor) mult *= Math.max(0.2, 1 - dk.armor / 100);
    if (dst.shock) mult *= 1.15;
    if (dst.mark) mult *= 1.3;
    if (dst.brittle) mult *= 1.2;                                              // "Brisure"
    if (ast.weak) mult *= 0.8;                                                 // "Affaibli"
    if (a.tmpMult) mult *= a.tmpMult;                                          // charges spent by a skill
    if (pm) mult *= pm.mult;
    const ar = a.rule || {}, dr = d.rule || {};
    if (ar.dmgPct) mult *= Math.max(0.1, 1 + ar.dmgPct / 100);
    if (ar.dmgSpd) mult *= 1 + a.stats.spd * ar.dmgSpd / 100;
    if (ar.chDmg && a.ch) mult *= 1 + a.ch * ar.chDmg / 100;                      // "Grâce volée": +x % per charge
    if (a.pst && a.pst.stk) mult *= 1 + a.pst.stk * (a.pst.stkPct || 0) / 100;   // "Lumière fracturée": stacks for the fight
    if (ar.focus) { // "Aile noire": hits in a row on the same target (max 6); a new target keeps half
      if (a._fid === d.uid) a._fn = Math.min(6, (a._fn || 0) + 1); else { a._fn = Math.floor((a._fn || 0) / 2); a._fid = d.uid; }
      mult *= 1 + ar.focus * a._fn / 100;
    }
    if (dr.takenPct) mult *= 1 + dr.takenPct / 100;
    if (ast.curse) mult *= 0.85;
    if (ast.rage) mult *= 1 + (ast.ragePct || 0) / 100;                       // "Cri de guerre", "Étendard"
    if (dst.fort) mult *= 1 - Math.min(60, dst.fortPct || 0) / 100;           // "Provocation"
    if (a.enraged) mult *= a.boss ? 2 : 1.5;
    dmg = mult === 0 ? 0 : Math.max(1, Math.round(dmg * mult));
    let hit = (pk.hit || 0) + a.weapon.hit + a.stats.skl * 2 + Math.floor(a.stats.lck / 2) + tri * 15 - (a.tags.includes("clumsy") ? 10 : 0) - (a.guarding ? 15 : 0) - (ast.chill ? 15 : 0);
    hit -= d.stats.spd * 2 + d.stats.lck + (dk.dodge || 0) + ((d.rule || {}).dodge || 0);
    if (pm) hit += pm.hit;
    hit += (a.rule || {}).hit || 0;
    hit = pk.alwaysHit || o.sure || o.crit >= 100 ? 100 : clamp(Math.round(hit), 5, 100);
    let crit = (pk.crit || 0) + (o.crit || 0) + a.weapon.crit + Math.floor(a.stats.skl / 2) + (a.tags.includes("crit") ? 15 : 0) - d.stats.lck + (pm ? pm.crit : 0) + ((a.rule || {}).critLck ? a.stats.lck / a.rule.critLck : 0);
    crit = pk.noCrit ? 0 : clamp(Math.round(crit), 0, 100);
    const doubles = !o.noDouble && (!!pk.multi || a.stats.spd >= d.stats.spd + 4);
    const critMult = 3 + (((a.rule || {}).critMult || 0) + (pm ? pm.critMult : 0)) / 100;
    // "Vitesse": one more swing every N points of Speed above the target
    const extraSwings = !o.noDouble && (a.rule || {}).spdSwing ? Math.min(3, Math.floor(Math.max(0, a.stats.spd - d.stats.spd) / a.rule.spdSwing)) : 0;
    // part of the damage due to allies' buffs (fight report: "grâce aux renforts")
    const bf = ast.rage ? 1 - 1 / (1 + (ast.ragePct || 0) / 100) : 0;
    return { dmg, hit, crit, doubles, el, critMult, extraSwings, bf };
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

  // ======================================================================
  // 5b. PASSIVES ("Quand · Si · Alors · Échelle") -- the build system
  // ======================================================================
  // A unit carries perks.pass = [{ id, k }] (k = power: tree position, item quality,
  // enchantment tier). The definitions are game data (data/passives.js, server only);
  // the browser never simulates, so it does not need them.
  //   when: "always" (rules, conversions, at the start of the battle)
  //         "mod" (my outgoing damage), "guard" (damage I take)
  //         "hit" "crit" "kill" "hurt" "dodge" "skill" "preskill" "turn" "start" "status" "heal" "allyDown" "barrier"
  //   cond: { tSt, tNoSt, tAny, boss, tLow, tFull, meLow, meFull, faster, ch, el, crit, skill, s, alone, chance }
  //   fx:   rule {...} / convert [from, to, pct] / dmg crit pierce critMult reduce dodge (mods)
  //         st + n + self / bonus + el / heal / healTeam / shield / ch / cdr / extra / explode / spread / summon / buff / taunt / spend
  //   value spec: a number, or { b, str, mag, skl, spd, lck, def, res, hp, ch, lost, spdDiff, tSt, maxHp, dmg }
  let PDEF = {};
  try { if (typeof module === "object" && typeof require === "function") PDEF = require("../data/passives").BY_ID || {}; } catch (e) { PDEF = {}; }
  function setPassives(byId) { PDEF = byId || {}; }
  const BAD_ST = ["burn", "poison", "bleed", "freeze", "chill", "stun", "curse", "shock", "mark", "weak", "slow", "brittle"];
  const badCount = (d) => BAD_ST.filter((k) => d.st && d.st[k]).length;
  function pval(spec, u, k, ctx) {
    if (spec == null) return 0;
    if (typeof spec === "number") return spec * (k == null ? 1 : k);
    let v = spec.b || 0;
    for (const s of STATS) if (spec[s]) v += (u.stats[s] || 0) * spec[s];
    if (spec.ch) v += (u.ch || 0) * spec.ch;
    if (spec.lost) v += Math.max(0, 1 - u.hp / u.maxHp) * 100 * spec.lost;
    const d = ctx && ctx.d;
    if (spec.spdDiff && d) v += Math.max(0, u.stats.spd - d.stats.spd) * spec.spdDiff;
    if (spec.tSt && d) v += badCount(d) * spec.tSt;
    if (spec.maxHp) v += u.maxHp * spec.maxHp / 100;
    if (spec.tMaxHp && d) v += d.maxHp * spec.tMaxHp / 100;
    if (spec.dmg && ctx) v += (ctx.dmg || 0) * spec.dmg / 100;
    if (spec.over && ctx) v += (ctx.over || 0) * spec.over / 100;
    return v * (k == null ? 1 : k);
  }
  function pcond(c, u, ctx, b) {
    if (!c) return true;
    const d = ctx && ctx.d;
    if (c.tSt && !(d && d.st && d.st[c.tSt])) return false;
    if (c.tNoSt && d && d.st && d.st[c.tNoSt]) return false;
    if (c.tAny && !(d && badCount(d) > 0)) return false;
    if (c.tag && !(u.tags || []).includes(c.tag)) return false; // signature weapons: only in the right hands
    if (c.boss && !(d && d.boss)) return false;
    if (c.tLow && !(d && d.hp < d.maxHp * c.tLow / 100)) return false;
    if (c.tFull && !(d && d.hp >= d.maxHp * 0.9)) return false;
    if (c.meLow && !(u.hp < u.maxHp * c.meLow / 100)) return false;
    if (c.meFull && u.hp < u.maxHp * 0.9) return false;
    if (c.faster && !(d && u.stats.spd > d.stats.spd)) return false;
    if (c.ch && (u.ch || 0) < c.ch) return false;
    if (c.el && !(ctx && (Array.isArray(c.el) ? c.el.includes(ctx.el) : ctx.el === c.el))) return false;
    if (c.crit && !(ctx && ctx.crit)) return false;
    if (c.skill && !(ctx && ctx.skill)) return false;
    if (c.s && !(ctx && ctx.s === c.s)) return false;
    if (c.alone && b && aliveOf(b, u.side).length > 1) return false;
    if (c.poisonN && !(d && d.st && d.st.poison && d.st.poison.n >= c.poisonN)) return false;
    if (c.barrier && !(u.barrier > 0)) return false;
    if (c.spectre && !(d && d.spectre)) return false;
    if (c.over && !(ctx && ctx.over > 0)) return false;
    return true;
  }
  // once per battle: rules and stat conversions of the "always" passives
  function initPassives(u) {
    if (u._pi) return;
    Object.defineProperty(u, "_pi", { value: 1, enumerable: false, writable: true });
    u.pas = []; u.rule = {}; u.ch = u.ch || 0; u.barrier = u.barrier || 0; u.pst = {};
    const merged = {};
    ((u.perks && u.perks.pass) || []).forEach((p) => { if (PDEF[p.id]) merged[p.id] = (merged[p.id] || 0) + (p.k || 1); });
    Object.entries(merged).forEach(([id, k]) => u.pas.push({ d: PDEF[id], k }));
    const ratio = u.maxHp ? u.hp / u.maxHp : 1;
    u.pas.filter((p) => p.d.also && p.d.also.rule).forEach(({ d, k }) => Object.entries(d.also.rule).forEach(([key, v]) => { u.rule[key] = (u.rule[key] || 0) + v * k; }));
    u.pas.filter((p) => p.d.when === "always" && !(p.d.cond && p.d.cond.tag && !(u.tags || []).includes(p.d.cond.tag))).forEach(({ d, k }) => {
      const fx = d.fx || {};
      if (fx.rule) Object.entries(fx.rule).forEach(([key, v]) => { u.rule[key] = (u.rule[key] || 0) + v * k; });
      if (fx.convert) { const [from, to, pct] = fx.convert; u.stats[to] = (u.stats[to] || 0) + Math.round((u.stats[from] || 0) * pct * k / 100); }
      if (fx.stat) Object.entries(fx.stat).forEach(([st, v]) => { u.stats[st] = Math.max(0, (u.stats[st] || 0) + Math.round(pval(v, u, k))); });
    });
    if (u.rule.hpPct) { u.maxHp = Math.max(1, Math.round(u.maxHp * (1 + u.rule.hpPct / 100))); u.hp = Math.max(1, Math.round(u.maxHp * ratio)); }
    if (u.rule.zeroDef) u.stats.def = 0;
    if (u.rule.shieldStart) u.barrier = Math.round(u.maxHp * u.rule.shieldStart / 100);
    if (u.rule.chStart) u.ch = Math.min(10 + (u.rule.chMax || 0), Math.round(u.rule.chStart));
    // keystone "Battlebot": every Commandement passive is twice as strong
    if (u.rule.battlebot) u.pas.forEach((p) => { if ((p.d.fam || []).includes("cmd")) p.k *= 2; });
  }
  // the "carry" of a side for support effects: the ally (not `u` if possible) who hits hardest
  function carryOf(b, u) {
    const al = aliveOf(b, u.side).filter((x) => !x.spectre);
    const pow = (x) => Math.max(x.stats.str || 0, x.stats.mag || 0) + (x.weapon ? x.weapon.might : 0) + (x.tags && x.tags.includes("eclipse") ? 5 : 0) - (isHealer(x) ? 15 : 0);
    const others = al.filter((x) => x !== u);
    return (others.length ? others : al).sort((a, c) => pow(c) - pow(a))[0] || null;
  }
  // effects of one passive that triggered
  function doPassive(b, u, p, ctx, ev) {
    const fx = p.d.fx || {}, r = b._r, d = ctx.d; let k = p.k;
    const tell = () => ev.push({ t: "passive", u: u.uid, name: p.d.name, fam: p.d.tags && p.d.tags[0] });
    let told = false; const once = () => { if (!told) { told = true; tell(); } };
    if (fx.st) { const tgt = fx.self ? u : d; if (tgt && tgt.alive) { addStatus(b, u, tgt, fx.st, { n: fx.n || 1, dmg: fx.stDmg ? pval(fx.stDmg, u, k, ctx) : null, turns: fx.turns }, ev); once(); } }
    if (fx.bonus && d && d.alive) { const v = Math.round(pval(fx.bonus, u, k, ctx) * (fx.el ? elementMult(d, fx.el) : 1)); if (v > 0) { once(); hurt(b, u, d, v, ev, { el: fx.el, pas: p.d.name }); } }
    if (fx.heal && u.alive && !(u.rule && u.rule.noHeal)) { const v = Math.min(u.maxHp - u.hp, Math.round(pval(fx.heal, u, k, ctx))); if (v > 0) { u.hp += v; ev.push({ t: "heal", a: u.uid, d: u.uid, amount: v, hp: u.hp }); once(); } }
    if (fx.healTeam) { const v = Math.round(pval(fx.healTeam, u, k, ctx)); aliveOf(b, u.side).forEach((x) => { const a = x.rule && x.rule.noHeal ? 0 : Math.min(x.maxHp - x.hp, v); if (a > 0) { x.hp += a; ev.push({ t: "heal", a: u.uid, d: x.uid, amount: a, hp: x.hp }); } }); once(); }
    if (fx.shield && u.alive) { u.barrier = Math.min(u.maxHp, (u.barrier || 0) + Math.round(pval(fx.shield, u, k, ctx))); ev.push({ t: "barrier", u: u.uid, v: u.barrier }); once(); }
    // keystone "Conduit": the charges you gain go to your strongest ally
    let toCarry = false;
    if (fx.ch && u.rule.conduit && b.units) { const t = carryOf(b, u); if (t && t !== u) { toCarry = true; const max = 10 + ((t.rule || {}).chMax || 0); t.ch = Math.min(max, (t.ch || 0) + Math.round(pval(fx.ch, u, k, ctx))); ev.push({ t: "charge", u: t.uid, n: t.ch }); once(); } }
    if (fx.ch && !toCarry) { const max = 10 + (u.rule.chMax || 0); const before = u.ch || 0; u.ch = Math.min(max, before + Math.round(pval(fx.ch, u, k, ctx))); if (u.ch !== before) { ev.push({ t: "charge", u: u.uid, n: u.ch }); if (p.d.when !== "hit") once(); } }
    if (fx.cdr) { (u.skills || []).forEach((sl) => { sl.cd = Math.max(0, sl.cd - fx.cdr); }); once(); }
    if (fx.stack && u.pst) { u.pst.stk = Math.min(fx.stack.max || 5, (u.pst.stk || 0) + 1); u.pst.stkPct = Math.max(u.pst.stkPct || 0, fx.stack.pct * k); once(); }
    if (fx.buff && u.alive) { u.st.rage = fx.turns || 2; u.st.ragePct = Math.max(u.st.ragePct || 0, Math.round(pval(fx.buff, u, k, ctx))); ev.push({ t: "status", u: u.uid, s: "rage" }); once(); }
    if (fx.taunt && u.alive) { u.st.taunt = fx.taunt; ev.push({ t: "status", u: u.uid, s: "taunt" }); once(); }
    if (fx.spend) { const n = u.ch || 0; if (n > 0) { u.tmpMult = 1 + n * pval(fx.spend, u, k, ctx) / 100; u.ch = 0; ev.push({ t: "charge", u: u.uid, n: 0, spent: n }); once(); } }
    if (fx.extra && d && d.alive && u.alive && !b._extra) { b._extra = true; once(); strike(b, u, d, r, ev, pval(fx.extra, u, k, ctx) / 100, { noDouble: true, extra: true }); b._extra = false; }
    if (fx.explode && d) { // the victim (or the target) bursts on its neighbours
      const v = Math.round(pval(fx.explode, u, k, ctx));
      const near = aliveOf(b, d.side).filter((x) => x !== d);
      if (v > 0 && near.length) { once(); ev.push({ t: "combo", name: p.d.name, d: d.uid, pas: true }); near.forEach((x) => hurt(b, u, x, v, ev, { el: fx.el, pas: p.d.name })); }
    }
    if (fx.spread && d) { // copy the damage over time of the target on others
      const others = aliveOf(b, d.side).filter((x) => x !== d);
      const to = fx.spread === "all" ? others : others.length ? [r.pick(others)] : [];
      ["bleed", "burn", "poison"].forEach((s) => { if (d.st[s]) to.forEach((x) => { x.st[s] = Object.assign({}, d.st[s], { t: Math.max(2, d.st[s].t) }); ev.push({ t: "status", u: x.uid, s }); }); });
      if (to.length) once();
    }
    if (fx.summon && u.alive) { spawnSpectre(b, u, pval(fx.summon, u, k, ctx) + ((u.rule || {}).spectrePct || 0), ev); once(); }
    if (fx.consume && d && d.st && d.st[fx.consume]) { delete d.st[fx.consume]; }
    if (fx.stOther && d) { const o = aliveOf(b, d.side).filter((x) => x !== d && !(x.st && x.st[fx.stOther])); if (o.length) { addStatus(b, u, r.pick(o), fx.stOther, { turns: fx.turns }, ev); once(); } }
    if (fx.stAll) { aliveOf(b, 1 - u.side).forEach((x) => addStatus(b, u, x, fx.stAll, { turns: fx.turns, n: fx.n || 1 }, ev)); once(); }
    if (fx.sunder && d && d.alive) { const cap = d.boss ? 8 : 14; d.debuff.def = Math.min(cap, (d.debuff.def || 0) + fx.sunder); d.debuff.res = Math.min(cap, (d.debuff.res || 0) + fx.sunder); ev.push({ t: "debuff", d: d.uid }); }
    if (fx.smite) { const foes = aliveOf(b, 1 - u.side); const v = Math.round(pval(fx.smite, u, k, ctx)); if (foes.length && v > 0) { once(); const t = r.pick(foes); hurt(b, u, t, Math.round(v * (fx.el ? elementMult(t, fx.el) : 1)), ev, { el: fx.el, pas: p.d.name }); } }
    if (fx.smiteAll) { const v = Math.round(pval(fx.smiteAll, u, k, ctx)); if (v > 0) { once(); aliveOf(b, 1 - u.side).forEach((t) => hurt(b, u, t, v, ev, { el: fx.el, pas: p.d.name })); } }
    if (fx.shieldTeam) { const v = Math.round(pval(fx.shieldTeam, u, k, ctx)); aliveOf(b, u.side).forEach((x) => { x.barrier = Math.min(x.maxHp, (x.barrier || 0) + v); ev.push({ t: "barrier", u: x.uid, v: x.barrier }); }); once(); }
    if (fx.shieldD && d && d.alive && d.side === u.side) { d.barrier = Math.min(d.maxHp, (d.barrier || 0) + Math.round(pval(fx.shieldD, u, k, ctx))); ev.push({ t: "barrier", u: d.uid, v: d.barrier }); once(); }
    if (fx.buffTeam) { const v = Math.round(pval(fx.buffTeam, u, k, ctx)); aliveOf(b, u.side).forEach((x) => { x.st.rage = fx.turns || 2; x.st.ragePct = Math.max(x.st.ragePct || 0, v); ev.push({ t: "status", u: x.uid, s: "rage" }); if (x !== u) fire(b, x, "buffed", { d: u }, ev); }); once(); }
    // COMMANDEMENT (support passives): the best damage dealer of the team gets the effect
    if (fx.boost || fx.boostCh || fx.boostShield || fx.boostCd) {
      // keystone "Chef d'orchestre": every ally gets it, at 60 %
      const all = u.rule.boostAll ? aliveOf(b, u.side).filter((x) => !x.spectre) : [carryOf(b, u)];
      const kk = k; if (u.rule.boostAll) k = k * 0.6;
      all.forEach((t) => {
      if (t) {
        if (fx.boost) { const v = Math.round(pval(fx.boost, u, k, ctx)); t.st.rage = Math.max(t.st.rage || 0, fx.turns || 2); t.st.ragePct = Math.max(t.st.ragePct || 0, v); ev.push({ t: "status", u: t.uid, s: "rage" }); }
        if (fx.boostCh) { const max = 10 + ((t.rule || {}).chMax || 0); t.ch = Math.min(max, (t.ch || 0) + Math.round(pval(fx.boostCh, u, k, ctx))); ev.push({ t: "charge", u: t.uid, n: t.ch }); }
        if (fx.boostShield) { t.barrier = Math.min(t.maxHp, (t.barrier || 0) + Math.round(pval(fx.boostShield, u, k, ctx))); ev.push({ t: "barrier", u: t.uid, v: t.barrier }); }
        if (fx.boostCd) (t.skills || []).forEach((sl) => { sl.cd = Math.max(0, sl.cd - fx.boostCd); });
        once();
        if (t !== u) fire(b, t, "buffed", { d: u }, ev);
      }
      });
      k = kk;
    }
    if (fx.cleave && u.alive && !b._extra) { const o = aliveOf(b, 1 - u.side); if (o.length) { b._extra = true; once(); strike(b, u, r.pick(o), r, ev, pval(fx.cleave, u, k, ctx) / 100, { noDouble: true, extra: true }); b._extra = false; } }
  }
  // a passive event: every passive of `u` with this trigger whose condition holds
  function fire(b, u, when, ctx, ev) {
    if (!u || !u.pas || !u.pas.length || !b._r) return;
    if ((b._depth || 0) > 3) return; // passives can trigger passives, but not forever
    b._depth = (b._depth || 0) + 1;
    ctx = ctx || {};
    const list = when === "preskill" ? u.pas.slice().sort((x, y) => (x.d.fx && x.d.fx.spend ? 1 : 0) - (y.d.fx && y.d.fx.spend ? 1 : 0)) : u.pas;
    for (const p of list) {
      if (p.d.when !== when) continue;
      if (!pcond(p.d.cond, u, ctx, b)) continue;
      if (p.d.cond && p.d.cond.chance != null && b._r() * 100 >= Math.min(100, pval(p.d.cond.chance, u, p.k, ctx))) continue;
      if (p.d.once) { if (u.pst[p.d.id]) continue; u.pst[p.d.id] = 1; }
      if (p.d.cd) { if ((u.pst["cd" + p.d.id] || 0) > b.round) continue; u.pst["cd" + p.d.id] = b.round + p.d.cd; }
      doPassive(b, u, p, ctx, ev);
    }
    b._depth--;
  }
  // "mod" and "guard" passives change the numbers of one attack
  function passiveMods(a, d) {
    const m = { mult: 1, crit: 0, pierce: 0, critMult: 0, hit: 0 };
    (a.pas || []).forEach((p) => {
      if (p.d.when !== "mod" || !pcond(p.d.cond, a, { d, el: a._el }, null)) return;
      const fx = p.d.fx;
      if (fx.dmg) m.mult *= 1 + pval(fx.dmg, a, p.k, { d }) / 100;
      if (fx.crit) m.crit += pval(fx.crit, a, p.k, { d });
      if (fx.pierce) m.pierce += pval(fx.pierce, a, p.k, { d });
      if (fx.critMult) m.critMult += pval(fx.critMult, a, p.k, { d });
      if (fx.hit) m.hit += pval(fx.hit, a, p.k, { d });
    });
    (d.pas || []).forEach((p) => {
      if (p.d.when !== "guard" || !pcond(p.d.cond, d, { d: a, el: a._el }, null)) return;
      const fx = p.d.fx;
      if (fx.reduce) m.mult *= Math.max(0.1, 1 - pval(fx.reduce, d, p.k, { d: a }) / 100);
      if (fx.dodge) m.hit -= pval(fx.dodge, d, p.k, { d: a });
    });
    return m;
  }
  // a status put by an attack or a passive, with the stacking rules of the attacker's build
  function addStatus(b, a, d, s, o, ev) {
    o = o || {};
    const st = d.st, ru = (a && a.rule) || {}, dot = 1 + (ru.dotPct || 0) / 100;
    if (d.immune && d.immune.includes(s)) return;
    if (s === "bleed" || s === "burn") {
      const max = 1 + Math.round(ru[s + "Max"] || 0);
      const per = Math.max(1, Math.round((o.dmg != null ? o.dmg : s === "bleed" ? a.stats.str / 5 + 2 : a.stats.mag / 4 + 2) * dot));
      const cur = st[s] || { n: 0, t: 0, dmg: 0 };
      cur.n = Math.min(max, (cur.n || 1) * (st[s] ? 1 : 0) + (o.n || 1)); cur.t = Math.max(cur.t, o.turns || (s === "bleed" ? 2 : 3) + Math.round(ru[s + "Turns"] || 0)); cur.dmg = Math.max(cur.dmg, per); cur.src = a.uid;
      st[s] = cur; ev.push({ t: "status", u: d.uid, s, n: cur.n });
    } else if (s === "poison") {
      const p = st.poison || { n: 0, t: 3, dmg: 0 };
      p.n = Math.min(5 + Math.round(ru.poisonMax || 0), p.n + (o.n || 1)); p.t = Math.max(p.t, 3 + Math.round(ru.poisonTurns || 0));
      p.dmg = Math.max(p.dmg, Math.max(1, Math.round((o.dmg != null ? o.dmg : a.stats.mag / 5 + 1) * dot))); p.src = a.uid;
      st.poison = p; ev.push({ t: "status", u: d.uid, s: "poison", n: p.n });
    } else if (s === "freeze" || s === "stun") {
      st[s] = 1 + Math.round(ru.freezeTurns && s === "freeze" ? ru.freezeTurns : 0); ev.push({ t: "status", u: d.uid, s });
    } else if (s === "taunt") { st.taunt = o.turns || 2; ev.push({ t: "status", u: d.uid, s });
    } else { st[s] = Math.max(st[s] || 0, o.turns || 2); ev.push({ t: "status", u: d.uid, s }); }
    if (a && a !== d) fire(b, a, "status", { d, s }, ev);
  }
  // Invocation: a spectre with a part of the caster's stats (4 at most per battle)
  function spawnSpectre(b, a, pct, ev) {
    b.spectres = b.spectres || 0;
    if (b.spectres >= 4 + Math.round((a.rule || {}).spectreMax || 0) || pct <= 0) return;
    b.spectres++;
    const f = Math.min(1, pct / 100);
    const st = {}; STATS.forEach((s) => { st[s] = Math.max(1, Math.round((a.stats[s] || 0) * f)); });
    const hp = Math.max(5, Math.round(a.maxHp * f));
    const m = { uid: a.uid + "-sp" + b.spectres, name: "Spectre", cls: a.cls, tags: [], weaponType: a.weaponType === "staff" ? "tome" : a.weaponType, weapon: a.weapon,
      stats: Object.assign(st, { hp }), maxHp: hp, hp, row: "front", side: a.side, debuff: { def: 0, res: 0 }, alive: true, boss: null, art: a.art, perks: { element: (a.perks || {}).element },
      st: {}, weakEl: [], resistEl: [], immune: [], affixes: [], skills: [], spectre: true };
    b.units.push(m); b.queue.push(m.uid);
    ev.push({ t: "summon", a: a.uid, u: { uid: m.uid, name: m.name, hp, maxHp: hp, img: null, art: a.art, side: m.side, row: m.row, cls: a.cls } });
  }
  // a unit falls: "kill" for the killer, "allyDown" for its side, last stand
  function ko(b, src, d, ev) {
    if (d.rule && d.rule.survive && !d.pst.survived) { d.pst.survived = 1; d.hp = 1; d.alive = true; ev.push({ t: "passive", u: d.uid, name: "Dernier souffle" }); return false; }
    d.alive = false; ev.push({ t: "ko", u: d.uid });
    if (src && src !== d && src.side !== d.side) fire(b, src, "kill", { d }, ev);
    aliveOf(b, d.side).forEach((x) => fire(b, x, "allyDown", { d }, ev));
    return true;
  }
  // a magic barrier (passives) takes the damage before the HP
  function eatBarrier(b, d, dmg, ev) {
    if (!d.barrier || dmg <= 0) return dmg;
    const take = Math.min(d.barrier, dmg);
    d.barrier -= take; ev.push({ t: "barrier", u: d.uid, v: d.barrier });
    if (d.barrier <= 0) fire(b, d, "barrier", { dmg: take }, ev);
    return dmg - take;
  }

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
      initPassives(u);
    }));
    return { units, round: 0, queue: [], rng: (opts.seed >>> 0) || 1, maxRounds: opts.maxRounds || 40, enrageAt: opts.enrageAt || 21,
      timeoutWinner: opts.timeoutWinner == null ? null : opts.timeoutWinner, over: false, winner: null, bonus: [0, 0], summons: 0 };
  }
  const aliveOf = (b, side) => b.units.filter((u) => u.alive && u.side === side);
  function startRound(b, r, ev) {
    b.round++;
    const order = b.units.filter((u) => u.alive).map((u) => ({ u, k: (u.tags.includes("first") ? 1000 : 0) + u.stats.spd - (u.st && u.st.slow ? 10 : 0) + (u.affixes.includes("rapide") ? 8 : 0) + r() }));
    order.sort((x, y) => y.k - x.k);
    b.queue = order.map((x) => x.u.uid);
    // a boss in phase 2+ and "Rapide" monsters act twice per round
    b.units.filter((u) => u.alive && ((u.boss && u.boss.phase >= 2) || u.affixes.includes("rapide"))).forEach((u) => b.queue.push(u.uid));
    b.units.forEach((u) => { u.guarding = false; (u.skills || []).forEach((k) => { if (k.cd > 0) k.cd--; }); });
    // "regen" perks (tree): each unit heals its whole side a little at the start of a round
    b.units.filter((u) => u.alive && u.perks && u.perks.regen).forEach((u) => {
      aliveOf(b, u.side).forEach((x) => { if (!(x.rule && x.rule.noHeal)) x.hp = Math.min(x.maxHp, x.hp + u.perks.regen); });
    });
    // passives "au 1er tour" / "début de combat" (and "Vitesse pure": act twice in round 1)
    if (b.round === 1) b.units.filter((u) => u.alive).forEach((u) => { fire(b, u, "start", {}, ev); if (u.rule && u.rule.firstTwice) b.queue.push(u.uid); });
    // bosses get angry after 20 rounds
    if (b.round === (b.enrageAt || 21)) b.units.filter((u) => u.alive && u.boss && !u.enraged).forEach((u) => { u.enraged = true; ev.push({ t: "special", a: u.uid, text: `${u.name} entre en rage ! (dégâts x2)` }); });
  }
  // the enemies `a` can hit now (rows: melee hits the front row first; a taunt pulls every blow)
  function reachOf(b, a, kind) {
    const foes = aliveOf(b, 1 - a.side);
    if (!foes.length) return [];
    const front = foes.filter((u) => u.row === "front");
    const reach = kind === "back" ? (foes.filter((u) => u.row === "back").length ? foes.filter((u) => u.row === "back") : foes)
      : WEAPONS[a.weaponType].ranged || !front.length ? foes : front;
    const taunt = reach.filter((u) => u.st && u.st.taunt);
    return taunt.length ? taunt : reach;
  }
  function chooseTarget(b, a, r, kind) {
    const foes = aliveOf(b, 1 - a.side);
    if (!foes.length) return null;
    const front = foes.filter((u) => u.row === "front");
    const reach = kind === "back" ? (foes.filter((u) => u.row === "back").length ? foes.filter((u) => u.row === "back") : foes)
      : WEAPONS[a.weaponType].ranged || !front.length ? foes : front;
    const taunt = reach.filter((u) => u.st && u.st.taunt);
    if (taunt.length) return taunt[0];
    // manual control (arena): the target the player chose, when it can be reached
    if (a._aim && a._aim.alive && reach.includes(a._aim)) return a._aim;
    if (a.tactic === "faiblesse") return reach.slice().sort((x, y) => expectedDamage(a, y) - expectedDamage(a, x))[0];
    if (a.boss || a.cls === "monster") return r.pick(reach);
    return reach.slice().sort((x, y) => x.hp - y.hp)[0]; // focus the weakest
  }
  // damage that does not come from a normal swing (thorns, bolts, burns, combos)
  function hurt(b, src, d, dmg, ev, extra) {
    if (!d.alive || dmg <= 0) return;
    dmg = absorb(b, d, dmg, extra && extra.el, ev);
    dmg = eatBarrier(b, d, dmg, ev);
    d.hp = Math.max(0, d.hp - dmg);
    ev.push(Object.assign({ t: "attack", a: src.uid, d: d.uid, hit: true, crit: false, dmg, hp: d.hp }, extra));
    if (d.hp <= 0) ko(b, src, d, ev);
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
      if (d.alive) addStatus(b, a, d, "burn", { dmg: dmg * 0.2 + a.stats.mag / 4 }, ev);
    } else if (el === "glace") {
      if (st.burn) { delete st.burn; combo("Choc thermique", dmg * 0.4); }
      // freeze chance: 15 % + (Technique + Chance) / 4 - target's Résistance / 3 (bosses: a third)
      const fz = clamp(15 + (a.stats.skl + a.stats.lck) / 4 - d.stats.res / 3 + ((a.rule || {}).freezePct || 0), 5, 80) * (d.boss ? 0.35 : 1);
      if (d.alive && r() * 100 < fz) addStatus(b, a, d, "freeze", {}, ev);
      else if (d.alive) addStatus(b, a, d, "chill", { turns: 2 }, ev);
    } else if (el === "foudre") {
      if (st.poison) { const p = st.poison; foesOfD().forEach((x) => { x.st.poison = { n: p.n, t: 3, dmg: p.dmg, src: a.uid }; }); combo("Toxine électrique", dmg * 0.2, foesOfD()); }
      if (d.alive) addStatus(b, a, d, "shock", { turns: 2 }, ev);
      // chain lightning: 1 bounce (+ the build's extra bounces), 35 % of the hit (+ chain perks)
      const other = foesOfD().slice(), ru = a.rule || {};
      const bounces = 1 + Math.round(ru.chain || 0) + (ru.chainSpd ? Math.floor(Math.max(0, a.stats.spd - d.stats.spd) / ru.chainSpd) : 0);
      for (let i = 0; i < bounces && other.length; i++) {
        const t = other.splice(Math.floor(r() * other.length), 1)[0];
        hurt(b, a, t, Math.max(1, Math.round(dmg * (35 + ((a.perks || {}).chain || 0) + (ru.chainPct || 0)) / 100)), ev, { chain: true, el: "foudre" });
        fire(b, a, "chain", { d: t, el: "foudre" }, ev);
        if (ru.chainShock && t.alive) addStatus(b, a, t, "shock", { turns: 2 }, ev);
      }
    } else if (el === "poison") {
      // poison: up to 5 doses, each 10 % of the hit + Magie / 5 per turn
      addStatus(b, a, d, "poison", { n: stacks || 1, dmg: dmg * 0.1 + a.stats.mag / 5 }, ev);
    } else if (el === "sacre") {
      if (st.curse) { delete st.curse; st.mark = 2; combo("Éclipse", dmg * 0.3); }
    } else if (el === "ombre") {
      addStatus(b, a, d, "curse", { turns: 2 }, ev);
    } else if (el === "phys" && crit) {
      addStatus(b, a, d, "bleed", { dmg: dmg * 0.25 + a.stats.str / 5 }, ev);
    }
  }
  function strike(b, a, d, r, ev, mult, o) {
    o = Object.assign({}, o || {});
    if (mult) o.mult = (o.mult || 1) * mult;
    const pv = attackPreview(a, d, a.side === 0 ? b.bonus[0] : b.bonus[1], o);
    const pk = a.perks || {}, dk = d.perks || {};
    const swings = (pv.doubles ? 2 : 1) + (pv.extraSwings || 0);
    for (let i = 0; i < swings && d.alive && a.alive; i++) {
      // GLACE: each ice unit of the other side makes this attacker aim worse (-5, up to -20)
      const ice = Math.min(4, b.units.filter((u) => u.alive && u.side !== a.side && (u.perks || {}).element === "glace").length);
      const hit = r() * 100 < (pv.hit >= 100 ? 100 : Math.max(5, pv.hit - 5 * ice));
      const crit = hit && r() * 100 < pv.crit;
      let dmg = hit ? Math.round(pv.dmg * (crit ? pv.critMult : 1)) : 0;
      const raw = dmg;
      const bot = !!(a.rule && a.rule.battlebot); // keystone "Battlebot": no direct damage
      if (bot) dmg = 0;
      dmg = absorb(b, d, dmg, pv.el, ev);
      dmg = eatBarrier(b, d, dmg, ev);
      d.hp = Math.max(0, d.hp - dmg);
      ev.push({ t: "attack", a: a.uid, d: d.uid, hit, crit, dmg, hp: d.hp, second: i > 0, el: pv.el, skill: o.skill || undefined, weak: elementMult(d, pv.el), bf: pv.bf && dmg ? Math.round(dmg * pv.bf) : undefined });
      if (hit) {
        if (a.tags.includes("debuff")) { const cap = d.boss ? 4 : 6, step = d.boss ? 1 : 2; d.debuff.def = Math.min(cap, d.debuff.def + step); d.debuff.res = Math.min(cap, d.debuff.res + step); ev.push({ t: "debuff", d: d.uid }); }
        const died = d.hp <= 0 && ko(b, a, d, ev);
        // passives of the attacker ("au coup", "au critique") and of the target ("quand on me frappe")
        const ctx = { d, dmg: raw, crit, el: pv.el, skill: !!o.skill };
        fire(b, a, "hit", ctx, ev);
        if (crit) fire(b, a, "crit", ctx, ev);
        if (!died && d.alive) fire(b, d, "hurt", { d: a, dmg: raw, crit, el: pv.el }, ev);
        if (dmg > 0 || raw > 0) {
          const leech = (pk.leech || 0) + ((a.rule || {}).leech || 0) + (pv.el === "ombre" ? 8 : 0) + (a.affixes.includes("vampire") ? 20 : 0);
          if (leech && dmg > 0 && a.alive && a.hp < a.maxHp) { const amount = Math.min(a.maxHp - a.hp, Math.max(1, Math.round(dmg * leech / 100))); a.hp += amount; ev.push({ t: "heal", a: a.uid, d: a.uid, amount, hp: a.hp, leech: true }); }
          applyElement(b, a, d, pv.el, bot ? raw : dmg, crit, r, ev, o.stacks);
          // stun chance: the skill's base + Force / 2 - target's Défense / 3 (bosses: a third)
          const stun = o.stun ? clamp(o.stun + a.stats.str / 2 - d.stats.def / 3, 5, 80) * (d.boss ? 0.35 : 1) : 0;
          if (stun && d.alive && r() * 100 < stun) { d.st.stun = 1; ev.push({ t: "status", u: d.uid, s: "stun" }); }
          const thorns = (dk.thorns || 0) + ((d.rule || {}).thorns || 0) + (d.affixes.includes("reflet") ? 30 : 0);
          // "Épines" builds: a part of the Défense is sent back as flat damage
          const flat = (d.rule && d.rule.thornsDef ? d.stats.def * d.rule.thornsDef / 100 : 0) * (d.st && d.st.taunt && d.rule.thornsTaunt ? 1 + d.rule.thornsTaunt / 100 : 1);
          if ((thorns || flat) && a.alive && !o.extra) hurt(b, d, a, Math.max(1, Math.round(raw * thorns / 100 + flat)), ev, { thorns: true });
        }
      } else {
        if (d.hp <= 0) ko(b, a, d, ev);
        else fire(b, d, "dodge", { d: a }, ev); // missed: the target dodged
      }
    }
  }
  // start of a unit's action: damage over time, frozen/stunned units lose their turn
  function tickStatus(b, u, ev) {
    const st = u.st;
    ["burn", "poison", "bleed"].forEach((k) => {
      if (!st[k] || !u.alive) return;
      // Résistance softens burn and poison, Défense softens bleeding (down to 40 %)
      const soft = Math.max(0.4, 1 - (k === "bleed" ? u.stats.def : u.stats.res) / 150);
      const dmg = Math.max(1, Math.round(st[k].dmg * (st[k].n || 1) * soft));
      const src = st[k].src ? b.units.find((x) => x.uid === st[k].src) : null;
      u.hp = Math.max(0, u.hp - dmg);
      ev.push({ t: "dot", u: u.uid, s: k, dmg, hp: u.hp, a: src ? src.uid : undefined });
      if (--st[k].t <= 0) delete st[k];
      if (u.hp <= 0) ko(b, src, u, ev);
    });
    if (u.alive && u.affixes.includes("regen") && u.hp < u.maxHp) { const amount = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.05)); u.hp += amount; ev.push({ t: "heal", a: u.uid, d: u.uid, amount, hp: u.hp }); }
    if (u.alive && u.affixes.includes("enrage") && !u.enraged && u.hp < u.maxHp / 2) { u.enraged = true; ev.push({ t: "special", a: u.uid, text: `${u.name} s'enrage !` }); }
    let skip = null;
    if (st.freeze === 1 || st.freeze === true) { skip = "freeze"; delete st.freeze; }
    else if (st.stun) { skip = "stun"; delete st.stun; }
    else if (st.freeze > 1) { skip = "freeze"; st.freeze--; }
    ["chill", "shock", "curse", "mark", "taunt", "rage", "fort", "weak", "slow", "brittle"].forEach((k) => { if (st[k] && --st[k] <= 0) { delete st[k]; delete st[k + "Pct"]; } });
    if (skip && u.alive) ev.push({ t: "skip", u: u.uid, s: skip });
    return !u.alive || !!skip;
  }
  const BAD = BAD_ST;
  // a class skill (also used by the ultimate, with power x1.5). slot: an entry of a.skills
  function useSkill(b, a, r, ev, power, slot) {
    const sk = skillDef(slot);
    if (!sk) return false;
    const foes = aliveOf(b, 1 - a.side), allies = aliveOf(b, a.side);
    const pw = (power || 1) * (1 + ((a.rule || {}).skillPower || 0) / 100);
    const offensive = !["ward", "heal", "cleanse", "buff", "taunt"].includes(sk.kind);
    if (offensive && foes.length) fire(b, a, "preskill", {}, ev);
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
        const amount = u.rule && u.rule.noHeal ? 0 : Math.min(u.maxHp - u.hp, Math.max(1, Math.round(base * (1 + ((a.rule || {}).healPct || 0) / 100))));
        if (amount > 0) { u.hp += amount; ev.push({ t: "heal", a: a.uid, d: u.uid, amount, hp: u.hp }); }
        fire(b, a, "heal", { d: u, amount, over: Math.max(0, Math.round(base) - amount) }, ev);
      });
    } else if (sk.kind === "buff") {
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon });
      const pct = Math.round((sk.buff + Math.floor((a.stats[sk.buffStat] || 0) / 2)) * pw);
      allies.forEach((u) => { u.st.rage = 2; u.st.ragePct = Math.max(pct, u.st.rage ? u.st.ragePct || 0 : 0); ev.push({ t: "status", u: u.uid, s: "rage" }); if (u !== a) fire(b, u, "buffed", { d: a }, ev); });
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
      // cine: a big signature move -> the phone plays a cut-in before the hits (lib/dungeon.js waits for it)
      ev.push({ t: "skill", a: a.uid, name: sk.name, sid: sk.id, icon: sk.icon, cine: sk.cine ? 1 : undefined });
      // the awakening-tree style wins over the skill's own element (a frost mage's fireball is made of ice)
      const o = { skill: sk.name, el: (a.perks || {}).element || sk.el, pierce: sk.pierce, crit: sk.crit, stun: sk.stun, sure: sk.sure, stacks: sk.stacks,
        flat: skillFlat(sk, a.stats), noDouble: true };
      // "Jugement crépusculaire": all the charges are spent; 10 charges = ignores Défense and resistances
      if (sk.spendCh) { const n = a.ch || 0; if (n > 0) { a.tmpMult = (a.tmpMult || 1) * (1 + n * sk.spendCh / 100); a.ch = 0; ev.push({ t: "charge", u: a.uid, n: 0, spent: n }); }
        if (n >= 10) { o.pierce = 100; o.noResist = true; if ((a.rule || {}).echo) o.echo = a.rule.echo; } }
      // healers' skills that hit use light magic
      const wt = a.weaponType;
      if (isHealer(a)) a.weaponType = "tome";
      const from = ev.length;
      targets.forEach((d) => { for (let h = 0; h < (sk.hits || 1) && d.alive; h++) strike(b, a, d, r, ev, sk.mult * pw, o); if (sk.mark && d.alive) addStatus(b, a, d, "mark", { turns: sk.mark }, ev); });
      // "Crépuscule partagé" (signature staff): the full Jugement strikes a 2nd time
      if (o.echo) targets.forEach((d) => { if (d.alive && a.alive) strike(b, a, d, r, ev, sk.mult * pw * o.echo / 100, Object.assign({}, o, { echo: 0 })); });
      a.weaponType = wt;
      if (sk.drain && a.alive) {
        const dealt = ev.slice(from).filter((e) => e.t === "attack" && e.a === a.uid && e.hit).reduce((t, e) => t + e.dmg, 0);
        const amount = Math.min(a.maxHp - a.hp, Math.round(dealt * sk.drain / 100));
        if (amount > 0) { a.hp += amount; ev.push({ t: "heal", a: a.uid, d: a.uid, amount, hp: a.hp, leech: true }); }
      }
    }
    slot.cd = skillCd(sk, a.stats);
    a.tmpMult = 0;
    fire(b, a, "skill", { skill: true }, ev);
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
    setR(b, r);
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
  // the random generator of the current action, for the passives (not saved: functions are not data)
  const setR = (b, r) => Object.defineProperty(b, "_r", { value: r, enumerable: false, writable: true, configurable: true });
  // MANUAL control (arena): b.manual = [sides]. When a unit of a manual side with an owner (and not
  // "auto") must act, step() stops with an { t: "await" } event and b.pending = its uid; the next
  // step(b, choice) plays the choice: { skill: index in a.skills | null, target: uid } ({ auto: true } = the AI plays).
  function needsChoice(b, a) { return !!(b.manual && b.manual.includes(a.side) && a.owner && !a.auto && !a.boss && !a.spectre); }
  function step(b, choice) {
    const r = rng(b.rng);
    setR(b, r);
    const ev = [];
    if (b.over) return ev;
    if (b.pending) {
      const a = b.units.find((u) => u.uid === b.pending); b.pending = null;
      if (!a || !a.alive) { endStep(b, ev); b.rng = r.state(); return ev; }
      if (choice && !choice.auto && manualAct(b, a, r, ev, choice)) { endStep(b, ev); b.rng = r.state(); return ev; }
      return act(b, a, r, ev);
    }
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
    if (a.dummy) { endStep(b, ev); b.rng = r.state(); return ev; } // the training dummy (server.js "dummy") never acts
    fire(b, a, "turn", {}, ev);
    if (!a.alive || b.over) { endStep(b, ev); b.rng = r.state(); return ev; }
    if (a.tactic === "defense") a.guarding = true;
    summon(b, a, ev);
    if (needsChoice(b, a)) { b.pending = a.uid; ev.push({ t: "await", a: a.uid }); b.rng = r.state(); return ev; }
    return act(b, a, r, ev);
  }
  // what the player chose; false = not possible (the AI plays instead)
  function manualAct(b, a, r, ev, c) {
    const tgt = c.target ? b.units.find((u) => u.uid === c.target && u.alive) : null;
    if (c.skill != null) {
      const slot = (a.skills || [])[c.skill];
      if (slot && !(slot.cd > 0)) { a._aim = tgt && tgt.side !== a.side ? tgt : null; const ok = useSkill(b, a, r, ev, 1, slot); a._aim = null; if (ok) return true; }
    }
    if (isHealer(a) && tgt && tgt.side === a.side) { healOne(b, a, tgt, ev); return true; }
    if (!tgt || tgt.side === a.side) return false;
    if (isHealer(a)) { lightStrike(b, a, r, ev, tgt); return true; }
    a._aim = tgt; const t = chooseTarget(b, a, r); a._aim = null;
    if (!t) return false;
    strike(b, a, t, r, ev);
    return true;
  }
  function healOne(b, a, d, ev) {
    const full = Math.round((a.stats.mag + a.weapon.might) * (1 + ((a.perks || {}).heal || 0) / 100) * (1 + ((a.rule || {}).healPct || 0) / 100));
    const amount = d.rule && d.rule.noHeal ? 0 : Math.min(d.maxHp - d.hp, full);
    d.hp += amount;
    ev.push({ t: "heal", a: a.uid, d: d.uid, amount, hp: d.hp });
    fire(b, a, "heal", { d, amount, over: Math.max(0, full - amount) }, ev);
  }
  // a healer hits with light magic (weaker, unless "Châtiment")
  function lightStrike(b, a, r, ev, aim) {
    const smite = (a.perks || {}).smite, wt = a.weaponType, wp = a.weapon;
    a.weaponType = "tome";
    a._aim = aim || null; const t = chooseTarget(b, a, r); a._aim = null;
    a.weapon = { might: Math.round(wp.might / (smite ? 1 : 2)), hit: 90, crit: 0 };
    if (t) strike(b, a, t, r, ev);
    a.weaponType = wt; a.weapon = wp;
  }
  // the AI's action (also for a manual unit whose player did not choose in time)
  function act(b, a, r, ev) {
    const allies = aliveOf(b, a.side);
    // a class skill when one is ready and useful (lib: pickSkill)
    const slot = pickSkill(b, a, false);
    if (slot && useSkill(b, a, r, ev, 1, slot)) { endStep(b, ev); b.rng = r.state(); return ev; }
    // healers: heal the most hurt ally (tactic "soin" heals sooner)
    if (isHealer(a)) {
      const limit = a.tactic === "soin" ? 0.9 : 0.7;
      const hurtAlly = allies.filter((u) => u.hp < u.maxHp * limit).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
      if (hurtAlly) {
        healOne(b, a, hurtAlly, ev);
        endStep(b, ev);
        b.rng = r.state(); return ev;
      }
      const smite = (a.perks || {}).smite;
      if (!a.tags.includes("battleHealer") && !smite) { ev.push({ t: "wait", a: a.uid }); b.rng = r.state(); return ev; }
      // battle healers (Valkyrie, Séraphin, or "Châtiment" from the tree) hit with light magic when nobody is hurt
      lightStrike(b, a, r, ev);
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
    // deeper = much richer: on top of the linear part, x(1 + (floor/20)^1.4) for gold and
    // x(1 + (floor/30)^1.25) for XP (floor 50: about x4,6 gold and x2,9 XP; floor 100: x10,5 and x5,5)
    const gGrow = 1 + Math.pow(n / 20, 1.4), xGrow = 1 + Math.pow(n / 30, 1.25);
    return { xp: Math.round((4 + n * 1.2) * xGrow * boss), gold: Math.round((3 + n * 1.5) * gGrow * loot * boss) };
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
    // price: gold per ore SOLD automatically when the reserve is full (lib/save.js)
    { id: "cuivre", name: "Cuivre", depth: 1, weight: 1, color: "#d7843a", price: 2 },
    { id: "fer", name: "Fer", depth: 3, weight: 0.45, color: "#9aa3b4", price: 5 },
    { id: "argent", name: "Argent", depth: 6, weight: 0.22, color: "#e6eef5", price: 12 },
    { id: "mithril", name: "Mithril", depth: 10, weight: 0.1, color: "#6fd3ff", price: 30 },
    { id: "cristal", name: "Cristal", depth: 15, weight: 0.04, color: "#d58bff", price: 80 },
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
    rng, clamp, round1, STATS, STAT_NAMES, WEAPONS, triangle, CLASSES, PROMOTIONS, CLASS_COLORS, CAPS, MAX_LEVEL, LEVEL_CAP, levelCap, ROLES, CLASS_ROLES, rolesOf,
    classInfo, familyOf, classColor, xpToNext, newCharacter, levelUp, giveXp, canPromote, promote,
    ELEMENT_GUIDE, COMBOS, SKILLS, skillDef, skillIcon, skillsFor, skillText, skillCd, skillFlat, AFFIXES, ELEMENT_NAMES, STATUS_NAMES, elementMult, ultimate, RARITY, RARITIES, rarityOf, gachaMaxLevel, giveXpGacha, AWAKEN_COST, AWAKEN_MAX, averageStats, gachaStats,
    TIERS, QUALITIES, MAX_PLUS, UNIQUE_MULT, UNIQUE_DROP, FORGE_TYPES, forgeTypeOf, weaponStats, craftCost, upgradeCost, rollQuality,
    setPassives, initPassives, BAD_ST, makeUnit, attackPreview, expectedDamage, isHealer, createBattle, step, runBattle, aliveOf, reachOf, needsChoice,
    DUNGEON, monster, killRewards, teamDps, bossCheck, teamSustain, isHealerClass,
    MATERIALS, MINE_MAX, mineRates, mineCap, mineUpgradeCost,
    GACHA, rollRarity, isPityTier, DAILY_POOL, DAILY_REWARD, DAILY_BONUS, dayKey, dailyFor, CREATE_UNLOCK, TEAM_MAX, OFFLINE_MAX_MS,
    applyReward, equalized,
  };
});
