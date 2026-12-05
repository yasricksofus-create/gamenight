// test-salon.js -- Tests of the engine routes used by the Salon page:
//   /api/music/tracks, /api/video/status + /api/video/search, /.well-known/assetlinks.json
// The catalogues are SIMULATED (no internet). Run: node test-salon.js
process.env.PORT = process.env.PORT || "3997";
process.env.YOUTUBE_API_KEY = "TEST_KEY_SECRET";
process.env.GN_DB = "memory"; // shared playlists in memory for the tests
process.env.YOUTUBE_DAILY_MAX = "3";
process.env.ASSETLINKS_JSON = '[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"x.y"}}]';
const assert = require("assert");

const calls = [];
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  url = String(url);
  if (url.startsWith("http://localhost")) return realFetch(url, opts);
  calls.push(url);
  let m;
  if ((m = url.match(/api\.deezer\.com\/track\/(\d+)/))) {
    if (m[1] === "999") return new Response(JSON.stringify({ error: { code: 800 } }));
    if (m[1] === "500") throw new Error("deezer down");
    return new Response(JSON.stringify({ id: +m[1], title: "T" + m[1] + " <b>", artist: { name: "A" }, link: "https://www.deezer.com/track/" + m[1],
      preview: m[1] === "404" ? "" : "https://cdnt-preview.dzcdn.net/x/" + m[1] + ".mp3",
      album: { cover_medium: m[1] === "7" ? "https://evil.example.com/c.jpg" : "https://e-cdns-images.dzcdn.net/c.jpg" } }));
  }
  if (url.includes("itunes.apple.com/lookup")) {
    return new Response(JSON.stringify({ results: [{ trackId: 55, trackName: "It", artistName: "B", previewUrl: "https://audio-ssl.itunes.apple.com/p.m4a", artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg" }] }));
  }
  if (url.includes("youtube.com/oembed")) {
    const id = decodeURIComponent(url).match(/v=([A-Za-z0-9_-]{11})/)[1];
    if (id === "gone0000000") return new Response("Not Found", { status: 404 });
    return new Response(JSON.stringify({ title: "Vidéo " + id + " &amp; <b>", author_name: "Chaîne", thumbnail_url: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" }));
  }
  if (url.includes("googleapis.com/youtube/v3/search")) {
    return new Response(JSON.stringify({ items: [
      { id: { videoId: "dQw4w9WgXcQ" }, snippet: { title: "Clip &amp; co", channelTitle: "Chaîne", thumbnails: { medium: { url: "https://i.ytimg.com/vi/x/mq.jpg" } } } },
      { id: { videoId: "bad id!" }, snippet: { title: "x" } },
      { id: { videoId: "abcdefghijk" }, snippet: { title: "y", thumbnails: { medium: { url: "https://evil.example.com/t.jpg" } } } },
    ] }));
  }
  throw new Error("blocked in test: " + url);
};

require("./server.js");
const URL = "http://localhost:" + process.env.PORT;
const get = async (p) => { const r = await realFetch(URL + p); let j = null; try { j = await r.json(); } catch (e) {} return { status: r.status, j }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0;
async function test(name, fn) {
  try { await fn(); ok++; console.log("  ✓ " + name); }
  catch (e) { console.log("  ✗ " + name + "\n    " + (e && e.stack || e)); process.exitCode = 1; }
}

(async () => {
  await wait(300);
  console.log("Salon — routes du moteur");

  await test("tracks: rebuilds in order, keeps dz + it", async () => {
    const { status, j } = await get("/api/music/tracks?ids=dz:3,it:55,dz:4");
    assert.strictEqual(status, 200);
    assert.deepStrictEqual(j.results.map((t) => t.id), ["dz:3", "it:55", "dz:4"]);
    assert.ok(j.results[0].preview.includes("dzcdn.net"));
    assert.strictEqual(j.results[1].source, "itunes");
  });

  await test("tracks: garbage, duplicates and unknown ids are dropped / reported", async () => {
    const { j } = await get("/api/music/tracks?ids=" + encodeURIComponent("dz:3,dz:3,<script>,dz:12a,sp:1,dz:999,dz:5"));
    assert.deepStrictEqual(j.results.map((t) => t.id), ["dz:3", "dz:5"]);
    assert.deepStrictEqual(j.missing, ["dz:999"]);
    assert.strictEqual(j.ignored, 4);
  });

  await test("tracks: nothing valid -> 400 + clear message, no request to Deezer", async () => {
    const before = calls.length;
    const { status, j } = await get("/api/music/tracks?ids=lol,https://evil.com");
    assert.strictEqual(status, 400);
    assert.ok(j.error);
    assert.strictEqual(calls.length, before);
  });

  await test("tracks: at most 40 ids", async () => {
    const ids = Array.from({ length: 50 }, (_, i) => "dz:" + (1000 + i)).join(",");
    const { j } = await get("/api/music/tracks?ids=" + ids);
    assert.strictEqual(j.results.length, 40);
    assert.strictEqual(j.ignored, 10);
  });

  await test("tracks: answers kept in memory (no second request)", async () => {
    const before = calls.length;
    await get("/api/music/tracks?ids=dz:3,dz:4");
    assert.strictEqual(calls.length, before);
  });

  await test("tracks: a song without excerpt is kept (preview empty), unknown cover host removed", async () => {
    const { j } = await get("/api/music/tracks?ids=dz:404,dz:7");
    assert.strictEqual(j.results[0].preview, "");
    assert.strictEqual(j.results[1].cover, "");
  });

  await test("tracks: catalogue down -> 'failed', the page can retry", async () => {
    const { status, j } = await get("/api/music/tracks?ids=dz:500,dz:3");
    assert.strictEqual(status, 200);
    assert.deepStrictEqual(j.failed, ["dz:500"]);
    assert.strictEqual(j.results.length, 1);
  });

  await test("video: status says enabled, the key never reaches the browser", async () => {
    const { j } = await get("/api/video/status");
    assert.strictEqual(j.enabled, true);
    const r = await get("/api/video/search?q=Formidable%20Stromae");
    assert.ok(!JSON.stringify(r.j).includes("TEST_KEY_SECRET"));
    assert.deepStrictEqual(r.j.results.map((v) => v.id), ["dQw4w9WgXcQ", "abcdefghijk"]); // bad id dropped
    assert.strictEqual(r.j.results[1].thumb, ""); // non-YouTube thumbnail removed
  });

  await test("video: same search answered from memory, daily budget respected", async () => {
    const yt = () => calls.filter((u) => u.includes("googleapis")).length;
    const before = yt();
    await get("/api/video/search?q=Formidable%20Stromae");
    assert.strictEqual(yt(), before);
    await get("/api/video/search?q=a"); await get("/api/video/search?q=b");
    const r = await get("/api/video/search?q=c"); // 4th distinct search, budget = 3
    assert.ok(r.j.error && !r.j.results.length);
    assert.strictEqual(yt(), 3);
  });

  await test("video info: titles without key, bad ids dropped, removed video flagged", async () => {
    const { j } = await get("/api/video/info?ids=" + encodeURIComponent("yt:dQw4w9WgXcQ,yt:bad,abcdefghijk,yt:gone0000000"));
    assert.deepStrictEqual(j.results.map((v) => v.id), ["dQw4w9WgXcQ", "abcdefghijk", "gone0000000"]);
    assert.ok(j.results[0].title.startsWith("Vidéo dQw4w9WgXcQ"));
    assert.ok(j.results[0].thumb.startsWith("https://i.ytimg.com/"));
    assert.strictEqual(j.results[2].missing, true);
  });

  const send = async (method, p, body) => { const r = await realFetch(URL + p, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  let shared = null;
  await test("shared playlist: create (mixed songs + videos), garbage dropped, key only given once", async () => {
    const { status, j } = await send("POST", "/api/playlists", { name: "Road <trip>", items: ["dz:3", "yt:dQw4w9WgXcQ", "dz:3", "javascript:x", "it:55", "yt:short"] });
    assert.strictEqual(status, 200);
    assert.ok(/^[a-z0-9]{10}$/.test(j.id) && /^[a-z0-9]{16}$/.test(j.key));
    assert.deepStrictEqual(j.items, ["dz:3", "yt:dQw4w9WgXcQ", "it:55"]);
    assert.strictEqual(j.name, "Road trip");
    shared = j;
    const r = await get("/api/playlists/" + j.id);
    assert.deepStrictEqual(r.j.items, j.items);
    assert.ok(!("key" in r.j) && !JSON.stringify(r.j).includes(j.key));
  });

  await test("shared playlist: edit with the key, refused without it", async () => {
    const bad = await send("PUT", "/api/playlists/" + shared.id, { key: "aaaaaaaaaaaaaaaa", version: 1, name: "x", items: [] });
    assert.strictEqual(bad.status, 403);
    const ok1 = await send("PUT", "/api/playlists/" + shared.id, { key: shared.key, version: 1, name: "Road trip", items: ["dz:3", "it:55"] });
    assert.strictEqual(ok1.status, 200);
    assert.strictEqual(ok1.j.version, 2);
  });

  await test("shared playlist: two friends at once -> 409 with the current list (nothing erased)", async () => {
    const late = await send("PUT", "/api/playlists/" + shared.id, { key: shared.key, version: 1, name: "Road trip", items: ["dz:4"] });
    assert.strictEqual(late.status, 409);
    assert.strictEqual(late.j.current.version, 2);
    assert.deepStrictEqual(late.j.current.items, ["dz:3", "it:55"]);
  });

  await test("shared playlist: unknown or malformed id -> 404", async () => {
    assert.strictEqual((await get("/api/playlists/zzzzzzzzzz")).status, 404);
    assert.strictEqual((await get("/api/playlists/..%2F..%2Fetc")).status, 404);
  });

  await test("assetlinks.json is served from the setting", async () => {
    const { status, j } = await get("/.well-known/assetlinks.json");
    assert.strictEqual(status, 200);
    assert.strictEqual(j[0].target.package_name, "x.y");
  });

  await test("salon page + its files are served", async () => {
    for (const p of ["/salon.html", "/css/zine.css", "/css/salon.css", "/js/salon.js", "/fonts/anton.woff2"]) {
      const r = await realFetch(URL + p);
      assert.strictEqual(r.status, 200, p);
    }
  });

  console.log(process.exitCode ? `\n${ok} OK — ÉCHEC` : `\n${ok} test(s) OK`);
  process.exit(process.exitCode || 0);
})();
