// server.js -- Gacha MAX, the incremental part (side game, played on the phone).
//
// The engine calls side.open(api) when the phone opens the game and
// side.handle(api, type, payload) for each action. api = { profile, load, save, emit, now }.
// The server is the only judge: the phone sends wishes ("craft a sword"), the
// server checks the costs, changes the save and sends back the new state.
const R = require("./lib/rules");
const SV = require("./lib/save");
const DG = require("./lib/dungeon");

const GAME_ID = "gachamax";

async function loadState(api) {
  const now = api.now();
  const s = SV.normalize(await api.load(), now);
  const gains = SV.advance(s, now);
  return { s, now, gains };
}
function send(api, s, now, extra) {
  api.save(s);
  api.emit("gm:state", Object.assign({ view: SV.view(s, now) }, extra || {}));
}
const err = (api, message) => api.emit("gm:error", { message });

function pay(s, cost) {
  if (!cost) return false;
  if (s.gold < cost.gold) return false;
  for (const [k, v] of Object.entries(cost.mats || {})) if ((s.mats[k] || 0) < v) return false;
  s.gold -= cost.gold;
  for (const [k, v] of Object.entries(cost.mats || {})) s.mats[k] -= v;
  return true;
}
const cleanName = (n) => String(n || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);

// an item for the Enchanteur: k "w" (weapon) or "a" (armour piece)
const itemOf = (s, k, id) => (k === "a" ? s.armors : s.weapons).find((x) => x.id === id) || null;
function removeItem(s, k, it) {
  if (k === "a") { s.chars.concat(s.gacha).forEach((u) => { if (u.armor && u.armor[it.slot] === it.id) delete u.armor[it.slot]; }); s.armors = s.armors.filter((x) => x !== it); }
  else { s.chars.concat(s.gacha).forEach((u) => { if (u.weaponId === it.id) u.weaponId = null; }); s.weapons = s.weapons.filter((x) => x !== it); }
}
const ACTIONS = {
  // ----- characters -----
  create(s, p, now) {
    const slot = s.chars.length;
    if (slot >= R.CREATE_UNLOCK.length) return "Tu as déjà 3 personnages.";
    if (s.dungeon.best < R.CREATE_UNLOCK[slot]) return `Débloqué à l'étage ${R.CREATE_UNLOCK[slot]} du donjon.`;
    const name = cleanName(p.name);
    if (name.length < 2) return "Donne-lui un nom (2 à 16 lettres).";
    if (!R.CLASSES[p.cls] || R.CLASSES[p.cls].gachaOnly) return "Classe inconnue.";
    const ch = R.newCharacter(SV.uid(s, "c"), name, p.cls);
    s.chars.push(ch);
    if (s.team.length < R.TEAM_MAX) s.team.push(ch.id);
    s.dungeon.recheck = true;
    SV.addLog(s, `${name} (${R.CLASSES[p.cls].name}) rejoint ton équipe !`, now);
  },
  rename(s, p) {
    const ch = s.chars.find((c) => c.id === p.id);
    const name = cleanName(p.name);
    if (!ch || name.length < 2) return "Nom invalide.";
    ch.name = name;
  },
  promote(s, p, now) {
    const ch = s.chars.find((c) => c.id === p.id);
    if (!ch || !R.canPromote(ch)) return "Il faut le niveau 20.";
    if (!R.promote(ch, p.to)) return "Promotion impossible.";
    const w = SV.weaponOf(s, ch.weaponId);
    if (w && R.forgeTypeOf(R.classInfo(ch.cls).weapon) !== w.type) ch.weaponId = null;
    s.dungeon.recheck = true; s.dungeon.farming = false;
    SV.addLog(s, `${ch.name} devient ${R.classInfo(ch.cls).name} !`, now);
  },
  // ----- team / mine posts -----
  team(s, p) {
    const ids = Array.isArray(p.ids) ? [...new Set(p.ids.map(String))].slice(0, R.TEAM_MAX) : [];
    const owned = new Set(SV.unitSources(s).map((u) => u.id));
    if (!ids.every((id) => owned.has(id))) return "Personnage inconnu.";
    if (!ids.length && s.maps.active) return "Pendant une carte, garde au moins 1 personnage dans l'équipe.";
    s.team = ids;
    s.mine.miners = s.mine.miners.filter((id) => !ids.includes(id));
    s.dungeon.recheck = true; s.dungeon.farming = false; s.dungeon.mhp = null;
  },
  mineAssign(s, p) {
    const g = s.gacha.find((x) => x.id === p.id);
    if (!g) return "Seuls les personnages du gacha peuvent miner.";
    if (p.on) {
      if (s.mine.miners.includes(g.id)) return;
      if (s.mine.miners.length >= s.mine.slots) return "Plus d'emplacement de mineur : améliore la mine.";
      if (s.maps.active && s.team.length === 1 && s.team[0] === g.id) return "Pendant une carte, garde au moins 1 personnage dans l'équipe.";
      s.mine.miners.push(g.id);
      s.team = s.team.filter((id) => id !== g.id);
    } else s.mine.miners = s.mine.miners.filter((id) => id !== g.id);
  },
  // ----- dungeon: tap = bonus hit (limited to 10 per second) -----
  tap(s, p, now) {
    const n = Math.max(0, Math.min(10, Math.floor(Number(p.n) || 0)));
    const b = s.tap;
    b.budget = Math.min(20, b.budget + ((now - b.t) / 1000) * 10); b.t = now;
    const ok = Math.min(n, Math.floor(b.budget));
    if (ok <= 0) return;
    b.budget -= ok;
    s.stats.taps += ok;
    SV.bumpDaily(s, "taps", ok, now);
    // taps fill the ultimate gauge (lib/dungeon.js)
    s.dungeon.ult = Math.min(DG.ULT_MAX, (s.dungeon.ult || 0) + ok * 1.5);
  },
  ult(s) { return DG.triggerUlt(s); },
  // ----- maps (end game) -----
  mapStart(s, p, now) {
    const problem = DG.startMap(s, p.tier, p.mods);
    if (problem) return problem;
    SV.addLog(s, `Carte palier ${s.maps.active.tier} lancée (butin +${DG.mapLoot(s.maps.active.mods)} %) !`, now);
  },
  mapQuit(s, p, now) {
    if (!s.maps.active) return "Pas de carte en cours.";
    s.maps.active = null; s.dungeon.enc = null; s.dungeon.hp = {};
    SV.addLog(s, "Carte abandonnée.", now);
  },
  // ----- mine -----
  mineUp(s, p, now) {
    const what = p.what;
    if (!["pick", "carts", "slots", "depth"].includes(what)) return "Amélioration inconnue.";
    if (s.mine[what] >= R.MINE_MAX[what]) return "Déjà au maximum.";
    if (!pay(s, R.mineUpgradeCost(s.mine, what))) return "Pas assez de ressources.";
    s.mine[what]++;
    const names = { pick: "Pioches", carts: "Chariots", slots: "Emplacements de mineurs", depth: "Profondeur" };
    SV.addLog(s, `Mine : ${names[what]} niveau ${s.mine[what]}`, now);
  },
  // ----- forge -----
  // forge: a weapon MODEL (data/forge.js) + a metal + up to 3 components (loot)
  craft(s, p, now) {
    if (s.forge.job) return "La forge est occupée.";
    const m = SV.FORGE.modelById[p.base] || (R.FORGE_TYPES.includes(p.type) ? SV.FORGE.classicOf(p.type) : null);
    if (!m) return "Modèle d'arme inconnu.";
    const tier = Math.floor(Number(p.tier));
    if (!(tier >= 0 && tier < R.TIERS.length)) return "Métal inconnu.";
    const comps = (Array.isArray(p.comps) ? p.comps : []).filter((id) => SV.FORGE.compById[id]).slice(0, 3);
    const need = {}; comps.forEach((id) => { need[id] = (need[id] || 0) + 1; });
    if (Object.entries(need).some(([id, n]) => (s.comps[id] || 0) < n)) return "Il te manque des composants.";
    const cost = SV.FORGE.cost(tier, comps);
    if (!pay(s, cost)) return "Pas assez de ressources.";
    Object.entries(need).forEach(([id, n]) => { s.comps[id] -= n; if (s.comps[id] <= 0) delete s.comps[id]; });
    const { r, done } = SV.rngOf(s);
    const skill = Math.max(0, ...SV.unitSources(s).map((u) => u.stats.skl || 0)); // the best smith's Technique
    const weapon = SV.FORGE.makeWeapon(null, m.id, tier, R.rollQuality(r, skill), comps, r);
    s.forge.job = { type: m.type, tier, quality: weapon.quality, weapon, endsAt: now + cost.seconds * 1000, total: cost.seconds * 1000 };
    done();
  },
  // ----- armour (lib/armor.js) -----
  craftArmor(s, p, now) {
    const A = SV.ARMOR;
    if (s.forge.job) return "La forge est occupée.";
    if (!A.D.SLOTS[p.slot]) return "Pièce inconnue.";
    if (!A.D.KINDS[p.kind]) return "Type d'armure inconnu.";
    const tier = Math.floor(Number(p.tier));
    if (!(tier >= 0 && tier < R.TIERS.length)) return "Métal inconnu.";
    const comps = (Array.isArray(p.comps) ? p.comps : []).filter((id) => SV.FORGE.compById[id]).slice(0, 3);
    const need = {}; comps.forEach((id) => { need[id] = (need[id] || 0) + 1; });
    if (Object.entries(need).some(([id, n]) => (s.comps[id] || 0) < n)) return "Il te manque des composants.";
    const cost = A.cost(tier, comps);
    if (!pay(s, cost)) return "Pas assez de ressources.";
    Object.entries(need).forEach(([id, n]) => { s.comps[id] -= n; if (s.comps[id] <= 0) delete s.comps[id]; });
    const { r, done } = SV.rngOf(s);
    const skill = Math.max(0, ...SV.unitSources(s).map((u) => u.stats.skl || 0));
    const armor = A.make(null, p.slot, p.kind, tier, R.rollQuality(r, skill), comps, r);
    s.forge.job = { type: "armor", tier, quality: armor.quality, armor, endsAt: now + cost.seconds * 1000, total: cost.seconds * 1000 };
    done();
  },
  equipArmor(s, p) {
    const A = SV.ARMOR;
    const rec = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    if (!rec) return "Personnage inconnu.";
    if (!A.D.SLOTS[p.slot]) return "Pièce inconnue.";
    rec.armor = rec.armor || {};
    if (!p.id) { delete rec.armor[p.slot]; s.dungeon.recheck = true; return; }
    const a = s.armors.find((x) => x.id === p.id);
    if (!a || a.slot !== p.slot) return "Armure inconnue.";
    s.chars.concat(s.gacha).forEach((u) => { if (u.armor && u.armor[a.slot] === a.id) delete u.armor[a.slot]; }); // one owner
    rec.armor[a.slot] = a.id;
    s.dungeon.recheck = true; s.dungeon.farming = false;
  },
  upgradeArmor(s, p, now) {
    const a = s.armors.find((x) => x.id === p.id);
    if (!a) return "Armure inconnue.";
    if (a.plus >= R.MAX_PLUS) return "Déjà +10.";
    if (!pay(s, SV.ARMOR.upgradeCost(a))) return "Pas assez de ressources.";
    a.plus++; s.dungeon.recheck = true;
    SV.addLog(s, `${SV.ARMOR.name(a)} amélioré !`, now);
  },
  lockArmor(s, p) { const a = s.armors.find((x) => x.id === p.id); if (!a) return "Armure inconnue."; a.locked = !a.locked; },
  scrapArmor(s, p) {
    const a = s.armors.find((x) => x.id === p.id);
    if (!a) return "Armure inconnue.";
    if (a.unique) return "Une pièce unique ne se recycle pas.";
    if (a.locked) return "Cette armure est verrouillée.";
    s.chars.concat(s.gacha).forEach((u) => { if (u.armor && u.armor[a.slot] === a.id) delete u.armor[a.slot]; });
    s.armors = s.armors.filter((x) => x !== a);
    const mat = R.TIERS[a.tier].mat;
    s.mats[mat] = (s.mats[mat] || 0) + 4 + a.plus * 2;
    s.comps.ferraille = (s.comps.ferraille || 0) + 1 + a.tier;
    if (a.quality >= 2) { const { r, done } = SV.rngOf(s); const id = require("./lib/loot").pickComponent(a.quality >= 4 ? "epique" : "rare", 2, r, {}); done(); s.comps[id] = (s.comps[id] || 0) + 1; }
  },
  // QOL: recycle in bulk with filters (Sac): weapons and/or armour up to a quality, never
  // unique, locked, worn, nor renowned (unless asked)
  scrapBulk(s, p) {
    const maxQ = Math.max(0, Math.min(4, Math.floor(Number(p.quality) || 0)));
    const kinds = Array.isArray(p.kinds) ? p.kinds : ["w", "a"];
    const heldW = new Set(s.chars.map((c) => c.weaponId).concat(s.gacha.map((g) => g.weaponId)).filter(Boolean));
    const heldA = new Set(s.chars.concat(s.gacha).flatMap((u) => Object.values(u.armor || {})));
    const ok = (x, held) => !x.unique && !x.locked && !held.has(x.id) && x.quality <= maxQ && (p.renown || !x.renown);
    const ws = kinds.includes("w") ? s.weapons.filter((w) => ok(w, heldW)) : [];
    const as = kinds.includes("a") ? (s.armors || []).filter((a) => ok(a, heldA)) : [];
    if (!ws.length && !as.length) return "Rien à recycler avec ces filtres.";
    ws.forEach((w) => ACTIONS.scrap(s, { id: w.id }));
    as.forEach((a) => ACTIONS.scrapArmor(s, { id: a.id }));
  },
  // QOL: a whole outfit at once (best gear button, presets). Missing items are skipped.
  equipSet(s, p) {
    const out = [];
    if (p.weaponId !== undefined && (p.weaponId === null || s.weapons.some((w) => w.id === p.weaponId))) { const e = ACTIONS.equip(s, { unitId: p.unitId, weaponId: p.weaponId }); if (e) out.push(e); }
    Object.entries(p.armor || {}).forEach(([slot, id]) => { if (id && !(s.armors || []).some((a) => a.id === id)) return; const e = ACTIONS.equipArmor(s, { unitId: p.unitId, slot, id: id || null }); if (e) out.push(e); });
    return out.length ? out[0] : null;
  },
  // QOL: fight speed x1 / x2 / x3 (only while the game is open, see lib/save.js)
  // "Mon ordre": the order the player dragged a list into (heroes, weapons, armours, jewels).
  // Only ids that exist are kept; ids missing from the list are added at the end by the phone.
  order(s, p) {
    const lists = { heroes: s.chars.concat(s.gacha), w: s.weapons, a: s.armors, j: s.jewels };
    const src = lists[p && p.list];
    if (!src || !Array.isArray(p.ids)) return "Liste inconnue.";
    const ok = new Set(src.map((x) => x.id));
    s.order = Object.assign({}, s.order, { [p.list]: [...new Set(p.ids.map(String))].filter((id) => ok.has(id)).slice(0, 1000) });
  },
  speed(s, p) { const v = Math.floor(Number(p.v) || 1); s.dungeon.speed = [1, 2, 4, 6].includes(v) ? v : 1; },
  scrapAllArmor(s) {
    const worn = new Set(s.chars.concat(s.gacha).flatMap((u) => Object.values(u.armor || {})));
    const out = s.armors.filter((a) => !a.unique && !a.locked && !worn.has(a.id) && a.quality <= 1);
    if (!out.length) return "Aucune armure à recycler.";
    out.forEach((a) => ACTIONS.scrapArmor(s, { id: a.id }));
  },
  upgrade(s, p, now) {
    const w = s.weapons.find((x) => x.id === p.id);
    if (!w) return "Arme inconnue.";
    if (w.plus >= R.MAX_PLUS) return "Déjà +10.";
    if (!pay(s, R.upgradeCost(w))) return "Pas assez de ressources.";
    w.plus++;
    s.dungeon.recheck = true;
    SV.addLog(s, `${R.weaponStats(w, w.type).name} amélioré !`, now);
  },
  equip(s, p) {
    const unit = SV.unitSources(s).find((u) => u.id === p.unitId);
    if (!unit) return "Personnage inconnu.";
    const rec = unit.kind === "created" ? s.chars.find((c) => c.id === unit.id) : s.gacha.find((g) => g.id === unit.id);
    if (!p.weaponId) { rec.weaponId = null; s.dungeon.recheck = true; return; }
    const w = s.weapons.find((x) => x.id === p.weaponId);
    if (!w) return "Arme inconnue.";
    if (R.forgeTypeOf(R.classInfo(unit.cls).weapon) !== w.type) return "Ce personnage ne sait pas manier cette arme.";
    // one weapon = one owner
    s.chars.forEach((c) => { if (c.weaponId === w.id) c.weaponId = null; });
    s.gacha.forEach((g) => { if (g.weaponId === w.id) g.weaponId = null; });
    rec.weaponId = w.id;
    s.dungeon.recheck = true; s.dungeon.farming = false;
  },
  scrap(s, p) {
    const w = s.weapons.find((x) => x.id === p.id);
    if (!w) return "Arme inconnue.";
    if (w.unique) return "Une arme unique ne se recycle pas.";
    if (w.locked) return "Cette arme est verrouillée.";
    s.chars.forEach((c) => { if (c.weaponId === w.id) c.weaponId = null; });
    s.gacha.forEach((g) => { if (g.weaponId === w.id) g.weaponId = null; });
    s.weapons = s.weapons.filter((x) => x !== w);
    const mat = R.TIERS[w.tier].mat;
    s.mats[mat] = (s.mats[mat] || 0) + 5 + w.plus * 2; // recycled metal
    // and scrap: Ferraille, + a Rare component from a Rare weapon and better
    s.comps.ferraille = (s.comps.ferraille || 0) + 2 + w.tier;
    if (w.quality >= 2) { const { r, done } = SV.rngOf(s); const id = require("./lib/loot").pickComponent(w.quality >= 4 ? "epique" : "rare", 2, r, {}); done(); s.comps[id] = (s.comps[id] || 0) + 1; }
  },
  // recycle every weapon of this quality or lower that nobody holds (not the locked / unique ones)
  scrapAll(s, p) {
    const maxQ = Math.max(0, Math.min(3, Math.floor(Number(p.quality) || 0)));
    const held = new Set(s.chars.map((c) => c.weaponId).concat(s.gacha.map((g) => g.weaponId)).filter(Boolean));
    const out = s.weapons.filter((w) => !w.unique && !w.locked && !held.has(w.id) && w.quality <= maxQ);
    if (!out.length) return "Aucune arme à recycler.";
    out.forEach((w) => ACTIONS.scrap(s, { id: w.id }));
  },
  // a locked weapon is never recycled (by hand, "Tout recycler" or the full inventory)
  lock(s, p) {
    const w = s.weapons.find((x) => x.id === p.id);
    if (!w) return "Arme inconnue.";
    w.locked = !w.locked;
  },
  // ----- gacha -----
  pull(s, p, now, out) {
    const count = p.count === 10 ? 10 : 1;
    if (s.orbs < R.GACHA.cost * count) return "Pas assez d'Orbes.";
    const { r, done } = SV.rngOf(s);
    const events = SV.activeEvents(now);
    const results = [];
    for (let i = 0; i < count; i++) {
      s.orbs -= R.GACHA.cost;
      const rarity = R.rollRarity(r, s.pity);
      s.pity = R.isPityTier(rarity) ? 0 : s.pity + 1;
      // an event unit of this tier? `boost` % chance that it's that one
      const featured = events.map((ev) => Object.assign({ boost: ev.boost || 0 }, SV.rosterById(ev.unit)))
        .filter((e) => R.rarityOf(e.rarity).id === rarity);
      let e = null;
      for (const f of featured) if (!e && r() * 100 < f.boost) e = SV.rosterById(f.id);
      if (!e) {
        const pool = SV.ROSTER.filter((x) => R.rarityOf(x.rarity).id === rarity);
        e = pool[Math.floor(r() * pool.length)];
      }
      const g = SV.grantUnit(s, e, now);
      results.push({ rosterId: e.id, name: e.name, cls: e.cls, rarity, dup: g.dup, frag: g.frag || 0, art: e.art || null, portrait: e.portrait || null });
      if (!g.dup && R.rarityOf(rarity).rank >= R.RARITY.legendaire.rank) SV.addLog(s, `${R.rarityOf(rarity).name} ! ${e.name} te rejoint !`, now);
      s.stats.pulls++;
      const sec = SV.secretRoll(s, now, R.GACHA.secretPull, "invocation");
      if (sec) results.push({ rosterId: sec.id, name: sec.name, cls: sec.cls, rarity: "secret", dup: sec.dup, art: sec.art || null, portrait: sec.portrait || null, secret: true });
    }
    done();
    SV.bumpDaily(s, "pull", count, now);
    out.pull = results;
  },
  // ----- awakening tree (lib/tree.js) -----
  treeTake(s, p, now) {
    const u = SV.unitSources(s).find((x) => x.id === p.id);
    const own = u && (s.chars.find((c) => c.id === u.id) || s.gacha.find((g) => g.id === u.id));
    if (!own) return "Personnage inconnu.";
    const T = SV.TREE;
    if (!Array.isArray(own.tree)) own.tree = [];
    const free = T.points(u) - own.tree.length;
    if (free <= 0) return "Plus de point : 1 point par niveau, jusqu'au niveau 100.";
    // the whole shortest path to the node (from the start or a node already taken)
    const path = T.pathTo(u.cls, own.tree, p.node, SV.freeNodes(s, own), own.treeStart);
    if (!path) return "Ce nœud ne peut pas être pris.";
    if (path.length > free) return `Il faut ${path.length} points pour y aller (tu en as ${free}).`;
    path.forEach((id) => own.tree.push(id));
    // attribute nodes (PoE2) of the path: the stat chosen on the phone (PV if none)
    own.attrs = own.attrs || {};
    const st = R.STATS.includes(p.stat) ? p.stat : "hp";
    path.forEach((id) => { if (T.byId[id].attr && !own.attrs[id]) own.attrs[id] = st; });
    s.dungeon.recheck = true;
    path.map((id) => T.byId[id]).filter((n) => n.kind === "keystone" || n.kind === "notable").forEach((n) => SV.addLog(s, `${u.name} éveille « ${n.name} » !`, now));
  },
  // MASTERY (tree v2): 3 / 6 / 10 notables in a sector open a tier; pick 1 of its 3 bonuses
  mastery(s, p) {
    const own = s.chars.find((c) => c.id === p.id) || s.gacha.find((g) => g.id === p.id);
    if (!own) return "Personnage inconnu.";
    const T = SV.TREE, key = String(p.key || ""), i = Math.floor(Number(p.choice));
    if (!T.masteryOpen(own.tree, own.aff).open.includes(key)) return "Cette maîtrise n'est pas encore ouverte.";
    if (![0, 1, 2].includes(i)) return "Choix inconnu.";
    own.masteries = own.masteries || {};
    own.masteries[key] = i;
    s.dungeon.recheck = true;
  },
  treeReset(s, p, now) {
    const own = s.chars.find((c) => c.id === p.id) || s.gacha.find((g) => g.id === p.id);
    if (!own || !own.tree.length) return "Rien à réinitialiser.";
    const cost = SV.TREE.resetCost(own.tree.length);
    if (s.gold < cost) return `Il faut ${cost} or.`;
    s.gold -= cost;
    own.tree = []; own.attrs = {}; own.jewels = {}; own.masteries = {}; own.aff = {};
    s.dungeon.recheck = true;
  },
  // STARTING POINT: any of the 6 starts, chosen while the tree is empty (reset the tree to change)
  treeStart(s, p) {
    const own = s.chars.find((c) => c.id === p.id) || s.gacha.find((g) => g.id === p.id);
    if (!own) return "Personnage inconnu.";
    if (!SV.TREE.SECTORS.some((x) => x.id === p.start)) return "Départ inconnu.";
    if ((own.tree || []).length) return "Réinitialise d'abord l'arbre pour changer de point de départ.";
    own.treeStart = p.start;
  },
  // AFFINITY (tree v3): a family on a taken jewel socket; its 3 closest taken notables count for it too
  treeAff(s, p) {
    const own = s.chars.find((c) => c.id === p.id) || s.gacha.find((g) => g.id === p.id);
    if (!own) return "Personnage inconnu.";
    const T = SV.TREE, sock = T.byId[p.socket];
    if (!sock || !sock.socket) return "Ce n'est pas un emplacement de joyau.";
    if (!(own.tree || []).includes(sock.id)) return "Prends d'abord cet emplacement dans l'arbre.";
    own.aff = own.aff || {};
    if (p.fam && T.MASTERY[p.fam]) own.aff[sock.id] = p.fam; else delete own.aff[sock.id];
    s.dungeon.recheck = true;
  },
  // STAT POINTS: 1 per level above 100 (levels opened by the fragments); d = +1 or -1
  statPoint(s, p) {
    const own = s.chars.find((c) => c.id === p.id) || s.gacha.find((g) => g.id === p.id);
    if (!own) return "Personnage inconnu.";
    if (!R.STATS.includes(p.stat)) return "Stat inconnue.";
    own.sp = own.sp || {};
    const used = Object.values(own.sp).reduce((t, v) => t + v, 0), total = SV.TREE.statPoints(own);
    if (Number(p.d) > 0) { if (used >= total) return "Les niveaux après 100 donnent maintenant des points d'arbre."; own.sp[p.stat] = (own.sp[p.stat] || 0) + 1; }
    else { if (!own.sp[p.stat]) return "Rien à retirer."; own.sp[p.stat]--; if (!own.sp[p.stat]) delete own.sp[p.stat]; }
    s.dungeon.recheck = true;
  },
  // ----- ENCHANTEUR: up to 3 enchantments per weapon / armour piece (tier I to V) -----
  // materials in s.ench: scroll {family: n}, chaos (reroll), seal (lock), core (transfer all), dust (tier up)
  enchApply(s, p) {
    const it = itemOf(s, p.k, p.id), PSD = require("./data/passives");
    if (!it) return "Objet inconnu.";
    it.ench = it.ench || [];
    if (it.ench.length >= SV.FORGE.ENCH_MAX) return "Déjà 3 enchantements : relance, transfère ou extrais-en un.";
    if (!((s.ench.scroll || {})[p.fam] > 0)) return "Il te faut un parchemin de cette famille.";
    const pool = PSD.LIST.filter((x) => x.fam[0] === p.fam && x.src.includes("t") && x.src !== "k" && !it.ench.some((e) => e.id === x.id));
    if (!pool.length) return "Plus aucun enchantement de cette famille à donner.";
    const { r, done } = SV.rngOf(s);
    const x = r(), tier = x < 0.6 ? 1 : x < 0.85 ? 2 : x < 0.95 ? 3 : x < 0.99 ? 4 : 5;
    it.ench.push({ id: pool[Math.floor(r() * pool.length)].id, tier });
    done();
    s.ench.scroll[p.fam]--; if (s.ench.scroll[p.fam] <= 0) delete s.ench.scroll[p.fam];
    s.dungeon.recheck = true;
  },
  enchReroll(s, p) {
    const it = itemOf(s, p.k, p.id), PSD = require("./data/passives");
    if (!it || !(it.ench || []).length) return "Rien à relancer.";
    if (!(s.ench.chaos > 0)) return "Il te faut un Orbe de chaos.";
    const free = it.ench.filter((e) => !e.locked);
    if (!free.length) return "Tous les enchantements sont verrouillés.";
    const { r, done } = SV.rngOf(s);
    const old = free[Math.floor(r() * free.length)], fam = (PSD.BY_ID[old.id] || { fam: ["sang"] }).fam[0];
    const pool = PSD.LIST.filter((x) => x.fam[0] === fam && x.src.includes("t") && x.src !== "k" && !it.ench.some((e) => e.id === x.id));
    if (pool.length) { old.id = pool[Math.floor(r() * pool.length)].id; }
    old.tier = Math.max(1, Math.min(5, old.tier + (r() < 0.3 ? 1 : r() < 0.3 ? -1 : 0)));
    done();
    s.ench.chaos--;
    s.dungeon.recheck = true;
  },
  enchLock(s, p) {
    const it = itemOf(s, p.k, p.id), e = it && (it.ench || [])[p.idx];
    if (!e) return "Enchantement inconnu.";
    if (e.locked) { e.locked = false; return; }
    if (!(s.ench.seal > 0)) return "Il te faut une Rune de scellé.";
    s.ench.seal--; e.locked = true;
  },
  enchUp(s, p) {
    const it = itemOf(s, p.k, p.id), e = it && (it.ench || [])[p.idx];
    if (!e) return "Enchantement inconnu.";
    if (e.tier >= 5) return "Déjà au palier V.";
    if ((s.ench.dust || 0) < e.tier) return `Il faut ${e.tier} poussière(s) d'enchantement.`;
    s.ench.dust -= e.tier; e.tier++;
    s.dungeon.recheck = true;
  },
  // extract: the item is destroyed, its enchantment gives a scroll of its family + dust
  enchExtract(s, p) {
    const it = itemOf(s, p.k, p.id), e = it && (it.ench || [])[p.idx], PSD = require("./data/passives");
    if (!e) return "Enchantement inconnu.";
    if (it.unique) return "On n'extrait pas d'un objet unique.";
    const fam = (PSD.BY_ID[e.id] || { fam: ["sang"] }).fam[0];
    removeItem(s, p.k, it);
    s.ench.scroll[fam] = (s.ench.scroll[fam] || 0) + 1; s.ench.dust = (s.ench.dust || 0) + e.tier;
  },
  // transfer ONE enchantment (always works, the source is destroyed) or ALL (33 %, needs a Noyau raffiné)
  enchTransfer(s, p) {
    const from = itemOf(s, p.fk, p.from), to = itemOf(s, p.tk, p.to);
    if (!from || !to || from === to) return "Choisis deux objets différents.";
    if (from.unique) return "On ne transfère pas depuis un objet unique.";
    from.ench = from.ench || []; to.ench = to.ench || [];
    if (!from.ench.length) return "L'objet de départ n'a pas d'enchantement.";
    if (p.all) {
      if (to.ench.length + from.ench.length > SV.FORGE.ENCH_MAX) return "Pas assez de place sur l'objet d'arrivée (3 max).";
      if (s.gold < 5000 || !(s.ench.core > 0)) return "Il faut 5000 or et un Noyau raffiné.";
      s.gold -= 5000; s.ench.core--;
      const { r, done } = SV.rngOf(s); const ok = r() < 0.33; done();
      if (!ok) return "Raté (33 % de réussite) : le Noyau est perdu, les enchantements restent sur l'objet de départ.";
      from.ench.forEach((e) => to.ench.push(Object.assign({}, e, { locked: false })));
    } else {
      const e = from.ench[p.idx || 0];
      if (!e) return "Enchantement inconnu.";
      if (to.ench.length >= SV.FORGE.ENCH_MAX) return "L'objet d'arrivée a déjà 3 enchantements.";
      if (to.ench.some((x) => x.id === e.id)) return "L'objet d'arrivée a déjà cet enchantement.";
      if (s.gold < 2000) return "Il faut 2000 or.";
      s.gold -= 2000;
      to.ench.push(Object.assign({}, e, { locked: false }));
    }
    removeItem(s, p.fk, from);
    s.dungeon.recheck = true;
  },
  // ----- MANNEQUIN: the hero alone hits a dummy for 20 rounds; where the damage comes from -----
  dummy(s, p, now) {
    const src = SV.unitSources(s).find((u) => u.id === p.unitId);
    if (!src) return "Personnage inconnu.";
    const floor = Math.max(1, Math.min(200, Math.floor(Number(p.floor) || s.dungeon.best || 1)));
    const DG = require("./lib/dungeon");
    const target = DG.makePack(floor, R.rng(floor), {})[0]; // an ordinary monster of that floor (its Défense / Résistance)
    Object.assign(target, { uid: "dummy", name: "Mannequin", dummy: true, hp: 1e9, maxHp: 1e9, boss: null, shield: null, affixes: [], tactic: null });
    const hero = R.makeUnit(src); hero.uid = "h";
    const b = R.createBattle([[hero], [target]], { seed: 7, maxRounds: 20, timeoutWinner: 0 });
    const ev = R.runBattle(b, 8000);
    const parts = {}, add = (k, v) => { parts[k] = (parts[k] || 0) + v; };
    const DOT = { burn: "Brûlure", poison: "Poison", bleed: "Saignement" };
    ev.forEach((e) => {
      if (e.t === "dot" && e.a && e.a.startsWith("h")) add(e.a === "h" ? DOT[e.s] || e.s : "Spectres", e.dmg);
      if (e.t !== "attack" || !e.a || !e.a.startsWith("h") || !e.dmg) return;
      if (e.a !== "h") add("Spectres", e.dmg);
      else if (e.pas) add("Passif : " + e.pas, e.dmg);
      else if (e.combo) add("Combos", e.dmg);
      else if (e.chain) add("Rebonds d'éclair", e.dmg);
      else if (e.skill) add("Compétences", e.dmg);
      else add("Coups", e.dmg);
    });
    const total = Object.values(parts).reduce((a, x) => a + x, 0), rounds = Math.max(1, b.round);
    const res = { unitId: src.id, name: src.name, floor, at: now, total, perRound: Math.round(total / rounds), rounds,
      parts: Object.entries(parts).sort((a, x) => x[1] - a[1]).map(([k, v]) => [k, v]) };
    s.dummy = s.dummy || {};
    res.prev = s.dummy[src.id] ? { perRound: s.dummy[src.id].perRound, at: s.dummy[src.id].at } : null;
    s.dummy[src.id] = Object.assign({}, res, { prev: undefined });
    s.lastDummy = res;
  },
  // ----- jewels (sockets of the tree) -----
  socketJewel(s, p) {
    const own = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    if (!own) return "Personnage inconnu.";
    const sock = SV.TREE.byId[p.socket];
    if (!sock || !sock.socket) return "Ce n'est pas un emplacement de joyau.";
    if (!(own.tree || []).includes(sock.id)) return "Prends d'abord cet emplacement dans l'arbre.";
    own.jewels = own.jewels || {};
    if (!p.id) { delete own.jewels[sock.id]; s.dungeon.recheck = true; return; }
    const j = s.jewels.find((x) => x.id === p.id);
    if (!j) return "Joyau inconnu.";
    s.chars.concat(s.gacha).forEach((u) => { Object.keys(u.jewels || {}).forEach((k) => { if (u.jewels[k] === j.id) delete u.jewels[k]; }); }); // one place
    own.jewels[sock.id] = j.id;
    s.dungeon.recheck = true;
  },
  scrapJewel(s, p) {
    const j = s.jewels.find((x) => x.id === p.id);
    if (!j) return "Joyau inconnu.";
    s.chars.concat(s.gacha).forEach((u) => { Object.keys(u.jewels || {}).forEach((k) => { if (u.jewels[k] === j.id) delete u.jewels[k]; }); });
    s.jewels = s.jewels.filter((x) => x !== j);
    s.comps["cristal-brut"] = (s.comps["cristal-brut"] || 0) + 1 + Math.floor(j.quality / 2);
  },
  // ----- ascendances (data/ascend.js) -----
  // the ÉPREUVE: the hero alone against a trial guardian; a win unlocks the Ascendance
  trial(s, p, now) {
    const A = SV.ASC;
    const own = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    const src = SV.unitSources(s).find((u) => u.id === p.unitId);
    if (!own || !src) return "Personnage inconnu.";
    if ((src.level || 1) < A.LEVEL) return `Il faut le niveau ${A.LEVEL}.`;
    if (own.asc && own.asc.trial) return "Épreuve déjà réussie.";
    if (s.gold < A.TRIAL_COST) return `Il faut ${A.TRIAL_COST} or.`;
    s.gold -= A.TRIAL_COST;
    const DG = require("./lib/dungeon");
    const { r, done } = SV.rngOf(s);
    const floor = Math.max(10, (src.level || 30) - 8);
    const foes = DG.makePack(floor, r, { guardian: true, map: true }).slice(0, 1);
    const hero = R.makeUnit(src); hero.uid = "h";
    // win = beat it OR still stand after 20 rounds (tanks and healers can pass too)
    const b = R.createBattle([[hero], foes], { seed: Math.floor(r() * 1e9), maxRounds: 20, timeoutWinner: 0 });
    R.runBattle(b, 5000);
    done();
    own.asc = own.asc || { trial: false, id: null, nodes: [] };
    const boss = b.units.find((u) => u.side === 1);
    if (b.winner === 0) { own.asc.trial = true; SV.addLog(s, `${src.name} réussit l'Épreuve contre ${boss.name} ! Choisis son Ascendance.`, now); }
    else SV.addLog(s, `${src.name} rate l'Épreuve contre ${boss.name} (il lui restait ${Math.round(100 * boss.hp / boss.maxHp)} % de PV). Renforce-le et réessaie.`, now);
  },
  ascend(s, p) {
    const own = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    const src = SV.unitSources(s).find((u) => u.id === p.unitId);
    if (!own || !src) return "Personnage inconnu.";
    if (!own.asc || !own.asc.trial) return "Réussis d'abord l'Épreuve.";
    if (own.asc.id) return "Ascendance déjà choisie.";
    const A = SV.ASC.byId[p.asc];
    if (!A || A.group !== SV.TREE.sectorOf(src.cls)) return "Ascendance inconnue pour cette classe.";
    own.asc.id = A.id; own.asc.nodes = [];
    s.dungeon.recheck = true;
  },
  ascTake(s, p) {
    const own = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    const src = SV.unitSources(s).find((u) => u.id === p.unitId);
    if (!own || !src || !own.asc || !own.asc.id) return "Choisis d'abord une Ascendance.";
    const A = SV.ASC.byId[own.asc.id], n = A.nodes.find((x) => x.id === p.node);
    if (!n) return "Nœud inconnu.";
    if (own.asc.nodes.includes(n.id)) return "Déjà pris.";
    if (!SV.ASC.canTake(A, own.asc.nodes, n.id)) return "Prends d'abord le nœud au-dessus (et le bas d'une branche : l'un OU l'autre).";
    const used = own.asc.nodes.reduce((t, id) => t + ((A.nodes.find((x) => x.id === id) || {}).cost || 0), 0);
    if (used + n.cost > SV.ASC.points(own.asc, s.dungeon.best)) return "Pas assez de points d'Ascendance : 2 par Épreuve (Épreuve solo, puis le donjon aux étages 25, 40 et 60).";
    own.asc.nodes.push(n.id);
    s.dungeon.recheck = true;
  },
  ascReset(s, p) {
    const own = s.chars.find((c) => c.id === p.unitId) || s.gacha.find((g) => g.id === p.unitId);
    if (!own || !own.asc || !own.asc.id) return "Rien à réinitialiser.";
    if (s.gold < 5000) return "Il faut 5000 or.";
    s.gold -= 5000; own.asc.id = null; own.asc.nodes = [];
    s.dungeon.recheck = true;
  },
  awaken(s, p, now) {
    const g = s.gacha.find((x) => x.id === p.id);
    if (!g) return "Personnage inconnu.";
    if (g.awaken >= R.AWAKEN_MAX) return "Éveil déjà au maximum.";
    const cost = R.AWAKEN_COST[g.awaken];
    if ((s.fragments[g.rosterId] || 0) < cost) return `Il faut ${cost} fragments.`;
    s.fragments[g.rosterId] -= cost;
    g.awaken++;
    s.dungeon.recheck = true;
    SV.addLog(s, `${SV.rosterById(g.rosterId).name} : éveil ${g.awaken} !`, now);
  },
};

module.exports = {
  // a side game has no room rules: only `side`
  side: {
    async open(api) {
      const { s, now, gains } = await loadState(api);
      // "Pendant ton absence…" summary if the phone was away more than 2 minutes
      send(api, s, now, { offline: gains.secs > 120 ? gains : null, info: {
        classes: Object.keys(R.CLASSES), tree: SV.TREE.data(), forge: SV.FORGE.info(), armor: SV.ARMOR.info(),
      ascend: SV.ASC.LIST.map((a) => ({ id: a.id, name: a.name, group: a.group, role: a.role, text: a.text, branches: a.branches, nodes: a.nodes.map((n) => ({ id: n.id, branch: n.branch, slot: n.slot, cost: n.cost, k: n.k, passive: n.passive })) })),
      ascLevel: SV.ASC.LEVEL, trialCost: SV.ASC.TRIAL_COST, ascTrials: SV.ASC.TRIALS, passives: require("./data/passives").info(), codex: require("./lib/codex").info(), roster: SV.ROSTER.map((e) => ({ id: e.id, name: e.name, cls: e.cls, rarity: e.rarity, art: e.art || null })) } });
    },
    async handle(api, type, payload) {
      const { s, now } = await loadState(api);
      if (type === "sync") return send(api, s, now);
      const fn = ACTIONS[type];
      if (!fn) return err(api, "Action inconnue.");
      const out = {};
      const problem = fn(s, payload || {}, now, out);
      if (problem) { send(api, s, now); return err(api, problem); }
      send(api, s, now, out);
    },
  },
  GAME_ID,
  ACTIONS,
};
