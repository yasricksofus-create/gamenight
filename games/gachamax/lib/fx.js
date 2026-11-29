// fx.js -- Gacha MAX: visual effects (particles, lightning, shake, flash) for the phone
// dungeon scene and the TV arena. Game-specific (games/gachamax/), not part of the engine.
// Everything is drawn in "pixel" squares on a canvas laid over the scene; nothing to load.
//
//   GMFX.hit(host, el, element, big)  sparks on `el` in the colour of the element (+ its own effect)
//   GMFX.bolt(host, fromEl, toEl)     lightning between two characters
//   GMFX.dot(host, el, status)        burn / poison / bleed tick
//   GMFX.heal(host, el)               green crosses rising
//   GMFX.ring(host, el, color, size)  expanding ring (skills, combos, shields)
//   GMFX.burst(host, el, color, n)    plain burst
//   GMFX.ko(host, el)                 dust cloud
//   GMFX.confetti(host)               victory
//   GMFX.shake(el, strong)  GMFX.flash(host, color)
// host = the positioned element that contains the characters (the phone's .gm-stage),
// or document.body (the TV: the canvas then covers the whole window).
// People who ask their device for less motion get no particles, no shake and no flash.
(function () {
  if (window.GMFX) return;
  const COLORS = { phys: ["#ffffff", "#ffe9a8"], mag: ["#c9a8ff", "#ffffff"], feu: ["#ff7a2f", "#ffd24a", "#e0302f"], glace: ["#7fe0ff", "#ffffff", "#3fa8e8"],
    foudre: ["#ffe14a", "#ffffff"], poison: ["#8de04f", "#4fbf3a", "#d6ff9a"], sacre: ["#fff3b0", "#ffd24a", "#ffffff"], ombre: ["#b06bff", "#5a2a8a", "#2a1040"],
    heal: ["#7dff8a", "#d6ffd9"], gold: ["#ffe14a", "#ffb43a", "#ffffff"], blood: ["#e0464f", "#8a1020"], dust: ["#a39fcc", "#5a5680"] };
  const reduced = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (l) => l[Math.floor(Math.random() * l.length)];

  // shake / flash styles (injected once)
  const st = document.createElement("style");
  st.textContent = `
.gmfx-shake{animation:gmfxShake .28s linear}.gmfx-shake2{animation:gmfxShake2 .45s linear}
@keyframes gmfxShake{0%,100%{translate:0 0}20%{translate:-3px 1px}40%{translate:3px -1px}60%{translate:-2px 0}80%{translate:2px 1px}}
@keyframes gmfxShake2{0%,100%{translate:0 0}10%{translate:-6px 2px}25%{translate:6px -2px}40%{translate:-5px 1px}55%{translate:5px -1px}70%{translate:-3px 0}85%{translate:2px 1px}}
.gmfx-flash{position:absolute;inset:0;pointer-events:none;z-index:6;animation:gmfxFlash .35s ease-out forwards}
body>.gmfx-flash{position:fixed}
@keyframes gmfxFlash{0%{opacity:.55}100%{opacity:0}}
/* CUT-IN (Persona style): a diagonal band in the top-left of the fight, the hero's face, the move's name */
.gmfx-cut{position:fixed;pointer-events:none;z-index:70;overflow:hidden;animation:gmcutOut .25s ease-in 1.2s forwards}
.gmfx-cut .bg{position:absolute;inset:0;background:radial-gradient(120% 90% at 20% 30%,rgba(40,10,70,.55),rgba(5,2,12,.8));animation:gmcutBg .2s ease-out both}
.gmfx-cut .lines{position:absolute;inset:-20%;background:repeating-linear-gradient(-10deg,transparent 0 14px,rgba(255,255,255,.10) 14px 16px,transparent 16px 34px,rgba(255,210,74,.12) 34px 35px);animation:gmcutLines .35s linear infinite;transform:rotate(-10deg)}
.gmfx-cut .band{position:absolute;left:-12%;top:6%;width:124%;height:56%;transform:rotate(-9deg) translateX(-105%);transform-origin:left center;
  background:linear-gradient(90deg,#120622 0 52%,#ffd24a 52% 53%,#2a0f4a 53% 100%);border-top:4px solid #fff3b0;border-bottom:4px solid #b06bff;box-shadow:0 0 0 2px #000,0 8px 24px rgba(176,107,255,.6);
  animation:gmcutIn .17s cubic-bezier(.2,1.4,.4,1) .05s forwards,gmcutDrift 1.1s linear .22s forwards;overflow:hidden}
.gmfx-cut .band2{position:absolute;right:-12%;bottom:4%;width:90%;height:16%;transform:rotate(-9deg) translateX(110%);background:repeating-linear-gradient(90deg,#b06bff 0 18px,#120622 18px 24px);border-top:2px solid #fff;animation:gmcutIn2 .2s ease-out .18s forwards}
.gmfx-cut .face{position:absolute;right:13%;top:0;height:100%;width:44%;background-repeat:no-repeat;background-size:260% auto;background-position:50% 21%;image-rendering:pixelated;clip-path:polygon(14% 0,100% 0,86% 100%,0 100%);
  filter:drop-shadow(0 0 6px #b06bff) saturate(1.25) contrast(1.1);animation:gmcutFace 1.2s ease-out .1s both}
.gmfx-cut .t{position:absolute;left:17%;top:22%;font:400 clamp(14px,5.2vw,30px)/1 "Press Start 2P",monospace;color:#ffd24a;letter-spacing:1px;transform:skewX(-12deg);
  text-shadow:3px 3px 0 #5a2a8a,-1px -1px 0 #000,1px 1px 0 #000,0 0 12px rgba(255,210,74,.7);animation:gmcutTxt .25s ease-out .16s both;white-space:nowrap}
.gmfx-cut .s{position:absolute;left:20%;top:58%;font:400 clamp(9px,3.4vw,18px)/1 "Press Start 2P",monospace;color:#e9d4ff;transform:skewX(-12deg);
  text-shadow:2px 2px 0 #000,0 0 10px #b06bff;animation:gmcutTxt .25s ease-out .26s both;white-space:nowrap}
.gmfx-cut .who{position:absolute;left:17%;top:8%;font:400 clamp(7px,2.4vw,11px)/1 "Press Start 2P",monospace;color:#fff;opacity:.85;transform:skewX(-12deg);animation:gmcutTxt .2s ease-out .12s both}
@keyframes gmcutIn{to{transform:rotate(-9deg) translateX(0)}}
@keyframes gmcutIn2{to{transform:rotate(-9deg) translateX(0)}}
@keyframes gmcutDrift{from{translate:0 0}to{translate:3% 0}}
@keyframes gmcutFace{0%{opacity:0;transform:translateX(30%) scale(1.25)}25%{opacity:1;transform:translateX(0) scale(1.05)}100%{transform:translateX(-4%) scale(1)}}
@keyframes gmcutTxt{0%{opacity:0;transform:skewX(-12deg) translateX(-30px)}100%{opacity:1;transform:skewX(-12deg) translateX(0)}}
@keyframes gmcutLines{to{background-position:68px 0}}
@keyframes gmcutBg{from{opacity:0}}
@keyframes gmcutOut{to{opacity:0;transform:translateX(12%)}}
.gmfx-dim{position:absolute;inset:0;pointer-events:none;z-index:4;background:linear-gradient(90deg,rgba(255,210,74,.28),rgba(20,5,40,.75) 50%,rgba(176,107,255,.35));animation:gmfxDim 1s ease-out forwards}
@keyframes gmfxDim{0%{opacity:0}15%{opacity:1}100%{opacity:0}}
.gmfx-punch{animation:gmfxPunch .4s cubic-bezier(.2,1.6,.4,1)}
@keyframes gmfxPunch{0%{transform:scale(1)}18%{transform:scale(1.09)}100%{transform:scale(1)}}
.gmfx-bignum{position:absolute;left:50%;top:38%;z-index:7;pointer-events:none;font:400 22px/1 "Press Start 2P",monospace;color:#ffd24a;white-space:nowrap;
  text-shadow:3px 3px 0 #5a2a8a,-2px -2px 0 #000,2px -2px 0 #000,-2px 2px 0 #000,0 0 14px #b06bff;animation:gmfxBig 1.3s ease-out forwards}
@keyframes gmfxBig{0%{opacity:0;transform:translate(-50%,-50%) scale(2.6)}12%{opacity:1;transform:translate(-50%,-50%) scale(1)}20%{transform:translate(-50%,-50%) scale(1.15)}30%{transform:translate(-50%,-50%) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-90%) scale(1)}}`;
  document.head.appendChild(st);

  const layers = new Set();
  let running = false, last = 0;
  function layer(host) {
    let c = host._gmfx;
    if (!c || !c.isConnected) {
      c = document.createElement("canvas");
      c.className = "gmfx";
      const fixed = host === document.body;
      c.style.cssText = `position:${fixed ? "fixed" : "absolute"};left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:5;image-rendering:pixelated`;
      host.appendChild(c);
      c._p = []; c._host = host; host._gmfx = c;
    }
    return c;
  }
  // centre of `el` in the host's own pixels (the phone scene may be zoomed x2 on a computer)
  function posIn(host, el) {
    if (!el) return null;
    if (host === document.body) { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
    let x = 0, y = 0, n = el;
    while (n && n !== host) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    if (n === host) return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight * 0.5 };
    const a = host.getBoundingClientRect(), b = el.getBoundingClientRect(), k = host.offsetWidth ? a.width / host.offsetWidth : 1;
    return { x: (b.left - a.left + b.width / 2) / k, y: (b.top - a.top + b.height / 2) / k };
  }
  function add(host, parts) {
    if (reduced() || !host || !parts.length) return;
    const c = layer(host);
    c._p.push(...parts);
    if (c._p.length > 600) c._p.splice(0, c._p.length - 600);
    layers.add(c);
    if (!running) { running = true; last = 0; requestAnimationFrame(loop); }
  }
  function loop(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    layers.forEach((c) => {
      if (!c.isConnected || !c._p.length) { if (c.isConnected) c.getContext("2d").clearRect(0, 0, c.width, c.height); layers.delete(c); return; }
      const host = c._host, fixed = host === document.body;
      const w = fixed ? window.innerWidth : host.clientWidth, h = fixed ? window.innerHeight : host.clientHeight;
      if (c.width !== w * 2 || c.height !== h * 2) { c.width = w * 2; c.height = h * 2; }
      const g = c.getContext("2d");
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.clearRect(0, 0, w, h);
      c._p = c._p.filter((p) => {
        p.t += dt;
        if (p.t < 0) return true;           // delayed start
        if (p.t > p.life) return false;
        const k = 1 - p.t / p.life;
        g.globalAlpha = Math.max(0, Math.min(1, p.fade === false ? 1 : k * 1.4));
        if (p.type === "bolt") {
          g.strokeStyle = p.color; g.lineWidth = p.w || 2; g.beginPath();
          p.pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.stroke();
          g.strokeStyle = "#ffffff"; g.lineWidth = 1; g.stroke();
          return true;
        }
        if (p.type === "ring") {
          const r = p.r0 + (p.r1 - p.r0) * (p.t / p.life);
          g.strokeStyle = p.color; g.lineWidth = p.w || 2; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.stroke();
          return true;
        }
        if (p.type === "ray") { g.fillStyle = p.color; g.fillRect(Math.round(p.x - p.w / 2), p.top || 0, p.w, p.y - (p.top || 0)); return true; }
        if (p.type === "fea") { // a feather: falls slowly and sways
          p.x += Math.sin((p.t + (p.ph || 0)) * 7) * 26 * dt; p.y += p.vy * dt;
          g.fillStyle = p.color; const L = p.s * 2.2, x = Math.round(p.x), y = Math.round(p.y);
          const tilt = Math.sin((p.t + (p.ph || 0)) * 7) > 0 ? 1 : -1;
          g.fillRect(x, y, 1, Math.round(L)); g.fillRect(x + tilt, y + 1, 1, Math.round(L - 2)); g.fillRect(x - tilt, y + 2, 1, Math.round(L - 3));
          return true;
        }
        p.vy += (p.g || 0) * dt; p.vx *= p.drag || 1;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const s = p.grow ? p.s * (1 + (p.t / p.life) * p.grow) : p.s;
        g.fillStyle = p.color;
        if (p.type === "plus") { const q = Math.max(1, Math.round(s / 3)); g.fillRect(Math.round(p.x - s / 2), Math.round(p.y - q / 2), Math.round(s), q); g.fillRect(Math.round(p.x - q / 2), Math.round(p.y - s / 2), q, Math.round(s)); }
        else g.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), Math.round(s), Math.round(s));
        return true;
      });
      g.globalAlpha = 1;
    });
    if (layers.size) requestAnimationFrame(loop); else running = false;
  }
  const P = (o) => Object.assign({ t: 0, life: 0.5, s: 2, vx: 0, vy: 0, g: 0, type: "sq" }, o);

  function burst(host, el, colors, n, o) {
    const c = posIn(host, el); if (!c) return;
    o = o || {}; colors = Array.isArray(colors) ? colors : [colors];
    const parts = [];
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), v = rnd(o.vmin || 40, o.vmax || 120);
      parts.push(P({ x: c.x + rnd(-4, 4), y: c.y + rnd(-6, 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 30), g: o.g == null ? 220 : o.g,
        s: rnd(o.smin || 1.5, o.smax || 3) * 1.4, color: pick(colors), life: rnd(o.lmin || 0.3, o.lmax || 0.6), drag: o.drag || 1, type: o.type || "sq", grow: o.grow }));
    }
    add(host, parts);
  }
  function ring(host, el, color, size, w) {
    const c = posIn(host, el); if (!c) return;
    add(host, [P({ type: "ring", x: c.x, y: c.y, r0: 4, r1: size || 26, color, w: w || 2, life: 0.4 })]);
  }
  // the element's own look
  function hit(host, el, element, big) {
    const k = big ? 1.8 : 1, cols = COLORS[element] || COLORS.phys, c = posIn(host, el);
    if (!c) return;
    burst(host, el, cols, Math.round(8 * k), { vmax: 110 * k });
    if (element === "feu") burst(host, el, COLORS.feu, Math.round(10 * k), { up: 60, g: -60, vmin: 10, vmax: 40, lmin: 0.4, lmax: 0.8, smin: 2, smax: 3.5 });
    else if (element === "glace") burst(host, el, COLORS.glace, Math.round(10 * k), { vmin: 80, vmax: 170, g: 320, smin: 1.5, smax: 2.5, lmax: 0.5 });
    else if (element === "poison") burst(host, el, COLORS.poison, Math.round(7 * k), { up: 30, g: -40, vmin: 5, vmax: 25, lmin: 0.5, lmax: 0.9, smin: 2, smax: 3.5 });
    else if (element === "sacre") { add(host, [P({ type: "ray", x: c.x, y: c.y + 10, w: big ? 10 : 6, color: "rgba(255,243,176,.6)", life: 0.35 })]); burst(host, el, COLORS.sacre, Math.round(8 * k), { type: "plus", g: 60, up: 0, vmin: 10, vmax: 50, smin: 3, smax: 5, lmax: 0.7 }); }
    else if (element === "ombre") burst(host, el, COLORS.ombre, Math.round(8 * k), { vmin: 10, vmax: 40, g: -20, smin: 3, smax: 5, grow: 1.5, lmin: 0.5, lmax: 0.8 });
    else if (element === "foudre") burst(host, el, COLORS.foudre, Math.round(6 * k), { vmin: 120, vmax: 220, g: 0, lmax: 0.25 });
    if (big && (element === "phys" || !element)) burst(host, el, COLORS.blood, 8, { g: 300 });
    if (big) ring(host, el, (cols[0]), 22);
  }
  function bolt(host, fromEl, toEl) {
    const a = posIn(host, fromEl), b = posIn(host, toEl); if (!a || !b) return;
    const pts = [a], n = 6;
    for (let i = 1; i < n; i++) pts.push({ x: a.x + (b.x - a.x) * i / n + rnd(-6, 6), y: a.y + (b.y - a.y) * i / n + rnd(-10, 10) });
    pts.push(b);
    add(host, [P({ type: "bolt", pts, color: "#ffe14a", w: 3, life: 0.25, fade: false })]);
    burst(host, toEl, COLORS.foudre, 8, { vmin: 100, vmax: 200, g: 0, lmax: 0.25 });
  }
  function dot(host, el, s) {
    if (s === "burn") burst(host, el, COLORS.feu, 6, { up: 40, g: -50, vmin: 5, vmax: 20, lmin: 0.4, lmax: 0.7 });
    else if (s === "poison") burst(host, el, COLORS.poison, 5, { up: 20, g: -30, vmin: 5, vmax: 15, smin: 2, smax: 3, lmin: 0.5, lmax: 0.8 });
    else burst(host, el, COLORS.blood, 6, { g: 260, vmin: 20, vmax: 60 });
  }
  function heal(host, el) { burst(host, el, COLORS.heal, 7, { type: "plus", up: 50, g: -30, vmin: 5, vmax: 25, smin: 3, smax: 5, lmin: 0.5, lmax: 0.9 }); }
  function ko(host, el) { burst(host, el, COLORS.dust, 14, { up: 10, g: -10, vmin: 10, vmax: 40, smin: 3, smax: 5, grow: 1, lmin: 0.5, lmax: 0.9 }); }
  function confetti(host) {
    const w = host === document.body ? window.innerWidth : host.clientWidth;
    const parts = [];
    for (let i = 0; i < 50; i++) parts.push(P({ x: rnd(0, w), y: -4, vx: rnd(-20, 20), vy: rnd(20, 70), g: 40, s: rnd(2, 3), color: pick(["#ffe14a", "#7dff8a", "#7fe0ff", "#ff8ad8", "#ffffff"]), life: rnd(1, 1.8), t: -rnd(0, 0.5) }));
    add(host, parts);
  }
  function shake(el, strong) {
    if (reduced() || !el) return;
    const cls = strong ? "gmfx-shake2" : "gmfx-shake";
    el.classList.remove("gmfx-shake", "gmfx-shake2"); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el._gmfxShake); el._gmfxShake = setTimeout(() => el.classList.remove(cls), 500);
  }
  function flash(host, color) {
    if (reduced() || !host) return;
    const f = document.createElement("div");
    f.className = "gmfx-flash"; f.style.background = color || "#fff";
    host.appendChild(f); setTimeout(() => f.remove(), 400);
  }
  // ---------- SIGNATURE effects (Ophélia, Séraphine déchue) ----------
  // a straight spear of light from one character to another, sparkles along it
  function beam(host, fromEl, toEl, colors, w) {
    const a = posIn(host, fromEl), b = posIn(host, toEl); if (!a || !b) return;
    colors = colors || COLORS.sacre;
    const pts = [a, b], parts = [P({ type: "bolt", pts, color: colors[0], w: w || 4, life: 0.22, fade: false }), P({ type: "bolt", pts, color: colors[1] || "#fff", w: Math.max(1, (w || 4) - 2), life: 0.3 })];
    for (let i = 0; i < 14; i++) { const k = Math.random(); parts.push(P({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + rnd(-3, 3), vx: rnd(-15, 15), vy: rnd(-30, 5), s: rnd(1.5, 3), color: pick(colors), life: rnd(0.3, 0.6), type: "plus" })); }
    add(host, parts);
  }
  // feathers falling over characters (white, black and violet)
  function feathers(host, els, n, dark) {
    const parts = [];
    (els || []).forEach((el) => { const c = posIn(host, el); if (!c) return;
      for (let i = 0; i < (n || 8); i++) parts.push(P({ type: "fea", x: c.x + rnd(-22, 22), y: c.y - rnd(30, 70), vy: rnd(25, 55), s: rnd(2, 3.2), ph: rnd(0, 6), t: -rnd(0, 0.35),
        color: pick(dark ? ["#2a1040", "#5a2a8a", "#b06bff", "#ffffff"] : ["#ffffff", "#fff3b0", "#2a1040", "#b06bff"]), life: rnd(0.8, 1.3) })); });
    add(host, parts);
  }
  // a crescent slash (dark wing) across a character
  function slash(host, el, colors, dir) {
    const c = posIn(host, el); if (!c) return;
    colors = colors || COLORS.ombre; const parts = [], d = dir || 1;
    for (let i = 0; i < 22; i++) { const k = i / 21, ang = (-0.9 + 1.8 * k) * d, r = 20 + Math.sin(k * Math.PI) * 6;
      parts.push(P({ x: c.x + Math.cos(ang + Math.PI / 2 * d) * r * 0.2 + (k - 0.5) * 40 * d, y: c.y + (k - 0.5) * -34 + Math.sin(k * Math.PI) * 6, vx: 60 * d, vy: -20, s: 3 - Math.abs(k - 0.5) * 3, color: pick(colors), life: 0.22 + Math.random() * 0.1, t: -k * 0.05 })); }
    add(host, parts);
  }
  // JUDGEMENT: a pillar of light and shadow crashing on the target
  function pillar(host, el) {
    const c = posIn(host, el); if (!c) return;
    const parts = [P({ type: "ray", x: c.x - 11, y: c.y + 20, w: 22, color: "rgba(255,210,74,.9)", life: 0.8 }), P({ type: "ray", x: c.x + 11, y: c.y + 20, w: 22, color: "rgba(176,107,255,.9)", life: 0.8 }),
      P({ type: "ray", x: c.x, y: c.y + 20, w: 8, color: "#ffffff", life: 0.6 }), P({ type: "ray", x: c.x, y: c.y + 20, w: 60, color: "rgba(255,255,255,.22)", life: 0.9 })];
    // shock wave along the ground
    for (let i = 0; i < 24; i++) { const d = i % 2 ? 1 : -1; parts.push(P({ x: c.x, y: c.y + 18, vx: d * rnd(80, 220), vy: rnd(-30, -5), g: 120, s: rnd(2, 4), color: pick(["#ffd24a", "#b06bff", "#ffffff"]), life: rnd(0.35, 0.6) })); }
    [26, 44, 64, 90].forEach((r1, i) => parts.push(P({ type: "ring", x: c.x, y: c.y + 6, r0: 6, r1, color: i % 2 ? "#b06bff" : "#ffd24a", w: 3, life: 0.45 + i * 0.1, t: -i * 0.06 })));
    add(host, parts);
    burst(host, el, ["#ffd24a", "#fff3b0", "#ffffff"], 18, { vmin: 80, vmax: 200, g: 160, type: "plus", smin: 2.5, smax: 4.5 });
    burst(host, el, ["#b06bff", "#5a2a8a", "#2a1040"], 16, { vmin: 30, vmax: 90, g: -40, grow: 1.5, smin: 3, smax: 5, lmin: 0.5, lmax: 0.9 });
    feathers(host, [el], 14, true);
  }
  // the whole fight "punches" toward the player (impact frame)
  function punch(el) { if (reduced() || !el) return; el.classList.remove("gmfx-punch"); void el.offsetWidth; el.classList.add("gmfx-punch"); setTimeout(() => el.classList.remove("gmfx-punch"), 450); }
  // a dark screen tint for the big moment (split gold / violet)
  function dim(host) {
    if (reduced() || !host) return;
    const d = document.createElement("div"); d.className = "gmfx-dim"; host.appendChild(d); setTimeout(() => d.remove(), 1050);
  }
  // CUT-IN (Persona style) over the fight area `host`: { img, title, sub, who }
  function cutin(host, o) {
    if (!host || !host.getBoundingClientRect) return;
    if (reduced()) return;
    const r = host.getBoundingClientRect(), h = Math.max(150, r.height * 1.5);
    const box = document.createElement("div"); box.className = "gmfx-cut";
    box.style.cssText = `left:${Math.max(0, r.left)}px;top:${Math.max(0, r.top + r.height / 2 - h / 2)}px;width:${Math.min(window.innerWidth, r.width)}px;height:${h}px`;
    box.innerHTML = `<div class="bg"></div><div class="lines"></div><div class="band">${o.img ? `<div class="face" style="background-image:url('${o.img}')"></div>` : ""}<span class="who"></span><span class="t"></span><span class="s"></span></div><div class="band2"></div>`;
    box.querySelector(".who").textContent = o.who || ""; box.querySelector(".t").textContent = o.title || ""; box.querySelector(".s").textContent = o.sub || "";
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1500);
  }
  window.GMFX = { hit, bolt, dot, heal, ring, burst: (h, el, color, n) => burst(h, el, color, n || 12), ko, confetti, shake, flash, COLORS, beam, feathers, slash, pillar, dim, cutin, punch,
    bignum(host, text) { if (!host) return; const n = document.createElement("span"); n.className = "gmfx-bignum"; n.textContent = text; host.appendChild(n); setTimeout(() => n.remove(), 1350); } };
})();
