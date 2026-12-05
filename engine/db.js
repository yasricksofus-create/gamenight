// engine/db.js -- Where the platform keeps data that must SURVIVE a restart
// (player profiles, each game's save, shared lists such as the Salon's shared
// playlists). Generic: it knows nothing about any game.
//
// Three "backends" (places to store), chosen automatically:
//   1. Postgres (Neon) .... when the DATABASE_URL setting exists (Render > Environment).
//   2. A JSON file ........ on your own computer (npm start): data/dev-db.json.
//   3. Memory ............. for the automated tests (GN_DB=memory).
// On Render WITHOUT DATABASE_URL, profiles are simply turned off (the disk of the
// free plan is wiped at every restart, a file there would silently lose progress).
//
// Every function is async (it returns a Promise) because a real database answers
// over the network.

const fs = require("fs");
const path = require("path");

let backend = null;   // the chosen backend object
let mode = "off";     // "postgres" | "file" | "memory" | "off"

// ---------- Memory / file backend: two plain objects ----------
function makeMemory(file) {
  let data = { profiles: {}, saves: {}, seq: 0 };
  if (file) {
    try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { /* first run */ }
  }
  let timer = null;
  const persist = () => {
    if (!file || timer) return;
    // write at most once per second (many small changes -> one write)
    timer = setTimeout(() => {
      timer = null;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(data));
      } catch (e) { console.error("[db] écriture du fichier impossible :", e.message); }
    }, 1000);
    if (timer.unref) timer.unref();
  };
  const clone = (o) => (o == null ? null : JSON.parse(JSON.stringify(o)));
  return {
    async createProfile({ pseudo, codeHash }) {
      const id = "p" + (++data.seq) + "_" + Date.now().toString(36);
      data.profiles[id] = { id, pseudo, codeHash, cosmetics: { owned: [], equipped: {} }, createdAt: Date.now() };
      persist();
      return clone(data.profiles[id]);
    },
    async findProfileByCodeHash(codeHash) {
      const p = Object.values(data.profiles).find((x) => x.codeHash === codeHash);
      return clone(p || null);
    },
    async getProfile(id) { return clone(data.profiles[id] || null); },
    async setCosmetics(id, cosmetics) {
      if (data.profiles[id]) { data.profiles[id].cosmetics = clone(cosmetics); persist(); }
    },
    async getSave(profileId, gameId) { return clone(data.saves[profileId + "|" + gameId] || null); },
    async putSave(profileId, gameId, value) { data.saves[profileId + "|" + gameId] = clone(value); persist(); },
    // ----- shared lists (e.g. the Salon's shared playlists) -----
    async createList({ id, keyHash, value }) {
      data.lists = data.lists || {};
      if (data.lists[id]) return null;
      data.lists[id] = { id, keyHash, version: 1, value: clone(value), updatedAt: Date.now() };
      persist();
      return clone(data.lists[id]);
    },
    async getList(id) { return clone((data.lists || {})[id] || null); },
    // writes only if the list is still at `version` (else someone changed it meanwhile)
    async updateList(id, version, value) {
      const l = (data.lists || {})[id];
      if (!l || l.version !== version) return null;
      l.version++; l.value = clone(value); l.updatedAt = Date.now();
      persist();
      return clone(l);
    },
    async close() {},
  };
}

// ---------- Postgres backend (Neon) ----------
function makePostgres(url) {
  const { Pool } = require("pg");
  // Neon requires an encrypted connection (SSL). max: 3 connections is plenty here.
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 3 });
  const ready = pool.query(`
    CREATE TABLE IF NOT EXISTS gn_profiles (
      id TEXT PRIMARY KEY,
      pseudo TEXT NOT NULL,
      code_hash TEXT UNIQUE NOT NULL,
      cosmetics JSONB NOT NULL DEFAULT '{"owned":[],"equipped":{}}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS gn_saves (
      profile_id TEXT NOT NULL REFERENCES gn_profiles(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (profile_id, game_id)
    );`);
  // Shared lists live in their OWN table, created separately: nothing changes
  // for the profile tables above.
  const readyLists = ready.then(() => pool.query(`
    CREATE TABLE IF NOT EXISTS gn_lists (
      id TEXT PRIMARY KEY,
      key_hash TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`));
  const listRow = (r) => r && { id: r.id, keyHash: r.key_hash, version: r.version, value: r.data, updatedAt: +new Date(r.updated_at) };
  const row = (r) => r && { id: r.id, pseudo: r.pseudo, codeHash: r.code_hash, cosmetics: r.cosmetics, createdAt: +new Date(r.created_at) };
  return {
    async createProfile({ pseudo, codeHash }) {
      await ready;
      const id = "p" + require("crypto").randomBytes(8).toString("hex");
      const r = await pool.query("INSERT INTO gn_profiles (id, pseudo, code_hash) VALUES ($1,$2,$3) RETURNING *", [id, pseudo, codeHash]);
      return row(r.rows[0]);
    },
    async findProfileByCodeHash(codeHash) {
      await ready;
      const r = await pool.query("SELECT * FROM gn_profiles WHERE code_hash = $1", [codeHash]);
      return row(r.rows[0]) || null;
    },
    async getProfile(id) {
      await ready;
      const r = await pool.query("SELECT * FROM gn_profiles WHERE id = $1", [id]);
      return row(r.rows[0]) || null;
    },
    async setCosmetics(id, cosmetics) {
      await ready;
      await pool.query("UPDATE gn_profiles SET cosmetics = $2 WHERE id = $1", [id, JSON.stringify(cosmetics)]);
    },
    async getSave(profileId, gameId) {
      await ready;
      const r = await pool.query("SELECT data FROM gn_saves WHERE profile_id = $1 AND game_id = $2", [profileId, gameId]);
      return r.rows[0] ? r.rows[0].data : null;
    },
    async putSave(profileId, gameId, value) {
      await ready;
      await pool.query(`INSERT INTO gn_saves (profile_id, game_id, data, updated_at) VALUES ($1,$2,$3, now())
        ON CONFLICT (profile_id, game_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [profileId, gameId, JSON.stringify(value)]);
    },
    async createList({ id, keyHash, value }) {
      await readyLists;
      const r = await pool.query("INSERT INTO gn_lists (id, key_hash, data) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING RETURNING *",
        [id, keyHash, JSON.stringify(value)]);
      return listRow(r.rows[0]) || null;
    },
    async getList(id) {
      await readyLists;
      const r = await pool.query("SELECT * FROM gn_lists WHERE id = $1", [id]);
      return listRow(r.rows[0]) || null;
    },
    async updateList(id, version, value) {
      await readyLists;
      const r = await pool.query("UPDATE gn_lists SET data = $3, version = version + 1, updated_at = now() WHERE id = $1 AND version = $2 RETURNING *",
        [id, version, JSON.stringify(value)]);
      return listRow(r.rows[0]) || null;
    },
    async close() { await pool.end(); },
  };
}

function init() {
  if (backend || mode === "off" && init.done) return mode;
  init.done = true;
  if (process.env.GN_DB === "memory") { backend = makeMemory(null); mode = "memory"; }
  else if (process.env.DATABASE_URL) { backend = makePostgres(process.env.DATABASE_URL); mode = "postgres"; }
  else if (!process.env.RENDER) { backend = makeMemory(path.join(__dirname, "..", "data", "dev-db.json")); mode = "file"; }
  else { mode = "off"; }
  console.log(`[db] stockage des profils : ${mode === "off" ? "désactivé (ajoute DATABASE_URL dans Render)" : mode}`);
  return mode;
}

const need = () => { if (!backend) throw new Error("profils désactivés"); return backend; };

module.exports = {
  init,
  enabled: () => !!backend,
  mode: () => mode,
  createProfile: (o) => need().createProfile(o),
  findProfileByCodeHash: (h) => need().findProfileByCodeHash(h),
  getProfile: (id) => need().getProfile(id),
  setCosmetics: (id, c) => need().setCosmetics(id, c),
  getSave: (p, g) => need().getSave(p, g),
  putSave: (p, g, v) => need().putSave(p, g, v),
  createList: (o) => need().createList(o),
  getList: (id) => need().getList(id),
  updateList: (id, version, v) => need().updateList(id, version, v),
  close: () => (backend ? backend.close() : Promise.resolve()),
};
