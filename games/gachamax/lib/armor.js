// armor.js -- Gacha MAX: armour pieces (forged, looted, unique sets). Server side.
// Game-specific (games/gachamax/). Data in data/armor.js.
//
// A piece: { id, slot, kind, tier (metal), quality (lib/rules.js QUALITIES index), plus,
//   bonus {hp, res, lck} (components), passives [ids], locked?, unique? (passive id), set? }
// A hero wears at most one piece per slot: rec.armor = { casque: id, plastron: id, ... }.
const R = require("./rules");
const F = require("./forge");
const D = require("../data/armor");
const PS = require("../data/passives");

const SLOT_IDS = Object.keys(D.SLOTS);
const KIND_IDS = Object.keys(D.KINDS);
const STAT_KEYS = ["hp", "str", "mag", "skl", "spd", "lck", "def", "res"];

// the stats a piece gives: slot base x kind, grown by metal, quality and +N
function stats(a) {
  const slot = D.SLOTS[a.slot], kind = D.KINDS[a.kind];
  if (!slot || !kind) return {};
  const grow = (1 + 0.55 * (a.tier || 0)) * (1 + 0.12 * (a.quality || 0)) + 0.08 * (a.plus || 0);
  const out = {};
  STAT_KEYS.forEach((k) => {
    const v = (slot.base[k] || 0) * ((kind.mult && kind.mult[k]) || 1) * grow + ((kind.add && kind.add[k]) || 0);
    if (Math.round(v)) out[k] = Math.round(v);
  });
  Object.entries(a.bonus || {}).forEach(([k, v]) => { out[k] = (out[k] || 0) + v; });
  return out;
}
const statText = (st) => Object.entries(st).map(([k, v]) => `${v > 0 ? "+" : ""}${v} ${R.STAT_NAMES ? R.STAT_NAMES[k] || k : k}`).join(" · ");

// a new piece (forge, loot). comps: components (data/forge.js), like the weapons
function make(id, slot, kind, tier, quality, comps, r) {
  const c = F.fromComponents(comps);
  quality = Math.max(quality, c.minQ);
  const bonus = {};
  if (c.add.might) bonus.hp = c.add.might * 2;
  if (c.add.hit) bonus.res = Math.round(c.add.hit / 2);
  if (c.add.crit) bonus.lck = Math.round(c.add.crit / 2);
  return { id, slot, kind, tier, quality, plus: 0, bonus, passives: F.rollPassives(quality, c.passives, r, D.KINDS[kind].families) };
}
function random(id, why, r, mapTier, floor) {
  const slot = SLOT_IDS[Math.floor(r() * SLOT_IDS.length)], kind = KIND_IDS[Math.floor(r() * KIND_IDS.length)];
  const metal = Math.min(4, Math.floor((floor || 1) / 12) + (why === "chest" ? 1 : 0));
  return make(id, slot, kind, metal, require("./loot").rollQualityFor(why, r, mapTier || 0), [], r);
}
// a unique piece of a set (never forged)
function uniquePiece(id, setId, slot) {
  const set = D.SETS.find((x) => x.id === setId);
  if (!set || !set.pieces[slot]) return null;
  return { id, slot, kind: set.kind, tier: set.tier, quality: R.QUALITIES.findIndex((q) => q.id === "legendaire"), plus: 0, bonus: {}, passives: [], unique: set.pieces[slot], set: setId };
}
const allUniques = () => D.SETS.flatMap((set) => SLOT_IDS.map((slot) => ({ set: set.id, slot, passive: set.pieces[slot] })));
function name(a) {
  if (a.renown) { const RN = require("../data/renown").byId[a.renown]; if (RN) return `${RN.name} · ${R.TIERS[a.tier] ? R.TIERS[a.tier].name : "?"}${a.plus ? " +" + a.plus : ""}`; }
  if (a.set) { const set = D.SETS.find((x) => x.id === a.set); return `${D.SLOTS[a.slot].name} · ${set ? set.name : "?"}${a.plus ? " +" + a.plus : ""}`; }
  return `${D.SLOTS[a.slot] ? D.SLOTS[a.slot].name : "?"} en ${D.KINDS[a.kind] ? D.KINDS[a.kind].name.toLowerCase() : "?"} · ${R.TIERS[a.tier] ? R.TIERS[a.tier].name : "?"}${a.plus ? " +" + a.plus : ""}`;
}
// passives of the pieces a hero wears, as tree fx (lib/tree.js apply "extra"), + the set bonuses
function passiveFx(pieces) {
  const out = [];
  const sets = {};
  pieces.forEach((a) => {
    F.passiveFx(a).forEach((fx) => out.push(fx));
    if (a.unique) out.push({ passive: a.unique, pk: 1 + 0.05 * (a.plus || 0) });
    if (a.set) sets[a.set] = (sets[a.set] || 0) + 1;
  });
  Object.entries(sets).forEach(([id, n]) => {
    const set = D.SETS.find((x) => x.id === id);
    if (!set) return;
    Object.entries(set.bonus).forEach(([need, pid]) => { if (n >= Number(need)) out.push({ passive: pid, pk: 1 }); });
  });
  return out;
}
// the stats of all the worn pieces, added together
function wornStats(pieces) {
  const out = {};
  pieces.forEach((a) => Object.entries(stats(a)).forEach(([k, v]) => { out[k] = (out[k] || 0) + v; }));
  return out;
}
// old or broken pieces
function normalize(a) {
  if (!D.SLOTS[a.slot]) a.slot = "plastron";
  if (!D.KINDS[a.kind]) a.kind = "plaques";
  a.tier = Math.max(0, Math.min(R.TIERS.length - 1, Math.floor(a.tier || 0)));
  a.quality = Math.max(0, Math.min(R.QUALITIES.length - 1, Math.floor(a.quality || 0)));
  a.plus = Math.max(0, Math.min(R.MAX_PLUS, Math.floor(a.plus || 0)));
  if (!Array.isArray(a.passives)) a.passives = [];
  if (!a.bonus || typeof a.bonus !== "object") a.bonus = {};
  return a;
}
// forge: metal recipe of the weapons, x0.8 (an armour piece is smaller)
function cost(tier, comps) {
  const c = F.cost(tier, comps);
  const out = Object.assign({}, c);
  Object.keys(out).forEach((k) => { if (typeof out[k] === "number" && k !== "seconds") out[k] = Math.ceil(out[k] * 0.8); });
  return out;
}
function upgradeCost(a) { return R.upgradeCost({ tier: a.tier, quality: a.quality, plus: a.plus, type: "sword" }); }
// for the phone (info.armor)
function info() {
  return {
    slots: D.SLOTS, kinds: Object.fromEntries(Object.entries(D.KINDS).map(([id, k]) => [id, { name: k.name, text: k.text, families: k.families }])),
    sets: D.SETS.map((x) => ({ id: x.id, name: x.name, kind: x.kind, bonus: Object.fromEntries(Object.entries(x.bonus).map(([n, pid]) => [n, PS.BY_ID[pid] ? PS.BY_ID[pid].text.replace(/^PANOPLIE : /, "") : ""])) })),
  };
}
// ---------- JEWELS (sockets of the awakening tree, lib/tree.js step 9) ----------
// { id, jewel: true, quality, passives: [ids] }: 1 passive (commune, peu commune), 2 (rare,
// épique), 3 (légendaire and better), any family; stronger with the quality.
const JEWEL_POOL = PS.LIST.filter((p) => p.src.includes("t") && p.src !== "k").map((p) => p.id);
function makeJewel(id, quality, r) {
  const n = quality >= 4 ? 3 : quality >= 2 ? 2 : 1, out = [];
  while (out.length < n) { const p = JEWEL_POOL[Math.floor(r() * JEWEL_POOL.length)]; if (!out.includes(p)) out.push(p); }
  return { id, jewel: true, quality, passives: out };
}
const randomJewel = (id, why, r, mapTier) => makeJewel(id, require("./loot").rollQualityFor(why, r, mapTier || 0), r);
const jewelFx = (j) => (j && Array.isArray(j.passives) ? j.passives.filter((id) => PS.BY_ID[id]).map((id) => ({ passive: id, pk: Math.round((1 + 0.1 * (j.quality || 0)) * 10) / 10 })) : []);
function jewelName(j) {
  const p = PS.BY_ID[(j.passives || [])[0]], fam = p ? PS.FAMILIES[p.fam[0]] : null;
  return `Joyau ${fam ? "de " + fam.name.toLowerCase() : ""} (${(j.passives || []).length} passif${(j.passives || []).length > 1 ? "s" : ""})`;
}

module.exports = { makeJewel, randomJewel, jewelFx, jewelName, D, SLOT_IDS, KIND_IDS, stats, statText, make, random, uniquePiece, allUniques, name, passiveFx, wornStats, normalize, cost, upgradeCost, info };
