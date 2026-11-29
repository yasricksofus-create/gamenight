// forge.js -- Gacha MAX: forged weapons (models, components, passives). Server side.
// Game-specific (games/gachamax/). Data in data/forge.js.
//
// A forged weapon: { id, type, tier (metal), quality (lib/rules.js QUALITIES index),
//   plus, base (model id), bname, bmod {might,hit,crit} (model + components),
//   el (element from an essence, or none), passives [ids] (épique 1, légendaire 2, mythique 3) }
// Old weapons (before the models) get the classic model of their type.
const R = require("./rules");
const TREE = require("./tree");
const D = require("../data/forge");
const PS = require("../data/passives");
// build passives a weapon type likes (data/passives.js families); the others stay possible
const TYPE_FAMILIES = { sword: ["crit", "sang", "vitesse"], lance: ["epines", "chaine", "crit"], axe: ["sang", "berserk", "charges"],
  bow: ["crit", "poison", "vitesse", "chaine"], tome: ["feu", "gel", "chaine", "ombre", "invoc", "poison"], staff: ["sacre", "barriere", "invoc", "gel", "cmd"] };
const BUILD_W = PS.bySrc("w").filter((p) => p.src !== "k");

const modelById = Object.fromEntries(D.MODELS.map((m) => [m.id, m]));
D.MODELS.forEach((m) => { m.skill.icon = "skill-" + R.skillIcon(m.skill, m.type) + ".png"; }); // its icon (ui/skill-*.png)
const compById = Object.fromEntries(D.COMPONENTS.map((c) => [c.id, c]));
const classicOf = (type) => D.MODELS.find((m) => m.type === type);
const passiveCount = (q) => Math.max(0, q - 2); // épique 1, légendaire 2, mythique 3
const passiveScale = (q) => [1, 1, 1, 1, 1.3, 1.6][q] || 1;

// the lowest quality the components allow, and what they add
function fromComponents(ids) {
  let minQ = 0, el = null;
  const add = { might: 0, hit: 0, crit: 0 }, passives = [];
  (ids || []).forEach((id) => {
    const c = compById[id]; if (!c) return;
    minQ = Math.max(minQ, D.MIN_QUALITY[c.rarity]);
    ["might", "hit", "crit"].forEach((k) => { add[k] += c.fx[k] || 0; });
    if (c.fx.el) el = c.fx.el;
    if (c.fx.passive && !passives.includes(c.fx.passive)) passives.push(c.fx.passive);
  });
  return { minQ, el, add, passives };
}
// passives for a quality: the sure ones (components) first, then at random:
// 1 in 4 a plain bonus (+dégâts, +critique...), else a BUILD passive, mostly of the type's families
// type: a weapon type, or a list of families (armour kinds)
function rollPassives(q, sure, r, type) {
  const n = passiveCount(q), out = sure.slice(0, n);
  for (let tries = 0; out.length < n && tries < 50; tries++) {
    const x = r();
    let pool;
    if (x < 0.25) pool = Object.keys(D.PASSIVES);
    else if (x < 0.75 && (Array.isArray(type) || TYPE_FAMILIES[type])) { const fams = Array.isArray(type) ? type : TYPE_FAMILIES[type]; pool = BUILD_W.filter((p) => fams.includes(p.fam[0])).map((p) => p.id); }
    else pool = BUILD_W.map((p) => p.id);
    pool = pool.filter((p) => !out.includes(p));
    if (pool.length) out.push(pool[Math.floor(r() * pool.length)]);
  }
  return out;
}
// a new weapon (forge, loot, chest)
function makeWeapon(id, modelId, tier, quality, comps, r) {
  const m = modelById[modelId] || D.MODELS[0];
  const c = fromComponents(comps);
  quality = Math.max(quality, c.minQ);
  const mod = m.mod || {};
  return { id, type: m.type, tier, quality, plus: 0, base: m.id, bname: m.name,
    bmod: { might: (mod.might || 0) + c.add.might, hit: (mod.hit || 0) + c.add.hit, crit: (mod.crit || 0) + c.add.crit },
    el: c.el || null, passives: rollPassives(quality, c.passives, r, m.type) };
}
// old saves: give every weapon a model and the passives of its quality
function normalize(w, r) {
  if (w.unique) return w;
  if (!w.base || !modelById[w.base]) { const m = classicOf(w.type); w.base = m.id; w.bname = m.name; w.bmod = w.bmod || {}; }
  if (!Array.isArray(w.passives)) w.passives = [];
  if (w.passives.length < passiveCount(w.quality)) w.passives = rollPassives(w.quality, w.passives, r, w.type);
  return w;
}
// the effects of the passives (tree format)
// ENCHANTMENTS (server.js "ench*" actions): up to 3 per weapon or armour piece, tier I to V
const ENCH_MAX = 3;
const enchK = (tier) => [0, 0.8, 1, 1.25, 1.5, 1.8][tier] || 1;
const enchFx = (w) => ((w && w.ench) || []).filter((e) => PS.BY_ID[e.id]).map((e) => ({ passive: e.id, pk: enchK(e.tier), src: "enchant" }));
function passiveFx(w) {
  if (!w) return [];
  if (w.unique || !w.passives) return enchFx(w);
  const k = passiveScale(w.quality);
  return enchFx(w).concat(w.passives.map((id) => {
    if (!D.PASSIVES[id] && PS.BY_ID[id]) return { passive: id, pk: k }; // a build passive (data/passives.js)
    const fx = D.PASSIVES[id]; if (!fx) return null;
    const o = {};
    Object.entries(fx).forEach(([key, v]) => { o[key] = key === "stats" ? Object.fromEntries(Object.entries(v).map(([s, n]) => [s, Math.round(n * k)])) : Math.round(v * k); });
    return o;
  }).filter(Boolean));
}
// the skill a weapon gives (a unit without a forged weapon gets the classic one of its type)
function skillOf(w, weaponType) {
  const m = w && !w.unique ? modelById[w.base] : null;
  return (m || classicOf(R.forgeTypeOf(weaponType))).skill;
}
// picture: the classic model has one per metal; the others one picture tinted by the metal
const TINT = ["sepia(.8) saturate(1.6) hue-rotate(-12deg)", "grayscale(.6) brightness(.95)", "grayscale(.3) brightness(1.25)", "hue-rotate(160deg) saturate(1.3) brightness(1.1)", "hue-rotate(230deg) saturate(1.6) brightness(1.15)"];
function look(w) {
  if (w.unique) return { icon: "weapon-" + w.unique + ".png", tint: "" };
  const m = modelById[w.base] || classicOf(w.type);
  if (m === classicOf(w.type)) return { icon: "weapon-" + w.type + "-" + R.TIERS[w.tier].id + ".png", tint: "" };
  return { icon: "wb-" + m.id + ".png", tint: TINT[w.tier] || "" };
}
function name(w) {
  if (w.unique) return R.weaponStats(w, w.type).name;
  if (w.renown) { const RN = require("../data/renown").byId[w.renown]; if (RN) return `${RN.name} · ${R.TIERS[w.tier].name}${w.plus ? " +" + w.plus : ""}`; }
  const m = modelById[w.base] || classicOf(w.type);
  return `${m.name} · ${R.TIERS[w.tier].name}${w.plus ? " +" + w.plus : ""}`;
}
// forge cost: the metal recipe (lib/rules.js craftCost) + the components
function cost(tier, comps) {
  const c = R.craftCost(tier);
  const n = (comps || []).length;
  return Object.assign({}, c, { comps: comps || [], seconds: Math.round(c.seconds * (1 + 0.25 * n)) });
}
// for the phone (info.forge)
function info() {
  return {
    models: D.MODELS.map((m) => ({ id: m.id, type: m.type, name: m.name, mod: m.mod, skill: m.skill, icon: m === classicOf(m.type) ? null : "wb-" + m.id + ".png" })),
    components: D.COMPONENTS.map((c) => ({ id: c.id, name: c.name, rarity: c.rarity, icon: "comp-" + c.icon + ".png", fx: c.fx,
      text: [c.fx.might ? "+" + c.fx.might + " puissance" : "", c.fx.hit ? "+" + c.fx.hit + " précision" : "", c.fx.crit ? "+" + c.fx.crit + " critique" : "",
        c.fx.el ? "élément " + R.ELEMENT_NAMES[c.fx.el] : "", c.fx.passive ? "passif sûr : " + TREE.fxText(D.PASSIVES[c.fx.passive]) : ""].filter(Boolean).join(", ") })),
    rarities: D.RARITIES, rarityNames: D.RARITY_NAMES, rarityColors: D.RARITY_COLORS, minQuality: D.MIN_QUALITY, tints: TINT,
    passives: Object.fromEntries(Object.entries(D.PASSIVES).map(([id, fx]) => [id, TREE.fxText(fx)])),
  };
}
module.exports = { ENCH_MAX, enchK, enchFx, D, modelById, compById, classicOf, fromComponents, rollPassives, makeWeapon, normalize, passiveFx, skillOf, look, name, cost, info, passiveCount };
