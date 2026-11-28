// forge.js -- Gacha MAX: weapon models, components (loot) and weapon passives.
// Game data (games/gachamax/), read by lib/forge.js and lib/loot.js (server). The
// phone receives what it needs in info.forge.
//
// WEAPON MODELS: 5 per forge type. Each gives the weapon a small stat change (mod)
// and ITS OWN SKILL (same format as the class skills in lib/rules.js SKILLS).
// Model 0 is the classic one (its picture changes with the metal: ui/weapon-<type>-<metal>.png);
// the others have their own picture ui/wb-<model id>.png, tinted by the metal.
const SK = (name, kind, cd, o) => Object.assign({ name, kind, cd, mult: 1, lvl: 1 }, o);
const M = (id, type, name, mod, skill) => ({ id, type, name, mod, skill: Object.assign(skill, { id: "w-" + id }) });

const MODELS = [
  // épées (and daggers)
  M("epee", "sword", "Épée", {}, SK("Coup puissant", "one", 3, { mult: 1.4, scale: { str: 0.3 } })),
  M("rapiere", "sword", "Rapière", { might: -1, hit: 10, crit: 5 }, SK("Fente", "one", 3, { mult: 1.1, sure: true, crit: 20, scale: { skl: 0.4 } })),
  M("claymore", "sword", "Claymore", { might: 4, hit: -10 }, SK("Tranche-montagne", "front", 4, { mult: 1.0, scale: { str: 0.5 } })),
  M("katana", "sword", "Katana", { crit: 15 }, SK("Iaijutsu", "one", 4, { mult: 1.6, crit: 50, scale: { spd: 0.3 } })),
  M("lame-runique", "sword", "Lame runique", { might: 1 }, SK("Lame foudroyante", "one", 3, { mult: 1.2, el: "foudre", scale: { mag: 0.3, str: 0.2 } })),
  // lances
  M("lance", "lance", "Lance", {}, SK("Estoc", "one", 3, { mult: 1.4, pierce: 20 })),
  M("hallebarde", "lance", "Hallebarde", { might: 3, hit: -5 }, SK("Moulinet", "front", 4, { mult: 0.9, scale: { str: 0.4 } })),
  M("trident", "lance", "Trident", { hit: 5 }, SK("Trident des marées", "all", 4, { mult: 0.5, el: "glace", scale: { str: 0.2 } })),
  M("pique", "lance", "Pique de chevalier", { crit: 5 }, SK("Charge héroïque", "one", 4, { mult: 1.5, stun: 20, scale: { spd: 0.3 } })),
  M("javeline", "lance", "Javeline", { might: 1, hit: 5 }, SK("Lancer de javeline", "back", 3, { mult: 1.4, scale: { skl: 0.4 } })),
  // haches
  M("hache", "axe", "Hache", {}, SK("Coup de hache", "one", 3, { mult: 1.5, scale: { str: 0.4 } })),
  M("double-hache", "axe", "Double hache", { might: 3, hit: -8 }, SK("Tourbillon", "all", 4, { mult: 0.6, scale: { str: 0.3 } })),
  M("hachette", "axe", "Hachette", { might: -2, hit: 8 }, SK("Lancer de hachette", "back", 3, { mult: 1.2, scale: { skl: 0.3 } })),
  M("hache-bourreau", "axe", "Hache de bourreau", { might: 5, hit: -10, crit: 5 }, SK("Décapitation", "one", 5, { mult: 2.0, pierce: 30, scale: { str: 0.3 } })),
  M("marteau", "axe", "Marteau de guerre", { might: 4, hit: -6 }, SK("Séisme", "front", 4, { mult: 0.8, stun: 25, scale: { str: 0.3 } })),
  // arcs
  M("arc", "bow", "Arc", {}, SK("Flèche puissante", "one", 3, { mult: 1.4, scale: { skl: 0.3 } })),
  M("arc-long", "bow", "Arc long", { might: 3 }, SK("Flèche perforante", "one", 3, { mult: 1.3, pierce: 40 })),
  M("arbalete", "bow", "Arbalète", { might: 5, hit: -5, crit: -5 }, SK("Carreau lourd", "one", 4, { mult: 1.8, scale: { str: 0.2 } })),
  M("arc-court", "bow", "Arc court", { hit: 8 }, SK("Tir rapide", "one", 3, { mult: 0.5, hits: 3, scale: { spd: 0.2 } })),
  M("arc-elfique", "bow", "Arc elfique", { crit: 10 }, SK("Flèche de lune", "all", 4, { mult: 0.5, el: "sacre", scale: { skl: 0.3 } })),
  // grimoires (and dark magic)
  M("grimoire", "tome", "Grimoire", {}, SK("Trait magique", "one", 3, { mult: 1.4, scale: { mag: 0.4 } })),
  M("orbe", "tome", "Orbe", { hit: 5 }, SK("Orbe arcanique", "all", 4, { mult: 0.5, scale: { mag: 0.3 } })),
  M("sceptre", "tome", "Sceptre", { might: 3 }, SK("Éclair", "one", 3, { mult: 1.5, el: "foudre", scale: { mag: 0.4 } })),
  M("codex", "tome", "Codex interdit", { might: 5, hit: -8 }, SK("Néant", "one", 4, { mult: 1.7, el: "ombre", drain: 30, scale: { mag: 0.4 } })),
  M("grimoire-givre", "tome", "Grimoire de givre", { might: 1 }, SK("Blizzard", "all", 4, { mult: 0.5, el: "glace", scale: { mag: 0.3 } })),
  // bâtons
  M("baton", "staff", "Bâton", {}, SK("Prière", "heal", 4, { heal: { mag: 0.5, res: 0.2 } })),
  M("baton-vie", "staff", "Bâton de vie", { might: 1 }, SK("Régénération", "heal", 4, { heal: { mag: 0.7 } })),
  M("crosse", "staff", "Crosse sacrée", { might: 2 }, SK("Lumière", "all", 4, { mult: 0.4, el: "sacre", scale: { mag: 0.3 } })),
  M("baton-druide", "staff", "Bâton de druide", {}, SK("Ronces", "all", 4, { mult: 0.35, el: "poison", stacks: 2, scale: { mag: 0.2 } })),
  M("sceptre-celeste", "staff", "Sceptre céleste", { might: 2 }, SK("Bénédiction céleste", "cleanse", 4, { heal: { mag: 0.4, res: 0.3 } })),
];

// COMPONENTS (dropped by monsters, found in the dungeon and the maps).
// rarity: commun < rare < epique < legendaire < mythique. In a recipe, a component
// sets the weapon's lowest quality (rare -> Rare, épique -> Épique, ...), adds its fx
// (might, hit, crit), and can give an element (el) or a sure passive (passive).
// zones: indexes of lib/dungeon.js ZONES (0 Catacombes, 1 Marais, 2 Forteresse, 3 Enfers, 4 Pics gelés); "all" = everywhere.
// icon: ui/comp-<icon>.png
const C = (id, name, rarity, zones, icon, fx) => ({ id, name, rarity, zones, icon, fx: fx || {} });
const COMPONENTS = [
  C("os", "Os", "commun", [0], "os", { might: 1 }),
  C("croc", "Croc", "commun", "all", "croc", { crit: 2 }),
  C("cuir", "Cuir abîmé", "commun", "all", "cuir", { hit: 2 }),
  C("ferraille", "Ferraille", "commun", "all", "metal", { might: 1 }),
  C("bois", "Bois vermoulu", "commun", [0, 1], "bois", { hit: 2 }),
  C("algue", "Algue gluante", "commun", [1], "plante", { hit: 1, crit: 1 }),
  C("soufre", "Soufre", "commun", [3], "plante", { might: 1 }),
  C("fourrure", "Fourrure", "commun", [4], "cuir", { hit: 2 }),
  C("griffe", "Griffe acérée", "rare", "all", "croc", { crit: 4 }),
  C("ecaille", "Écaille", "rare", [1, 4], "ecaille", { hit: 3, might: 1 }),
  C("lingot", "Lingot rouillé", "rare", [2], "metal", { might: 3 }),
  C("crane", "Crâne ancien", "rare", [0], "os", { might: 2, crit: 2 }),
  C("corne", "Corne", "rare", [3, 4], "croc", { might: 2, hit: 2 }),
  C("cristal-brut", "Cristal brut", "rare", [4, 2], "cristal", { hit: 4 }),
  C("plume", "Plume de harpie", "rare", "all", "cuir", { hit: 3, crit: 2 }),
  C("ess-feu", "Essence de feu", "epique", [3, 2], "essence", { might: 3, el: "feu" }),
  C("ess-glace", "Essence de glace", "epique", [4, 1], "essence", { might: 3, el: "glace" }),
  C("ess-foudre", "Essence de foudre", "epique", [1, 2], "essence", { might: 3, el: "foudre" }),
  C("ess-poison", "Essence de poison", "epique", [1, 0], "essence", { might: 3, el: "poison" }),
  C("ess-sacre", "Essence sacrée", "epique", [0, 4], "essence", { might: 3, el: "sacre" }),
  C("ess-ombre", "Essence d'ombre", "epique", [3, 0], "essence", { might: 3, el: "ombre" }),
  C("oeil-demon", "Œil de démon", "epique", [3], "oeil", { crit: 8 }),
  C("rune", "Rune ancienne", "epique", "all", "cristal", { hit: 5, passive: "pierce" }),
  C("coeur-vampire", "Cœur de vampire", "epique", [0, 3], "oeil", { might: 2, passive: "leech" }),
  C("ame-gardien", "Âme de gardien", "legendaire", "boss", "essence", { might: 6, passive: "dmg" }),
  C("ecaille-dragon", "Écaille de dragon", "legendaire", [3, 4], "ecaille", { might: 4, passive: "armor" }),
  C("plume-phenix", "Plume de phénix", "legendaire", "map", "cuir", { might: 3, el: "feu", passive: "regen" }),
  C("etoile", "Étoile déchue", "mythique", "map", "cristal", { might: 10, crit: 10, passive: "crit" }),
  C("larme", "Larme céleste", "mythique", "map", "goutte", { might: 8, hit: 10, el: "sacre", passive: "execute" }),
];
const RARITIES = ["commun", "rare", "epique", "legendaire", "mythique"];
const RARITY_NAMES = { commun: "Commun", rare: "Rare", epique: "Épique", legendaire: "Légendaire", mythique: "Mythique" };
const RARITY_COLORS = { commun: "#b8b8c8", rare: "#4fa8ff", epique: "#b067ff", legendaire: "#ffb43a", mythique: "#ff4fd8" };
// a component of this rarity makes the weapon at least of this quality (lib/rules.js QUALITIES index)
const MIN_QUALITY = { commun: 0, rare: 2, epique: 3, legendaire: 4, mythique: 5 };

// PASSIVES of épique (1), légendaire (2) and mythique (3) weapons. fx = same format as the
// awakening tree (lib/tree.js). Values grow with the quality (x1, x1.3, x1.6).
const PASSIVES = {
  dmg: { dmg: 8 }, crit: { crit: 6 }, hit: { hit: 8 }, leech: { leech: 5 }, pierce: { pierce: 12 },
  armor: { armor: 6 }, thorns: { thorns: 12 }, execute: { execute: 20 }, regen: { regen: 2 }, gold: { gold: 10 },
  dodge: { dodge: 5 }, spd: { stats: { spd: 3 } }, str: { stats: { str: 4 } }, mag: { stats: { mag: 4 } }, hp: { stats: { hp: 10 } },
};

module.exports = { MODELS, COMPONENTS, RARITIES, RARITY_NAMES, RARITY_COLORS, MIN_QUALITY, PASSIVES };
