// engine/playlists.js -- SHARED playlists (generic, used today by the Salon page).
//
// A shared playlist lives in the database (engine/db.js, table gn_lists) so that
// several people can open AND change it from their own phones:
//   - id   : public part of the link (10 characters)
//   - key  : secret part of the link (16 characters). Whoever has the link with
//            the key may change the list. Only a fingerprint (hash) of the key
//            is stored, never the key itself.
//
// Each change carries the `version` the phone was looking at. If someone else
// changed the list in the meantime, the server answers 409 ("conflict") with the
// current list: the phone re-applies its change on top of it and tries again.
// So two friends adding a song at the same moment never erase each other.
//
// An item is a short id string: "dz:<digits>" (Deezer), "it:<digits>" (iTunes)
// or "yt:<11 characters>" (YouTube video). Nothing else is accepted.
//
// Nothing here knows about any game.

const crypto = require("crypto");
const db = require("./db");
const { rateLimiter } = require("./music");

const ITEM = /^(?:(?:dz|it):\d{1,15}|yt:[A-Za-z0-9_-]{11})$/;
const LIST_ID = /^[a-z0-9]{10}$/;
const KEY = /^[a-z0-9]{16}$/;
const MAX_ITEMS = 100;
const PEPPER = process.env.PROFILE_PEPPER || "gamenight";

function rand(n) {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789"; // no look-alikes (l/1, o/0)
  const b = crypto.randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += abc[b[i] % abc.length];
  return s;
}
const hashKey = (k) => crypto.createHash("sha256").update(PEPPER + ":list:" + k).digest("hex");
function sameHash(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Cleans what a browser sends. Returns { name, items } or null if unusable.
function clean(body) {
  if (!body || typeof body !== "object") return null;
  const name = String(body.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) || "Playlist";
  if (!Array.isArray(body.items)) return null;
  const items = [];
  for (const it of body.items.slice(0, MAX_ITEMS * 2)) {
    const s = String(it || "");
    if (ITEM.test(s) && !items.includes(s)) items.push(s);
    if (items.length >= MAX_ITEMS) break;
  }
  return { name, items };
}
const pub = (l) => ({ id: l.id, name: l.value.name, items: l.value.items, version: l.version, updatedAt: l.updatedAt });

function mount(app, express) {
  const json = express.json({ limit: "16kb" });
  const createLimit = rateLimiter(5, 1 / 60);  // 5 at once, then 1 per minute per IP
  const editLimit = rateLimiter(40, 1);        // edits: generous (a group adding songs)
  const readLimit = rateLimiter(40, 2);
  const off = (res) => res.status(503).json({ error: "Les playlists communes ne sont pas disponibles sur ce serveur." });

  // POST /api/playlists  {name, items}  -> {id, key, name, items, version}
  app.post("/api/playlists", createLimit, json, async (req, res) => {
    if (!db.enabled()) return off(res);
    const v = clean(req.body);
    if (!v) return res.status(400).json({ error: "Playlist invalide." });
    try {
      for (let tries = 0; tries < 3; tries++) {
        const id = rand(10), key = rand(16);
        const l = await db.createList({ id, keyHash: hashKey(key), value: v });
        if (l) return res.json(Object.assign(pub(l), { key }));
      }
      res.status(500).json({ error: "Réessaie." });
    } catch (e) { res.status(503).json({ error: "La base de données ne répond pas, réessaie." }); }
  });

  // GET /api/playlists/:id -> {id, name, items, version, updatedAt}
  app.get("/api/playlists/:id", readLimit, async (req, res) => {
    if (!db.enabled()) return off(res);
    if (!LIST_ID.test(req.params.id)) return res.status(404).json({ error: "Playlist introuvable." });
    try {
      const l = await db.getList(req.params.id);
      if (!l) return res.status(404).json({ error: "Playlist introuvable." });
      res.setHeader("Cache-Control", "no-store");
      res.json(pub(l));
    } catch (e) { res.status(503).json({ error: "La base de données ne répond pas, réessaie." }); }
  });

  // PUT /api/playlists/:id  {key, version, name, items}
  //   200 -> the saved list ; 403 -> wrong key ; 409 -> {current} changed meanwhile
  app.put("/api/playlists/:id", editLimit, json, async (req, res) => {
    if (!db.enabled()) return off(res);
    const b = req.body || {};
    if (!LIST_ID.test(req.params.id) || !KEY.test(String(b.key || ""))) return res.status(403).json({ error: "Lien de modification invalide." });
    const v = clean(b);
    if (!v) return res.status(400).json({ error: "Playlist invalide." });
    try {
      const l = await db.getList(req.params.id);
      if (!l) return res.status(404).json({ error: "Playlist introuvable." });
      if (!sameHash(l.keyHash, hashKey(b.key))) return res.status(403).json({ error: "Lien de modification invalide." });
      const saved = await db.updateList(l.id, parseInt(b.version, 10), v);
      if (!saved) {
        const cur = await db.getList(l.id);
        return res.status(409).json({ error: "Quelqu'un a modifié la playlist en même temps.", current: cur ? pub(cur) : null });
      }
      res.json(pub(saved));
    } catch (e) { res.status(503).json({ error: "La base de données ne répond pas, réessaie." }); }
  });
}

module.exports = { mount, clean, ITEM };
