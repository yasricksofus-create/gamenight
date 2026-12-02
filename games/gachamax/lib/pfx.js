// pfx.js -- Gacha MAX: plays pixelfx effects (lib/pixelfx.bundle.js, window.PIXELFX) over a fight.
// Game-specific (games/gachamax/). Shared by the phone (dungeon scene) and could serve the TV arena.
//
//   GMPFX.play(host, name, el, o)   play effect `name` (PIXELFX.FX key) at the FEET of element `el`
//                                   o: { palette: "sacre"|"ombre"|...|[hex...], flip, skip (s), dx, dy, dur (s), light }
//   GMPFX.at(host, name, x, y, o)   same, at a point of the host (its own pixels)
//   GMPFX.clear(host)               stop everything on that host
//
// How it works (the pixelfx way): one pixel canvas per host, at the host's CSS size (1 effect pixel =
// 1 CSS pixel, the same scale as our 24-48 px characters), drawn with image-rendering: pixelated.
// Each frame: update every live effect, draw it into the color + light buffers, composite to RGBA
// (light is additive), putImageData. Effects are pure code: nothing to load.
// People who ask their device for less motion get nothing.
(function () {
  if (window.GMPFX) return;
  const reduced = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // colour ramps, dark -> bright (pixelfx recolours any effect with a ramp)
  const PAL = {
    sacre: ["#3a2a08", "#7a5410", "#b8820f", "#e8b422", "#ffd24a", "#ffe98a", "#fff6c8", "#ffffff"],
    ombre: ["#0c0414", "#1e0a33", "#3a1260", "#5a2a8a", "#8a4fd0", "#b06bff", "#dcb8ff", "#ffffff"],
    feu: ["#2a0804", "#5a1206", "#9a240a", "#e0401a", "#ff7a2f", "#ffb43a", "#ffe08a", "#ffffff"],
    glace: ["#06142a", "#0c2a52", "#1a4f8a", "#3fa8e8", "#7fe0ff", "#bff2ff", "#e8fbff", "#ffffff"],
    foudre: ["#1a1430", "#3a2f70", "#6a5ad0", "#a49dff", "#ffe14a", "#fff3a0", "#fffbe0", "#ffffff"],
    poison: ["#0a1a06", "#16380c", "#2a6a14", "#4fbf3a", "#8de04f", "#c8ff8a", "#ecffd0", "#ffffff"],
    sang: ["#1a0204", "#3a060c", "#6a0e18", "#a0182a", "#e0464f", "#ff8a8a", "#ffd0d0", "#ffffff"],
    soin: ["#06200c", "#0c4018", "#167a2c", "#2fbf4a", "#7dff8a", "#bfffc8", "#eaffee", "#ffffff"],
  };
  const hosts = new Set();
  let running = false, last = 0;

  function layer(host) {
    let L = host._gmpfx;
    if (L && L.cv.isConnected) return L;
    const cv = document.createElement("canvas");
    cv.className = "gmpfx";
    const fixed = host === document.body;
    cv.style.cssText = `position:${fixed ? "fixed" : "absolute"};left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6;image-rendering:pixelated`;
    host.appendChild(cv);
    L = host._gmpfx = { cv, g: cv.getContext("2d"), fx: [], frame: null, img: null, w: 0, h: 0 };
    return L;
  }
  // the feet of `el` (bottom centre) in the host's own pixels
  function feet(host, el) {
    if (!el) return null;
    const a = host.getBoundingClientRect(), b = el.getBoundingClientRect();
    const k = host.offsetWidth ? a.width / host.offsetWidth : 1; // the scene may be zoomed (computer)
    return { x: (b.left - a.left + b.width / 2) / k, y: (b.bottom - a.top) / k - 4, h: b.height / k };
  }
  function at(host, name, x, y, o) {
    o = o || {};
    if (reduced() || !host || !window.PIXELFX) return null;
    const mod = PIXELFX.FX[name]; if (!mod) return null;
    const L = layer(host);
    if (L.fx.length > 10) L.fx.shift(); // never too many at once (phones)
    const opts = { x: Math.round(x + (o.dx || 0)), y: Math.round(y + (o.dy || 0)), flip: !!o.flip, seed: (Math.random() * 1e6) | 0, light: o.light == null ? 1 : o.light };
    const pal = typeof o.palette === "string" ? PAL[o.palette] : o.palette;
    if (pal) opts.palette = pal;
    Object.assign(opts, o.opts || {});
    let inst;
    try { inst = PIXELFX.createFx(mod, opts); } catch (e) { return null; }
    if (o.skip) inst.update(o.skip); // jump into the effect (start at its impact)
    inst._end = o.dur ? inst.t + o.dur : Infinity;  // loops (statuses) stop after `dur` seconds
    L.fx.push(inst);
    hosts.add(host);
    if (!running) { running = true; last = 0; requestAnimationFrame(loop); }
    return inst;
  }
  function play(host, name, el, o) {
    const p = feet(host, el); if (!p) return null;
    return at(host, name, p.x, p.y, o);
  }
  function loop(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
    hosts.forEach((host) => {
      const L = host._gmpfx;
      if (!L || !L.cv.isConnected) { hosts.delete(host); return; }
      const fixed = host === document.body;
      const w = Math.max(1, Math.round(fixed ? window.innerWidth : host.clientWidth)), h = Math.max(1, Math.round(fixed ? window.innerHeight : host.clientHeight));
      if (w !== L.w || h !== L.h) { L.w = w; L.h = h; L.cv.width = w; L.cv.height = h; L.frame = PIXELFX.createFrame(w, h); L.img = L.g.createImageData(w, h); }
      PIXELFX.clearFrame(L.frame);
      L.fx = L.fx.filter((f) => {
        f.update(dt);
        if (f.t >= f._end) f.stop();
        if (f.done()) return false;
        try { f.draw(L.frame, "back"); f.draw(L.frame, "front"); } catch (e) { return false; }
        return true;
      });
      PIXELFX.composite(L.frame, L.img.data, null);
      L.g.putImageData(L.img, 0, 0);
      if (!L.fx.length) { L.g.clearRect(0, 0, w, h); hosts.delete(host); }
    });
    if (hosts.size) requestAnimationFrame(loop); else running = false;
  }
  function clear(host) { const L = host && host._gmpfx; if (L) { L.fx = []; L.g.clearRect(0, 0, L.w, L.h); } }
  window.GMPFX = { play, at, clear, PAL, ready: () => !!window.PIXELFX };
})();
