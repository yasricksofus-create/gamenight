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
async function test(name, fn) {
  try { await fn(); ok++; console.log("  ✓ " + name); }
  catch (e) { console.log("  ✗ " + name + "\n    " + (e && e.stack || e)); process.exitCode = 1; }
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

  await test("gacha: pity gives a 5★ at the 50th pull without one", async () => {
    let s = SV.emptySave(Date.now());
    s.orbs = 5 * 200;
    // force bad luck: pity 49 -> next pull is 5★ whatever the dice say
    s.pity = 49;
    const out = {};
    GM.ACTIONS.pull(s, { count: 1 }, Date.now(), out);
    assert.strictEqual(out.pull[0].rarity, 5);
    assert.strictEqual(s.pity, 0);
    // rates over many pulls are roughly right
    s = SV.emptySave(Date.now()); s.orbs = 5 * 2000;
    let five = 0;
    for (let i = 0; i < 200; i++) { const o = {}; GM.ACTIONS.pull(s, { count: 10 }, Date.now(), o); five += o.pull.filter((p) => p.rarity === 5).length; }
    assert.ok(five >= 60 && five <= 160, "≈5 % de 5★ (avec la pitié) : " + five);
    assert.ok(s.orbs <= 15, "Orbes dépensées (les défis du jour en rendent un peu) : " + s.orbs);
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
    assert.strictEqual(a.gold, b.gold);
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

  await test("forge: craft, wait, the weapon appears; equip only on the right class", async () => {
    const t0 = Date.now();
    const s = SV.emptySave(t0);
    GM.ACTIONS.create(s, { name: "Bob", cls: "mage" }, t0);
    s.gold = 1000; s.mats.cuivre = 100;
    assert.strictEqual(GM.ACTIONS.craft(s, { type: "sword", tier: 0 }, t0), undefined);
    assert.ok(GM.ACTIONS.craft(s, { type: "sword", tier: 0 }, t0), "forge occupée");
    SV.advance(s, t0 + 25000);
    assert.strictEqual(s.weapons.length, 1);
    assert.ok(GM.ACTIONS.equip(s, { unitId: s.chars[0].id, weaponId: s.weapons[0].id }), "un mage ne prend pas d'épée");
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
    assert.strictEqual(ch.level, 1);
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

  console.log(`\n${ok} test(s) OK`);
  setTimeout(() => process.exit(process.exitCode || 0), 200);
})();
