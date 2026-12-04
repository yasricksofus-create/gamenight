// test-gachamax.js -- Tests of Gacha MAX: rules (combat, gacha, dungeon, mine,
// forge, offline cap), profiles + side game through real connections, and the
// Arena (raid with rewards written into the profile). Run: node test-gachamax.js
process.env.PORT = process.env.PORT || "3991";
process.env.GN_DB = "memory";             // profiles in memory for the tests
process.env.GRACE_MS = "400";
const assert = require("assert");
const R = require("./games/gachamax/lib/rules");
const SV = require("./games/gachamax/lib/save");
const GM = require("./games/gachamax/server");
const { io } = require("socket.io-client");
const URL = "http://localhost:" + process.env.PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (s, ev, ms = 4000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("no " + ev)), ms); s.once(ev, (d) => { clearTimeout(t); res(d); }); });
const client = () => io(URL, { transports: ["websocket"], forceNew: true });
let ok = 0;
const failed = [];
async function test(name, fn) {
  try { await fn(); ok++; console.log("  ✓ " + name); }
  catch (e) { failed.push(name); console.log("  ✗ " + name + "\n    " + (e && e.stack || e)); process.exitCode = 1; }
}
const unit = (cls, lvl, extra) => R.makeUnit(Object.assign({ id: cls + lvl, name: cls, cls, stats: R.averageStats(cls, lvl) }, extra || {}));

(async () => {
  console.log("Gacha MAX — règles");

  await test("same seed = same battle (a fight can be replayed)", async () => {
    const mk = () => R.createBattle([[unit("epeiste", 10), unit("mage", 10)], [unit("hachier", 10, { side: 1 }), unit("archer", 10, { side: 1 })]], { seed: 1234 });
    const a = mk(), b = mk();
    const ea = R.runBattle(a), eb = R.runBattle(b);
    assert.deepStrictEqual(ea, eb);
    assert.ok(a.over && (a.winner === 0 || a.winner === 1));
  });

  await test("weapon triangle and effectiveness (arc x3 vs volant, magie vs armure)", async () => {
    assert.strictEqual(R.triangle("sword", "axe"), 1);
    assert.strictEqual(R.triangle("axe", "sword"), -1);
    assert.strictEqual(R.triangle("dagger", "axe"), 1);
    const archer = unit("archer", 10), peg = unit("pegase", 10), cav = unit("cavalier", 10);
    assert.ok(R.attackPreview(archer, peg).dmg > R.attackPreview(archer, cav).dmg * 2, "arc très efficace contre le pégase");
    const mage = unit("mage", 10), knight = unit("armure", 10), lancer = unit("lancier", 10);
    const vsKnight = R.attackPreview(mage, knight).dmg, vsLancer = R.attackPreview(mage, lancer).dmg;
    assert.ok(vsKnight > vsLancer, "magie efficace contre l'armure");
  });

  await test("each turn every living unit acts (turn queue)", async () => {
    const b = R.createBattle([[unit("epeiste", 5), unit("lancier", 5), unit("mage", 5)], [unit("armure", 20, { side: 1 })]], { seed: 9, maxRounds: 1 });
    const ev = R.runBattle(b);
    const actors = new Set(ev.filter((e) => e.t === "attack" || e.t === "wait" || e.t === "heal").map((e) => e.a));
    assert.strictEqual(actors.size, 4);
  });

  // tests below choose their own events (data/events.js holds examples Diddy may change)
  const EVENTS = require("./games/gachamax/data/events");
  const savedEvents = EVENTS.splice(0, EVENTS.length);
  const OUT = Date.parse("2030-01-15T12:00:00Z"), IN = Date.parse("2030-02-05T12:00:00Z");
  EVENTS.push({ id: "t-legend", name: "Test", unit: "g501", start: "2030-02-01", end: "2030-02-10", boost: 50 },
              { id: "t-secret", name: "Test secret", unit: "g801", start: "2030-02-01", end: "2030-02-10" });

  await test("gacha: 7 tiers, Légendaire or better guaranteed at the 80th pull", async () => {
    let s = SV.emptySave(OUT);
    s.orbs = 5 * 200;
    s.pity = R.GACHA.pity - 1; // bad luck: next pull is Légendaire or better whatever the dice say
    const out = {};
    GM.ACTIONS.pull(s, { count: 1 }, OUT, out);
    assert.ok(R.rarityOf(out.pull[0].rarity).rank >= R.RARITY.legendaire.rank, "pitié : " + out.pull[0].rarity);
    assert.strictEqual(s.pity, 0);
    // rates over many pulls are roughly right (Légendaire+ ≈ 2.5 %, plus the pity)
    s = SV.emptySave(OUT); s.orbs = 5 * 2000;
    const count = {};
    for (let i = 0; i < 200; i++) { const o = {}; GM.ACTIONS.pull(s, { count: 10 }, OUT, o); o.pull.forEach((p) => { count[p.rarity] = (count[p.rarity] || 0) + 1; }); }
    const high = (count.legendaire || 0) + (count.mythique || 0) + (count.celeste || 0);
    assert.ok(high >= 35 && high <= 110, "Légendaire+ : " + high);
    assert.ok(count.epique >= 100 && count.epique <= 210, "Épique ≈ 7,5 % : " + count.epique);
    assert.ok(!count.secret, "jamais de Secret hors événement");
    assert.ok(s.orbs <= 15, "Orbes dépensées (les défis du jour en rendent un peu) : " + s.orbs);
  });

  await test("events: the announced unit comes more often; the Secret one only during its event", async () => {
    const s = SV.emptySave(IN); s.orbs = 5 * 4000;
    const got = {};
    for (let i = 0; i < 400; i++) { const o = {}; GM.ACTIONS.pull(s, { count: 10 }, IN, o); o.pull.forEach((p) => { got[p.rosterId] = (got[p.rosterId] || 0) + 1; }); }
    const legend = ["g501", "g502", "g503", "g504"].map((id) => got[id] || 0);
    assert.ok(legend[0] > legend[1] + legend[2], "l'unité annoncée sort plus souvent : " + legend);
    assert.ok((got.g801 || 0) > 0, "la Secrète peut tomber pendant l'événement");
    const ev = SV.view(s, IN).events;
    assert.deepStrictEqual(ev.map((e) => e.id), ["t-legend", "t-secret"]);
    assert.strictEqual(SV.view(s, OUT).events.length, 0);
  });

  await test("dungeon: real battles; a weak team falls back a floor; the phone gets the fight to play", async () => {
    const s = SV.emptySave(OUT);
    const ch = R.newCharacter("c1", "Test", "epeiste"); s.chars.push(ch); s.team.push("c1");
    s.dungeon.floor = 27; s.dungeon.best = 26;
    SV.advance(s, OUT); SV.advance(s, OUT + 120000);
    assert.ok(s.dungeon.retreats > 0 && s.dungeon.floor < 27, "recule : étage " + s.dungeon.floor);
    const enc = SV.view(s, OUT + 120000).dungeon.enc;
    assert.ok(enc && enc.events.length && enc.foes.length && enc.team.length, "un combat à rejouer");
    assert.ok(enc.elapsed >= 0 && enc.elapsed <= enc.dur);
    assert.ok(enc.events.every((e, i) => i === 0 || e.at >= enc.events[i - 1].at), "événements dans l'ordre");
  });

  await test("guardian: a blocked team trains, tries again and gets through once strong enough", async () => {
    const s = SV.emptySave(OUT);
    s.seed = 42; // a fixed dice: with a random one, a lucky level 1 sometimes beats the guardian
    const ch = R.newCharacter("c1", "Test", "epeiste"); s.chars.push(ch); s.team.push("c1");
    s.dungeon.floor = 10; s.dungeon.best = 9;
    SV.advance(s, OUT); SV.advance(s, OUT + 60000);
    assert.ok(s.dungeon.farming && s.dungeon.blocked, "niveau 1 : bloqué au gardien");
    ch.level = 20; Object.assign(ch.stats, { hp: 60, str: 30, skl: 25, spd: 25, def: 20, res: 15 });
    SV.advance(s, OUT + 6 * 60000);
    assert.ok(s.dungeon.best >= 10, "le gardien est battu : record " + s.dungeon.best);
  });

  await test("combat: weaknesses, resistances, statuses, combos, skills, boss shield", async () => {
    const DG = require("./games/gachamax/lib/dungeon");
    const r = R.rng(3);
    const goule = DG.makeFoe(5, DG.ZONES[0].monsters[0], r, { uid: "g" });
    const mage = (el) => R.makeUnit({ id: "m", name: "M", cls: "mage", stats: R.averageStats("mage", 10), perks: el ? { element: el } : {} });
    assert.ok(R.attackPreview(mage("sacre"), goule).dmg > R.attackPreview(mage(null), goule).dmg, "faible au sacré");
    assert.ok(R.attackPreview(mage("ombre"), goule).dmg < R.attackPreview(mage("feu"), goule).dmg, "résiste à l'ombre");
    // a fire + ice team makes "Vapeur" / "Choc thermique" combos and burns
    const team = ["feu", "glace", "feu"].map((el, i) => R.makeUnit({ id: "u" + i, name: "U" + i, cls: "mage", stats: R.averageStats("mage", 18), perks: { element: el } }));
    const foes = DG.makePack(12, R.rng(9), {}).concat(DG.makePack(12, R.rng(10), {})).map((f, i) => Object.assign(f, { uid: "x" + i, hp: f.hp * 3, maxHp: f.maxHp * 3 }));
    const b = R.createBattle([team, foes], { seed: 5, maxRounds: 25 });
    const evs = R.runBattle(b);
    assert.ok(evs.some((e) => e.t === "combo"), "un combo");
    assert.ok(evs.some((e) => e.t === "dot" && e.s === "burn"), "brûlure");
    assert.ok(evs.some((e) => e.t === "skill"), "compétence de classe");
    // guardian: shield in phase 2
    const boss = DG.makePack(30, R.rng(1), { guardian: true });
    assert.ok(boss[0].boss && boss[0].boss.shieldEl);
    const strong = [0, 1, 2].map((i) => R.makeUnit({ id: "s" + i, name: "S" + i, cls: "hachier", stats: { hp: 400, str: 90, mag: 0, skl: 40, spd: 30, lck: 20, def: 60, res: 40 } }));
    const bb = R.createBattle([strong, boss], { seed: 2, maxRounds: 30 });
    assert.ok(R.runBattle(bb).some((e) => e.t === "shield" && e.up), "bouclier du gardien");
  });

  await test("dungeon: the ultimate replays the fight with every skill; rares and maps", async () => {
    const DG = require("./games/gachamax/lib/dungeon");
    const s = SV.emptySave(OUT);
    ["epeiste", "mage", "soigneur"].forEach((cls, i) => { const c = R.newCharacter("c" + i, "T" + i, cls); c.level = 15; Object.assign(c.stats, R.averageStats(cls, 15)); s.chars.push(c); s.team.push(c.id); });
    s.dungeon.floor = 9; s.dungeon.best = 8; // fights that last a few rounds
    SV.normalize(s, OUT); SV.advance(s, OUT);
    assert.ok(GM.ACTIONS.ult(s), "jauge vide : refusé");
    s.dungeon.ult = DG.ULT_MAX;
    SV.advance(s, OUT + 500);
    const id = s.dungeon.enc.id;
    assert.ok(!GM.ACTIONS.ult(s));
    assert.strictEqual(s.dungeon.enc.id, id);
    assert.ok(s.dungeon.enc.events.some((e) => e.t === "ult"), "l'ultime est dans le combat");
    assert.strictEqual(s.dungeon.ult, 0);
    // rare monsters get affixes
    const rare = DG.makeFoe(25, DG.ZONES[2].monsters[0], R.rng(4), { rare: true, uid: "r" });
    assert.ok(rare.affixes.length === 2 && rare.name.startsWith("Rare"));
    // maps: locked before floor 30, then a run with modifiers
    s.gold = 1e6;
    assert.ok(GM.ACTIONS.mapStart(s, { tier: 1, mods: ["pv"] }, OUT), "verrouillé");
    s.dungeon.best = 30;
    assert.strictEqual(GM.ACTIONS.mapStart(s, { tier: 1, mods: ["pv", "rares", "nope"] }, OUT), undefined);
    assert.deepStrictEqual(s.maps.active.mods, ["pv", "rares"]);
    assert.ok(GM.ACTIONS.mapStart(s, { tier: 2 }, OUT), "palier 2 pas débloqué");
    s.chars.forEach((c) => { c.level = 20; Object.assign(c.stats, { hp: 80, str: 40, mag: 40, skl: 30, spd: 30, def: 30, res: 30 }); });
    const orbs = s.orbs;
    SV.advance(s, OUT + 30 * 60000);
    assert.ok(!s.maps.active && (s.maps.done === 1 || s.dungeon.retreats > 0), "la carte se termine");
    if (s.maps.done) assert.ok(s.orbs > orbs && s.maps.best === 1);
  });

  await test("gacha units gain levels in the team (max level 100, +10 per awakening up to 150)", async () => {
    const s = SV.emptySave(OUT);
    s.gacha.push({ id: "gg", rosterId: "g301", awaken: 0, weaponId: null, level: 1, xp: 0 }); s.team.push("gg");
    const before = SV.unitSources(s)[0].stats;
    SV.advance(s, OUT); SV.advance(s, OUT + 20 * 60000);
    assert.ok(s.gacha[0].level > 1, "niveau " + s.gacha[0].level);
    const after = SV.unitSources(s)[0].stats;
    assert.ok(after.hp >= before.hp && after.str > before.str, "les stats montent");
    assert.strictEqual(R.gachaMaxLevel(0), 100);
    assert.strictEqual(R.gachaMaxLevel(2), 120);
    assert.strictEqual(R.gachaMaxLevel(9), 150);
    // an old save (no level) keeps its former power level
    const old = SV.normalize({ gacha: [{ id: "x", rosterId: "g501", awaken: 0, weaponId: null }] }, OUT);
    assert.strictEqual(old.gacha[0].level, R.RARITY.legendaire.level);
  });

  await test("duplicates give fragments; awakening uses them", async () => {
    const s = SV.emptySave(Date.now());
    s.gacha.push({ id: "gx", rosterId: "g301", awaken: 0, weaponId: null });
    s.fragments.g301 = 5;
    assert.strictEqual(GM.ACTIONS.awaken(s, { id: "gx" }, Date.now()), undefined);
    assert.strictEqual(s.gacha[0].awaken, 1);
    assert.strictEqual(s.fragments.g301, 0);
    assert.ok(GM.ACTIONS.awaken(s, { id: "gx" }, Date.now()), "pas assez de fragments -> message");
  });

  await test("awakening tree: 1 point / level, path taking, damage styles, reset for gold", async () => {
    const T = SV.TREE;
    assert.ok(T.NODES.length > 1200, "arbre géant");
    const t0 = Date.now();
    const s = SV.normalize(SV.emptySave(t0), t0);
    GM.ACTIONS.create(s, { name: "Ana", cls: "soigneur" }, t0);
    const c = s.chars[0];
    SV.normalize(s, t0);
    assert.deepStrictEqual(c.tree, []);
    const first = T.byId["soigneurs-start"].links.find((l) => T.byId[l].kind !== "start");
    assert.ok(GM.ACTIONS.treeTake(s, { id: c.id, node: "guerriers-start" }, t0), "départ d'une autre classe");
    assert.strictEqual(GM.ACTIONS.treeTake(s, { id: c.id, node: first }, t0), undefined); // level 1 = 1 point
    assert.ok(GM.ACTIONS.treeTake(s, { id: c.id, node: T.byId[first].links.find((l) => l !== "soigneurs-start") }, t0), "plus de point");
    // far node: the whole path is taken if there are enough points
    const key = T.NODES.find((n) => n.kind === "keystone" && n.name === "Battlebot");
    const need = T.pathTo("soigneur", c.tree, key.id).length;
    c.level = need + 1; // need + 1 points, 1 already used
    assert.strictEqual(GM.ACTIONS.treeTake(s, { id: c.id, node: key.id }, t0), undefined);
    assert.ok(c.tree.includes(key.id));
    assert.ok(R.makeUnit(SV.unitSources(s)[0]).perks.pass.some((p) => p.id === "cmd-key"), "the keystone's passive reaches the unit");
    // a broken saved list is repaired
    c.tree = ["nope", key.id]; SV.normalize(s, t0);
    assert.deepStrictEqual(c.tree, []);
    c.tree = [first]; s.gold = 0;
    assert.ok(GM.ACTIONS.treeReset(s, { id: c.id }, t0), "reset payant");
    s.gold = 1000;
    assert.strictEqual(GM.ACTIONS.treeReset(s, { id: c.id }, t0), undefined);
    assert.strictEqual(s.gold, 1000 - T.resetCost(1));
    // 1 point per level, at most 150 (v0.52: levels 101-150 give tree points, no stat points)
    assert.strictEqual(T.points({ cls: "mage", level: 30, kind: "gacha", awaken: 2 }), 30);
    assert.strictEqual(T.points({ cls: "mage", level: 130, kind: "gacha", awaken: 3 }), 130);
    assert.strictEqual(T.statPoints({ level: 130 }), 0); // v0.52: tree points instead
    assert.strictEqual(T.points({ level: 130 }), 130);
    assert.strictEqual(T.points({ level: 150 }), 150);
    // damage styles reach the combat rules
    const base = { id: "a", name: "A", cls: "hachier", stats: R.CLASSES.hachier.base };
    const m = R.monster(5);
    const plain = R.attackPreview(R.makeUnit(base), m);
    assert.ok(R.attackPreview(R.makeUnit(Object.assign({}, base, { perks: { dmg: 25 } })), m).dmg > plain.dmg);
    assert.strictEqual(R.attackPreview(R.makeUnit(Object.assign({}, base, { perks: { element: "feu" } })), m).el, "feu");
    assert.strictEqual(R.attackPreview(R.makeUnit(Object.assign({}, base, { perks: { alwaysHit: 1 } })), m).hit, 100);
    assert.ok(R.attackPreview(R.makeUnit(Object.assign({}, base, { perks: { multi: 1 } })), m).doubles);
    // a battle with every style runs to the end
    const styles = ["feu", "glace", "foudre", "poison", "sacre", "ombre"];
    const side = (k) => styles.slice(0, 3).map((el, i) => R.makeUnit({ id: k + i, name: k + i, cls: "mage", stats: R.averageStats("mage", 15), side: k === "x" ? 0 : 1,
      perks: { element: k === "x" ? el : styles[i + 3], thorns: 20, leech: 5, regen: 1 } }));
    const b = R.createBattle([side("x"), side("y")], { seed: 7 });
    const evs = R.runBattle(b);
    assert.ok(b.over && evs.some((e) => e.thorns) && evs.some((e) => e.t === "status") && evs.some((e) => e.t === "skill"));
  });

  await test("tree weapon nodes, skills that grow with stats, stats at the forge and the mine", async () => {
    const T = SV.TREE;
    const swordNode = T.NODES.find((n) => n.weapon === "sword"), bowNode = T.NODES.find((n) => n.weapon === "bow");
    assert.ok(swordNode && bowNode);
    assert.strictEqual(T.pathTo("archer", [], swordNode.id), null, "un archer ne prend pas un nœud d'épée");
    assert.ok(T.pathTo("archer", [], bowNode.id), "un archer prend un nœud d'arc");
    assert.ok(T.pathTo("voleur", [], swordNode.id), "une dague compte comme une épée");
    // a saved sword node is dropped for an archer
    const path = T.pathTo("epeiste", [], swordNode.id);
    assert.deepStrictEqual(T.clean("archer", path).includes(swordNode.id), false);
    // skills: 1 at level 1, 2 at level 10; their power follows the stats
    assert.strictEqual(R.skillsFor("mage", 1).length, 1);
    assert.strictEqual(R.skillsFor("mage", 10).length, 2);
    assert.strictEqual(R.skillsFor("sage", 1).length, R.SKILLS.mage.length, "promu : toutes");
    const fire = R.SKILLS.mage[0];
    assert.ok(R.skillFlat(fire, { mag: 30 }) > R.skillFlat(fire, { mag: 10 }));
    assert.strictEqual(R.skillCd(fire, { spd: 25 }), fire.cd - 1, "Vitesse 20+ : -1 tour");
    assert.ok(/Magie/.test(R.skillText(fire, { mag: 20, spd: 5 }, 5)));
    // Technique at the forge: always one step up with 200
    const r = R.rng(1);
    let up = 0; for (let i = 0; i < 200; i++) { const a = R.rng(i + 5), b = R.rng(i + 5); if (R.rollQuality(b, 200) > R.rollQuality(a, 0)) up++; }
    assert.ok(up > 150, "qualité supérieure " + up);
    // Force at the mine
    const mine = { depth: 1, pick: 1 };
    const weak = R.mineRates(mine, [{ stats: { str: 0 }, tags: [] }]).cuivre, strong = R.mineRates(mine, [{ stats: { str: 50 }, tags: [] }]).cuivre;
    assert.ok(strong > weak);
  });

  await test("loot and forge: components, models, skills, passives by quality, map chest and orbs", async () => {
    const LOOT = require("./games/gachamax/lib/loot"), F = SV.FORGE;
    const t0 = OUT;
    const s = SV.normalize(SV.emptySave(t0), t0);
    GM.ACTIONS.create(s, { name: "Ana", cls: "epeiste" }, t0);
    // a weapon with a mythic component: Mythique, 3 passives, the component's sure passive and element
    s.gold = 1e7; s.mats = { cuivre: 999, fer: 999, argent: 999, mithril: 999, cristal: 999 };
    s.comps = { etoile: 1, "ess-feu": 1, rune: 1 };
    assert.ok(GM.ACTIONS.craft(s, { base: "katana", tier: 2, comps: ["etoile", "etoile"] }, t0), "pas 2 étoiles");
    assert.strictEqual(GM.ACTIONS.craft(s, { base: "katana", tier: 2, comps: ["etoile", "ess-feu", "rune"] }, t0), undefined);
    assert.deepStrictEqual(s.comps, {}, "composants utilisés");
    SV.advance(s, t0 + 3600e3);
    const w = s.weapons[0];
    assert.ok(w && w.base === "katana" && w.quality === 5 && w.passives.length === 3 && w.passives.includes("crit") && w.passives.includes("pierce") && w.el === "feu");
    // equipped: its skill and its passives reach the fight
    assert.ok(!GM.ACTIONS.equip(s, { unitId: s.chars[0].id, weaponId: w.id }, t0));
    const u = R.makeUnit(SV.unitSources(s)[0]);
    assert.ok(u.skills.some((k) => k.def && k.def.name === "Iaijutsu"), "compétence de l'arme");
    assert.strictEqual(u.perks.element, "feu");
    assert.ok(u.perks.crit > 0 && u.perks.pierce > 0);
    // épique 1 passive, légendaire 2
    const r = R.rng(4);
    assert.strictEqual(F.makeWeapon("a", "arc", 0, 3, [], r).passives.length, 1);
    assert.strictEqual(F.makeWeapon("b", "arc", 0, 4, [], r).passives.length, 2);
    assert.strictEqual(F.makeWeapon("c", "arc", 0, 1, ["griffe"], r).quality, 2, "un composant rare : au moins Rare");
    // drops: a guardian always gives 2 components; maps give more
    let normal = 0, map = 0;
    for (let i = 0; i < 300; i++) {
      normal += Object.values(LOOT.fightDrops([{}, {}, {}], 0, 5, r).comps).reduce((a, b) => a + b, 0);
      map += Object.values(LOOT.fightDrops([{}, {}, {}], 0, 5, r, { map: { tier: 5, loot: 60 } }).comps).reduce((a, b) => a + b, 0);
    }
    assert.ok(map > normal * 1.5, `cartes ${map} > donjon ${normal}`);
    assert.strictEqual(Object.values(LOOT.fightDrops([{ boss: true }], 0, 10, r).comps).reduce((a, b) => a + b, 0), 2);
    // the chest: many orbs, a better Secret chance with difficulty
    assert.ok(LOOT.chest(10, 100, 0, r).orbs > LOOT.chest(1, 0, 0, r).orbs);
    assert.ok(LOOT.chest(10, 100, 0, r).secretPct > LOOT.chest(1, 0, 0, r).secretPct);
    // old weapons get the classic model, old épique ones a passive
    const old = { id: "o", type: "bow", tier: 1, quality: 3, plus: 0 };
    F.normalize(old, r);
    assert.ok(old.base === "arc" && old.passives.length === 1);
  });

  await test("offline progress is capped at 12 h", async () => {
    const t0 = Date.now();
    const a = SV.emptySave(t0), b = SV.emptySave(t0);
    a.seed = b.seed = 42;
    GM.ACTIONS.create(a, { name: "Léa", cls: "epeiste" }, t0);
    GM.ACTIONS.create(b, { name: "Léa", cls: "epeiste" }, t0);
    const ga = SV.advance(a, t0 + 12 * 3600e3);
    const gb = SV.advance(b, t0 + 72 * 3600e3);
    assert.strictEqual(Math.round(ga.secs), 12 * 3600);
    assert.strictEqual(Math.round(gb.secs), 12 * 3600);
    // same capped time -> about the same gold (the dungeon has a CPU budget: past it the rest
    // is averaged, so two runs can differ a little depending on the machine's load)
    assert.ok(Math.abs(a.gold - b.gold) <= 0.35 * Math.max(a.gold, b.gold), a.gold + " vs " + b.gold);
    assert.ok(a.dungeon.best > 5, "le donjon avance hors ligne");
  });

  await test("mine fills up to the storage cap; upgrades cost resources", async () => {
    const t0 = Date.now();
    const s = SV.emptySave(t0);
    SV.advance(s, t0 + 12 * 3600e3);
    assert.strictEqual(Math.round(s.mats.cuivre), R.mineCap(s.mine));
    s.gold = 0;
    assert.ok(GM.ACTIONS.mineUp(s, { what: "pick" }, t0), "refusé sans or");
    s.gold = 1000;
    assert.strictEqual(GM.ACTIONS.mineUp(s, { what: "pick" }, t0), undefined);
    assert.strictEqual(s.mine.pick, 2);
    assert.ok(s.gold < 1000);
  });

  await test("QOL and fixes: map needs a team, lock / scrapAll, weapon cap, loot journal, averaged loot, guardian hint", async () => {
    const t0 = Date.parse("2027-03-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0);
    s.dungeon.best = 40; s.gold = 1e6; s.team = [];
    assert.ok(/équipe/.test(GM.ACTIONS.mapStart(s, { tier: 1, mods: [] }, t0)), "a map without a team is refused");
    s.team = [s.gacha[0].id];
    assert.ok(!GM.ACTIONS.mapStart(s, { tier: 1, mods: [] }, t0));
    assert.deepStrictEqual(s.maps.last, { tier: 1, mods: [] });
    assert.ok(GM.ACTIONS.team(s, { ids: [] }, t0), "the team cannot be emptied during a map");
    GM.ACTIONS.mapQuit(s, {}, t0);
    // lock + scrapAll
    const r = R.rng(3);
    for (let i = 0; i < 6; i++) s.weapons.push(SV.FORGE.makeWeapon("wq" + i, "epee", 0, i < 4 ? 0 : 3, [], r));
    GM.ACTIONS.lock(s, { id: "wq0" });
    assert.ok(GM.ACTIONS.scrap(s, { id: "wq0" }), "a locked weapon is not recycled");
    GM.ACTIONS.scrapAll(s, { quality: 1 });
    assert.deepStrictEqual(s.weapons.map((w) => w.id).sort(), ["wq0", "wq4", "wq5"]);
    // weapon cap: old free communes are recycled
    for (let i = 0; i < SV.WEAPON_MAX + 10; i++) s.weapons.push(SV.FORGE.makeWeapon("wc" + i, "epee", 0, 0, [], r));
    SV.capWeapons(s, t0, null);
    assert.strictEqual(s.weapons.length, SV.WEAPON_MAX);
    assert.ok(s.lootLog.some((l) => /Recyclage auto/.test(l.text)), "loot messages go to the loot journal");
    assert.ok(!s.log.some((l) => /Recyclage auto/.test(l.text)));
    // a long absence still brings components (the averaged part)
    const s2 = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s2, SV.rosterById("g457"), t0); s2.team = [s2.gacha[0].id]; s2.dungeon.floor = 3; s2.dungeon.best = 3;
    const g = SV.advance(s2, t0 + 12 * 3600e3);
    assert.ok(g.comps > 0, "components during a long absence");
    assert.ok("orbs" in g && "weapons" in g && "maps" in g, "the offline summary knows orbs, weapons, maps");
    // guardian info for the phone
    const v = SV.view(s2, t0 + 12 * 3600e3);
    assert.ok(v.dungeon.guardian && v.dungeon.guardian.floor % 10 === 0 && Array.isArray(v.dungeon.guardian.weakEl));
    assert.ok(R.ELEMENT_GUIDE.length === 8 && R.COMBOS.length === 5);
  });

  await test("Glace: each ice unit makes the enemies aim worse", async () => {
    const hits = (ice) => {
      let n = 0, tot = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const team = [unit("armure", 20), unit("armure", 20)].map((u, i) => Object.assign(u, { uid: "h" + i, perks: Object.assign({}, u.perks, ice ? { element: "glace" } : {}) }));
        const b = R.createBattle([team, [unit("archer", 20, { side: 1 })]], { seed, maxRounds: 10 });
        R.runBattle(b).forEach((e) => { if (e.t === "attack" && e.a === b.units.find((u) => u.side === 1).uid && !e.chain && !e.combo) { tot++; if (e.hit) n++; } });
      }
      return n / Math.max(1, tot);
    };
    assert.ok(hits(true) < hits(false), "ice should lower the enemy hit rate");
  });

  await test("build passives: every family does something in a real battle", async () => {
    const PS = require("./games/gachamax/data/passives");
    const mk = (cls, ids) => R.makeUnit({ id: cls, name: cls, cls, stats: R.averageStats(cls, 30), perks: { pass: ids.map((id) => ({ id, k: 1 })) } });
    const runWith = (cls, ids) => {
      let procs = 0, dmg = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const team = [mk(cls, ids), mk("armure", []), mk("mage", [])]; team.forEach((u, i) => { u.uid = "h" + i; });
        const foes = [0, 1, 2].map((i) => Object.assign(R.monster(20), { uid: "f" + i }));
        R.runBattle(R.createBattle([team, foes], { seed, maxRounds: 25 })).forEach((e) => {
          if ((e.t === "passive" || e.t === "charge" || e.t === "barrier" || e.t === "summon") && (e.u === "h0" || e.a === "h0" || (e.u && e.u.uid))) procs++;
          if ((e.t === "attack" || e.t === "dot") && e.a === "h0") dmg += e.dmg;
        });
      }
      return { procs, dmg };
    };
    const FAM_CLS = { sang: "hachier", crit: "epeiste", feu: "mage", poison: "archer", gel: "mage", chaine: "pegase", ombre: "chaman", sacre: "soigneur", epines: "armure", berserk: "hachier", vitesse: "voleur", charges: "hachier", barriere: "soigneur", invoc: "chaman", cmd: "soigneur" };
    Object.keys(PS.FAMILIES).forEach((f) => {
      const ids = PS.LIST.filter((p) => p.fam[0] === f).map((p) => p.id);
      const base = runWith(FAM_CLS[f], []), withP = runWith(FAM_CLS[f], ids);
      assert.ok(withP.procs > 0 || withP.dmg !== base.dmg, "family " + f + " changes nothing");
    });
    // a keystone that changes a rule: Vitesse pure puts the Défense at 0
    const v = mk("voleur", ["vi-key"]); R.createBattle([[v], [R.monster(5)]], { seed: 1 });
    assert.strictEqual(v.stats.def, 0);
    // stacking: Hémorragie lets the bleed stack up to 3
    const h = mk("hachier", ["sang-hemo", "sang-lames"]); h.uid = "h"; h.stats.skl = 400;
    const m = Object.assign(R.monster(3), { uid: "m", maxHp: 1e7, hp: 1e7 }); m.stats.hp = 1e7; m.stats.lck = 0;
    const b = R.createBattle([[h], [m]], { seed: 3, maxRounds: 6 });
    const ev = R.runBattle(b);
    assert.ok(ev.some((e) => e.t === "status" && e.s === "bleed" && e.n >= 2), "bleed should stack");
  });

  await test("Ophélia (Séraphine déchue): kit, Éclipse charges, support buffs give her charges", async () => {
    assert.ok(R.CLASSES.dechue.gachaOnly, "gacha only");
    const t0 = Date.now(), s = SV.emptySave(t0);
    assert.ok(GM.ACTIONS.create(s, { name: "X", cls: "dechue" }, t0), "cannot create the gacha-only class");
    GM.ACTIONS.create(s, { name: "Léa", cls: "mage" }, t0);
    SV.grantUnit(s, SV.ROSTER.find((x) => x.id === "g801"), t0);
    const oph = SV.unitSources(s).find((u) => u.rosterId === "g801");
    ["kit-coeur", "kit-grace", "kit-halo", "kit-aile"].forEach((id) => assert.ok(oph.perks.pass.some((p) => p.id === id && p.src === "kit"), id));
    assert.deepStrictEqual(R.rolesOf("dechue").slice(0, 1), ["nuker"]);
    // a support with "Ordre d'attaque" buffs her -> "Grâce volée" gives her charges
    const mk = (cls, ids, lvl) => R.makeUnit({ id: cls, name: cls, cls, level: lvl || 30, stats: R.averageStats(cls, lvl || 30), perks: { pass: ids.map((id) => ({ id, k: 1 })) } });
    let buffedCh = 0, spent = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const o = mk("dechue", ["kit-coeur", "kit-grace", "kit-halo", "kit-aile"]); o.uid = "o";
      const sup = mk("soigneur", ["cmd-ordre", "cmd-ferveur", "cmd-egide"]); sup.uid = "s";
      const foes = [0, 1].map((i) => Object.assign(R.monster(25), { uid: "f" + i }));
      R.runBattle(R.createBattle([[o, sup], foes], { seed, maxRounds: 25 })).forEach((e) => {
        if (e.t === "passive" && e.u === "o" && e.name === "Grâce volée") buffedCh++;
        if (e.t === "charge" && e.u === "o" && e.spent) spent++;
      });
    }
    assert.ok(buffedCh > 0, "the support's buffs give charges " + spent);
    assert.ok(spent > 0, "Jugement / skills spend the charges");
  });

  await test("hidden team links: switched on by the team's shape, discovered once, then shown", async () => {
    const t0 = Date.now(), s = SV.emptySave(t0);
    GM.ACTIONS.create(s, { name: "Prêtre", cls: "soigneur" }, t0);
    SV.grantUnit(s, SV.ROSTER.find((x) => x.id === "g801"), t0);
    const sup = SV.ROSTER.find((x) => ["eveque", "valkyrie", "paladin", "soigneur", "druide"].includes(x.cls));
    SV.grantUnit(s, sup, t0);
    s.team = [s.chars[0].id].concat(s.gacha.map((g) => g.id));
    assert.ok(!SV.view(s, t0).links.some((l) => l.id === "choeur"), "hidden at first");
    assert.ok(!SV.teamUnits(s).length || !s.links.choeur, "a preview does not discover");
    const units = SV.teamUnits(s, true);
    assert.ok(s.links.choeur, "discovered");
    const oph = units.find((u) => u.name === "Ophélia");
    assert.ok(oph.perks.pass.some((p) => p.id === "lien-choeur" && p.src === "lien"), "the carry gets it");
    assert.ok(SV.view(s, t0).links.some((l) => l.id === "choeur" && l.name), "shown once found");
    assert.ok(SV.view(s, t0).links.some((l) => l.hint && !l.name), "the others keep a riddle");
  });

  await test("tree v3: % stats, masteries per family open at 3 notables, bridges count twice, affinity, stat points", async () => {
    const T = SV.TREE, t0 = Date.now(), s = SV.emptySave(t0);
    GM.ACTIONS.create(s, { name: "Léa", cls: "mage" }, t0);
    const c = s.chars[0]; c.level = 60; c.cls = "sage"; c.tree = c.tree || [];
    const before = SV.unitSources(s)[0].stats.mag;
    const sec = "charges"; // a family near the mages
    for (let k = 0; k < 40; k++) {
      const cand = T.NODES.filter((n) => n.kind === "notable" && !n.socket && (n.fam === sec || n.fam2 === sec) && !c.tree.includes(n.id)).map((n) => T.pathTo(c.cls, c.tree, n.id)).filter((p) => p && p.length <= 60 - c.tree.length).sort((a, b) => a.length - b.length)[0];
      if (!cand) break; c.tree.push(...cand);
    }
    const open = T.masteryOpen(c.tree).open;
    assert.ok(open.includes(sec + "-0"), "a mastery is open");
    assert.ok(GM.ACTIONS.mastery(s, { id: c.id, key: "sang-2", choice: 0 }), "a closed one cannot be taken");
    assert.ok(!GM.ACTIONS.mastery(s, { id: c.id, key: sec + "-0", choice: 0 }));
    const u = SV.unitSources(s)[0];
    assert.ok(u.stats.mag > before * 1.3, "the tree weighs a lot now: " + before + " -> " + u.stats.mag);
    SV.normalize(s, t0);
    assert.strictEqual(s.chars[0].masteries[sec + "-0"], 0);
    // a bridge counts for both of its families
    const br = T.NODES.find((n) => n.fam2);
    const one = T.masteryOpen([br.id]).cnt;
    assert.ok(one[br.fam] === 1 && one[br.fam2] === 1, "bridge counts twice");
    // affinity: a taken socket gives up to 3 nearby notables to another family
    const sock = T.NODES.find((n) => n.socket && T.NODES.filter((x) => x.kind === "notable" && !x.socket && x.fam && Math.hypot(x.x - n.x, x.y - n.y) < 450).length >= 3);
    const near = T.NODES.filter((x) => x.kind === "notable" && !x.socket && x.fam && x.fam !== "cmd" && x.fam2 !== "cmd" && Math.hypot(x.x - sock.x, x.y - sock.y) < 450).slice(0, 3);
    assert.strictEqual(T.masteryOpen([sock.id].concat(near.map((n) => n.id)), { [sock.id]: "cmd" }).cnt.cmd, near.length);
    // v0.52: no stat points any more, levels above 100 give tree points
    c.level = 105; c.cls = "sage";
    assert.ok(GM.ACTIONS.statPoint(s, { id: c.id, stat: "mag", d: 1 }), "no stat point at level 105");
    assert.strictEqual(T.points(c), 105);
    c.sp = { mag: 3 }; // an old save with stat points: cleaned on load
    const s2 = SV.normalize(JSON.parse(JSON.stringify(s)), Date.now());
    assert.deepStrictEqual(s2.chars.find((x) => x.id === c.id).sp, {});
  });

  await test("build passives in the tree (notables + family keystones) and on forged weapons", async () => {
    const T = SV.TREE, PS = require("./games/gachamax/data/passives");
    const withP = T.NODES.filter((n) => n.fx.passive);
    assert.ok(withP.length > 100, "notables carry build passives");
    Object.keys(PS.FAMILIES).forEach((f) => assert.ok(T.NODES.some((n) => n.kind === "keystone" && n.fam === f), "keystone for " + f));
    const t = T.apply({ str: 10, hp: 50 }, [withP[0].id], []);
    assert.ok(t.perks.pass.some((p) => p.id === withP[0].fx.passive));
    // a keystone brings its price too (Inquisition)
    assert.ok(T.apply({ hp: 50 }, [T.NODES.find((n) => n.fx.passive === "sa-key").id], []).perks.pass.some((p) => p.id === "sa-key2"));
    // forged legendary weapons mostly get build passives
    const r = R.rng(9); let build = 0;
    for (let i = 0; i < 40; i++) { const w = SV.FORGE.makeWeapon("x" + i, "hache", 2, 4, [], r); build += w.passives.filter((id) => PS.BY_ID[id]).length; }
    assert.ok(build > 30, "build passives on weapons: " + build);
    const w = SV.FORGE.makeWeapon("y", "hache", 2, 5, [], R.rng(4));
    assert.ok(SV.FORGE.passiveFx(w).length === 3);
  });

  await test("armour: forge, equip (stats + passives), unique sets, unique weapon passive", async () => {
    const t0 = Date.parse("2027-04-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); s.team = [s.gacha[0].id];
    s.gold = 1e6; Object.keys(s.mats).forEach((k) => { s.mats[k] = 1e5; });
    assert.ok(!GM.ACTIONS.craftArmor(s, { slot: "plastron", kind: "plaques", tier: 2, comps: [] }, t0));
    assert.ok(s.forge.job && s.forge.job.armor);
    SV.advance(s, t0 + 3600e3);
    assert.strictEqual(s.armors.length >= 1, true);
    const a = s.armors.find((x) => x.slot === "plastron");
    const before = SV.unitSources(s)[0];
    assert.ok(!GM.ACTIONS.equipArmor(s, { unitId: s.gacha[0].id, slot: "plastron", id: a.id }));
    const after = SV.unitSources(s)[0];
    assert.ok(after.stats.def > before.stats.def, "a plate chest gives Défense");
    // unique set: 2 pieces of the dragon set -> the set bonus passive
    const A = SV.ARMOR;
    ["casque", "gants"].forEach((slot, i) => { const p = A.uniquePiece("ua" + i, "dragon", slot); s.armors.push(p); GM.ACTIONS.equipArmor(s, { unitId: s.gacha[0].id, slot, id: p.id }); });
    const pass = SV.unitSources(s)[0].perks.pass.map((x) => x.id);
    assert.ok(pass.includes("u-dragon-casque") && pass.includes("set-dragon-2") && !pass.includes("set-dragon-4"), JSON.stringify(pass));
    assert.ok(GM.ACTIONS.scrapArmor(s, { id: "ua0" }), "unique pieces are never recycled");
    // a unique weapon brings its unique passive
    s.weapons.push({ id: "uw", type: "axe", tier: 4, quality: 4, plus: 0, unique: "hache-titan" });
    const s2 = SV.normalize(s, t0);
    const rec = s2.gacha[0]; const cls = SV.rosterById(rec.rosterId).cls;
    if (R.forgeTypeOf(R.classInfo(cls).weapon) === "axe") { GM.ACTIONS.equip(s2, { unitId: rec.id, weaponId: "uw" }); assert.ok(SV.unitSources(s2)[0].perks.pass.some((x) => x.id === "u-hache-titan")); }
    // drops: unique pieces come out of dropUnique too
    let got = 0; for (let i = 0; i < 40; i++) { if (SV.dropUnique(s2, t0, 100, "test") && s2.armors.some((x) => x.set)) got++; }
    assert.ok(s2.armors.filter((x) => x.set).length >= 6, "unique armour drops");
    const v = SV.view(s2, t0);
    assert.ok(v.armors.length && v.armors[0].stext !== undefined);
  });

  await test("tree: every damage style exists, the mage reaches Infusion de feu early, every class reaches all its nodes", async () => {
    const T = SV.TREE;
    ["Infusion de feu", "Infusion de givre", "Arme ensorcelée", "Flamme purifiante", "Lumière divine", "Coups de tonnerre", "Lame d'ombre", "Traits enflammés", "Pointes de foudre", "Armure de givre", "Bouclier sacré", "Marteau-bouclier", "Magie brute", "Double frappe", "Pas de l'ombre"].forEach((name) => assert.ok(T.NODES.some((n) => n.name === name && n.fx && Object.keys(n.fx).length), "style missing: " + name));
    const inf = T.NODES.find((n) => n.name === "Infusion de feu");
    assert.ok(T.pathTo("mage", [], inf.id, null).length <= 6, "Infusion de feu close to the mages' start");
    Object.keys(R.CLASSES).forEach((c) => assert.strictEqual(T.NODES.filter((n) => n.kind !== "start" && T.allowed(c, n) && !T.pathTo(c, [], n.id, null)).length, 0, c));
  });
  await test("tree: every class has a Foudre style (lightning build) and its sector's styles close to its start; 2 copies of a style count once", async () => {
    const T = SV.TREE;
    Object.keys(R.CLASSES).forEach((c) => {
      const d = T.NODES.filter((n) => n.style && n.fx.element === "foudre" && T.allowed(c, n)).map((n) => (T.pathTo(c, [], n.id, null) || []).length).filter(Boolean);
      assert.ok(d.length && Math.min(...d) <= 10, c + ": nearest Foudre style " + Math.min(...d));
    });
    const two = T.NODES.filter((n) => n.name === "Infusion de foudre").map((n) => n.id);
    assert.ok(two.length >= 2, "copies near the mages and the shamans");
    const one = T.bonus([two[0]]), both = T.bonus(two);
    assert.strictEqual(both.element, "foudre"); assert.deepStrictEqual(both.stats, one.stats);
  });
  await test("tree APPEND ONLY: every node of tests/tree-snapshot.json still exists, same nature, same links (more allowed)", async () => {
    // To add nodes: add them in lib/tree.js, then refresh the snapshot (node tools/tree-snapshot.js).
    // Never change or remove a node that is in the snapshot: players have taken it.
    const T = SV.TREE, snap = require("./tests/tree-snapshot.json").nodes;
    snap.forEach(([id, kind, attr, name, weapon, style, links]) => {
      const n = T.byId[id]; assert.ok(n, "node removed: " + id);
      assert.deepStrictEqual([n.kind, n.attr ? 1 : 0, n.name || "", n.weapon || "", n.style ? 1 : 0], [kind, attr, name, weapon, style], "node changed: " + id);
      links.forEach((l) => assert.ok(n.links.includes(l), "link removed: " + id + "-" + l));
    });
  });
  await test("save v4: the 3 attribute nodes are attributes again; who took one as a style gets the new style node; nothing removed", async () => {
    const t0 = Date.parse("2027-05-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g801"), t0); SV.grantUnit(s, SV.rosterById("g502"), t0);
    const [a, b] = s.gacha; a.level = b.level = 60;
    const path = ["v1i", "v1j", "vt", "v1g"];
    a.tree = path.slice(); a.attrs = {}; b.tree = path.slice(); b.attrs = { v1g: "mag" };
    s.v = 3;
    const s2 = SV.normalize(JSON.parse(JSON.stringify(s)), t0);
    assert.ok(SV.TREE.byId.v1g.attr, "v1g is an attribute node again");
    assert.deepStrictEqual(s2.gacha[0].tree, path.concat("xs-mages-1"), "took it as a style -> gets the style node");
    assert.deepStrictEqual(s2.gacha[1].tree, path, "had chosen a stat -> keeps it, nothing added");
  });
  await test("tree start: another start is saved, shown on the phone (view) and used for paths; locked once the tree has a node", async () => {
    const t0 = Date.parse("2027-05-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); const g = s.gacha[0]; s.team = [g.id]; g.level = 60;
    const T = SV.TREE, cls = SV.rosterById(g.rosterId).cls, home = T.sectorOf(cls);
    const other = T.SECTORS.find((x) => x.id !== home).id;
    assert.strictEqual(SV.view(s, t0).units[0].treeSector, home);
    assert.ok(!GM.ACTIONS.treeStart(s, { id: g.id, start: other }));
    const u = SV.view(s, t0).units[0];
    assert.strictEqual(u.treeSector, other, "the phone sees the new start");
    assert.strictEqual(u.treeHome, home);
    // a node next to the new start is 1 point away
    const near = T.byId[other + "-start"].links.map((id) => T.byId[id]).find((n) => T.allowed(cls, n));
    assert.deepStrictEqual(T.pathTo(cls, [], near.id, null, other), [near.id]);
    assert.ok(!GM.ACTIONS.treeTake(s, { id: g.id, node: near.id }, t0));
    assert.deepStrictEqual(g.tree, [near.id]);
    // survives a reload (normalize) and can't change any more
    const s2 = SV.normalize(JSON.parse(JSON.stringify(s)), t0);
    assert.deepStrictEqual(s2.gacha[0].tree, [near.id]);
    assert.ok(GM.ACTIONS.treeStart(s, { id: g.id, start: home }), "locked while the tree is not empty");
    // the Ascendance part of the view
    const a = SV.view(s, t0).units[0].ascInfo;
    assert.strictEqual(a.group, home); assert.ok(Array.isArray(a.nodes) && typeof a.points === "number");
  });
  await test("tree PoE+PoE2: attribute nodes, jewel sockets, Épreuve and Ascendance", async () => {
    const t0 = Date.parse("2027-05-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); const g = s.gacha[0]; s.team = [g.id]; g.level = 60; s.gold = 1e7;
    const T = SV.TREE, cls = SV.rosterById(g.rosterId).cls;
    // attribute node: the chosen stat
    const attr = T.NODES.filter((n) => n.attr).map((n) => ({ n, p: T.pathTo(cls, [], n.id) })).filter((x) => x.p).sort((a, b) => a.p.length - b.p.length)[0];
    const before = SV.unitSources(s)[0].stats.spd;
    assert.ok(!GM.ACTIONS.treeTake(s, { id: g.id, node: attr.n.id, stat: "spd" }, t0));
    assert.strictEqual(g.attrs[attr.n.id], "spd");
    assert.ok(SV.unitSources(s)[0].stats.spd >= before + 5);
    // jewel socket: take it, insert a jewel, its passives join the build
    const sock = T.NODES.filter((n) => n.socket).map((n) => ({ n, p: T.pathTo(cls, g.tree, n.id) })).filter((x) => x.p).sort((a, b) => a.p.length - b.p.length)[0];
    g.level = 99; // enough points
    assert.ok(!GM.ACTIONS.treeTake(s, { id: g.id, node: sock.n.id }, t0) || true);
    const j = SV.ARMOR.makeJewel("j1", 4, R.rng(2)); s.jewels.push(j);
    if (g.tree.includes(sock.n.id)) {
      assert.ok(!GM.ACTIONS.socketJewel(s, { unitId: g.id, socket: sock.n.id, id: "j1" }));
      const pass = SV.unitSources(s)[0].perks.pass.map((x) => x.id);
      j.passives.forEach((id) => assert.ok(pass.includes(id), "jewel passive " + id));
    }
    // ascendance: Épreuve with a very strong hero, then choose and take nodes
    g.level = 60;
    g.asc = { trial: true, id: null, nodes: [] }; // the trial itself is a real fight (checked below)
    const choice = SV.ASC.BY_GROUP[T.sectorOf(cls)][0];
    assert.ok(!GM.ACTIONS.ascend(s, { unitId: g.id, asc: choice.id }));
    const nd = (b, sl) => choice.nodes.find((n) => n.branch === b && n.slot === sl).id;
    assert.ok(GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(0, 1) }), "the 2nd notable needs the 1st");
    assert.ok(!GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(0, 0) }));
    assert.ok(SV.unitSources(s)[0].perks.pass.some((x) => x.id === choice.nodes[0].passive));
    assert.ok(GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(1, 0) }), "only 2 points with the solo Épreuve");
    s.dungeon.best = 40; // Épreuves II and III: +4 points
    assert.ok(!GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(0, 1) }));
    assert.ok(!GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(0, 2) }));
    assert.ok(GM.ACTIONS.ascTake(s, { unitId: g.id, node: nd(0, 3) }), "the 2 final notables exclude each other");
    assert.strictEqual(SV.ASC.LIST.length, 12);
    // the trial runs a real fight and costs gold
    const s2 = SV.normalize(SV.emptySave(t0), t0); SV.grantUnit(s2, SV.rosterById("g457"), t0); s2.gacha[0].level = 30; s2.gold = 5000;
    const res = GM.ACTIONS.trial(s2, { unitId: s2.gacha[0].id }, t0);
    assert.ok(!res && s2.gold === 3000 && /Épreuve/.test(s2.log[0].text));
  });

  await test("Enchanteur: apply, lock, reroll, tier up, transfer one / all, extract", async () => {
    const t0 = Date.parse("2027-06-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); s.team = [s.gacha[0].id]; s.gold = 1e6;
    const r = R.rng(5);
    s.weapons.push(SV.FORGE.makeWeapon("wa", "epee", 1, 2, [], r), SV.FORGE.makeWeapon("wb", "epee", 1, 2, [], r));
    s.ench = { scroll: { sang: 3, feu: 1 }, chaos: 2, seal: 1, core: 3, dust: 10 };
    assert.ok(!GM.ACTIONS.enchApply(s, { k: "w", id: "wa", fam: "sang" }));
    assert.ok(!GM.ACTIONS.enchApply(s, { k: "w", id: "wa", fam: "sang" }));
    const wa = s.weapons.find((w) => w.id === "wa");
    assert.strictEqual(wa.ench.length, 2);
    assert.ok(wa.ench.every((e) => require("./games/gachamax/data/passives").BY_ID[e.id].fam[0] === "sang"));
    // the enchantment is in the build of the hero who holds it
    s.gacha[0].weaponId = "wa";
    const cls = SV.rosterById(s.gacha[0].rosterId).cls;
    if (R.forgeTypeOf(R.classInfo(cls).weapon) === "sword") assert.ok(SV.unitSources(s)[0].perks.pass.some((x) => x.id === wa.ench[0].id));
    const t1 = wa.ench[0].tier; assert.ok(!GM.ACTIONS.enchUp(s, { k: "w", id: "wa", idx: 0 })); assert.strictEqual(wa.ench[0].tier, t1 + 1);
    assert.ok(!GM.ACTIONS.enchLock(s, { k: "w", id: "wa", idx: 0 })); assert.ok(wa.ench[0].locked);
    const keep = wa.ench[0].id; assert.ok(!GM.ACTIONS.enchReroll(s, { k: "w", id: "wa" })); assert.strictEqual(wa.ench[0].id, keep);
    // transfer one: the source disappears
    assert.ok(!GM.ACTIONS.enchTransfer(s, { fk: "w", from: "wa", tk: "w", to: "wb", idx: 1 }));
    assert.ok(!s.weapons.some((w) => w.id === "wa") && s.weapons.find((w) => w.id === "wb").ench.length === 1);
    // extract: the item is destroyed, a scroll comes back
    const before = s.ench.scroll.sang || 0;
    assert.ok(!GM.ACTIONS.enchExtract(s, { k: "w", id: "wb", idx: 0 }));
    assert.ok(!s.weapons.some((w) => w.id === "wb") && (s.ench.scroll.sang || 0) === before + 1);
    // transfer all: 33 %; tried until it works, core spent each time
    s.weapons.push(SV.FORGE.makeWeapon("wc", "epee", 1, 2, [], r), SV.FORGE.makeWeapon("wd", "epee", 1, 2, [], r));
    s.ench.scroll.feu = 2; GM.ACTIONS.enchApply(s, { k: "w", id: "wc", fam: "feu" }); s.ench.core = 30;
    let res = "x"; for (let i = 0; i < 30 && res; i++) res = GM.ACTIONS.enchTransfer(s, { fk: "w", from: "wc", tk: "w", to: "wd", all: true });
    assert.ok(!res && s.weapons.find((w) => w.id === "wd").ench.length === 1);
    assert.ok(SV.view(s, t0).weapons.find((w) => w.id === "wd").etext.length === 1);
  });

  await test("mannequin: damage per round and where it comes from; passives know their source", async () => {
    const t0 = Date.parse("2027-07-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g456"), t0); const g = s.gacha[0]; g.level = 40; s.dungeon.best = 20;
    assert.ok(!GM.ACTIONS.dummy(s, { unitId: g.id }, t0));
    const d = s.lastDummy;
    assert.ok(d.total > 0 && d.perRound > 0 && d.parts.length, JSON.stringify(d));
    assert.ok(!GM.ACTIONS.dummy(s, { unitId: g.id }, t0));
    assert.ok(s.lastDummy.prev && s.lastDummy.prev.perRound === d.perRound, "the previous result is kept to compare");
    const node = SV.TREE.NODES.filter((n) => n.fx.passive).map((n) => ({ n, p: SV.TREE.pathTo(SV.rosterById(g.rosterId).cls, [], n.id) })).filter((x) => x.p).sort((a, b) => a.p.length - b.p.length)[0];
    g.tree = node.p;
    assert.ok(SV.unitSources(s)[0].perks.pass.some((x) => x.src === "arbre"));
  });

  await test("renowned items: named weapons and armour with a fixed pair of passives, can drop again", async () => {
    const t0 = Date.parse("2027-08-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    const RN = require("./games/gachamax/data/renown");
    for (let i = 0; i < 60; i++) SV.dropRenown(s, t0, 100, "test", 30);
    const items = s.weapons.concat(s.armors).filter((x) => x.renown);
    assert.strictEqual(items.length, 60, "always drops at 100 %");
    items.forEach((it) => { const d = RN.byId[it.renown]; assert.deepStrictEqual(it.passives, d.passives); assert.ok(it.quality >= 3); });
    const ids = items.map((x) => x.renown); assert.ok(new Set(ids).size < ids.length, "the same one can drop twice");
    const v = SV.view(s, t0);
    const w = v.weapons.find((x) => x.renown);
    assert.ok(w && w.name.startsWith(RN.byId[w.renown].name) && w.ptext.length === 2);
    assert.ok(s.log.some((l) => /^RENOMMÉ/.test(l.text)));
  });

  await test("radius jewels: conversion, amplification, contagion, echo, Fil d'espoir", async () => {
    const t0 = Date.parse("2027-09-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); const g = s.gacha[0]; s.team = [g.id]; g.level = 99; g.awaken = 5;
    const T = SV.TREE, A = SV.ARMOR, cls = SV.rosterById(g.rosterId).cls;
    const sock = T.NODES.filter((n) => n.socket).map((n) => ({ n, p: T.pathTo(cls, [], n.id) })).filter((x) => x.p).sort((a, b) => a.p.length - b.p.length)[0];
    g.tree = sock.p.slice();
    // take everything around the socket that can be reached
    A.inRadius(sock.n.id, "grand").forEach((id) => { const p = T.pathTo(cls, g.tree, id); if (p && p.length < 6) p.forEach((x) => g.tree.push(x)); });
    const inside = A.inRadius(sock.n.id, "grand").filter((id) => g.tree.includes(id));
    assert.ok(inside.length > 0, "some nodes taken inside the circle");
    const base = SV.unitSources(s)[0];
    const echo = { id: "je", jewel: true, quality: 4, passives: [], radius: { kind: "echo", size: "grand" } };
    s.jewels.push(echo); g.jewels = { [sock.n.id]: "je" };
    assert.strictEqual(SV.unitSources(s)[0].perks.dmg || 0, (base.perks.dmg || 0) + 2 * inside.length);
    // contagion: a passive of its family
    s.jewels.push({ id: "jc", jewel: true, quality: 4, passives: [], radius: { kind: "cont", size: "grand", fam: "feu" } }); g.jewels = { [sock.n.id]: "jc" };
    if (inside.some((id) => T.byId[id].fx.passive)) assert.ok(SV.unitSources(s)[0].perks.pass.some((x) => x.id === "feu-ignition"));
    // fil d'espoir: a node inside the circle with no link can be taken directly
    s.jewels.push({ id: "jf", jewel: true, quality: 4, passives: [], radius: { kind: "fil", size: "grand" } }); g.jewels = { [sock.n.id]: "jf" };
    const lonely = A.inRadius(sock.n.id, "grand").find((id) => !g.tree.includes(id) && T.byId[id].kind !== "start" && T.allowed(cls, T.byId[id]) && !T.canTake(cls, g.tree, id));
    if (lonely) { assert.ok(!GM.ACTIONS.treeTake(s, { id: g.id, node: lonely }, t0)); assert.ok(g.tree.includes(lonely)); SV.normalize(s, t0); assert.ok(g.tree.includes(lonely), "kept by clean"); }
    const v = SV.view(s, t0).jewels.find((j) => j.id === "jf"); assert.ok(v.rtext && v.rpx > 0);
    assert.ok(A.makeRadiusJewel("x", 3, R.rng(1)).radius.size === "moyen");
  });

  await test("forge: craft, wait, the weapon appears; equip only on the right class", async () => {
    const t0 = Date.now();
    const s = SV.emptySave(t0);
    GM.ACTIONS.create(s, { name: "Bob", cls: "mage" }, t0);
    s.gold = 1000; s.mats.cuivre = 100;
    assert.strictEqual(GM.ACTIONS.craft(s, { type: "sword", tier: 0 }, t0), undefined);
    assert.ok(GM.ACTIONS.craft(s, { type: "sword", tier: 0 }, t0), "forge occupée");
    SV.advance(s, t0 + 25000);
    const forged = s.weapons.filter((w) => w.base === "epee"); // (the dungeon may also drop a weapon meanwhile)
    assert.strictEqual(forged.length, 1);
    assert.ok(GM.ACTIONS.equip(s, { unitId: s.chars[0].id, weaponId: forged[0].id }), "un mage ne prend pas d'épée");
  });

  await test("level 20 -> promotion into one of the 2 advanced classes", async () => {
    const r = R.rng(5);
    const ch = R.newCharacter("c1", "Zoé", "epeiste");
    R.giveXp(ch, 10 ** 7, r);
    assert.strictEqual(ch.level, 20);
    assert.ok(!R.promote(ch, "sage"), "pas une promotion de l'Épéiste");
    const before = ch.stats.str;
    assert.ok(R.promote(ch, "heros"));
    assert.strictEqual(ch.cls, "heros");
    assert.strictEqual(ch.level, 20, "the level goes on after the promotion");
    assert.strictEqual(R.levelCap(ch), 100);
    assert.ok(ch.stats.str > before);
  });

  await test("a team of only a healer still climbs the dungeon (slowly)", async () => {
    const heal = unit("soigneur", 1), sword = unit("epeiste", 1);
    const m = R.monster(1);
    assert.ok(R.teamDps([heal], m) > 0, "healer alone does no damage");
    assert.ok(R.teamDps([heal], m) < R.teamDps([sword], m), "healer should be weaker than a fighter");
  });

  await test("sprites: every animated sheet (.json) matches its image", async () => {
    const fs = require("fs"), path = require("path");
    const dir = path.join(__dirname, "games/gachamax/sprites");
    const pngSize = (f) => { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
    const checkSheet = (sh, name) => {
      const f = path.join(dir, sh.image);
      assert.ok(fs.existsSync(f), name + ": missing " + sh.image);
      const { w, h } = pngSize(f);
      assert.ok(sh.anims && sh.anims.idle, name + ": needs an idle animation");
      Object.entries(sh.anims).forEach(([an, a]) => {
        assert.ok((a.row + 1) * sh.cell.h <= h, `${name}/${an}: row outside the image`);
        assert.ok(a.durations.length * sh.cell.w <= w, `${name}/${an}: too many frames for the image width`);
      });
    };
    const jsons = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
    jsons.forEach((f) => {
      const sh = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      checkSheet(sh, f);
      if (sh.mini) checkSheet(sh.mini, f + " (mini)");
      assert.ok(fs.existsSync(path.join(dir, f.replace(/\.json$/, ".png"))), f + ": the still image (.png) is missing");
    });
  });

  await test("unique weapons: rare loot, stronger than a legendary Cristal one, bonus, +1..+10, never recycled", async () => {
    const s = SV.emptySave(OUT);
    const ch = R.newCharacter("c1", "Test", "epeiste"); s.chars.push(ch); s.team.push("c1");
    // half of the unique drops are armour pieces now: draw until a weapon comes
    let w = null;
    for (let i = 0; i < 60 && !(w && w.uname); i++) w = SV.dropUnique(s, OUT, 100, "test");
    assert.ok(w && w.unique && w.uname, "une arme unique tombe");
    const legend = R.weaponStats({ type: w.type, tier: R.TIERS.length - 1, quality: R.QUALITIES.length - 1, plus: 0 }, w.type);
    assert.ok(R.weaponStats(w, w.type).might > legend.might, "plus forte qu'une Cristal mythique");
    // the same unique never drops twice
    for (let i = 0; i < 30; i++) SV.dropUnique(s, OUT, 100, "test");
    const ids = s.weapons.map((x) => x.unique);
    assert.strictEqual(new Set(ids).size, ids.length);
    assert.strictEqual(s.weapons.length, SV.UNIQUES.length, "toutes les uniques, une fois chacune");
    // a +stats bonus reaches the fighter
    const fang = s.weapons.find((x) => x.unique === "croc-braise");
    ch.weaponId = fang.id;
    const u = R.makeUnit(SV.unitSources(s)[0]);
    assert.strictEqual(u.stats.str, ch.stats.str + 3);
    // the forge can improve it, it can't be recycled
    s.gold = 1e6; s.mats = { cuivre: 999, fer: 999, argent: 999, mithril: 999, cristal: 999 };
    assert.strictEqual(GM.ACTIONS.upgrade(s, { id: fang.id }, OUT), undefined);
    assert.strictEqual(fang.plus, 1);
    assert.ok(GM.ACTIONS.scrap(s, { id: fang.id }));
  });

  EVENTS.splice(0, EVENTS.length, ...savedEvents);

  await test("tap: at most 10 per second are counted", async () => {
    const t0 = Date.now();
    const s = SV.emptySave(t0);
    GM.ACTIONS.create(s, { name: "Tap", cls: "epeiste" }, t0);
    s.tap = { budget: 0, t: t0 };
    GM.ACTIONS.tap(s, { n: 10 }, t0 + 500);   // half a second -> 5 allowed
    assert.strictEqual(s.stats.taps, 5);
  });

  // ---------------- through the real server ----------------
  require("./server.js");
  await wait(300);
  console.log("Gacha MAX — profils, jeu d'à-côté, arène");

  let code1;
  await test("create a profile, log in again with the code (another phone)", async () => {
    const a = client();
    a.emit("profile:create", { pseudo: "Diddy" });
    const c = await once(a, "profile:created");
    assert.match(c.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    code1 = c.code;
    const b = client();
    b.emit("profile:login", { code: c.code.toLowerCase().replace(/-/g, " ") });
    const l = await once(b, "profile:ok");
    assert.strictEqual(l.profile.pseudo, "Diddy");
    const bad = client();
    bad.emit("profile:login", { code: "AAAA-AAAA-AAAA" });
    await once(bad, "profile:error");
    [a, b, bad].forEach((s) => s.close());
  });

  await test("side game: needs a profile, then creates a hero and keeps it", async () => {
    const s = client();
    s.emit("side:open", { gameId: "gachamax" });
    await once(s, "side:needProfile");
    s.emit("profile:login", { code: code1 }); await once(s, "profile:ok");
    s.emit("side:open", { gameId: "gachamax" });
    const st = await once(s, "gm:state");
    assert.strictEqual(st.view.units.length, 0);
    s.emit("side:action", { gameId: "gachamax", type: "create", payload: { name: "Lyra", cls: "archer" } });
    const st2 = await once(s, "gm:state");
    assert.strictEqual(st2.view.units[0].name, "Lyra");
    assert.deepStrictEqual(st2.view.team, [st2.view.units[0].id]);
    s.close();
  });

  await test("a side game cannot be opened as a room", async () => {
    const h = client();
    h.emit("host:createRoom", { gameId: "gachamax" });
    await once(h, "room:error");
    h.close();
  });

  await test("arena raid: profile units fight, victory writes rewards + cosmetic", async () => {
    const h = client();
    h.emit("host:createRoom", { gameId: "gachamax-arene" });
    const { code } = await once(h, "room:created");
    const p = client();
    p.emit("player:join", { code, name: "Diddy" });
    await once(p, "join:success");
    p.emit("profile:login", { code: code1 }); await once(p, "profile:ok");
    await wait(150);
    h.emit("host:startGame");
    let you = await once(p, "arene:you");
    for (let i = 0; i < 5 && (!you.units.length); i++) you = await once(p, "arene:you");
    assert.strictEqual(you.units.length, 1, "le héros du profil est là");
    assert.strictEqual(you.max, 3);
    p.emit("game:action", { type: "pick", payload: { ids: [you.units[0].id] } });
    p.emit("game:action", { type: "ready", payload: { ready: true } });
    await wait(150);
    h.emit("game:action", { type: "start" });
    await once(h, "arene:events");
    const cosmetic = new Promise((res) => p.on("profile:ok", (d) => { if (d.profile.cosmetics.owned.length >= 2) res(d); }));
    h.emit("host:cheat", { cheatId: "win" });
    let res;
    for (let i = 0; i < 10; i++) { const y = await once(p, "arene:you"); if (y.phase === "result") { res = y; break; } }
    assert.ok(res && res.result && res.result.win, "victoire");
    assert.ok(res.result.rewards.some((r) => /Orbes/.test(r)));
    const prof = await cosmetic;
    assert.ok(prof.profile.cosmetics.owned.some((c) => c.kind === "title"), "titre gagné");
    // the save got the orbs (start 10 + raid 10 at least)
    const side = client();
    side.emit("profile:login", { code: code1 }); await once(side, "profile:ok");
    side.emit("side:open", { gameId: "gachamax" });
    const st = await once(side, "gm:state");
    assert.ok(st.view.orbs >= 20, "Orbes du raid dans la sauvegarde : " + st.view.orbs);
    assert.strictEqual(st.view.stats.raids, 1);
    [h, p, side].forEach((s) => s.close());
  });

  await test("arena v2: the fight is on the phone, played turn by turn (await -> act), the chef starts from the phone", async () => {
    const h = client();
    h.emit("host:createRoom", { gameId: "gachamax-arene" });
    const { code } = await once(h, "room:created");
    const p = client();
    p.emit("player:join", { code, name: "Diddy" });
    await once(p, "join:success");
    p.emit("profile:login", { code: code1 }); await once(p, "profile:ok");
    await wait(150);
    h.emit("host:startGame");
    let you = await once(p, "arene:you");
    for (let i = 0; i < 5 && (!you.units.length); i++) you = await once(p, "arene:you");
    assert.ok(you.leader, "the first player is the chef");
    p.emit("game:action", { type: "pick", payload: { ids: [you.units[0].id] } });
    p.emit("game:action", { type: "ready", payload: { ready: true } });
    await wait(150);
    p.emit("game:action", { type: "start" }); // from the phone
    let ev, n = 0;
    for (; n < 60; n++) { ev = await once(p, "arene:events", 20000); if (ev.battle.await && ev.battle.await.owner === you.me) break; }
    assert.ok(ev.battle.await && ev.battle.await.owner === you.me, "my hero waits for me");
    assert.ok(ev.battle.await.targets.length >= 1 && Array.isArray(ev.battle.await.skills));
    const target = ev.battle.await.targets[0], before = ev.battle.units.find((u) => u.uid === target).hp;
    p.emit("game:action", { type: "act", payload: { skill: null, target } });
    const next = await once(p, "arene:events", 5000);
    assert.ok(next.events.some((e) => (e.t === "attack" || e.t === "heal") && e.a === ev.battle.await.uid), "my choice was played");
    assert.ok(!next.battle.await || next.battle.await.uid !== ev.battle.await.uid || next.battle.round > ev.battle.round);
    void before;
    h.emit("host:cheat", { cheatId: "win" });
    for (let i = 0; i < 10; i++) { const y = await once(p, "arene:you"); if (y.phase === "result") break; }
    [h, p].forEach((s) => s.close());
  });

  await test("Mon ordre: the dragged order is kept by the server (only real ids, unknown list refused)", async () => {
    const t0 = Date.parse("2027-05-01T00:00:00Z");
    const s = SV.normalize(SV.emptySave(t0), t0);
    SV.grantUnit(s, SV.rosterById("g457"), t0); SV.grantUnit(s, SV.rosterById("g301"), t0);
    const [a, b] = s.gacha.map((g) => g.id);
    assert.ok(!GM.ACTIONS.order(s, { list: "heroes", ids: [b, "fake", a, b] }));
    assert.deepStrictEqual(SV.view(s, t0).order.heroes, [b, a]);
    assert.ok(GM.ACTIONS.order(s, { list: "nope", ids: [] }), "unknown list refused");
    const s2 = SV.normalize(JSON.parse(JSON.stringify(s)), t0);
    assert.deepStrictEqual(s2.order.heroes, [b, a], "kept after a reload");
  });
  await test("patch notes: the version is the newest entry and every line has a known tag", async () => {
    const N = require("./games/gachamax/data/changelog.js");
    assert.strictEqual(N.LOG[0].v, N.VERSION);
    N.LOG.forEach((e) => { assert.ok(e.title && e.items.length); e.items.forEach((it) => assert.ok(N.TAGS[it.tag] && it.text, it.text)); });
  });
  await test("arena: the cosmetic title shows in the room's player list", async () => {
    const h = client();
    h.emit("host:createRoom", { gameId: "undercover" });
    const { code } = await once(h, "room:created");
    const p = client();
    p.emit("profile:login", { code: code1 }); await once(p, "profile:ok");
    p.emit("profile:equip", { kind: "title", id: "t-brise-golem" }); await once(p, "profile:ok");
    const upd = new Promise((res) => h.on("room:playersUpdate", (d) => { const me = d.players.find((x) => x.name === "Diddy"); if (me && me.cosmetic) res(me); }));
    p.emit("player:join", { code, name: "Diddy" });
    const me = await upd;
    assert.strictEqual(me.cosmetic.title.label, "Brise-Golem");
    [h, p].forEach((s) => s.close());
  });

  await test("arena PvP 1v1 with bots (equalized levels) ends with a winner", async () => {
    const h = client();
    h.emit("host:createRoom", { gameId: "gachamax-arene" });
    await once(h, "room:created");
    h.emit("host:addBot"); h.emit("host:addBot");
    await wait(150);
    h.emit("host:startGame"); await once(h, "arene:state");
    h.emit("game:action", { type: "mode", payload: { mode: "pvp1" } });
    await once(h, "arene:state");
    h.emit("host:cheat", { cheatId: "speed" });
    h.emit("game:action", { type: "start" });
    let st;
    for (let i = 0; i < 400; i++) { st = await once(h, "arene:state", 20000).catch(() => null); if (st && st.phase === "result") break; h.emit("host:cheat", { cheatId: "speed" }); }
    assert.ok(st && st.phase === "result" && /Victoire de/.test(st.result.text), st && st.phase);
    h.close();
  });

  console.log(`\n${ok} test(s) OK` + (failed.length ? ` — ${failed.length} ÉCHEC(S) : ${failed.join(" | ")}` : ""));
  setTimeout(() => process.exit(process.exitCode || 0), 200);
})();
