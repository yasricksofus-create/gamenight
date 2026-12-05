// test-kietkoutsa-browser.js -- Full game of Kietkoutsa Reborn in real browsers
// (Playwright): 1 host screen + 3 phones + 1 late arrival + 1 phone reload.
// The music catalogue is SIMULATED (no internet needed): fetch() is replaced
// before the server starts. Run:  node test-kietkoutsa-browser.js
// Screenshots go to ./test-shots/.

process.env.PORT = process.env.PORT || "3999";
process.env.GRACE_MS = "20000";
const fs = require("fs");
const path = require("path");
const SHOTS = path.join(__dirname, "test-shots");
fs.mkdirSync(SHOTS, { recursive: true });

// ----- a tiny WAV tone, served as the "preview" through our proxy -----
function wav(seconds, freq) {
  const rate = 8000, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000 * (1 + Math.sin(i / 900)) / 2), 44 + i * 2);
  return buf;
}
const TONE = wav(20, 440);
let N = 0;
const fakeTrack = (q) => {
  const id = ++N;
  return { id, title: q + " hit " + id, preview: "https://cdnt-preview.dzcdn.net/api/1/1/a/b/c/0/" + id + ".mp3", link: "https://www.deezer.com/track/" + id,
    explicit_lyrics: id % 5 === 0, artist: { name: "Artiste " + (id % 4) }, album: { cover_medium: "https://e-cdns-images.dzcdn.net/images/cover/" + id + "/250x250.jpg" } };
};
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  url = String(url);
  if (url.startsWith("http://localhost")) return realFetch(url, opts); // our own server
  const range = opts && opts.headers && opts.headers.Range;
  if (url.includes("api.deezer.com/search")) {
    const q = decodeURIComponent((url.match(/q=([^&]*)/) || [])[1] || "x");
    return new Response(JSON.stringify({ data: [fakeTrack(q), fakeTrack(q), fakeTrack(q), fakeTrack(q)] }));
  }
  if (url.includes("api.deezer.com/chart")) return new Response(JSON.stringify({ data: [fakeTrack("Top"), fakeTrack("Top")] }));
  if (url.includes("api.deezer.com/playlist/")) { // a public playlist of 13 songs (12 kept: a multiple of 6)
    const id = (url.match(/playlist\/(\d+)/) || [])[1];
    return new Response(JSON.stringify({ title: "Playlist " + id, nb_tracks: 13, link: "https://www.deezer.com/playlist/" + id,
      tracks: { data: Array.from({ length: 13 }, () => Object.assign(fakeTrack("PL" + id), { readable: true })) } }));
  }
  if (url.includes("api.deezer.com/track/")) return new Response(JSON.stringify({ release_date: "2004-03-01" }));
  if (url.includes("dzcdn.net")) {
    // behaves like a real CDN: honours "Range" (partial download -> 206)
    const m = range && /bytes=(\d+)-(\d*)/.exec(range);
    if (m) {
      const a = +m[1], b = m[2] ? Math.min(+m[2], TONE.length - 1) : TONE.length - 1;
      return new Response(TONE.subarray(a, b + 1), { status: 206, headers: { "content-type": "audio/wav", "content-length": String(b - a + 1),
        "content-range": `bytes ${a}-${b}/${TONE.length}`, "accept-ranges": "bytes" } });
    }
    return new Response(TONE, { headers: { "content-type": "audio/wav", "content-length": String(TONE.length), "accept-ranges": "bytes" } });
  }
  throw new Error("blocked in test: " + url);
};

require("./server.js");
const K = require("./games/kietkoutsa/server.js");
K._cfg.LEAD_MS = 800;

const { chromium } = require("playwright");
const BASE = "http://localhost:" + process.env.PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Readability check: light text on a light background (or dark on dark).
// Returns a list of offending visible texts on the page.
async function badContrast(page) {
  return page.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const kb = document.getElementById("kkt-bg");
    const paper = kb && getComputedStyle(kb).display !== "none";
    // effective background: semi-transparent layers are blended over what is below
    // what is really behind the page: the paper layer, else <body>, else <html>,
    // else the browser's default WHITE (a transparent page is white, not black)
    const solid = (el) => { const c = rgb(getComputedStyle(el).backgroundColor); return c.length >= 3 && (c.length < 4 || c[3] > 0.5) ? c : null; };
    const baseBg = () => (paper && solid(kb)) || solid(document.body) || solid(document.documentElement) || [255, 255, 255];
    const bgOf = (el) => {
      const layers = [];
      for (let e = el; e && !(paper && e === document.body); e = e.parentElement) {
        if (getComputedStyle(e).backgroundImage.includes("gradient")) return null; // can't judge a gradient
        const c = rgb(getComputedStyle(e).backgroundColor);
        const al = c.length >= 4 ? c[3] : 1;
        if (c.length >= 3 && al > 0) { layers.push([c[0], c[1], c[2], al]); if (al >= 0.99) break; }
      }
      let col = layers.length && layers[layers.length - 1][3] >= 0.99 ? layers.pop().slice(0, 3) : baseBg().slice(0, 3);
      while (layers.length) { const [r, g, b, al] = layers.pop(); col = [r * al + col[0] * (1 - al), g * al + col[1] * (1 - al), b * al + col[2] * (1 - al)]; }
      return col;
    };
    const out = [];
    document.querySelectorAll("body *").forEach((el) => {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
      if (!own) return;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === "hidden" || +cs.opacity === 0 || el.closest("[hidden]")) return;
      const bg = bgOf(el); if (!bg) return;
      const a = lum(rgb(cs.color)), b = lum(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 2.2) out.push(own.slice(0, 40) + " [" + (el.className || el.tagName) + "] " + ratio.toFixed(2));
    });
    return out;
  });
}
const contrastLog = [];
async function checkContrast(label, page) {
  for (const [lb, pg] of [[label, page], [label + " (Zoe, ordinateur)", global.__pc]]) {
    if (!pg || (pg === page && lb !== label)) continue;
    if (pg === global.__pc && process.env.PC_SHOTS) await pg.screenshot({ path: path.join(SHOTS, "pc-" + label.replace(/\.png$/, "") + ".png") }).catch(() => {});
    const b = await badContrast(pg).catch(() => []);
    if (b.length) contrastLog.push(lb + ":\n  " + b.join("\n  "));
  }
}


(async () => {
  // ----- engine HTTP checks: compression, cache headers, Range on the proxy -----
  await wait(300);
  const js = await fetch(BASE + "/games/kietkoutsa/client/common.js", { headers: { "accept-encoding": "gzip" } });
  console.log("gzip:", js.headers.get("content-encoding"), "| js cache:", js.headers.get("cache-control"));
  const mp3 = await fetch(BASE + "/sounds/README.txt");
  const pv = await fetch(BASE + "/api/music/preview?u=" + encodeURIComponent("https://cdnt-preview.dzcdn.net/x.mp3"), { headers: { range: "bytes=1000-1999" } });
  console.log("proxy range:", pv.status, pv.headers.get("content-range"), (await pv.arrayBuffer()).byteLength + " bytes");
  if (pv.status !== 206 || js.headers.get("content-encoding") !== "gzip") throw new Error("engine HTTP checks failed");
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const errors = [];
  const watch = (page, who) => {
    page.on("pageerror", (e) => errors.push(who + " pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::|qrcode/i.test(m.text())) errors.push(who + " console: " + m.text()); });
  };
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await hostCtx.newPage(); watch(host, "host");
  await host.goto(BASE + "/host.html?game=kietkoutsa");
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById("room-code").textContent));
  const code = await host.textContent("#room-code");
  console.log("room", code);
  // the room's waiting screen on the TV, once the game's stylesheet is in
  await host.waitForFunction(() => { const l = document.getElementById("kkt-styles"); return l && l.sheet; }, null, { timeout: 8000 }).catch(() => {});
  await wait(300);
  await checkContrast("0-host-lobby", host);

  const phones = [];
  global.__dump = async () => { await host.screenshot({ path: path.join(SHOTS, "err-host.png") }); for (const ph of phones) await ph.p.screenshot({ path: path.join(SHOTS, "err-" + ph.name + ".png") }); };
  for (const name of ["Lea", "Tom", "Zoe"]) {
    // Zoe plays from a COMPUTER (big screen, mouse): checks the desktop layout too
    const pc = name === "Zoe";
    const ctx = await browser.newContext(pc ? { viewport: { width: 1280, height: 800 } } : { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); watch(p, name);
    await p.goto(`${BASE}/player.html?room=${code}&name=${name}`);
    await p.waitForSelector("#connected:not(.hidden)");
    phones.push({ name, p, ctx });
    if (pc) { global.__pc = p; await checkContrast("0-pc-lobby", p); }
  }
  await host.click("#start-btn");
  await host.waitForSelector("#kkt-begin");

  // phones: avatar + mode vote
  await phones[0].p.waitForSelector("[data-mode=usurp]");
  // change my avatar from inside the game (site-wide avatar creator)
  await phones[0].p.click("[data-edit-avatar]");
  await phones[0].p.click(".avc-modal [data-preset='3']");
  await phones[0].p.click(".avc-modal .avc-save");
  await phones[0].p.click("[data-mode=classic]");
  await phones[1].p.click("[data-mode=classic]");
  // host: toggle a few options
  await host.click("[data-set=bets]");
  await host.click("[data-set=theme]");
  await host.click("[data-set=roundSec][data-val='15']");
  await host.waitForSelector("#kkt-apply-vote");
  await host.click("#kkt-apply-vote");
  await wait(300);
  await host.screenshot({ path: path.join(SHOTS, "1-host-settings.png"), fullPage: true });
  await checkContrast('1-host-settings.png', host);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "1-phone-settings.png"), fullPage: true });
  await checkContrast('1-phone-settings.png', phones[0].p);
  await host.click("#kkt-begin");

  // submissions
  for (const ph of phones) {
    await ph.p.waitForSelector(".kkt-search");
    await ph.p.fill(".kkt-search", ph.name + " song");
    await ph.p.waitForSelector("[data-pick]");
    if (process.env.DBG) console.log(await ph.p.evaluate(() => { const b = document.querySelector("[data-pick='0']").getBoundingClientRect();
      const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      const wide = [...document.querySelectorAll("body *")].filter((x) => x.getBoundingClientRect().right > 392).slice(0, 6).map((x) => x.tagName + "." + x.className + ":" + Math.round(x.getBoundingClientRect().right));
      return JSON.stringify({ wide, sw: document.documentElement.scrollWidth, iw: innerWidth, vv: visualViewport.width, scale: visualViewport.scale, b: [b.x, b.y, b.width], hit: e && e.outerHTML.slice(0, 60) }); }));
    await ph.p.click("[data-pick='0']");
    await ph.p.waitForSelector("[data-note]");
    if (ph === phones[0]) {
      // slow typing with pauses longer than the save delay: the server's echo
      // must never eat letters or spaces
      const msg = "Mon son préféré de l'été ";
      await ph.p.click("[data-note]");
      for (const ch of msg) { await ph.p.keyboard.type(ch); await wait(ch === " " ? 900 : 60); }
      const got = await ph.p.inputValue("[data-note]");
      if (got !== msg) throw new Error("note typing lost characters: " + JSON.stringify(got));
      await ph.p.fill("[data-note]", "Message secret de " + ph.name);
    } else await ph.p.fill("[data-note]", "Message secret de " + ph.name);
    await ph.p.locator("[data-note]").blur();
  }
  // duplicate: Tom tries Lea's exact track -> refused (title differs per query, so test chips instead)
  await phones[1].p.click("[data-q='@charts']");
  await wait(400);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "2-phone-submit.png"), fullPage: true });
  await checkContrast('2-phone-submit.png', phones[0].p);
  // the same picker on a computer: search on the left, "Mes morceaux" on the right
  { const vp = phones[1].p.viewportSize(); await phones[1].p.setViewportSize({ width: 1280, height: 800 }); await wait(250);
    const cols = await phones[1].p.evaluate(() => { const f = document.querySelector(".kkt-pick-find"), m = document.querySelector(".kkt-pick-mine"); return f && m ? [f.getBoundingClientRect().left, m.getBoundingClientRect().left, f.getBoundingClientRect().width] : null; });
    if (!cols || !(cols[1] > cols[0] + cols[2] - 1) || cols[2] < 600) throw new Error("picker should be two columns on a computer: " + JSON.stringify(cols));
    await phones[1].p.screenshot({ path: path.join(SHOTS, "2-pc-submit.png") });
    await checkContrast("2-pc-submit", phones[1].p);
  await checkContrast('2-pc-submit.png', phones[1].p);
    await phones[1].p.setViewportSize(vp); }
  await host.waitForFunction(() => { const b = document.getElementById("kkt-start"); return b && !b.disabled; });
  await host.screenshot({ path: path.join(SHOTS, "2-host-submit.png") });
  await checkContrast('2-host-submit.png', host);
  await host.click("#kkt-start");

  // round 1
  await host.waitForSelector("#kkt-p-players");
  await wait(1500);
  const audioOk = await host.evaluate(() => kktAudio.playing);
  console.log("host audio playing:", audioOk);
  // late arrival
  const lateCtx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true });
  const late = await lateCtx.newPage(); watch(late, "Late");
  await late.goto(`${BASE}/player.html?room=${code}&name=Max`);
  await late.waitForSelector("#game-root:not(.hidden) #kkt-vp", { timeout: 8000 });
  console.log("late player joined mid-game: OK");
  // reload the HOST mid-round: the music must resume at the right second
  await wait(2500);
  await host.reload();
  await host.waitForSelector("#kkt-p-players", { timeout: 10000 });
  await wait(2500);
  const st = await host.evaluate(() => ({ playing: kktAudio.playing, time: kktAudio.time }));
  console.log("host reload mid-round -> playing:", st.playing, "| resumed at", st.time.toFixed(1) + "s");
  if (!st.playing || st.time < 3) throw new Error("music did not resume at the right second");
  // reload one phone mid-round (reconnection)
  await phones[2].p.reload();
  await phones[2].p.waitForSelector("#kkt-vp .kkt-vb", { timeout: 8000 });
  console.log("phone reload mid-round: OK");
  // PAUSE (space bar on the host): sound stops, countdowns freeze, phones see it
  await host.keyboard.press(" ");
  await host.waitForSelector(".gn-pause-host:not([hidden])", { timeout: 4000 }); // engine pause (any game)
  await host.waitForFunction(() => window.kktPausedAt > 0, null, { timeout: 4000 }); // the game froze its clock
  await phones[0].p.waitForSelector("#gn-pause", { timeout: 4000 });
  await wait(500); // let the screen draw the frozen time once (it refreshes 4 times a second)
  const c1 = await host.textContent("[data-countdown]");
  await wait(1600);
  const c2 = await host.textContent("[data-countdown]");
  const pausedPlaying = await host.evaluate(() => kktAudio.playing);
  if (c1 !== c2 || pausedPlaying) throw new Error("pause did not freeze the round (" + c1 + " -> " + c2 + ", playing " + pausedPlaying + ")");
  await host.click(".gn-pause-host button");
  await wait(1500);
  const resumed = await host.evaluate(() => kktAudio.playing);
  console.log("pause / resume:", c1 === c2 && resumed ? "OK" : "FAIL");
  if (!resumed) throw new Error("music did not come back after the pause");
  // UNVOTE: tap my choice twice -> no choice any more
  const p0 = phones[0].p;
  await p0.waitForSelector("#kkt-vp [data-vote]:not([disabled])");
  await p0.click("#kkt-vp [data-vote]:not([disabled]) >> nth=0");
  await p0.waitForSelector("#kkt-vp .kkt-vb.on");
  await p0.click("#kkt-vp .kkt-vb.on");
  await p0.waitForFunction(() => !document.querySelector("#kkt-vp .kkt-vb.on"), null, { timeout: 4000 });
  console.log("unvote: OK");
  // everybody votes (+ a bet + a reaction)
  for (const ph of phones.concat([{ name: "Max", p: late }])) {
    await ph.p.waitForSelector("#kkt-vp [data-vote]:not([disabled])");
    await ph.p.click("#kkt-vp [data-vote]:not([disabled]) >> nth=0");
    await wait(150);
    if (await ph.p.$("[data-bet='2']:not([disabled])")) await ph.p.click("[data-bet='2']");
  }
  await phones[0].p.click(".gn-rx-bar button >> nth=0");
  await wait(400);
  await host.screenshot({ path: path.join(SHOTS, "3-host-playing.png") });
  await checkContrast('3-host-playing.png', host);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "3-phone-playing.png"), fullPage: true });
  await checkContrast('3-phone-playing.png', phones[0].p);

  // reveal (early end ~5s after the last vote)
  await host.waitForSelector("#kkt-arrows", { timeout: 15000 });
  await wait(600);
  await phones[1].p.screenshot({ path: path.join(SHOTS, "4-phone-reveal-wait.png") });
  await checkContrast('4-phone-reveal-wait.png', phones[1].p);
  await wait(4200);
  await host.screenshot({ path: path.join(SHOTS, "4-host-reveal.png"), fullPage: true });
  await checkContrast('4-host-reveal.png', host);
  await phones[1].p.waitForSelector("#kkt-lb .kkt-le", { timeout: 6000 });
  if (await phones[1].p.$("[data-rate='1']")) await phones[1].p.click("[data-rate='1']");
  await wait(300);
  await phones[1].p.screenshot({ path: path.join(SHOTS, "4-phone-reveal.png"), fullPage: true });
  await checkContrast('4-phone-reveal.png', phones[1].p);

  // remaining rounds: skip quickly with the cheat, then next
  for (let i = 0; i < 6; i++) {
    const ph = await host.evaluate(() => document.querySelector("#kkt-next") ? "reveal" : document.querySelector("#kkt-p-players") ? "playing" : "other");
    if (ph === "reveal") { await host.click("#kkt-next"); await wait(500); continue; }
    if (ph === "playing") {
      await host.click("#kkt-drawer-btn");
      await host.click("[data-cheat='skip-track']");
      await wait(400);
      continue;
    }
    break;
  }
  await host.waitForSelector(".kkt-slide", { timeout: 8000 });
  await host.screenshot({ path: path.join(SHOTS, "5-host-wrapped.png") });
  await checkContrast('5-host-wrapped.png', host);
  await host.click("#kkt-w-skip");
  await wait(300);
  if (!(await host.$("#kkt-podium"))) throw new Error("no podium button");
  await host.click("[data-tab='hist']");
  await host.waitForSelector(".kkt-hist .kkt-card");
  await host.click("[data-tab='score']");
  console.log("end screen: podium + round history OK");
  // "Ouvrir dans le Salon": same link (play order) on the host screen and the phones
  const salonHost = await host.getAttribute('a[href^="/salon.html?t="]', "href");
  const salonPhone = await phones[0].p.getAttribute('a[href^="/salon.html?t="]', "href").catch(() => null);
  if (!/^\/salon\.html\?t=(dz|it):\d+(,(dz|it):\d+)*$/.test(salonHost || "") || salonHost !== salonPhone) throw new Error("Salon link: " + salonHost + " / " + salonPhone);
  console.log("end screen: 'Ouvrir dans le Salon' OK (" + salonHost + ")");
  await host.screenshot({ path: path.join(SHOTS, "6-host-ended.png"), fullPage: true });
  await checkContrast('6-host-ended.png', host);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "6-phone-ended.png"), fullPage: true });
  await checkContrast('6-phone-ended.png', phones[0].p);
  await host.click("#kkt-tourney");
  await host.waitForSelector("#kkt-begin");
  console.log("tournament replay: OK");

  // ===== Scenario 2: Mashup + Blind + the host plays through the secret panel =====
  const all = phones.concat([{ name: "Max", p: late }]);
  await host.click("[data-set=hostPlays]");
  await host.click("[data-mode=mashup]");
  await host.click("[data-set=blind]");
  await wait(300);
  await host.click("#kkt-begin");
  await host.waitForSelector("#kkt-secret-btn:not([hidden])");
  await host.click("#kkt-secret-btn");
  await host.fill("#kkt-secret .kkt-search", "host song");
  await host.waitForSelector("#kkt-secret [data-pick]");
  await host.click("#kkt-secret [data-pick='0']");
  await wait(300);
  await host.screenshot({ path: path.join(SHOTS, "7-host-secret-submit.png") });
  await checkContrast('7-host-secret-submit.png', host);
  await host.click("#kkt-secret-close");
  for (const ph of all) {
    await ph.p.waitForSelector(".kkt-search");
    await ph.p.fill(".kkt-search", ph.name + " two");
    await ph.p.waitForSelector("[data-pick]");
    await ph.p.click("[data-pick='1']");
  }
  await host.waitForFunction(() => { const b = document.getElementById("kkt-start"); return b && !b.disabled; });
  await host.click("#kkt-start");
  await host.waitForSelector("[data-seg='1']");
  await wait(1200);
  await host.screenshot({ path: path.join(SHOTS, "8-host-mashup-blind.png") });
  await checkContrast('8-host-mashup-blind.png', host);
  await host.click("#kkt-secret-btn");
  await host.waitForSelector("#kkt-secret [data-vote][data-part='1']");
  await host.click("#kkt-secret [data-vote][data-part='0'] >> nth=0");
  await wait(200);
  await host.screenshot({ path: path.join(SHOTS, "8-host-secret-vote.png") });
  await checkContrast('8-host-secret-vote.png', host);
  await wait(1200);
  const secretOpen = await host.evaluate(() => document.getElementById("kkt-secret").classList.contains("open"));
  if (!secretOpen) throw new Error("the secret panel must stay open after a vote (other options remain)");
  await host.click("#kkt-secret-close");
  const guessBox = await phones[0].p.$("#kkt-g-title");
  if (guessBox) { await phones[0].p.fill("#kkt-g-title", "abc"); await phones[0].p.click("#kkt-g-send"); }
  await phones[0].p.screenshot({ path: path.join(SHOTS, "8-phone-mashup.png"), fullPage: true });
  await checkContrast('8-phone-mashup.png', phones[0].p);
  for (let i = 0; i < 8; i++) {
    const ph = await host.evaluate(() => document.querySelector("#kkt-next") ? "reveal" : document.querySelector("#kkt-p-players") ? "playing" : "other");
    if (ph === "reveal") { await host.click("#kkt-next"); await wait(500); continue; }
    if (ph === "playing") { await host.click("#kkt-drawer-btn"); await host.click("[data-cheat='skip-track']"); await wait(400); continue; }
    break;
  }
  await host.waitForSelector(".kkt-slide", { timeout: 8000 });
  console.log("scenario 2 (mashup + blind + host plays): OK");

  // ===== Scenario 3: Playlist mode (new room, everyone pastes a Deezer playlist) =====
  await host.goto(BASE + "/host.html?game=kietkoutsa");
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById("room-code").textContent));
  const code3 = await host.textContent("#room-code");
  for (const ph of phones) { await ph.p.goto(`${BASE}/player.html?room=${code3}&name=${ph.name}`); await ph.p.waitForSelector("#connected:not(.hidden)"); }
  await host.click("#start-btn");
  await host.waitForSelector("[data-mode=playlist]");
  await host.click("[data-mode=playlist]");
  await host.click("[data-set=plSongSec][data-val='8']");
  await host.click("[data-set=plDecideSec][data-val='15']");
  if (await host.$("[data-set=hostPlays][data-val='1']")) await host.click("[data-set=hostPlays][data-val='1']"); // the host plays too
  await wait(300);
  await host.click("#kkt-begin");
  // the host sends a playlist from the secret panel
  await host.click("#kkt-secret-btn");
  await host.waitForSelector("#kkt-secret .kkt-pl-url");
  await host.fill("#kkt-secret .kkt-pl-url", "https://www.deezer.com/fr/playlist/499");
  await host.click("#kkt-secret .kkt-pl-load");
  await host.waitForFunction(() => /sons gardés/.test(document.getElementById("kkt-secret").innerText));
  await host.click("#kkt-secret-close");
  for (const [i, ph] of phones.entries()) {
    await ph.p.waitForSelector(".kkt-pl-url");
    await ph.p.fill(".kkt-pl-url", "https://www.deezer.com/fr/playlist/" + (500 + i));
    await ph.p.click(".kkt-pl-load");
  }
  await phones[2].p.waitForFunction(() => /sons gardés/.test(document.body.innerText));
  await phones[2].p.screenshot({ path: path.join(SHOTS, "9-pc-playlist-submit.png") });
  await checkContrast("9-pc-playlist-submit", phones[2].p);
  // the Spotify tutorial ("Ponder"-like scenes) opens, steps can be clicked
  await phones[0].p.click(".kkt-pl-tuto");
  await phones[0].p.click("[data-pdtab='pc']");   // a touch phone opens on the phone tab
  await phones[0].p.waitForSelector(".kkt-ponder .pd-win");
  await phones[0].p.click("[data-pd='2']");
  await phones[0].p.waitForSelector(".kkt-ponder .pd-chip");
  await wait(1500);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "9-phone-spotify-tuto.png") });
  await checkContrast("9-phone-spotify-tuto", phones[0].p);
  await phones[0].p.click("[data-pdtab='phone']");
  await phones[0].p.waitForSelector(".kkt-ponder .pd-phone");
  await phones[0].p.click("[data-pd='1']");
  await wait(2800);
  await phones[0].p.screenshot({ path: path.join(SHOTS, "9-phone-spotify-tuto-phone.png") });
  await checkContrast("9-phone-spotify-tuto-phone", phones[0].p);
  await phones[0].p.click(".kkt-ponder [data-close]");
  // the rules of the mode, as an animated tutorial too
  await phones[1].p.click(".kkt-pl-rules");
  await phones[1].p.waitForSelector(".kkt-ponder .pd-avs");
  await phones[1].p.click("[data-pd='2']");
  await wait(1600);
  await phones[1].p.screenshot({ path: path.join(SHOTS, "9-phone-playlist-rules.png") });
  await checkContrast("9-phone-playlist-rules", phones[1].p);
  await phones[1].p.click(".kkt-ponder [data-close]");
  await host.waitForFunction(() => { const b = document.getElementById("kkt-start"); return b && !b.disabled; });
  await host.click("#kkt-start");
  await host.waitForSelector(".kkt-plrow [data-pls='5']");
  await phones[0].p.waitForSelector(".kkt-plrow");
  await wait(1200);
  await host.screenshot({ path: path.join(SHOTS, "9-host-playlist.png") });
  await checkContrast("9-host-playlist", host);
  // after song 1 (8 s), every non-owner phone gets the decision panel
  const guessers = [];
  for (const ph of phones) {
    const own = await ph.p.waitForFunction(() => document.querySelector("[data-plpass]") ? "g" : /C'est TA playlist/.test(document.body.innerText) ? "o" : null, null, { timeout: 15000 });
    if ((await own.jsonValue()) === "g") guessers.push(ph);
  }
  if (guessers.length < 2) throw new Error("decision panel missing (" + guessers.length + " guessers)");
  // the host plays: its secret panel shows the playlist choices, never the classic vote
  await host.click("#kkt-secret-btn");
  const hostRole = await (await host.waitForFunction(() => document.querySelector("#kkt-secret [data-plpass]") ? "g"
    : /C'est TA playlist/.test(document.getElementById("kkt-secret").innerText) ? "o" : null, null, { timeout: 8000 })).jsonValue();
  if (await host.$("#kkt-secret [data-vote]")) throw new Error("classic vote shown in playlist mode");
  await host.screenshot({ path: path.join(SHOTS, "9-host-secret-playlist.png") });
  if (hostRole === "g") await host.click("#kkt-secret [data-plpass]");
  await host.click("#kkt-secret-close");
  await guessers[0].p.screenshot({ path: path.join(SHOTS, "9-phone-playlist.png"), fullPage: true });
  await checkContrast("9-phone-playlist", guessers[0].p);
  // a wrong title costs a try; the others pass -> the next song starts at once
  await guessers[0].p.fill("#kkt-plt", "pas un titre");
  await guessers[0].p.click("[data-pltitle]");
  await guessers[0].p.waitForFunction(() => /Ce n.est pas le titre/.test(document.body.innerText) && /Essais ●○/.test(document.body.innerText), null, { timeout: 5000 })
    .catch(async (e) => { console.log("GUESSER SEES:", (await guessers[0].p.innerText("body")).slice(0, 600)); throw e; });
  for (const g of guessers.slice(1)) await g.p.click("[data-plpass]");
  await host.waitForFunction(() => /Son 2/.test((document.querySelector("[data-pl-st]") || {}).textContent || ""), null, { timeout: 4000 });
  // song 1 is now revealed (title + artist) on the screen and on the phones
  await host.waitForSelector("#kkt-pls-0 .kkt-plshown", { timeout: 3000 });
  await guessers[0].p.waitForSelector("#kkt-pls-0 .kkt-plshown", { timeout: 3000 });
  if (await host.$("#kkt-pls-1 .kkt-plshown")) throw new Error("song 2 revealed too early");
  await wait(300);
  await host.screenshot({ path: path.join(SHOTS, "9-host-playlist-song-revealed.png") });
  await checkContrast("9-host-playlist-song-revealed", host);
  await host.click("#kkt-drawer-btn"); await host.click("[data-cheat='skip-track']");
  await host.waitForSelector("#kkt-owner-box.show .kkt-plreveal .kkt-pltable", { timeout: 6000 });
  await wait(400);
  await host.screenshot({ path: path.join(SHOTS, "9-host-playlist-reveal.png"), fullPage: true });
  await checkContrast("9-host-playlist-reveal", host);
  await guessers[0].p.waitForSelector(".kkt-plreveal", { timeout: 8000 });
  console.log("scenario 3 (playlist mode): OK");

  console.log(contrastLog.length ? "CONTRAST:\n" + contrastLog.join("\n") : "contrast OK");
  if (contrastLog.length) errors.push("unreadable text (light on light / dark on dark), see CONTRAST above");
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no page errors");
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => { console.error(String(e).slice(0, 400)); try { await global.__dump(); } catch (x) {} process.exit(1); });
