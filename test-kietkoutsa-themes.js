// test-kietkoutsa-themes.js -- Kietkoutsa's LOOKS (the site's themes) and the
// birthday song, in real browsers (Playwright): 1 host screen + 2 phones.
// (Setup copied from test-kietkoutsa-browser.js.)
// The music catalogue is SIMULATED (no internet needed): fetch() is replaced
// before the server starts. Run:  node test-kietkoutsa-browser.js
// Screenshots go to ./test-shots/.

process.env.PORT = process.env.PORT || "3995";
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
  await wait(300);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const errors = [];
  const watch = (page, who) => { page.on("pageerror", (e) => errors.push(who + " pageerror: " + e.message)); };
  let ok = 0; const fails = [];
  const check = (name, cond, extra) => { if (cond) { ok++; console.log("  ok  " + name); } else { fails.push(name); console.log("  ÉCHEC " + name + (extra ? " -> " + extra : "")); } };
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await hostCtx.newPage(); watch(host, "host");
  await host.goto(BASE + "/host.html?game=kietkoutsa");
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById("room-code").textContent));
  const code = await host.textContent("#room-code");
  const phones = [];
  for (const name of ["Lea", "Tom"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); watch(p, name);
    await p.goto(`${BASE}/player.html?room=${code}&name=${name}`);
    await p.waitForSelector("#connected:not(.hidden)");
    phones.push({ name, p });
  }
  await host.click("#start-btn");
  await host.waitForSelector("#kkt-begin");
  await phones[0].p.waitForSelector("[data-mode=classic]");
  const theme = (pg) => pg.evaluate(() => document.documentElement.getAttribute("data-theme"));
  for (const da of ["noel", "anniv", "whimsy"]) {
    await host.click(`[data-set=da][data-val='${da}']`);
    await host.waitForFunction((d) => document.documentElement.getAttribute("data-theme") === d, da, { timeout: 6000 });
    await phones[0].p.waitForFunction((d) => document.documentElement.getAttribute("data-theme") === d, da, { timeout: 6000 });
    await wait(1200); // fonts + scenery
    check(da + ": host screen and phones switch together", (await theme(host)) === da && (await theme(phones[1].p)) === da);
    await host.screenshot({ path: path.join(SHOTS, "kkt-theme-" + da + "-host.png") });
    await phones[0].p.screenshot({ path: path.join(SHOTS, "kkt-theme-" + da + "-phone.png"), fullPage: true });
    const bh = await badContrast(host), bp = await badContrast(phones[0].p);
    check(da + ": contrast >= 4.5 (host + phone)", !bh.length && !bp.length, bh.concat(bp).slice(0, 4).join(" | "));
  }
  // theme music: only on the shared screen, only between rounds
  await host.click(`[data-set=da][data-val='noel']`);
  await host.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "noel");
  await host.mouse.click(640, 40); await phones[0].p.mouse.click(200, 40); await wait(800);
  check("Noël music plays on the host screen", await host.evaluate(() => window.ThemeFx && ThemeFx.musicPlaying));
  check("…never on the phones", !(await phones[0].p.evaluate(() => window.ThemeFx && ThemeFx.musicPlaying)));
  // birthday
  check("no birthday button outside the Anniversaire look", !(await host.$("#kkt-bday-btn")));
  await host.click(`[data-set=da][data-val='anniv']`);
  await host.waitForSelector("#kkt-bday-btn", { timeout: 6000 });
  await host.click("#kkt-bday-btn");
  await host.fill("#kkt-bday-name", "Léa");
  await host.screenshot({ path: path.join(SHOTS, "kkt-bday-0-prenom.png") });
  await host.click("#kkt-bday-form button[type=submit]");
  await host.waitForSelector(".gn-party", { timeout: 6000 });
  await phones[0].p.waitForSelector(".gn-party", { timeout: 6000 });
  check("birthday shown on the host screen and the phones, with the name",
    (await host.textContent(".gn-party-name")) === "Léa" && (await phones[0].p.textContent(".gn-party-name")) === "Léa" && (await phones[1].p.textContent(".gn-party-name")) === "Léa");
  await wait(2600);
  check("the lines light up with the song", (await host.$$(".gn-party-lines li.on")).length === 1);
  await host.screenshot({ path: path.join(SHOTS, "kkt-bday-1-host.png") });
  await phones[0].p.screenshot({ path: path.join(SHOTS, "kkt-bday-1-phone.png") });
  await phones[0].p.click(".gn-party-close");
  check("a phone can close it", !(await phones[0].p.$(".gn-party")));
  // back to the zine look: nothing left behind
  await host.click(".gn-party-close");
  await host.click(`[data-set=da][data-val='zine']`);
  await host.waitForFunction(() => !document.documentElement.getAttribute("data-theme"));
  await wait(400);
  check("back to Zine: no theme attribute, no birthday button", !(await theme(phones[0].p)) && !(await host.$("#kkt-bday-btn")));
  check("no JavaScript error", !errors.length, errors.join(" | "));
  await browser.close();
  console.log(fails.length ? `\n${ok} OK, ${fails.length} ÉCHEC(S) : ${fails.join(" ; ")}` : `\n${ok} test(s) OK`);
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
