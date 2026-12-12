// test-salon-browser.js -- The Salon page in a real browser (Playwright), phone size.
// The catalogues (Deezer / iTunes / YouTube) are SIMULATED: no internet needed.
// Run:  node test-salon-browser.js        (screenshots in ./test-shots/salon-*.png)
// Checks: opening with ?t=, bad ids ignored, playing + next, saved evening,
// YouTube link pasted, "server waking up" banner, the zine "don'ts"
// (no rounded corner, no blur/glow, no white text on paper) and contrast >= 4.5.

process.env.PORT = process.env.PORT || "3998";
process.env.GN_DB = "memory"; // shared playlists in memory
const fs = require("fs");
const path = require("path");
const SHOTS = path.join(__dirname, "test-shots");
fs.mkdirSync(SHOTS, { recursive: true });

// ----- a short WAV tone, served as the "preview" -----
function wav(seconds, freq) {
  const rate = 8000, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 9000 * (0.5 + 0.5 * Math.sin(i / 700))), 44 + i * 2);
  return buf;
}
const TONE = wav(4, 330);
const NAMES = [["Kiltir", "Danyèl Waro"], ["Mi aim a ou", "Ousanousava"], ["Dernière danse", "Indila"], ["Bad Guy", "Billie Eilish"],
  ["Djadja", "Aya Nakamura"], ["Tourner dans le vide", "Indila"], ["Blinding Lights", "The Weeknd"], ["Formidable", "Stromae"]];
const dzTrack = (id) => {
  const [title, artist] = NAMES[id % NAMES.length];
  return { id, title, artist: { name: artist }, link: "https://www.deezer.com/track/" + id, explicit_lyrics: false,
    preview: id === 404404 ? "" : "https://cdnt-preview.dzcdn.net/api/1/1/a/b/c/0/" + id + ".mp3",
    album: { cover_medium: "https://e-cdns-images.dzcdn.net/images/cover/" + id + "/250x250.jpg", cover_small: "https://e-cdns-images.dzcdn.net/images/cover/" + id + "/56x56.jpg" } };
};
let deezerDown = false;
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  url = String(url);
  if (url.startsWith("http://localhost")) return realFetch(url, opts);
  if (deezerDown && url.includes("deezer")) throw new Error("down");
  let m;
  if ((m = url.match(/api\.deezer\.com\/track\/(\d+)/))) {
    if (m[1] === "999") return new Response(JSON.stringify({ error: { type: "DataException", message: "no data", code: 800 } }));
    return new Response(JSON.stringify(dzTrack(+m[1])));
  }
  if (url.includes("itunes.apple.com/lookup")) {
    const id = +(url.match(/id=(\d+)/) || [])[1];
    return new Response(JSON.stringify({ results: [{ trackId: id, trackName: "Ti Fleur Fanée", artistName: "Maxime Laope",
      previewUrl: "https://audio-ssl.itunes.apple.com/x/" + id + ".m4a", artworkUrl100: "https://is1-ssl.mzstatic.com/a/100x100bb.jpg", trackViewUrl: "https://music.apple.com/x/" + id }] }));
  }
  if (url.includes("youtube.com/oembed")) {
    const id = decodeURIComponent(url).match(/v=([A-Za-z0-9_-]{11})/)[1];
    return new Response(JSON.stringify({ title: "Clip " + id.slice(0, 4), author_name: "Chaîne Test", thumbnail_url: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" }));
  }
  if (url.includes("api.deezer.com/search")) return new Response(JSON.stringify({ data: [dzTrack(11), dzTrack(12), dzTrack(13)] }));
  if (url.includes("api.deezer.com/chart")) return new Response(JSON.stringify({ data: [1, 2, 3, 4, 5, 6].map((i) => dzTrack(100 + i)) }));
  if (url.includes("dzcdn.net") || url.includes("itunes.apple.com/x/")) {
    return new Response(TONE, { headers: { "content-type": "audio/wav", "content-length": String(TONE.length) } });
  }
  throw new Error("blocked in test: " + url);
};

require("./server.js");
const { chromium } = require("playwright");
const BASE = "http://localhost:" + process.env.PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; const fails = [];
function ok(name, cond, extra) { if (cond) { pass++; console.log("  ok  " + name); } else { fails.push(name); console.log("  ÉCHEC " + name + (extra ? " -> " + extra : "")); } }

// covers: a flat coloured square (the real ones come from Deezer's CDN)
const COLORS = ["#ff5a3c", "#151515", "#e8ff3a", "#0b7a32", "#55524a", "#c4161c"];
function coverSvg(n) {
  const c = COLORS[n % COLORS.length], ink = c === "#151515" || c === "#55524a" || c === "#0b7a32" || c === "#c4161c" ? "#f2efe6" : "#151515";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="250"><rect width="250" height="250" fill="${c}"/>
    <text x="125" y="160" font-size="120" text-anchor="middle" font-family="sans-serif" fill="${ink}">${n % 10}</text></svg>`;
}

// The zine "don'ts" + contrast, measured on the page.
async function zineAudit(page) {
  return page.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0.9)) return c; } return [242, 239, 230]; };
    const out = { contrast: [], rounded: [], blur: [], whiteOnPaper: [] };
    document.querySelectorAll("body *").forEach((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || !r.height || cs.visibility === "hidden" || el.closest("[hidden]") || el.tagName === "IFRAME") return;
      if (["SCRIPT", "STYLE"].includes(el.tagName)) return;
      if (parseFloat(cs.borderTopLeftRadius) > 0 || parseFloat(cs.borderBottomRightRadius) > 0) out.rounded.push(el.className || el.tagName);
      const sh = cs.boxShadow + " " + cs.textShadow;
      // a blurred shadow has a 3rd length > 0 ("4px 4px 0px" is fine)
      (sh.match(/-?\d+(\.\d+)?px -?\d+(\.\d+)?px \d+(\.\d+)?px/g) || []).forEach((s) => { if (parseFloat(s.split(" ")[2]) > 0) out.blur.push((el.className || el.tagName) + ": " + s); });
      if (cs.filter !== "none" || /linear-gradient|conic-gradient/.test(cs.backgroundImage)) out.blur.push((el.className || el.tagName) + ": filter/gradient");
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
      if (!own) return;
      const fg = rgb(cs.color), bg = bgOf(el);
      const a = lum(fg), b = lum(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) out.contrast.push(own.slice(0, 30) + " " + ratio.toFixed(2));
      const onPaper = Math.abs(bg[0] - 242) < 4 && Math.abs(bg[1] - 239) < 4;
      if (onPaper && fg[0] > 240 && fg[1] > 240 && fg[2] > 240) out.whiteOnPaper.push(own.slice(0, 30));
    });
    return out;
  });
}
async function audit(label, page) {
  const a = await zineAudit(page);
  if (!/ theme$/.test(label)) ok(label + ": no rounded corner", !a.rounded.length, a.rounded.slice(0, 3).join(" | ")); // themes may round corners
  ok(label + ": no blur / glow / gradient", !a.blur.length, a.blur.slice(0, 3).join(" | "));
  ok(label + ": no white text on paper", !a.whiteOnPaper.length, a.whiteOnPaper.join(" | "));
  ok(label + ": contrast >= 4.5", !a.contrast.length, a.contrast.slice(0, 4).join(" | "));
}

(async () => {
  await wait(300);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctx.route(/dzcdn\.net\/images|mzstatic\.com/, (route) => {
    const n = +((route.request().url().match(/cover\/(\d+)/) || [])[1] || 7);
    route.fulfill({ contentType: "image/svg+xml", body: coverSvg(n) });
  });
  // YouTube is not reachable here: the official API script is replaced by a tiny stand-in
  // YouTube is not reachable here: the official API script is replaced by a stand-in
  // that behaves like it (ready, playing, ended after 1.5 s).
  const FAKE_YT = `window.__ytLog=[];window.YT={Player:function(id,o){var self=this,el=document.getElementById(id);var f=document.createElement('iframe');
    f.src='about:blank';f.title='yt';f.dataset.host=o.host;f.dataset.video=o.videoId||'';el.replaceWith(f);var st=-1,t0=0,dur=1.5,timer=null;
    function set(s){st=s;o.events&&o.events.onStateChange&&o.events.onStateChange({data:s});}
    function start(){clearTimeout(timer);t0=Date.now();set(1);timer=setTimeout(function(){set(0);},dur*1000);}
    self.loadVideoById=function(v){f.dataset.video=v;window.__ytLog.push(v);start();};
    self.playVideo=function(){start();};self.pauseVideo=function(){clearTimeout(timer);if(st===1)set(2);};
    self.getCurrentTime=function(){return st===1?(Date.now()-t0)/1000:0;};self.getDuration=function(){return dur;};self.seekTo=function(){};
    self.destroy=function(){clearTimeout(timer);f.remove();};
    setTimeout(function(){o.events&&o.events.onReady&&o.events.onReady({target:self});if(o.videoId)start();},30);}};
    setTimeout(function(){window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady();},10);`;
  await ctx.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_YT }));
  await ctx.route(/i\.ytimg\.com/, (route) => route.fulfill({ contentType: "image/svg+xml", body: coverSvg(2) }));
  await ctx.route(/youtube\.com\/results/, (route) => route.fulfill({ contentType: "text/html", body: "<p>YouTube</p>" }));
  await ctx.route(/youtube-nocookie\.com|widget\.deezer\.com/, (route) => route.fulfill({ contentType: "text/html", body: "<body style='background:#151515'></body>" }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. opening from a Kietkoutsa link: valid ids + duplicates + garbage + unknown id
  await page.goto(BASE + "/salon.html?t=dz:3,dz:4,dz:3,it:77,<script>,dz:999,dz:5,dz:6,dz:7");
  await page.waitForSelector(".s-track", { timeout: 15000 });
  await wait(500);
  const n = await page.$$eval(".s-track", (x) => x.length);
  ok("?t= rebuilds the playlist (6 valid, duplicate + garbage + unknown dropped)", n === 6, "rows=" + n);
  ok("first song shown in the 'now' card", (await page.textContent(".s-now-t")).trim().length > 0);
  await wait(3000); // let the toast fade
  await page.screenshot({ path: path.join(SHOTS, "salon-1-arrivee.png") });
  await page.screenshot({ path: path.join(SHOTS, "salon-1-arrivee-page.png"), fullPage: true });
  await audit("main screen", page);

  // 2. play, then next
  await page.click("#s-play");
  await wait(900);
  ok("excerpt is playing", await page.evaluate(() => !window.__salon.audio.paused && window.__salon.S.idx === 0));
  ok("play button turns into Pause", (await page.textContent("#s-play")).includes("Pause"));
  await page.screenshot({ path: path.join(SHOTS, "salon-2-lecture.png") });
  await page.click("#s-next");
  await wait(600);
  ok("next song", await page.evaluate(() => window.__salon.S.idx === 1));
  ok("current row highlighted", (await page.$$(".s-track.z-hl")).length === 1);

  // 3. the evening becomes a playlist on this device
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("salon_listes_v1") || "[]"));
  ok("evening saved as a playlist 'Soirée du …'", saved.length === 1 && saved[0].items.length === 6 && saved[0].name.startsWith("Soirée du"));
  await page.click('[data-src="lists"]');
  await wait(200);
  ok("'Mes playlists' lists it", (await page.$$(".s-eve")).length === 1);

  // 3b. full track: the official Deezer player (light theme), the excerpt stops
  await page.click('[data-src="evening"]');
  await page.click("#s-play"); await wait(500);
  await page.click("#s-full-btn"); await wait(400);
  const dzSrc = await page.getAttribute("#s-full iframe", "src");
  ok("'Morceau entier' shows Deezer's light widget for the right track", /^https:\/\/widget\.deezer\.com\/widget\/light\/track\/\d+$/.test(dzSrc || ""), dzSrc);
  ok("excerpt paused while the Deezer player is open", await page.evaluate(() => window.__salon.audio.paused));
  ok("explains the 30 s limit", (await page.textContent("#s-full")).includes("30 s"));
  await page.screenshot({ path: path.join(SHOTS, "salon-3-deezer.png") });
  await page.click("#s-play"); await wait(400);
  ok("playing the excerpt again closes the Deezer player", !(await page.$("#s-full iframe")));

  // 3c. search
  await page.fill("#s-q", "stromae");
  await page.press("#s-q", "Enter");
  await page.waitForFunction(() => window.__salon.S.source === "search" && document.querySelectorAll(".s-track").length === 3, null, { timeout: 8000 });
  ok("search shows results", true);

  // 3d. Clip without a YouTube key: opens a YouTube search in a new tab
  const [popup] = await Promise.all([ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null), page.click('[data-clip="0"]')]);
  ok("'Clip' without key opens a YouTube search", !!popup && /youtube\.com\/results\?search_query=/.test(popup.url()), popup && popup.url());
  if (popup) await popup.close();

  // 3e. Regarder: paste YouTube links
  await page.click("#tab-btn-watch");
  const ids = await page.evaluate(() => ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", "https://youtu.be/dQw4w9WgXcQ?si=x", "youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/short", "javascript:alert(1)"]
    .map(window.__salon.youtubeId));
  ok("YouTube id extracted from every format, bad ones refused", JSON.stringify(ids) === JSON.stringify(["dQw4w9WgXcQ", "dQw4w9WgXcQ", "dQw4w9WgXcQ", "dQw4w9WgXcQ", "dQw4w9WgXcQ", null, null, null]), JSON.stringify(ids));
  await page.click("#tab-btn-listen"); await page.click("#s-play"); await wait(400); await page.click("#tab-btn-watch");
  await page.fill("#s-yt-url", "https://youtu.be/dQw4w9WgXcQ");
  await page.click("#s-yt button[type=submit]");
  await page.waitForSelector("#s-video iframe", { timeout: 5000 });
  await wait(300);
  const v = await page.$eval("#s-video iframe", (f) => ({ id: f.dataset.video, host: f.dataset.host }));
  ok("official player, no-cookie host, right video", v.id === "dQw4w9WgXcQ" && v.host === "https://www.youtube-nocookie.com", JSON.stringify(v));
  ok("the video pauses the excerpt", await page.evaluate(() => window.__salon.audio.paused));
  await page.fill("#s-yt-url", "https://pas-youtube.com/x");
  await page.click("#s-yt button[type=submit]"); await wait(200);
  ok("a non-YouTube link is refused", (await page.textContent("#s-toast")).includes("non reconnu"));
  await wait(2900);
  await page.screenshot({ path: path.join(SHOTS, "salon-4-regarder.png") });
  await audit("watch screen", page);
  await page.click("#tab-btn-listen");

  // 3f. the server sleeps (Render): banner, then automatic retry
  const p3 = await ctx.newPage();
  let asleep = 2;
  await p3.route("**/api/music/charts", (route) => { if (asleep-- > 0) return route.fulfill({ status: 503, body: "" }); return route.continue(); });
  await p3.goto(BASE + "/salon.html");
  await p3.waitForSelector("#s-wake:not([hidden])", { timeout: 5000 });
  await p3.screenshot({ path: path.join(SHOTS, "salon-5-reveil.png") });
  ok("'Le Salon se réveille…' shown while the server sleeps", true);
  await p3.waitForSelector(".s-track", { timeout: 20000 });
  ok("retried on its own, banner gone", await p3.$eval("#s-wake", (x) => x.hidden));
  await audit("wake banner", p3);
  await p3.close();

  // 6. MY PLAYLISTS: new list, add a song (+) and a video (Regarder), play through
  await page.click('[data-src="trends"]');
  await page.waitForFunction(() => window.__salon.S.source === "trends" && document.querySelectorAll(".s-track").length === 6);
  await page.click('[data-add="2"]');
  await page.waitForSelector("#s-sheet:not([hidden])");
  await page.fill("#s-newlist-name", "Road trip");
  await page.screenshot({ path: path.join(SHOTS, "salon-8-ajouter.png") });
  await page.click("#s-newlist-form button[type=submit]");
  await wait(200);
  let lists = await page.evaluate(() => window.__salon.loadLists());
  const road = lists.find((l) => l.name === "Road trip");
  ok("'+' -> new playlist 'Road trip' with the song", !!road && road.items.length === 1 && /^dz:/.test(road.items[0]));
  await page.click("#tab-btn-watch");
  await page.fill("#s-yt-url", "https://youtu.be/aBcDeFgHiJk");
  await page.click("#s-yt button[type=submit]");
  await page.waitForSelector('[data-add="watch"]'); await wait(300);
  await page.click('[data-add="watch"]');
  await page.click(`[data-addto="${road.id}"]`); await wait(300);
  lists = await page.evaluate(() => window.__salon.loadLists());
  ok("video from 'Regarder' added to the same playlist", lists.find((l) => l.id === road.id).items[1] === "yt:aBcDeFgHiJk");
  await page.click("#tab-btn-listen");
  await page.click('[data-src="lists"]');
  await page.click(`[data-open="${road.id}"]`);
  await page.waitForFunction(() => window.__salon.S.source === "list" && window.__salon.S.list.length === 2);
  ok("playlist shows a song + a VIDEO row", (await page.textContent("#s-list")).includes("VIDÉO") && (await page.textContent("#s-list")).includes("Clip aBcD"));
  await wait(2900);
  await page.screenshot({ path: path.join(SHOTS, "salon-9-playlist.png") });
  await audit("playlist screen", page);
  // play all: song (4 s tone) -> then the video by itself -> then stops
  await page.click("[data-playall]");
  await wait(800);
  ok("plays the song first", await page.evaluate(() => !window.__salon.audio.paused && window.__salon.S.idx === 0));
  await page.waitForFunction(() => window.__salon.S.idx === 1, null, { timeout: 9000 });
  await wait(300);
  ok("then goes on to the video by itself (official player, no-cookie)", await page.evaluate(() =>
    !document.getElementById("s-pv").hidden && window.__ytLog.includes("aBcDeFgHiJk") && window.__salon.audio.paused));
  await page.screenshot({ path: path.join(SHOTS, "salon-10-video-dans-playlist.png") });
  await wait(2000);
  ok("stops after the last item", (await page.textContent("#s-play")).includes("Regarder"));
  // edit: move the video up, rename, remove the song
  await page.click("[data-edit]");
  await page.click('[data-move="1"][data-dir="-1"]'); await wait(200);
  await page.fill("#s-rename", "Road trip 2026");
  await page.screenshot({ path: path.join(SHOTS, "salon-11-modifier.png") });
  await page.click('[data-remove="1"]'); await wait(200);
  await page.click("[data-edit-done]"); await wait(200);
  let rt = (await page.evaluate(() => window.__salon.loadLists())).find((l) => l.id === road.id);
  ok("edit: moved, removed, renamed", rt.name === "Road trip 2026" && rt.items.join() === "yt:aBcDeFgHiJk", JSON.stringify(rt));

  // 7. SHARED playlist: one link, two phones, both change it
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  await page.evaluate(() => { delete navigator.__proto__.share; });
  await page.click("[data-sharelist]");
  await page.waitForSelector("[data-share-common]");
  await page.screenshot({ path: path.join(SHOTS, "salon-12-partager.png") });
  await page.click("[data-share-common]");
  await page.waitForFunction(() => window.__salon.loadLists().some((l) => l.shared));
  await wait(300);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  ok("common link copied (?p=…&k=…)", /\/salon\.html\?p=[a-z0-9]{10}&k=[a-z0-9]{16}$/.test(link), link);
  const friendCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await friendCtx.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_YT }));
  await friendCtx.route(/dzcdn\.net\/images|i\.ytimg\.com/, (route) => route.fulfill({ contentType: "image/svg+xml", body: coverSvg(5) }));
  const friend = await friendCtx.newPage();
  await friend.goto(link);
  await friend.waitForFunction(() => window.__salon.S.source === "list" && window.__salon.S.list.length === 1, null, { timeout: 8000 });
  ok("friend opens the common playlist (key removed from the address bar)", !(await friend.evaluate(() => location.search)).includes("k="));
  // friend adds a song while I add another one: both must stay
  await friend.click('[data-src="trends"]');
  await friend.waitForFunction(() => window.__salon.S.source === "trends" && document.querySelectorAll(".s-track").length === 6);
  await page.click('[data-src="trends"]');
  await page.waitForFunction(() => window.__salon.S.source === "trends" && document.querySelectorAll(".s-track").length === 6);
  const myList = (await page.evaluate(() => window.__salon.loadLists())).find((l) => l.shared);
  const fList = (await friend.evaluate(() => window.__salon.loadLists())).find((l) => l.shared);
  await friend.click('[data-add="4"]'); await friend.click(`[data-addto="${fList.id}"]`);
  await page.click('[data-add="5"]'); await page.click(`[data-addto="${myList.id}"]`);
  await wait(1200);
  const server = await (await fetch(BASE + "/api/playlists/" + myList.shared.id)).json();
  ok("both additions kept on the server (no one erased the other)", server.items.length === 3 && server.items[0] === "yt:aBcDeFgHiJk", JSON.stringify(server.items));
  await friendCtx.close();

  // 8. the first version's "Mes soirées" are kept (turned into playlists)
  const oldCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await oldCtx.addInitScript(() => { if (!sessionStorage.done) { sessionStorage.done = 1; localStorage.setItem("salon_soirees_v1", JSON.stringify([{ ids: ["dz:3", "dz:4"], at: "2026-12-05T10:00:00Z", n: 2, label: "x" }])); } });
  const op = await oldCtx.newPage();
  await op.goto(BASE + "/salon.html");
  await wait(800);
  const migrated = await op.evaluate(() => window.__salon.loadLists());
  ok("old 'Mes soirées' become playlists", migrated.length === 1 && migrated[0].items.join() === "dz:3,dz:4" && migrated[0].name.startsWith("Soirée du"));
  await oldCtx.close();

  // 9. THEMES: pick one, it is kept on the device, every theme stays readable
  await page.click('[data-src="trends"]');
  await page.waitForFunction(() => document.querySelectorAll(".s-track").length === 6);
  for (const th of ["noel", "anniv", "whimsy"]) {
    await page.click("#s-theme");
    await page.click(`[data-theme-pick="${th}"]`);
    await page.click("#s-sheet button[data-sheet-close]");
    await wait(900);
    ok(th + ": theme applied + remembered", (await page.evaluate(() => document.documentElement.getAttribute("data-theme"))) === th
      && (await page.evaluate(() => localStorage.getItem("salon_theme"))) === th);
    await audit(th + " theme", page);
  }
  await page.click("#s-theme"); await page.click('[data-theme-pick="zine"]'); await page.click("#s-sheet button[data-sheet-close]");
  ok("back to Zine", !(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))));

  // 4. empty / broken link
  const p2 = await ctx.newPage();
  await p2.goto(BASE + "/salon.html?t=lol,123,dz:abc");
  await wait(1500);
  ok("broken link: clear message + trends instead", (await p2.textContent("#s-toast")).includes("vide ou abîmé") && (await p2.$$(".s-track")).length === 6);
  await p2.close();

  ok("no JavaScript error", !errors.length, errors.join(" | "));

  // 5. computer screen + home page link (look checked by eye on the screenshots)
  const pc = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  await pc.route(/dzcdn\.net\/images/, (route) => route.fulfill({ contentType: "image/svg+xml", body: coverSvg(3) }));
  await pc.goto(BASE + "/salon.html?t=dz:3,dz:4,dz:5");
  await pc.waitForSelector(".s-track"); await wait(3200);
  await pc.screenshot({ path: path.join(SHOTS, "salon-6-ordinateur.png") });
  await audit("computer", pc);
  await pc.goto(BASE + "/");
  await wait(800);
  ok("home page links to the Salon", !!(await pc.$('a[href="/salon.html"]')));
  await pc.screenshot({ path: path.join(SHOTS, "salon-7-accueil.png"), fullPage: true });
  await browser.close();
  console.log(fails.length ? `\n${pass} OK, ${fails.length} ÉCHEC(S) : ${fails.join(" ; ")}` : `\n${pass} test(s) OK`);
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
