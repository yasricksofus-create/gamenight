// common.js -- Gacha MAX — Arène: shared helpers (TV + phones): styles, unit art.
// SPRITES: same placeholder system as the incremental part (class color + initials)
// until the PNG exists in games/gachamax/sprites/ (see the README there).
window.ARN = (function () {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const COLORS = { epeiste: "#d8434e", lancier: "#3f7fd6", hachier: "#d7843a", mage: "#4fa8ff", soigneur: "#f2e48a", chaman: "#8d5ad6",
    archer: "#4fbf6a", voleur: "#9aa3b4", cavalier: "#c9a35a", pegase: "#9fe3f0", wyverne: "#4f7a5a", armure: "#7d8796" };
  const PROMO_FROM = { bretteur: "epeiste", heros: "epeiste", hallebardier: "lancier", sentinelle: "lancier", guerrier: "hachier", berserker: "hachier",
    sage: "mage", mage_bataille: "mage", eveque: "soigneur", valkyrie: "soigneur", druide: "chaman", sorcier: "chaman", tireur: "archer",
    arc_cavalier: "archer", assassin: "voleur", filou: "voleur", paladin: "cavalier", grand_chevalier: "cavalier", faucon: "pegase",
    seraphin: "pegase", seigneur_wyverne: "wyverne", griffon: "wyverne", general: "armure", forteresse: "armure" };
  const family = (cls) => PROMO_FROM[cls] || cls;
  const missing = {};
  // opts.flip: mirror the drawing (sprites face left; heroes on the left of the TV face right)
  // opts.mini: use the small "out of combat" version of an animated sprite, if it has one
  // After inserting the HTML, call GMSprite.upgrade(container) to animate sprites that have a .json sheet.
  function art(u, size, boss, opts) {
    opts = opts || {};
    const color = boss ? "#5a1e2c" : (COLORS[family(u.cls)] || "#888");
    const label = boss ? "BOSS" : (u.className || u.cls || "?").split(/[\s-]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    const file = u.art ? u.art : (boss ? "" : "class-" + family(u.cls) + ".png");
    const url = file ? "/games/gachamax/sprites/" + encodeURIComponent(file) : "";
    const flip = opts.flip ? ' style="transform:scaleX(-1)"' : "";
    const inner = url && !missing[url]
      ? `<img src="${url}" alt="" data-gms="${esc(file)}" data-size="${size}"${opts.mini ? ' data-mini="1"' : ""}${opts.flip ? ' data-flip="1"' : ""}${flip} onload="this.parentNode&&this.parentNode.classList.add('gms-box')" onerror="ARN.miss('${url}',this,'${esc(label)}')">`
      : esc(label);
    return `<span class="arn-art" style="width:${size}px;height:${size}px;background:${color};font-size:${Math.round(size / 3.2)}px">${inner}</span>`;
  }
  // animated sprites (games/gachamax/lib/sprite.js, shared with the phone part)
  const spriteReady = new Promise((ok) => {
    if (window.GMSprite) return ok();
    const s = document.createElement("script");
    s.src = "/games/gachamax/lib/sprite.js"; s.onload = ok; s.onerror = ok;
    document.head.appendChild(s);
  });
  const upgrade = (root) => spriteReady.then(() => window.GMSprite && GMSprite.upgrade(root));
  // visual effects (games/gachamax/lib/fx.js, shared with the phone part)
  if (!window.GMFX) { const f = document.createElement("script"); f.src = "/games/gachamax/lib/fx.js"; document.head.appendChild(f); }
  // sounds (games/gachamax/lib/sfx.js, shared with the phone part)
  if (!window.GMSfx) { const f = document.createElement("script"); f.src = "/games/gachamax/lib/sfx.js"; document.head.appendChild(f); }
  // play a sprite animation; a still picture (no animated sheet) leans toward its
  // target to attack (the left side faces right, the right side faces left) and hops to cast
  const play = (box, name) => {
    if (window.GMSprite && GMSprite.play(box, name)) return true;
    const a = box && box.querySelector && box.querySelector(".arn-art");
    if (!a || (name !== "attack" && name !== "cast")) return false;
    const right = !!a.querySelector('img[data-flip="1"]');
    const cls = name === "cast" ? (right ? "arn-hopR" : "arn-hop") : right ? "arn-leanR" : "arn-leanL";
    a.classList.remove(cls); void a.offsetWidth; a.classList.add(cls);
    setTimeout(() => a.classList.remove(cls), 420);
    return true;
  };
  function miss(url, img, label) { missing[url] = true; if (img && img.parentNode) img.parentNode.textContent = label; }

  if (!document.getElementById("arn-css")) {
    const st = document.createElement("style");
    st.id = "arn-css";
    st.textContent = `
.arn{--bg:#0d0b18;--panel:#1b1930;--panel2:#23203d;--line:#34306a;--fg:#eeeaff;--mut:#a39fcc;--acc:#6c78d6;--gold:#e0b04a;--red:#d8434e;--ok:#5fd36a;color:var(--fg);font-family:system-ui,sans-serif}
.arn *{box-sizing:border-box}
.arn-art{display:inline-flex;align-items:center;justify-content:center;border-radius:10px;font-weight:800;color:#0d0b18;overflow:hidden;flex:0 0 auto;image-rendering:pixelated}
.arn-art img{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.arn-art.gms-box{background:radial-gradient(circle at 50% 60%,#2a2748,#14121f 75%)!important}
.arn-card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
.arn-card h2,.arn-card h3{margin:0 0 10px}
.arn-mut{color:var(--mut)}
.arn-btn{font:inherit;font-weight:700;padding:10px 16px;border-radius:12px;border:none;cursor:pointer;background:var(--acc);color:#fff}
.arn-btn.alt{background:var(--panel2);border:1px solid var(--line);color:var(--fg)}
.arn-btn.gold{background:var(--gold);color:#1a1030}
.arn-btn.on{outline:3px solid var(--gold)}
.arn-btn:disabled{opacity:.45;cursor:default}
.arn-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.arn-bar{height:8px;border-radius:999px;background:#0f0d1e;overflow:hidden;border:1px solid var(--line)}
.arn-bar>i{display:block;height:100%;background:linear-gradient(90deg,#5fd36a,#b4e05a);transition:width .25s}
.arn-bar.boss>i{background:linear-gradient(90deg,#d8434e,#ffb43a)}
.arn-unit{display:flex;gap:8px;align-items:center;background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:6px 8px;position:relative;transition:transform .15s, opacity .4s 1s, filter .4s 1s}
.arn-unit.act{transform:scale(1.08);border-color:var(--gold);box-shadow:0 0 18px rgba(224,176,74,.5)}
.arn-unit.hit{animation:arnShake .3s}
.arn-art.arn-leanR,.arn-art.arn-leanL,.arn-art.arn-hop,.arn-art.arn-hopR{overflow:visible}
.arn-art>img{transform-origin:50% 100%}
.arn-art.arn-leanR>img{animation:arnLeanR .4s ease-out}.arn-art.arn-leanL>img{animation:arnLeanL .4s ease-out}.arn-art.arn-hop>img{animation:arnHop .4s ease-out}.arn-art.arn-hopR>img{animation:arnHopR .4s ease-out}
@keyframes arnLeanR{0%,100%{transform:scaleX(-1)}30%{transform:translateX(-3px) rotate(-6deg) scaleX(-1)}60%{transform:translateX(14px) rotate(16deg) scaleX(-1)}}
@keyframes arnLeanL{30%{transform:translateX(3px) rotate(6deg)}60%{transform:translateX(-14px) rotate(-16deg)}100%{transform:none}}
@keyframes arnHop{40%{transform:translateY(-12px) scale(1.05)}70%{transform:translateY(0) scale(.97,1.03)}100%{transform:none}}
@keyframes arnHopR{0%,100%{transform:scaleX(-1)}40%{transform:translateY(-12px) scale(-1.05,1.05)}70%{transform:translateY(0) scale(-.97,1.03)}}
@media (prefers-reduced-motion:reduce){.arn-art>img{animation:none!important}}
.arn-unit.ko{opacity:.3;filter:grayscale(1)}
@keyframes arnShake{25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
.arn-pop{position:absolute;right:6px;top:-6px;font-weight:900;font-size:1.3rem;color:#fff;text-shadow:0 2px 0 #000;animation:arnPop .9s ease forwards;pointer-events:none}
.arn-pop.crit{color:#ffd54a;font-size:1.7rem}.arn-pop.heal{color:#5fd36a}.arn-pop.miss{color:#a39fcc;font-size:1rem}
@keyframes arnPop{from{transform:translateY(0);opacity:1}to{transform:translateY(-34px);opacity:0}}
.arn-banner{position:fixed;left:50%;top:18%;transform:translateX(-50%);background:#2a1030;border:2px solid var(--gold);color:#fff;font-weight:800;font-size:1.6rem;padding:14px 26px;border-radius:14px;z-index:40;animation:arnBan 2.2s ease forwards;text-align:center;max-width:90vw}
@keyframes arnBan{0%{opacity:0;transform:translate(-50%,10px)}10%,80%{opacity:1;transform:translate(-50%,0)}100%{opacity:0}}
/* ===== skin shared with the phone (images in games/gachamax/ui/, made with PixelLab) ===== */
.arn h2,.arn h3,.arn-btn,.arn-banner,#arn-round{font-family:"Press Start 2P",monospace;font-weight:400;letter-spacing:0;line-height:1.5}
.arn,.arn *{font-family:"Press Start 2P",monospace!important;font-weight:400!important}
.arn{font-size:.75rem;line-height:1.8}
.arn h2{font-size:1.1rem}.arn h3{font-size:.85rem}.arn-btn{font-size:.7rem}.arn-banner{font-size:1rem}
.arn-card{background:none;border:22px solid transparent;border-image:url("/games/gachamax/ui/panel.png") 22 fill round;border-radius:0;padding:2px 4px 6px;image-rendering:pixelated}
.arn-card h2,.arn-card h3{color:#f3d58a;text-shadow:0 2px 0 #0b0914}
.arn-btn,.arn-btn.gold,.arn-btn.alt{background:none;border:9px solid transparent;border-radius:0;border-image:url("/games/gachamax/ui/btn-alt.png") 9 10 fill stretch;padding:0 8px;min-height:22px;color:#fff;text-shadow:0 1px 0 #1a0b24;image-rendering:pixelated}
.arn-btn.gold{border-image-source:url("/games/gachamax/ui/btn-gold.png");color:#2a1606;text-shadow:0 1px 0 #f7e097}
.arn-btn.on{outline:none;filter:brightness(1.25)}
.arn-bar{height:14px;border:4px solid transparent;border-radius:0;border-image:url("/games/gachamax/ui/bar-frame.png") 4 fill stretch;background:none;image-rendering:pixelated}
.arn-bar>i{background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#9ef08a,#4fbf6a 60%,#2f7d44)}
.arn-bar.boss>i{background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#ff8a7a,#d8434e 60%,#a12d3a)}
.arn-unit{background:#14121f;border:2px solid #2c2850;border-radius:4px;box-shadow:0 2px 0 #000}
.arn-unit.act{border-color:#e0b04a;box-shadow:0 0 0 2px #6b4a1f,0 0 18px rgba(224,176,74,.45)}
.arn-banner{border-radius:0;border:10px solid transparent;border-image:url("/games/gachamax/ui/btn-gold.png") 9 10 fill stretch;color:#2a1606;text-shadow:0 1px 0 #f7e097;background:none}
.arn-battle{background:#0b0914 url("/games/gachamax/ui/dungeon-bg.png") center bottom/auto 240px repeat;image-rendering:pixelated;padding:10px;border:2px solid #000;box-shadow:0 0 0 2px #6b4a1f}`;
    document.head.appendChild(st);
    const lk = document.createElement("link");
    lk.rel = "stylesheet"; lk.href = "https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap";
    document.head.appendChild(lk);
  }
  return { esc, art, miss, family, upgrade, play };
})();
