// tree.js -- Gacha MAX: the awakening tree ("arbre d'éveil"), Path of Exile size.
// Game-specific (games/gachamax/), server side. The phone receives the whole tree
// once (side.open -> info.tree) and only draws it.
//
// The web is GENERATED (about 1500 nodes) from a fixed seed: same tree on every
// start, so the node ids stored in the saves stay valid. Change SEED or the
// generator and every save gets its points back (lib/save.js cleans the lists).
//
// Layout: 6 sectors around the center (Force, Garde, Soin, Arcane, Précision,
// Agilité). Each class starts in its sector, near the center. Around: ~230
// clusters (wheels with a notable in the middle, chains, forks, stat hubs) joined
// by paths; 24 keystones on the outer edge.
// Points: 1 per level (up to 60), +5 per awakening (gacha).
// v2 (29 nov.): the tree is the BIG part of a hero's power: stats in % (they keep up at
// level 60), stronger notables, MASTERIES (3 / 6 / 10 notables in a sector -> pick 1 of 3
// big bonuses), keystones that change the role. Every save got its points back.
// A node can be taken when it touches the unit's start or a node already taken.
//
// Node effect ("fx") — read by lib/rules.js (makeUnit perks, attackPreview, dungeon):
//   stats {str:2,...}   flat stats          pct {str:4,...}  % of the stat   hp  % max HP
//   dmg   % damage      heal  % heals       hit/crit  + hit / + crit
//   pierce % of the enemy's Déf/Rés ignored  leech  % of damage dealt healed
//   thorns % of damage taken sent back      armor  % less damage taken
//   dodge  - enemy hit                      execute % more damage under 30 % HP
//   regen  team HP healed per round         gold / mine  % gold / ore
//   element "feu"|"glace"|"foudre"|"poison"|"sacre"|"ombre"  -> damage style
//   conv "mag" (attacks use Magie vs Résistance) | "phys" (spells use Force vs Défense) | "def" (hit with Défense)
//   chain % of damage that jumps to a 2nd enemy   multi 1 = always strikes twice
//   smite 1 = healers hit at full power           alwaysHit / noCrit
const R = require("./rules");
const PS = require("../data/passives"); // the build passives (notables and keystones carry them)

const SEED = 20261128;
const SECTORS = [
  { id: "force",  name: "Force",     color: "#d8434e", angle: -90 },
  { id: "garde",  name: "Garde",     color: "#9aa3b4", angle: -30 },
  { id: "soin",   name: "Soin",      color: "#f2e48a", angle: 30 },
  { id: "arcane", name: "Arcane",    color: "#8d5ad6", angle: 90 },
  { id: "preci",  name: "Précision", color: "#4fbf6a", angle: 150 },
  { id: "agile",  name: "Agilité",   color: "#4fa8ff", angle: 210 },
];
const CLASS_SECTOR = {
  hachier: "force", lancier: "force", wyverne: "force",
  armure: "garde", cavalier: "garde",
  soigneur: "soin",
  mage: "arcane", chaman: "arcane",
  archer: "preci", epeiste: "preci",
  voleur: "agile", pegase: "agile",
  dechue: "arcane", // gacha only (Séraphine déchue)
};
const ELEMENTS = {
  feu: { name: "Feu", color: "#ff7a2f", text: "brûlure 3 tours (20 % du coup + Magie/4 par tour), frappe la Résistance" },
  glace: { name: "Glace", color: "#7fe0ff", text: "peut geler (tour sauté), sinon ralentit (-15 précision) ; chaque perso Glace fait viser les ennemis 5 de moins" },
  foudre: { name: "Foudre", color: "#ffe14a", text: "choc (+15 % dégâts subis) et un éclair rebondit sur un 2e ennemi (35 %)" },
  poison: { name: "Poison", color: "#8de04f", text: "frappe la Défense et en ignore la moitié ; jusqu'à 5 doses qui blessent chaque tour" },
  sacre: { name: "Sacré", color: "#fff3b0", text: "+30 % dégâts contre les boss" },
  ombre: { name: "Ombre", color: "#b06bff", text: "vole 8 % des dégâts en PV et maudit (la cible fait -15 % de dégâts)" },
};

// ---------- what the nodes give ----------
// small nodes (picked at random in the sector's list)
const SMALL = {
  force:  [{ pct: { str: 3 } }, { hp: 3 }, { pct: { str: 3 } }, { dmg: 3 }],
  garde:  [{ pct: { def: 4 } }, { pct: { res: 4 } }, { hp: 4 }, { armor: 2 }],
  soin:   [{ pct: { mag: 3 } }, { pct: { res: 3 } }, { heal: 5 }, { pct: { lck: 4 } }],
  arcane: [{ pct: { mag: 3 } }, { pct: { skl: 3 } }, { dmg: 3 }, { pct: { mag: 3 } }],
  preci:  [{ pct: { skl: 3 } }, { pct: { lck: 4 } }, { hit: 4 }, { crit: 2 }],
  agile:  [{ pct: { spd: 3 } }, { pct: { lck: 3 } }, { pct: { spd: 3 } }, { dodge: 2 }],
};
// "major" stat nodes (middle of the stat hubs)
const MAJOR = {
  force: { name: "Puissance", fx: { pct: { str: 10 } } }, garde: { name: "Carapace", fx: { pct: { def: 12, res: 6 } } },
  soin: { name: "Ferveur", fx: { pct: { mag: 8, res: 8 } } }, arcane: { name: "Érudition", fx: { pct: { mag: 10 } } },
  preci: { name: "Adresse", fx: { pct: { skl: 10, lck: 5 } } }, agile: { name: "Célérité", fx: { pct: { spd: 10 } } },
};
// notables: [effect, three names]
const NOTABLE = {
  force: [
    [{ dmg: 8 }, ["Brute", "Poigne de fer", "Bras de titan"]],
    [{ stats: { str: 4 } }, ["Muscles d'acier", "Force du taureau", "Colère sourde"]],
    [{ stats: { hp: 10 } }, ["Colosse", "Peau épaisse", "Cœur de géant"]],
    [{ dmg: 5, stats: { str: 2 } }, ["Coup de bélier", "Charge brutale", "Fracas"]],
    [{ crit: 5, dmg: 4 }, ["Coup sauvage", "Rage du loup", "Mâchoire"]],
    [{ pierce: 10 }, ["Fend-bouclier", "Casse-os", "Brèche"]],
    [{ stats: { str: 3, def: 2 } }, ["Vétéran", "Gladiateur", "Mercenaire"]],
    [{ hp: 8 }, ["Endurance", "Sang chaud", "Tenace"]],
    [{ leech: 3 }, ["Goût du sang", "Carnage", "Boucher"]],
    [{ gold: 10 }, ["Pillard", "Butin de guerre", "Rançon"]],
    [{ dmg: 6, hit: 3 }, ["Bûcheron", "Abatteur", "Tranche-tout"]],
    [{ stats: { str: 3, hp: 5 } }, ["Barbare", "Fils des monts", "Ours"]],
  ],
  garde: [
    [{ stats: { def: 5 } }, ["Rempart", "Muraille", "Bouclier levé"]],
    [{ stats: { res: 5 } }, ["Égide", "Voile protecteur", "Anti-magie"]],
    [{ armor: 6 }, ["Cuirasse", "Plaques lourdes", "Forteresse"]],
    [{ hp: 10 }, ["Inébranlable", "Roc", "Pilier"]],
    [{ thorns: 10 }, ["Hérisson", "Pointes", "Ronces de fer"]],
    [{ stats: { def: 3, res: 3 } }, ["Gardien", "Sentinelle", "Veilleur"]],
    [{ stats: { hp: 8, def: 2 } }, ["Garde royale", "Chevalier", "Templier"]],
    [{ dodge: 4 }, ["Parade", "Contre", "Bouclier réflexe"]],
    [{ armor: 4, hp: 4 }, ["Bastion", "Donjon", "Tour"]],
    [{ thorns: 6, stats: { def: 2 } }, ["Châtiment du mur", "Riposte", "Retour"]],
  ],
  soin: [
    [{ heal: 12 }, ["Main bénie", "Mains douces", "Baume"]],
    [{ stats: { mag: 4 } }, ["Prière", "Litanie", "Psaume"]],
    [{ stats: { res: 4 } }, ["Foi", "Dévotion", "Serment"]],
    [{ regen: 2 }, ["Source de vie", "Renouveau", "Printemps"]],
    [{ heal: 8, stats: { lck: 2 } }, ["Miracle", "Grâce", "Bénédiction"]],
    [{ stats: { mag: 2, res: 2 } }, ["Pèlerin", "Moine", "Ermite"]],
    [{ hp: 6 }, ["Vigueur", "Souffle", "Vitalité"]],
    [{ stats: { lck: 5 } }, ["Bonne étoile", "Présage", "Augure"]],
    [{ heal: 6, regen: 1 }, ["Sanctuaire", "Oasis", "Havre"]],
    [{ armor: 3, heal: 5 }, ["Protection divine", "Halo", "Ange gardien"]],
  ],
  arcane: [
    [{ dmg: 8 }, ["Malédiction", "Maléfice", "Sort noir"]],
    [{ stats: { mag: 5 } }, ["Savoir interdit", "Grimoire", "Arcanes"]],
    [{ stats: { skl: 4 } }, ["Concentration", "Focalisation", "Méditation"]],
    [{ hit: 6 }, ["Rune de visée", "Sceau", "Glyphe"]],
    [{ pierce: 8 }, ["Dissolution", "Brise-sort", "Annulation"]],
    [{ stats: { mag: 3, skl: 2 } }, ["Sorcier", "Thaumaturge", "Mage noir"]],
    [{ crit: 4 }, ["Étincelle", "Éclat", "Surtension"]],
    [{ dmg: 5, hit: 3 }, ["Canalisation", "Flux", "Courant"]],
    [{ dmg: 6, stats: { mag: 2 } }, ["Puissance occulte", "Abysse", "Néant"]],
    [{ leech: 3, stats: { mag: 2 } }, ["Siphon", "Drain", "Sangsue"]],
  ],
  preci: [
    [{ hit: 8 }, ["Œil de faucon", "Visée", "Tireur"]],
    [{ crit: 6 }, ["Coup fatal", "Point faible", "Faille"]],
    [{ stats: { skl: 5 } }, ["Maître d'armes", "Technique", "Discipline"]],
    [{ stats: { lck: 5 } }, ["Chance insolente", "Trèfle", "Fortune"]],
    [{ execute: 15 }, ["Achèvement", "Coup de grâce", "Prédateur"]],
    [{ crit: 4, hit: 4 }, ["Duelliste", "Escrimeur", "Fine lame"]],
    [{ dmg: 6 }, ["Perforant", "Pointe", "Flèche lourde"]],
    [{ pierce: 6, hit: 3 }, ["Perce-armure", "Aiguille", "Dard"]],
    [{ crit: 3, stats: { skl: 2 } }, ["Chasseur", "Pisteur", "Traqueur"]],
    [{ execute: 10, crit: 2 }, ["Bourreau", "Exécution", "Faucheur"]],
  ],
  agile: [
    [{ stats: { spd: 4 } }, ["Esquive", "Pas léger", "Vent"]],
    [{ dodge: 5 }, ["Insaisissable", "Ombre fuyante", "Feinte"]],
    [{ stats: { lck: 4 } }, ["Filou", "Tricheur", "Joueur"]],
    [{ mine: 12 }, ["Filon", "Mineur né", "Pioche d'or"]],
    [{ gold: 12 }, ["Main leste", "Pickpocket", "Bourse pleine"]],
    [{ stats: { spd: 2, lck: 2 } }, ["Acrobate", "Funambule", "Saltimbanque"]],
    [{ dodge: 3, stats: { spd: 2 } }, ["Danseur", "Virevolte", "Tourbillon"]],
    [{ crit: 4 }, ["Coup en traître", "Dans le dos", "Surprise"]],
    [{ stats: { spd: 3 }, hit: 3 }, ["Éclaireur", "Coureur", "Messager"]],
    [{ mine: 8, gold: 6 }, ["Prospecteur", "Orpailleur", "Contrebandier"]],
  ],
};
// notables that CHANGE THE DAMAGE STYLE (placed a few steps from each start)
const STYLE = {
  force:  [["Magie brute", { conv: "phys", dmg: 5 }], ["Lame d'ombre", { element: "ombre" }], ["Coups de tonnerre", { element: "foudre" }]],
  garde:  [["Armure de givre", { element: "glace", armor: 4 }], ["Marteau-bouclier", { conv: "def" }], ["Bouclier sacré", { element: "sacre", stats: { res: 2 } }]],
  soin:   [["Lumière divine", { element: "sacre" }], ["Bâton de combat", { smite: 1 }], ["Flamme purifiante", { element: "feu", heal: 5 }]],
  arcane: [["Infusion de feu", { element: "feu" }], ["Infusion de givre", { element: "glace" }], ["Arme ensorcelée", { conv: "mag" }]],
  preci:  [["Flèches empoisonnées", { element: "poison" }], ["Pointes de foudre", { element: "foudre" }], ["Traits enflammés", { element: "feu", hit: 3 }]],
  agile:  [["Lames empoisonnées", { element: "poison" }], ["Double frappe", { multi: 1, dmg: -30 }], ["Pas de l'ombre", { element: "ombre", dodge: 3 }]],
};
// keystones (outer edge): strong, with a drawback
// v2: much stronger, with a real price; some change what the hero is FOR (role)
const KEYSTONE = {
  force:  [["Fureur", { dmg: 70, hit: -20 }], ["Brise-armure", { pierce: 70 }], ["Soif de sang", { leech: 25, hp: -25 }], ["Berserk", { dmg: 100, armor: -40 }]],
  garde:  [["Rempart vivant", { hp: 60, armor: 20, dmg: -35 }], ["Épines", { thorns: 90 }], ["Bastion", { armor: 40, dmg: -25 }], ["Marteau de fer", { conv: "def", dmg: 30 }]],
  soin:   [["Lumière sacrée", { heal: 90, dmg: -40 }], ["Prêtre de guerre", { smite: 1, element: "sacre", dmg: 40, heal: -50 }], ["Martyr", { regen: 10, hp: -20 }], ["Jugement", { element: "sacre", dmg: 45 }]],
  arcane: [["Canon de verre", { dmg: 90, hp: -50 }], ["Pyromancie", { element: "feu", dmg: 35 }], ["Cœur de givre", { element: "glace", armor: 20 }], ["Foudre en chaîne", { element: "foudre", chain: 80 }]],
  preci:  [["Exécuteur", { crit: 40, pct: { def: -30, res: -30 } }], ["Coup de grâce", { execute: 180 }], ["Tir parfait", { alwaysHit: 1, noCrit: 1, dmg: 45 }], ["Venin mortel", { element: "poison", pierce: 40 }]],
  agile:  [["Tempête", { pct: { spd: 40 }, hp: -25 }], ["Rafale", { multi: 1, dmg: -15 }], ["Danse des ombres", { dodge: 40, element: "ombre" }], ["Main d'or", { gold: 80, mine: 60, dmg: -15 }]],
};
// MASTERIES (like PoE2): taking 3, 6 and 10 notables (keystones count) in a sector opens a
// tier there; the hero picks ONE of its 3 bonuses (rec.masteries = { "force-1": 0..2 }).
const MASTERY_AT = [3, 6, 10];
const MASTERY = {
  force:  [[{ pct: { str: 15 } }, { hp: 12 }, { dmg: 12 }], [{ dmg: 20, hit: 6 }, { leech: 8 }, { pierce: 20 }], [{ dmg: 40, armor: -10 }, { execute: 50 }, { crit: 15, dmg: 15 }]],
  garde:  [[{ pct: { def: 18 } }, { pct: { res: 18 } }, { hp: 15 }], [{ armor: 12 }, { thorns: 30 }, { dodge: 8 }], [{ armor: 22, hp: 20 }, { thorns: 50, pct: { def: 15 } }, { hp: 40, dmg: -10 }]],
  soin:   [[{ pct: { mag: 15 } }, { heal: 25 }, { pct: { res: 15 } }], [{ regen: 4 }, { heal: 30, hp: 10 }, { pct: { lck: 20 } }], [{ heal: 60 }, { regen: 8, armor: 10 }, { smite: 1, dmg: 30 }]],
  arcane: [[{ pct: { mag: 15 } }, { dmg: 12 }, { pct: { skl: 15 } }], [{ pierce: 20 }, { crit: 10, dmg: 10 }, { chain: 30 }], [{ dmg: 45, hp: -10 }, { pierce: 45 }, { crit: 18, pct: { mag: 15 } }]],
  preci:  [[{ pct: { skl: 15 } }, { crit: 8 }, { hit: 12 }], [{ execute: 30 }, { crit: 12 }, { pct: { lck: 20 } }], [{ crit: 25, dmg: 12 }, { execute: 80 }, { alwaysHit: 1, dmg: 25 }]],
  agile:  [[{ pct: { spd: 15 } }, { dodge: 6 }, { pct: { lck: 15 } }], [{ dodge: 12 }, { pct: { spd: 20 } }, { gold: 30, mine: 25 }], [{ multi: 1, dmg: -10 }, { dodge: 22, pct: { spd: 12 } }, { crit: 15, pct: { spd: 15 } }]],
};
const MASTERY_NAMES = { force: "Maîtrise de la Force", garde: "Maîtrise de la Garde", soin: "Maîtrise du Soin", arcane: "Maîtrise des Arcanes", preci: "Maîtrise de la Précision", agile: "Maîtrise de l'Agilité" };
// notables taken per sector -> which mastery tiers are open
function masteryOpen(taken) {
  const cnt = {};
  (taken || []).forEach((id) => { const n = byId[id]; if (n && (n.kind === "notable" || n.kind === "keystone") && !n.socket) cnt[n.sector] = (cnt[n.sector] || 0) + 1; });
  const open = [];
  Object.keys(MASTERY).forEach((sec) => MASTERY_AT.forEach((need, t) => { if ((cnt[sec] || 0) >= need) open.push(sec + "-" + t); }));
  return { cnt, open };
}
// the effects of the chosen masteries that are still open
function masteryFx(taken, chosen) {
  const { open } = masteryOpen(taken);
  return Object.entries(chosen || {}).filter(([key, i]) => open.includes(key)).map(([key, i]) => { const [sec, t] = key.split("-"); const fx = (MASTERY[sec] || [])[+t]; return fx && fx[i] ? fx[i] : null; }).filter(Boolean);
}

// ---------- build families of each sector (data/passives.js) ----------
const SECTOR_FAMILIES = {
  force: ["sang", "berserk", "charges"], garde: ["epines", "barriere", "gel"], soin: ["sacre", "barriere", "invoc"],
  arcane: ["feu", "gel", "chaine", "ombre", "invoc", "poison"], preci: ["crit", "poison", "sang", "chaine"], agile: ["vitesse", "ombre", "charges", "crit"],
};
const FAMILY_KEYS = {
  force: ["sang-key", "be-key", "chg-key"], garde: ["ep-key", "ba-key"], soin: ["sa-key"],
  arcane: ["feu-key", "gel-key", "ch-key", "in-key"], preci: ["crit-key", "poi-key"], agile: ["vi-key", "om-key"],
};

// ---------- weapon masteries: only a unit holding that weapon can take them ----------
// weapon groups = the forge types (a dagger counts as a sword, dark magic as a tome)
const WEAPON_NAMES = { sword: "Épée", lance: "Lance", axe: "Hache", bow: "Arc", tome: "Grimoire", staff: "Bâton" };
const SECTOR_WEAPONS = { force: ["axe", "lance", "sword"], garde: ["lance", "sword", "axe"], soin: ["staff"], arcane: ["tome"], preci: ["bow", "sword"], agile: ["sword", "bow", "lance"] };
const WEAPON_NOTABLE = {
  sword: [["Maîtrise de l'épée", { dmg: 12, crit: 4 }], ["Lame affûtée", { crit: 8 }], ["Escrime", { hit: 8, stats: { spd: 2 } }]],
  lance: [["Maîtrise de la lance", { dmg: 12, hit: 4 }], ["Phalange", { armor: 6, stats: { def: 2 } }], ["Pointe perçante", { pierce: 15 }]],
  axe:   [["Maîtrise de la hache", { dmg: 15, hit: -3 }], ["Hache sanglante", { leech: 4, dmg: 5 }], ["Tranchant lourd", { crit: 6, stats: { str: 2 } }]],
  bow:   [["Maîtrise de l'arc", { dmg: 12, hit: 6 }], ["Œil perçant", { crit: 8 }], ["Flèches lourdes", { pierce: 12, dmg: 5 }]],
  tome:  [["Maîtrise des grimoires", { dmg: 12, stats: { mag: 2 } }], ["Incantation rapide", { hit: 6, crit: 4 }], ["Savoir ancien", { pierce: 10, stats: { mag: 2 } }]],
  staff: [["Maîtrise du bâton", { heal: 15 }], ["Bâton de vie", { regen: 2, heal: 5 }], ["Bâton sacré", { stats: { mag: 3, res: 2 } }]],
};
// style notables that name a weapon are reserved to it too
const STYLE_WEAPON = { "Flèches empoisonnées": "bow", "Traits enflammés": "bow", "Lames empoisonnées": "sword", "Bâton de combat": "staff" };
const weaponOf = (cls) => { const info = R.classInfo(cls); return info ? R.forgeTypeOf(info.weapon) : null; };
const allowed = (cls, n) => !n.weapon || n.weapon === weaponOf(cls);

// ---------- readable text ----------
const PCT = { dmg: "dégâts", heal: "soins", hp: "PV max", mine: "minage", gold: "or gagné", pierce: "Déf/Rés ennemie ignorée", leech: "vol de vie", thorns: "dégâts renvoyés", armor: "dégâts subis en moins", execute: "dégâts sous 30 % PV", chain: "rebond sur un 2e ennemi" };
const sign = (v) => (v > 0 ? "+" : "") + v;
function fxText(fx) {
  const out = [];
  if (fx.element) out.push(`Style ${ELEMENTS[fx.element].name} : ${ELEMENTS[fx.element].text}`);
  if (fx.conv === "mag") out.push("Tes attaques deviennent magiques (Magie contre Résistance)");
  if (fx.conv === "phys") out.push("Ta magie devient physique (Force contre Défense)");
  if (fx.conv === "def") out.push("Tu frappes avec ta Défense au lieu de la Force");
  if (fx.smite) out.push("Les soigneurs frappent à pleine puissance quand personne n'est blessé");
  if (fx.multi) out.push("Frappe toujours deux fois");
  if (fx.alwaysHit) out.push("Touche toujours");
  if (fx.noCrit) out.push("Ne fait jamais de critique");
  Object.entries(fx.stats || {}).forEach(([k, v]) => out.push(`${sign(v)} ${R.STAT_NAMES[k]}`));
  Object.entries(fx.pct || {}).forEach(([k, v]) => out.push(`${sign(v)} % ${R.STAT_NAMES[k]}`));
  Object.keys(PCT).forEach((k) => { if (fx[k]) out.push(`${sign(fx[k])} % ${PCT[k]}`); });
  if (fx.hit) out.push(`${sign(fx.hit)} précision`);
  if (fx.crit) out.push(`${sign(fx.crit)} critique`);
  if (fx.dodge) out.push(`${sign(fx.dodge)} esquive`);
  if (fx.regen) out.push(`${sign(fx.regen)} PV d'équipe par tour`);
  // build passives: their own text (power above 1 shown as "x1,3")
  [].concat(fx.passive || []).forEach((id) => { const p = PS.BY_ID[id]; if (p) out.push(`${p.name}${fx.pk && fx.pk > 1.05 ? " (×" + String(Math.round(fx.pk * 10) / 10).replace(".", ",") + ")" : ""} : ${p.text}`); });
  return out.join(", ");
}

// ---------- generator ----------
const NODES = [];
const byId = {};
let seq = 0;
function add(n) { n.id = n.id || "n" + (seq++).toString(36); n.links = []; NODES.push(n); byId[n.id] = n; return n; }
function link(a, b) { if (a === b || byId[a].links.includes(b)) return; byId[a].links.push(b); byId[b].links.push(a); }
const deg = (rad) => rad * 180 / Math.PI;
const polar = (angle, r) => ({ x: Math.round(r * Math.cos(angle * Math.PI / 180)), y: Math.round(r * Math.sin(angle * Math.PI / 180)) });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function sectorAt(x, y) {
  let a = deg(Math.atan2(y, x)); // -180..180
  let best = 0, bd = 999;
  SECTORS.forEach((s, i) => { const d = Math.abs(((a - s.angle + 540) % 360) - 180); if (d < bd) { bd = d; best = i; } });
  return SECTORS[best].id;
}
// v2: notables hit much harder: flat stats become % (x3), the other numbers x1,4
function boostNotable(fx) {
  const out = {};
  Object.entries(fx).forEach(([k, v]) => {
    if (k === "stats") { out.pct = Object.assign({}, out.pct); Object.entries(v).forEach(([s, n]) => { out.pct[s] = (out.pct[s] || 0) + n * 3; }); }
    else if (typeof v === "number" && !["multi", "smite", "alwaysHit", "noCrit"].includes(k)) out[k] = Math.round(v * 1.4);
    else out[k] = v;
  });
  return out;
}
// bigger values far from the center
function scaled(fx, r) {
  const k = 1 + Math.max(0, r - 300) / 1200 * 0.8;
  const out = {};
  Object.entries(fx).forEach(([key, v]) => {
    if (key === "stats" || key === "pct") { out[key] = {}; Object.entries(v).forEach(([s, n]) => { out[key][s] = Math.round(n * (n > 0 ? k : 1)); }); }
    else if (typeof v === "number" && !["multi", "smite", "alwaysHit", "noCrit"].includes(key)) out[key] = v > 0 ? Math.round(v * k) : v;
    else out[key] = v;
  });
  return out;
}

(function build() {
  const r = R.rng(SEED);
  const rand = () => r();
  // 1. class starts (hexagon around the center)
  const clusters = [];
  SECTORS.forEach((s) => {
    const p = polar(s.angle, 170);
    const n = add(Object.assign({ id: s.id + "-start", kind: "start", sector: s.id, name: "Départ : " + s.name, fx: {} }, p));
    clusters.push({ x: p.x, y: p.y, nodes: [n.id], start: true });
  });
  // 2. cluster centers: random points kept apart (Poisson disk), inside the ring 330..1550
  const centers = [];
  for (let tries = 0; tries < 30000 && centers.length < 400; tries++) {
    const a = rand() * 360, rr = Math.sqrt(330 * 330 + rand() * (1550 * 1550 - 330 * 330));
    const p = polar(a, rr);
    if (centers.some((c) => dist(c, p) < 166)) continue;
    centers.push(p);
  }
  // 3. one shape per cluster
  const smallFx = (sec, rr) => scaled(SMALL[sec][Math.floor(rand() * SMALL[sec].length)], rr);
  const notableUse = {};
  function notable(sec, rr) {
    const list = NOTABLE[sec];
    notableUse[sec] = (notableUse[sec] || 0) + 1;
    const i = notableUse[sec] - 1;
    const [fx, names] = list[i % list.length];
    const round = Math.floor(i / list.length);
    const name = names[round % 3] + (round >= 3 ? " " + ["II", "III", "IV", "V"][Math.min(3, round - 3)] : "");
    return { kind: "notable", name, fx: scaled(boostNotable(fx), rr) };
  }
  centers.forEach((c) => {
    const sec = sectorAt(c.x, c.y), rr = Math.hypot(c.x, c.y), ids = [];
    const mk = (o, p) => { const n = add(Object.assign({ sector: sec }, o, p)); ids.push(n.id); return n; };
    const sm = (p) => mk({ kind: "small", name: SECTORS.find((s) => s.id === sec).name, fx: smallFx(sec, rr) }, p);
    const t = rand(), rot = rand() * 360;
    if (t < 0.42) { // wheel: notable in the middle, a ring of small nodes
      const mid = mk(notable(sec, rr), c);
      const k = 5 + Math.floor(rand() * 3), ring = [];
      for (let i = 0; i < k; i++) ring.push(sm({ x: Math.round(c.x + 58 * Math.cos((rot + i * 360 / k) * Math.PI / 180)), y: Math.round(c.y + 58 * Math.sin((rot + i * 360 / k) * Math.PI / 180)) }));
      for (let i = 0; i < k - 1; i++) link(ring[i].id, ring[i + 1].id); // open ring
      link(ring[0].id, mid.id); link(ring[k - 1].id, mid.id);
    } else if (t < 0.66) { // chain ending on a notable
      const k = 4 + Math.floor(rand() * 2); let prev = null;
      for (let i = 0; i < k; i++) {
        const off = (i - (k - 1) / 2) * 34;
        const p = { x: Math.round(c.x + off * Math.cos(rot * Math.PI / 180)), y: Math.round(c.y + off * Math.sin(rot * Math.PI / 180)) };
        const n = i === k - 1 ? mk(notable(sec, rr), p) : sm(p);
        if (prev) link(prev.id, n.id); prev = n;
      }
    } else if (t < 0.82) { // fork: one entry, two branches, two notables
      const base = sm(c), dir = rot * Math.PI / 180;
      [-1, 1].forEach((side) => {
        const a1 = dir + side * 0.55;
        const s1 = sm({ x: Math.round(c.x + 42 * Math.cos(a1)), y: Math.round(c.y + 42 * Math.sin(a1)) });
        const no = mk(notable(sec, rr), { x: Math.round(c.x + 86 * Math.cos(a1)), y: Math.round(c.y + 86 * Math.sin(a1)) });
        link(base.id, s1.id); link(s1.id, no.id);
      });
    } else { // stat hub: big stat node in the middle of a triangle
      const mid = mk({ kind: "major", name: MAJOR[sec].name, fx: scaled(MAJOR[sec].fx, rr) }, c);
      const tri = [0, 1, 2].map((i) => sm({ x: Math.round(c.x + 50 * Math.cos((rot + i * 120) * Math.PI / 180)), y: Math.round(c.y + 50 * Math.sin((rot + i * 120) * Math.PI / 180)) }));
      tri.forEach((n, i) => { link(n.id, mid.id); link(n.id, tri[(i + 1) % 3].id); });
    }
    clusters.push({ x: c.x, y: c.y, nodes: ids, sector: sec });
  });
  // 5. join the clusters: relative neighbourhood graph of their centers (always connected)
  const C = clusters;
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
    const dij = dist(C[i], C[j]);
    if (dij > 420) continue;
    let blocked = false;
    for (let k = 0; k < C.length && !blocked; k++) if (k !== i && k !== j && Math.max(dist(C[i], C[k]), dist(C[j], C[k])) < dij) blocked = true;
    if (blocked) continue;
    // closest pair of nodes between the two clusters (notables are not used as doors)
    let best = null;
    C[i].nodes.forEach((a) => C[j].nodes.forEach((b) => {
      const A = byId[a], B = byId[b];
      if ((A.kind === "notable" && C[i].nodes.length > 1) || (B.kind === "notable" && C[j].nodes.length > 1)) return;
      const d = dist(A, B); if (!best || d < best.d) best = { a, b, d };
    }));
    if (!best) continue;
    // path nodes every ~80 px
    const steps = Math.max(0, Math.round(best.d / 80) - 1);
    let prev = best.a;
    for (let s = 1; s <= steps; s++) {
      const A = byId[best.a], B = byId[best.b];
      const p = { x: Math.round(A.x + (B.x - A.x) * s / (steps + 1)), y: Math.round(A.y + (B.y - A.y) * s / (steps + 1)) };
      const sec = sectorAt(p.x, p.y);
      const n = add(Object.assign({ kind: "small", sector: sec, name: SECTORS.find((x) => x.id === sec).name, fx: smallFx(sec, Math.hypot(p.x, p.y)) }, p));
      link(prev, n.id); prev = n.id;
    }
    link(prev, best.b);
  }
  // 5b. style notables: in each sector, the notables 6, 9 and 12 steps away from its start
  SECTORS.forEach((s) => {
    const st = s.id + "-start", d = { [st]: 0 }, q = [st];
    while (q.length) { const id = q.shift(); byId[id].links.forEach((l) => { if (d[l] == null) { d[l] = d[id] + 1; q.push(l); } }); }
    const cand = NODES.filter((n) => n.kind === "notable" && n.sector === s.id && d[n.id] != null);
    const want = [6, 9, 12];
    STYLE[s.id].forEach(([name, fx], i) => {
      cand.sort((a, b) => Math.abs(d[a.id] - want[i]) - Math.abs(d[b.id] - want[i]));
      const n = cand.find((x) => !x.style);
      if (n) { n.name = name; n.fx = fx; n.style = true; }
    });
  });
  // 5c. weapon masteries: one notable in three (not the style ones) in each sector
  SECTORS.forEach((s) => {
    const list = NODES.filter((n) => n.kind === "notable" && n.sector === s.id && !n.style);
    const used = {};
    list.forEach((n, i) => {
      if (i % 3 !== 1) return;
      const w = SECTOR_WEAPONS[s.id][Math.floor(i / 3) % SECTOR_WEAPONS[s.id].length];
      used[w] = (used[w] || 0) + 1;
      const k = used[w] - 1, defs = WEAPON_NOTABLE[w];
      const [name, fx] = defs[k % defs.length];
      const round = Math.floor(k / defs.length);
      n.name = name + (round ? " " + ["II", "III", "IV", "V", "VI", "VII"][Math.min(5, round - 1)] : "");
      n.fx = scaled(boostNotable(fx), Math.hypot(n.x, n.y)); n.weapon = w;
    });
    NODES.filter((n) => n.style && STYLE_WEAPON[n.name]).forEach((n) => { n.weapon = STYLE_WEAPON[n.name]; });
  });
  // 6. keystones: 4 per sector on the outer edge, each joined to the closest node
  SECTORS.forEach((s) => KEYSTONE[s.id].forEach(([name, fx], i) => {
    const p = polar(s.angle + (i - 1.5) * 12, 1680);
    const near = NODES.filter((n) => n.kind === "small").sort((a, b) => dist(a, p) - dist(b, p))[0];
    const k = add(Object.assign({ kind: "keystone", sector: s.id, name, fx }, p));
    const mid = add(Object.assign({ kind: "small", sector: s.id, name: s.name, fx: smallFx(s.id, 1500) }, { x: Math.round((near.x + p.x) / 2), y: Math.round((near.y + p.y) / 2) }));
    link(near.id, mid.id); link(mid.id, k.id);
  }));
  // 7. BUILD PASSIVES (data/passives.js): the plain notables of a sector carry the passives of
  //    its families (the same passive appears several times: taking it again makes it stronger);
  //    one keystone per family on the outer edge. Added after the rest: the old node ids do not move.
  SECTORS.forEach((s) => {
    const pool = PS.LIST.filter((p) => p.src.includes("t") && SECTOR_FAMILIES[s.id].includes(p.fam[0]));
    const list = NODES.filter((n) => n.kind === "notable" && n.sector === s.id && !n.style && !n.weapon).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    list.forEach((n, i) => {
      if (!pool.length) return;
      const p = pool[i % pool.length], round = Math.floor(i / pool.length);
      const pk = Math.round(1.3 * (1 + Math.max(0, Math.hypot(n.x, n.y) - 300) / 1200 * 0.6) * 10) / 10; // v2: x1,3
      n.name = p.name + (round ? " " + ["II", "III", "IV", "V", "VI", "VII", "VIII"][Math.min(6, round - 1)] : "");
      n.fx = Object.assign({}, n.fx, { passive: p.id, pk }); n.fam = p.fam[0];
    });
  });
  Object.entries(FAMILY_KEYS).forEach(([sec, keys]) => {
    const s = SECTORS.find((x) => x.id === sec);
    keys.forEach((id, j) => {
      const p = PS.BY_ID[id];
      const pos = polar(s.angle + (j - (keys.length - 1) / 2) * 11, 1830);
      const near = NODES.filter((n) => n.kind === "small").sort((a, b) => dist(a, pos) - dist(b, pos))[0];
      const k = add(Object.assign({ id: "key-" + id, kind: "keystone", sector: sec, name: p.name, fx: { passive: id }, fam: p.fam[0] }, pos));
      const mid = add(Object.assign({ id: "key-" + id + "-path", kind: "small", sector: sec, name: s.name, fx: smallFx(sec, 1600) }, { x: Math.round((near.x + pos.x) / 2), y: Math.round((near.y + pos.y) / 2) }));
      link(near.id, mid.id); link(mid.id, k.id);
    });
  });
  // 8. ATTRIBUTE NODES (as in PoE2): 1 small node in 4 gives +5 in the stat the player
  //    picks when taking it (+10 PV for PV). Chosen per hero: rec.attrs = { nodeId: "str" }.
  const hash = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; };
  NODES.forEach((n) => { if (n.kind === "small" && !n.weapon && hash(n.id) % 4 === 0 && Math.hypot(n.x, n.y) > 250) { n.attr = true; n.fx = {}; } });
  // 9. JEWEL SOCKETS (as in PoE): 3 per sector, beside notables; a jewel (lib/armor.js)
  //    set in a taken socket gives its passives. rec.jewels = { socketId: jewelId }.
  SECTORS.forEach((s) => {
    const list = NODES.filter((n) => n.kind === "notable" && n.sector === s.id && !n.style && !n.weapon).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    [0.3, 0.55, 0.8].forEach((f, j) => {
      const host = list[Math.floor(f * (list.length - 1))];
      if (!host) return;
      const d = Math.hypot(host.x, host.y) || 1, a = Math.atan2(host.y, host.x) + (j % 2 ? 0.05 : -0.05);
      const sock = add({ id: "jw-" + s.id + "-" + j, kind: "notable", sector: s.id, name: "Joyau", socket: true, fx: {}, x: Math.round(Math.cos(a) * (d + 95)), y: Math.round(Math.sin(a) * (d + 95)) });
      link(host.id, sock.id);
    });
  });
  NODES.forEach((n) => { n.text = (n.weapon ? WEAPON_NAMES[n.weapon] + " seulement : " : "") + fxText(n.fx); n.icon = iconOf(n); });
  NODES.forEach((n) => {
    if (n.attr) n.text = "+8 dans la stat de ton choix (ou +15 PV), choisie en le prenant";
    if (n.socket) { n.text = "Emplacement de joyau : insère un joyau (butin des cartes et des gardiens) pour gagner ses passifs."; n.icon = "jewel.png"; }
  });
})();
// picture shown in the node (games/gachamax/ui/)
function iconOf(n) {
  if (n.kind === "start") return "tree-start.png";
  if (n.kind === "small") return "";
  const fx = n.fx;
  if (n.weapon) return "weapon-" + n.weapon + "-argent.png";
  if (fx.element) return "el-" + fx.element + ".png";
  if (fx.conv === "mag") return "st-mag.png";
  if (fx.conv) return "st-def.png";
  if (fx.multi || fx.crit || fx.execute || fx.dmg > 0) return fx.dmg > 0 && !fx.crit && !fx.multi && !fx.execute ? "st-str.png" : "st-crit.png";
  if (fx.heal || fx.regen || fx.hp || fx.leech) return "st-hp.png";
  if (fx.armor || fx.thorns) return "st-def.png";
  if (fx.dodge) return "st-spd.png";
  if (fx.hit || fx.pierce) return "st-skl.png";
  if (fx.gold) return "icon-or.png";
  if (fx.mine) return "icon-mine.png";
  const all = Object.assign({}, fx.stats, fx.pct);
  const st = Object.keys(all).sort((a, b) => all[b] - all[a])[0];
  return st ? "st-" + st + ".png" : "st-crit.png";
}

// ---------- rules ----------
const sectorOf = (cls) => CLASS_SECTOR[R.familyOf(cls)] || "force";
const startOf = (cls) => sectorOf(cls) + "-start";
// 1 point per level (a promoted hero keeps its first 20), +5 per awakening
function points(unit) {
  // 1 point per level (a promoted hero keeps his level: 21 -> 60), +5 per awakening
  return (unit.level || 1) + 5 * (unit.awaken || 0);
}
function canTake(cls, taken, id) {
  const n = byId[id];
  if (!n || n.kind === "start" || taken.includes(id) || !allowed(cls, n)) return false;
  const start = startOf(cls);
  return n.links.some((l) => l === start || taken.includes(l));
}
// shortest list of nodes to take to reach `id` (like PoE: click far away, the path is taken)
// free: node ids that need no link (radius jewel "Fil d'espoir", lib/armor.js)
function pathTo(cls, taken, id, free) {
  const n = byId[id];
  if (!n || n.kind === "start" || taken.includes(id) || !allowed(cls, n)) return null;
  if (free && free.has(id)) return [id];
  const owned = new Set(taken.concat([startOf(cls)]));
  // search from the target back toward what the unit owns; other classes' starts are walls
  const next = { [id]: null }, q = [id];
  while (q.length) {
    const cur = q.shift();
    for (const l of byId[cur].links) {
      if (l in next) continue;
      if (owned.has(l)) { const out = []; let x = cur; while (x) { out.push(x); x = next[x]; } return out; } // owned side first
      if (byId[l].kind === "start" || !allowed(cls, byId[l])) continue; // other weapons' nodes are walls
      next[l] = cur; q.push(l);
    }
  }
  return null;
}
// keep only nodes that form a path from the start (old save, changed tree...)
function clean(cls, taken, free) {
  const want = new Set((taken || []).filter((id) => byId[id] && byId[id].kind !== "start" && allowed(cls, byId[id])));
  const out = [], seen = new Set([startOf(cls)]), queue = [startOf(cls)];
  // free nodes (Fil d'espoir) count as linked; the tree can grow from them
  if (free) free.forEach((id) => { if (want.has(id) && !seen.has(id)) { seen.add(id); out.push(id); queue.push(id); } });
  while (queue.length) {
    const id = queue.shift();
    byId[id].links.forEach((l) => { if (!seen.has(l) && want.has(l)) { seen.add(l); out.push(l); queue.push(l); } });
  }
  // keep the original order where possible (the order the player took them)
  return (taken || []).filter((id) => out.includes(id));
}
const NUM = ["dmg", "heal", "hp", "hit", "crit", "mine", "gold", "pierce", "leech", "thorns", "armor", "dodge", "execute", "regen", "chain"];
const FLAG = ["multi", "smite", "alwaysHit", "noCrit"];
// extra: more effects in the same format (the passives of the weapon, lib/forge.js)
function bonus(taken, extra, attrs, masteries) {
  const b = { stats: {}, pct: {}, element: null, conv: null, pass: [] };
  extra = (extra || []).concat(masteryFx(taken, masteries));
  // attribute nodes: the stat chosen by the player (lib/tree.js step 8)
  (taken || []).forEach((id) => { const n = byId[id]; if (n && n.attr) { const st = (attrs && R.STATS.includes(attrs[id]) && attrs[id]) || "hp"; b.stats[st] = (b.stats[st] || 0) + (st === "hp" ? 15 : 8); } });
  NUM.forEach((k) => { b[k] = 0; });
  const elw = {};
  (taken || []).map((id) => byId[id]).concat((extra || []).map((fx) => ({ fx, kind: "extra" }))).forEach((n) => {
    if (!n) return;
    const fx = n.fx;
    Object.entries(fx.stats || {}).forEach(([k, v]) => { b.stats[k] = (b.stats[k] || 0) + v; });
    Object.entries(fx.pct || {}).forEach(([k, v]) => { b.pct[k] = (b.pct[k] || 0) + v; });
    NUM.forEach((k) => { b[k] += fx[k] || 0; });
    FLAG.forEach((k) => { if (fx[k]) b[k] = 1; });
    // the damage style with the most weight wins (keystone = 3, notable = 1; tie: the latest)
    if (fx.element) elw[fx.element] = (elw[fx.element] || 0) + (n.kind === "keystone" ? 3 : 1) + 0.001 * Object.keys(elw).length;
    if (fx.conv) b.conv = fx.conv;
    [].concat(fx.passive || []).forEach((id) => { [id].concat(PS.KEY_EXTRA[id] || []).forEach((x) => b.pass.push({ id: x, k: fx.pk || 1, src: fx.src || "arbre" })); });
  });
  let best = 0;
  Object.entries(elw).forEach(([el, w]) => { if (w >= best) { best = w; b.element = el; } });
  return b;
}
function apply(stats, taken, extra, attrs, masteries) {
  const b = bonus(taken, extra, attrs, masteries);
  const out = Object.assign({}, stats);
  Object.entries(b.stats).forEach(([k, v]) => { out[k] = Math.max(0, (out[k] || 0) + v); });
  // % of the stats (tree v2): after the flat part, so gear and attributes are multiplied too
  Object.entries(b.pct).forEach(([k, v]) => { if (k !== "hp") out[k] = Math.max(0, Math.round((out[k] || 0) * (1 + v / 100))); });
  if (b.hp) out.hp = Math.max(1, Math.round(out.hp * (1 + b.hp / 100)));
  const perks = { element: b.element, conv: b.conv, pass: b.pass };
  NUM.concat(FLAG).forEach((k) => { if (k !== "hp" && b[k]) perks[k] = b[k]; });
  return { stats: out, perks };
}
// short summary for the phone: "Style Feu · +35 % dégâts, ..."
function summary(taken, masteries) {
  const b = bonus(taken, [], null, masteries);
  const fx = Object.assign({}, b); delete fx.element;
  return { element: b.element, text: fxText(Object.assign(fx, { element: b.element })) };
}
const resetCost = (n) => 10 * n * n;

// what the phone needs to draw the tree (short keys: the tree is big)
const KIND = { start: "t", small: "s", major: "m", notable: "n", keystone: "k" };
let cached = null;
function data() {
  if (cached) return cached;
  const idx = {};
  NODES.forEach((n, i) => { idx[n.id] = i; });
  cached = {
    sectors: SECTORS.map((s) => ({ id: s.id, name: s.name, color: s.color })),
    elements: ELEMENTS,
    mastery: { at: MASTERY_AT, names: MASTERY_NAMES, list: Object.fromEntries(Object.entries(MASTERY).map(([sec, tiers]) => [sec, tiers.map((t) => t.map((fx) => fxText(fx)))])) },
    weapons: WEAPON_NAMES, classWeapon: Object.fromEntries(Object.keys(R.CLASSES).concat(Object.keys(R.PROMOTIONS)).map((c) => [c, weaponOf(c)])),
    // [id, kind, sectorIndex, x, y, name ("" for small nodes), text, style(0/1), links as indexes, weapon ("" = any), icon, flags ("a" attribute node, "j" jewel socket)]
    nodes: NODES.map((n) => [n.id, KIND[n.kind], SECTORS.findIndex((s) => s.id === n.sector), n.x, n.y,
      n.kind === "small" ? "" : n.name, n.text, n.style ? 1 : 0, n.links.map((l) => idx[l]), n.weapon || "", n.icon || "", (n.attr ? "a" : "") + (n.socket ? "j" : "")]),
  };
  return cached;
}

module.exports = { WEAPON_NAMES, weaponOf, allowed, SEED, SECTORS, CLASS_SECTOR, ELEMENTS, NODES, byId, sectorOf, startOf, points, canTake, pathTo, clean, bonus, apply, summary, resetCost, fxText, data,
  MASTERY, MASTERY_AT, MASTERY_NAMES, masteryOpen, masteryFx };
