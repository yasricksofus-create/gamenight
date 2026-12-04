// tree.js -- Gacha MAX: the awakening tree ("arbre d'éveil"), tree v3 (déc. 2026).
// Game-specific (games/gachamax/), server side. The phone receives the whole tree once
// (side.open -> info.tree) and only draws it.
//
// v3: the LAYOUT comes from data/tree-v3.json (made with the "Arbre d'éveil v6" prototype):
// a labyrinth of ~110 clusters, each family of build passives in its own area, a BRIDGE on every
// border (its 2 notables count for both families), 18 keystones on the edge, jewel sockets.
// This file gives every node its EFFECT (fx) from the game data:
//   small nodes  -> small stats of their family        travel nodes -> attribute of your choice
//   notables     -> a build passive (data/passives.js) + a little stat, stronger far from the centre
//   weapon/style notables -> the old ones (WEAPON_NOTABLE / STYLE below)
//   keystones    -> the family keystones
// 6 starting groups (SECTORS) around the centre; a class starts where its family belongs.
// Points: 1 per level, at most 150 (levels 101-150 come from the fragments' awakenings).
// MASTERIES are per family (data/masteries.js): 3 / 6 / 10 notables -> pick 1 of 3.
// AFFINITY: a taken socket can be given a family; its 3 closest taken notables count for it too.
//
// Node effect ("fx") — read by lib/rules.js (makeUnit perks, attackPreview, dungeon):
//   stats {str:2,...}   flat stats          pct {str:4,...}  % of the stat   hp  % max HP
//   dmg   % damage      heal  % heals       hit/crit  + hit / + crit
//   pierce % of the enemy's Déf/Rés ignored  leech  % of damage dealt healed
//   thorns % of damage taken sent back      armor  % less damage taken
//   dodge  - enemy hit                      execute % more damage under 30 % HP
//   regen  team HP healed per round         gold / mine  % gold / ore
//   element "feu"|"glace"|"foudre"|"poison"|"sacre"|"ombre"  -> damage style
//   conv "mag" | "phys" | "def"   chain   multi   smite   alwaysHit / noCrit
//   passive "id" (+ pk power)  -> a build passive (data/passives.js)
const R = require("./rules");
const PS = require("../data/passives");
const MA = require("../data/masteries");
const LAYOUT = require("../data/tree-v3.json");

const SEED = 20261331; // the layout's seed (tree v3): change the layout = every save gets its points back
const POINT_CAP = 150; // v0.52: levels 101-150 (fragments) give TREE points too, not stat points
// the 6 starting groups (same order as LAYOUT.starts)
const SECTORS = [
  { id: "mages", name: "Mages & Séraphine", color: "#6f8dff", angle: -90 },
  { id: "chamanes", name: "Chamanes & pégases", color: "#5fb8c8", angle: -30 },
  { id: "archers", name: "Archers & voleurs", color: "#4fbf6a", angle: 30 },
  { id: "epeistes", name: "Épéistes & cavaliers", color: "#b8a050", angle: 90 },
  { id: "guerriers", name: "Guerriers & armures", color: "#e0604f", angle: 150 },
  { id: "soigneurs", name: "Soigneurs & lanciers", color: "#c890c8", angle: -150 },
];
const CLASS_SECTOR = {
  mage: "mages", dechue: "mages", chaman: "chamanes", pegase: "chamanes", archer: "archers", voleur: "archers",
  epeiste: "epeistes", cavalier: "epeistes", hachier: "guerriers", armure: "guerriers", wyverne: "guerriers", soigneur: "soigneurs", lancier: "soigneurs",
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
// small nodes, by family (picked by the node id)
const SMALL = {
  sang: [{ pct: { str: 3 } }, { dmg: 3 }, { crit: 1 }], crit: [{ crit: 2 }, { pct: { lck: 4 } }, { hit: 4 }],
  feu: [{ pct: { mag: 3 } }, { dmg: 3 }, { pct: { str: 2 } }], poison: [{ pct: { skl: 3 } }, { dmg: 3 }, { pct: { mag: 2 } }],
  gel: [{ pct: { res: 4 } }, { pct: { mag: 3 } }, { armor: 2 }], chaine: [{ pct: { mag: 3 } }, { pct: { spd: 3 } }, { chain: 3 }],
  ombre: [{ pct: { mag: 3 } }, { leech: 1 }, { pct: { lck: 3 } }], sacre: [{ pct: { res: 4 } }, { heal: 5 }, { pct: { mag: 3 } }],
  epines: [{ pct: { def: 4 } }, { thorns: 4 }, { hp: 3 }], berserk: [{ pct: { str: 3 } }, { hp: 3 }, { leech: 1 }],
  vitesse: [{ pct: { spd: 3 } }, { dodge: 2 }, { pct: { lck: 3 } }], charges: [{ pct: { skl: 3 } }, { dmg: 3 }, { pct: { mag: 2 } }],
  barriere: [{ pct: { res: 4 } }, { hp: 3 }, { armor: 2 }], invoc: [{ pct: { mag: 3 } }, { hp: 3 }, { pct: { res: 3 } }],
  cmd: [{ pct: { mag: 3 } }, { pct: { lck: 4 } }, { hp: 3 }],
};
// the little stat a family notable gives on top of its passive
const NOTE_STAT = {
  sang: { pct: { str: 5 } }, crit: { crit: 4 }, feu: { pct: { mag: 5 } }, poison: { pct: { skl: 5 } }, gel: { pct: { res: 6 } }, chaine: { pct: { spd: 5 } },
  ombre: { pct: { mag: 5 } }, sacre: { pct: { res: 6 } }, epines: { pct: { def: 6 } }, berserk: { hp: 5 }, vitesse: { pct: { spd: 5 } }, charges: { pct: { skl: 5 } },
  barriere: { pct: { res: 6 } }, invoc: { pct: { mag: 5 } }, cmd: { pct: { lck: 6 } },
};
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
const STYLE_ALL = {};
const STYLE = {
  force:  [["Magie brute", { conv: "phys", dmg: 5 }], ["Lame d'ombre", { element: "ombre" }], ["Coups de tonnerre", { element: "foudre" }]],
  garde:  [["Armure de givre", { element: "glace", armor: 4 }], ["Marteau-bouclier", { conv: "def" }], ["Bouclier sacré", { element: "sacre", stats: { res: 2 } }]],
  soin:   [["Lumière divine", { element: "sacre" }], ["Bâton de combat", { smite: 1 }], ["Flamme purifiante", { element: "feu", heal: 5 }]],
  arcane: [["Infusion de feu", { element: "feu" }], ["Infusion de givre", { element: "glace" }], ["Arme ensorcelée", { conv: "mag" }], ["Infusion de foudre", { element: "foudre" }]],
  preci:  [["Flèches empoisonnées", { element: "poison" }], ["Pointes de foudre", { element: "foudre" }], ["Traits enflammés", { element: "feu", hit: 3 }]],
  agile:  [["Lames empoisonnées", { element: "poison" }], ["Double frappe", { multi: 1, dmg: -30 }], ["Pas de l'ombre", { element: "ombre", dodge: 3 }]],
};
Object.values(STYLE).forEach((list) => list.forEach(([name, fx]) => { STYLE_ALL[name] = fx; }));
const STYLE_WEAPON = { "Flèches empoisonnées": "bow", "Traits enflammés": "bow", "Lames empoisonnées": "sword", "Bâton de combat": "staff" };
const WEAPON_ALL = {}; Object.entries(WEAPON_NOTABLE).forEach(([w, list]) => list.forEach(([name, fx]) => { WEAPON_ALL[name] = { w, fx }; }));
const weaponOf = (cls) => { const info = R.classInfo(cls); return info ? R.forgeTypeOf(info.weapon) : null; };
const allowed = (cls, n) => !n.weapon || n.weapon === weaponOf(cls);
// a few names of the layout that are not the passive's name
const RENAME = { "Hiver éternel|ombre|gel": "br-hiver", "Conduit|key": "cmd-key3" };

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


// ---------- nodes ----------
const NODES = [];
const byId = {};
const KIND_OF = { start: "start", travel: "small", small: "small", notable: "notable", socket: "notable", key: "keystone" };
const hash = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; };
const findPassive = (name, fams, kind) => {
  const list = PS.LIST.filter((p) => p.name === name);
  if (kind === "key") return list.find((p) => p.src === "k") || null;
  return list.find((p) => p.src !== "k" && fams.every((f) => !f || p.fam.includes(f))) || list.find((p) => p.src !== "k") || null;
};
(function build() {
  const startId = (i) => SECTORS[i].id + "-start";
  const ids = LAYOUT.nodes.map((n, i) => { const s = LAYOUT.starts.findIndex((x) => x.node === i); return s >= 0 ? startId(s) : "v" + i.toString(36); });
  LAYOUT.nodes.forEach(([kind, x, y, fam, fam2, name, weapon], i) => {
    const n = { id: ids[i], kind: KIND_OF[kind], x, y, fam: fam || null, fam2: fam2 || null, links: [], fx: {} };
    const r = Math.hypot(x, y), si = LAYOUT.starts.findIndex((s) => s.node === i);
    n.sector = si >= 0 ? SECTORS[si].id : SECTORS.slice().sort((a, b) => Math.abs((((Math.atan2(y, x) * 180 / Math.PI - a.angle) % 360) + 540) % 360 - 180) - Math.abs((((Math.atan2(y, x) * 180 / Math.PI - b.angle) % 360) + 540) % 360 - 180))[0].id;
    if (kind === "start") n.name = "Départ : " + SECTORS[si].name;
    else if (kind === "travel") { n.attr = true; n.name = "Attribut"; }
    else if (kind === "small") { const list = SMALL[fam] || SMALL.sang; n.fx = scaled(list[hash(n.id) % list.length], r); n.name = fam ? PS.FAMILIES[fam].name : ""; }
    else if (kind === "socket") { n.socket = true; n.name = "Joyau"; }
    else if (kind === "key") {
      const p = PS.BY_ID[RENAME[name + "|key"]] || findPassive(name, [fam], "key");
      n.name = name; n.fx = p ? { passive: p.id } : {}; if (p) n.fam = p.fam[0];
    } else { // notable
      const base = name.replace(/ (II|III|IV|V)$/, "");
      const pk = Math.round(1.3 * (1 + Math.max(0, r - 300) / 1200 * 0.6) * 10) / 10;
      const p = PS.BY_ID[RENAME[name + "|" + fam + "|" + fam2]] || (fam ? findPassive(name, [fam, fam2]) : null);
      n.name = name;
      if (p) n.fx = Object.assign(scaled(boostNotable(NOTE_STAT[fam] || {}), r), { passive: p.id, pk: fam2 ? Math.max(1, pk - 0.2) : pk });
      else if (WEAPON_ALL[base]) { n.fx = scaled(boostNotable(WEAPON_ALL[base].fx), r); n.weapon = WEAPON_ALL[base].w; }
      else if (STYLE_ALL[base]) { n.fx = STYLE_ALL[base]; n.style = true; if (STYLE_WEAPON[base]) n.weapon = STYLE_WEAPON[base]; }
      if (weapon && !n.weapon) n.weapon = weapon;
    }
    NODES.push(n); byId[n.id] = n;
  });
  LAYOUT.nodes.forEach((n, i) => { NODES[i].links = n[7].map((j) => ids[j]); });
  // damage styles the v3 layout forgot (the fire mage had no "Infusion de feu"): each one takes the place of
  // an attribute node a few steps from the start of its sector (always the same node: the layout is fixed)
  // every sector gets its damage styles close to its start (the v3 layout had scattered them: the
  // archers' "Pointes de foudre" was 25 points away and the mages had no Foudre style at all, so a
  // lightning build was impossible for them). A style already within STYLE_NEAR points is left alone;
  // otherwise a copy takes the place of an attribute node a few steps from the start (always the same
  // node: the layout is fixed). The first 3 lines keep the places they had in v0.45.
  const STYLE_NEAR = 9;
  const STYLE_HOME = [["Infusion de feu", "mages", 4], ["Arme ensorcelée", "mages", 6], ["Flamme purifiante", "soigneurs", 4],
    ["Infusion de foudre", "mages", 5], ["Infusion de givre", "mages", 7],
    ["Infusion de foudre", "chamanes", 4], ["Infusion de givre", "chamanes", 5], ["Lame d'ombre", "chamanes", 6],
    ["Pointes de foudre", "archers", 4], ["Traits enflammés", "archers", 5], ["Flèches empoisonnées", "archers", 6], ["Double frappe", "archers", 7],
    ["Double frappe", "epeistes", 4], ["Lames empoisonnées", "epeistes", 5], ["Pas de l'ombre", "epeistes", 6], ["Coups de tonnerre", "epeistes", 7],
    ["Coups de tonnerre", "guerriers", 4], ["Lame d'ombre", "guerriers", 5], ["Bouclier sacré", "guerriers", 6], ["Marteau-bouclier", "guerriers", 7],
    ["Lumière divine", "soigneurs", 5], ["Bâton de combat", "soigneurs", 6], ["Bouclier sacré", "soigneurs", 7], ["Armure de givre", "soigneurs", 8]];
  const distFrom = (sec) => { const st = sec + "-start", dist = { [st]: 0 }, q = [st];
    for (let i = 0; i < q.length; i++) byId[q[i]].links.forEach((l) => { if (!(l in dist) && byId[l].kind !== "start") { dist[l] = dist[q[i]] + 1; q.push(l); } });
    return { dist, q }; };
  // APPEND ONLY (rule since v0.49): a change to the tree never modifies or removes a node that exists;
  // it only ADDS nodes. Each style here is a NEW node (id "xs-<sector>-<n>", fixed forever) hung on an
  // attribute node of the layout (the "anchor", which stays exactly as it was). Add new lines at the END
  // of STYLE_HOME only: the order decides the anchors and the ids.
  const avgLen = (() => { let t = 0, k = 0; NODES.slice(0, 400).forEach((n) => n.links.forEach((l) => { const m = byId[l]; t += Math.hypot(n.x - m.x, n.y - m.y); k++; })); return t / Math.max(1, k); })();
  const usedAnchor = new Set(), perSec = {};
  STYLE_HOME.forEach(([name, sec, want]) => {
    if (!STYLE_ALL[name] || !byId[sec + "-start"]) return;
    const { dist, q } = distFrom(sec);
    if (NODES.some((n) => n.name === name && n.style && dist[n.id] != null && dist[n.id] <= STYLE_NEAR)) return;
    const a = q.map((id) => byId[id]).find((x) => x.attr && x.sector === sec && dist[x.id] >= want && !usedAnchor.has(x.id));
    if (!a) return;
    usedAnchor.add(a.id);
    perSec[sec] = (perSec[sec] || 0) + 1;
    const id = "xs-" + sec + "-" + perSec[sec];
    // position: away from the start, in the free spot around the anchor that is farthest from other nodes
    const st = byId[sec + "-start"], base = Math.atan2(a.y - st.y, a.x - st.x), r = avgLen * 0.75;
    let best = null;
    [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, 3.14].forEach((da) => {
      const x = a.x + Math.cos(base + da) * r, y = a.y + Math.sin(base + da) * r;
      const near = Math.min(...NODES.map((m) => Math.hypot(m.x - x, m.y - y)));
      if (!best || near > best.near + 0.5) best = { x, y, near };
    });
    const n = { id, kind: "notable", style: true, name, fx: STYLE_ALL[name], weapon: STYLE_WEAPON[name] || null, sector: a.sector, x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10, links: [a.id], fam: null, fam2: null, added: 1 };
    NODES.push(n); byId[id] = n; a.links.push(id);
  });

  // a weapon notable must never cut the labyrinth for the other weapons: when it does (nodes the
  // class could take but cannot reach), it becomes open to every weapon
  for (let pass = 0; pass < 20; pass++) {
    let lifted = 0;
    Object.keys(CLASS_SECTOR).forEach((cls) => {
      const st = (CLASS_SECTOR[R.familyOf(cls)] || "guerriers") + "-start", seen = new Set([st]), q = [st];
      for (let i = 0; i < q.length; i++) byId[q[i]].links.forEach((l) => { const n = byId[l]; if (!seen.has(l) && n.kind !== "start" && allowed(cls, n)) { seen.add(l); q.push(l); } });
      const miss = NODES.filter((n) => n.kind !== "start" && allowed(cls, n) && !seen.has(n.id));
      if (!miss.length) return;
      const door = NODES.find((n) => n.weapon && !allowed(cls, n) && n.links.some((l) => seen.has(l)) && n.links.some((l) => !seen.has(l) && byId[l].kind !== "start"));
      if (door) { door.weapon = null; lifted++; }
    });
    if (!lifted) break;
  }
  NODES.forEach((n) => {
    n.text = (n.weapon ? WEAPON_NAMES[n.weapon] + " seulement : " : "") + fxText(n.fx);
    if (n.attr) n.text = "+8 dans la stat de ton choix (ou +15 PV), choisie en le prenant";
    if (n.socket) n.text = "Emplacement de joyau : insère un joyau (butin des cartes et des gardiens) pour gagner ses passifs. Donne-lui aussi une AFFINITÉ : ses 3 notables pris les plus proches comptent aussi pour cette famille (maîtrises).";
    n.icon = iconOf(n);
  });
})();
// picture shown in the node (games/gachamax/ui/)
function iconOf(n) {
  if (n.kind === "start") return "tree-start.png";
  if (n.socket) return "jewel.png";
  if (n.kind === "small") return "";
  if (n.weapon && !n.style) return "weapon-" + n.weapon + "-argent.png";
  if (n.fam && PS.FAMILIES[n.fam]) return PS.FAMILIES[n.fam].icon;
  const fx = n.fx;
  if (fx.element) return "el-" + fx.element + ".png";
  if (fx.conv === "mag") return "st-mag.png";
  if (fx.conv) return "st-def.png";
  return "st-crit.png";
}

// ---------- masteries (per family) and affinity jewels ----------
const MASTERY = MA.MASTERY, MASTERY_AT = MA.AT, MASTERY_NAMES = MA.NAMES;
const AFF_RADIUS = 450, AFF_MAX = 3;
// notables taken per family -> which mastery tiers are open. aff = { socketId: family }
function masteryOpen(taken, aff) {
  const cnt = {}, set = new Set(taken || []);
  const add = (f) => { if (f) cnt[f] = (cnt[f] || 0) + 1; };
  set.forEach((id) => { const n = byId[id]; if (n && (n.kind === "notable" || n.kind === "keystone") && !n.socket) { add(n.fam); add(n.fam2); } });
  Object.entries(aff || {}).forEach(([sid, f]) => {
    const s = byId[sid]; if (!s || !set.has(sid) || !MASTERY[f]) return;
    [...set].map((id) => byId[id]).filter((n) => n && n.kind === "notable" && !n.socket && n.fam !== f && n.fam2 !== f && Math.hypot(n.x - s.x, n.y - s.y) <= AFF_RADIUS)
      .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, AFF_MAX).forEach(() => add(f));
  });
  const open = [];
  Object.keys(MASTERY).forEach((f) => MASTERY_AT.forEach((need, t) => { if ((cnt[f] || 0) >= need) open.push(f + "-" + t); }));
  return { cnt, open };
}
function masteryFx(taken, chosen, aff) {
  const { open } = masteryOpen(taken, aff);
  return Object.entries(chosen || {}).filter(([key]) => open.includes(key)).map(([key, i]) => { const [f, t] = key.split("-"); const fx = (MASTERY[f] || [])[+t]; return fx && fx[i] ? Object.assign({ src: "maîtrise" }, fx[i]) : null; }).filter(Boolean);
}

// ---------- rules ----------
const sectorOf = (cls) => CLASS_SECTOR[R.familyOf(cls)] || "guerriers";
// the player may start from ANY of the 6 starts (u.treeStart, chosen while the tree is empty)
const startOf = (cls, start) => (start && SECTORS.some((x) => x.id === start) ? start : sectorOf(cls)) + "-start";
// 1 point per level, at most 100 (levels 101-150 give stat points instead, lib/save.js)
function points(unit) { return Math.min(POINT_CAP, unit.level || 1); }
// stat points: 1 per level above 100 (levels unlocked with fragments)
// v0.52: no more stat points (levels 101-150 give tree points). Kept at 0 so old saves are cleaned.
function statPoints(unit) { return 0; }
function canTake(cls, taken, id, start0) {
  const n = byId[id];
  if (!n || n.kind === "start" || taken.includes(id) || !allowed(cls, n)) return false;
  const start = startOf(cls, start0);
  return n.links.some((l) => l === start || taken.includes(l));
}
// shortest list of nodes to take to reach `id` (like PoE: click far away, the path is taken)
// free: node ids that need no link (radius jewel "Fil d'espoir", lib/armor.js)
function pathTo(cls, taken, id, free, start) {
  const n = byId[id];
  if (!n || n.kind === "start" || taken.includes(id) || !allowed(cls, n)) return null;
  if (free && free.has(id)) return [id];
  const owned = new Set(taken.concat([startOf(cls, start)]));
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
function clean(cls, taken, free, start) {
  const want = new Set((taken || []).filter((id) => byId[id] && byId[id].kind !== "start" && allowed(cls, byId[id])));
  const out = [], seen = new Set([startOf(cls, start)]), queue = [startOf(cls, start)];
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
// STAT POINTS (levels 101-150): each point = +2 in a stat (+5 PV). sp = { str: 3, ... }
const SP_VALUE = (st) => (st === "hp" ? 5 : 2);
function bonus(taken, extra, attrs, masteries, aff, sp) {
  const b = { stats: {}, pct: {}, element: null, conv: null, pass: [] };
  extra = (extra || []).concat(masteryFx(taken, masteries, aff));
  Object.entries(sp || {}).forEach(([st, n]) => { if (R.STATS.includes(st) && n > 0) b.stats[st] = (b.stats[st] || 0) + n * SP_VALUE(st); });
  // attribute nodes: the stat chosen by the player (lib/tree.js step 8)
  (taken || []).forEach((id) => { const n = byId[id]; if (n && n.attr) { const st = (attrs && R.STATS.includes(attrs[id]) && attrs[id]) || "hp"; b.stats[st] = (b.stats[st] || 0) + (st === "hp" ? 15 : 8); } });
  NUM.forEach((k) => { b[k] = 0; });
  const elw = {}, styles = new Set();
  (taken || []).map((id) => byId[id]).concat((extra || []).map((fx) => ({ fx, kind: "extra" }))).forEach((n) => {
    if (!n) return;
    if (n.style) { if (styles.has(n.name)) return; styles.add(n.name); } // 2 copies of a style = 1 style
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
function apply(stats, taken, extra, attrs, masteries, aff, sp) {
  const b = bonus(taken, extra, attrs, masteries, aff, sp);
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
function summary(taken, masteries, aff) {
  const b = bonus(taken, [], null, masteries, aff);
  const fx = Object.assign({}, b); delete fx.element;
  return { element: b.element, text: fxText(Object.assign(fx, { element: b.element })) };
}
const resetCost = (n) => 10 * n * n;

// what the phone needs to draw the tree (short keys: the tree is big)
const KIND = { start: "t", small: "s", major: "m", notable: "n", keystone: "k" };
let cached = null;
const FAM_IDS = Object.keys(PS.FAMILIES), famIdx = (f) => (f ? FAM_IDS.indexOf(f) : -1);
function data() {
  if (cached) return cached;
  const idx = {};
  NODES.forEach((n, i) => { idx[n.id] = i; });
  cached = {
    sectors: SECTORS.map((s) => ({ id: s.id, name: s.name, color: s.color })),
    families: Object.entries(PS.FAMILIES).map(([id, f]) => ({ id, name: f.name, color: f.color, icon: f.icon })),
    pointCap: POINT_CAP, affinity: { radius: AFF_RADIUS, max: AFF_MAX },
    elements: ELEMENTS,
    mastery: { at: MASTERY_AT, names: MASTERY_NAMES, list: Object.fromEntries(Object.entries(MASTERY).map(([f, tiers]) => [f, tiers.map((t) => t.map((fx) => PS.BY_ID[fx.passive].text))])) },
    weapons: WEAPON_NAMES, classWeapon: Object.fromEntries(Object.keys(R.CLASSES).concat(Object.keys(R.PROMOTIONS)).map((c) => [c, weaponOf(c)])),
    // [id, kind, sectorIndex, x, y, name ("" for small nodes), text, style(0/1), links as indexes, weapon ("" = any), icon, flags ("a" attribute node, "j" jewel socket),
    //  family index (-1 = none), 2nd family index (bridges, -1 = none)]
    nodes: NODES.map((n) => [n.id, KIND[n.kind], SECTORS.findIndex((s) => s.id === n.sector), n.x, n.y,
      n.kind === "small" ? "" : n.name, n.text, n.style ? 1 : 0, n.links.map((l) => idx[l]), n.weapon || "", n.icon || "", (n.attr ? "a" : "") + (n.socket ? "j" : ""), famIdx(n.fam), famIdx(n.fam2)]),
  };
  return cached;
}

module.exports = { WEAPON_NAMES, weaponOf, allowed, SEED, POINT_CAP, SECTORS, CLASS_SECTOR, ELEMENTS, NODES, byId, sectorOf, startOf, points, statPoints, SP_VALUE, canTake, pathTo, clean, bonus, apply, summary, resetCost, fxText, data,
  MASTERY, MASTERY_AT, MASTERY_NAMES, masteryOpen, masteryFx };
