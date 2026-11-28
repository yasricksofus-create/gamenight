// tree.js -- Gacha MAX: the awakening tree ("arbre d'éveil", Path of Exile style).
// Game-specific (games/gachamax/), server side. The phone receives the whole tree
// once (side.open -> info.tree) and only draws it.
//
// ONE big shared web. It has 6 sectors around the center; every class starts in
// the sector that fits it, and can walk toward the neighbours through "bridges".
// A unit gets 1 point every 5 levels (levels 5, 10, 15, 20, ... ; a promoted
// created hero keeps the 4 points of its first 20 levels).
// A node can be taken when it touches the start of the unit's sector or a node
// already taken. Reset: costs gold (resetCost).
//
// Node effect ("fx"): { stats: {str: 2, ...}, dmg, heal, hp (all in %), hit, crit, mine (%) }
const R = require("./rules");

const SECTORS = [
  // id, name, color, angle (degrees, 0 = right, clockwise because y goes down)
  { id: "force",  name: "Force",     color: "#d8434e", angle: -90 },
  { id: "garde",  name: "Garde",     color: "#9aa3b4", angle: -30 },
  { id: "soin",   name: "Soin",      color: "#f2e48a", angle: 30 },
  { id: "arcane", name: "Arcane",    color: "#8d5ad6", angle: 90 },
  { id: "preci",  name: "Précision", color: "#4fbf6a", angle: 150 },
  { id: "agile",  name: "Agilité",   color: "#4fa8ff", angle: 210 },
];
// class family -> starting sector
const CLASS_SECTOR = {
  hachier: "force", lancier: "force", wyverne: "force",
  armure: "garde", cavalier: "garde",
  soigneur: "soin",
  mage: "arcane", chaman: "arcane",
  archer: "preci", epeiste: "preci",
  voleur: "agile", pegase: "agile",
};

// What each sector gives. small: the two kinds of small nodes (alternating);
// n1/n2: the two "notable" nodes; key: the keystone (strong, with a drawback).
const FX = {
  force: {
    small: [{ stats: { str: 2 } }, { stats: { hp: 4 } }],
    n1: { name: "Brute", fx: { dmg: 8, stats: { str: 1 } } },
    n2: { name: "Colosse", fx: { stats: { hp: 8, def: 2 } } },
    key: { name: "Fureur", fx: { dmg: 25, hit: -15 } },
  },
  garde: {
    small: [{ stats: { def: 2 } }, { stats: { res: 2 } }],
    n1: { name: "Rempart", fx: { stats: { def: 4, hp: 6 } } },
    n2: { name: "Égide", fx: { stats: { res: 4, def: 2 } } },
    key: { name: "Inébranlable", fx: { hp: 25, stats: { spd: -3 } } },
  },
  soin: {
    small: [{ stats: { mag: 2 } }, { stats: { res: 2 } }],
    n1: { name: "Main bénie", fx: { heal: 15 } },
    n2: { name: "Prière", fx: { stats: { mag: 3, lck: 3 } } },
    key: { name: "Lumière sacrée", fx: { heal: 40, dmg: -20 } },
  },
  arcane: {
    small: [{ stats: { mag: 2 } }, { stats: { skl: 2 } }],
    n1: { name: "Savoir interdit", fx: { stats: { mag: 4 }, hit: 5 } },
    n2: { name: "Malédiction", fx: { dmg: 10 } },
    key: { name: "Surcharge", fx: { dmg: 30, hp: -20 } },
  },
  preci: {
    small: [{ stats: { skl: 2 } }, { stats: { lck: 2 } }],
    n1: { name: "Œil de faucon", fx: { hit: 12 } },
    n2: { name: "Coup fatal", fx: { crit: 8 } },
    key: { name: "Exécuteur", fx: { crit: 20, stats: { def: -2, res: -2 } } },
  },
  agile: {
    small: [{ stats: { spd: 2 } }, { stats: { lck: 2 } }],
    n1: { name: "Esquive", fx: { stats: { spd: 3, lck: 3 } } },
    n2: { name: "Filon", fx: { mine: 20 } },
    key: { name: "Tempête", fx: { stats: { spd: 6 }, hp: -15 } },
  },
};

// readable text of an effect (phone + logs)
const PCT_TEXT = { dmg: "dégâts", heal: "soins", hp: "PV max", mine: "minage" };
function fxText(fx) {
  const out = [];
  Object.entries(fx.stats || {}).forEach(([k, v]) => out.push(`${v > 0 ? "+" : ""}${v} ${R.STAT_NAMES[k]}`));
  Object.keys(PCT_TEXT).forEach((k) => { if (fx[k]) out.push(`${fx[k] > 0 ? "+" : ""}${fx[k]} % ${PCT_TEXT[k]}`); });
  if (fx.hit) out.push(`${fx.hit > 0 ? "+" : ""}${fx.hit} précision`);
  if (fx.crit) out.push(`${fx.crit > 0 ? "+" : ""}${fx.crit} critique`);
  return out.join(", ");
}

// ---------- build the web (coordinates around 0,0, radius ~ 300) ----------
const NODES = [];
const byId = {};
function add(n) { n.links = []; NODES.push(n); byId[n.id] = n; return n; }
function link(a, b) { byId[a].links.push(b); byId[b].links.push(a); }
const at = (angle, r) => ({ x: Math.round(r * Math.cos(angle * Math.PI / 180)), y: Math.round(r * Math.sin(angle * Math.PI / 180)) });

SECTORS.forEach((sec) => {
  const f = FX[sec.id], a = sec.angle, p = sec.id + "-";
  const small = (i, angle, r) => add(Object.assign({ id: p + "s" + i, kind: "small", sector: sec.id, name: sec.name, fx: f.small[i % 2] }, at(angle, r)));
  add(Object.assign({ id: p + "start", kind: "start", sector: sec.id, name: "Départ : " + sec.name, fx: {} }, at(a, 60)));
  // left path -> notable 1
  small(0, a - 10, 115); small(1, a - 14, 165);
  add(Object.assign({ id: p + "n1", kind: "notable", sector: sec.id, name: f.n1.name, fx: f.n1.fx }, at(a - 15, 215)));
  // right path -> notable 2
  small(2, a + 10, 115); small(3, a + 14, 165);
  add(Object.assign({ id: p + "n2", kind: "notable", sector: sec.id, name: f.n2.name, fx: f.n2.fx }, at(a + 15, 215)));
  // outer ring -> keystone
  small(4, a - 8, 262); small(5, a + 8, 262);
  add(Object.assign({ id: p + "key", kind: "keystone", sector: sec.id, name: f.key.name, fx: f.key.fx }, at(a, 305)));
  link(p + "start", p + "s0"); link(p + "s0", p + "s1"); link(p + "s1", p + "n1");
  link(p + "start", p + "s2"); link(p + "s2", p + "s3"); link(p + "s3", p + "n2");
  link(p + "s0", p + "s2"); // small cross-link near the start
  link(p + "n1", p + "s4"); link(p + "n2", p + "s5"); link(p + "s4", p + "key"); link(p + "s5", p + "key");
});
// bridges between neighbouring sectors (right path of one -> left path of the next)
SECTORS.forEach((sec, i) => {
  const nxt = SECTORS[(i + 1) % SECTORS.length];
  const fa = FX[sec.id].small[0].stats, fb = FX[nxt.id].small[0].stats;
  const stats = {};
  Object.keys(fa).forEach((k) => { stats[k] = (stats[k] || 0) + 1; });
  Object.keys(fb).forEach((k) => { stats[k] = (stats[k] || 0) + 1; });
  const id = "bridge-" + sec.id;
  add(Object.assign({ id, kind: "bridge", sector: sec.id, name: "Passage " + sec.name + " / " + nxt.name, fx: { stats } }, at(sec.angle + 30, 175)));
  link(sec.id + "-s3", id); link(id, nxt.id + "-s1");
});
NODES.forEach((n) => { n.text = fxText(n.fx); });

// ---------- rules ----------
const sectorOf = (cls) => CLASS_SECTOR[R.familyOf(cls)] || "force";
const startOf = (cls) => sectorOf(cls) + "-start";
// points: 1 every 5 levels; a promoted hero (tier 2) keeps the 4 of its first 20 levels
function points(unit) {
  const info = R.classInfo(unit.cls);
  const promoted = unit.kind === "created" && info && info.tier === 2;
  return Math.floor((unit.level || 1) / 5) + (promoted ? Math.floor(R.MAX_LEVEL / 5) : 0);
}
// can `id` be taken by a unit of class `cls` that already has `taken`?
function canTake(cls, taken, id) {
  const n = byId[id];
  if (!n || n.kind === "start" || taken.includes(id)) return false;
  const start = startOf(cls);
  return n.links.some((l) => l === start || taken.includes(l));
}
// a saved list may be broken (tree changed, old save): keep only a connected path
function clean(cls, taken) {
  const out = [];
  let grew = true;
  const want = (taken || []).filter((id) => byId[id] && byId[id].kind !== "start");
  while (grew) {
    grew = false;
    for (const id of want) if (!out.includes(id) && canTake(cls, out, id)) { out.push(id); grew = true; }
  }
  return out;
}
// total effect of the nodes taken
function bonus(taken) {
  const b = { stats: {}, dmg: 0, heal: 0, hp: 0, hit: 0, crit: 0, mine: 0 };
  (taken || []).forEach((id) => {
    const n = byId[id];
    if (!n) return;
    Object.entries(n.fx.stats || {}).forEach(([k, v]) => { b.stats[k] = (b.stats[k] || 0) + v; });
    ["dmg", "heal", "hp", "hit", "crit", "mine"].forEach((k) => { b[k] += n.fx[k] || 0; });
  });
  return b;
}
// apply to a unit source (stats + "perks" read by the combat rules)
function apply(stats, taken) {
  const b = bonus(taken);
  const out = Object.assign({}, stats);
  Object.entries(b.stats).forEach(([k, v]) => { out[k] = Math.max(0, (out[k] || 0) + v); });
  if (b.hp) out.hp = Math.max(1, Math.round(out.hp * (1 + b.hp / 100)));
  return { stats: out, perks: { dmg: b.dmg, heal: b.heal, hit: b.hit, crit: b.crit, mine: b.mine } };
}
const resetCost = (n) => 50 * n * n; // gold, n = points spent

// what the phone needs to draw the tree
const data = () => ({
  sectors: SECTORS.map((s) => ({ id: s.id, name: s.name, color: s.color })),
  classSector: CLASS_SECTOR,
  nodes: NODES.map((n) => ({ id: n.id, kind: n.kind, sector: n.sector, name: n.name, text: n.text, x: n.x, y: n.y, links: n.links })),
});

module.exports = { SECTORS, CLASS_SECTOR, NODES, byId, sectorOf, startOf, points, canTake, clean, bonus, apply, resetCost, fxText, data };
