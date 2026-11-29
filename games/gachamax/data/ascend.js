// ascend.js -- Gacha MAX: ASCENDANCES (as in Path of Exile).
// Game data (games/gachamax/), read by lib/save.js and server.js (actions trial,
// ascend, ascTake, ascReset). The phone receives them in info.ascend.
//
// Each class family (lib/rules.js familyOf) has 2 Ascendances. To unlock: level 30,
// then win the ÉPREUVE (the hero ALONE against a trial guardian). Then the hero picks
// ONE of the two, for good (a reset costs gold), and spends its Ascendance points:
// 2 at the start, +1 every 10 levels after 30 (6 max) on the 6 nodes.
//   nodes: the signature passive (2 points, see `sig`) + 5 build passives at power 2.
// The signature passives are defined here (src "a") and added to data/passives.js's
// list when this file loads, so the combat engine finds them like any passive.
const PS = require("./passives");
const P = (id, name, fam, when, cond, fx, text, extra) => Object.assign({ id, name, fam, when, cond: cond || null, fx: fx || {}, text, src: "a" }, extra || {});

const SIGS = [
  P("asc-maitre", "Maître d'armes", ["crit"], "crit", null, { extra: 60 }, "ASCENDANCE : chaque critique déclenche un 2e coup (60 %), 1 fois par tour.", { cd: 1 }),
  P("asc-duel", "Premier sang", ["crit"], "mod", { tFull: true }, { dmg: 60, crit: 20 }, "ASCENDANCE : +60 % de dégâts et +20 % de critique contre une cible en pleine santé."),
  P("asc-phalange", "Mur de lances", ["epines"], "hurt", null, { extra: 50 }, "ASCENDANCE : chaque coup reçu déclenche une riposte (50 %)."),
  P("asc-empaleur", "Empaleur", ["sang"], "mod", null, { pierce: 50 }, "ASCENDANCE : tes coups ignorent 50 % de la protection."),
  P("asc-boucher", "Abattoir", ["sang"], "kill", null, { explode: { tMaxHp: 20 }, spread: "all" }, "ASCENDANCE : tout ennemi tué explose (20 % de ses PV max) et passe ses saignements, brûlures et poisons."),
  P("asc-titan", "Titan", ["berserk"], "always", null, { rule: { hpPct: 40, dmgPct: 10 } }, "ASCENDANCE : +40 % de PV et +10 % de dégâts."),
  P("asc-pyro", "Pyromancien", ["feu"], "always", null, { rule: { burnMax: 5, dotPct: 50 } }, "ASCENDANCE : brûlure jusqu'à 6 cumuls, +50 % de dégâts sur la durée."),
  P("asc-archimage", "Archimage", ["charges"], "always", null, { rule: { skillPower: 40 } }, "ASCENDANCE : tes compétences font +40 %."),
  P("asc-inquisiteur", "Inquisiteur", ["sacre"], "heal", { over: true }, { smiteAll: { over: 60 }, el: "sacre" }, "ASCENDANCE : le soin en trop frappe TOUS les ennemis (60 %, Sacré)."),
  P("asc-gardien", "Gardien", ["barriere"], "start", null, { shieldTeam: { maxHp: 25 } }, "ASCENDANCE : au 1er tour, bouclier pour toute l'équipe (25 % de tes PV max)."),
  P("asc-necro", "Nécromant", ["invoc"], "kill", null, { summon: 50 }, "ASCENDANCE : chaque élimination invoque un spectre (50 % de tes stats)."),
  P("asc-vaudou", "Sorcier vaudou", ["ombre"], "hit", { chance: 40 }, { st: "weak", stOther: "curse" }, "ASCENDANCE : 40 % de chance d'affaiblir la cible et de maudire un autre ennemi."),
  P("asc-tireur", "Œil de faucon", ["crit"], "mod", null, { crit: 30, critMult: 50 }, "ASCENDANCE : +30 % de critique, critiques ×3,5."),
  P("asc-pisteur", "Pisteur", ["poison"], "hit", { chance: 40 }, { st: "poison", n: 2 }, "ASCENDANCE : 40 % de chance de poser 2 doses de poison."),
  P("asc-assassin", "Assassin", ["crit"], "mod", { tLow: 50 }, { dmg: 80 }, "ASCENDANCE : +80 % de dégâts contre une cible sous 50 % de PV."),
  P("asc-danse", "Danse-lame", ["vitesse"], "always", null, { rule: { spdSwing: 6, dodge: 15 } }, "ASCENDANCE : +1 coup par 6 de Vitesse d'écart, +15 d'esquive."),
  P("asc-chevalier", "Chevalier", ["berserk"], "start", null, { buffTeam: 25, turns: 3 }, "ASCENDANCE : au 1er tour, toute l'équipe gagne +25 % de dégâts (3 tours)."),
  P("asc-charge", "Charge dévastatrice", ["charges"], "start", null, { smite: { str: 2, spd: 1 } }, "ASCENDANCE : au 1er tour, charge un ennemi (2 × Force + Vitesse)."),
  P("asc-tempete", "Seigneur des tempêtes", ["chaine"], "always", null, { rule: { chain: 2, chainPct: 40 } }, "ASCENDANCE : +2 rebonds d'éclair, +40 % de dégâts des rebonds."),
  P("asc-ange", "Ange gardien", ["sacre"], "allyDown", null, { healTeam: { maxHp: 20 }, shieldTeam: { maxHp: 10 } }, "ASCENDANCE : quand un allié tombe, soigne et protège toute l'équipe."),
  P("asc-dragon", "Dragonnier", ["feu"], "hit", null, { st: "burn" }, "ASCENDANCE : chaque coup brûle."),
  P("asc-predateur", "Prédateur", ["berserk"], "kill", null, { buff: 40, heal: { maxHp: 10 } }, "ASCENDANCE : une élimination donne +40 % de dégâts (2 tours) et soigne 10 % des PV max."),
  P("asc-forteresse", "Forteresse", ["epines"], "always", null, { rule: { thornsDef: 80, takenPct: -20 } }, "ASCENDANCE : renvoie 80 % de ta Défense, −20 % de dégâts subis."),
  P("asc-bastion", "Bastion", ["barriere"], "always", null, { rule: { survive: 1, shieldStart: 30 } }, "ASCENDANCE : bouclier de 30 % des PV au départ, survit 1 fois à un coup mortel."),
];
SIGS.forEach((p) => { PS.LIST.push(p); PS.BY_ID[p.id] = p; }); // the engine finds them like any passive

// family -> 2 ascendances: [id, name, signature, families of its 5 other nodes]
const A = (id, name, sig, fams, text) => ({ id, name, sig, fams, text });
const BY_FAMILY = {
  epeiste: [A("maitre", "Maître d'armes", "asc-maitre", ["crit", "vitesse"], "Critiques en chaîne"), A("duelliste", "Duelliste", "asc-duel", ["crit", "berserk"], "Premier coup dévastateur")],
  lancier: [A("phalange", "Phalange", "asc-phalange", ["epines", "barriere"], "Riposte à chaque coup reçu"), A("empaleur", "Empaleur", "asc-empaleur", ["sang", "crit"], "Perce toutes les armures")],
  hachier: [A("boucher", "Boucher", "asc-boucher", ["sang", "berserk"], "Les ennemis explosent en mourant"), A("titan", "Titan", "asc-titan", ["berserk", "epines"], "Énorme et brutal")],
  mage: [A("pyromancien", "Pyromancien", "asc-pyro", ["feu", "poison"], "Brûlures cumulées"), A("archimage", "Archimage", "asc-archimage", ["charges", "chaine"], "Compétences surpuissantes")],
  soigneur: [A("inquisiteur", "Inquisiteur", "asc-inquisiteur", ["sacre", "barriere"], "Le soin devient une arme"), A("gardien", "Gardien", "asc-gardien", ["barriere", "sacre"], "Boucliers pour toute l'équipe")],
  chaman: [A("necromant", "Nécromant", "asc-necro", ["invoc", "ombre"], "Une armée de spectres"), A("vaudou", "Sorcier vaudou", "asc-vaudou", ["ombre", "poison"], "Malédictions partout")],
  archer: [A("faucon", "Œil de faucon", "asc-tireur", ["crit", "chaine"], "Critiques précis"), A("pisteur", "Pisteur", "asc-pisteur", ["poison", "vitesse"], "Flèches empoisonnées")],
  voleur: [A("assassin", "Assassin", "asc-assassin", ["crit", "sang"], "Achève les blessés"), A("danselame", "Danse-lame", "asc-danse", ["vitesse", "ombre"], "Une rafale de coups")],
  cavalier: [A("chevalier", "Chevalier", "asc-chevalier", ["berserk", "barriere"], "Mène la charge de l'équipe"), A("chargeur", "Lancier monté", "asc-charge", ["charges", "vitesse"], "Une charge au 1er tour")],
  pegase: [A("tempete", "Seigneur des tempêtes", "asc-tempete", ["chaine", "vitesse"], "Éclairs en cascade"), A("ange", "Ange gardien", "asc-ange", ["sacre", "barriere"], "Protège les alliés")],
  wyverne: [A("dragonnier", "Dragonnier", "asc-dragon", ["feu", "berserk"], "Tout brûle"), A("predateur", "Prédateur", "asc-predateur", ["berserk", "sang"], "Plus fort à chaque mort")],
  armure: [A("forteresse", "Forteresse", "asc-forteresse", ["epines", "berserk"], "Imprenable"), A("bastion", "Bastion", "asc-bastion", ["barriere", "epines"], "Ne tombe jamais")],
};
// the 6 nodes of an ascendance: its signature (2 points) + 5 build passives of its families (power 2)
const LIST = [];
Object.entries(BY_FAMILY).forEach(([fam, two]) => two.forEach((a) => {
  const pool = PS.LIST.filter((p) => p.src.includes("t") && p.src !== "k" && a.fams.includes(p.fam[0]));
  const picks = [];
  for (let i = 0; picks.length < 5 && i < pool.length * 2; i++) { const f = a.fams[i % a.fams.length]; const p = pool.find((x) => x.fam[0] === f && !picks.includes(x.id)); if (p) picks.push(p.id); }
  a.family = fam;
  a.nodes = [{ id: a.id + "-sig", passive: a.sig, k: 1, cost: 2 }].concat(picks.map((pid, i) => ({ id: a.id + "-" + i, passive: pid, k: 2, cost: 1 })));
  LIST.push(a);
}));
const byId = Object.fromEntries(LIST.map((a) => [a.id, a]));
const LEVEL = 30;
const points = (level) => (level < LEVEL ? 0 : Math.min(7, 2 + Math.floor((level - LEVEL) / 10)));
const TRIAL_COST = 2000;

module.exports = { BY_FAMILY, LIST, byId, LEVEL, points, TRIAL_COST, SIGS };
