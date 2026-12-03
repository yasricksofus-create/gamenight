// Balance check of the dungeon fights: how often a team loses ON TIME (round limit)
// and how long fights last, floor by floor, while the game runs by itself.
// Usage: node tools/gachamax-fight-sim.js mage,epeiste,soigneur [days]
const P = require("path").join(__dirname, "..", "games", "gachamax") + "/";
const SV = require(P + "lib/save.js"), R = require(P + "lib/rules.js"), GM = require(P + "server.js"), DG = require(P + "lib/dungeon.js"), T = SV.TREE;
const team = (process.argv[2] || "mage").split(","), days = Number(process.argv[3] || 6);
const stats = {}; // bracket -> {n, win, timeout, rounds}
// every dungeon battle goes through R.createBattle: keep them, read the result after each hour
const made = [];
const cb = R.createBattle;
R.createBattle = function (sides, opts) { const b = cb.apply(this, arguments); if (opts && opts.timeoutWinner === 1) made.push(b); return b; };
function collect(floor) {
  while (made.length) {
    const b = made.shift(); if (!b.over) continue;
    const g = b.maxRounds === 30, lo = Math.floor((floor - 1) / 10) * 10 + 1;
    const k = (g ? "G" : " ") + String(lo).padStart(3) + "-" + (lo + 9);
    const x = stats[k] || (stats[k] = { n: 0, win: 0, timeout: 0, rounds: 0 });
    x.n++; x.win += b.winner === 0 ? 1 : 0; x.timeout += b.round >= b.maxRounds ? 1 : 0; x.rounds += b.round;
  }
}
let now = Date.parse("2027-01-01T00:00:00Z");
const s = SV.normalize(SV.emptySave(now), now);
team.forEach((c, i) => GM.ACTIONS.create(s, { name: "H" + i, cls: c }, now));
s.team = s.chars.map((c) => c.id);
const promo = { mage: "sage", epeiste: "heros", soigneur: "eveque", archer: "tireur", hachier: "berserker", lancier: "sentinelle" };
const spendTree = (c) => {
  for (let k = 0; k < 120; k++) { const free = T.points(c) - (c.tree || []).length; if (free <= 0) return;
    let best = null; for (const n of T.NODES) { if (n.kind === "start" || n.attr) continue; const p = T.pathTo(c.cls, c.tree || [], n.id, null, c.treeStart); if (p && p.length <= free && (!best || p.length < best.length)) best = p; if (best && best.length === 1) break; }
    if (!best) return; GM.ACTIONS.treeTake(s, { id: c.id, node: best[best.length - 1] }, now); } };
for (let h = 1; h <= 24 * days; h++) {
  const fl = s.dungeon.fighting || s.dungeon.floor; now += 3600e3; SV.advance(s, now); collect(fl);
  s.chars.forEach((c) => { if (R.canPromote(c) && promo[c.cls]) GM.ACTIONS.promote(s, { id: c.id, to: promo[c.cls] }, now); spendTree(c); });
}
console.log(`équipe ${team.join("+")} · ${days} j · niveaux ${s.chars.map((c) => c.level).join("/")} · record ${s.dungeon.best}`);
console.log("étages     combats  victoires  perdus au temps  tours moyens");
Object.keys(stats).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)) || a.localeCompare(b)).forEach((k) => {
  const b = stats[k];
  console.log(`${k.padEnd(10)} ${String(b.n).padStart(7)}  ${String(Math.round((b.win / b.n) * 100)).padStart(8)} %  ${String(Math.round((b.timeout / b.n) * 100)).padStart(14)} %  ${(b.rounds / b.n).toFixed(1).padStart(11)}`);
});
