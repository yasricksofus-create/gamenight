// masteries.js -- Gacha MAX: MASTERIES of the awakening tree (tree v3), one set per FAMILY.
// Game data (games/gachamax/), read by lib/tree.js. Taking 3, 6 and 10 notables of a family
// (bridges count for both of their families, keystones count, an affinity jewel can add 3)
// opens a tier; the hero picks ONE of its 3 choices (rec.masteries = { "sang-1": 0..2 }).
// Every choice is a passive (same format as data/passives.js, src "m"), so the combat engine
// reads it like any other one, and its text says exactly what it does.
const PS = require("./passives");
const P = (id, name, fam, when, cond, fx, text, extra) => Object.assign({ id, name, fam: [fam], when, cond: cond || null, fx: fx || {}, text, src: "m" }, extra || {});
const AT = [3, 6, 10];
const R = (rule) => ({ rule }); // shortcut: an "always" rule

// [when, cond, fx, text, extra] x 3 choices x 3 tiers, per family
const DEF = {
  sang: [
    [["always", null, R({ dotPct: 20 }), "+20 % de dégâts sur la durée (saignements, brûlures, poisons)."], ["always", null, R({ bleedMax: 1 }), "+1 cumul de saignement max."], ["mod", { tSt: "bleed" }, { crit: 10 }, "+10 % de critique contre les cibles qui saignent."]],
    [["always", null, R({ bleedTurns: 1 }), "Les saignements durent 1 tour de plus."], ["kill", { tSt: "bleed" }, { heal: { maxHp: 8 } }, "Tuer une cible qui saigne soigne 8 % de tes PV max."], ["hit", { tSt: "bleed" }, { sunder: 1 }, "Au coup sur une cible qui saigne : −1 Défense et Résistance (cumulable)."]],
    [["kill", { tSt: "bleed" }, { explode: { tMaxHp: 20 }, spread: "all" }, "Une cible qui saigne explose en mourant (20 % de ses PV max) et passe ses saignements."], ["hit", { tSt: "bleed" }, { healTeam: { dmg: 10 } }, "Au coup sur une cible qui saigne : soigne l'équipe de 10 % des dégâts (1 fois par tour).", { cd: 1 }], ["mod", null, { dmg: { tSt: 6 } }, "+6 % de dégâts par statut négatif sur la cible."]],
  ],
  crit: [
    [["mod", null, { crit: 5 }, "+5 % de critique."], ["always", null, R({ critMult: 30 }), "Tes critiques font ×3,3 au lieu de ×3."], ["always", null, R({ hit: 10 }), "+10 de précision."]],
    [["crit", null, { cdr: 1 }, "Un critique : −1 tour de recharge à tes compétences (1 fois par tour).", { cd: 1 }], ["crit", null, { buff: 15 }, "Après un critique : +15 % de dégâts (2 tours)."], ["mod", null, { pierce: 15 }, "Tes coups ignorent 15 % de la protection."]],
    [["start", null, { buff: 40, turns: 1 }, "Au 1er tour : +40 % de dégâts."], ["crit", null, { st: "brittle" }, "Tes critiques fragilisent la cible (+20 % de dégâts subis)."], ["crit", { chance: 30 }, { extra: 40 }, "Après un critique : 30 % de chance de refrapper (40 %)."]],
  ],
  feu: [
    [["always", null, R({ burnMax: 1 }), "+1 cumul de brûlure max."], ["hit", { chance: 8 }, { st: "burn" }, "Chaque coup a 8 % de chance de brûler."], ["guard", { el: "feu" }, { reduce: 20 }, "−20 % de dégâts de Feu subis."]],
    [["always", null, R({ burnTurns: 1 }), "Les brûlures durent 1 tour de plus."], ["mod", { tSt: "burn" }, { dmg: 15 }, "+15 % de dégâts contre les cibles qui brûlent."], ["hit", { tSt: "burn", chance: 25 }, { spread: 1 }, "Au coup sur une cible qui brûle : 25 % de chance que le feu saute sur un autre ennemi."]],
    [["kill", { tSt: "burn" }, { explode: { tMaxHp: 15 }, el: "feu", spread: "all" }, "Une cible qui brûle explose en mourant (15 % de ses PV max) et enflamme ses voisins."], ["mod", { boss: true, tSt: "burn" }, { dmg: 30 }, "+30 % de dégâts contre les boss qui brûlent."], ["heal", { over: true }, { smite: { over: 80 }, el: "feu" }, "Le soin en trop frappe un ennemi au hasard (80 % du surplus, Feu)."]],
  ],
  poison: [
    [["always", null, R({ dotPct: 20 }), "+20 % de dégâts sur la durée (saignements, brûlures, poisons)."], ["always", null, R({ poisonMax: 2 }), "+2 doses de poison max."], ["hit", { chance: 8 }, { st: "poison" }, "Chaque coup a 8 % de chance d'empoisonner."]],
    [["hit", { tSt: "poison", chance: 30 }, { st: "weak" }, "Au coup sur une cible empoisonnée : 30 % de chance de l'affaiblir (−20 % de dégâts)."], ["hit", { tSt: "poison" }, { sunder: 1 }, "Au coup sur une cible empoisonnée : −1 Défense et Résistance (cumulable)."], ["always", null, R({ poisonTurns: 1 }), "Le poison dure 1 tour de plus."]],
    [["status", { s: "poison", poisonN: 8 }, { bonus: { tMaxHp: 8 }, el: "poison", consume: "poison" }, "À 8 doses, le poison éclate (8 % des PV max de la cible) et retombe à 0."], ["kill", { tSt: "poison" }, { spread: "all" }, "Une cible empoisonnée qui meurt passe son poison à tous ses voisins."], ["mod", { tSt: "poison" }, { dmg: 25 }, "+25 % de dégâts contre les cibles empoisonnées."]],
  ],
  gel: [
    [["always", null, R({ freezePct: 8 }), "+8 % de chance de geler."], ["mod", { tSt: "chill" }, { dmg: 10 }, "+10 % de dégâts contre les cibles ralenties."], ["guard", null, { reduce: { b: 3, res: 0.1 } }, "−3 % (+0,1 % par Résistance) de dégâts subis."]],
    [["mod", { tSt: "freeze" }, { dmg: 30 }, "+30 % de dégâts contre les cibles gelées."], ["hit", { tSt: "chill", chance: 20 }, { stOther: "chill" }, "Au coup sur une cible ralentie : 20 % de chance de ralentir un autre ennemi."], ["kill", { tSt: "freeze" }, { ch: 2 }, "Tuer une cible gelée : +2 charges."]],
    [["always", null, R({ freezeTurns: 1 }), "Le gel dure 1 tour de plus."], ["start", null, { stAll: "chill", turns: 2 }, "Au 1er tour : ralentit tous les ennemis (2 tours)."], ["kill", { tSt: "freeze" }, { explode: { tMaxHp: 15 }, el: "glace" }, "Une cible gelée qui meurt se brise : 15 % de ses PV max à ses voisins."]],
  ],
  chaine: [
    [["always", null, R({ chain: 1 }), "Tes éclairs rebondissent 1 fois de plus."], ["always", null, R({ chainPct: 15 }), "+15 % de dégâts des rebonds."], ["hit", { chance: 10 }, { st: "shock" }, "Chaque coup a 10 % de chance de choquer."]],
    [["always", null, R({ chainShock: 1 }), "Chaque rebond pose Choc (+15 % de dégâts subis)."], ["always", null, R({ chainPct: 30 }), "+30 % de dégâts des rebonds."], ["chain", { chance: 30 }, { ch: 1 }, "Chaque rebond : 30 % de chance de +1 charge."]],
    [["skill", null, { bonus: { mag: 0.6 }, el: "foudre" }, "Après une compétence : un éclair frappe la cible (0,6 × Magie). 1 fois tous les 2 tours.", { cd: 2 }], ["hit", { tSt: "shock", chance: 20 }, { st: "stun" }, "Au coup sur une cible choquée : 20 % de chance de l'étourdir."], ["mod", { tSt: "shock" }, { dmg: 25 }, "+25 % de dégâts contre les cibles choquées."]],
  ],
  ombre: [
    [["always", null, R({ leech: 6 }), "+6 % de vol de vie."], ["hit", { chance: 10 }, { st: "curse" }, "Chaque coup a 10 % de chance de maudire."], ["mod", { tSt: "curse" }, { dmg: 12 }, "+12 % de dégâts contre les cibles maudites."]],
    [["hit", { tSt: "curse", chance: 25 }, { st: "weak" }, "Au coup sur une cible maudite : 25 % de chance de l'affaiblir."], ["hit", { tSt: "curse" }, { heal: { maxHp: 2 } }, "Au coup sur une cible maudite : soigne 2 % de tes PV max (1 fois par tour).", { cd: 1 }], ["hit", { tSt: "curse" }, { sunder: 1 }, "Au coup sur une cible maudite : −1 Défense et Résistance (cumulable)."]],
    [["start", null, { stAll: "curse", turns: 2 }, "Au 1er tour : maudit tous les ennemis (2 tours)."], ["kill", { tSt: "curse" }, { stAll: "curse", turns: 2 }, "Tuer une cible maudite maudit tous les ennemis (2 tours)."], ["hit", { tSt: "curse", chance: 30 }, { stOther: "curse" }, "Au coup sur une cible maudite : 30 % de chance de maudire un autre ennemi."]],
  ],
  sacre: [
    [["mod", { el: "sacre" }, { dmg: 15 }, "+15 % de dégâts avec les coups Sacrés."], ["always", null, R({ healPct: 12 }), "+12 % de soins."], ["always", null, { stat: { res: 5 } }, "+5 Résistance."]],
    [["heal", { over: true }, { shieldD: { over: 50 } }, "La moitié du soin en trop devient un bouclier sur l'allié soigné."], ["mod", { boss: true }, { dmg: 20 }, "+20 % de dégâts contre les boss."], ["turn", null, { healTeam: { mag: 0.1 } }, "Tous les 2 tours : soigne toute l'équipe (0,1 × Magie).", { cd: 2 }]],
    [["heal", { over: true }, { smite: { over: 100 }, el: "sacre" }, "Le soin en trop frappe un ennemi au hasard (100 % du surplus, Sacré)."], ["allyDown", null, { healTeam: { maxHp: 15 } }, "Quand un allié tombe : soigne l'équipe (15 % de tes PV max). 1 fois par combat.", { once: true }], ["mod", { el: "sacre" }, { pierce: 30 }, "Tes coups Sacrés ignorent 30 % de la protection."]],
  ],
  epines: [
    [["always", null, R({ thorns: 10 }), "Tu renvoies 10 % des dégâts reçus."], ["always", null, { stat: { def: 5 } }, "+5 Défense."], ["always", null, R({ hpPct: 8 }), "+8 % de PV."]],
    [["always", null, R({ thornsDef: 15 }), "Quand on te frappe, tu renvoies aussi 15 % de ta Défense."], ["start", null, { taunt: 2 }, "Au 1er tour : provoque les ennemis (2 tours)."], ["hurt", { chance: 15 }, { extra: 50 }, "Quand on te frappe : 15 % de chance de riposter (50 %)."]],
    [["hurt", null, { smiteAll: { def: 0.3 } }, "Quand on te frappe : 0,3 × Défense à tous les ennemis (1 fois par tour).", { cd: 1 }], ["hurt", { meLow: 50 }, { buff: 20 }, "Frappé sous 50 % de PV : +20 % de dégâts (2 tours)."], ["guard", null, { reduce: { def: 0.1 } }, "−0,1 % de dégâts subis par point de Défense."]],
  ],
  berserk: [
    [["mod", { meLow: 50 }, { dmg: 15 }, "Sous 50 % de PV : +15 % de dégâts."], ["always", null, R({ leech: 6 }), "+6 % de vol de vie."], ["always", null, { stat: { str: 4 } }, "+4 Force."]],
    [["allyDown", null, { buff: 25 }, "Quand un allié tombe : +25 % de dégâts (2 tours)."], ["kill", null, { buff: 15 }, "Une élimination : +15 % de dégâts (2 tours)."], ["guard", { meLow: 30 }, { reduce: 20 }, "Sous 30 % de PV : −20 % de dégâts subis."]],
    [["always", null, R({ survive: 1 }), "Une fois par combat, survit à un coup mortel avec 1 PV."], ["mod", null, { dmg: { lost: 0.5 } }, "+0,5 % de dégâts par % de PV perdu."], ["hit", { meLow: 50 }, { heal: { dmg: 10 } }, "Sous 50 % de PV : chaque coup soigne 10 % des dégâts."]],
  ],
  vitesse: [
    [["always", null, { stat: { spd: 3 } }, "+3 Vitesse."], ["always", null, R({ dodge: 5 }), "+5 d'esquive."], ["mod", null, { dmg: { spdDiff: 0.5 } }, "+0,5 % de dégâts par point de Vitesse d'écart avec la cible."]],
    [["dodge", null, { ch: 1 }, "Quand tu esquives : +1 charge."], ["mod", { faster: true }, { dmg: 15 }, "+15 % de dégâts contre les ennemis plus lents que toi."], ["always", null, R({ firstTwice: 1 }), "Tu agis 2 fois au 1er tour."]],
    [["always", null, R({ spdSwing: 15 }), "+1 coup par 15 de Vitesse d'écart avec la cible (3 max)."], ["dodge", null, { extra: 50 }, "Quand tu esquives : contre-attaque (50 %)."], ["always", null, R({ dmgSpd: 0.5 }), "+0,5 % de dégâts par point de Vitesse."]],
  ],
  charges: [
    [["always", null, R({ chStart: 2 }), "Tu commences le combat avec 2 charges."], ["always", null, R({ chMax: 2 }), "+2 charges max."], ["hit", { chance: 15 }, { ch: 1 }, "Chaque coup a 15 % de chance de donner 1 charge."]],
    [["always", null, R({ chDmg: 1 }), "+1 % de dégâts par charge."], ["guard", null, { reduce: { ch: 1 } }, "−1 % de dégâts subis par charge."], ["turn", null, { ch: 1 }, "Tous les 2 tours : +1 charge.", { cd: 2 }]],
    [["always", null, R({ skillPower: 20 }), "+20 % de puissance des compétences."], ["preskill", { ch: 5 }, { cdr: 1 }, "Une compétence lancée avec 5 charges ou plus : −1 tour de recharge aux autres."], ["mod", null, { dmg: { ch: 2 } }, "+2 % de dégâts par charge."]],
  ],
  barriere: [
    [["always", null, R({ shieldStart: 8 }), "Bouclier de 8 % de tes PV max au début du combat."], ["always", null, { stat: { res: 4 } }, "+4 Résistance."], ["mod", { barrier: true }, { dmg: 10 }, "+10 % de dégâts tant que tu as un bouclier."]],
    [["turn", null, { shield: { maxHp: 5 } }, "Tous les 2 tours : bouclier de 5 % de tes PV max.", { cd: 2 }], ["barrier", null, { smite: { maxHp: 8 } }, "Quand ton bouclier se brise : il frappe un ennemi (8 % de tes PV max)."], ["kill", null, { shield: { maxHp: 4 } }, "Une élimination : bouclier de 4 % de tes PV max."]],
    [["barrier", null, { smiteAll: { maxHp: 10 } }, "Quand ton bouclier se brise : 10 % de tes PV max à tous les ennemis."], ["start", null, { shieldTeam: { maxHp: 8 } }, "Au 1er tour : bouclier pour toute l'équipe (8 % de tes PV max)."], ["always", null, R({ shieldStart: 20 }), "Bouclier de 20 % de tes PV max au début du combat."]],
  ],
  invoc: [
    [["always", null, R({ spectrePct: 10 }), "Tes spectres ont +10 % de tes stats."], ["start", null, { summon: 10 }, "Au 1er tour : invoque un spectre (10 % de tes stats)."], ["always", null, R({ spectreMax: 1 }), "+1 spectre max par combat."]],
    [["allyDown", { spectre: true }, { smiteAll: { mag: 0.3 } }, "Quand un spectre tombe : il explose sur tous les ennemis (0,3 × Magie)."], ["allyDown", { spectre: true }, { heal: { maxHp: 5 } }, "Quand un spectre tombe : tu récupères 5 % de tes PV max."], ["kill", null, { summon: 15 }, "Une élimination invoque un spectre (15 %). 1 fois tous les 2 tours.", { cd: 2 }]],
    [["always", null, R({ spectrePct: 25 }), "Tes spectres ont +25 % de tes stats."], ["skill", null, { summon: 15 }, "Après une compétence : invoque un spectre (15 %). 1 fois tous les 3 tours.", { cd: 3 }], ["always", null, R({ spectreMax: 2 }), "+2 spectres max par combat."]],
  ],
  cmd: [
    [["start", null, { boost: 12, turns: 3 }, "Au début du combat : ton allié le plus fort gagne +12 % de dégâts (3 tours)."], ["start", null, { boostShield: { maxHp: 10 } }, "Au début du combat : ton allié le plus fort reçoit un bouclier de 10 % de tes PV max."], ["always", null, R({ hpPct: 10 }), "+10 % de PV."]],
    [["turn", null, { boostCh: 1 }, "Tous les 3 tours : ton allié le plus fort gagne 1 charge.", { cd: 3 }], ["heal", null, { boost: 8, turns: 2 }, "Quand tu soignes : ton allié le plus fort gagne +8 % de dégâts (2 tours). 1 fois par tour.", { cd: 1 }], ["start", null, { buffTeam: 8, turns: 2 }, "Au début du combat : toute l'équipe gagne +8 % de dégâts (2 tours)."]],
    [["turn", null, { boost: 15, turns: 2 }, "Tous les 3 tours : ton allié le plus fort gagne +15 % de dégâts (2 tours).", { cd: 3 }], ["allyDown", null, { boostShield: { maxHp: 20 } }, "Quand un allié tombe : ton allié le plus fort reçoit un bouclier de 20 % de tes PV max."], ["turn", { chance: 25 }, { boostCd: 1 }, "À ton tour : 25 % de chance de réduire de 1 la recharge des compétences de ton allié le plus fort."]],
  ],
};
// build the passives and register them for the engine
const MASTERY = {};
Object.entries(DEF).forEach(([fam, tiers]) => {
  const fname = PS.FAMILIES[fam].name;
  MASTERY[fam] = tiers.map((opts, t) => opts.map(([when, cond, fx, text, extra], i) => {
    const p = P(`m-${fam}-${t}-${i}`, `Maîtrise ${fname} ${["I", "II", "III"][t]}`, fam, when, cond, fx, text, extra);
    PS.LIST.push(p); PS.BY_ID[p.id] = p;
    return { passive: p.id };
  }));
});
const NAMES = Object.fromEntries(Object.keys(DEF).map((f) => [f, "Maîtrise : " + PS.FAMILIES[f].name]));

module.exports = { AT, MASTERY, NAMES };
