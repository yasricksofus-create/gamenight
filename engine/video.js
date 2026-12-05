// engine/video.js -- GENERIC video search (YouTube), for any page of the site.
//
// Optional: it only works if the Render environment has a key
//   YOUTUBE_API_KEY = <key from Google Cloud, "YouTube Data API v3">
// The key stays HERE, on the server: the browser never sees it. Without a key,
// /api/video/status says { enabled:false } and pages fall back to a plain
// YouTube search link.
//
// The free quota is ~100 searches per day, so:
//   - every answer is kept in memory for 12 h (same song = no new request),
//   - a daily budget stops before the quota is gone (YOUTUBE_DAILY_MAX, default 90),
//   - a per-IP limiter stops one visitor from spending it all.
//
// Nothing here knows about any game.

const { rateLimiter, lru } = require("./music");

const KEY = String(process.env.YOUTUBE_API_KEY || "").trim();
const DAILY_MAX = Math.max(1, parseInt(process.env.YOUTUBE_DAILY_MAX, 10) || 90);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const cache = lru(300, 12 * 60 * 60 * 1000);
let budget = { day: "", used: 0 };
function spend() {
  const day = new Date().toISOString().slice(0, 10);
  if (budget.day !== day) budget = { day, used: 0 };
  if (budget.used >= DAILY_MAX) return false;
  budget.used++;
  return true;
}

// Only YouTube's own thumbnail host is passed on to the browser.
function cleanThumb(u) {
  try {
    const url = new URL(String(u));
    return url.protocol === "https:" && /(^|\.)ytimg\.com$/.test(url.hostname) ? url.href : "";
  } catch (e) { return ""; }
}

async function searchYoutube(q) {
  const url = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=5"
    + "&q=" + encodeURIComponent(q) + "&key=" + encodeURIComponent(KEY);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return (j.items || []).map((it) => ({
      id: it.id && it.id.videoId,
      title: String((it.snippet && it.snippet.title) || "").slice(0, 150),
      channel: String((it.snippet && it.snippet.channelTitle) || "").slice(0, 80),
      thumb: cleanThumb(it.snippet && it.snippet.thumbnails && it.snippet.thumbnails.medium && it.snippet.thumbnails.medium.url),
    })).filter((v) => VIDEO_ID.test(v.id || ""));
  } finally { clearTimeout(t); }
}

function mount(app) {
  // GET /api/video/status -> { enabled }  (does the server have a key?)
  app.get("/api/video/status", (req, res) => res.json({ enabled: !!KEY }));

  // GET /api/video/search?q=<title artist> -> { results:[{id,title,channel,thumb}] }
  // NOTE: YouTube titles come back with HTML entities (&#39; ...) and are plain
  // text for the page: the page must escape them before showing them.
  const limit = rateLimiter(6, 0.1); // 6 quick searches, then 1 every 10 s per IP
  app.get("/api/video/search", limit, async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 120);
    if (!KEY) return res.json({ enabled: false, results: [] });
    if (!q) return res.status(400).json({ enabled: true, results: [] });
    const key = q.toLowerCase();
    const hit = cache.get(key);
    if (hit) return res.json({ enabled: true, results: hit });
    if (typeof fetch !== "function" || !spend()) {
      return res.json({ enabled: true, results: [], error: "Recherche vidéo épuisée pour aujourd'hui." });
    }
    try {
      const results = await searchYoutube(q);
      cache.set(key, results);
      res.json({ enabled: true, results });
    } catch (e) {
      res.json({ enabled: true, results: [], error: "YouTube ne répond pas." });
    }
  });
}

module.exports = { mount, VIDEO_ID };
