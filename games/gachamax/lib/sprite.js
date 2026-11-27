// sprite.js -- Gacha MAX: animated sprites in the browser (phone + TV).
// Game-specific (lives in games/gachamax/), not part of the engine.
//
// How it works:
//   1. The page first shows the still image (e.g. class-soigneur.png), or the
//      colored placeholder when that image does not exist.
//   2. GMSprite.upgrade(rootElement) then looks, for every still image, for a
//      file with the same name and ".json" (e.g. class-soigneur.json). If it
//      exists, the image is replaced by an animated sprite (sprite sheet).
//   3. GMSprite.play(element, "cast") plays a one-shot animation, then goes
//      back to "idle" ("death" with hold:true stays on its last frame).
//
// Sheet JSON format (see sprites/class-soigneur.json):
//   { image, cell:{w,h}, anims:{ idle:{row,durations,loop}, cast:{...}, hurt, death:{...,hold:true} },
//     mini:{ image, cell, anims:{ idle } } }   <- optional small "out of combat" version
// Animation names the game asks for: idle, attack, cast, hurt, death.
// A missing one falls back: attack -> cast -> idle, cast -> attack -> idle.
(function () {
  if (window.GMSprite) return;
  const BASE = "/games/gachamax/sprites/";
  const sheets = {};   // json url -> Promise<sheet|null>
  const live = new Set(); // animated elements currently on screen

  function loadSheet(jsonUrl) {
    if (!sheets[jsonUrl]) {
      sheets[jsonUrl] = fetch(jsonUrl).then((r) => (r.ok ? r.json() : null)).then((s) => {
        if (!s || !s.image || !s.cell || !s.anims || !s.anims.idle) return null;
        // preload the images so the first frame never flashes empty
        const pre = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = BASE + src; });
        return Promise.all([pre(s.image), s.mini ? pre(s.mini.image) : null]).then(([big, small]) => {
          if (!big) return null;
          s._w = big.naturalWidth; s._h = big.naturalHeight;
          if (s.mini && small) { s.mini._w = small.naturalWidth; s.mini._h = small.naturalHeight; } else s.mini = null;
          return s;
        });
      }).catch(() => null);
    }
    return sheets[jsonUrl];
  }

  function pickAnim(sheet, name) {
    const a = sheet.anims;
    if (a[name]) return name;
    if (name === "attack" && a.cast) return "cast";
    if (name === "cast" && a.attack) return "attack";
    return "idle";
  }

  // draw one frame of the current animation of an element
  function draw(el) {
    const st = el._gms, sh = st.sheet, anim = sh.anims[st.anim];
    const k = st.size / Math.max(sh.cell.w, sh.cell.h);
    el.style.backgroundSize = Math.round(sh._w * k) + "px " + Math.round(sh._h * k) + "px";
    el.style.backgroundPosition = -Math.round(st.frame * sh.cell.w * k) + "px " + -Math.round(anim.row * sh.cell.h * k) + "px";
    el.style.imageRendering = k < 1 ? "auto" : "pixelated"; // shrinking pixel art: smooth looks better than dropped pixels
  }

  // one shared clock for every sprite on the page
  let last = 0;
  function tick(now) {
    const dt = last ? Math.min(250, now - last) : 0; last = now;
    live.forEach((el) => {
      if (!el.isConnected) { live.delete(el); return; }
      const st = el._gms, anim = st.sheet.anims[st.anim], d = anim.durations;
      st.t += dt;
      let changed = false;
      while (st.t >= d[st.frame]) {
        if (st.frame === d.length - 1) {
          if (anim.loop) { st.t -= d[st.frame]; st.frame = 0; changed = true; continue; }
          if (anim.hold) { st.t = 0; break; }
          st.anim = "idle"; st.frame = 0; st.t = 0; changed = true; break; // one-shot finished
        }
        st.t -= d[st.frame]; st.frame++; changed = true;
      }
      if (changed) draw(el);
    });
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // replace the still images inside `root` by animated sprites when a sheet exists.
  // Each still image must carry data-gms="<png file name>" and data-size="<px>";
  // data-mini="1" asks for the small out-of-combat version (if the sheet has one),
// data-flip="1" mirrors it (the drawings face left; heroes on the left of the TV face right).
  function upgrade(root) {
    (root || document).querySelectorAll("img[data-gms]").forEach((img) => {
      const png = img.getAttribute("data-gms");
      const size = +img.getAttribute("data-size") || 48;
      const mini = img.getAttribute("data-mini") === "1";
      const flip = img.getAttribute("data-flip") === "1"; // sprites face left; flip to face right
      const jsonUrl = BASE + png.replace(/\.png$/i, "") + ".json";
      img.removeAttribute("data-gms"); // only once
      loadSheet(jsonUrl).then((sheet) => {
        if (!sheet || !img.isConnected) return;
        const sh = mini && sheet.mini ? sheet.mini : sheet;
        const el = document.createElement("span");
        el.className = "gms";
        el.style.cssText = `display:block;width:${size}px;height:${size}px;background-image:url("${BASE + sh.image}");background-repeat:no-repeat;image-rendering:pixelated${flip ? ";transform:scaleX(-1)" : ""}`;
        el._gms = { sheet: sh, anim: "idle", frame: 0, t: Math.random() * 300, size }; // random start: a group does not breathe in sync
        draw(el);
        const box = img.parentNode;
        img.replaceWith(el);
        if (box) box.classList.add("gms-box");
        live.add(el);
      });
    });
  }

  // play an animation on the sprite inside `box` (the element that contains it)
  function play(box, name) {
    const el = box && (box.classList && box.classList.contains("gms") ? box : box.querySelector(".gms"));
    if (!el || !el._gms) return false;
    const st = el._gms;
    if (st.anim === "death" && st.sheet.anims.death && st.sheet.anims.death.hold && name !== "idle") return false; // dead stays dead
    st.anim = pickAnim(st.sheet, name); st.frame = 0; st.t = 0;
    draw(el);
    return true;
  }

  window.GMSprite = { upgrade, play, BASE };
})();
