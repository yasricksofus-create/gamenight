// ascend.js -- Gacha MAX: ASCENDANCES v2 (as in Path of Exile 2). Tree v3, déc. 2026.
// Game data (games/gachamax/), read by lib/save.js and server.js (actions trial, ascend,
// ascTake, ascReset). The phone receives them in info.ascend.
//
// Each STARTING GROUP of the tree (lib/tree.js SECTORS) has 2 Ascendances; the hero picks ONE.
// Unlock: level 30, then win the ÉPREUVE (the hero ALONE against a trial guardian).
// POINTS: 4 Épreuves x 2 points = 8 (I: the solo Épreuve, II / III / IV: the dungeon record
// reaches floor 25 / 40 / 60). Every notable costs 2 points -> 4 notables out of 16.
// An Ascendance = 4 branches: notable 1 -> notable 2 -> ONE of two final notables (they exclude
// each other). Every notable is a passive (same format as data/passives.js, src "a") and its
// text says exactly what the combat engine does.
const PS = require("./passives");

const N = (name, when, cond, fx, text, extra) => ({ name, when, cond: cond || null, fx: fx || {}, text, extra });
const R = (rule) => ({ rule });
// [id, group (lib/tree.js SECTORS id), name, role, short text, 4 branches: [branch name, [A, B], [C1, C2]]]
const DEF = [
  ["archimage", "mages", "Archimage", "Nuker de sorts", "Compétences surpuissantes", [
    ["Arcanes", [N("Savoir interdit", "always", null, R({ skillPower: 20 }), "+20 % de puissance des compétences."), N("Double incantation", "always", null, R({ skillPower: 15, chStart: 2 }), "+15 % de puissance des compétences et 2 charges au début du combat.")],
      [N("Surcharge", "always", null, R({ skillPower: 45, takenPct: 15 }), "+45 % de puissance des compétences, mais +15 % de dégâts subis."), N("Flux continu", "skill", null, { cdr: 1 }, "Après une compétence : −1 tour de recharge aux autres (1 fois tous les 2 tours). +10 % de puissance des compétences.", { cd: 2, also: R({ skillPower: 10 }) })]],
    ["Foudre", [N("Conducteur", "always", null, R({ chain: 1 }), "Tes éclairs rebondissent 1 fois de plus."), N("Tonnerre", "always", null, R({ chainPct: 30 }), "+30 % de dégâts des rebonds.")],
      [N("Orage vivant", "turn", null, { smite: { mag: 0.6 }, el: "foudre" }, "À chacun de tes tours : un éclair frappe un ennemi au hasard (0,6 × Magie)."), N("Paratonnerre", "mod", { tSt: "shock" }, { dmg: 30 }, "+30 % de dégâts contre les cibles choquées.")]],
    ["Mana", [N("Réserve", "always", null, R({ chStart: 3 }), "3 charges au début du combat."), N("Catalyseur", "skill", null, { ch: 1 }, "Chaque compétence lancée : +1 charge.")],
      [N("Explosion arcanique", "preskill", null, { spend: 12 }, "Une compétence dépense toutes tes charges : +12 % de dégâts par charge."), N("Batterie", "always", null, R({ chDmg: 3 }), "+3 % de dégâts par charge.")]],
    ["Survie", [N("Bouclier de mana", "always", null, R({ shieldStart: 20 }), "Bouclier de 20 % de tes PV max au début du combat."), N("Clignement", "always", null, R({ dodge: 10 }), "+10 d'esquive.")],
      [N("Phylactère", "always", null, R({ survive: 1 }), "Une fois par combat, survit à un coup mortel avec 1 PV."), N("Égide", "turn", null, { shield: { maxHp: 8 } }, "Tous les 2 tours : bouclier de 8 % de tes PV max.", { cd: 2 })]],
  ]],
  ["necromant", "mages", "Nécromant", "Invocations et malédictions", "Une armée de spectres", [
    ["Légion", [N("Os animés", "start", null, { summon: 20 }, "Au 1er tour : invoque un spectre (20 % de tes stats)."), N("Armée des morts", "always", null, R({ spectrePct: 20 }), "Tes spectres ont +20 % de tes stats.")],
      [N("Seigneur des os", "always", null, R({ spectrePct: 35 }), "Tes spectres ont encore +35 % de tes stats."), N("Horde", "always", null, R({ spectreMax: 3 }), "+3 spectres max par combat.")]],
    ["Profanation", [N("Cadavre explosif", "allyDown", { spectre: true }, { smiteAll: { mag: 0.4 } }, "Quand un spectre tombe : il explose sur tous les ennemis (0,4 × Magie)."), N("Récolte", "kill", null, { ch: 1 }, "Chaque élimination : +1 charge.")],
      [N("Pacte d'os", "allyDown", { spectre: true }, { buff: 25 }, "Quand un spectre tombe : +25 % de dégâts (2 tours)."), N("Ossuaire", "kill", null, { summon: 20 }, "Une élimination invoque un spectre (20 %). 1 fois par tour.", { cd: 1 })]],
    ["Malédiction", [N("Toucher glacial", "hit", { chance: 20 }, { st: "curse" }, "Chaque coup a 20 % de chance de maudire."), N("Flétrir", "hit", { tSt: "curse" }, { sunder: 1 }, "Au coup sur une cible maudite : −1 Défense et Résistance (cumulable).")],
      [N("Mort lente", "mod", { tSt: "curse" }, { dmg: 25 }, "+25 % de dégâts contre les cibles maudites."), N("Peur", "hit", { tSt: "curse", chance: 30 }, { st: "weak" }, "Au coup sur une cible maudite : 30 % de chance de l'affaiblir (−20 % de dégâts).")]],
    ["Phylactère", [N("Âme liée", "always", null, R({ survive: 1 }), "Une fois par combat, survit à un coup mortel avec 1 PV."), N("Transfert", "allyDown", { spectre: true }, { heal: { maxHp: 8 } }, "Quand un spectre tombe : tu récupères 8 % de tes PV max.")],
      [N("Liche", "always", null, { rule: { noHeal: 1 }, stat: { mag: { mag: 0.4 } } }, "+40 % de Magie, mais aucun soin ne te touche."), N("Vampire d'âmes", "always", null, R({ leech: 10 }), "+10 % de vol de vie.")]],
  ]],
  ["vaudou", "chamanes", "Sorcier vaudou", "Debuff et malédictions", "Malédictions partout", [
    ["Malédictions", [N("Poupée", "start", null, { stAll: "curse", turns: 2 }, "Au 1er tour : maudit tous les ennemis (2 tours)."), N("Double malédiction", "hit", { tSt: "curse", chance: 30 }, { st: "weak" }, "Au coup sur une cible maudite : 30 % de chance de l'affaiblir aussi.")],
      [N("Pacte noir", "mod", { tSt: "curse" }, { dmg: 30 }, "+30 % de dégâts contre les cibles maudites."), N("Contagion", "kill", { tSt: "curse" }, { stAll: "curse", turns: 2 }, "Tuer une cible maudite maudit tous les ennemis (2 tours).")]],
    ["Esprits", [N("Totem", "start", null, { summon: 15 }, "Au 1er tour : invoque un esprit (spectre, 15 % de tes stats)."), N("Ancêtres", "always", null, R({ spectreMax: 1, spectrePct: 10 }), "+1 spectre max, et tes spectres ont +10 % de tes stats.")],
      [N("Danse des morts", "turn", null, { summon: 15 }, "Tous les 3 tours : invoque un spectre (15 %).", { cd: 3 }), N("Grand totem", "start", null, { buffTeam: 12, turns: 3 }, "Au début du combat : toute l'équipe +12 % de dégâts (3 tours).")]],
    ["Gel", [N("Souffle glacé", "always", null, R({ freezePct: 15 }), "+15 % de chance de geler."), N("Cœur d'hiver", "mod", { tSt: "freeze" }, { dmg: 25 }, "+25 % de dégâts contre les cibles gelées.")],
      [N("Blizzard", "start", null, { stAll: "chill", turns: 3 }, "Au 1er tour : ralentit tous les ennemis (3 tours)."), N("Givre éternel", "always", null, R({ freezeTurns: 1 }), "Le gel dure 1 tour de plus.")]],
    ["Tempête", [N("Ailes de vent", "always", null, { stat: { spd: 4 } }, "+4 Vitesse."), N("Œil du cyclone", "always", null, R({ dodge: 10 }), "+10 d'esquive.")],
      [N("Ouragan", "start", null, { stAll: "slow", turns: 2 }, "Au 1er tour : pose Lenteur sur tous les ennemis (−10 Vitesse, 2 tours)."), N("Vol plané", "guard", null, { reduce: 15 }, "−15 % de dégâts subis.")]],
  ]],
  ["tempete", "chamanes", "Seigneur des tempêtes", "Foudre et vitesse en vol", "Éclairs en cascade", [
    ["Tonnerre", [N("Ciel chargé", "always", null, R({ chain: 1 }), "Tes éclairs rebondissent 1 fois de plus."), N("Foudre en boule", "start", null, { stAll: "shock", turns: 2 }, "Au 1er tour : choque tous les ennemis (2 tours).")],
      [N("Œil de la tempête", "chain", null, { buff: 8 }, "Chaque rebond d'éclair : +8 % de dégâts (2 tours)."), N("Tonnerre sourd", "hit", { tSt: "shock", chance: 15 }, { st: "stun" }, "Au coup sur une cible choquée : 15 % de chance de l'étourdir.")]],
    ["Vol", [N("Ailes d'orage", "always", null, { stat: { spd: 4 } }, "+4 Vitesse."), N("Piqué", "mod", { tLow: 50 }, { dmg: 25 }, "+25 % de dégâts contre une cible sous 50 % de PV.")],
      [N("Hors d'atteinte", "always", null, R({ dodge: 15 }), "+15 d'esquive."), N("Cavalier du vent", "always", null, R({ firstTwice: 1 }), "Tu agis 2 fois au 1er tour.")]],
    ["Pluie", [N("Averse", "turn", { chance: 30 }, { smite: { mag: 0.5 }, el: "foudre" }, "À ton tour : 30 % de chance qu'un éclair frappe un ennemi au hasard (0,5 × Magie)."), N("Mouillé", "hit", { chance: 15 }, { st: "shock" }, "Chaque coup a 15 % de chance de choquer.")],
      [N("Déluge", "turn", null, { smiteAll: { mag: 0.4 }, el: "foudre" }, "Tous les 3 tours : la foudre frappe tous les ennemis (0,4 × Magie).", { cd: 3 }), N("Foudre ciblée", "mod", { boss: true }, { dmg: 20 }, "+20 % de dégâts contre les boss.")]],
    ["Calme", [N("Vent porteur", "start", null, { buffTeam: 6, turns: 3 }, "Au début du combat : toute l'équipe +6 % de dégâts (3 tours)."), N("Accalmie", "turn", null, { healTeam: { mag: 0.1 } }, "Tous les 2 tours : soigne l'équipe (0,1 × Magie).", { cd: 2 })],
      [N("Rafales", "start", null, { stAll: "chill", turns: 2 }, "Au 1er tour : ralentit tous les ennemis (2 tours)."), N("Calme plat", "hit", { chance: 20 }, { st: "brittle" }, "Chaque coup a 20 % de chance de fragiliser la cible (+20 % de dégâts subis).")]],
  ]],
  ["faucon", "archers", "Œil de faucon", "Critiques à distance", "Critiques précis", [
    ["Visée", [N("Œil perçant", "mod", null, { crit: 10 }, "+10 % de critique."), N("Point faible", "always", null, R({ critMult: 30 }), "Tes critiques font ×3,3 au lieu de ×3.")],
      [N("Tir à bout portant", "mod", { tFull: true }, { dmg: 30 }, "+30 % de dégâts contre une cible en pleine santé."), N("Tir lointain", "mod", { tLow: 50 }, { dmg: 30 }, "+30 % de dégâts contre une cible sous 50 % de PV.")]],
    ["Munitions", [N("Carquois", "crit", { chance: 30 }, { extra: 40 }, "Après un critique : 30 % de chance de tirer une 2e flèche (40 %)."), N("Pointes empoisonnées", "crit", null, { st: "poison" }, "Tes critiques empoisonnent.")],
      [N("Munitions infinies", "always", null, R({ spdSwing: 12 }), "+1 tir par 12 de Vitesse d'écart avec la cible (3 max)."), N("Flèche perforante", "mod", null, { pierce: 30 }, "Tes coups ignorent 30 % de la protection.")]],
    ["Marques", [N("Marquer la cible", "hit", { chance: 25 }, { st: "mark", turns: 2 }, "Au coup : 25 % de chance de poser Éclipse (+30 % de dégâts subis, 2 tours)."), N("Traque", "mod", { tSt: "mark" }, { dmg: 20 }, "+20 % de dégâts contre les cibles marquées (Éclipse).")],
      [N("Double marque", "hit", { tSt: "mark" }, { stOther: "mark", turns: 2 }, "Au coup sur une cible marquée : marque aussi un autre ennemi."), N("Exécution", "mod", { tLow: 30 }, { dmg: 50 }, "+50 % de dégâts contre une cible sous 30 % de PV.")]],
    ["Mobilité", [N("Vent arrière", "always", null, { stat: { spd: 3 } }, "+3 Vitesse."), N("Roulade", "always", null, R({ dodge: 8 }), "+8 d'esquive.")],
      [N("Tempo", "dodge", null, { cdr: 1 }, "Quand tu esquives : −1 tour de recharge (1 fois par tour).", { cd: 1 }), N("Embuscade", "start", null, { buff: 40, turns: 1 }, "Au 1er tour : +40 % de dégâts.")]],
  ]],
  ["assassin", "archers", "Assassin", "Poison, ombre, exécution", "Achève les blessés", [
    ["Lames", [N("Dague empoisonnée", "hit", { chance: 40 }, { st: "poison" }, "Chaque coup a 40 % de chance d'empoisonner."), N("Double lame", "always", null, R({ spdSwing: 15 }), "+1 coup par 15 de Vitesse d'écart avec la cible (3 max).")],
      [N("Mille coupures", "hit", { tSt: "poison", chance: 40 }, { st: "poison", n: 2 }, "Au coup sur une cible empoisonnée : 40 % de chance d'ajouter 2 doses."), N("Coup de grâce", "mod", { tLow: 20 }, { dmg: 80 }, "+80 % de dégâts contre une cible sous 20 % de PV.")]],
    ["Ombre", [N("Disparaître", "always", null, R({ dodge: 8 }), "+8 d'esquive."), N("Dans le dos", "mod", { tFull: true }, { crit: 20 }, "+20 % de critique contre une cible en pleine santé.")],
      [N("Assassinat", "start", null, { buff: 50, turns: 1 }, "Au 1er tour : +50 % de dégâts."), N("Insaisissable", "always", null, R({ dodge: 15 }), "+15 d'esquive.")]],
    ["Toxines", [N("Venin concentré", "always", null, R({ poisonMax: 3 }), "+3 doses de poison max."), N("Paralysie", "hit", { tSt: "poison", chance: 25 }, { st: "slow" }, "Au coup sur une cible empoisonnée : 25 % de chance de poser Lenteur.")],
      [N("Peste", "kill", { tSt: "poison" }, { spread: "all" }, "Une cible empoisonnée qui meurt passe son poison à tous ses voisins."), N("Overdose", "status", { s: "poison", poisonN: 6 }, { st: "stun" }, "Quand le poison atteint 6 doses : la cible est étourdie (1 fois tous les 2 tours).", { cd: 2 })]],
    ["Contrat", [N("Marque", "hit", { chance: 25 }, { st: "mark", turns: 2 }, "Au coup : 25 % de chance de poser Éclipse (+30 % de dégâts subis)."), N("Prime", "kill", { tSt: "mark" }, { ch: 2 }, "Tuer une cible marquée : +2 charges.")],
      [N("Contrat sur le boss", "mod", { boss: true }, { dmg: 25 }, "+25 % de dégâts contre les boss."), N("Chasseur de têtes", "kill", null, { buff: 20 }, "Une élimination : +20 % de dégâts (2 tours).")]],
  ]],
  ["maitre", "epeistes", "Maître d'armes", "Vitesse et critiques au corps à corps", "Critiques en chaîne", [
    ["Lames", [N("Fil du rasoir", "mod", null, { crit: 10 }, "+10 % de critique."), N("Enchaînement", "crit", null, { buff: 10 }, "Après un critique : +10 % de dégâts (2 tours).")],
      [N("Danse des lames", "crit", null, { cleave: 50 }, "Un critique frappe aussi un autre ennemi (50 %). 1 fois par tour.", { cd: 1 }), N("Coup parfait", "start", null, { buff: 40, turns: 1 }, "Au 1er tour : +40 % de dégâts.")]],
    ["Riposte", [N("Parade", "always", null, R({ dodge: 8 }), "+8 d'esquive."), N("Contre-attaque", "dodge", null, { extra: 60 }, "Quand tu esquives : contre-attaque (60 %).")],
      [N("Mur d'acier", "hurt", { chance: 25 }, { extra: 60 }, "Quand on te frappe : 25 % de chance de riposter (60 %)."), N("Lame vengeresse", "hurt", null, { buff: 10 }, "Quand on te frappe : +10 % de dégâts (2 tours).")]],
    ["Charge", [N("Élan", "start", null, { buff: 20, turns: 1 }, "Au 1er tour : +20 % de dégâts."), N("Charge héroïque", "always", null, R({ firstTwice: 1 }), "Tu agis 2 fois au 1er tour.")],
      [N("Piétinement", "start", null, { smiteAll: { str: 0.5 } }, "Au 1er tour : 0,5 × Force à tous les ennemis."), N("Percée", "mod", null, { pierce: 30 }, "Tes coups ignorent 30 % de la protection.")]],
    ["Honneur", [N("Duel", "mod", { boss: true }, { dmg: 20 }, "+20 % de dégâts contre les boss."), N("Défi", "start", null, { taunt: 2 }, "Au 1er tour : provoque les ennemis (2 tours).")],
      [N("Champion", "always", null, R({ hpPct: 20 }), "+20 % de PV."), N("Sans peur", "guard", { meLow: 50 }, { reduce: 20 }, "Sous 50 % de PV : −20 % de dégâts subis.")]],
  ]],
  ["gardien", "epeistes", "Chevalier-gardien", "SOUTIEN : protège le carry", "Bouclier vivant de l'équipe", [
    ["Serment", [N("Protéger", "start", null, { taunt: 2 }, "Au 1er tour : provoque les ennemis (2 tours) pour qu'ils te frappent toi."), N("Bouclier levé", "guard", null, { reduce: 15 }, "−15 % de dégâts subis.")],
      [N("Sacrifice", "start", null, { boostShield: { def: 1.5 } }, "Au début du combat : ton allié le plus fort reçoit un bouclier de 1,5 × ta Défense."), N("Mur vivant", "turn", null, { taunt: 2 }, "Tous les 3 tours : provoque les ennemis (2 tours).", { cd: 3 })]],
    ["Provocation", [N("Tenir la ligne", "always", null, R({ hpPct: 20 }), "+20 % de PV."), N("Riposte", "hurt", { chance: 25 }, { extra: 40 }, "Quand on te frappe : 25 % de chance de riposter (40 %).")],
      [N("Inébranlable", "guard", { meLow: 30 }, { reduce: 30 }, "Sous 30 % de PV : −30 % de dégâts subis."), N("Représailles", "always", null, R({ thornsDef: 30 }), "Quand on te frappe, tu renvoies 30 % de ta Défense.")]],
    ["Chevalerie", [N("Charge", "start", null, { buff: 30, turns: 1 }, "Au 1er tour : +30 % de dégâts."), N("Monture", "always", null, { stat: { spd: 4 } }, "+4 Vitesse.")],
      [N("Lance de garde", "hit", null, { boost: 5, turns: 2 }, "Au coup : ton allié le plus fort gagne +5 % de dégâts (2 tours). 1 fois par tour.", { cd: 1 }), N("Écuyer", "start", null, { boostCd: 1 }, "Au début du combat : −1 tour de recharge pour ton allié le plus fort.")]],
    ["Honneur", [N("Aura de courage", "start", null, { shieldTeam: { def: 0.5 } }, "Au début du combat : bouclier pour toute l'équipe (0,5 × ta Défense)."), N("Dernier rempart", "hurt", { meLow: 30 }, { shield: { maxHp: 20 } }, "Une fois par combat, sous 30 % de PV : bouclier de 20 % de tes PV max.", { once: true })],
      [N("Héros", "allyDown", null, { buffTeam: 20, turns: 2 }, "Quand un allié tombe : toute l'équipe +20 % de dégâts (2 tours)."), N("Bannière d'honneur", "start", null, { buffTeam: 10, turns: 3 }, "Au début du combat : toute l'équipe +10 % de dégâts (3 tours).")]],
  ]],
  ["titan", "guerriers", "Titan", "Frappes lourdes et défense", "Énorme et brutal", [
    ["Fracas", [N("Peau de pierre", "always", null, { stat: { def: { def: 0.25 } } }, "+25 % de Défense."), N("Frappe écrasante", "hit", { chance: 12 }, { st: "stun" }, "Chaque coup a 12 % de chance d'étourdir.")],
      [N("Secousse", "hit", null, { smiteAll: { str: 0.3 } }, "Au coup : 0,3 × Force à tous les ennemis (1 fois tous les 2 tours).", { cd: 2 }), N("Brise-armure", "hit", null, { sunder: 1 }, "Chaque coup : −1 Défense et Résistance à la cible (cumulable).")]],
    ["Colosse", [N("Carrure", "always", null, R({ hpPct: 20 }), "+20 % de PV."), N("Inébranlable", "guard", null, { reduce: 12 }, "−12 % de dégâts subis.")],
      [N("Géant", "always", null, { rule: { hpPct: 40 }, stat: { spd: -4 } }, "+40 % de PV, mais −4 Vitesse."), N("Rempart", "start", null, { shieldTeam: { maxHp: 8 } }, "Au début du combat : bouclier pour toute l'équipe (8 % de tes PV max).")]],
    ["Rage", [N("Sang chaud", "hurt", null, { buff: 10 }, "Quand on te frappe : +10 % de dégâts (2 tours)."), N("Fureur", "mod", { meLow: 50 }, { dmg: 20 }, "Sous 50 % de PV : +20 % de dégâts.")],
      [N("Berserk", "mod", null, { dmg: { lost: 0.6 } }, "+0,6 % de dégâts par % de PV perdu."), N("Dernier carré", "guard", { meLow: 30 }, { reduce: 35 }, "Sous 30 % de PV : −35 % de dégâts subis.")]],
    ["Ancêtres", [N("Appel ancestral", "hit", { chance: 50 }, { bonus: { str: 0.3 } }, "1 coup sur 2 : +0,3 × Force en dégâts."), N("Cri de guerre", "start", null, { stAll: "weak", turns: 2 }, "Au 1er tour : affaiblit tous les ennemis (−20 % de dégâts, 2 tours).")],
      [N("Totem ancestral", "start", null, { summon: 25 }, "Au 1er tour : invoque un totem (spectre, 25 % de tes stats)."), N("Écho des anciens", "hit", { chance: 25 }, { extra: 50 }, "Chaque coup a 25 % de chance de refrapper (50 %).")]],
  ]],
  ["boucher", "guerriers", "Boucher", "Saignements et exécutions", "Les ennemis explosent en mourant", [
    ["Abattoir", [N("Couperet", "hit", { chance: 25 }, { st: "bleed" }, "Chaque coup a 25 % de chance de faire saigner."), N("Abattoir", "kill", null, { explode: { tMaxHp: 15 } }, "Tout ennemi tué explose (15 % de ses PV max à ses voisins).")],
      [N("Carnage", "kill", null, { explode: { tMaxHp: 20 }, spread: "all" }, "Tout ennemi tué explose (20 % de ses PV max) et passe ses saignements, brûlures et poisons."), N("Équarrissage", "mod", { tLow: 15 }, { dmg: 100 }, "×2 dégâts contre une cible sous 15 % de PV.")]],
    ["Hache", [N("Fendoir", "mod", null, { dmg: 15 }, "+15 % de dégâts."), N("Tournoiement", "hit", null, { smiteAll: { str: 0.4 } }, "Au coup : 0,4 × Force à tous les ennemis (1 fois tous les 3 tours).", { cd: 3 })],
      [N("Double hache", "always", null, R({ spdSwing: 12 }), "+1 coup par 12 de Vitesse d'écart avec la cible (3 max)."), N("Tranchée", "mod", null, { pierce: 30 }, "Tes coups ignorent 30 % de la protection.")]],
    ["Frénésie", [N("Odeur du sang", "mod", { tSt: "bleed" }, { dmg: 20 }, "+20 % de dégâts contre les cibles qui saignent."), N("Festin", "kill", null, { heal: { maxHp: 10 } }, "Chaque élimination soigne 10 % de tes PV max.")],
      [N("Rage rouge", "mod", { meLow: 50 }, { dmg: 30 }, "Sous 50 % de PV : +30 % de dégâts."), N("Peau dure", "always", null, R({ hpPct: 15 }), "+15 % de PV.")]],
    ["Cuir épais", [N("Tablier", "always", null, R({ hpPct: 20 }), "+20 % de PV."), N("Cicatrices", "guard", { meLow: 50 }, { reduce: 15 }, "Sous 50 % de PV : −15 % de dégâts subis.")],
      [N("Inarrêtable", "always", null, R({ survive: 1 }), "Une fois par combat, survit à un coup mortel avec 1 PV."), N("Boucherie", "always", null, R({ bleedMax: 4 }), "Le saignement monte jusqu'à 5 cumuls.")]],
  ]],
  ["etendard", "soigneurs", "Porte-étendard", "SOUTIEN (battlebot) : renforce les carries", "Bannières et renforts", [
    ["Bannières", [N("Étendard de guerre", "start", null, { buffTeam: 15, turns: 3 }, "Au début du combat : toute l'équipe +15 % de dégâts (3 tours)."), N("Gloire", "turn", null, { buffTeam: 10, turns: 2 }, "Tous les 4 tours : toute l'équipe +10 % de dégâts (2 tours).", { cd: 4 })],
      [N("Bannières sans limite", "start", null, { shieldTeam: { maxHp: 10 } }, "Au début du combat : bouclier pour toute l'équipe (10 % de tes PV max)."), N("Étendard royal", "start", null, { buffTeam: 25, turns: 2 }, "Au début du combat : toute l'équipe +25 % de dégâts (2 tours).")]],
    ["Présence", [N("Présence", "start", null, { boost: 15, turns: 3 }, "Au début du combat : ton allié le plus fort +15 % de dégâts (3 tours)."), N("Regarde comme je fais", "start", null, { boost: { b: 10, str: 0.3, mag: 0.3 }, turns: 3 }, "Au début du combat : ton allié le plus fort gagne +10 % de dégâts (+0,3 % par point de ta Force et de ta Magie), 3 tours.")],
      [N("Commandant", "turn", null, { boost: 15, turns: 2 }, "Tous les 3 tours : ton allié le plus fort +15 % de dégâts (2 tours).", { cd: 3 }), N("Aura partagée", "always", null, R({ boostAll: 1 }), "Tes renforts « allié le plus fort » touchent TOUTE l'équipe, à 60 %.")]],
    ["Bénédictions", [N("Main bénie", "heal", null, { boostCh: 1 }, "Quand tu soignes : ton allié le plus fort gagne 1 charge (1 fois par tour).", { cd: 1 }), N("Sanctuaire", "start", null, { shieldTeam: { maxHp: 15 } }, "Au début du combat : bouclier pour toute l'équipe (15 % de tes PV max).")],
      [N("Martyr", "allyDown", null, { boostShield: { maxHp: 25 } }, "Quand un allié tombe : ton allié le plus fort reçoit un bouclier de 25 % de tes PV max."), N("Ferveur sacrée", "heal", null, { boost: 6, turns: 2 }, "Quand tu soignes : ton allié le plus fort +6 % de dégâts (2 tours). 1 fois par tour.", { cd: 1 })]],
    ["Tactique", [N("Un plan solide", "skill", null, { boostCd: 1 }, "Après une de tes compétences : −1 tour de recharge pour ton allié le plus fort (1 fois tous les 2 tours).", { cd: 2 }), N("Coordination", "turn", null, { boostCh: 2 }, "Tous les 3 tours : ton allié le plus fort gagne 2 charges.", { cd: 3 })],
      [N("Ordre absolu", "start", null, { boostCd: 2 }, "Au début du combat : −2 tours de recharge pour ton allié le plus fort."), N("Battlebot", "always", null, R({ battlebot: 1 }), "Comme la clé de voûte : tes coups ne font plus de dégâts directs, tes passifs Commandement sont 2 fois plus forts.")]],
  ]],
  ["inquisiteur", "soigneurs", "Inquisiteur", "Soigneur qui frappe (DPS sacré)", "Le soin devient une arme", [
    ["Jugement", [N("Sentence", "heal", { over: true }, { smite: { over: 100 }, el: "sacre" }, "Le soin en trop frappe un ennemi au hasard (100 % du surplus, Sacré)."), N("Bûcher", "hit", { chance: 25 }, { st: "burn" }, "Chaque coup a 25 % de chance de brûler.")],
      [N("Inquisition", "mod", { boss: true }, { dmg: 30 }, "+30 % de dégâts contre les boss."), N("Absolution", "kill", null, { healTeam: { maxHp: 8 } }, "Une élimination : soigne toute l'équipe (8 % de tes PV max).")]],
    ["Lance sainte", [N("Pointe bénie", "mod", { el: "sacre" }, { dmg: 20 }, "+20 % de dégâts avec les coups Sacrés."), N("Charge sacrée", "start", null, { smiteAll: { mag: 0.5 }, el: "sacre" }, "Au 1er tour : 0,5 × Magie en dégâts Sacrés à tous les ennemis.")],
      [N("Croisade", "mod", null, { dmg: 15 }, "+15 % de dégâts."), N("Hallebarde", "hit", { chance: 30 }, { cleave: 50 }, "Chaque coup a 30 % de chance de toucher aussi un autre ennemi (50 %).")]],
    ["Ferveur", [N("Zèle", "always", null, { stat: { spd: 3 } }, "+3 Vitesse."), N("Fanatisme", "always", null, R({ healPct: 20 }), "+20 % de soins.")],
      [N("Martyr ardent", "mod", null, { dmg: { lost: 0.5 } }, "+0,5 % de dégâts par % de PV perdu."), N("Ascèse", "always", null, R({ noHeal: 1, dmgPct: 35 }), "+35 % de dégâts, mais aucun soin ne te touche.")]],
    ["Lumière", [N("Aveugler", "hit", { chance: 25 }, { st: "weak" }, "Chaque coup a 25 % de chance d'affaiblir la cible (−20 % de dégâts)."), N("Purification", "turn", null, { healTeam: { mag: 0.12 } }, "Tous les 2 tours : soigne toute l'équipe (0,12 × Magie).", { cd: 2 })],
      [N("Soleil levant", "start", null, { stAll: "curse", turns: 2 }, "Au 1er tour : maudit tous les ennemis (tes coups Sacrés en feront des Éclipses)."), N("Halo", "start", null, { shieldTeam: { res: 1 } }, "Au début du combat : bouclier pour toute l'équipe (1 × ta Résistance).")]],
  ]],
];

// build the passives, register them for the engine, and the nodes of each Ascendance
const LIST = [];
DEF.forEach(([id, group, name, role, text, branches]) => {
  const nodes = [];
  branches.forEach(([bname, two, choice], b) => two.concat(choice).forEach((n, i) => {
    const pid = `asc-${id}-${b}-${i}`;
    const support = /SOUTIEN/.test(role) && /allié le plus fort|équipe/.test(n.text);
    const p = Object.assign({ id: pid, name: n.name, fam: [support ? "cmd" : "crit"], when: n.when, cond: n.cond, fx: n.fx, text: n.text, src: "a" }, n.extra || {});
    PS.LIST.push(p); PS.BY_ID[pid] = p;
    nodes.push({ id: `${id}-${b}-${i}`, branch: b, slot: i, bname, passive: pid, k: 1, cost: 2 });
  }));
  LIST.push({ id, group, name, role, text, branches: branches.map((x) => x[0]), nodes });
});
const byId = Object.fromEntries(LIST.map((a) => [a.id, a]));
// group of the tree -> its 2 Ascendances
const BY_GROUP = {};
LIST.forEach((a) => { (BY_GROUP[a.group] = BY_GROUP[a.group] || []).push(a); });
const LEVEL = 30;
const TRIAL_COST = 2000;
// the 4 Épreuves: I = the solo Épreuve (asc.trial), II-IV = the dungeon record
const TRIALS = [{ name: "Épreuve solo (niveau 30)" }, { name: "Donjon : étage 25", floor: 25 }, { name: "Donjon : étage 40", floor: 40 }, { name: "Donjon : étage 60", floor: 60 }];
function trialsDone(asc, best) { return TRIALS.map((t, i) => (i === 0 ? !!(asc && asc.trial) : !!(asc && asc.trial) && (best || 0) >= t.floor)); }
const points = (asc, best) => 2 * trialsDone(asc, best).filter(Boolean).length;
// can node `nid` be taken (branch order; the 2 final ones exclude each other)?
function canTake(A, taken, nid) {
  const n = A.nodes.find((x) => x.id === nid); if (!n || taken.includes(nid)) return false;
  const has = (slot) => taken.includes(`${A.id}-${n.branch}-${slot}`);
  if (n.slot === 1) return has(0);
  if (n.slot === 2) return has(1) && !has(3);
  if (n.slot === 3) return has(1) && !has(2);
  return true;
}
// keep only a valid list (old save, changed data)
function clean(A, taken) { const out = []; (taken || []).forEach((id) => { if (A && canTake(A, out, id)) out.push(id); }); return out; }

module.exports = { LIST, byId, BY_GROUP, LEVEL, TRIAL_COST, TRIALS, trialsDone, points, canTake, clean };
