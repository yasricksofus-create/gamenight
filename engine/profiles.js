// engine/profiles.js -- Player PROFILES (generic, every game can use them).
//
// A profile = a pseudo + a secret code (e.g. KTSA-7Q2M-XP4D) that the player
// notes down to come back later on any phone. The code is never stored as is:
// only its "hash" (an irreversible fingerprint) is kept in the database.
//
// What the engine keeps for each profile:
//   - pseudo
//   - cosmetics: { owned: [{id, kind, label, value}], equipped: {title, color, frame} }
//     (won in any game, shown next to the name in every room)
//   - one "save box" per game (games/<id> decide what they put inside)
//
// Saves are kept in MEMORY while people play and written to the database every
// 20 s (and when the server stops): fewer writes = the free Neon plan lasts.

const crypto = require("crypto");
const db = require("./db");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1 (look-alikes)
const PEPPER = process.env.PROFILE_PEPPER || "gamenight"; // extra secret mixed into the hash

function newCode() {
  const bytes = crypto.randomBytes(12);
  let s = "";
  for (let i = 0; i < 12; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
}
// "ktsa 7q2m xp4d" and "KTSA-7Q2M-XP4D" are the same code.
function normalizeCode(code) {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function hashCode(code) {
  return crypto.createHash("sha256").update(PEPPER + ":" + normalizeCode(code)).digest("hex");
}
function cleanPseudo(p) {
  return String(p || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
}
const COSMETIC_KINDS = ["title", "color", "frame"];
function cleanCosmetic(c) {
  if (!c || typeof c !== "object") return null;
  const kind = COSMETIC_KINDS.includes(c.kind) ? c.kind : null;
  const id = String(c.id || "").slice(0, 40);
  if (!kind || !id) return null;
  return { id, kind, label: String(c.label || id).slice(0, 40), value: String(c.value || "").slice(0, 40) };
}
// What other players see (no secret inside).
function publicCosmetics(profile) {
  if (!profile || !profile.cosmetics) return null;
  const owned = profile.cosmetics.owned || [];
  const eq = profile.cosmetics.equipped || {};
  const out = {};
  for (const kind of COSMETIC_KINDS) {
    const item = owned.find((o) => o.id === eq[kind] && o.kind === kind);
    if (item) out[kind] = { label: item.label, value: item.value };
  }
  return Object.keys(out).length ? out : null;
}
function publicProfile(p) {
  return p && { id: p.id, pseudo: p.pseudo, cosmetics: p.cosmetics, shown: publicCosmetics(p) };
}

// ---------- save cache ----------
const cache = new Map(); // key profileId|gameId -> { data, dirty, at }
const key = (p, g) => p + "|" + g;
async function loadSave(profileId, gameId) {
  const k = key(profileId, gameId);
  if (cache.has(k)) { cache.get(k).at = Date.now(); return cache.get(k).data; }
  const data = await db.getSave(profileId, gameId);
  if (cache.has(k)) return cache.get(k).data; // filled while we waited
  cache.set(k, { data, dirty: false, at: Date.now() });
  return data;
}
function storeSave(profileId, gameId, data) {
  cache.set(key(profileId, gameId), { data, dirty: true, at: Date.now() });
}
// Read-modify-write in one go (used by room games to give rewards).
async function updateSave(profileId, gameId, fn) {
  const cur = await loadSave(profileId, gameId);
  const next = fn(cur);
  storeSave(profileId, gameId, next === undefined ? cur : next);
  return next;
}
let flushing = false;
async function flush() {
  if (flushing || !db.enabled()) return;
  flushing = true;
  try {
    for (const [k, v] of cache) {
      if (v.dirty) {
        const [p, g] = k.split("|");
        v.dirty = false;
        try { await db.putSave(p, g, v.data); } catch (e) { v.dirty = true; console.error("[profiles] sauvegarde ratée :", e.message); }
      }
      // forget saves nobody used for 30 min (they are in the database)
      if (!v.dirty && Date.now() - v.at > 30 * 60000) cache.delete(k);
    }
  } finally { flushing = false; }
}
setInterval(flush, 20000).unref();

// One cosmetic change at a time per profile (two rewards at once must not
// overwrite each other).
const cosLocks = new Map();
function grantCosmetic(profileId, item) {
  const prev = cosLocks.get(profileId) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => grantCosmeticNow(profileId, item));
  cosLocks.set(profileId, next);
  next.finally(() => { if (cosLocks.get(profileId) === next) cosLocks.delete(profileId); }).catch(() => {});
  return next;
}
async function grantCosmeticNow(profileId, item) {
  const c = cleanCosmetic(item);
  if (!c) return false;
  const p = await db.getProfile(profileId);
  if (!p) return false;
  const cos = p.cosmetics || { owned: [], equipped: {} };
  if ((cos.owned || []).some((o) => o.id === c.id)) return false; // already owned
  cos.owned = (cos.owned || []).concat([c]);
  await db.setCosmetics(profileId, cos);
  return true;
}

// ---------- anti-abuse: limits per IP ----------
const tries = new Map(); // ip|kind -> [times]
function limited(ip, kind, max, windowMs) {
  const now = Date.now(), k = ip + "|" + kind;
  const list = (tries.get(k) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { tries.set(k, list); return true; }
  list.push(now); tries.set(k, list);
  return false;
}
setInterval(() => { const now = Date.now(); for (const [k, l] of tries) if (!l.some((t) => now - t < 3600000)) tries.delete(k); }, 600000).unref();

// ---------- socket events (called from server.js for every connection) ----------
// socket.gnProfile = { id, pseudo } once logged in. (socket.data is replaced by the
// room code, so the profile lives in its own property.)
function attach(socket, { ipOf, onChange }) {
  const reply = (ev, d) => socket.emit(ev, d);
  socket.on("profile:status", () => reply("profile:status", { enabled: db.enabled(), profile: socket.gnProfile ? publicProfile(socket.gnProfileFull) : null }));

  socket.on("profile:create", async ({ pseudo } = {}) => {
    if (!db.enabled()) return reply("profile:error", { message: "Les profils ne sont pas encore activés sur ce site." });
    pseudo = cleanPseudo(pseudo);
    if (pseudo.length < 2) return reply("profile:error", { message: "Choisis un pseudo (2 à 16 caractères)." });
    if (limited(ipOf(socket), "create", 5, 10 * 60000)) return reply("profile:error", { message: "Trop de profils créés. Attends un peu." });
    try {
      let code, p = null;
      for (let i = 0; i < 3 && !p; i++) {
        code = newCode();
        try { p = await db.createProfile({ pseudo, codeHash: hashCode(code) }); } catch (e) { if (i === 2) throw e; }
      }
      socket.gnProfile = { id: p.id, pseudo: p.pseudo }; socket.gnProfileFull = p;
      reply("profile:created", { code, profile: publicProfile(p) });
      if (onChange) onChange(socket);
    } catch (e) {
      console.error("[profiles] création :", e.message);
      reply("profile:error", { message: "Impossible de créer le profil pour l'instant." });
    }
  });

  socket.on("profile:login", async ({ code } = {}) => {
    if (!db.enabled()) return reply("profile:error", { message: "Les profils ne sont pas encore activés sur ce site." });
    if (normalizeCode(code).length !== 12) return reply("profile:error", { message: "Le code fait 12 caractères (ex. KTSA-7Q2M-XP4D)." });
    if (limited(ipOf(socket), "login", 20, 10 * 60000)) return reply("profile:error", { message: "Trop d'essais. Attends 10 minutes." });
    try {
      const p = await db.findProfileByCodeHash(hashCode(code));
      if (!p) return reply("profile:error", { message: "Code inconnu. Vérifie les lettres.", unknown: true });
      socket.gnProfile = { id: p.id, pseudo: p.pseudo }; socket.gnProfileFull = p;
      reply("profile:ok", { profile: publicProfile(p) });
      if (onChange) onChange(socket);
    } catch (e) {
      console.error("[profiles] connexion :", e.message);
      reply("profile:error", { message: "Connexion impossible pour l'instant." });
    }
  });

  socket.on("profile:logout", () => {
    socket.gnProfile = null; socket.gnProfileFull = null;
    reply("profile:loggedOut", {});
    if (onChange) onChange(socket);
  });

  // Equip / unequip an owned cosmetic: { kind: "title"|"color"|"frame", id|null }
  socket.on("profile:equip", async ({ kind, id } = {}) => {
    if (!socket.gnProfile || !COSMETIC_KINDS.includes(kind)) return;
    try {
      const p = await db.getProfile(socket.gnProfile.id);
      if (!p) return;
      const cos = p.cosmetics || { owned: [], equipped: {} };
      cos.equipped = cos.equipped || {};
      if (id && !(cos.owned || []).some((o) => o.id === id && o.kind === kind)) return;
      cos.equipped[kind] = id || null;
      await db.setCosmetics(p.id, cos);
      p.cosmetics = cos; socket.gnProfileFull = p;
      reply("profile:ok", { profile: publicProfile(p) });
      if (onChange) onChange(socket);
    } catch (e) { console.error("[profiles] équipement :", e.message); }
  });
}

// Refresh the in-memory copy of a socket's profile (after a reward, for example).
async function refresh(socket) {
  if (!socket.gnProfile) return null;
  const p = await db.getProfile(socket.gnProfile.id);
  if (p) { socket.gnProfileFull = p; socket.emit("profile:ok", { profile: publicProfile(p) }); }
  return p;
}

module.exports = {
  attach, refresh, flush, loadSave, storeSave, updateSave, grantCosmetic,
  publicCosmetics, publicProfile, hashCode, newCode, normalizeCode, cleanCosmetic,
  enabled: () => db.enabled(),
};
