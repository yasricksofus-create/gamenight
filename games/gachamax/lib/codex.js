// codex.js -- Gacha MAX: the CODEX of the passives (like a wiki page per passive).
// Game-specific (games/gachamax/). Built once on the server from the real data, so it
// never lies: for each passive
//   tags    : families, trigger, where it can come from
//   formula : the exact rule, read from its when / cond / fx (lib/rules.js section 5b)
//   notes   : how the power (x1,3...) and several copies work
//   sources : every item / node / jewel / ascendancy that can give it
// Sent to the phone in info.codex (lib/../server.js "info").
const R = require("./rules");
const PS = require("../data/passives");
const ASC = require("../data/ascend");
const UNIQ = require("../data/uniques");
const ARM = require("../data/armor");
const REN = require("../data/renown");
const TREE = require("./tree");

const num = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
const SN = Object.assign({}, R.STAT_NAMES, { hp: "PV" });
const ST = R.STATUS_NAMES;
// a number that grows with the hero: { b: 5, str: 0.5, maxHp: 10 } -> "5 + 0,5 × Force + 10 % des PV max"
function spec(v) {
  if (v == null) return "";
  if (typeof v === "number") return num(v);
  const out = [];
  if (v.b) out.push(num(v.b));
  R.STATS.forEach((s) => { if (v[s]) out.push(num(v[s]) + " × " + SN[s]); });
  const X = { ch: "charge", lost: "% de PV perdus", spdDiff: "point de Vitesse en plus que la cible", tSt: "statut sur la cible", maxHp: "% de tes PV max", tMaxHp: "% des PV max de la cible", dmg: "% des dégâts faits", over: "% du soin en trop" };
  Object.keys(X).forEach((k) => { if (v[k]) out.push(num(v[k]) + (X[k].startsWith("%") ? " " : " × ") + X[k]); });
  return out.join(" + ") || "0";
}
const WHEN = {
  always: "Toujours actif", mod: "Quand tu frappes (change le coup)", guard: "Quand on te frappe (change le coup reçu)",
  hit: "Après chaque coup porté", crit: "Sur un coup critique", kill: "Quand tu achèves un ennemi", hurt: "Quand tu es touché",
  dodge: "Quand tu esquives", skill: "Après une compétence", preskill: "Juste avant une compétence offensive",
  turn: "À chacun de tes tours", start: "Au début du combat", status: "Quand tu poses un statut", heal: "Quand tu soignes",
  allyDown: "Quand un allié tombe", barrier: "Quand ta barrière casse", chain: "À chaque rebond d'éclair",
  buffed: "Quand un allié te renforce (buff, charges, barrière)",
};
const COND = {
  tSt: (v) => "la cible a « " + (ST[v] || v) + " »", tNoSt: (v) => "la cible n'a pas « " + (ST[v] || v) + " »", tAny: () => "la cible a un statut",
  chance: (v) => spec(v) + " % de chance", tFull: () => "la cible a plus de 90 % de PV", tLow: (v) => "la cible a moins de " + v + " % de PV",
  meLow: (v) => "tu as moins de " + v + " % de PV", meFull: () => "tu as plus de 90 % de PV", s: (v) => "le statut posé est « " + (ST[v] || v) + " »",
  poisonN: (v) => "la cible a au moins " + v + " cumul(s) de Poison", over: () => "le soin dépasse les PV max", boss: () => "la cible est un boss",
  faster: () => "tu es plus rapide que la cible", ch: (v) => "tu as au moins " + v + " charge(s)", barrier: () => "tu as une barrière",
  spectre: () => "tu as un spectre", tag: (v) => (v === "eclipse" ? "le porteur est la Séraphine déchue (Ophélia)" : "le porteur a « " + v + " »"), el: (v) => "le coup est " + [].concat(v).map((e) => R.ELEMENT_NAMES[e] || e).join(" ou "),
};
const RULE = {
  bleedMax: "cumuls de Saignement max", bleedTurns: "tours de Saignement", dotPct: "% de dégâts des statuts (Brûlure, Poison, Saignement)",
  critMult: "% de dégâts critiques", critLck: "% de critique par point de Chance", hit: "Précision", burnMax: "cumuls de Brûlure max",
  burnTurns: "tours de Brûlure", hpPct: "% de PV max", poisonMax: "cumuls de Poison max", poisonTurns: "tours de Poison", dmgPct: "% de dégâts",
  freezeTurns: "tours de Gel", freezePct: "% de chance de geler", chainSpd: "rebond(s) d'éclair par 10 Vitesse", chain: "rebond(s) d'éclair",
  chainPct: "% de dégâts des rebonds", chainShock: "% de chance que le rebond pose Choc", leech: "% des dégâts rendus en PV", noHeal: "(ne peut plus être soigné)",
  healPct: "% de soin", thornsDef: "% de la Défense renvoyés en épines", thornsTaunt: "(les épines provoquent)", thorns: "% des dégâts reçus renvoyés",
  survive: "fois : survit à un coup mortel avec 1 PV", takenPct: "% de dégâts reçus", spdSwing: "dégâts par point de Vitesse d'écart",
  dodge: "% d'esquive", firstTwice: "(agit 2 fois au 1er tour)", zeroDef: "(Défense mise à 0)", dmgSpd: "% de dégâts par point de Vitesse",
  chMax: "charges max", chStart: "charge(s) au début", shieldStart: "% des PV max en barrière au début", spectrePct: "% de puissance des spectres",
  spectreMax: "spectre(s) max", skillPower: "% de puissance des compétences",
  chDmg: "% de dégâts par charge", echo: "% : le Jugement à 10 charges frappe une 2e fois à ce %", focus: "% de dégâts par coup d'affilée sur la même cible (6 max)",
};
const FX = {
  st: (v) => "pose « " + (ST[v] || v) + " » sur la cible", stAll: (v) => "pose « " + (ST[v] || v) + " » sur tous les ennemis", stOther: (v) => "pose aussi « " + (ST[v] || v) + " »",
  rule: (v) => Object.entries(v).map(([k, n]) => (typeof n === "number" && !/^\(/.test(RULE[k] || "") ? (n > 0 ? "+" : "") + num(n) + " " : "") + (RULE[k] || k)).join(", "),
  explode: (v) => "explose : " + spec(v) + " de dégâts aux ennemis proches", spread: () => "transmet ses statuts aux autres ennemis",
  dmg: (v) => "+" + spec(v) + " % de dégâts", heal: (v) => "te soigne de " + spec(v), healTeam: (v) => "soigne l'équipe de " + spec(v),
  stat: (v) => Object.entries(v).map(([s, n]) => "+" + spec(n) + " " + (SN[s] || s)).join(", "), cdr: (v) => "recharge −" + v + " tour(s)",
  crit: (v) => "+" + spec(v) + " % de critique", critMult: (v) => "+" + spec(v) + " % de dégâts critiques", extra: (v) => "un coup en plus à " + spec(v) + " % de dégâts",
  buff: (v) => "+" + spec(v) + " % de dégâts pendant quelques tours", buffTeam: (v) => "+" + spec(v) + " % de dégâts pour l'équipe", turns: (v) => "dure " + v + " tours",
  el: (v) => "le coup devient " + (R.ELEMENT_NAMES[v] || v), ch: (v) => "+" + spec(v) + " charge(s)", spend: (v) => "dépense ses charges : +" + spec(v) + " % de dégâts par charge",
  convert: (v) => num(v[2]) + " % de ta " + SN[v[0]] + " ajoutés en " + SN[v[1]], bonus: (v) => "bonus : " + Object.entries(v).map(([s, n]) => num(n) + " × " + (SN[s] || s)).join(", "),
  consume: (v) => "consomme « " + (ST[v] || v) + " » pour un gros coup", reduce: (v) => "−" + spec(v) + " % de dégâts reçus", shield: (v) => "barrière de " + spec(v),
  shieldTeam: (v) => "barrière de " + spec(v) + " pour l'équipe", shieldD: (v) => "barrière de " + spec(v) + " sur l'allié soigné", sunder: (v) => "brise " + v + " point(s) d'armure",
  summon: (v) => "invoque un spectre (" + spec(v) + " % de ta puissance)", smite: (v) => "frappe : " + spec(v), smiteAll: (v) => "frappe tous les ennemis : " + spec(v),
  taunt: (v) => "provoque pendant " + v + " tours",
  stack: (v) => "+" + v.pct + " % de dégâts pour le reste du combat (" + v.max + " fois max)",
  boost: (v) => "ton allié le plus fort : +" + spec(v) + " % de dégâts", boostCh: (v) => "ton allié le plus fort : +" + spec(v) + " charge(s)",
  boostShield: (v) => "ton allié le plus fort : barrière de " + spec(v), boostCd: (v) => "ton allié le plus fort : recharges −" + v, cleave: (v) => "touche aussi les voisins à " + spec(v) + " %", pierce: (v) => "ignore " + spec(v) + " % de la Défense", n: (v) => "×" + v,
};
function formula(p) {
  const lines = ["Déclencheur : " + (WHEN[p.when] || p.when)];
  if (p.cond) { const c = Object.entries(p.cond).map(([k, v]) => (COND[k] ? COND[k](v) : k)); if (c.length) lines.push("Si : " + c.join(" et ")); }
  const f = Object.entries(p.fx || {}).map(([k, v]) => (FX[k] ? FX[k](v) : k + " " + JSON.stringify(v)));
  if (f.length) lines.push("Alors : " + f.join(" · "));
  if (p.once) lines.push("Limite : une fois par combat");
  if (p.cd) lines.push("Limite : puis attend " + p.cd + " tour(s)");
  if (p.also && p.also.rule) lines.push("En plus, toujours : " + FX.rule(p.also.rule));
  return lines;
}

// ---------- where each passive can come from ----------
function sources() {
  const out = {}; const add = (id, txt) => { if (!PS.BY_ID[id]) return; (out[id] = out[id] || []).includes(txt) || out[id].push(txt); };
  const FN = (f) => (f && PS.FAMILIES && PS.FAMILIES[f] ? PS.FAMILIES[f].name : null);
  (TREE.NODES || []).forEach((n) => { if (n.fx && n.fx.passive) add(n.fx.passive, (n.kind === "keystone" ? "Arbre : nœud clé" : n.fam2 ? "Arbre : pont" : "Arbre : notable") + (FN(n.fam) ? " (" + FN(n.fam) + (FN(n.fam2) ? " + " + FN(n.fam2) : "") + ")" : "")); });
  Object.entries(TREE.MASTERY || {}).forEach(([f, tiers]) => tiers.forEach((opts, t) => opts.forEach((fx) => add(fx.passive, "Arbre : maîtrise " + (FN(f) || f) + " " + ["I", "II", "III"][t]))));
  UNIQ.forEach && UNIQ.forEach((w) => { [].concat(w.passive || (w.bonus && w.bonus.passive) || []).forEach((pid) => add(pid, (w.signature ? "Arme signature : " : "Arme unique : ") + w.name)); });
  (ARM.SETS || []).forEach((s) => { Object.values(s.pieces).forEach((id) => add(id, "Panoplie unique : " + s.name)); Object.entries(s.bonus).forEach(([n, id]) => add(id, s.name + " : bonus " + n + " pièces")); });
  (REN.LIST || REN).forEach && (REN.LIST || REN).forEach((x) => (x.passives || []).forEach((id) => add(id, "Renommé : " + x.name)));
  ASC.LIST.forEach((a) => a.nodes.forEach((n) => add(n.passive, "Ascendance : " + a.name)));
  require("../data/roster").forEach((e) => (e.kit || []).forEach((id) => add(id, "Kit : " + e.name + " (" + R.rarityOf(e.rarity).name + ")")));
  // random rolls
  PS.LIST.forEach((p) => {
    if (p.src.includes("w") && p.src !== "k") add(p.id, "Armes et armures forgées / trouvées (au hasard)");
    if (p.src.includes("t") && p.src !== "k") { add(p.id, "Enchantement : parchemin " + (PS.FAMILIES[p.fam[0]] || {}).name); add(p.id, "Joyau d'arbre (au hasard)"); }
  });
  return out;
}

// ---------- what a passive PRODUCES and what it WAITS FOR (for the build's combos) ----------
function links(p) {
  const fx = p.fx || {}, c = p.cond || {}, ru = fx.rule || {}, gives = new Set(), needs = new Set();
  [fx.st, fx.stAll, fx.stOther].forEach((x) => x && gives.add(x));
  if (fx.ch > 0 || ru.chStart) gives.add("ch");
  if (fx.shield || fx.shieldTeam || fx.shieldD || ru.shieldStart) gives.add("barrier");
  if (fx.summon) gives.add("spectre");
  if (fx.crit || ru.critLck) gives.add("crit");
  if (ru.chain || ru.chainSpd) gives.add("chain");
  if (ru.dodge) gives.add("dodge");
  if (fx.buff || fx.buffTeam || fx.boost || fx.boostCh || fx.boostShield || fx.boostCd) gives.add("buff");
  if (fx.boostCh) gives.add("ch");
  if (ru.chainShock) gives.add("shock");
  if (ru.freezePct) gives.add("freeze");
  [c.tSt, c.s, fx.consume].forEach((x) => x && needs.add(x));
  if (c.poisonN) needs.add("poison");
  if (c.ch || fx.spend) needs.add("ch");
  if (c.barrier || p.when === "barrier") needs.add("barrier");
  if (c.spectre) needs.add("spectre");
  if (p.when === "crit") needs.add("crit");
  if (p.when === "chain") needs.add("chain");
  if (p.when === "dodge") needs.add("dodge");
  if (p.when === "status") needs.add("anyst");
  if (p.when === "buffed") needs.add("buff");
  if ((p.also && p.also.rule && p.also.rule.chDmg)) needs.add("ch");
  return { gives: [...gives], needs: [...needs] };
}

let cache = null;
function info() {
  if (cache) return cache;
  const src = sources();
  const list = {};
  PS.LIST.forEach((p) => {
    const kind = p.src === "k" ? "Nœud clé" : p.id.startsWith("kit-") ? "Kit" : p.src === "l" ? "Lien d'équipe" : p.src === "u" ? "Unique" : p.src === "a" ? "Ascendance" : "Build";
    list[p.id] = Object.assign({ when: p.when, kind, formula: formula(p), sources: src[p.id] || [] }, links(p));
  });
  cache = {
    list,
    tokens: Object.assign({ buff: "renforts", ch: "charges", barrier: "barrière", spectre: "spectres", crit: "critiques", chain: "éclairs", dodge: "esquives", anyst: "statuts" }, R.STATUS_NAMES),
    notes: [
      "Puissance : un passif « ×1,3 » a tous ses nombres (même la chance) multipliés par 1,3.",
      "Le même passif venant de plusieurs sources (arbre + arme + enchantement…) additionne sa puissance : ×1 + ×1,3 = ×2,3.",
      "Les règles (« Toujours actif ») s'additionnent aussi entre passifs différents : deux « +2 cumuls » font +4.",
    ],
    glossary: {
      "Saignement": "Dégâts à chaque tour selon la Force. Se cumule si tu as « Hémorragie ».",
      "Brûlure": "Dégâts de feu à chaque tour selon la Magie.",
      "Poison": "Dégâts à chaque tour, se cumule ; certains passifs le consomment pour un gros coup.",
      "Gel": "La cible saute son tour.", "Gelé": "La cible saute son tour.",
      "Ralenti": "La cible perd de la Vitesse.", "Choc": "La cible prend plus de dégâts de foudre.",
      "Malédiction": "La cible fait moins de dégâts et en prend plus.", "Étourdi": "La cible saute son tour.",
      "Charge": "Compteur qui monte pendant le combat ; des passifs le dépensent pour un effet fort.",
      "Barrière": "PV en plus qui absorbent les coups avant tes vrais PV.",
      "Spectre": "Allié invoqué qui frappe à ta place une partie du temps.",
      "Épines": "Renvoie une partie des dégâts reçus à l'attaquant.",
      "Critique": "Coup qui fait plus de dégâts (×1,5 de base).",
      "Esquive": "Chance d'éviter complètement un coup.",
      "Rebond": "Un éclair qui saute d'ennemi en ennemi.",
      "Provocation": "Les ennemis te visent en priorité.",
      "Puissance": "Multiplie les nombres d'un passif (×1,3 = 30 % plus fort).",
      "Renfort": "Un buff, des charges, une barrière ou une recharge réduite donnés par un allié (déclenche « Quand un allié te renforce »).",
      "Commandement": "Famille de soutien : ses effets vont à ton allié qui frappe le plus fort (le carry).",
      "Éclipse": "Statut : la cible subit +30 % de dégâts. Aussi le nom des charges d'Ophélia.",
    },
  };
  return cache;
}

module.exports = { info, formula, spec };
