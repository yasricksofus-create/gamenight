// loot.js -- Gacha MAX: what monsters, guardians and maps drop. Server side.
// Game-specific (games/gachamax/). Components and models are in data/forge.js.
//
// Chances (before the map bonus):
//   normal monster: 20 % of one component (mostly commun)
//   rare monster:   one component, at least rare
//   guardian / boss: two components, at least rare (épique often)
//   a weapon: 1 % per won fight in the dungeon
// In a MAP everything is multiplied by (1 + 15 % per tier + the loot bonus of the
// modifiers), the rarities climb with the tier, and the end chest holds components,
// a sure weapon (at least Rare) and most of the game's Orbs.
const F = require("./forge");
const D = F.D;

const W = (o) => o; // weights by rarity
const TABLE = {
  normal: W({ commun: 75, rare: 21, epique: 3.5, legendaire: 0.5, mythique: 0 }),
  rare:   W({ commun: 0, rare: 76, epique: 21, legendaire: 3, mythique: 0 }),
  boss:   W({ commun: 0, rare: 50, epique: 40, legendaire: 9, mythique: 1 }),
  chest:  W({ commun: 0, rare: 55, epique: 35, legendaire: 8, mythique: 2 }),
};
function rollRarity(kind, r, tier, floor) {
  const t = Object.assign({}, TABLE[kind]);
  // deeper floors and harder maps move weight toward the rare things
  const shift = Math.min(40, (floor || 0) / 4) + (tier || 0) * 3;
  if (t.commun) { const m = Math.min(t.commun - 10, shift); t.commun -= m; t.rare += m * 0.6; t.epique += m * 0.3; t.legendaire += m * 0.1; }
  if (tier) { t.epique += tier; t.legendaire += tier * 0.5; t.mythique += Math.max(0, tier - 2) * 0.3; }
  let x = r() * Object.values(t).reduce((a, b) => a + b, 0);
  for (const k of D.RARITIES) { x -= t[k]; if (x < 0) return k; }
  return "commun";
}
function pickComponent(rarity, zone, r, where) {
  for (let i = D.RARITIES.indexOf(rarity); i >= 0; i--) {
    const rar = D.RARITIES[i];
    const list = D.COMPONENTS.filter((c) => c.rarity === rar && (c.zones === "all" || (Array.isArray(c.zones) && c.zones.includes(zone)) || (c.zones === "boss" && where.boss) || (c.zones === "map" && where.map)));
    if (list.length) return list[Math.floor(r() * list.length)].id;
  }
  return "ferraille";
}
function rollQualityFor(kind, r, tier) {
  // weapon found: Commune .. Mythique (QUALITIES index)
  const w = kind === "chest" ? [0, 0, 60 - tier * 3, 25 + tier * 4, 5 + tier * 2, Math.max(0, tier - 3) * 1.5] : [55, 25, 14, 5, 1, 0];
  let x = r() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
  return 0;
}
// a random weapon of any model
function randomWeapon(id, kind, r, tier, floor) {
  const m = D.MODELS[Math.floor(r() * D.MODELS.length)];
  const metal = Math.min(4, Math.floor((floor || 1) / 12) + (kind === "chest" ? 1 : 0));
  return F.makeWeapon(id, m.id, metal, rollQualityFor(kind, r, tier || 0), [], r);
}
// drops of a won fight. killed: [{rare, boss}], zone: index, o: { map: {tier, loot} }
function fightDrops(killed, zone, floor, r, o) {
  o = o || {};
  const map = o.map, mult = map ? 1 + 0.15 * map.tier + map.loot / 100 : 1, tier = map ? map.tier : 0;
  const comps = {}, add = (id) => { comps[id] = (comps[id] || 0) + 1; };
  killed.forEach((k) => {
    const where = { boss: k.boss, map: !!map };
    if (k.boss) { add(pickComponent(rollRarity("boss", r, tier, floor), zone, r, where)); add(pickComponent(rollRarity("boss", r, tier, floor), zone, r, where)); }
    else if (k.rare) add(pickComponent(rollRarity("rare", r, tier, floor), zone, r, where));
    else if (r() < Math.min(0.95, 0.2 * mult)) add(pickComponent(rollRarity("normal", r, tier, floor), zone, r, where));
  });
  const weapon = r() < 0.01 * mult;
  const armor = r() < 0.012 * mult;
  return { comps, weapon, armor };
}
// the chest at the end of a map
function chest(tier, loot, zone, r) {
  const comps = {}, n = 3 + Math.floor(tier / 2) + Math.floor(loot / 40);
  for (let i = 0; i < n; i++) { const id = pickComponent(rollRarity("chest", r, tier, 0), zone, r, { map: true, boss: true }); comps[id] = (comps[id] || 0) + 1; }
  const orbs = 3 + 2 * tier + Math.round(loot / 10);
  const secretPct = 2 + tier + loot / 10; // chance of the event's Secret unit
  return { comps, orbs, secretPct };
}
module.exports = { TABLE, rollRarity, rollQualityFor, pickComponent, randomWeapon, fightDrops, chest };
