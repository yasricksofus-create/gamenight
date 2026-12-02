// passives.js -- Gacha MAX: the BUILD passives ("Quand · Si · Alors · Échelle").
// Game data (games/gachamax/), read by the combat engine (lib/rules.js, server only),
// the awakening tree (lib/tree.js: notables and keystones) and the forge (weapon
// passives). The phone receives names, families and texts in info.passives.
//
// A passive:
//   id, name, fam (its families: the first one is its colour), when, cond, fx, text
//   src: where it can appear: "t" tree notable, "k" tree keystone, "w" weapon
//        (later: "a" armour, "e" enchantment, "j" jewel)
//   once: once per battle · cd: rounds before it can trigger again
// The format of when / cond / fx is explained in lib/rules.js (section 5b).
// Numbers in `text` are for power 1; a passive taken twice (or on a better item)
// is stronger (power 2, 1.3...).
// No balancing on purpose: the goal is as many different builds as possible.
const P = (id, name, fam, when, cond, fx, text, src, extra) => Object.assign({ id, name, fam, when, cond: cond || null, fx: fx || {}, text, src: src || "tw" }, extra || {});

const FAMILIES = {
  sang: { name: "Saignement", color: "#ff4d5e", icon: "el-bleed.png" },
  crit: { name: "Critique", color: "#ffc94a", icon: "st-crit.png" },
  feu: { name: "Brûlure", color: "#ff7a2f", icon: "el-feu.png" },
  poison: { name: "Poison", color: "#8de04f", icon: "el-poison.png" },
  gel: { name: "Gel", color: "#7fe0ff", icon: "el-glace.png" },
  chaine: { name: "Chaîne", color: "#ffe14a", icon: "el-foudre.png" },
  ombre: { name: "Malédiction", color: "#b06bff", icon: "el-ombre.png" },
  sacre: { name: "Châtiment", color: "#fff3b0", icon: "el-sacre.png" },
  epines: { name: "Épines", color: "#c9c9d6", icon: "st-def.png" },
  berserk: { name: "Berserk", color: "#ff4d8d", icon: "st-hp.png" },
  vitesse: { name: "Vitesse", color: "#7cf5ff", icon: "st-spd.png" },
  charges: { name: "Charges", color: "#8a6bff", icon: "tree-notable.png" },
  barriere: { name: "Barrière", color: "#6fe0a0", icon: "st-res.png" },
  invoc: { name: "Invocation", color: "#b8a0ff", icon: "tree-major.png" },
  // SUPPORT ("battlebots"): effects given to the team's best damage dealer (lib/rules.js carryOf)
  cmd: { name: "Commandement", color: "#ffd27a", icon: "icon-trophee.png" },
};

const LIST = [
  // ---------------- SAIGNEMENT ----------------
  P("sang-lames", "Lames sanglantes", ["sang", "crit"], "crit", null, { st: "bleed" }, "Un coup critique fait saigner (même avec un élément)."),
  P("sang-hemo", "Hémorragie", ["sang"], "always", null, { rule: { bleedMax: 2 } }, "Le saignement se cumule : jusqu'à 3 cumuls (+2)."),
  P("sang-plaies", "Plaies ouvertes", ["sang"], "hit", { tSt: "bleed", chance: 30 }, { st: "bleed" }, "Au coup, si la cible saigne : 30 % de chance d'ajouter 1 cumul."),
  P("sang-curee", "Curée", ["sang"], "kill", { tSt: "bleed" }, { explode: { tMaxHp: 15 }, spread: "all" }, "Une cible qui saigne explose en mourant (15 % de ses PV max aux voisins) et leur passe son saignement."),
  P("sang-odeur", "Odeur du sang", ["sang"], "mod", { tSt: "bleed" }, { dmg: 20 }, "+20 % de dégâts contre les cibles qui saignent."),
  P("sang-lent", "Saignée lente", ["sang"], "always", null, { rule: { bleedTurns: 1 } }, "Les saignements durent 1 tour de plus."),
  P("sang-festin", "Festin", ["sang", "berserk"], "kill", null, { heal: { maxHp: 6 } }, "Chaque élimination soigne 6 % de tes PV max."),
  P("sang-scie", "Dents de scie", ["sang"], "hit", { chance: { b: 10, lck: 0.3 } }, { st: "bleed" }, "Chaque coup a 10 % (+0,3 % par Chance) de chance de faire saigner."),
  P("sang-veines", "Veines ouvertes", ["sang", "feu", "poison"], "always", null, { rule: { dotPct: 15 } }, "+15 % de dégâts des saignements, brûlures et poisons."),
  P("sang-force", "Boucher", ["sang"], "always", null, { stat: { str: 4 } }, "+4 Force (le saignement grandit avec la Force)."),
  P("sang-key", "Boucherie", ["sang"], "always", null, { rule: { bleedMax: 4, bleedTurns: 1, critMult: -100 } }, "NŒUD CLÉ : saignement jusqu'à 5 cumuls et +1 tour, mais tes critiques font ×2 au lieu de ×3.", "k"),

  // ---------------- CRITIQUE ----------------
  P("crit-oeil", "Œil du chasseur", ["crit"], "always", null, { rule: { critLck: 4 } }, "+1 % de critique par 4 de Chance."),
  P("crit-elan", "Élan meurtrier", ["crit", "charges"], "crit", null, { cdr: 1 }, "Un critique réduit la recharge de tes compétences d'1 tour (1 fois par tour).", "tw", { cd: 1 }),
  P("crit-letal", "Coups létaux", ["crit"], "always", null, { rule: { critMult: 50 } }, "Tes critiques font ×3,5 au lieu de ×3."),
  P("crit-faille", "Faille", ["crit"], "mod", { tFull: true }, { crit: 25 }, "+25 % de critique contre une cible en pleine santé."),
  P("crit-froid", "Sang-froid", ["crit"], "mod", null, { crit: { skl: 0.3 } }, "+0,3 % de critique par point de Technique."),
  P("crit-exec", "Exécution", ["crit"], "mod", { tLow: 30 }, { dmg: 40 }, "+40 % de dégâts contre une cible sous 30 % de PV."),
  P("crit-chaine", "Enchaînement", ["crit"], "crit", { chance: 25 }, { extra: 50 }, "Après un critique : 25 % de chance de refrapper (50 % des dégâts)."),
  P("crit-fortune", "Fortune", ["crit"], "always", null, { stat: { lck: 5 } }, "+5 Chance."),
  P("crit-embuscade", "Embuscade", ["crit", "vitesse"], "start", null, { buff: 30, turns: 2 }, "Au 1er tour : +30 % de dégâts."),
  P("crit-key", "Œil du cyclope", ["crit"], "always", null, { rule: { critLck: 2, critMult: 50, hit: -20 } }, "NŒUD CLÉ : +1 % de critique par 2 de Chance, critiques ×3,5, mais −20 de précision.", "k"),

  // ---------------- BRÛLURE ----------------
  P("feu-brasier", "Brasier", ["feu"], "always", null, { rule: { burnMax: 2 } }, "La brûlure se cumule : jusqu'à 3 cumuls (+2)."),
  P("feu-foret", "Feu de forêt", ["feu"], "hit", { tSt: "burn", chance: 25 }, { spread: 1 }, "Au coup sur une cible qui brûle : 25 % de chance que le feu passe à un autre ennemi."),
  P("feu-calcine", "Calciner", ["feu"], "mod", { tSt: "burn" }, { dmg: { b: 10, mag: 0.3 } }, "+10 % (+0,3 % par Magie) de dégâts contre les cibles qui brûlent."),
  P("feu-cendres", "Cendres", ["feu"], "kill", { tSt: "burn" }, { explode: { tMaxHp: 12 }, el: "feu", spread: "all" }, "Une cible qui brûle explose en mourant (12 % de ses PV max) et enflamme ses voisins."),
  P("feu-ignition", "Ignition", ["feu"], "hit", { chance: { b: 15, mag: 0.2 } }, { st: "burn" }, "Chaque coup a 15 % (+0,2 % par Magie) de chance de brûler, quel que soit l'élément."),
  P("feu-combustion", "Combustion lente", ["feu"], "always", null, { rule: { burnTurns: 2 } }, "Les brûlures durent 2 tours de plus."),
  P("feu-phenix", "Phénix", ["feu", "berserk"], "hurt", { meLow: 30 }, { heal: { maxHp: 30 } }, "Une fois par combat, sous 30 % de PV : soigne 30 % de tes PV max.", "tw", { once: true }),
  P("feu-combustible", "Combustible", ["feu", "charges"], "status", { s: "burn" }, { ch: 1 }, "Chaque brûlure que tu poses te donne 1 charge."),
  P("feu-ardente", "Arme ardente", ["feu"], "always", null, { convert: ["mag", "str", 30] }, "30 % de ta Magie s'ajoute à ta Force."),
  P("feu-key", "Pyromanie", ["feu"], "always", null, { rule: { burnMax: 4, dotPct: 40, hpPct: -15 } }, "NŒUD CLÉ : brûlure jusqu'à 5 cumuls, +40 % de dégâts sur la durée, mais −15 % de PV.", "k"),

  // ---------------- POISON ----------------
  P("poi-venin", "Venin concentré", ["poison"], "always", null, { rule: { poisonMax: 5 } }, "Le poison monte jusqu'à 10 doses (+5)."),
  P("poi-lame", "Lame enduite", ["poison"], "hit", { chance: { b: 20, skl: 0.3 } }, { st: "poison" }, "Chaque coup a 20 % (+0,3 % par Technique) de chance d'empoisonner."),
  P("poi-pourri", "Pourriture", ["poison"], "mod", { tSt: "poison" }, { dmg: 15 }, "+15 % de dégâts contre les cibles empoisonnées."),
  P("poi-necrose", "Nécrose", ["poison"], "status", { s: "poison", poisonN: 8 }, { bonus: { tMaxHp: 10 }, el: "poison", consume: "poison" }, "Quand le poison atteint 8 doses, il éclate (10 % des PV max de la cible) et retombe à 0."),
  P("poi-contagion", "Contagion", ["poison"], "kill", { tSt: "poison" }, { spread: "all" }, "Une cible empoisonnée qui meurt passe son poison à tous ses voisins."),
  P("poi-lent", "Toxine lente", ["poison"], "always", null, { rule: { poisonTurns: 2 } }, "Le poison dure 2 tours de plus."),
  P("poi-symbiose", "Symbiose", ["poison", "barriere"], "status", { s: "poison" }, { healTeam: { mag: 0.15 } }, "Quand tu empoisonnes : soigne l'équipe (0,15 × Magie). 1 fois par tour.", "tw", { cd: 1 }),
  P("poi-debilite", "Toxine débilitante", ["poison"], "hit", { tSt: "poison", chance: 30 }, { st: "weak" }, "Au coup sur une cible empoisonnée : 30 % de chance de l'affaiblir (−20 % de dégâts)."),
  P("poi-alchimie", "Alchimiste", ["poison"], "always", null, { convert: ["skl", "mag", 40] }, "40 % de ta Technique s'ajoute à ta Magie."),
  P("poi-key", "Peste noire", ["poison"], "always", null, { rule: { poisonMax: 10, dotPct: 30, dmgPct: -25 } }, "NŒUD CLÉ : poison jusqu'à 15 doses, +30 % de dégâts sur la durée, mais −25 % aux coups.", "k"),

  // ---------------- GEL ----------------
  P("gel-hiver", "Hiver éternel", ["gel"], "always", null, { rule: { freezeTurns: 1 } }, "Le gel dure 1 tour de plus."),
  P("gel-givre", "Givre mordant", ["gel"], "always", null, { rule: { freezePct: 15 } }, "+15 % de chance de geler."),
  P("gel-brise", "Briser la glace", ["gel"], "mod", { tSt: "freeze" }, { dmg: 100 }, "×2 dégâts contre une cible gelée."),
  P("gel-eclats", "Éclats de glace", ["gel"], "kill", { tSt: "freeze" }, { explode: { tMaxHp: 20 }, el: "glace" }, "Une cible gelée qui meurt se brise : 20 % de ses PV max à ses voisins."),
  P("gel-froid", "Morsure du froid", ["gel"], "mod", { tSt: "chill" }, { dmg: 15 }, "+15 % de dégâts contre les cibles ralenties."),
  P("gel-armure", "Armure de givre", ["gel", "epines"], "guard", null, { reduce: { b: 5, res: 0.2 } }, "−5 % (+0,2 % par Résistance) de dégâts subis."),
  P("gel-peau", "Peau de glace", ["gel"], "hurt", { chance: 25 }, { st: "chill" }, "Quand on te frappe : 25 % de chance de ralentir l'attaquant."),
  P("gel-brisure", "Fragiliser", ["gel"], "hit", { tSt: "chill", chance: 30 }, { st: "brittle" }, "Au coup sur une cible ralentie : 30 % de chance de la fragiliser (+20 % de dégâts subis)."),
  P("gel-cristal", "Bouclier de cristal", ["gel", "barriere"], "start", null, { shield: { res: 1 } }, "Au début du combat : un bouclier égal à ta Résistance."),
  P("gel-key", "Zéro absolu", ["gel"], "always", null, { rule: { freezePct: 30, freezeTurns: 1 }, stat: { spd: -6 } }, "NŒUD CLÉ : +30 % de chance de geler et gel +1 tour, mais −6 Vitesse.", "k"),

  // ---------------- CHAÎNE (foudre) ----------------
  P("ch-arc", "Arc voltaïque", ["chaine", "vitesse"], "always", null, { rule: { chainSpd: 15 } }, "Tes éclairs rebondissent 1 fois de plus par 15 de Vitesse d'écart avec la cible."),
  P("ch-fourche", "Fourche", ["chaine"], "always", null, { rule: { chain: 1 } }, "Tes éclairs rebondissent 1 fois de plus."),
  P("ch-ampli", "Amplificateur", ["chaine"], "always", null, { rule: { chainPct: 25 } }, "+25 % de dégâts des rebonds."),
  P("ch-choc", "Conducteur", ["chaine"], "always", null, { rule: { chainShock: 1 } }, "Chaque rebond pose Choc (+15 % de dégâts subis)."),
  P("ch-surcharge", "Surtension", ["chaine"], "mod", { tSt: "shock" }, { dmg: 20 }, "+20 % de dégâts contre les cibles choquées."),
  P("ch-tonnerre", "Coup de tonnerre", ["chaine"], "hit", { tSt: "shock", chance: 20 }, { st: "stun" }, "Au coup sur une cible choquée : 20 % de chance de l'étourdir."),
  P("ch-dynamo", "Dynamo", ["chaine", "charges"], "chain", null, { ch: 1 }, "Chaque rebond d'éclair te donne 1 charge."),
  P("ch-statique", "Électricité statique", ["chaine", "vitesse"], "dodge", null, { bonus: { spd: 0.8 }, el: "foudre" }, "Quand tu esquives : décharge sur l'attaquant (0,8 × Vitesse)."),
  P("ch-conduit", "Conduit", ["chaine", "vitesse"], "always", null, { convert: ["spd", "mag", 25] }, "25 % de ta Vitesse s'ajoute à ta Magie."),
  P("ch-key", "Tempête", ["chaine"], "always", null, { rule: { chain: 2, chainPct: -20 } }, "NŒUD CLÉ : +2 rebonds, mais chaque rebond fait −20 %.", "k"),

  // ---------------- MALÉDICTION (ombre) ----------------
  P("om-fleau", "Fléau", ["ombre"], "hit", { tSt: "curse", chance: 30 }, { stOther: "curse" }, "Au coup sur une cible maudite : 30 % de chance de maudire un autre ennemi."),
  P("om-ronge", "Rongement", ["ombre"], "hit", { tSt: "curse" }, { sunder: 1 }, "Au coup sur une cible maudite : −1 Défense et Résistance (cumulable)."),
  P("om-moisson", "Moisson", ["ombre", "charges"], "kill", { tSt: "curse" }, { ch: 2 }, "Un ennemi maudit tué : +2 charges."),
  P("om-avidite", "Avidité", ["ombre", "berserk"], "always", null, { rule: { leech: 6 } }, "+6 % de vol de vie."),
  P("om-terreur", "Terreur", ["ombre"], "mod", { tSt: "curse" }, { dmg: 20 }, "+20 % de dégâts contre les cibles maudites."),
  P("om-voile", "Voile d'ombre", ["ombre", "vitesse"], "dodge", null, { st: "curse" }, "Quand tu esquives : maudit l'attaquant."),
  P("om-pacte", "Murmures", ["ombre"], "hit", { chance: 20 }, { st: "weak" }, "Chaque coup a 20 % de chance d'affaiblir la cible (−20 % de dégâts)."),
  P("om-ames", "Moisson d'âmes", ["ombre", "invoc"], "kill", null, { summon: 25 }, "Une élimination invoque un spectre (25 % de tes stats). 1 fois tous les 2 tours.", "tw", { cd: 2 }),
  P("om-hexe", "Hexe", ["ombre"], "start", null, { stAll: "curse", turns: 3 }, "Au 1er tour : maudit tous les ennemis (3 tours)."),
  P("om-key", "Pacte de sang", ["ombre", "berserk"], "always", null, { rule: { leech: 25, noHeal: 1 } }, "NŒUD CLÉ : +25 % de vol de vie, mais aucun soin ne te touche.", "k"),

  // ---------------- CHÂTIMENT (sacré) ----------------
  P("sa-surplus", "Châtiment", ["sacre"], "heal", { over: true }, { smite: { over: 100 }, el: "sacre" }, "Le soin en trop frappe un ennemi au hasard (100 % du surplus, Sacré)."),
  P("sa-foi", "Foi armée", ["sacre"], "always", null, { convert: ["res", "mag", 30] }, "30 % de ta Résistance s'ajoute à ta Magie."),
  P("sa-jugement", "Jugement", ["sacre"], "mod", { boss: true }, { dmg: 25 }, "+25 % de dégâts contre les boss."),
  P("sa-grace", "Grâce", ["sacre", "barriere"], "skill", null, { healTeam: { mag: 0.2 } }, "Après une compétence : soigne l'équipe (0,2 × Magie). 1 fois tous les 2 tours.", "tw", { cd: 2 }),
  P("sa-aura", "Aura bénie", ["sacre", "barriere"], "start", null, { shieldTeam: { maxHp: 10 } }, "Au 1er tour : bouclier pour toute l'équipe (10 % de tes PV max)."),
  P("sa-martyr", "Martyr", ["sacre"], "allyDown", null, { healTeam: { maxHp: 10 } }, "Quand un allié tombe : soigne l'équipe (10 % de tes PV max)."),
  P("sa-zele", "Zèle", ["sacre"], "hit", { chance: 20 }, { bonus: { mag: 0.5 }, el: "sacre" }, "Chaque coup a 20 % de chance d'ajouter un éclat sacré (0,5 × Magie)."),
  P("sa-sanct", "Sanctuaire", ["sacre"], "guard", { meLow: 50 }, { reduce: 20 }, "Sous 50 % de PV : −20 % de dégâts subis."),
  P("sa-lumiere", "Lumière intérieure", ["sacre"], "always", null, { stat: { res: 4, mag: 2 } }, "+4 Résistance, +2 Magie."),
  P("sa-key", "Inquisition", ["sacre"], "hit", null, { bonus: { res: 0.5 }, el: "sacre" }, "NŒUD CLÉ : chaque coup ajoute 0,5 × Résistance en dégâts Sacrés (tes soins −50 % : voir « Inquisition, le prix »).", "k"),
  P("sa-key2", "Inquisition, le prix", ["sacre"], "always", null, { rule: { healPct: -50 } }, "Tes soins sont réduits de 50 %.", ""),

  // ---------------- ÉPINES ----------------
  P("ep-acier", "Peau d'acier", ["epines"], "always", null, { rule: { thornsDef: 25 } }, "Quand on te frappe, tu renvoies 25 % de ta Défense."),
  P("ep-riposte", "Riposte", ["epines"], "hurt", { chance: { b: 20, def: 0.2 } }, { extra: 60 }, "Quand on te frappe : 20 % (+0,2 % par Défense) de chance de riposter (60 %)."),
  P("ep-defi", "Défi", ["epines"], "start", null, { taunt: 2 }, "Au 1er tour : provoque les ennemis (2 tours)."),
  P("ep-provoc", "Hérisson provocateur", ["epines"], "always", null, { rule: { thornsTaunt: 100 } }, "Tes épines de Défense sont ×2 pendant ta Provocation."),
  P("ep-pointes", "Pointes", ["epines"], "always", null, { rule: { thorns: 15 } }, "Tu renvoies 15 % des dégâts reçus."),
  P("ep-mur", "Mur", ["epines"], "guard", null, { reduce: { def: 0.15 } }, "−0,15 % de dégâts subis par point de Défense."),
  P("ep-marteau", "Marteau-bouclier", ["epines"], "always", null, { convert: ["def", "str", 30] }, "30 % de ta Défense s'ajoute à ta Force."),
  P("ep-colere", "Colère contenue", ["epines", "charges"], "hurt", null, { ch: 1 }, "Quand on te frappe : +1 charge."),
  P("ep-repr", "Représailles", ["epines", "berserk"], "hurt", { meLow: 50 }, { buff: 25 }, "Frappé sous 50 % de PV : +25 % de dégâts (2 tours)."),
  P("ep-key", "Forteresse vivante", ["epines"], "always", null, { rule: { thornsDef: 60, hpPct: 30 }, stat: { spd: -8 } }, "NŒUD CLÉ : renvoie 60 % de ta Défense et +30 % de PV, mais −8 Vitesse.", "k"),

  // ---------------- BERSERK ----------------
  P("be-rage", "Rage", ["berserk"], "mod", null, { dmg: { lost: 1 } }, "+1 % de dégâts par % de PV perdu."),
  P("be-soif", "Soif de sang", ["berserk"], "hit", { meLow: 30 }, { heal: { dmg: 15 } }, "Sous 30 % de PV : chaque coup soigne 15 % des dégâts."),
  P("be-survie", "Dernier souffle", ["berserk"], "always", null, { rule: { survive: 1 } }, "Une fois par combat, survit à un coup mortel avec 1 PV."),
  P("be-frenesie", "Frénésie", ["berserk"], "kill", null, { buff: 20 }, "Une élimination : +20 % de dégâts (2 tours)."),
  P("be-chaud", "Sang chaud", ["berserk"], "hurt", null, { buff: 10 }, "Quand on te frappe : +10 % de dégâts (2 tours)."),
  P("be-tenace", "Tenace", ["berserk"], "guard", { meLow: 30 }, { reduce: 25 }, "Sous 30 % de PV : −25 % de dégâts subis."),
  P("be-cri", "Cri de guerre", ["berserk"], "start", null, { buffTeam: 15 }, "Au 1er tour : +15 % de dégâts pour toute l'équipe (2 tours)."),
  P("be-massacre", "Massacre", ["berserk"], "kill", null, { cleave: 70 }, "Une élimination : frappe aussitôt un autre ennemi (70 %)."),
  P("be-colosse", "Colosse", ["berserk", "epines"], "always", null, { rule: { hpPct: 20 } }, "+20 % de PV."),
  P("be-key", "Berserk", ["berserk"], "always", null, { rule: { dmgPct: 40, takenPct: 30 } }, "NŒUD CLÉ : +40 % de dégâts, mais +30 % de dégâts subis.", "k"),

  // ---------------- VITESSE ----------------
  P("vi-rafale", "Rafale", ["vitesse"], "always", null, { rule: { spdSwing: 12 } }, "+1 coup par 12 de Vitesse d'écart avec la cible (3 max)."),
  P("vi-contre", "Contre-attaque", ["vitesse"], "dodge", null, { extra: 60 }, "Quand tu esquives : contre-attaque (60 %)."),
  P("vi-danse", "Pas de danse", ["vitesse"], "always", null, { rule: { dodge: 8 } }, "+8 d'esquive."),
  P("vi-eclair", "Éclair", ["vitesse"], "always", null, { rule: { firstTwice: 1 } }, "Tu agis 2 fois au 1er tour."),
  P("vi-elan", "Élan", ["vitesse"], "mod", null, { dmg: { spdDiff: 1 } }, "+1 % de dégâts par point de Vitesse d'écart avec la cible."),
  P("vi-vent", "Vent porteur", ["vitesse"], "always", null, { convert: ["spd", "lck", 30] }, "30 % de ta Vitesse s'ajoute à ta Chance."),
  P("vi-ralenti", "Croc-en-jambe", ["vitesse"], "hit", { chance: 25 }, { st: "slow" }, "Chaque coup a 25 % de chance de poser Lenteur (−10 Vitesse)."),
  P("vi-feinte", "Feinte", ["vitesse", "charges"], "dodge", null, { ch: 1 }, "Quand tu esquives : +1 charge."),
  P("vi-insaisi", "Insaisissable", ["vitesse"], "guard", { faster: true }, { reduce: 15 }, "−15 % de dégâts subis des ennemis plus lents que toi."),
  P("vi-key", "Vitesse pure", ["vitesse"], "always", null, { rule: { zeroDef: 1, dmgSpd: 1 } }, "NŒUD CLÉ : ta Défense compte comme 0, mais +1 % de dégâts par point de Vitesse.", "k"),

  // ---------------- CHARGES ----------------
  P("chg-accu", "Accumulation", ["charges"], "hit", null, { ch: 1 }, "Chaque coup donne 1 charge (10 max)."),
  P("chg-decharge", "Décharge", ["charges"], "preskill", null, { spend: 15 }, "Une compétence dépense toutes tes charges : +15 % de dégâts par charge."),
  P("chg-cap", "Réservoir", ["charges"], "always", null, { rule: { chMax: 5 } }, "+5 charges max."),
  P("chg-crit", "Étincelle", ["charges", "crit"], "crit", null, { ch: 1 }, "Un critique donne 1 charge."),
  P("chg-garde", "Charges protectrices", ["charges", "barriere"], "guard", null, { reduce: { ch: 2 } }, "−2 % de dégâts subis par charge."),
  P("chg-puiss", "Puissance accumulée", ["charges"], "mod", null, { dmg: { ch: 3 } }, "+3 % de dégâts par charge."),
  P("chg-tour", "Méditation", ["charges"], "turn", null, { ch: 1 }, "Au début de chacun de tes tours : +1 charge."),
  P("chg-surch", "Surcharge", ["charges"], "hit", { ch: 10 }, { st: "stun" }, "Avec 10 charges ou plus, tes coups étourdissent."),
  P("chg-recycl", "Recyclage", ["charges"], "preskill", { ch: 5 }, { cdr: 1 }, "Une compétence lancée avec 5 charges ou plus : −1 tour de recharge aux autres."),
  P("chg-key", "Réacteur", ["charges"], "always", null, { rule: { chMax: 10, chStart: 10, dmgPct: -15 } }, "NŒUD CLÉ : +10 charges max et 10 charges au départ, mais −15 % de dégâts.", "k"),

  // ---------------- BARRIÈRE ----------------
  P("ba-surplus", "Excédent", ["barriere"], "heal", { over: true }, { shieldD: { over: 100 } }, "Le soin en trop devient un bouclier sur l'allié soigné."),
  P("ba-plein", "Aplomb", ["barriere"], "mod", { barrier: true }, { dmg: 20 }, "+20 % de dégâts tant que tu as un bouclier."),
  P("ba-eclat", "Éclat", ["barriere"], "barrier", null, { smite: { maxHp: 12 } }, "Quand ton bouclier se brise : il frappe un ennemi (12 % de tes PV max)."),
  P("ba-depart", "Égide", ["barriere"], "always", null, { rule: { shieldStart: 20 } }, "Bouclier de 20 % de tes PV max au début du combat."),
  P("ba-regen", "Régénération arcanique", ["barriere"], "turn", null, { shield: { res: 0.5 } }, "Au début de tes tours : bouclier de 0,5 × Résistance (1 tour sur 2).", "tw", { cd: 2 }),
  P("ba-sacrifice", "Sursaut", ["barriere", "berserk"], "hurt", { meLow: 40 }, { shield: { maxHp: 30 } }, "Une fois par combat, sous 40 % de PV : bouclier de 30 % de tes PV max.", "tw", { once: true }),
  P("ba-mage", "Sort protecteur", ["barriere"], "skill", null, { shield: { mag: 0.4 } }, "Après une compétence : bouclier de 0,4 × Magie."),
  P("ba-equipe", "Rempart collectif", ["barriere"], "start", null, { shieldTeam: { maxHp: 8 } }, "Au 1er tour : bouclier pour toute l'équipe (8 % de tes PV max)."),
  P("ba-kill", "Âme captive", ["barriere"], "kill", null, { shield: { maxHp: 5 } }, "Une élimination : bouclier de 5 % de tes PV max."),
  P("ba-key", "Égide arcanique", ["barriere"], "always", null, { rule: { shieldStart: 50, healPct: -50 } }, "NŒUD CLÉ : bouclier de 50 % des PV max au départ, mais tes soins −50 %.", "k"),

  // ---------------- INVOCATION ----------------
  P("in-necro", "Nécromancie", ["invoc"], "kill", null, { summon: 30 }, "Une élimination invoque un spectre (30 % de tes stats). 1 fois par tour.", "tw", { cd: 1 }),
  P("in-depart", "Gardien spectral", ["invoc"], "start", null, { summon: 20 }, "Au 1er tour : invoque un spectre (20 % de tes stats)."),
  P("in-fort", "Liens d'âme", ["invoc"], "always", null, { rule: { spectrePct: 20 } }, "Tes spectres ont +20 % de tes stats."),
  P("in-explose", "Spectres instables", ["invoc"], "allyDown", { spectre: true }, { smiteAll: { mag: 0.6 } }, "Quand un spectre tombe : il explose sur tous les ennemis (0,6 × Magie)."),
  P("in-lien", "Siphon spectral", ["invoc", "barriere"], "allyDown", { spectre: true }, { heal: { maxHp: 8 } }, "Quand un spectre tombe : tu récupères 8 % de tes PV max."),
  P("in-legion", "Légion", ["invoc"], "always", null, { rule: { spectreMax: 2 } }, "+2 spectres max par combat."),
  P("in-hurt", "Âmes vengeresses", ["invoc"], "hurt", { chance: 15 }, { summon: 15 }, "Quand on te frappe : 15 % de chance d'invoquer un spectre (15 %)."),
  P("in-errant", "Âmes errantes", ["invoc"], "skill", null, { summon: 20 }, "Après une compétence : invoque un spectre (20 %). 1 fois tous les 3 tours.", "tw", { cd: 3 }),
  P("in-key", "Seigneur des morts", ["invoc"], "always", null, { rule: { spectrePct: 40, spectreMax: 2, dmgPct: -30 } }, "NŒUD CLÉ : spectres +40 % et +2 max, mais −30 % de tes propres dégâts.", "k"),

  // ---------------- UNIQUES (src "u": only on unique weapons and unique armour sets) ----------------
  // ---------------- COMMANDEMENT (soutien) ----------------
  // weapons / armour rolls, enchantments and jewels (not on the tree: its notables stay as they are)
  P("cmd-ordre", "Ordre d'attaque", ["cmd"], "turn", null, { boost: { b: 15, mag: 0.4, lck: 0.3 }, turns: 2 }, "À ton tour (toutes les 3 tours) : ton allié le plus fort gagne +15 % de dégâts (+0,4 % par Magie, +0,3 % par Chance) pendant 2 tours.", "tw", { cd: 2 }),
  P("cmd-ferveur", "Ferveur", ["cmd", "charges"], "skill", null, { boostCh: 2 }, "Après une de tes compétences : ton allié le plus fort gagne 2 charges.", "tw"),
  P("cmd-egide", "Égide du champion", ["cmd", "barriere"], "start", null, { boostShield: { maxHp: 25, res: 1 } }, "Au début du combat : barrière de 25 % de tes PV max (+ Résistance) sur ton allié le plus fort.", "tw"),
  P("cmd-tempo", "Tempo", ["cmd", "vitesse"], "turn", { chance: 30 }, { boostCd: 1 }, "À ton tour : 30 % de chance de réduire de 1 la recharge des compétences de ton allié le plus fort.", "tw"),
  P("cmd-cible", "Désigner la cible", ["cmd", "ombre"], "hit", { chance: 35 }, { st: "mark", turns: 2 }, "Au coup : 35 % de chance de poser Éclipse (+30 % de dégâts subis) pour que ton équipe en profite.", "tw"),
  P("cmd-aura", "Aura de bataille", ["cmd"], "start", null, { buffTeam: { b: 10, lck: 0.2 }, turns: 3 }, "Au début du combat : toute l'équipe gagne +10 % de dégâts (+0,2 % par Chance) pendant 3 tours.", "tw"),
  P("cmd-lien", "Lien de vie", ["cmd", "sacre"], "heal", null, { boost: { b: 10, mag: 0.2 }, turns: 2 }, "Quand tu soignes : ton allié le plus fort gagne +10 % de dégâts (+0,2 % par Magie).", "tw", { cd: 1 }),
  P("cmd-relais", "Relais", ["cmd"], "buffed", null, { boostCh: 1 }, "Quand un allié te renforce : ton allié le plus fort gagne aussi 1 charge.", "tw", { cd: 1 }),
  // tree v3: more SUPPORT notables (the "battlebot" branch) and its keystones
  P("cmd-regarde", "Regarde comme je fais", ["cmd"], "start", null, { boost: { b: 10, str: 0.25, mag: 0.25 }, turns: 3 }, "Au début du combat : ton allié le plus fort gagne +10 % de dégâts (+0,25 % par point de ta Force et de ta Magie) pendant 3 tours."),
  P("cmd-plan", "Un plan solide", ["cmd"], "skill", null, { cdr: 1, boostCd: 1 }, "Après une de tes compétences : −1 tour de recharge à tes autres compétences et à celles de ton allié le plus fort (1 fois tous les 2 tours).", "tw", { cd: 2 }),
  P("cmd-etendard", "Étendard de guerre", ["cmd"], "start", null, { buffTeam: 12, turns: 3 }, "Au début du combat : toute l'équipe gagne +12 % de dégâts pendant 3 tours."),
  P("cmd-presence", "Présence élargie", ["cmd", "barriere"], "start", null, { shieldTeam: { maxHp: 6 } }, "Au début du combat : toute l'équipe gagne un bouclier de 6 % de tes PV max."),
  P("cmd-hymne", "Hymne", ["cmd"], "turn", null, { buffTeam: 8, turns: 2 }, "Tous les 3 tours : toute l'équipe gagne +8 % de dégâts (2 tours).", "tw", { cd: 3 }),
  P("cmd-sacrifice", "Sacrifice calculé", ["cmd"], "start", null, { boost: 20, turns: 4 }, "Tu fais −10 % de dégâts ; au début du combat, ton allié le plus fort gagne +20 % de dégâts (4 tours).", "tw", { also: { rule: { dmgPct: -10 } } }),
  P("cmd-souffle", "Second souffle", ["cmd", "barriere"], "allyDown", null, { boostShield: { maxHp: 15 } }, "Quand un allié tombe : ton allié le plus fort reçoit un bouclier de 15 % de tes PV max."),
  P("cmd-cadence", "Cadence", ["cmd", "charges"], "turn", null, { boostCh: 1 }, "Tous les 3 tours : ton allié le plus fort gagne 1 charge.", "tw", { cd: 3 }),
  P("cmd-bataille", "Ordre de bataille", ["cmd"], "start", null, { boost: 10, turns: 1, boostCd: 1 }, "Au début du combat : ton allié le plus fort gagne +10 % de dégâts et −1 tour de recharge."),
  P("cmd-ralliement", "Point de ralliement", ["cmd"], "buffed", null, { boost: 8, turns: 2 }, "Quand un allié te renforce : ton allié le plus fort gagne +8 % de dégâts (2 tours).", "tw", { cd: 1 }),
  P("cmd-key", "Battlebot", ["cmd"], "always", null, { rule: { battlebot: 1 } }, "NŒUD CLÉ : tes coups ne font plus de dégâts directs, mais tes passifs Commandement sont 2 fois plus forts. Le reste marche toujours : renvois (Épines), saignements, brûlures, poisons, spectres.", "k"),
  P("cmd-key2", "Chef d'orchestre", ["cmd"], "always", null, { rule: { boostAll: 1 } }, "NŒUD CLÉ : tes renforts « allié le plus fort » touchent TOUTE l'équipe, à 60 % de leur force.", "k"),
  P("cmd-key3", "Conduit", ["cmd", "charges"], "always", null, { rule: { conduit: 1 } }, "NŒUD CLÉ : toutes les charges que tu gagnes vont à ton allié le plus fort.", "k"),
  P("be-key2", "Canon de verre", ["berserk"], "always", null, { rule: { dmgPct: 60, hpPct: -40 } }, "NŒUD CLÉ : +60 % de dégâts, mais −40 % de PV.", "k"),
  // ---------------- BRIDGES (tree v3): 2 notables on each border between 2 families, they count for both ----------------
  P("br-bastion", "Bastion d'ordre", ["epines", "cmd"], "hurt", null, { boost: 6, turns: 2 }, "Quand on te frappe : ton allié le plus fort gagne +6 % de dégâts (2 tours). 1 fois par tour.", "b", { cd: 1 }),
  P("br-garde", "Garde du corps", ["epines", "cmd"], "start", null, { boostShield: { def: 1 } }, "Au début du combat : ton allié le plus fort reçoit un bouclier égal à ta Défense.", "b"),
  P("br-benediction", "Bénédiction de guerre", ["cmd", "sacre"], "heal", null, { boostCh: 1 }, "Quand tu soignes : ton allié le plus fort gagne 1 charge (1 fois par tour).", "b", { cd: 1 }),
  P("br-aumonier", "Aumônier", ["cmd", "sacre"], "turn", null, { healTeam: { mag: 0.15 } }, "Tous les 2 tours : soigne toute l'équipe (0,15 × Magie).", "b", { cd: 2 }),
  P("br-anges", "Anges gardiens", ["sacre", "invoc"], "start", null, { summon: 15, shieldTeam: { maxHp: 5 } }, "Au 1er tour : invoque un spectre (15 % de tes stats) et donne à l'équipe un bouclier de 5 % de tes PV max.", "b"),
  P("br-ames", "Lumière des âmes", ["sacre", "invoc"], "allyDown", { spectre: true }, { healTeam: { maxHp: 5 } }, "Quand un spectre tombe : soigne toute l'équipe (5 % de tes PV max).", "b"),
  P("br-batterie", "Batterie vivante", ["invoc", "charges"], "allyDown", { spectre: true }, { ch: 2 }, "Quand un spectre tombe : +2 charges.", "b"),
  P("br-decharge", "Décharge spectrale", ["invoc", "charges"], "preskill", { ch: 5 }, { summon: 20 }, "Une compétence lancée avec 5 charges ou plus invoque un spectre (20 %). 1 fois tous les 2 tours.", "b", { cd: 2 }),
  P("br-arc", "Arc électrique", ["charges", "chaine"], "chain", { chance: 25 }, { ch: 1 }, "Tes éclairs rebondissent 1 fois de plus ; chaque rebond : 25 % de chance de +1 charge.", "b", { also: { rule: { chain: 1 } } }),
  P("br-condensateur", "Condensateur", ["charges", "chaine"], "mod", { ch: 10 }, { dmg: 25 }, "Avec 10 charges ou plus : +25 % de dégâts.", "b"),
  P("br-foudre-noire", "Foudre noire", ["chaine", "ombre"], "chain", null, { st: "curse", turns: 2 }, "Chaque rebond d'éclair maudit l'ennemi touché.", "b"),
  P("br-orage", "Orage maudit", ["chaine", "ombre"], "mod", { tSt: "curse", el: "foudre" }, { dmg: 25 }, "Tes coups de Foudre : +25 % de dégâts contre les cibles maudites.", "b"),
  P("br-hiver", "Hiver maudit", ["ombre", "gel"], "hit", { tSt: "curse", chance: 25 }, { st: "chill" }, "Au coup sur une cible maudite : 25 % de chance de la ralentir.", "b"),
  P("br-givre-ame", "Givre d'âme", ["ombre", "gel"], "kill", { tSt: "freeze" }, { heal: { maxHp: 6 } }, "Tuer une cible gelée soigne 6 % de tes PV max.", "b"),
  P("br-venin-glace", "Venin glacé", ["gel", "poison"], "hit", { tSt: "chill", chance: 35 }, { st: "poison", n: 2 }, "Au coup sur une cible ralentie : 35 % de chance d'ajouter 2 doses de poison.", "b"),
  P("br-sang-froid", "Sang-froid toxique", ["gel", "poison"], "hit", { tSt: "poison", chance: 25 }, { st: "chill" }, "Au coup sur une cible empoisonnée : 25 % de chance de la ralentir.", "b"),
  P("br-point-vital", "Point vital", ["poison", "crit"], "crit", null, { st: "poison", n: 2 }, "Tes critiques ajoutent 2 doses de poison.", "b"),
  P("br-toxine", "Toxine révélatrice", ["poison", "crit"], "mod", { tSt: "poison" }, { crit: 15 }, "+15 % de critique contre les cibles empoisonnées.", "b"),
  P("br-coup-eclair", "Coup éclair", ["crit", "vitesse"], "mod", { faster: true }, { crit: 15 }, "+15 % de critique contre les ennemis plus lents que toi.", "b"),
  P("br-danse", "Danse mortelle", ["crit", "vitesse"], "crit", null, { buff: 10 }, "Après un critique : +10 % de dégâts (2 tours).", "b"),
  P("br-lacerations", "Lacérations", ["vitesse", "sang"], "dodge", null, { st: "bleed" }, "Quand tu esquives : l'attaquant saigne.", "b"),
  P("br-course", "Course sanglante", ["vitesse", "sang"], "mod", { tSt: "bleed", faster: true }, { dmg: 20 }, "+20 % de dégâts contre une cible qui saigne et plus lente que toi.", "b"),
  P("br-frenesie", "Frénésie sanglante", ["sang", "berserk"], "mod", { meLow: 50, tSt: "bleed" }, { dmg: 25 }, "Sous 50 % de PV : +25 % de dégâts contre les cibles qui saignent.", "b"),
  P("br-soif", "Soif", ["sang", "berserk"], "hit", { tSt: "bleed" }, { heal: { dmg: 8 } }, "Au coup sur une cible qui saigne : soigne 8 % des dégâts.", "b"),
  P("br-rage-ardente", "Rage ardente", ["berserk", "feu"], "hurt", { chance: 30 }, { st: "burn" }, "Quand on te frappe : 30 % de chance de brûler l'attaquant.", "b"),
  P("br-brasier", "Brasier intérieur", ["berserk", "feu"], "mod", { meLow: 50, tSt: "burn" }, { dmg: 25 }, "Sous 50 % de PV : +25 % de dégâts contre les cibles qui brûlent.", "b"),
  P("br-flammes", "Bouclier de flammes", ["feu", "barriere"], "hurt", { barrier: true }, { st: "burn" }, "Quand on frappe ton bouclier : l'attaquant brûle.", "b"),
  P("br-forge", "Forge", ["feu", "barriere"], "status", { s: "burn" }, { shield: { maxHp: 2 } }, "Chaque brûlure que tu poses : bouclier de 2 % de tes PV max (1 fois par tour).", "b", { cd: 1 }),
  P("br-miroir", "Miroir", ["barriere", "epines"], "hurt", { barrier: true }, { bonus: { def: 0.4 } }, "Frappé tant que tu as un bouclier : tu renvoies 0,4 × Défense à l'attaquant.", "b"),
  P("br-rempart", "Rempart hérissé", ["barriere", "epines"], "start", null, { shield: { def: 1 } }, "Au début du combat : bouclier égal à ta Défense.", "b"),
  // ---------------- HIDDEN TEAM LINKS (data/links.js): given by the team's shape, src "l" ----------------
  P("lien-choeur", "Chœur des anges", ["cmd"], "always", null, { rule: { dmgPct: 30, skillPower: 15 } }, "LIEN : le carry d'une équipe de soutiens fait +30 % de dégâts et ses compétences +15 %.", "l"),
  P("lien-rempart", "Mur et lumière", ["barriere"], "always", null, { rule: { takenPct: -12 } }, "LIEN : toute l'équipe subit 12 % de dégâts en moins.", "l"),
  P("lien-meute", "La meute", ["berserk"], "always", null, { rule: { dmgPct: 10 } }, "LIEN : toute l'équipe fait +10 % de dégâts.", "l"),
  P("lien-malefice", "Maléfice partagé", ["ombre"], "mod", { tAny: true }, { dmg: 15 }, "LIEN : +15 % de dégâts contre une cible qui a un statut.", "l"),
  P("lien-ciel", "Ciel et terre", ["vitesse"], "always", null, { rule: { dodge: 10 } }, "LIEN : les volants gagnent +10 d'esquive.", "l"),
  P("lien-eclair", "Vif comme l'éclair", ["vitesse"], "always", null, { stat: { spd: { b: 3 } } }, "LIEN : toute l'équipe gagne +3 Vitesse.", "l"),
  P("lien-garde", "Garde du corps", ["barriere"], "always", null, { rule: { shieldStart: 25 } }, "LIEN : le Nuker commence le combat avec une barrière de 25 % de ses PV.", "l"),
  P("lien-eclipse", "Éclipse totale", ["charges"], "always", null, { rule: { chStart: 4 } }, "LIEN : le carry commence le combat avec 4 charges.", "l"),
  P("lien-chasse", "Chasseurs", ["crit"], "mod", null, { crit: 8 }, "LIEN : +8 % de critique pour toute l'équipe.", "l"),
  // ---------------- KITS: the signature passives of one special unit (data/roster.js "kit") ----------------
  P("kit-grace", "Grâce volée", ["charges", "cmd"], "buffed", null, { ch: 1 }, "KIT : chaque renfort reçu d'un allié lui donne 1 charge d'Éclipse. Chaque charge : +5 % de dégâts.", "u", { also: { rule: { chDmg: 5 } } }),
  P("kit-coeur", "Cœur d'éclipse", ["charges"], "hit", null, { ch: 1 }, "KIT : chaque coup qui touche donne 1 charge d'Éclipse (10 max). Ses coups normaux alternent Sacré et Ombre.", "u"),
  P("kit-halo", "Halo brisé", ["sacre", "ombre"], "mod", { tAny: true }, { dmg: 30 }, "KIT : +30 % de dégâts contre une cible qui a un statut (Éclipse, Malédiction…).", "u"),
  P("kit-aile", "Aile noire", ["crit"], "always", null, { rule: { focus: 8 } }, "KIT : chaque coup d'affilée sur la même cible : +8 % de dégâts (jusqu'à 6 fois, +48 %). En changeant de cible, elle garde la moitié de ses cumuls.", "u"),
  // SIGNATURE: Sceptre du Crépuscule (data/uniques.js)
  P("u-crep-lumiere", "Lumière fracturée", ["sacre", "ombre"], "skill", null, { stack: { pct: 8, max: 5 } }, "UNIQUE : chaque compétence lancée donne +8 % de dégâts jusqu'à la fin du combat (5 fois max : +40 %).", "u", { also: { rule: { skillPower: 10 } } }),
  P("u-crep-dualite", "Dualité", ["sacre", "ombre"], "mod", { el: ["sacre", "ombre"] }, { dmg: 25 }, "UNIQUE : +25 % de dégâts avec les coups Sacrés et d'Ombre.", "u"),
  P("u-crep-eclipse", "Crépuscule partagé", ["charges"], "always", { tag: "eclipse" }, { rule: { chMax: 5, chStart: 3, chDmg: 3, echo: 50 } }, "SIGNATURE (Ophélia seulement) : +3 % de dégâts de plus par charge d'Éclipse (jusqu'à 15 charges, 3 au début du combat). Son Jugement lancé à 10 charges ou plus frappe une 2e fois à 50 %.", "u"),
  P("u-lame-givre", "Morsure du Givre", ["gel"], "hit", { tSt: "chill", chance: 50 }, { st: "freeze" }, "UNIQUE : 1 coup sur 2 gèle une cible ralentie.", "u"),
  P("u-croc-braise", "Braise vive", ["feu", "crit"], "crit", null, { st: "burn", spread: 1 }, "UNIQUE : tes critiques brûlent, et la brûlure saute sur un autre ennemi.", "u"),
  P("u-lance-aube", "Première lumière", ["sacre", "barriere"], "start", null, { shieldTeam: { maxHp: 15 }, buffTeam: 15 }, "UNIQUE : au 1er tour, toute l'équipe gagne un bouclier (15 % de tes PV max) et +15 % de dégâts.", "u"),
  P("u-pique-gardien", "Gardien éternel", ["epines", "barriere"], "turn", null, { taunt: 2, shield: { def: 1 } }, "UNIQUE : chaque tour, tu provoques et tu gagnes un bouclier égal à ta Défense.", "u"),
  P("u-hache-titan", "Force du Titan", ["berserk"], "mod", null, { dmg: { hp: 0.5 } }, "UNIQUE : +0,5 % de dégâts par point de PV (stat).", "u"),
  P("u-fendeuse-orage", "Orage", ["chaine", "vitesse"], "hit", { chance: 35 }, { bonus: { spd: 0.8 }, el: "foudre", st: "shock" }, "UNIQUE : 35 % de chance qu'un éclair suive le coup (0,8 × Vitesse) et choque.", "u"),
  P("u-arc-lune", "Clair de lune", ["crit"], "mod", null, { pierce: 40, critMult: 100 }, "UNIQUE : tes critiques font ×4 et tes coups ignorent 40 % de la protection.", "u"),
  P("u-arc-vent-noir", "Vent noir", ["vitesse"], "always", null, { rule: { spdSwing: 8, dodge: 10 } }, "UNIQUE : +1 coup par 8 de Vitesse d'écart, +10 d'esquive.", "u"),
  P("u-grimoire-isolde", "Malédiction d'Isolde", ["ombre"], "kill", { tSt: "curse" }, { stAll: "curse", turns: 3, ch: 2 }, "UNIQUE : tuer une cible maudite maudit tous les ennemis et donne 2 charges.", "u"),
  P("u-codex-liriel", "Savoir interdit", ["charges"], "skill", null, { cdr: 2 }, "UNIQUE : après une compétence, les autres se rechargent 2 tours plus vite.", "u"),
  P("u-baton-aurore", "Aurore", ["sacre", "barriere"], "heal", { over: true }, { shieldTeam: { over: 50 } }, "UNIQUE : la moitié du soin en trop devient un bouclier pour toute l'équipe.", "u"),
  P("u-sceptre-glacier", "Blizzard éternel", ["gel"], "start", null, { stAll: "chill", turns: 4 }, "UNIQUE : au 1er tour, ralentit tous les ennemis (4 tours).", "u"),
  // set "Écailles du dragon"
  P("u-dragon-casque", "Regard du dragon", ["feu"], "guard", { el: "feu" }, { reduce: 60 }, "UNIQUE : −60 % de dégâts de Feu subis.", "u"),
  P("u-dragon-plastron", "Cœur du dragon", ["feu"], "always", null, { rule: { hpPct: 15, burnMax: 1 } }, "UNIQUE : +15 % de PV, brûlure +1 cumul.", "u"),
  P("u-dragon-gants", "Griffes ardentes", ["feu"], "hit", { chance: 30 }, { st: "burn" }, "UNIQUE : 30 % de chance de brûler à chaque coup.", "u"),
  P("u-dragon-bottes", "Pas de cendre", ["feu", "vitesse"], "always", null, { rule: { burnTurns: 1 }, stat: { spd: 2 } }, "UNIQUE : brûlures +1 tour, +2 Vitesse.", "u"),
  P("set-dragon-2", "Dragon (2 pièces)", ["feu"], "mod", { tSt: "burn" }, { dmg: 30 }, "PANOPLIE : +30 % de dégâts contre les cibles qui brûlent.", "u"),
  P("set-dragon-4", "Dragon (4 pièces)", ["feu"], "kill", { tSt: "burn" }, { explode: { tMaxHp: 25 }, el: "feu", spread: "all" }, "PANOPLIE : une cible qui brûle explose en mourant (25 % de ses PV max) et enflamme tout son groupe.", "u"),
  // set "Rempart"
  P("u-rempart-casque", "Heaume du défi", ["epines"], "start", null, { taunt: 3 }, "UNIQUE : provoque les ennemis pendant 3 tours au début du combat.", "u"),
  P("u-rempart-plastron", "Cuirasse hérissée", ["epines"], "always", null, { rule: { thornsDef: 40 } }, "UNIQUE : renvoie 40 % de ta Défense à chaque coup reçu.", "u"),
  P("u-rempart-gants", "Poings de fer", ["epines"], "hurt", { chance: 30 }, { extra: 80 }, "UNIQUE : 30 % de chance de riposter (80 %) quand on te frappe.", "u"),
  P("u-rempart-bottes", "Ancrage", ["epines"], "always", null, { stat: { def: 4 }, rule: { thorns: 10 } }, "UNIQUE : +4 Défense, renvoie 10 % des dégâts.", "u"),
  P("set-rempart-2", "Rempart (2 pièces)", ["epines"], "always", null, { rule: { hpPct: 25 } }, "PANOPLIE : +25 % de PV.", "u"),
  P("set-rempart-4", "Rempart (4 pièces)", ["epines", "barriere"], "hurt", null, { shield: { def: 0.5 } }, "PANOPLIE : chaque coup reçu te donne un bouclier (0,5 × Défense).", "u"),
  // set "Ombre du vent"
  P("u-vent-casque", "Capuche du vent", ["ombre", "vitesse"], "dodge", null, { st: "curse" }, "UNIQUE : esquiver maudit l'attaquant.", "u"),
  P("u-vent-plastron", "Manteau d'ombre", ["vitesse"], "always", null, { rule: { dodge: 10 } }, "UNIQUE : +10 d'esquive.", "u"),
  P("u-vent-gants", "Mains furtives", ["vitesse"], "always", null, { rule: { spdSwing: 10 } }, "UNIQUE : +1 coup par 10 de Vitesse d'écart.", "u"),
  P("u-vent-bottes", "Pas du vent", ["vitesse"], "always", null, { stat: { spd: 5 }, rule: { firstTwice: 1 } }, "UNIQUE : +5 Vitesse, tu agis 2 fois au 1er tour.", "u"),
  P("set-vent-2", "Vent (2 pièces)", ["vitesse"], "mod", null, { dmg: { spdDiff: 1.5 } }, "PANOPLIE : +1,5 % de dégâts par point de Vitesse d'écart.", "u"),
  P("set-vent-4", "Vent (4 pièces)", ["vitesse"], "dodge", null, { extra: 100 }, "PANOPLIE : chaque esquive déclenche une contre-attaque (100 %).", "u"),
];

// a keystone can bring a second passive (its price)
const KEY_EXTRA = { "sa-key": ["sa-key2"] };

const BY_ID = {};
LIST.forEach((p) => { BY_ID[p.id] = p; });
const bySrc = (c) => LIST.filter((p) => p.src.includes(c));
// short form for the phone
const info = () => ({ families: FAMILIES, list: Object.fromEntries(LIST.map((p) => [p.id, { name: p.name, fam: p.fam, text: p.text, key: p.src === "k" }])) });

module.exports = { FAMILIES, LIST, BY_ID, KEY_EXTRA, bySrc, info };
