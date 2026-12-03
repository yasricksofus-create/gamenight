// XP simulation: how long a team takes to reach level 100 (game left running). Usage: node tools/gachamax-xp-sim.js mage
const P = require("path").join(__dirname, "..", "games", "gachamax") + "/";
const SV = require(P + "lib/save.js"), R = require(P + "lib/rules.js"), GM = require(P + "server.js"), T = SV.TREE;
const team = (process.argv[2] || "mage").split(",");
let now = Date.parse("2027-01-01T00:00:00Z");
const s = SV.normalize(SV.emptySave(now), now);
team.forEach((c, i) => GM.ACTIONS.create(s, { name: "H" + i, cls: c }, now));
s.team = s.chars.map((c) => c.id); s.chars.forEach((c) => { c.tree = c.tree || []; }); console.log("heroes", s.chars.length);
const promo = { mage: "sage", epeiste: "heros", soigneur: "eveque", archer: "tireur", hachier: "berserker", lancier: "sentinelle" };
const spendTree = (c) => { // greedy: closest node, a few times
  for (let k = 0; k < 120; k++) { const free = T.points(c) - c.tree.length; if (free <= 0) return;
    let best = null; for (const n of T.NODES) { if (n.kind === "start" || n.attr) continue; const p = T.pathTo(c.cls, c.tree, n.id, null, c.treeStart); if (p && p.length <= free && (!best || p.length < best.length || (p.length === best.length && n.kind === "notable"))) best = p; if (best && best.length === 1) break; }
    if (!best) return; GM.ACTIONS.treeTake(s, { id: c.id, node: best[best.length - 1] }, now); } };
const H = 3600e3; let lastLvl = 0;
for (let h = 1; h <= 24 * 30; h++) {
  now += H; SV.advance(s, now);
  s.chars.forEach((c) => { if (R.canPromote(c) && promo[c.cls]) GM.ACTIONS.promote(s, { id: c.id, to: promo[c.cls] }, now); spendTree(c); });
  const lv = Math.min(...s.chars.map((c) => c.level));
  if ([1, 2, 4, 8, 12, 24, 48, 72, 96, 168, 336, 504, 720].includes(h) || (lv >= 100 && lastLvl < 100))
    console.log(`${String(h).padStart(4)} h (${(h / 24).toFixed(1)} j): niveaux ${s.chars.map((c) => c.level).join("/")}  étage ${s.dungeon.floor} (record ${s.dungeon.best})  farm=${!!s.dungeon.farming}`);
  lastLvl = lv; if (lv >= 100) break;
}
