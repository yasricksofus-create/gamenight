// side.js -- Gacha MAX on the phone (incremental part). Drawn in #side-root of
// /side.html (own page or drawer). The server sends "gm:state" { view }, the
// phone only displays it and sends wishes with SIDE.send(type, payload).
//
// SPRITES: every character is drawn by unitArt(). Until a sprite exists it shows
// a colored placeholder (class color + initials). To use your own art, put the
// file in games/gachamax/sprites/ and set `art` in data/roster.js (gacha) — for
// created characters, a sprite per class: sprites/class-<classId>.png.
(function () {
  const socket = window.socket;
  const root = window.SIDE.root;
  const send = window.SIDE.send;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "k" : String(Math.floor(n)));
  let R = null;          // GMRules (loaded below)
  let V = null;          // last view from the server
  let info = null;       // static info (roster)
  let tab = "donjon";
  let lastAt = 0;        // when V arrived (local clock), to animate between syncs
  let pendingTaps = 0, tapBudget = 20, tapBudgetAt = Date.now();
  let pullResult = null;
  let createOpen = false;

  // ---------- skin (images made with PixelLab, in games/gachamax/ui/) ----------
  const ui = (f) => "/games/gachamax/ui/" + f;
  const ic = (name, cls) => `<img class="gm-ic ${cls || ""}" src="${ui("icon-" + name + ".png")}" alt="">`;
  // ore icons (PixelLab): ui/ore-cuivre|fer|argent|mithril|cristal.png
  const oreIc = (id, size) => { const m = R.MATERIALS.find((x) => x.id === id); return `<img class="gm-ic gm-oreic" src="${ui("ore-" + id + ".png")}" alt="${m ? esc(m.name) : ""}" title="${m ? esc(m.name) : ""}"${size ? ` style="width:${size}px;height:${size}px"` : ""}>`; };
  if (!document.getElementById("gm-font")) {
    const lk = document.createElement("link");
    lk.id = "gm-font"; lk.rel = "stylesheet";
    lk.href = "https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap";
    document.head.appendChild(lk);
  }

  // ---------- styles ----------
  const st = document.createElement("style");
  st.textContent = `
.gm{--bg:#0d0b18;--panel:#1b1930;--panel2:#23203d;--line:#34306a;--fg:#eeeaff;--mut:#a39fcc;--acc:#6c78d6;--gold:#e0b04a;--orb:#b48cff;--ok:#5fd36a;--bad:#ff6b6b;color:var(--fg)}
.gm *{box-sizing:border-box}
.gm-res{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;font-weight:700}
.gm-res span{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:.9rem}
.gm-tabs{display:flex;gap:4px;overflow-x:auto;margin:0 -12px 12px;padding:0 12px;scrollbar-width:none}
.gm-tabs button{flex:0 0 auto;font:inherit;font-weight:700;font-size:.9rem;padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--mut);cursor:pointer}
.gm-tabs button.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.gm-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px}
.gm-card h3{margin:0 0 8px;font-size:1rem}
.gm-mut{color:var(--mut);font-size:.88rem}
.gm-btn{font:inherit;font-weight:700;padding:9px 13px;border-radius:10px;border:none;cursor:pointer;background:var(--acc);color:#fff}
.gm-btn.alt{background:var(--panel2);border:1px solid var(--line);color:var(--fg)}
.gm-btn.gold{background:var(--gold);color:#1a1030}
.gm-btn:disabled{opacity:.45;cursor:default}
.gm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.gm-bar{height:10px;border-radius:999px;background:#0f0d1e;overflow:hidden;border:1px solid var(--line)}
.gm-bar>i{display:block;height:100%;background:linear-gradient(90deg,#ff6b6b,#ffb43a);transition:width .3s}
.gm-bar.xp>i{background:linear-gradient(90deg,#6c78d6,#b4bdff)}
.gm-tap{display:block;width:100%;font:800 1.4rem/1 system-ui,sans-serif;padding:22px;border-radius:16px;border:none;cursor:pointer;background:linear-gradient(135deg,#d8434e,#8e2f3c);color:#fff;box-shadow:0 6px 0 #5a1e2c;margin:10px 0 4px;touch-action:manipulation;user-select:none}
.gm-tap:active{transform:translateY(3px);box-shadow:0 3px 0 #5a1e2c}
.gm-units{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.gm-unit{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:5px}
.gm-unit.team{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
.gm-art{width:56px;height:56px;border-radius:10px;display:flex;align-items:center;justify-content:center;font:800 1rem system-ui;color:#0d0b18;flex:0 0 auto;image-rendering:pixelated;overflow:hidden}
.gm-art img{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.gm-art.gms-box{background:radial-gradient(circle at 50% 60%,#2a2748,#14121f 75%)!important}
.gm-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:2px 6px;font-size:.75rem;color:var(--mut)}
.gm-stats b{color:var(--fg)}
.gm-stars{color:#ffd54a;letter-spacing:1px}
.gm-sel{font:inherit;font-size:.85rem;padding:6px;border-radius:8px;background:#0f0d1e;color:var(--fg);border:1px solid var(--line);max-width:100%}
.gm-log{font-size:.82rem;color:var(--mut);margin:0;padding-left:16px}
.gm-seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.gm-seg button{font:inherit;font-size:.75rem;padding:4px 8px;border:0;background:var(--panel);color:var(--mut);cursor:pointer}
.gm-seg button.on{background:var(--acc);color:#fff}
.gm-guard{display:flex;gap:8px;align-items:center;margin:6px 0;padding:6px 8px;border:1px dashed var(--line);border-radius:10px;font-size:.85rem}
.gm-gimg{width:40px;height:40px;object-fit:contain;image-rendering:pixelated}
.gm-elico{width:16px;height:16px;vertical-align:-3px;image-rendering:pixelated}
.gm-dot{color:var(--gold);font-weight:800}
.gm-warn{color:var(--gold);font-weight:700;margin:4px 0}
.gm-wfilt{flex-wrap:wrap;gap:6px;margin-bottom:6px}
.gm-wfilt .gm-sel{flex:1;min-width:120px}
.gm-guide div{margin:3px 0}
.gm-rv-skip{position:absolute;top:12px;right:12px;z-index:3}
.gm-toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#2a1030;border:1px solid var(--bad);color:#fff;padding:10px 14px;border-radius:10px;z-index:50;max-width:90vw;font-weight:600}
.gm-pulls{display:grid;grid-template-columns:repeat(auto-fill,minmax(90px,1fr));gap:6px}
.gm-pull{border-radius:10px;padding:6px;text-align:center;font-size:.75rem;background:var(--panel2);border:2px solid var(--line);animation:gmIn .35s ease both}
.gm-rar{font:400 .58rem/1.6 "Press Start 2P",monospace;text-shadow:0 1px 0 #000}
.gm-rar.r-mythique,.gm-rar.r-celeste,.gm-rar.r-secret{animation:gmGlow 1.6s ease-in-out infinite alternate}
@keyframes gmGlow{from{text-shadow:0 1px 0 #000}to{text-shadow:0 1px 0 #000,0 0 8px currentColor}}
.gm-pull{border-radius:4px;background:#14121f}
.gm-ev{display:flex;gap:10px;align-items:center;padding:8px;margin-bottom:8px;border:2px solid #6b4a1f;background:linear-gradient(90deg,rgba(224,176,74,.18),rgba(20,18,31,.6));box-shadow:0 2px 0 #000}
.gm-ev.secret{border-color:#cfd8ff;background:linear-gradient(90deg,rgba(255,255,255,.14),rgba(20,18,31,.6))}
.gm-help{font-size:.55rem;color:var(--mut)}.gm-help summary{cursor:pointer;color:#f3d58a}.gm-help div{margin-top:2px}
.gm-hint{font-size:.55rem;color:var(--mut);margin:4px 0 0;padding-left:16px}
/* ===== big reveal for Mythique and better ===== */
.gm-reveal{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:#05040a;overflow:hidden;cursor:pointer;animation:rvIn .4s ease both;font-family:"Press Start 2P",monospace}
.gm-rays{position:absolute;left:50%;top:45%;width:240vmax;height:240vmax;margin:-120vmax 0 0 -120vmax;background:repeating-conic-gradient(from 0deg,var(--c) 0deg 7deg,transparent 7deg 22deg);opacity:0;animation:rvRays 8s linear .9s infinite,rvRayIn .6s ease .9s forwards;mask:radial-gradient(circle,#000 0,transparent 55%);-webkit-mask:radial-gradient(circle,#000 0,transparent 55%)}
.gm-orb{position:absolute;left:50%;top:45%;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:radial-gradient(circle,#fff,var(--c) 45%,transparent 70%);animation:rvOrb .9s ease-in forwards}
.gm-flash{position:absolute;inset:0;background:#fff;opacity:0;animation:rvFlash .5s ease-out .85s}
.gm-rv-in{position:relative;text-align:center;color:#fff;opacity:0;animation:rvFade .3s ease 1s forwards}
.gm-rv-tier{font-size:1.5rem;font-weight:400;color:var(--c);letter-spacing:.12em;text-shadow:0 0 18px var(--c),0 3px 0 #000;animation:rvSlam .5s cubic-bezier(.2,1.6,.4,1) 1s both}
.gm-rv-art{margin:14px auto;width:144px;height:144px;display:flex;align-items:flex-end;justify-content:center;animation:rvArt 1.2s ease 1.2s both;filter:drop-shadow(0 0 12px var(--c))}
.gm-rv-art .gm-art{width:144px!important;height:144px!important;font-size:2.4rem;border-radius:8px}
.gm-rv-art .gm-art.gms-box{background:none!important}
.gm-rv-portrait{margin:14px auto;display:flex;justify-content:center;animation:rvArt 1.2s ease 1.2s both}
.gm-rv-portrait img{height:min(256px,42vh);width:auto;image-rendering:pixelated;border:3px solid var(--c);border-radius:4px;box-shadow:0 0 18px var(--c)}
.gm-rv-name,.gm-rv-cls{position:relative;background:rgba(5,4,10,.55);display:table;margin:0 auto;padding:0 8px}
.gm-rv-name{font-size:.85rem;line-height:1.6;font-weight:400;text-shadow:0 2px 0 #000;animation:rvUp .5s ease 1.9s both}
.gm-rv-cls{color:#cfc9ff;font-size:.6rem;line-height:1.8;animation:rvUp .5s ease 2.05s both}
.gm-rv-tap{margin-top:22px;font-size:.55rem;color:#a39fcc;animation:rvFade .4s ease 2.6s both, rvBlink 1.2s ease-in-out 3s infinite}
.gm-star{position:absolute;top:-10px;width:3px;height:3px;background:#fff;box-shadow:0 0 6px var(--c);animation:rvStar linear infinite}
.gm-reveal.r-secret .gm-rays{animation:rvRays 8s linear .9s infinite,rvRayIn .6s ease .9s forwards,rvHue 2s linear infinite}
.gm-reveal.r-secret .gm-rv-tier{animation:rvSlam .5s cubic-bezier(.2,1.6,.4,1) 1s both,rvHue 2s linear infinite}
@keyframes rvIn{from{opacity:0}to{opacity:1}}
@keyframes rvFade{to{opacity:1}}
@keyframes rvRayIn{to{opacity:.38}}
@keyframes rvOrb{0%{transform:scale(.2)}70%{transform:scale(3)}100%{transform:scale(14);opacity:0}}
@keyframes rvFlash{0%{opacity:.95}100%{opacity:0}}
@keyframes rvRays{to{transform:rotate(360deg)}}
@keyframes rvSlam{from{transform:scale(3);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes rvArt{0%{opacity:0;filter:brightness(0) drop-shadow(0 0 12px var(--c));transform:scale(.6)}50%{opacity:1;filter:brightness(4) drop-shadow(0 0 20px var(--c))}100%{opacity:1;transform:scale(1)}}
@keyframes rvUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes rvBlink{50%{opacity:.35}}
@keyframes rvStar{to{transform:translateY(110vh)}}
@keyframes rvHue{to{filter:hue-rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.gm-reveal *{animation-duration:.01s!important;animation-delay:0s!important}}
.gm-mini{padding:4px 5px 6px}
.gm-mini-top{display:flex;justify-content:space-between;gap:4px;margin-bottom:4px;white-space:nowrap}
.gm-mini-top .gm-ic{width:16px;height:16px;vertical-align:-3px}
.gm-mini .gm-stage{height:120px;margin:0 0 4px}
.gm-mini .gm-bar{margin:2px 0 4px}
.gm-mini .gm-tap{padding:6px;font-size:.75rem!important;margin-top:4px}
.gm-mini .gm-tap .gm-ic{width:22px;height:22px}
.gm-wico{object-fit:contain;image-rendering:pixelated;vertical-align:middle;margin-right:6px}
.gm-uniq{border-color:#ff8ad8!important;box-shadow:0 0 10px rgba(255,138,216,.35),0 2px 0 #000!important}
/* ===== mine and forge scenes: the characters at work ===== */
.gm-scene{position:relative;height:120px;margin:0 0 8px;background:#0b0914 center bottom/auto 120px no-repeat;image-rendering:pixelated;overflow:hidden;border:2px solid #000;box-shadow:0 0 0 1px #6b4a1f}
.gm-worker{position:absolute;bottom:8px;width:56px;height:56px}
.gm-worker.flip{transform:scaleX(-1)}
.gm-worker .gm-art{width:56px!important;height:56px!important;background:none!important}
.gm-worker .gm-art:not(.gms-box){background:rgba(0,0,0,.25)!important;border-radius:6px}
.gm-tool{position:absolute;right:-12px;bottom:18px;width:26px;height:26px;image-rendering:pixelated;transform-origin:25% 85%;animation:gmSwing .9s ease-in-out infinite}
@keyframes gmSwing{0%,100%{transform:rotate(-60deg)}40%,52%{transform:rotate(28deg)}}
.gm-ghost{position:absolute;bottom:14px;width:44px;height:44px;border:2px dashed rgba(255,255,255,.25);border-radius:8px;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.4)}
.gm-ore{position:absolute;width:7px;height:7px;border:1px solid #000;box-shadow:0 0 6px currentColor;animation:gmOre 1.1s ease-out forwards;pointer-events:none}
@keyframes gmOre{0%{transform:translate(0,0);opacity:1}60%{opacity:1}100%{transform:translate(var(--dx,8px),-34px);opacity:0}}
.gm-scene .gm-tag{position:absolute;left:6px;top:6px;padding:2px 6px;background:rgba(5,4,10,.7);border:1px solid #6b4a1f;color:#f3d58a}
.gm-anvil{position:absolute;left:50%;bottom:22px;width:26px;height:26px;margin-left:-6px;image-rendering:pixelated}
.gm-smith{left:calc(50% - 66px)}
.gm-smith .gm-tool{animation-duration:.8s;right:-16px;bottom:16px}
.gm-spark{position:absolute;left:calc(50% + 4px);bottom:42px;width:3px;height:3px;background:#ffd54a;box-shadow:0 0 4px #ff9a2e;opacity:0;animation:gmSpark .8s ease-out infinite}
@keyframes gmSpark{0%,38%{opacity:0;transform:none}42%{opacity:1;transform:none}100%{opacity:0;transform:translate(var(--dx),var(--dy))}}
.gm-glow{position:absolute;right:0;bottom:0;width:120px;height:110px;background:radial-gradient(circle at 70% 70%,rgba(255,150,40,.35),transparent 65%);animation:gmGlowF 1.6s ease-in-out infinite alternate;pointer-events:none}
@keyframes gmGlowF{from{opacity:.6}to{opacity:1}}
.gm-scene.idle .gm-tool,.gm-scene.idle .gm-spark{animation-play-state:paused}
.gm-scene.idle .gm-tool{transform:rotate(-20deg)}
@media (prefers-reduced-motion:reduce){.gm-tool,.gm-spark,.gm-ore,.gm-glow{animation:none!important}}
.gm-rates{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));white-space:nowrap;gap:2px 8px;font-size:.8rem;margin:6px 0}
@keyframes gmIn{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
.gm-classes{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px}
.gm-classes button{text-align:left;font:inherit;font-size:.8rem;padding:8px;border-radius:10px;border:2px solid var(--line);background:var(--panel2);color:var(--fg);cursor:pointer}
.gm-classes button.on{border-color:var(--gold)}
.gm-in{width:100%;font:inherit;font-size:1rem;padding:9px 11px;border-radius:10px;border:1px solid var(--line);background:#0f0d1e;color:#fff}
.gm-ver{font:inherit;font-size:.7rem!important;background:var(--panel2);border:1px solid var(--line);color:var(--mut);border-radius:999px;padding:4px 8px;cursor:pointer;position:relative}
.gm-ver.new{color:#fff;border-color:var(--gold);box-shadow:0 0 8px var(--gold)}
.gm-ver.new::after{content:"";position:absolute;top:-3px;right:-3px;width:8px;height:8px;border-radius:50%;background:var(--bad)}
.gm-news .gm-card{width:min(520px,calc(100vw - 32px))!important;max-width:none!important;flex:0 0 auto;max-height:80vh;display:flex;flex-direction:column;color:#eeeaff}
.gm-news h3{font-size:.8rem!important;line-height:1.5;color:#ffe14a}
.gm-news h3 .gm-mut{font-size:.6rem!important;color:#a39fcc}
.gm-nlist{overflow-y:auto;min-height:0}
.gm-nlist summary{cursor:pointer;padding:6px 0;font-size:.65rem!important;line-height:1.6;color:#b4bdff}
.gm-nlist ul{list-style:none;margin:0 0 8px;padding:0;display:flex;flex-direction:column;gap:7px}
.gm-nlist li{font-family:system-ui,-apple-system,"Segoe UI",sans-serif!important;font-size:14px;line-height:1.45;color:#d9d5f5}
.gm-nlist li b{font-family:inherit!important;font-weight:700!important;color:#fff}
.gm-nlist li .gm-num{font-family:inherit!important;color:#ffcf5a;font-weight:700!important}
.gm-ntag{display:inline-block;font-size:.6rem!important;color:#0d0b18;border-radius:6px;padding:2px 5px;margin-right:6px;vertical-align:1px}
.gm-ov{position:fixed;inset:0;background:rgba(6,4,14,.85);z-index:60;display:flex;align-items:center;justify-content:center;padding:16px}
.gm-ov .gm-card{max-width:420px;width:100%}
/* ===== skin: stone panels, gold buttons, pixel icons ===== */
.gm{font-family:system-ui,sans-serif}
/* the whole game in the pixel font (it is wide: smaller sizes, more line height) */
.gm,.gm *,.gm-ov,.gm-ov *{font-family:"Press Start 2P",monospace!important;font-weight:400!important;letter-spacing:0}
.gm{font-size:.58rem;line-height:1.8}
.gm *:not(h3):not(.gm-tap):not(.gm-pop):not(.gm-rar):not(.gm-tabs button):not(.gm-nb):not(.gm-nl):not(.gm-nemo):not(.gm-new):not(.gm-worn):not(.gm-plus):not(.gm-pill):not(.gm-hname):not(.gm-lk):not(.gm-tmark):not(.gm-thumb):not(.gm-btn):not(.gm-res span){font-size:inherit!important}
.gm h3{font-size:.72rem!important}
.gm b,.gm strong{color:#fff}
.gm input,.gm select{font-size:.6rem}
.gm h3{font-size:.78rem;line-height:1.5}
.gm-res span{font-size:.62rem}
.gm-tabs button{font-size:.5rem!important}
.gm-btn{font-size:.62rem;line-height:1.5}
.gm-ic{width:22px;height:22px;object-fit:contain;vertical-align:-5px;image-rendering:auto}
.gm-ic.big{width:33px;height:33px;image-rendering:pixelated;vertical-align:middle}
.gm-card{background:none;border:22px solid transparent;border-image:url("${ui("panel.png")}") 22 fill round;border-radius:0;padding:2px 2px 4px;image-rendering:pixelated}
.gm-card h3{color:#f3d58a;text-shadow:0 2px 0 #0b0914}
.gm-res span{display:inline-flex;align-items:center;gap:6px;background:#14121f;border:2px solid #6b4a1f;border-radius:6px;box-shadow:inset 0 0 0 1px #000,0 2px 0 #000;padding:3px 10px 3px 6px}
.gm-tabs{gap:2px}
.gm-tabs button{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:64px;padding:6px 8px 5px;border-radius:6px 6px 0 0;border:2px solid #2c2850;border-bottom-color:#6b4a1f;background:#14121f;color:#a39fcc;font-size:.8rem}
.gm-tabs button .gm-ic{width:28px;height:28px;opacity:.6}
.gm-tabs button.on{background:#262147;color:#f3d58a;border-color:#6b4a1f;border-bottom-color:#262147}
.gm-tabs button.on .gm-ic{opacity:1}
/* bottom tab bar */
.gm{padding-bottom:0}
.gm .gm-tabs.gm-nav{position:sticky;bottom:0;z-index:40;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:0;overflow:visible;margin:10px -12px 0;padding:4px 2px calc(4px + env(safe-area-inset-bottom));background:#14121f;border-top:2px solid #6b4a1f;box-shadow:0 -4px 12px rgba(0,0,0,.5)}
.gm-tabs.gm-nav button{position:relative;min-width:0;padding:4px 0 2px;border:0;border-radius:6px;background:none;gap:1px}
.gm-tabs.gm-nav button.on{background:#262147}
.gm-tabs.gm-nav .gm-ic{width:24px;height:24px}.gm-nemo{font-size:18px!important;line-height:24px;font-family:system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif!important;opacity:.7}
.gm-tabs.gm-nav button.on .gm-nemo{opacity:1}
.gm-nl{font-size:.42rem!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.gm-nb{position:absolute;top:0;right:calc(50% - 22px);min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:#ff4d5e;color:#fff;font-size:.4rem!important;line-height:14px;text-align:center;box-sizing:border-box}
.gm-nb.new{background:#ffc94a;color:#2a1d00}
/* donjon */
.gm-acts{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:8px;align-items:stretch;margin-top:8px}
.gm-acts .gm-tap{margin:0}
.gm-mapbtn{font:inherit;color:#ece8ff;background:#221b44;border:2px solid #8a6bff;border-radius:8px;cursor:pointer;padding:6px}
.gm-mapbtn.on{background:#3a2f70}.gm-mapbtn small{color:#a39fcc}.gm-mapbtn:disabled{opacity:.6}
.gm-jbar{display:block;width:100%;margin:0 0 10px;text-align:left;font:inherit;color:#a39fcc;background:#14121f;border:2px solid #2c2850;border-radius:8px;padding:8px 10px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-jbar span{color:#ece8ff}
/* heroes */
.gm-thumbs{display:flex;gap:6px;overflow-x:auto;padding:4px 2px 8px;scrollbar-width:none}
.gm-thumb{position:relative;flex:0 0 auto;width:52px;height:52px;padding:0;border:2px solid #2c2850;border-radius:10px;background:#14121f;cursor:pointer;display:grid;place-items:center;overflow:visible}
.gm-thumb.on{border-color:#ffc94a;background:#262147}.gm-thumb.add{color:#ffc94a;font-size:1rem!important;border-style:dashed}
.gm-thumb .gm-nb{right:-5px;top:-5px}.gm-tmark{position:absolute;left:2px;bottom:0;font-style:normal;font-size:9px!important;color:#6fe0a0}
.gm-hhead{align-items:center;gap:10px}.gm-hname{font-size:.7rem!important;color:#ffc94a!important}
.gm-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}.gm-pill{padding:0 6px;border:1px solid;border-radius:999px;font-size:.45rem!important}
.gm-subtabs{display:flex;flex-wrap:wrap;gap:3px;margin:8px 0;padding:3px;border-radius:8px;background:#14121f}
.gm-subtabs button{flex:1 1 auto;font:inherit;padding:6px 6px;border:0;border-radius:6px;background:none;color:#a39fcc;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-subtabs button.on{background:#8a6bff;color:#fff}
.gm-doll{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.gm-doll .wide{grid-column:1/-1;display:grid}
.gm-dslot{display:flex;align-items:center;gap:6px;min-height:54px;padding:4px 6px;text-align:left;font:inherit;color:#ece8ff;background:#1f1b36;border:2px solid #2c2850;border-radius:10px;cursor:pointer;min-width:0}
.gm-dslot span{min-width:0;overflow:hidden;text-overflow:ellipsis}.gm-dslot small{color:#a39fcc}
.gm-dslot.empty{border-style:dashed;color:#a39fcc;background:#12101f}
/* bottom sheet */
.gm-veil{position:fixed;inset:0;z-index:50;background:rgba(6,4,14,.55)}
.gm-sheet.anim{animation:gmUp .18s ease-out}
.gm-sheet{position:fixed;left:50%;transform:translateX(-50%);bottom:0;z-index:51;width:min(560px,100%);max-height:72vh;overflow-y:auto;box-sizing:border-box;padding:10px 14px calc(12px + env(safe-area-inset-bottom));border-radius:18px 18px 0 0;background:#1f1b36;border:2px solid #ffc94a;border-bottom:0;display:flex;flex-direction:column;gap:8px}
@keyframes gmUp{from{transform:translate(-50%,40px);opacity:0}}
.gm-grip{display:block;width:44px;height:5px;border-radius:3px;background:#3a3366;align-self:center}
.gm-cmps{display:flex;flex-direction:column;gap:6px;overflow-y:auto}
.gm-cmp{display:flex;gap:8px;align-items:center;text-align:left;font:inherit;color:#ece8ff;background:#171428;border:2px solid #2c2850;border-radius:10px;padding:6px 8px;cursor:pointer}
.gm-cmp.on{background:#262147}.gm-cmp small{color:#a39fcc}
.gm-cmp .up,.gm-sheet .up{color:#6fe0a0}.gm-cmp .dn,.gm-sheet .dn{color:#ff8a8a}
.gm-sheet-a{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;position:sticky;bottom:0;background:#1f1b36;padding-top:4px}
/* bag */
.gm-chips{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0}
.gm-chips button{font:inherit;padding:5px 9px;border-radius:999px;border:1px solid #2c2850;background:#171428;color:#a39fcc;cursor:pointer}
.gm-chips button.on{background:#8a6bff;color:#fff;border-color:#8a6bff}
.gm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(54px,1fr));gap:7px}
.gm-cell{position:relative;aspect-ratio:1;padding:0;border:2px solid;border-radius:10px;background:#171428;display:grid;place-items:center;cursor:pointer}
.gm-cell.on{box-shadow:0 0 0 3px rgba(255,201,74,.5)}
.gm-new{position:absolute;top:-6px;right:-6px;padding:0 4px;height:13px;border-radius:7px;background:#ffc94a;color:#2a1d00;font-size:.36rem!important;line-height:13px}
.gm-worn{position:absolute;left:3px;bottom:1px;color:#6fe0a0;font-size:.42rem!important}
.gm-lk{position:absolute;right:2px;bottom:0;font-size:9px!important;font-family:system-ui,"Apple Color Emoji",sans-serif!important}
.gm-plus{position:absolute;left:3px;top:1px;color:#ffc94a;font-size:.4rem!important}
.gm-legend{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:8px;color:#a39fcc}
.gm-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:3px;vertical-align:-1px}
/* QOL: codex, glossary, settings, report, news */
.gm-kw{text-decoration:underline dotted #ffc94a;text-underline-offset:3px;cursor:help}
.gm-kwb{position:fixed;z-index:90;padding:8px 10px;border-radius:10px;background:#0d0b17;border:2px solid #ffc94a;color:#ece8ff;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.6)}
.gm-cxl{text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.gm-pw{color:#ffc94a}.gm-scaled{color:#ffe08a}
.gm-cx h4{margin:6px 0 2px;color:#ffc94a;font-size:.55rem!important}
.gm-cxn{font-size:.7rem!important}
.gm-tags{display:flex;flex-wrap:wrap;gap:4px}
.gm-ctag{font:inherit;padding:3px 7px;border-radius:6px;border:1px solid #3a3366;background:#171428;color:#ece8ff;cursor:pointer}
.gm-ctag.t2{background:#2a2540;color:#7cf5ff;border-color:#2f5a66;cursor:default}.gm-ctag.t3{background:#2a2414;color:#ffd27a;border-color:#6b4a1f;cursor:default}
.gm-cxbox{padding:8px 10px;border-radius:8px;background:#0d0b17;border:2px solid #3a3366;line-height:1.6}
.gm-cxf,.gm-cxs{margin:0;padding-left:16px;line-height:1.6}.gm-cxs li{color:#a39fcc}
.gm-cxh{padding:6px 8px;margin:4px 0;border-radius:8px;background:#171428;line-height:1.6}
.gm-cxlist{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.gm-cxrow{text-align:left;font:inherit;color:#ece8ff;background:#171428;border:1px solid #2c2850;border-left:4px solid;border-radius:8px;padding:6px 8px;cursor:pointer;line-height:1.5}
.gm-combo{padding:4px 0;line-height:1.6}.gm-combo.miss{color:#ffb4b4}
.gm-set{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.gm-set>span:first-child{min-width:120px;color:#a39fcc}
.gm-set input[type=range]{flex:1;min-width:120px}
.gm-sndbtn.wait{animation:gmPulse 1s ease-in-out infinite;border-color:#ffc94a}
@keyframes gmPulse{50%{box-shadow:0 0 0 4px rgba(255,201,74,.45)}}
.gm-repchip{display:block;width:100%;margin-top:8px;text-align:left;font:inherit;color:#6fe0a0;background:#14121f;border:2px solid #2c4a3a;border-radius:8px;padding:7px 10px;cursor:pointer}
.gm-repchip.bad{color:#ff9aa5;border-color:#5a2a33}
.gm-rep{padding:6px 0;border-bottom:1px solid #2c2850;line-height:1.6}.gm-rep .gm-dr{margin:3px 0}.gm-dn{color:#ff8a8a}
.gm-news{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(74px + env(safe-area-inset-bottom));z-index:60;max-width:92vw;font:inherit;color:#2a1d00;background:#ffc94a;border:0;border-radius:999px;padding:9px 14px;box-shadow:0 4px 14px rgba(0,0,0,.5);cursor:pointer;animation:gmUp .2s ease-out}
.gm-news.big{background:linear-gradient(90deg,#ff8ad8,#ffc94a);animation:gmUp .2s ease-out,gmPulse 1s 3}
.gm-offl{margin:8px 0;padding:8px;border-radius:8px;background:#14121f;line-height:1.6}.gm-offl .big{color:#ffa94d}
.gm-portbtn{display:block;width:100%;margin:8px 0;padding:0;border:2px solid #fff;border-radius:10px;overflow:hidden;background:#0d0b17;cursor:zoom-in;box-shadow:0 0 14px rgba(190,140,255,.5)}
.gm-portbtn img{display:block;width:100%;max-height:220px;object-fit:cover;object-position:center 20%;image-rendering:pixelated}
.gm-portov{display:flex;align-items:center;justify-content:center;cursor:zoom-out}.gm-portov img{width:min(92vw,92vh,768px);image-rendering:pixelated;border:3px solid #fff;border-radius:6px;box-shadow:0 0 30px rgba(190,140,255,.7)}
.gm-rv-roles{display:flex;gap:6px;justify-content:center;margin-top:8px}.gm-rv-roles .gm-role{font-size:.55rem!important}
.gm-role{padding:1px 6px;border:1px solid;border-radius:5px;font-size:.45rem!important}
.gm-num{color:#ffe08a;font-weight:700;white-space:nowrap}
.gm-trig{color:#9fd0ff}
.gm-con{color:#ff9a9a}
.gm-skills b,.gm-asc-n>b,.gm-cxrow>b{color:#f3d58a}
.gm-sp .gm-sprow{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px;margin-top:6px}
.gm-sp .gm-sprow span{display:flex;align-items:center;gap:4px;padding:2px 4px 2px 8px;border:1px solid var(--line);border-radius:10px;font-size:.55rem}
.gm-sp .gm-sprow span b{margin-right:auto}
.gm-sp .gm-sprow .gm-btn{padding:2px 8px;min-width:0;min-height:0}
.gm-mast{margin-top:8px;padding:6px 8px;border-radius:8px;background:#14121f;line-height:1.5}
.gm-masts{margin-top:6px}.gm-mrow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:4px 0}.gm-mrow.lock{opacity:.5}
.gm-mopt{font:inherit;text-align:left;padding:4px 6px;border-radius:6px;border:1px solid #3a3366;background:#171428;color:#ece8ff;cursor:pointer;flex:1 1 30%;min-width:90px}
.gm-mopt.on{border-color:#ffc94a;background:#2a2414;color:#ffc94a}.gm-mopt:disabled{cursor:default}
.gm-link{padding:5px 0;border-bottom:1px solid #2c2850;line-height:1.5}.gm-link.on b{color:#ffd27a}
.gm-toast.ok{background:#14301f;border-color:#6fe0a0}
.gm-snd .gm-sndbtn{min-width:34px;min-height:32px;font-family:system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif!important;font-size:16px!important;line-height:1}
.gm-up{position:absolute;right:4px;top:10px;color:#6fe0a0;font-size:.5rem!important}
.gm-sacbar{gap:6px;margin-bottom:8px}.gm-sacbar .gm-in{flex:1;min-width:140px}
.gm-cmpbox{padding:6px 8px;border-radius:8px;background:#171428;line-height:1.6}
.gm-bulkp{padding:8px;border-radius:8px;background:#171428;line-height:1.6;max-height:30vh;overflow:auto}
.gm-presets{gap:6px}
/* readable font (setting): long texts in a normal font */
body.gm-read .gm .gm-mut,body.gm-read .gm .gm-mut *,body.gm-read .gm .gm-sheet,body.gm-read .gm .gm-sheet *:not(.gm-btn):not(b):not(h4),body.gm-read .gm details>div,body.gm-read .gm .gm-log li,body.gm-read .gm .gm-cxrow,body.gm-read .gm .gm-cxrow *,body.gm-read .gm-ov p,body.gm-read .gm .gm-skills,body.gm-read .gm .gm-skills *,body.gm-read .gm-tinfo,body.gm-read .gm-tinfo *:not(.gm-btn){font-family:Nunito,system-ui,-apple-system,"Segoe UI",sans-serif!important;font-weight:700!important;font-size:14px!important;line-height:1.45!important}
.gm-btn,.gm-btn.alt,.gm-btn.gold{background:none;border:9px solid transparent;border-radius:0;border-image:url("${ui("btn-gold.png")}") 9 10 fill stretch;padding:0 6px;min-height:22px;color:#2a1606;text-shadow:0 1px 0 #f7e097;image-rendering:pixelated}
.gm-btn.alt{border-image-source:url("${ui("btn-alt.png")}");color:#fff;text-shadow:0 1px 0 #1a0b24}
.gm-btn:not(:disabled):active{transform:translateY(1px)}
.gm-tap{background:none;border:10px solid transparent;border-radius:0;border-image:url("${ui("btn-red.png")}") 9 10 fill stretch;box-shadow:none;padding:12px;font-size:1rem;text-shadow:0 2px 0 #3a0a12;image-rendering:pixelated;display:flex;align-items:center;justify-content:center;gap:10px}
.gm-tap:active{transform:translateY(2px);box-shadow:none}
.gm-bar{height:16px;border:4px solid transparent;border-radius:0;border-image:url("${ui("bar-frame.png")}") 4 fill stretch;background:none;image-rendering:pixelated}
.gm-bar>i{background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#ff8a7a,#d8434e 60%,#a12d3a)}
.gm-bar.xp>i{background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#c98ce0,#8a4fb0 60%,#5e2f80)}
.gm-unit{background:#14121f;border:2px solid #2c2850;border-radius:4px;box-shadow:0 2px 0 #000}
.gm-unit.team{border-color:#b8862e;box-shadow:0 2px 0 #000}
.gm-in,.gm-sel{border-radius:4px;border:2px solid #2c2850;background:#0b0914}
.gm-classes button{border-radius:4px;background:#14121f}
.gm-classes button.on{border-color:#e0b04a;background:#262147}
.gm-ov .gm-card{max-width:420px}
/* ===== dungeon scene: the team (left) hits the monster (right) ===== */
.gm-stage{position:relative;height:120px;margin:2px 0 8px;background:#0b0914 center bottom/auto 120px repeat-x;image-rendering:pixelated;overflow:hidden;border:2px solid #000;box-shadow:0 0 0 1px #6b4a1f}
.gm-heroes{position:absolute;left:6px;bottom:12px;display:flex;align-items:flex-end}
.gm-hero{position:relative;width:46px;height:48px;margin-right:-6px;transition:transform .12s ease-out}
.gm-hero:nth-child(even){bottom:-4px}
.gm-hero.lunge{transform:translateX(16px)}
.gm-hero img,.gm-hero .gms{position:absolute;left:0;bottom:0;width:48px;height:48px;image-rendering:pixelated}
.gm-hero .gm-ph{position:absolute;left:8px;bottom:0;width:30px;height:38px;border-radius:4px;display:flex;align-items:center;justify-content:center;font:700 12px system-ui;color:#0d0b18;box-shadow:0 2px 0 #000}
.gm-foe{position:absolute;right:10px;bottom:12px;transition:opacity .35s,transform .35s}
.gm-foe img{display:block;image-rendering:pixelated}
.gm-foe.boss img{width:auto;height:72px}
.gm-foe.hit img{animation:gmFoeHit .22s}
.gm-foe.dead{opacity:0;transform:translateY(10px)}
.gm-foe.atk{transform:translateX(-14px)}
.gm-thp{position:absolute;left:6px;top:20px;width:46%;height:14px;border:4px solid transparent;border-image:url("${ui("bar-frame.png")}") 4 fill stretch;image-rendering:pixelated}
.gm-thp>i{display:block;height:100%;background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#9ef08a,#4fbf6a 60%,#2f7d44);transition:width .25s}
.gm-thp.low>i{background:repeating-linear-gradient(90deg,transparent 0 9px,rgba(0,0,0,.35) 9px 10px),linear-gradient(180deg,#ffd27a,#e0902f 60%,#a85d1c)}
.gm-thp>span{position:absolute;left:0;right:0;top:-17px;white-space:nowrap;font:400 8px "Press Start 2P",monospace;color:#fff;text-shadow:0 1px 0 #000}
.gm-pop.hurt{color:#ff7a7a}.gm-pop.heal{color:#7dff8a}
@keyframes gmFoeHit{0%{transform:none}35%{transform:translateX(5px);filter:brightness(2.2)}100%{transform:none}}
.gm-pop{position:absolute;font:400 11px "Press Start 2P",monospace;color:#fff;text-shadow:0 2px 0 #000,1px 0 0 #000,-1px 0 0 #000;animation:gmPop 1.3s ease-out forwards;pointer-events:none;z-index:3}
.gm .gm-atkl{position:absolute;transform:translateX(-50%);white-space:nowrap;font:800 8px/1 Nunito,system-ui,sans-serif!important;padding:2px 4px;background:rgba(5,4,10,.8);border:1px solid #6b4a1f;pointer-events:none;z-index:4;animation:gmAtkl 1.3s ease-out forwards}
@keyframes gmAtkl{0%{opacity:0;margin-bottom:-4px}12%{opacity:1;margin-bottom:0}75%{opacity:1}100%{opacity:0;margin-bottom:6px}}
.gm-spdb{pointer-events:auto;background:#14121f;border:1px solid #6b4a1f;color:#f3d58a;font:400 7px/14px "Press Start 2P",monospace!important;height:16px;padding:0 4px;cursor:pointer;margin-left:auto}
.gm-spdb+.gm-fsb{margin-left:4px}
.gm-pop.tap{color:#ffd54a;font-size:13px}
@keyframes gmPop{0%{transform:translateY(0) scale(.6);opacity:1}15%{transform:translateY(-6px) scale(1.15)}70%{opacity:1}100%{transform:translateY(-30px);opacity:0}}
/* ================= v0.47 UI: pixel art, colour codes, readable text ================= */
.gm{--a-ok:#5fd36a;--a-buy:#ffc94a;--a-danger:#ff5a5a;--a-info:#5aa9ff}
.r-commun{--rc:#b9bdc9;--rf:url("${ui("rframe-commun.png")}")}.r-peu{--rc:#5fd36a;--rf:url("${ui("rframe-peu.png")}")}.r-rare{--rc:#4fa8ff;--rf:url("${ui("rframe-rare.png")}")}.r-epique{--rc:#b067ff;--rf:url("${ui("rframe-epique.png")}")}.r-leg{--rc:#ffb43a;--rf:url("${ui("rframe-leg.png")}")}.r-myth{--rc:#ff4f6d;--rf:url("${ui("rframe-myth.png")}")}.r-cel{--rc:#7ff3ff;--rf:url("${ui("rframe-cel.png")}")}.r-secret{--rc:#ffffff;--rf:url("${ui("rframe-secret.png")}")}
.gm .gm-px,.gm-px{--c:#3a3460;--pbg:#1b1830;background:var(--pbg);box-shadow:0 -2px 0 0 var(--c),0 2px 0 0 var(--c),-2px 0 0 0 var(--c),2px 0 0 0 var(--c),0 5px 0 0 #00000070;border:0;margin:2px}
/* action colours: green = validate/improve, gold = costs something, red = you lose something, blue = info/arrange */
.gm-btn.ok{border-image-source:url("${ui("btn-green.png")}")!important;color:#fff;text-shadow:0 1px 0 #0b2a10}
.gm-btn.info{border-image-source:url("${ui("btn-blue.png")}")!important;color:#fff;text-shadow:0 1px 0 #0a1a33}
.gm-btn.danger{border-image-source:url("${ui("btn-red.png")}")!important;color:#fff;text-shadow:0 1px 0 #3a0a12}
/* header that stays on screen: title + filters fixed, only the list scrolls */
.gm-stick{position:sticky;top:0;z-index:6;background:#100e1df2;margin:0 -2px 10px;padding:8px 6px 8px;border-bottom:3px solid #2a2540;backdrop-filter:blur(2px)}
.gm-ttl{display:flex;align-items:baseline;gap:8px;margin:2px 2px 8px}
.gm .gm-ttl b{font-size:.8rem!important;color:#ffe9a8;text-shadow:2px 2px 0 #000}
.gm .gm-ttl span,.gm .gm-hint{font:700 13px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm-tools{gap:8px;align-items:center;margin:4px 0}
.gm-tools .gm-in{flex:1;min-width:120px}
.gm-selw{display:flex;align-items:center;gap:6px;flex:1}
.gm .gm-selw span{font:700 13px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm-selw .gm-sel{flex:1}
.gm-fchips{display:flex;gap:8px;overflow-x:auto;padding:4px 3px 6px;margin-top:4px;scrollbar-width:none}
.gm-fchips::-webkit-scrollbar{display:none}
.gm .gm-fchips button{flex:0 0 auto;display:inline-flex;align-items:center;gap:5px;padding:4px 8px;cursor:pointer;font:800 12.5px Nunito,system-ui,sans-serif!important;color:#e6e1ff}
.gm-fchips button img{width:14px;height:14px;image-rendering:pixelated}
.gm-fchips button.on{--c:#ffe9a8;--pbg:#2c2650}
.gm-rdot{width:10px;height:10px;display:inline-block;background:var(--rc);box-shadow:0 0 0 1px #000}
/* responsive grid: 4 thumbnails on a phone, up to 6 on a big screen */
.gm-vgrid{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(max(72px,calc((100% - 50px) / 6)),1fr))}
.gm-vgrid.four{grid-template-columns:repeat(4,1fr);gap:8px}
.gm-v{position:relative;padding:0;border:0;background:none;cursor:pointer;color:inherit;min-width:0;text-align:center}
.gm-vfr{position:relative;display:block;aspect-ratio:1/1.04;background:radial-gradient(circle at 50% 38%,color-mix(in srgb,var(--rc) 38%,#1b1830) 0 28%,#15122a 72%);overflow:hidden;image-rendering:pixelated}
.gm-vfr:before{content:"";position:absolute;inset:0;background-image:linear-gradient(45deg,#fff0 25%,#ffffff0c 25% 50%,#fff0 50% 75%,#ffffff0c 75%);background-size:4px 4px}
.gm-vfr:after{content:"";position:absolute;inset:0;background:var(--rf) center/100% 100% no-repeat;image-rendering:pixelated;z-index:3;pointer-events:none}
.gm-vimg{position:absolute;left:50%;bottom:13%;transform:translateX(-50%);width:78%;image-rendering:pixelated;z-index:1;display:flex;justify-content:center}
.gm-vel{position:absolute;top:9%;left:9%;width:16px;height:16px;z-index:4;image-rendering:pixelated;filter:drop-shadow(1px 1px 0 #000)}
.gm .gm-vlv{position:absolute;left:8%;right:8%;bottom:7%;z-index:4;background:#0b0a16e0;color:#fff;font-size:.42rem!important;line-height:1.9;border-top:2px solid var(--rc)}
.gm .gm-vst{position:absolute;top:8%;right:9%;z-index:4;font-size:.42rem!important;color:#ffd166;text-shadow:1px 1px 0 #000;letter-spacing:-2px}
.gm .gm-vst.big{position:static;font-size:.62rem!important;letter-spacing:0;margin-top:4px}
.gm .gm-vtm{position:absolute;top:24%;right:9%;z-index:4;font-size:.38rem!important;color:#0b0a16;background:var(--a-ok);padding:2px 2px 1px;box-shadow:0 0 0 2px #0b0a16}
.gm .gm-vdot{position:absolute;top:24%;left:9%;z-index:4;font-size:.42rem!important;color:#fff;background:var(--a-danger);padding:2px 4px 1px;box-shadow:0 0 0 2px #0b0a16}
.gm .gm-vnm{display:block;margin-top:4px;font:800 12px Nunito,system-ui,sans-serif!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#e9e5ff}
.gm-v.pick .gm-vfr{outline:3px dashed #ffe9a8;outline-offset:2px}
.gm-v.add .gm-vplus{position:absolute;inset:0;display:grid;place-items:center;font-size:1.4rem!important;color:#ffd166;z-index:2}
.gm-v:disabled{opacity:.5}
.gm-v:not(:disabled):active .gm-vfr{transform:translateY(2px)}
.gm-vfr.r-cel:before,.gm-iic.r-cel:before{background:radial-gradient(#fff 0 1px,#0000 1.5px) 14% 22%/100% 100% no-repeat,radial-gradient(#7ff3ff 0 1.5px,#0000 2px) 80% 30%/100% 100% no-repeat,radial-gradient(#fff 0 1px,#0000 1.5px) 30% 62%/100% 100% no-repeat,radial-gradient(#7ff3ff 0 1px,#0000 1.5px) 86% 70%/100% 100% no-repeat;animation:gmTwinkle 1.6s steps(1) infinite}
@keyframes gmTwinkle{50%{opacity:.25}}
.gm-vfr.r-secret:before,.gm-iic.r-secret:before{content:"";position:absolute;inset:0;background:conic-gradient(from 40deg at 50% 40%,#ff9ad5,#9ad1ff,#b7ffb0,#fff6a3,#ff9ad5);opacity:.6;animation:gmPrism 3s steps(12) infinite}
.gm .gm-rbadge.r-secret{background:linear-gradient(90deg,#ff9ad5,#9ad1ff,#b7ffb0,#fff6a3);animation:gmPrism 3s steps(12) infinite}
@keyframes gmPrism{to{filter:hue-rotate(360deg)}}
.gm-teamstrip{--c:#5a4c2a;--pbg:#17142a;padding:8px;margin:2px 2px 14px}
.gm .gm-tslab{display:flex;justify-content:space-between;margin-bottom:6px;color:#ffe9a8;font-size:.45rem!important}
.gm-vgrid.arranging .gm-v{cursor:grab;animation:gmWiggle .5s steps(2) infinite}
@keyframes gmWiggle{50%{transform:rotate(-1.5deg)}}
.gm-ghost{opacity:.92;transform:rotate(-3deg) scale(1.06);filter:drop-shadow(0 10px 12px #000a);list-style:none}
.gm-dragsrc{opacity:.25}
.gm-dropat{outline:3px solid #8a6bff;outline-offset:3px}
/* heroes: grid OR sheet on a phone, both side by side on a wide screen */
.gm-heroes2 .gm-hsheet2{display:none}
.gm-heroes2.open .gm-hlist{display:none}
.gm-heroes2.open .gm-hsheet2{display:block}
@media (min-width:900px){.gm-heroes2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}.gm-heroes2 .gm-hsheet2,.gm-heroes2.open .gm-hlist{display:block}.gm-heroes2 .gm-hsheet2{position:sticky;top:8px}#gm-hback{display:none}}
.gm-hsheet2{background:#13112380;padding-bottom:8px}
.gm-splash{position:relative;height:min(64vw,320px);overflow:hidden;border-bottom:4px solid #0b0a16;background:#15122a}
.gm-spart{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 20%;image-rendering:pixelated}
.gm-spph{position:absolute;inset:0;background:url("${ui("hero-backdrop.png")}") center/cover;image-rendering:pixelated}
.gm-spph:before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--elc) 30%,transparent);mix-blend-mode:color}
.gm-spbig{position:absolute;left:50%;bottom:16%;width:min(46vw,190px);transform:translateX(-50%);image-rendering:pixelated;filter:drop-shadow(0 8px 0 #0006)}
.gm .gm-spsoon{position:absolute;right:8px;bottom:30px;z-index:2;font:700 11px Nunito,system-ui,sans-serif!important;color:#d9d3ff;background:#0b0a16b0;padding:2px 6px}
.gm-splash:after{content:"";position:absolute;inset:0;background:linear-gradient(#0000 55%,#100e1d 98%);pointer-events:none}
.gm .gm-back{position:absolute;top:10px;left:10px;z-index:3;padding:6px 8px;cursor:pointer;color:#fff;--pbg:#0b0a16d0}
.gm .gm-zoom{position:absolute;top:44px;right:10px;z-index:3;padding:4px 7px;cursor:pointer;color:#fff;--pbg:#0b0a16d0}
.gm .gm-rbadge{position:absolute;top:10px;right:10px;z-index:3;padding:5px 7px;font-size:.45rem!important;color:#0b0a16;background:var(--rc);box-shadow:0 0 0 3px #0b0a16}
.gm-idc{position:relative;z-index:4;display:flex;gap:10px;align-items:flex-end;margin:-86px 8px 0}
.gm-chibi{width:96px;height:96px;flex:0 0 auto;position:relative;display:flex;align-items:flex-end;justify-content:center}
.gm-chibi>img{width:96px;image-rendering:pixelated;animation:gmBob 1.2s steps(2) infinite}
.gm-chibi:after{content:"";position:absolute;left:22px;right:22px;bottom:-2px;height:7px;background:#0008;border-radius:50%;z-index:-1}
@keyframes gmBob{50%{transform:translateY(-4px)}}
.gm-who{flex:1;min-width:0;padding-bottom:4px}
.gm .gm-who .gm-hname{font-size:.9rem!important;text-shadow:3px 3px 0 #000;color:#fff;display:block;margin-bottom:6px}
.gm .gm-whosub{display:flex;gap:6px;align-items:center;font:800 13px Nunito,system-ui,sans-serif!important;color:#e3dcff;text-shadow:1px 1px 0 #000}
.gm-whosub img{width:16px;height:16px;image-rendering:pixelated}
.gm-hsheet2>.gm-pills,.gm-hsheet2>.gm-row,.gm-hsheet2>.gm-mut,.gm-hsheet2>.gm-subtabs,.gm-hsheet2>.gm-hbody,.gm-hsheet2>.gm-bar,.gm-hsheet2>div:not(.gm-splash):not(.gm-idc){margin-left:8px;margin-right:8px}
.gm-sbars{--pbg:#17142a;padding:10px 10px 4px;margin:4px 2px 12px!important}
.gm-srow{display:grid;grid-template-columns:18px 88px 52px 1fr;gap:8px;align-items:center;margin-bottom:8px}
.gm-srow img{width:16px;height:16px;image-rendering:pixelated}
.gm .gm-srow span{font:800 13px Nunito,system-ui,sans-serif!important}
.gm .gm-srow b{text-align:right;font-size:.55rem!important}
.gm-sbar{position:relative;height:12px;border:4px solid transparent;border-image:url("${ui("bar-frame.png")}") 4 fill stretch;image-rendering:pixelated;display:block}
.gm-sbar>i{position:absolute;left:-1px;top:-1px;bottom:-1px;max-width:calc(100% + 2px);background:repeating-linear-gradient(90deg,var(--f) 0 6px,color-mix(in srgb,var(--f) 65%,#000) 6px 8px)}
/* pixel sub-tabs */
.gm .gm-subtabs,.gm-ptabs{display:flex;gap:0;padding:0;border-radius:0;background:#191630;margin:8px 0}
.gm .gm-subtabs button,.gm-ptabs button{flex:1 1 auto;border:0;border-radius:0;background:none;color:#8c86b8;padding:9px 4px 7px;cursor:pointer;box-shadow:inset 0 -3px 0 #2a2540;display:flex;flex-direction:column;align-items:center;gap:4px}
.gm .gm-subtabs button.on,.gm-ptabs button.on{background:#2c2650;color:#ffe9a8;box-shadow:inset 0 -3px 0 #ffe9a8}
/* older segmented buttons and chips in the pixel style too */
.gm .gm-seg{display:inline-flex;gap:0;background:#191630;border-radius:0;padding:0;border:0}
.gm .gm-seg button{border:0;border-radius:0;background:none;color:#8c86b8;padding:8px 10px 6px;box-shadow:inset 0 -3px 0 #2a2540;cursor:pointer}
.gm .gm-seg button.on{background:#2c2650;color:#ffe9a8;box-shadow:inset 0 -3px 0 #ffe9a8}
.gm .gm-pull2{border:0!important;background:none!important;padding:4px!important}
.gm .gm-pull2 .gm-vfr{width:76px;margin:0 auto 4px}
.gm .gm-chips button{border-radius:0;border:0;background:#1b1830;color:#e6e1ff;box-shadow:0 -2px 0 #3a3460,0 2px 0 #3a3460,-2px 0 0 #3a3460,2px 0 0 #3a3460;margin:2px 3px;font:800 12.5px Nunito,system-ui,sans-serif!important}
.gm .gm-chips button.on{background:#2c2650;color:#ffe9a8;box-shadow:0 -2px 0 #ffe9a8,0 2px 0 #ffe9a8,-2px 0 0 #ffe9a8,2px 0 0 #ffe9a8}
.gm .gm-ptabs i{font:800 12px Nunito,system-ui,sans-serif!important;font-style:normal;color:#a39fcc}
/* bag rows */
.gm-ilist{display:flex;flex-direction:column;gap:12px;padding:2px}
.gm .gm-irow{--c:var(--rc);display:flex;gap:10px;align-items:center;padding:8px;cursor:pointer;text-align:left;color:inherit;width:auto}
.gm .gm-irow.on{--pbg:#2c2650}
.gm-iic{position:relative;width:50px;height:50px;flex:0 0 auto;display:grid;place-items:center;background:color-mix(in srgb,var(--rc) 25%,#15122a)}
.gm-iic:after{content:"";position:absolute;inset:0;background:var(--rf) center/100% 100% no-repeat;image-rendering:pixelated}
.gm-it{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.gm .gm-in2{color:var(--rc);font-size:.55rem!important;line-height:1.6;text-shadow:1px 1px 0 #000}
.gm .gm-il{font:700 12.5px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm .gm-il b{font:400 .55rem "Press Start 2P",monospace!important}
.gm-pow{color:#ffc94a!important}.gm-plusv{color:#5fd36a!important}
.gm-tags{display:flex;flex-wrap:wrap;gap:6px;padding:2px}
.gm .gm-itag{font:800 11px Nunito,system-ui,sans-serif!important;padding:0 4px;background:#0f0d1c;box-shadow:0 -2px 0 currentColor,0 2px 0 currentColor,-2px 0 0 currentColor,2px 0 0 currentColor}
.gm-iside{display:flex;flex-direction:column;align-items:center;gap:4px;flex:0 0 auto}
.gm-iown{width:30px;height:30px;display:grid;place-items:center;background:#15122a;box-shadow:0 0 0 2px var(--a-ok)}
.gm-iown img{width:28px;image-rendering:pixelated}
.gm .gm-icnt{font-size:.6rem!important;color:#ffe9a8}
.gm .gm-handle{font:800 16px Nunito,system-ui,sans-serif!important;color:#6d6896}
.gm .gm-up2{color:#6fe0a0;font-size:.5rem!important}
.gm .gm-lk2{font-family:system-ui,"Apple Color Emoji",sans-serif!important;font-size:12px!important}
#gm-ilist[data-arr] .gm-irow{cursor:grab}
/* ---- v0.48 Forge / Enchanteur / Mine ---- */
.gm-oreic{image-rendering:pixelated!important;vertical-align:-5px}
.gm .gm-fstep{--pbg:#17142a;padding:10px 10px 8px;margin:4px 2px 14px}
.gm .gm-fstep>h4{display:flex;align-items:center;gap:8px;margin:0 0 10px;color:#ffe9a8;font-size:.55rem!important}
.gm .gm-fstep>h4 i{font-style:normal;display:grid;place-items:center;min-width:22px;height:22px;background:#ffe9a8;color:#1b1830;font-size:.5rem!important;box-shadow:0 0 0 2px #0b0a16}
.gm .gm-fstep>h4 small{font:700 12px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm-ftypes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px}
.gm-ftypes.four{grid-template-columns:repeat(4,minmax(0,1fr))!important}
.gm-ftypes{grid-template-columns:repeat(3,minmax(0,1fr))}
.gm .gm-ftile span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (min-width:560px){.gm-ftypes{grid-template-columns:repeat(6,1fr)}}
.gm .gm-ftile{display:flex;flex-direction:column;align-items:center;gap:5px;padding:8px 4px;cursor:pointer;color:#e6e1ff;font:800 12px Nunito,system-ui,sans-serif!important}
.gm .gm-ftile.on{--c:#ffe9a8;--pbg:#2c2650;color:#ffe9a8}
.gm .gm-ftile img{width:32px;height:32px;image-rendering:pixelated}
.gm .gm-models{display:grid;grid-template-columns:1fr;gap:10px}
@media (min-width:560px){.gm .gm-models{grid-template-columns:1fr 1fr}}
.gm .gm-model{display:flex;gap:8px;align-items:center;text-align:left;padding:7px 8px;cursor:pointer;border:0!important;border-radius:0!important;color:#e6e1ff}
.gm .gm-model.on{--c:#ffc94a;--pbg:#2a2440}
.gm .gm-model b{font-size:.5rem!important}
.gm-skt{margin:10px 2px 0}
.gm-mchips{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.gm .gm-mchip{display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px;cursor:pointer;color:#e6e1ff}
.gm .gm-mchip b{font-size:.36rem!important;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.gm .gm-mchip small{font:700 10px Nunito,system-ui,sans-serif!important;color:#a39fcc;display:flex;gap:2px;align-items:center;flex-wrap:wrap;justify-content:center}
.gm .gm-mchip.on{--c:#ffe9a8;--pbg:#2c2650}
.gm .gm-mchip.poor{opacity:.55}
.gm-cslots{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:6px}
.gm .gm-cslot{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:74px;padding:6px 4px;text-align:center;--c:#4a4370;--pbg:#120f22;cursor:pointer}
.gm .gm-cslot.full{--c:var(--rc);--pbg:#1b1830}
.gm .gm-cslot>span{font:800 11.5px Nunito,system-ui,sans-serif!important;color:#cfc9ff;line-height:1.2}
.gm .gm-cplus{font:400 1rem "Press Start 2P",monospace!important;color:#6d6896!important}
.gm .gm-cslot select{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
.gm .gm-fres{--c:#ffc94a;--pbg:#211b10;padding:10px;margin:6px 2px 12px;display:flex;flex-direction:column;gap:8px}
.gm .gm-fresq{font:700 13px Nunito,system-ui,sans-serif!important}
.gm .gm-fresq b{font:400 .55rem "Press Start 2P",monospace!important}
.gm-fresl{display:flex;flex-wrap:wrap;gap:8px;padding:2px}
.gm-fcost{display:flex;flex-wrap:wrap;gap:10px;padding:2px}
.gm .gm-fcost>span{padding:4px 8px;--pbg:#120f22;font-size:.5rem!important;display:inline-flex;gap:6px;align-items:center}
.gm .gm-btn.gm-big{width:100%;min-height:52px;font-size:.7rem!important}
.gm .gm-fjob{--pbg:#17142a;padding:10px;margin:8px 2px}
.gm-flinks{flex-wrap:wrap;gap:8px;margin-top:4px}
.gm-kinds{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px}
.gm .gm-kind{display:flex;flex-direction:column;gap:4px;text-align:left;padding:8px;cursor:pointer;color:#e6e1ff}
.gm .gm-kind b{font-size:.5rem!important}
.gm .gm-kind span{font:700 12px Nunito,system-ui,sans-serif!important;color:#a39fcc;line-height:1.3}
.gm .gm-kind.on{--c:#ffe9a8;--pbg:#2c2650}
.gm .gm-set{--c:#5a3a52;--pbg:#1b1426;padding:8px;margin:8px 2px}
.gm-setn{display:flex;gap:4px}.gm-setn i{width:10px;height:10px;background:#2a2540;box-shadow:0 0 0 1px #000}.gm-setn i.on{background:#ff8ad8}
.gm .gm-setb{font:700 12.5px/1.4 Nunito,system-ui,sans-serif!important;color:#8c86b8;margin-top:5px}
.gm .gm-setb b{display:inline-grid;place-items:center;width:18px;height:18px;margin-right:4px;background:#2a2540;color:#a39fcc;font:400 .45rem "Press Start 2P",monospace!important}
.gm .gm-setb.on{color:#eeeaff}.gm .gm-setb.on b{background:#ff8ad8;color:#1b1426}
.gm-etiles{display:flex;gap:10px;overflow-x:auto;padding:4px 3px 10px;margin-bottom:6px;scrollbar-width:none}
.gm .gm-etile{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:64px;padding:6px 4px;--pbg:#17142a}
.gm .gm-etile b{font-size:.55rem!important;color:#fff}
.gm .gm-etile small{font:800 11px Nunito,system-ui,sans-serif!important;white-space:nowrap}
.gm .gm-etile.zero{opacity:.45}
.gm .gm-etarget{cursor:default;position:relative}
.gm .gm-epick{position:absolute;right:6px;top:6px;width:34px;padding:2px;opacity:.85;font-size:0!important;background:#2c2650 url("${ui("icon-equipe.png")}") center/18px no-repeat}
.gm-eslots{display:flex;flex-direction:column;gap:12px;margin-bottom:10px}
.gm .gm-eslot{display:flex;gap:10px;align-items:flex-start;padding:8px;--pbg:#17142a}
.gm .gm-eslot.empty{--c:#3a3460;--pbg:#120f22;align-items:center;flex-wrap:wrap}
.gm .gm-eno{flex:0 0 auto;display:grid;place-items:center;width:22px;height:22px;background:var(--c);color:#0b0a16;font-size:.45rem!important}
.gm-ebody{flex:1;min-width:0}
.gm .gm-etext{font:700 13px/1.4 Nunito,system-ui,sans-serif!important;color:#d9d5f5;margin:4px 0}
.gm-eapply{display:flex;gap:8px;flex:1 1 100%;margin-top:6px}
.gm-eapply .gm-sel{flex:1}
.gm-ores{display:flex;flex-direction:column;gap:12px;margin-bottom:8px}
.gm .gm-orow{--c:color-mix(in srgb,var(--oc) 55%,#2a2540);--pbg:#17142a;display:flex;gap:10px;align-items:center;padding:7px 8px}
.gm .gm-orow.locked{opacity:.5;--c:#2a2540}
.gm .gm-orow img{width:30px;height:30px}
.gm-oinfo{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.gm .gm-oinfo b{font-size:.5rem!important}
.gm .gm-orate{font-size:.45rem!important;color:#7ee081}
.gm .gm-oinfo small{font:700 12px Nunito,system-ui,sans-serif!important}
.gm-ups{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.gm .gm-mup{display:flex;flex-direction:column;align-items:center;gap:5px;padding:10px 6px;text-align:center;--pbg:#17142a}
.gm .gm-upi{font:400 20px system-ui,"Apple Color Emoji",sans-serif!important}
.gm .gm-mup>b{font-size:.5rem!important;color:#ffe9a8}
.gm .gm-uplv{font-size:.5rem!important;color:#fff}.gm .gm-uplv small{font-size:.4rem!important;color:#8c86b8}
.gm .gm-mup .gm-mut{font-size:12px!important;line-height:1.3!important}
.gm .gm-mup .gm-btn{width:100%;margin-top:auto}
/* ---- v0.48 Gacha ---- */
.gm-pulls3{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(max(70px,calc((100% - 48px) / 5)),1fr))}
.gm-pull3{display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;animation:gmIn .35s ease both;min-width:0}
.gm-pull3 .gm-vfr{width:100%}
.gm-pull3.big .gm-vfr{filter:drop-shadow(0 0 8px var(--rc))}
.gm .gm-prar{font-size:.36rem!important}
.gm .gm-pnew{font-size:.36rem!important;color:#0b0a16;background:#5fd36a;padding:2px 3px 1px}
.gm .gm-pdup{font:700 11px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm-evs{display:flex;flex-direction:column;gap:14px;margin:4px 0 14px}
.gm .gm-evb{--pbg:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,#1b1830),#141126 70%);display:flex;gap:12px;align-items:center;padding:10px}
.gm .gm-evb.secret{--pbg:linear-gradient(90deg,#3a2140,#1b1630 70%)}
.gm-evart{width:84px;flex:0 0 auto}
.gm-evt{display:flex;flex-direction:column;gap:4px;min-width:0}
.gm .gm-evtag{font-size:.36rem!important;color:#ffd166}
.gm .gm-evn{font-size:.6rem!important;color:#fff;text-shadow:2px 2px 0 #000}
.gm .gm-evu{font:800 13px Nunito,system-ui,sans-serif!important}
.gm .gm-evu b{font:400 .5rem "Press Start 2P",monospace!important}
.gm .gm-gpull{--c:#ffc94a;--pbg:#1f1a10;padding:12px;margin:4px 2px 14px;display:flex;flex-direction:column;gap:12px;align-items:stretch}
.gm-orbs{display:flex;align-items:center;justify-content:center;gap:10px}
.gm .gm-orbs b{font-size:1rem!important;color:#d7a8ff;text-shadow:2px 2px 0 #000}
.gm .gm-orbs span{font:800 14px Nunito,system-ui,sans-serif!important;color:#a39fcc}
.gm-gbtns{gap:10px}.gm-gbtns .gm-btn{flex:1;display:flex;flex-direction:column;gap:4px;align-items:center}
.gm .gm-gbtns small{font-size:.42rem!important;display:flex;align-items:center;gap:4px}
.gm-pity{display:flex;flex-direction:column;gap:6px}
.gm .gm-pity span{font:700 13px Nunito,system-ui,sans-serif!important}
.gm .gm-pity b{font:400 .55rem "Press Start 2P",monospace!important;color:#ffd166}
.gm-rates2{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-bottom:8px}
.gm .gm-rate{display:flex;align-items:center;gap:6px;padding:5px 7px;--pbg:#17142a}
.gm .gm-rate b{font-size:.42rem!important;flex:1}
.gm .gm-rate span{font-size:.45rem!important;color:#fff;white-space:nowrap}

.gm .gm-subtabs button{flex:1 1 0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.45rem!important}
.gm .gm-in{font:700 14px Nunito,system-ui,sans-serif!important}
.gm-chibi .gm-art,.gm-spbig .gm-art{background:none!important;box-shadow:none!important}
.gm-spbig .gm-art{display:block;margin:0 auto}
@media (prefers-reduced-motion:reduce){.gm-hero,.gm-foe{transition:none}.gm-foe.hit img,.gm-pop{animation-duration:.01s}}
`;
  document.head.appendChild(st);
  // readable font for texts (pixel font stays for titles, buttons and numbers)
  if (!document.getElementById("gm-nunito")) { const lf = document.createElement("link"); lf.id = "gm-nunito"; lf.rel = "stylesheet"; lf.href = "https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800&display=swap"; document.head.appendChild(lf); }

  // ---------- art (placeholder until sprites exist) ----------
  const artCache = {}; // url -> true (ok) / false (missing)
  // Out of combat (here on the phone) the small version of an animated sprite is used
  // (sheet "mini" in sprites/<name>.json); see lib/sprite.js. 48 px = 2x the 24 px mini.
  function unitArt(u, size) {
    size = size || 48;
    const color = R.classColor(u.cls);
    const initials = (u.className || u.cls || "?").split(/[\s-]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    const file = u.art ? u.art : "class-" + R.familyOf(u.cls) + ".png";
    const url = "/games/gachamax/sprites/" + encodeURIComponent(file);
    const ph = `<span class="gm-art" style="width:${size}px;height:${size}px;background:${color}">${esc(initials)}</span>`;
    if (artCache[url] === false) return ph;
    return `<span class="gm-art" style="width:${size}px;height:${size}px;background:${color}"><img src="${url}" alt="" data-gms="${esc(file)}" data-size="${size}" data-mini="1" onload="this.parentNode&&this.parentNode.classList.add('gms-box')" onerror="this.parentNode.textContent='${esc(initials)}';window.__gmArtMiss&&window.__gmArtMiss('${url}')"></span>`;
  }
  window.__gmArtMiss = (url) => { artCache[url] = false; };

  function toast(msg, ok) {
    if ([...document.querySelectorAll(".gm-toast")].some((x) => x.textContent === msg)) return; // same message already shown
    const t = document.createElement("div");
    t.className = "gm-toast" + (ok ? " ok" : ""); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  // NEWS: everything new since the last update in ONE bubble ("+3 objets · +2 niveaux"),
  // a tap opens the bag. Big finds also vibrate the phone (setting).
  let newsEl = null, newsAcc = { items: 0, levels: 0, big: 0, other: 0 }, newsTimer = 0;
  function news(fresh) {
    if (!fresh.length) return;
    let big = 0;
    fresh.forEach((l) => {
      if (/^(Arme trouvée|Armure trouvée|Joyau trouvé|ARME UNIQUE|ARMURE UNIQUE|RENOMMÉ)/.test(l.text)) newsAcc.items++;
      if (/^(ARME|ARMURE) UNIQUE|^RENOMMÉ/.test(l.text)) { newsAcc.big++; big = 2; }
      if (/passe niveau/.test(l.text)) { newsAcc.levels++; big = Math.max(big, 1); }
      if (/[Gg]ardien.*(vaincu|battu)|réussit l'Épreuve/.test(l.text)) big = 2;
      if (/^Lien découvert/.test(l.text)) { newsAcc.link = l.text.replace(/^Lien découvert : /, ""); big = 2; }
    });
    if (big === 2) buzz([60, 40, 120]); else if (big === 1) buzz(40);
    const parts = [];
    if (newsAcc.link) parts.push("✨ Lien découvert : " + newsAcc.link);
    if (newsAcc.big) parts.push("★ " + newsAcc.big + " objet(s) rare(s) !");
    if (newsAcc.items) parts.push("+" + newsAcc.items + " objet(s)");
    if (newsAcc.levels) parts.push("+" + newsAcc.levels + " niveau(x)");
    if (!parts.length || mini()) return;
    if (!newsEl || !newsEl.isConnected) { newsEl = document.createElement("button"); newsEl.className = "gm-news"; document.body.appendChild(newsEl);
      newsEl.onclick = () => { newsEl.remove(); newsAcc = { items: 0, levels: 0, big: 0, other: 0 }; if (newsEl.dataset.items) { tab = "sac"; sacFilter = "new"; sheet = null; render(); } }; }
    newsEl.textContent = parts.join(" · ") + (newsAcc.items ? " ›" : "");
    newsEl.dataset.items = newsAcc.items ? "1" : "";
    newsEl.classList.toggle("big", !!newsAcc.big);
    clearTimeout(newsTimer);
    newsTimer = setTimeout(() => { if (newsEl) newsEl.remove(); newsAcc = { items: 0, levels: 0, big: 0, other: 0 }; }, 5000);
  }
  // ---------- data from the server ----------
  socket.on("gm:state", (d) => {
    // to hear what is new (level up, forge done…): both journals, compared by time + text
    const prevLog = V ? (V.log || []).concat(V.lootLog || []) : null;
    V = d.view; lastAt = Date.now();
    if (d.info) { info = d.info; TD = null; } // TD: unpacked tree (rebuilt from the new info)
    if (d.pull) {
      pullResult = d.pull; tab = "gacha";
      // the sound of the best unit of the pull
      const best = d.pull.reduce((m, p) => Math.max(m, R.rarityOf(p.rarity).rank), 0);
      const rid = ["commun", "rare", "epique", "legendaire"].find((id) => R.RARITY[id] && R.RARITY[id].rank === best) || (best >= R.RARITY.mythique.rank ? "mythique" : "commun");
      sfx("pull", { exact: true }); setTimeout(() => sfx("reveal-" + rid, { exact: true }), 700);
      reveal(d.pull);
    }
    if (prevLog && V) {
      const fresh = (V.log || []).concat(V.lootLog || []).filter((l) => !prevLog.some((o) => o.at === l.at && o.text === l.text));
      if (fresh.some((l) => /passe niveau/.test(l.text))) sfx("levelup", { exact: true });
      if (fresh.some((l) => /^Forge : .* terminée/.test(l.text))) sfx("craft", { exact: true });
      if (fresh.some((l) => /réussit l'Épreuve/.test(l.text))) sfx("trial", { exact: true });
      if (fresh.some((l) => /^(ARME|ARMURE) UNIQUE/.test(l.text))) sfx("reveal-legendaire", { exact: true });
      else if (fresh.some((l) => /^RENOMMÉ/.test(l.text))) sfx("reveal-epique", { exact: true });
    }
    if (prevLog && V) news((V.log || []).concat(V.lootLog || []).filter((l) => !prevLog.some((o) => o.at === l.at && o.text === l.text)));
    if (d.offline) showOffline(d.offline);
    if (treeOpen) drawTree();
    if (typing() && !d.pull) return; // keep the keyboard open; the next refresh will redraw
    render();
  });
  socket.on("gm:error", ({ message }) => toast(message));

  function showOffline(g) {
    const h = Math.floor(g.secs / 3600), m = Math.floor((g.secs % 3600) / 60);
    const ov = document.createElement("div");
    ov.className = "gm-ov";
    ov.innerHTML = `<div class="gm-card"><h3>Pendant ton absence (${h ? h + " h " : ""}${m} min)</h3>
      <p>${g.oreGold ? ic("or") + " +" + fmt(g.oreGold) + " or de minerai vendu (réserve pleine)<br>" : ""}${ic("donjon")} ${fmt(g.kills)} monstres battus · ${g.floors} étage(s)<br>${ic("or")} +${fmt(g.gold)} or · ${ic("mine")} +${fmt(g.ore)} minerais${g.levels ? "<br>" + ic("trophee") + " " + g.levels + " niveau(x) gagné(s)" : ""}${g.retreats ? "<br>" + ic("pv") + " ton équipe a dû reculer " + g.retreats + " fois pour se soigner" : ""}${g.orbs > 0 ? "<br>" + ic("orbe") + " +" + g.orbs + " Orbes" : ""}${g.maps > 0 ? " · " + g.maps + " carte(s) finie(s)" : ""}${g.comps ? "<br>" + ic("forge") + " " + fmt(g.comps) + " composant(s)" : ""}${g.weapons ? " · " + g.weapons + " arme(s) trouvée(s)" : ""}${g.forged ? "<br>" + ic("forge") + " Forge terminée : " + esc(g.forged.bname || "arme") : ""}${g.scrapped ? "<br><span class='gm-mut'>Inventaire plein : " + g.scrapped + " arme(s) commune(s) recyclée(s).</span>" : ""}</p>
      ${(() => { const since = Date.now() - g.secs * 1000 - 5000; const finds = (V.lootLog || []).filter((l) => l.at >= since && /^(Arme trouvée|Armure trouvée|Joyau trouvé|ARME UNIQUE|ARMURE UNIQUE|RENOMMÉ)/.test(l.text));
        return finds.length ? `<div class="gm-offl"><b>Butin (${finds.length})</b>${finds.slice(0, 8).map((l) => `<div class="${/UNIQUE|RENOMMÉ/.test(l.text) ? "big" : ""}">${esc(l.text)}</div>`).join("")}${finds.length > 8 ? `<div class="gm-mut">… et ${finds.length - 8} autre(s)</div>` : ""}</div>` : ""; })()}
      <p class="gm-mut">Les gains continuent 12 h maximum quand le jeu est fermé.</p>
      <div class="gm-row"><button class="gm-btn" data-ok="1">Super !</button><button class="gm-btn info" data-bagnew="1">🎒 Voir le butin</button></div></div>`;
    ov.querySelector("[data-ok]").onclick = () => ov.remove();
    ov.querySelector("[data-bagnew]").onclick = () => { ov.remove(); tab = "sac"; sacFilter = "new"; sheet = null; render(); };
    document.body.appendChild(ov);
  }

  // ---------- NEWS: version + patch notes (data/changelog.js) ----------
  const NEWS_KEY = "gm-news-seen";
  const newsSeen = () => { try { return localStorage.getItem(NEWS_KEY); } catch (e) { return null; } };
  const newsUnseen = () => !!(window.GMNews && newsSeen() !== GMNews.VERSION);
  // **bold** and numbers stand out; everything else is escaped
  const newsText = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(+x])(\d+(?:[.,]\d+)?\s?%?)(?=[\s).,]|$)/g, '$1<span class="gm-num">$2</span>');
  function showNews() {
    if (!window.GMNews || document.querySelector(".gm-news")) return;
    try { localStorage.setItem(NEWS_KEY, GMNews.VERSION); } catch (e) { /* private mode: shown again next time */ }
    const ov = document.createElement("div");
    ov.className = "gm-ov gm-news";
    ov.innerHTML = `<div class="gm-card"><h3>📜 Nouveautés <span class="gm-mut">· version ${esc(GMNews.VERSION)}</span></h3><div class="gm-nlist">${GMNews.LOG.map((e, i) => `<details${i === 0 ? " open" : ""}><summary><b>${/^\d/.test(e.v) ? "v" : ""}${esc(e.v)}</b> — ${esc(e.title)}</summary><ul>${e.items.map((it) => { const tg = GMNews.TAGS[it.tag] || GMNews.TAGS.new; return `<li><span class="gm-ntag" style="background:${tg.color}">${tg.label}</span>${newsText(it.text)}</li>`; }).join("")}</ul></details>`).join("")}</div><div class="gm-row" style="margin-top:10px"><button class="gm-btn" data-ok="1">Compris !</button></div></div>`;
    ov.querySelector("[data-ok]").onclick = () => { ov.remove(); render(); };
    ov.onclick = (e) => { if (e.target === ov) { ov.remove(); render(); } };
    document.body.appendChild(ov);
  }
  // shown once by itself after an update (not over another window, not before the first hero)
  function newsAuto() { if (newsUnseen() && V && V.units.length && !createOpen && !mini() && !document.querySelector(".gm-ov")) { showNews(); render(); } }

  // ---------- render ----------
  const TABS = [["donjon", "Donjon"], ["equipe", "Héros"], ["sac", "Sac"], ["forge", "Forge"], ["gacha", "Gacha"], ["mine", "Mine"], ["defis", "Défis"]];
  const TAB_EMOJI = { sac: "🎒" }; // tabs without a pixel icon yet
  // Text fields (hero name, rename…) must survive the automatic refresh every 5 s:
  // while the player is typing we don't redraw, and otherwise we put back what was typed.
  // A dropdown list that is open (focused <select>) would close too: same rule.
  const typing = () => { const a = document.activeElement; return !!(a && root.contains(a) && ((a.tagName === "INPUT" && a.type !== "checkbox" && a.type !== "range") || a.tagName === "SELECT")); };
  // What the player has opened must survive a redraw: folded panels (<details>), "Sûr ?"
  // buttons waiting for the 2nd tap, the scroll of the page and of the lists.
  const keyOf = (el) => el.id ? "#" + el.id : ["data-scrap", "data-lock", "data-treset", "data-ascrap", "data-ascreset", "data-jscrap", "data-eext"].map((k) => el.hasAttribute(k) ? `[${k}="${el.getAttribute(k)}"]` : "").join("") || null;
  let newsTried = false;
  function render() {
    if (!V || !R) return;
    if (!newsTried && window.GMNews && V.units.length) { newsTried = true; setTimeout(newsAuto, 1200); }
    const typed = {};
    root.querySelectorAll("input[id]").forEach((i) => { if (i.type !== "checkbox") typed[i.id] = i.value; });
    // a folded panel = its title + its rank among panels of the same title (every hero has "Voir les passifs")
    const dkeys = () => { const seen = {}; return [...root.querySelectorAll("details>summary")].map((x) => { const t = x.textContent; seen[t] = (seen[t] || 0) + 1; return [x, t + "#" + seen[t]]; }); };
    const open = new Set(dkeys().filter(([x]) => x.parentNode.open).map(([, k]) => k));
    const armed = [...root.querySelectorAll("[data-armed]")].map((b) => ({ k: keyOf(b), text: b.textContent })).filter((x) => x.k);
    const sy = window.scrollY, lists = [...root.querySelectorAll(".gm-log,.gm-tabs,.gm-thumbs,.gm-cmps")].map((x) => [x.scrollTop, x.scrollLeft]);
    draw();
    Object.keys(typed).forEach((id) => { const i = root.querySelector("#" + id); if (i && !i.value) i.value = typed[id]; });
    dkeys().forEach(([x, k]) => { if (open.has(k)) x.parentNode.open = true; });
    armed.forEach(({ k, text }) => { const b = root.querySelector(k); if (b) { b.dataset.armed = "1"; b.textContent = text; } });
    root.querySelectorAll(".gm-log,.gm-tabs,.gm-thumbs,.gm-cmps").forEach((x, i) => { if (lists[i]) { x.scrollTop = lists[i][0]; x.scrollLeft = lists[i][1]; } });
    if (Math.abs(window.scrollY - sy) > 2) window.scrollTo(0, sy);
  }
  // a small dot on a tab with something to do
  function badge(id) {
    const free = V.units.filter((u) => u.treeFree > 0 && (u.inTeam || u.kind === "created")).length;
    if (id === "equipe" && free) return `<span class="gm-nb">${free}</span>`;
    if (id === "sac") { const n = newCount(); return n ? `<span class="gm-nb new">${n > 99 ? "99+" : n}</span>` : ""; }
    if (id === "gacha" && V.orbs >= R.GACHA.cost * 10) return '<span class="gm-nb">!</span>';
    return "";
  }
  // TUTORIALS (client/tuto.js): the topic of the current tab, shown once by itself
  const sprUrl = (f) => "/games/gachamax/sprites/" + f; // the chibis of the tutorials
  const tutoTopic = () => (tab === "forge" ? (forgeMode === "ench" ? "ench" : "forge") : tab === "equipe" ? "equipe" : tab === "gacha" ? "gacha" : "donjon");
  function tutoAuto() { if (window.GMTuto && V && !document.querySelector(".gm-ov")) GMTuto.firstTime(tutoTopic(), ui, sprUrl); }
  function draw() {
    const wait = window.GMSfx && GMSfx.needsTap && GMSfx.needsTap();
    const snd = `<span class="gm-snd">${window.GMTuto ? `<button class="gm-sndbtn gm-tutobtn" id="gm-tuto" title="Tutoriel de cet onglet">❔</button>` : ""}<button class="gm-sndbtn" id="gm-cxopen" title="Codex des passifs">📖</button>${window.GMSfx ? `<button class="gm-sndbtn ${wait ? "wait" : ""}" id="gm-snd" title="${wait ? "Touche pour activer le son" : GMSfx.muted() ? "Remettre le son" : "Couper le son"}">${GMSfx.muted() ? "🔇" : "🔊"}</button>` : ""}<button class="gm-sndbtn" id="gm-set" title="Réglages">⚙️</button></span>`;
    const ver = window.GMNews ? `<button class="gm-ver${newsUnseen() ? " new" : ""}" id="gm-news" title="Nouveautés">v${esc(GMNews.VERSION)}</button>` : "";
    const top = `<div class="gm-res"><span>${ic("or")} ${fmt(V.gold)}</span><span style="color:var(--orb)">${ic("orbe")} ${V.orbs} Orbes</span><span>${ic("etage")} Étage ${V.dungeon.floor}</span>${ver}${snd}</div>`;
    if (!V.units.length || createOpen) { root.innerHTML = `<div class="gm">${top}${createView()}</div>`; bindCreate(); return; }
    if (mini()) { // small floating window over another game: just the fight
      root.innerHTML = miniView();
      const ms = root.querySelector("#gm-stage-slot");
      if (ms) ms.replaceWith(sceneEl());
      if (window.GMSprite) GMSprite.upgrade(root);
      bind();
      return;
    }
    // the tab bar is at the BOTTOM (sticky), like a phone game: the thumb reaches it
    const tabs = `<nav class="gm-tabs gm-nav">${TABS.map(([id, label]) => `<button data-tab="${id}" class="${tab === id ? "on" : ""}">${TAB_EMOJI[id] ? `<span class="gm-nemo">${TAB_EMOJI[id]}</span>` : ic(id)}<span class="gm-nl">${label}</span>${badge(id)}</button>`).join("")}</nav>`;
    const body = { donjon: donjonView, equipe: equipeView, sac: sacView, mine: mineView, forge: forgeView, gacha: gachaView, defis: defisView, codex: codexView }[tab]();
    root.innerHTML = `<div class="gm">${top}<div class="gm-body t-${tab}">${body}</div>${tabs}${sheetHtml()}</div>`;
    const slot = root.querySelector("#gm-stage-slot");
    if (slot) { slot.replaceWith(sceneEl()); encInfo(); }
    if (window.GMSprite) GMSprite.upgrade(root);
    root.querySelectorAll("[data-tab]").forEach((b) => { b.onclick = () => { tab = b.dataset.tab; sheet = null; pullResult = tab === "gacha" ? pullResult : null; render(); sfx("tap", { vol: 0.4 }); }; });
    root.querySelectorAll("[data-sacgo]").forEach((b) => { b.onclick = () => { tab = "sac"; sacFilter = b.dataset.sacgo; dragMode = ""; sheet = null; render(); scrollTo(0, 0); sfx("tap", { vol: 0.4 }); }; });
    soundState();
    bind();
  }

  // ----- first character / new character -----
  let pickCls = "epeiste";
  function createView() {
    const first = !V.units.filter((u) => u.kind === "created").length;
    return `<div class="gm-card"><h3>${first ? "Crée ton premier héros" : "Nouveau héros"}</h3>
      <p class="gm-mut">Choisis sa classe (inspirée de Fire Emblem). Au niveau 20, il pourra être promu.</p>
      <input class="gm-in" id="gm-name" maxlength="16" placeholder="Son nom">
      <div class="gm-classes" style="margin-top:10px">${Object.keys(R.CLASSES).filter((id) => !R.CLASSES[id].gachaOnly).map((id) => {
        const c = R.CLASSES[id];
        return `<button data-cls="${id}" class="${pickCls === id ? "on" : ""}"><b style="color:${R.CLASS_COLORS[id]}">${esc(c.name)}</b><br><span class="gm-mut">${esc(R.WEAPONS[c.weapon].name)} · ${esc(c.desc)}</span></button>`;
      }).join("")}</div>
      <div class="gm-row" style="margin-top:10px"><button class="gm-btn gold" id="gm-create">Recruter</button>${first ? "" : '<button class="gm-btn alt" id="gm-cancel">Annuler</button>'}</div></div>`;
  }
  function bindCreate() {
    root.querySelectorAll("[data-cls]").forEach((b) => { b.onclick = () => { pickCls = b.dataset.cls; const n = root.querySelector("#gm-name").value; render(); root.querySelector("#gm-name").value = n; }; });
    root.querySelector("#gm-create").onclick = () => { send("create", { name: root.querySelector("#gm-name").value, cls: pickCls }); createOpen = false; };
    const c = root.querySelector("#gm-cancel");
    if (c) c.onclick = () => { createOpen = false; render(); };
  }

  // ----- dungeon scene (kept between redraws so the animations don't restart) -----
  const sst = document.createElement("style");
  sst.textContent = `
.gm-stage{height:200px!important;background-size:auto 100%!important}
.gm-mini .gm-stage{height:150px!important}
.gm-hud{position:absolute;left:0;right:0;top:0;height:20px;display:flex;align-items:center;gap:6px;padding:0 4px;background:linear-gradient(#05040acc,#05040a00);z-index:5;pointer-events:none}
.gm-hud .gm-round{position:static;font:400 8px "Press Start 2P",monospace;color:#fff;text-shadow:0 1px 0 #000}
.gm-round.late{color:#ff6b6b;animation:gmUltBtn .8s infinite}
.gm-rage{font:800 9px system-ui,sans-serif!important;color:#fff;background:#b3202f;border:1px solid #000;padding:0 4px}
.gm-fsb{margin-left:auto;pointer-events:auto;background:#14121f;border:1px solid #6b4a1f;color:#f3d58a;font:12px/1 system-ui,sans-serif!important;width:20px;height:16px;padding:0;cursor:pointer}
.gm-stage.enraged{box-shadow:0 0 0 1px #6b4a1f,inset 0 0 22px rgba(255,40,60,.35)}
.gm-flog{position:absolute;left:0;right:0;bottom:0;height:30px;padding:1px 4px 2px;background:linear-gradient(#05040a00,#05040ae6 40%);z-index:4;pointer-events:none;overflow:hidden}
.gm .gm-flog div{font:700 8px/9px Nunito,system-ui,sans-serif!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 0 #000}
.gm .gm-nm{display:block;max-width:58px;margin-top:1px;font:800 7px/8px Nunito,system-ui,sans-serif!important;color:#fff;text-shadow:0 1px 0 #000,1px 0 0 #000,-1px 0 0 #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
.gm-ft.foe .gm-nm{color:#ffd0d0}.gm-ft.boss .gm-nm{max-width:96px;color:#ffb43a}
.gm-nm img{width:8px;height:8px;image-rendering:pixelated;vertical-align:-1px;margin-right:1px}
.gm-ft.now .gm-spr{filter:drop-shadow(0 0 3px #ffe14a)}
.gm-stage.fs{position:fixed!important;left:0;top:0;margin:0!important;zoom:var(--fz,1)!important;width:calc(100vw / var(--fz,1));height:calc(100vh / var(--fz,1))!important;z-index:400;border:0}
body.gm-fsmode{overflow:hidden}
body.gm-fsmode .sd-fab,body.gm-fsmode .gn-fb-btn{display:none!important}
.gm-ultbar{position:relative;width:110px!important;height:16px!important;background:#3a2a10!important;border:2px solid #f3d58a!important}
.gm-ultbar>b{position:absolute;inset:0;font:400 7px/12px "Press Start 2P",monospace;color:#fff;text-shadow:0 1px 0 #000;text-align:center}
.gm-tap#gm-tap:not(.ult){flex-direction:column;gap:6px}
.gm .gm-ultl{font-size:.85rem!important;line-height:1.3;text-align:center}.gm .gm-ultl small{display:block;font:700 .62rem Nunito,system-ui,sans-serif!important;opacity:.9}
.gm-tap .gm-ultbar{width:min(140px,90%)!important}
.gm-heroes{position:absolute;left:4px;bottom:31px;display:flex;align-items:flex-end;gap:2px;max-width:47%}
.gm-ft.barrier .gm-hb{box-shadow:0 0 0 2px #6fe0a0,0 0 6px #6fe0a0}
.gm-ch{font-size:9px;color:#b8a0ff;font-weight:800}
.gm-ft.spectre img{opacity:.55;filter:hue-rotate(220deg) brightness(1.3) drop-shadow(0 0 4px #b8a0ff)}
.gm-itm{image-rendering:pixelated;vertical-align:-4px}
.gm-renown{border-color:#ffa94d!important;box-shadow:inset 0 0 0 1px rgba(255,169,77,.35)}
.gm-dummy{margin-top:4px;font-size:.75rem}.gm-dr{display:grid;grid-template-columns:minmax(0,1.3fr) 1fr 34px;gap:4px;align-items:center;margin:2px 0}
.gm-dr i{display:block;height:7px;border-radius:3px;background:var(--gold)}.gm-dr span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gm-ench{display:grid;gap:4px;margin:6px 0}.gm-ench-e{padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-size:.78rem}
.gm-ench-e.empty{color:var(--mut);text-align:center;border-style:dashed}
.gm-ench-t{margin-top:8px;padding:6px 8px;border:1px dashed var(--line);border-radius:8px}
.gm-asc-c,.gm-asc-n{margin:4px 0;padding:5px 7px;border:1px solid var(--line);border-radius:8px;font-size:.78rem}
.gm-asc-n.on{border-color:var(--gold);background:rgba(255,201,74,.08)}
.gm-asc-b{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:6px}
.gm-asc-br{border:1px solid var(--line);border-radius:10px;padding:6px}
.gm-asc-ar{text-align:center;font-size:.5rem;color:var(--mut);margin:2px 0}
.gm-armor{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:4px;margin:6px 0}
.gm-aslot{display:flex;align-items:center;gap:4px;min-width:0}.gm-aslot .gm-sel{flex:1;min-width:0;font-size:.72rem}
.gm-build{margin:6px 0;padding:6px 8px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.15)}
.gm-build .fams{display:flex;flex-wrap:wrap;gap:4px 8px;margin:4px 0}
.gm-build .fam{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:.72rem;max-width:100%}
.gm-build .pips{display:inline-flex;gap:2px}.gm-build .pips i{width:7px;height:7px;border-radius:2px;background:#2a2540}
.gm-build details div{font-size:.75rem;margin:3px 0}
.gm-foes{position:absolute;right:4px;bottom:31px;display:flex;align-items:flex-end;flex-direction:row-reverse;flex-wrap:wrap-reverse;gap:2px 2px;max-width:50%}
/* many monsters: smaller, on two rows, never over the heroes */
.gm-stage.many .gm-ft.foe .gm-spr,.gm-stage.many .gm-ft.foe .gm-spr img{width:32px;height:32px}
.gm-stage.many .gm-ft.foe.back{margin-bottom:0}
.gm-stage.many .gm-ft.foe .gm-hb{width:28px}
.gm-stage.lots .gm-ft.foe .gm-spr,.gm-stage.lots .gm-ft.foe .gm-spr img{width:26px;height:26px}
.gm-stage.lots .gm-ft.foe .gm-hb{width:22px}
.gm-stage.many .gm-ft.foe.boss .gm-spr,.gm-stage.many .gm-ft.foe.boss .gm-spr img{width:56px;height:56px}
.gm-stage.many .gm-ft.foe.boss .gm-hb,.gm-stage.many .gm-ft.foe.boss .gm-shb{width:50px}
.gm-ft{position:relative;display:flex;flex-direction:column;align-items:center;transition:transform .12s ease-out,opacity .4s}
.gm-ft.hero{width:50px}
.gm-ft .gm-spr{position:relative;display:block;width:52px;height:52px}
.gm-ft .gm-spr img,.gm-ft .gm-spr .gms{position:absolute;left:0;bottom:0;width:52px;height:52px;image-rendering:pixelated}
.gm-ft .gm-ph{position:absolute;left:9px;bottom:0;width:34px;height:42px;border-radius:4px;display:flex;align-items:center;justify-content:center;font:700 11px system-ui;color:#0d0b18}
.gm-ft.foe .gm-spr{width:48px;height:48px}.gm-ft.foe .gm-spr img{width:48px;height:48px;object-fit:contain}
.gm-ft.foe.back{margin-bottom:16px}
.gm-ft.foe.boss .gm-spr{width:84px;height:84px}.gm-ft.foe.boss .gm-spr img{width:84px;height:84px}
.gm-ft.foe.rare .gm-spr img{filter:drop-shadow(0 0 3px #ffb43a) drop-shadow(0 0 2px #ffb43a)}
.gm-hb,.gm-shb{display:block;width:42px;height:6px;background:#2a0f16;border:1px solid #000;margin-top:2px}
.gm-hb>i,.gm-shb>i{display:block;height:100%;background:#5fd36a;transition:width .2s}
.gm-ft.foe .gm-hb>i{background:#e0464f}
.gm-ft.boss .gm-hb,.gm-ft.boss .gm-shb{width:80px}
.gm-shb{display:none;height:3px;border-color:#fff}
.gm-sts{position:absolute;top:-14px;left:-6px;right:-6px;text-align:center;font-size:11px!important;line-height:1;white-space:nowrap;font-family:system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif!important}
.gm-skills{margin:6px 0;display:flex;flex-direction:column;gap:5px}
.gm-skills>div{border-left:3px solid var(--gold);padding-left:6px}
.gm-skills>div.wsk{border-color:#4fa8ff}
.gm-skico{width:20px;height:20px;image-rendering:pixelated;vertical-align:middle;margin-right:4px}
.gm-bico{width:18px;height:18px;image-rendering:pixelated;vertical-align:middle;margin-right:6px}
.gm-models{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin:8px 0}
.gm-model{display:flex;gap:6px;align-items:center;text-align:left;background:#14121f;border:2px solid #3a3566;border-radius:6px;padding:4px 6px;color:inherit;cursor:pointer}
.gm-model>span{line-height:1.7;min-width:0;overflow-wrap:anywhere}
.gm-model .gm-mut{font-size:.85em}
.gm-model.on{border-color:#ffb43a;box-shadow:0 0 0 1px #ffb43a}
.gm-model img,.gm-wico,.gm-cico{image-rendering:pixelated}
.gm-comps{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.gm-comps select{width:100%;min-width:0;max-width:100%}
@media (min-width:900px){.gm-comps{grid-template-columns:repeat(3,minmax(0,1fr))}}
.gm-loot{display:flex;flex-wrap:wrap;gap:6px}
.gm-lootit{display:inline-flex;align-items:center;gap:4px;background:#14121f;border:1px solid #3a3566;border-radius:6px;padding:2px 6px}
.gm-cico{border:2px solid;border-radius:4px;background:#0d0b18}
.gm-anvil img{width:34px!important;height:34px!important}
.gm-skills>div.locked{opacity:.55;border-color:var(--line)}
.gm-snd{display:inline-flex!important;align-items:center;gap:6px;margin-left:auto}
.gm-sndbtn{background:none;border:0;cursor:pointer;font:16px system-ui,"Segoe UI Emoji",sans-serif!important;padding:0 2px;line-height:1;color:#ffe14a}
.gm-sndbtn.off{opacity:.35;text-decoration:line-through}
.gm-snd input[type=range]{width:70px;accent-color:#ffb43a}
body.mini .gm-snd input{display:none}
.gm-sts span{font-family:inherit!important;display:inline-flex;align-items:center}
.gm-sts img{width:13px;height:13px;image-rendering:pixelated}
.gm-ft.act{transform:translateX(10px)}.gm-ft.foe.act{transform:translateX(-10px)}
.gm-ft.hit .gm-spr{animation:gmFoeHit .22s}
.gm-ft .gm-spr{transform-origin:50% 100%}
.gm-ft.hero.lean .gm-spr{animation:gmLeanR .38s ease-out}
.gm-ft.foe.lean .gm-spr{animation:gmLeanL .38s ease-out}
.gm-ft.hop .gm-spr{animation:gmHop .38s ease-out}
@keyframes gmLeanR{0%{transform:none}30%{transform:translateX(-2px) rotate(-6deg)}60%{transform:translateX(8px) rotate(18deg)}100%{transform:none}}
@keyframes gmLeanL{0%{transform:none}30%{transform:translateX(2px) rotate(6deg)}60%{transform:translateX(-8px) rotate(-18deg)}100%{transform:none}}
@keyframes gmHop{0%,100%{transform:none}40%{transform:translateY(-7px) scale(1.05)}70%{transform:translateY(0) scale(.97,1.03)}}
.gm-ft.ko{opacity:.25;filter:grayscale(1)}
.gm-round{position:absolute;left:6px;top:4px;font:400 8px "Press Start 2P",monospace;color:#fff;text-shadow:0 1px 0 #000}
.gm-banner{position:absolute;left:60px;right:28px;top:2px;text-align:center;font:400 11px/1.4 "Press Start 2P",monospace;text-shadow:0 2px 0 #000,1px 0 0 #000,-1px 0 0 #000;opacity:0;transform:scale(.8);transition:opacity .15s,transform .15s;pointer-events:none;z-index:4}
.gm-banner.on{opacity:1;transform:scale(1)}
.gm-pop.big{font-size:13px}
.gm-stage.ultfx{animation:gmUlt .9s}
@keyframes gmUlt{0%{box-shadow:inset 0 0 0 0 #ffe14a}30%{box-shadow:inset 0 0 60px 20px #ffe14a;filter:brightness(1.6)}100%{box-shadow:inset 0 0 0 0 #ffe14a}}
.gm-tap.ult{animation:gmUltBtn .8s ease-in-out infinite;color:#ffe14a}
@keyframes gmUltBtn{50%{filter:brightness(1.4)}}
.gm-ultbar{display:inline-block;width:90px;height:10px;border:2px solid #000;background:#2a0f16;vertical-align:middle}
.gm-ultbar>i{display:block;height:100%;background:linear-gradient(90deg,#ffb43a,#ffe14a)}
.gm-encinfo{margin:4px 0}
.gm-foeinfo{font-size:.5rem!important;line-height:1.7}
.gm-foeinfo.rare b{color:#ffb43a}
.gm-mods{display:flex;flex-direction:column;gap:4px;margin:8px 0}
.gm-mods label{display:flex;gap:6px;align-items:center}
@media (prefers-reduced-motion:reduce){.gm-ft.lean .gm-spr,.gm-ft.hop .gm-spr{animation:none}.gm-ft{transition:none}.gm-stage.ultfx,.gm-tap.ult{animation:none}}
/* ---------- computer (wide screen): 2 columns, scenes x2, bigger text ---------- */
@media (min-width:900px){
  body:not(.mini) .gm{max-width:1240px;margin:0 auto;font-size:.7rem}
  body:not(.mini) .gm-body{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:0 16px;align-items:start}
  body:not(.mini) .gm-body>.gm-card:first-child{grid-row:1/span 30}
  body:not(.mini) .gm-body>.gm-card:only-child{grid-column:1/-1}
  body:not(.mini) .gm-stage,body:not(.mini) .gm-scene{zoom:2}
  body:not(.mini) .gm-units{grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
  body:not(.mini) .gm-body>.gm-card:not(:first-child) .gm-units{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
  body:not(.mini) .gm-unit .gm-row>.gm-art{zoom:1.4}
  body:not(.mini) .gm-pulls{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
  body:not(.mini) .gm-pull .gm-art{zoom:1.5}
  body:not(.mini) .gm .gm-tabs.gm-nav{padding:6px 8px}
  body:not(.mini) .gm-tabs.gm-nav button{padding:6px 0 4px}
  body:not(.mini) .gm-tabs.gm-nav .gm-ic{width:32px;height:32px}
  body:not(.mini) .gm-nl{font-size:.55rem!important}
  body:not(.mini) .gm-res span{font-size:.8rem!important;padding:6px 14px}
  body:not(.mini) .gm-res .gm-ic{width:26px;height:26px}
  body:not(.mini) .gm-tap{max-width:520px;margin-left:auto;margin-right:auto}
  body:not(.mini) .gm-classes{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}
  .gm-treeov .gm-th,.gm-treeov .gm-tinfo{padding-left:max(10px,calc(50vw - 520px));padding-right:max(10px,calc(50vw - 520px))}
  .gm-treeov .gm-tinfo{font-size:.66rem}
  .gm-tzoom .gm-btn{width:48px}
}
@media (min-width:1400px){ body:not(.mini) .gm-stage,body:not(.mini) .gm-scene{zoom:2.4} }`;
  document.head.appendChild(sst);
  // ---------- the dungeon fight, replayed blow by blow ----------
  // The server simulates each encounter at once (lib/dungeon.js) and sends its events
  // with a time stamp (V.dungeon.enc). The phone plays them at that pace.
  const scene = { el: null, encId: null, idx: 0, t0: 0, units: {}, round: 0, ended: false, synced: false, events: [], dur: 0 };
  const EL_COLOR = { phys: "#ffffff", mag: "#c9a8ff", feu: "#ff7a2f", glace: "#7fe0ff", foudre: "#ffe14a", poison: "#8de04f", sacre: "#fff3b0", ombre: "#b06bff" };
  const EL_NAME = { phys: "Physique", mag: "Magie", feu: "Feu", glace: "Glace", foudre: "Foudre", poison: "Poison", sacre: "Sacré", ombre: "Ombre" };
  // status icon (PixelLab pictures in ui/, or a symbol) and how many rounds it shows
  const ST_ICON = { burn: ["el-feu.png", 3], poison: ["el-poison.png", 3], bleed: ["el-bleed.png", 2], freeze: ["el-glace.png", 1], chill: ["el-glace.png", 2], shock: ["el-foudre.png", 2],
    curse: ["el-ombre.png", 2], mark: ["el-sacre.png", 2], stun: ["💫", 1], taunt: ["st-def.png", 2], rage: ["st-str.png", 2], fort: ["st-def.png", 2],
    weak: ["🥀", 2], slow: ["🐌", 2], brittle: ["💔", 2] };
  const ST_NAME = { burn: "Brûlure", poison: "Poison", bleed: "Saignement", freeze: "Gelé", chill: "Ralenti", shock: "Choc", curse: "Malédiction", mark: "Éclipse", stun: "Étourdi", taunt: "Provocation", rage: "Rage", fort: "Protégé", weak: "Affaibli", slow: "Lenteur", brittle: "Brisure" };
  const stIcon = (k) => /\.png$/.test(ST_ICON[k][0]) ? `<img src="${ui(ST_ICON[k][0])}" alt="">` : ST_ICON[k][0];
  const elList = (l) => (l || []).map((e) => `<b style="color:${EL_COLOR[e] || "#fff"}">${EL_NAME[e] || e}</b>`).join(", ");
  function fighterHtml(u, side) {
    if (side === 0) {
      const file = u.art ? u.art : "class-" + R.familyOf(u.cls) + ".png";
      const initials = (R.classInfo(u.cls) ? R.classInfo(u.cls).name : "?").split(/[\s-]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
      const ph = `<span class="gm-ph" style="background:${R.classColor(u.cls)}">${esc(initials)}</span>`;
      return `<span class="gm-ft hero" data-uid="${esc(u.uid)}" data-cls="${esc(u.cls)}" title="${esc(u.name)}"><span class="gm-sts"></span><span class="gm-spr"><img src="/games/gachamax/sprites/${encodeURIComponent(file)}" alt="" style="transform:scaleX(-1)"
        data-gms="${esc(file)}" data-size="52" data-flip="1" onerror="this.outerHTML=this.dataset.ph" data-ph='${ph.replace(/'/g, "&#39;")}'></span><span class="gm-hb"><i></i></span><span class="gm-nm">${esc(u.name)}</span></span>`;
    }
    return `<span class="gm-ft foe ${u.boss ? "boss" : ""} ${u.rare ? "rare" : ""} ${u.row === "back" ? "back" : ""}" data-uid="${esc(u.uid)}" title="${esc(u.name)}"><span class="gm-sts"></span>
      <span class="gm-spr"><img src="${ui(u.img || "monster-goule.png")}" alt=""></span>${u.boss ? '<span class="gm-shb"><i></i></span>' : ""}<span class="gm-hb"><i></i></span><span class="gm-nm">${(u.weakEl || []).slice(0, 2).map((w) => `<img src="${ui("el-" + w + ".png")}" alt="" title="Faible : ${EL_NAME[w] || w}">`).join("")}${esc(u.name)}</span></span>`;
  }
  function sceneEl() {
    const E = V.dungeon.enc;
    if (!scene.el) {
      scene.el = document.createElement("div");
      scene.el.className = "gm-stage";
      scene.el.style.backgroundImage = `url("${ui("dungeon-bg.png")}")`;
    }
    if (E && E.id !== scene.encId) newScene(E);
    else if (E) { // same fight: maybe replayed by the ultimate -> new events after now
      scene.events = E.events; scene.dur = E.dur; scene.encData = E;
      const t0 = Date.now() - E.elapsed / spd();
      if (Math.abs(t0 - scene.t0) > 1200) scene.t0 = t0;
    }
    return scene.el;
  }
  // fight speed (x1..x3, server side too): the scene clock runs that much faster
  const spd = () => (V && V.dungeon && V.dungeon.speed) || 1;
  const SPEEDS = [1, 2, 4, 6];
  // change speed without a jump: the scene clock keeps the same place in the fight
  function setSpeed(v) {
    if (!V) return;
    const el = (Date.now() - scene.t0) * spd();
    V.dungeon.speed = v;
    scene.t0 = Date.now() - el / v;
  }
  function newScene(E) {
    if (scene.encId != null) makeReport(); // the previous fight, for the "last fight" report
    scene.encData = E;
    scene.encId = E.id; scene.idx = 0; scene.round = 0; scene.ended = false; scene.synced = false;
    scene.events = E.events; scene.dur = E.dur; scene.t0 = Date.now() - E.elapsed / spd();
    scene.units = {};
    E.team.concat(E.foes).forEach((u, i) => { scene.units[u.uid] = { hp: u.hp, max: u.maxHp, alive: true, st: {}, side: i < E.team.length ? 0 : 1, name: u.name, boss: u.boss, shield: u.shield, cls: u.cls }; });
    scene.logLines = [];
    // top band (rounds, rage, banners, full screen) and bottom band (last 3 actions): never over the fighters
    scene.el.innerHTML = `<div class="gm-hud"><span class="gm-round">Tour 1/${E.maxRounds || 25}</span><span class="gm-rage" hidden>😡 Rage</span><button class="gm-spdb" type="button" title="Vitesse des combats">×${spd()}</button><button class="gm-fsb" type="button" title="Plein écran (paysage)">⛶</button></div>
      <div class="gm-heroes">${E.team.map((u) => fighterHtml(u, 0)).join("")}</div>
      <div class="gm-foes">${E.foes.map((u) => fighterHtml(u, 1)).join("")}</div><div class="gm-banner"></div><div class="gm-flog"></div>`;
    scene.el.classList.remove("enraged");
    const spb = scene.el.querySelector(".gm-spdb"); if (spb) spb.onclick = (ev) => { ev.stopPropagation(); const v = SPEEDS[(SPEEDS.indexOf(spd()) + 1) % SPEEDS.length] || 1; send("speed", { v }); setSpeed(v); spb.textContent = "×" + v; };
    const fsb = scene.el.querySelector(".gm-fsb"); if (fsb) fsb.onclick = (ev) => { ev.stopPropagation(); fullStage(!scene.el.classList.contains("fs")); };
    if (window.GMSprite) GMSprite.upgrade(scene.el);
    crowd();
    // jump to "now" without animations (the phone was away)
    const el = (Date.now() - scene.t0) * spd();
    while (scene.idx < scene.events.length && scene.events[scene.idx].at <= el - 400) applyEvent(scene.events[scene.idx++], true);
    Object.keys(scene.units).forEach(refreshUnit);
    encInfo();
  }
  // many monsters (summons too): smaller pictures, two rows (CSS .many / .lots)
  function crowd() {
    if (!scene.el) return;
    const n = scene.el.querySelectorAll(".gm-ft.foe").length, small = scene.el.offsetWidth && scene.el.offsetWidth < 300;
    scene.el.classList.toggle("many", n > 3 || (small && n > 2));
    scene.el.classList.toggle("lots", n > 5 || (small && n > 4));
  }
  const ftEl = (uid) => scene.el && scene.el.querySelector(`.gm-ft[data-uid="${CSS.escape(uid)}"]`);
  function refreshUnit(uid) {
    const u = scene.units[uid], el = ftEl(uid);
    if (!u || !el) return;
    el.querySelector(".gm-hb>i").style.width = Math.max(0, Math.round((u.hp / u.max) * 100)) + "%";
    el.classList.toggle("ko", !u.alive);
    el.querySelector(".gm-sts").innerHTML = Object.keys(u.st).filter((k) => ST_ICON[k]).map((k) => `<span title="${ST_NAME[k]}">${stIcon(k)}${["poison", "bleed", "burn"].includes(k) && u.st[k].n > 1 ? u.st[k].n : ""}</span>`).join("") + (u.ch ? `<span class="gm-ch" title="Charges">⚡${u.ch}</span>` : "");
    el.classList.toggle("barrier", !!(u.barrier > 0));
    // Séraphine déchue: her Éclipse charges glow around her (gold -> violet as they grow)
    if (u.cls === "dechue") { const c = Math.min(15, u.ch || 0); el.style.filter = c ? `drop-shadow(0 0 ${2 + c * 0.6}px rgba(${c >= 10 ? "176,107,255" : "255,210,74"},${0.35 + c * 0.04}))` : ""; el.classList.toggle("ecl-full", c >= 10); }
    const sh = el.querySelector(".gm-shb");
    if (sh) { sh.style.display = u.shield && u.shield.hp > 0 ? "block" : "none"; if (u.shield) { sh.firstChild.style.width = Math.round((u.shield.hp / u.shield.max) * 100) + "%"; sh.firstChild.style.background = EL_COLOR[u.shield.el]; } }
  }
  function popAt(uid, text, color, big) {
    const el = ftEl(uid); if (!el || !scene.el.isConnected) return;
    const p = document.createElement("span");
    p.className = "gm-pop" + (big ? " big" : "");
    p.textContent = text; p.style.color = color || "#fff";
    p.style.left = (el.offsetLeft + el.offsetWidth / 2 - 10 + (Math.random() * 16 - 8)) + "px";
    p.style.bottom = (scene.el.offsetHeight - el.offsetTop - 6 + Math.random() * 10) + "px";
    scene.el.appendChild(p);
    setTimeout(() => p.remove(), 1350);
  }
  function banner(text, color, long, icon) {
    const b = scene.el && scene.el.querySelector(".gm-banner"); if (!b) return;
    b.textContent = text; b.style.color = color || "#ffe14a";
    if (icon) { const im = document.createElement("img"); im.src = ui(icon); im.className = "gm-bico"; b.prepend(im); }
    b.classList.remove("on"); void b.offsetWidth; b.classList.add("on");
    clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove("on"), long ? 1600 : 1000);
  }
  // play a sprite animation; a character without an animated sheet (a still chibi)
  // leans toward its target to attack and hops to cast instead
  function playOr(uid, name) {
    const el = ftEl(uid); if (!el) return;
    if (window.GMSprite && GMSprite.play(el, name)) return;
    if (name === "attack") anim(uid, "lean", 380);
    else if (name === "cast") anim(uid, "hop", 380);
  }
  function anim(uid, cls, ms) { const el = ftEl(uid); if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms || 300); }
  // sounds (lib/sfx.js)
  const sfx = (name, o) => { if (window.GMSfx) GMSfx.play(name, o); };
  function soundState() {
    if (!window.GMSfx) return;
    const mode = window.SIDE ? window.SIDE.mode : "full";
    GMSfx.setAllowed(mode !== "hidden" && !document.hidden);
    // a quiet background (dungeon, mine) and the music; nothing of that in the small window
    const full = mode === "full" && !!V;
    GMSfx.ambience(full ? (tab === "donjon" ? "amb-donjon" : tab === "mine" ? "amb-mine" : null) : null);
    const E = V && V.dungeon.enc;
    GMSfx.music(!full ? null : tab === "donjon" ? (E && E.guardian ? "music-boss" : "music-donjon") : "music-menu");
  }
  document.addEventListener("visibilitychange", () => soundState());
  window.addEventListener("gn:side-mode", () => soundState());
  const HIT_SOUND = { sword: "hit-sword", dagger: "hit-sword", lance: "hit-lance", axe: "hit-axe", bow: "hit-bow", tome: "hit-magic", staff: "hit-magic", dark: "hit-magic" };
  function hitSound(e) {
    if (!e.hit) return sfx("miss", { vol: 0.6 });
    if (e.crit) sfx("crit", { vol: 0.9 });
    if (e.el && e.el !== "phys" && e.el !== "mag") return sfx("el-" + e.el, { vol: 0.8 });
    const a = V && V.dungeon.enc && V.dungeon.enc.team.find((u) => u.uid === e.a);
    if (!a) return sfx("hit-monster", { vol: 0.7 });
    const info = R.classInfo(a.cls);
    sfx(HIT_SOUND[info && info.weapon] || "hit-sword", { vol: 0.8 });
  }
  // visual effects (lib/fx.js): particles in the element's colours, lightning, shake, flash
  const FX = (fn, ...a) => { if (window.GMFX && scene.el && scene.el.isConnected) GMFX[fn](scene.el, ...a); };
  // pixelfx effect `name` at the feet of unit `uid` (lib/pfx.js); heroes stand on the left: an effect
  // on a hero faces left. "Effets de combat : réduits" (settings) turns them off.
  const PX = (name, uid, o) => {
    if (!window.GMPFX || !scene.el || !scene.el.isConnected || (typeof OPT !== "undefined" && OPT.lite) || document.hidden) return null;
    const u = scene.units[uid];
    return GMPFX.play(scene.el, name, ftEl(uid), Object.assign({ flip: !!(u && u.side === 0) }, o || {}));
  };
  const PX_EL = { sacre: "sacre", ombre: "ombre", feu: "feu", glace: "glace", foudre: "foudre", poison: "poison" };
  // statuses: a short looping pixelfx effect on the unit
  const PX_ST = { burn: ["burning", "feu"], poison: ["poisoned", "poison"], bleed: ["bleeding", "sang"], freeze: ["frozen", "glace"], stun: ["stunned"], curse: ["cursed", "ombre"], slow: ["slowed"], rage: ["rage", "feu"] };
  const passSeen = {}; // last time a passive name popped over a unit
  // ---------- SIGNATURE VFX (Ophélia, Séraphine déchue): her moves have their own look ----------
  const SIG = { "c-lance-d-aube": "spear", "c-pluie-de-plumes-noires": "rain", "c-ailes-du-crepuscule": "wings", "c-jugement-crepusculaire": "judge" };
  const SIG_BY_NAME = { "Lance d'aube": "spear", "Pluie de plumes noires": "rain", "Ailes du crépuscule": "wings", "Jugement crépusculaire": "judge" };
  function cutIn(uid, title, sub) {
    if (mini()) return; // not in the small floating window
    const u = V && V.units.find((x) => x.id === uid);
    const img = u && u.portrait ? sprUrl(u.portrait) : null;
    if (window.GMFX && scene.el && scene.el.isConnected) GMFX.cutin(scene.el, { img, who: u ? u.name : "", title, sub });
    sfx("oph-cutin", { exact: true, vol: 0.9 });
    buzz([30, 30, 60]);
  }
  function sigSkill(e) {
    const kind = SIG[e.sid]; if (!kind) return false;
    anim(e.a, "act", 500); playOr(e.a, "cast");
    const foes = Object.keys(scene.units).filter((k) => scene.units[k].side !== (scene.units[e.a] || {}).side && scene.units[k].alive).map(ftEl).filter(Boolean);
    if (kind === "judge") { cutIn(e.a, "JUGEMENT", "CRÉPUSCULAIRE"); FX("ring", ftEl(e.a), "#b06bff", 40, 3); FX("burst", ftEl(e.a), ["#ffd24a", "#b06bff", "#ffffff"], 20); scene.judgeHit = 0; return true; }
    banner(e.name + " !", kind === "spear" ? "#ffd24a" : "#d6b0ff", false, e.icon);
    if (kind === "spear") { sfx("oph-spear", { vol: 0.9 }); FX("ring", ftEl(e.a), "#ffd24a", 28, 3); }
    else if (kind === "rain") { sfx("oph-feathers", { vol: 0.9 }); FX("feathers", foes, 10, true); FX("ring", ftEl(e.a), "#b06bff", 30, 2); }
    else if (kind === "wings") { sfx("oph-slash", { vol: 0.8 }); FX("burst", ftEl(e.a), ["#2a1040", "#b06bff", "#ffffff"], 14); scene.wingN = 0; }
    return true;
  }
  function sigHit(e) {
    const kind = SIG_BY_NAME[e.skill], a = ftEl(e.a), d = ftEl(e.d), mine = scene.units[e.a] && scene.units[e.a].cls === "dechue";
    if (kind === "judge") {
      const first = !scene.judgeHit; scene.judgeHit = (scene.judgeHit || 0) + 1;
      if (first) { FX("dim"); FX("flash", "#ffffff"); setTimeout(() => FX("flash", "#b06bff"), 120); FX("shake", true); FX("punch"); FX("bignum", "-" + fmt(e.dmg)); sfx("oph-judgement", { exact: true }); buzz([80, 40, 160]); }
      FX("pillar", d); if (!first) FX("shake", false);
      PX("holyPillar", e.d, { palette: "sacre", skip: 0.6, flip: false });
      if (first) { PX("darkExplosion", e.d, { palette: "ombre", skip: 0.45, flip: false }); if (window.GMPFX && scene.el) GMPFX.at(scene.el, "impactFrame", scene.el.clientWidth / 2, scene.el.clientHeight / 2, { palette: "ombre" }); }
      return true;
    }
    if (kind === "spear") { FX("beam", a, d, ["#ffd24a", "#fff3b0", "#ffffff"], 5); FX("hit", d, "sacre", true); FX("shake", false); PX("smite", e.d, { palette: "sacre", skip: 0.5, flip: false }); return true; }
    if (kind === "wings") { scene.wingN = (scene.wingN || 0) + 1; FX("slash", d, ["#b06bff", "#2a1040", "#e9d4ff"], scene.wingN % 2 ? 1 : -1); PX("hitSpark", e.d, { palette: "ombre", flip: scene.wingN % 2 === 0 }); if (scene.wingN % 2) sfx("oph-slash", { vol: 0.5, gap: 60 }); return true; }
    if (kind === "rain") { FX("feathers", [d], 6, false); FX("hit", d, "ombre", false); PX("featherBurst", e.d, { palette: ["#0c0414", "#1e0a33", "#3a1260", "#5a2a8a", "#b06bff", "#e9d4ff", "#ffffff", "#ffffff"], skip: 0.05 }); return true; }
    if (mine && !e.skill) { // her plain hits: a thin ray of the element (Sacré gold / Ombre violet) and a few feathers
      FX("beam", a, d, e.el === "ombre" ? ["#b06bff", "#e9d4ff", "#5a2a8a"] : ["#ffd24a", "#fff3b0", "#ffffff"], 2);
      FX("hit", d, e.el, e.crit); FX("feathers", [d], 3, e.el === "ombre");
      if (e.crit) FX("shake", false);
      return true;
    }
    return false;
  }
  // ---------- readable fight: names, rounds left, rage, last actions, full screen ----------
  const nm = (uid) => (scene.units[uid] && scene.units[uid].name) || "?";
  const side = (uid) => (scene.units[uid] ? scene.units[uid].side : 1);
  // the name of the attack, written over the attacker and in the log
  const WEAPON_ATK = { sword: "Coup d'épée", dagger: "Coup de dague", lance: "Coup de lance", axe: "Coup de hache", bow: "Tir", tome: "Sort", staff: "Coup de bâton", dark: "Sort sombre" };
  function atkName(e) {
    if (e.skill) return e.skill;
    const u = scene.units[e.a], info = u && u.side === 0 && R.classInfo(u.cls);
    const base = info ? WEAPON_ATK[info.weapon] || "Attaque" : "Attaque";
    return e.el && e.el !== "phys" && e.el !== "mag" ? `${base} (${EL_NAME[e.el] || e.el})` : base;
  }
  function atkLabel(e) {
    const el = ftEl(e.a); if (!el || !scene.el || !scene.el.isConnected) return;
    const p = document.createElement("span");
    p.className = "gm-atkl"; p.textContent = atkName(e);
    p.style.color = EL_COLOR[e.el] && e.el !== "phys" ? EL_COLOR[e.el] : "#ffffff";
    p.style.left = (el.offsetLeft + el.offsetWidth / 2) + "px";
    p.style.bottom = (scene.el.offsetHeight - el.offsetTop + 4) + "px";
    scene.el.appendChild(p);
    setTimeout(() => p.remove(), 1300);
  }
  function flog(text, color) {
    scene.logLines = (scene.logLines || []).concat([[text, color]]).slice(-3);
    const box = scene.el && scene.el.querySelector(".gm-flog"); if (!box) return;
    box.innerHTML = scene.logLines.map(([t, c]) => `<div style="color:${c}">${esc(t)}</div>`).join("");
  }
  function roundHud(n) {
    const E = scene.encData || {}, max = E.maxRounds || 25, rage = E.enrageAt || 21;
    const r = scene.el && scene.el.querySelector(".gm-round"); if (!r) return;
    r.textContent = `Tour ${n}/${max}`;
    r.classList.toggle("late", max - n < 4);
    r.title = `Au tour ${max}, les monstres gagnent. Rage au tour ${rage} : ils frappent plus fort.`;
    const g = scene.el.querySelector(".gm-rage"); if (g) g.hidden = n < rage;
    scene.el.classList.toggle("enraged", n >= rage);
  }
  // full screen, in landscape when the phone allows it (the fight only, bigger)
  function fitStage() {
    if (!scene.el || !scene.el.classList.contains("fs")) return;
    const z = Math.max(1, Math.min(window.innerWidth / 380, window.innerHeight / 200));
    scene.el.style.setProperty("--fz", z.toFixed(3));
  }
  function fullStage(on) {
    if (!scene.el) return;
    scene.el.classList.toggle("fs", on);
    document.body.classList.toggle("gm-fsmode", on);
    const b = scene.el.querySelector(".gm-fsb"); if (b) { b.textContent = on ? "✕" : "⛶"; b.title = on ? "Quitter le plein écran" : "Plein écran (paysage)"; }
    try {
      if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {})).catch(() => {});
      } else if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (e) {}
    fitStage(); setTimeout(fitStage, 300); crowd();
  }
  window.addEventListener("resize", fitStage);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && scene.el && scene.el.classList.contains("fs")) fullStage(false); });
  function applyEvent(e, silent) {
    const U = scene.units;
    const setHp = (uid, hp) => { if (U[uid] && hp != null) U[uid].hp = hp; };
    switch (e.t) {
      case "round": scene.round = e.n; Object.values(U).forEach((u) => Object.keys(u.st).forEach((k) => { if (k !== "poison" && --u.st[k].left <= 0) delete u.st[k]; else if (k === "poison" && --u.st[k].left <= 0) delete u.st[k]; }));
        Object.keys(U).forEach(refreshUnit); roundHud(e.n); break;
      case "attack": {
        setHp(e.d, e.hp); refreshUnit(e.d);
        if (silent) break;
        if (!e.thorns && !e.chain && !e.combo) { anim(e.a, "act", 260); anim(e.a, "now", 900); playOr(e.a, "attack"); atkLabel(e); }
        if (e.hit) { anim(e.d, "hit", 260); if (window.GMSprite) GMSprite.play(ftEl(e.d), "hurt"); }
        const tag = e.thorns ? "Épines " : e.chain ? "⚡" : "";
        const txt = !e.hit ? "Raté" : e.weak === 0 ? "Immunisé" : tag + (e.crit ? "CRIT " : "") + "-" + fmt(e.dmg) + (e.weak > 1 ? "!" : e.weak && e.weak < 1 ? "↓" : "");
        popAt(e.d, txt, e.hit ? EL_COLOR[e.el] || "#fff" : "#a39fcc", e.crit || e.weak > 1);
        flog(`${e.chain ? "⚡ rebond" : e.thorns ? "Épines" : nm(e.a) + " · " + atkName(e)} → ${nm(e.d)} : ${txt}`, e.chain ? "#ffe14a" : side(e.a) === 0 ? "#9fd0ff" : "#ff9a9a");
        if (e.chain) sfx("el-foudre", { vol: 0.6 }); else if (!e.thorns) hitSound(e);
        if (e.hit && e.dmg > 0 && sigHit(e)) { /* signature move: its own visuals */ }
        else if (e.hit && e.dmg > 0) {
          if (e.chain) { FX("bolt", ftEl(e.a), ftEl(e.d)); FX("ring", ftEl(e.d), "#ffe14a", 20, 2); PX("zapHit", e.d, { palette: "foudre" }); }
          else FX("hit", ftEl(e.d), e.thorns ? "phys" : e.el, e.crit || e.weak > 1);
          if (e.crit) { FX("shake", false); PX("critHit", e.d, { palette: PX_EL[e.el] }); }
          else if (e.weak > 1) PX("hitSpark", e.d, { palette: PX_EL[e.el] });
        } else if (e.hit && e.weak === 0) FX("ring", ftEl(e.d), "#ffffff", 18);
        break;
      }
      case "heal": setHp(e.d, e.hp); refreshUnit(e.d); if (!silent && !e.leech) flog(`${nm(e.a)} soigne ${nm(e.d)} : +${fmt(e.amount)}`, "#7dff8a"); if (!silent) { if (!e.leech) playOr(e.a, "cast"); popAt(e.d, "+" + fmt(e.amount), "#7dff8a"); FX("heal", ftEl(e.d)); if (!e.leech) { sfx("heal", { vol: 0.7 }); PX("heal", e.d, { palette: "soin" }); } } break;
      case "dot": setHp(e.u, e.hp); refreshUnit(e.u); if (!silent) FX("dot", ftEl(e.u), e.s); if (!silent) popAt(e.u, "-" + fmt(e.dmg), e.s === "burn" ? EL_COLOR.feu : e.s === "poison" ? EL_COLOR.poison : "#ff6b6b"); break;
      case "status": if (!silent && PX_ST[e.s]) { const [n, pal] = PX_ST[e.s]; PX(n, e.u, { palette: pal, dur: 1.4 }); }
        if (!silent && e.s === "freeze") { FX("burst", ftEl(e.u), ["#7fe0ff", "#ffffff"], 14); sfx("el-glace", { vol: 0.5, rate: 1.2 }); }
        if (!silent && e.s === "stun") FX("burst", ftEl(e.u), ["#ffe14a", "#ffffff"], 8);
        if (!silent && e.s === "rage") FX("burst", ftEl(e.u), ["#ff6b4a", "#ffb43a"], 8);
        if (U[e.u] && ST_ICON[e.s]) { U[e.u].st[e.s] = { left: ST_ICON[e.s][1], n: e.n || 1 }; refreshUnit(e.u); } break;
      case "cleanse": if (U[e.u]) { ["burn", "poison", "bleed", "freeze", "chill", "stun", "curse", "shock", "mark", "weak", "slow", "brittle"].forEach((k) => delete U[e.u].st[k]); refreshUnit(e.u); } if (!silent) popAt(e.u, "Purifié", "#fff3b0"); break;
      case "skip": if (U[e.u]) { delete U[e.u].st[e.s]; refreshUnit(e.u); } if (!silent) popAt(e.u, e.s === "freeze" ? "Gelé !" : "Étourdi !", "#7fe0ff"); break;
      case "ko": if (U[e.u]) { U[e.u].alive = false; U[e.u].st = {}; refreshUnit(e.u); } if (!silent) flog(`💀 ${nm(e.u)} est K.O.`, "#ffb0b0"); if (!silent) { sfx(U[e.u] && U[e.u].side === 0 ? "ko-hero" : "ko-monster"); if (window.GMSprite) GMSprite.play(ftEl(e.u), "death"); FX("ko", ftEl(e.u)); PX(U[e.u] && U[e.u].side === 0 ? "soulRise" : "poof", e.u, U[e.u] && U[e.u].side === 0 ? { palette: "sacre" } : {}); if (U[e.u] && U[e.u].boss) FX("shake", true); } break;
      case "skill": if (!silent) flog(`✦ ${nm(e.a)} : ${e.name}`, "#ffe14a"); if (!silent && sigSkill(e)) break;
        if (!silent) { anim(e.a, "act", 400); playOr(e.a, "cast"); FX("ring", ftEl(e.a), "#ffe14a", 24); sfx(e.sid ? "sk-" + e.sid : "skill", { vol: 0.85, fallback: "skill" }); banner(e.name + " !", "#fff", false, e.icon); } break;
      case "combo": if (!silent && e.pas) { sfx("explode", { vol: 0.7, gap: 150 }); popAt(e.d, e.name + " !", "#ff6b6b", true); FX("burst", ftEl(e.d), ["#ff4d5e", "#ffb43a", "#ffffff"], 16); break; } // a passive explosion (Curée, Cendres…): smaller than a real combo
        if (!silent) { sfx("combo"); banner("COMBO : " + e.name + " !", "#ff8ad8", true); PX("plasmaExplosion", e.d, { palette: ["#2a0a20", "#5a1448", "#a02a80", "#ff4fd8", "#ff8ad8", "#ffc8f0", "#ffffff", "#ffffff"], skip: 0.1 }); FX("ring", ftEl(e.d), "#ff8ad8", 40, 3); FX("burst", ftEl(e.d), ["#ff8ad8", "#ffffff", "#ffe14a"], 20); FX("flash", "#ff8ad8"); FX("shake", false); } break;
      case "ult": if (!silent) { const op = Object.keys(U).find((k) => U[k].cls === "dechue" && U[k].alive && U[k].side === e.side); if (op) cutIn(op, "ULTIME", "Aube et Crépuscule"); }
        if (!silent) { sfx("ult", { exact: true }); banner("ULTIME !", "#ffe14a", true); FX("flash", "#ffe14a"); FX("shake", true);
        scene.el.querySelectorAll(".gm-ft.hero").forEach((h) => { FX("burst", h, window.GMFX ? GMFX.COLORS.gold : "#ffe14a", 14); FX("ring", h, "#ffe14a", 30, 3); }); const st = scene.el; st.classList.remove("ultfx"); void st.offsetWidth; st.classList.add("ultfx"); clearTimeout(st._ult); st._ult = setTimeout(() => st.classList.remove("ultfx"), 950); } break;
      case "special": if (!silent) banner(e.text, "#ff6b6b", true); break;
      case "phase": if (U[e.u]) U[e.u].boss = { phase: e.phase }; if (!silent) { sfx("boss-phase", { exact: true }); if (e.text) banner(e.text, "#ff6b6b", true); FX("flash", "#ff2040"); FX("shake", true); FX("ring", ftEl(e.u), "#ff6b6b", 50, 3); } break;
      case "shield": if (U[e.u]) { U[e.u].shield = { hp: e.hp, max: e.max, el: e.el }; refreshUnit(e.u); }
        if (!silent && e.up) { sfx("shield"); banner("Bouclier de " + EL_NAME[e.el] + " !", EL_COLOR[e.el], true); FX("ring", ftEl(e.u), EL_COLOR[e.el], 44, 3); }
        if (!silent && !e.up && e.hp <= 0) { sfx("shield-break"); FX("burst", ftEl(e.u), [EL_COLOR[e.el], "#ffffff"], 26); FX("shake", true); }
        break;
      case "weak": if (!silent) banner("Nouveau point faible : " + EL_NAME[e.el], EL_COLOR[e.el], true); break;
      case "summon": {
        const mine = e.u.side === 0; // a spectre of the build "Invocation" fights with the heroes
        U[e.u.uid] = { hp: e.u.hp, max: e.u.maxHp, alive: true, st: {}, side: mine ? 0 : 1, name: e.u.name };
        const box = scene.el.querySelector(mine ? ".gm-heroes" : ".gm-foes");
        if (box) { box.insertAdjacentHTML("beforeend", fighterHtml(Object.assign({}, e.u), mine ? 0 : 1)); if (mine) { const f = box.lastElementChild; if (f) f.classList.add("spectre"); } refreshUnit(e.u.uid); crowd(); }
        if (!silent) { banner(mine ? "Spectre !" : "Invocation !", mine ? "#b8a0ff" : "#ff6b6b"); if (mine) sfx("spectre", { vol: 0.6 }); }
        break;
      }
      // build passives (data/passives.js): a small coloured name over the unit
      case "passive": if (!silent && !(passSeen[e.u + e.name] > Date.now() - 1200) && (passSeen[e.u + e.name] = Date.now())) { sfx("passive", { vol: 0.35, gap: 220 }); const P = info && info.passives; const f = P && P.families[e.fam]; popAt(e.u, e.name, f ? f.color : "#ffc94a"); } break;
      case "charge": if (U[e.u]) { U[e.u].ch = e.n; refreshUnit(e.u); } if (!silent && e.spent) { popAt(e.u, "Décharge ×" + e.spent, "#8a6bff", true); sfx("charge", { vol: 0.7 }); } break;
      case "barrier": if (U[e.u]) { if (!silent && e.v > (U[e.u].barrier || 0)) { sfx("barrier", { vol: 0.4, gap: 400 }); if (!(U[e.u].barrier > 0)) PX("divineShield", e.u, { palette: "glace", dur: 1.2 }); } U[e.u].barrier = e.v; refreshUnit(e.u); } break;
      case "end": scene.ended = true; if (!silent) { banner(e.winner === 0 ? "Victoire !" : e.timeout ? "Temps écoulé…" : "Défaite…", e.winner === 0 ? "#7dff8a" : "#ff6b6b", true); if (e.winner === 0) FX("confetti"); else FX("flash", "#400010"); sfx(e.winner === 0 ? "victory" : "defeat", { vol: 0.7, exact: true }); } break;
      default: break;
    }
  }
  // the clock of the fight
  setInterval(() => {
    if (!V || !R || !scene.el || scene.encId == null) return;
    const el = (Date.now() - scene.t0) * spd();
    const visible = scene.el.isConnected && !document.hidden;
    let n = 0;
    while (scene.idx < scene.events.length && scene.events[scene.idx].at <= el) { const e = scene.events[scene.idx++]; applyEvent(e, !visible || n > 6 || (OPT.lite && e.t !== "end")); n++; }
    // the fight is over on the server side too: ask for the next one
    if (el > scene.dur + 250 && !scene.synced) { scene.synced = true; makeReport(); send("sync"); if (lastReport && lastReport.win === false && tab === "donjon") render(); }
  }, 60);
  function encInfo() {
    const box = document.getElementById("gm-encinfo"); const E = V && V.dungeon.enc;
    if (!box || !E) return;
    box.innerHTML = E.foes.map((f) => `<div class="gm-foeinfo ${f.rare ? "rare" : ""}"><b>${esc(f.name)}</b>${f.affixes.length ? ` <span style="color:#ffb43a">[${f.affixes.map(esc).join(", ")}]</span>` : ""}
      <span class="gm-mut">${f.weakEl.length ? " · faible : " + elList(f.weakEl) : ""}${f.resistEl.length ? " · résiste : " + elList(f.resistEl) : ""}${f.immune.length ? " · immunisé : " + elList(f.immune) : ""}</span></div>`).join("");
  }
  // the mine: a piece of ore jumps out now and then (colour of the best unlocked ore)
  setInterval(() => {
    if (!V || !R || tab !== "mine" || document.hidden) return;
    const sc = document.getElementById("gm-mine-scene");
    const ws = sc ? sc.querySelectorAll(".gm-worker") : [];
    if (!ws.length) return;
    const w = ws[Math.floor(Math.random() * ws.length)];
    const mats = R.MATERIALS.filter((mt) => V.mine.depth >= mt.depth);
    const mt = mats[Math.floor(Math.random() * mats.length)];
    const o = document.createElement("i");
    o.className = "gm-ore";
    o.style.background = mt.color; o.style.color = mt.color;
    const flip = w.classList.contains("flip");
    o.style.left = (w.offsetLeft + (flip ? -2 : 52)) + "px"; o.style.bottom = "34px";
    o.style.setProperty("--dx", (flip ? -10 : 10) + "px");
    sc.appendChild(o);
    sfx("mine", { vol: 0.35 });
    setTimeout(() => o.remove(), 1200);
  }, 700);
  // ----- dungeon -----
  // ----- small floating window (the drawer's "Réduire" mode) -----
  const mini = () => !!(window.SIDE && window.SIDE.mode === "mini");
  const onDonjon = () => tab === "donjon" || mini();
  window.addEventListener("gn:side-mode", () => render());
  function miniView() {
    const d = V.dungeon;
    const team = V.team.map((id) => V.units.find((u) => u.id === id)).filter(Boolean);
    return `<div class="gm gm-mini">
      <div class="gm-mini-top"><span>${ic("etage")} ${d.maps && d.maps.active ? "Carte " + d.maps.active.tier : d.farming ? "Entraîn. " + d.fighting : "Étage " + d.floor}</span><span>${ic("or")} ${fmt(V.gold)}</span><span>${ic("orbe")} ${V.orbs}</span></div>
      <div id="gm-stage-slot"></div>
      ${d.blocked ? `<p style="color:var(--bad);margin:4px 0 0">${ic("ko")} Gardien trop fort : entraînement</p>` : ""}
      ${team.length ? ultButton(d) : "<p>Ajoute des persos à ton équipe.</p>"}
    </div>`;
  }

  function donjonView() {
    const d = V.dungeon;
    const team = V.team.map((id) => V.units.find((u) => u.id === id)).filter(Boolean);
    const E = d.enc, map = d.maps && d.maps.active;
    const title = map ? `Carte palier ${map.tier} · étape ${Math.min(map.step + 1, map.packs + 1)}/${map.packs + 1}`
      : d.farming ? "Entraînement à l'étage " + d.fighting : `Étage ${d.floor} · ${esc(d.zone)}`;
    const sub = map ? `Butin +${map.loot} % · ${map.modNames.map(esc).join(" · ") || "sans modificateur"}`
      : E && E.guardian ? "GARDIEN" : `Groupe ${Math.min(d.kills + 1, d.perFloor)} / ${d.perFloor} · record : ${d.best}`;
    return `<div class="gm-card">
      <h3>${title}</h3><p class="gm-mut" style="margin:0 0 4px">${sub}</p>
      <div id="gm-stage-slot"></div>
      <div id="gm-encinfo" class="gm-encinfo"></div>
      ${d.blocked && !map ? blockedHtml(d) : guardianHtml(d)}
      ${team.length ? `<div class="gm-acts">${ultButton(d)}${mapsBtn(d)}</div>${lastReport ? `<button class="gm-repchip ${lastReport.win ? "" : "bad"}" id="gm-rep">📊 Dernier combat : ${lastReport.win ? "victoire" : "défaite, voir pourquoi"} ›</button>` : ""}` : '<p style="color:var(--bad)">Ajoute des personnages à ton équipe (onglet Héros).</p>'}
    </div>
    ${mapsOpen || map ? mapsHtml(d) : ""}
    <div class="gm-card"><h3>Équipe (${team.length}/${R.TEAM_MAX})</h3>${d.treeFree > 0 ? `<p class="gm-warn">★ ${d.treeFree} point(s) d'arbre d'éveil à dépenser (onglet Héros) !</p>` : ""}<div class="gm-units">${team.map(unitMini).join("")}</div>${guideHtml()}</div>
    ${journalHtml()}`;
  }
  // journal folded by default: one line with the last event, tap to open
  function journalHtml() {
    const last = (V.log[0] || {}).text || "Rien pour l'instant.";
    if (!journalOpen) return `<button class="gm-jbar" id="gm-jopen">Journal ▸ <span>${esc(last)}</span></button>`;
    return `<div class="gm-card"><div class="gm-row" style="justify-content:space-between"><h3 style="margin:0">Journal</h3><span class="gm-seg"><button class="${logTab === "main" ? "on" : ""}" data-logtab="main">Important</button><button class="${logTab === "loot" ? "on" : ""}" data-logtab="loot">Butin</button></span><button class="gm-sndbtn" id="gm-jopen" title="Replier">▾</button></div>
      <ul class="gm-log">${(logTab === "loot" ? V.lootLog || [] : V.log).map((l) => `<li><span class="gm-mut">${ago(l.at)}</span> ${esc(l.text)}</li>`).join("") || "<li>Rien pour l'instant.</li>"}</ul></div>`;
  }
  // the 2nd big button: opens the maps panel (end game)
  function mapsBtn(d) {
    const M = d.maps;
    const sub = !M ? "" : M.active ? "en cours" : !M.unlocked ? "étage " + M.unlockAt : (M.tiers || []).length + " palier(s)";
    return `<button class="gm-mapbtn ${mapsOpen ? "on" : ""}" id="gm-maps" ${M && M.active ? "disabled" : ""}>🗺️ Cartes<br><small>${esc(sub)}</small></button>`;
  }
  let logTab = "main", journalOpen = false, mapsOpen = false;
  const ago = (t) => { const m = Math.floor((Date.now() - (t || Date.now())) / 60000); return m < 1 ? "à l'instant" : m < 60 ? m + " min" : Math.floor(m / 60) + " h"; };
  // the next guardian: its picture and weak points, so the team can be prepared
  function guardianHtml(d) {
    const g = d.guardian;
    if (!g || (d.maps && d.maps.active)) return "";
    const left = g.floor - d.floor;
    return `<div class="gm-guard"><img class="gm-gimg" src="${ui(g.img)}" alt="" onerror="this.remove()"><div><b>${left > 0 ? "Prochain gardien (étage " + g.floor + ")" : "Gardien de cet étage"}</b> : ${esc(g.name)}<br>
      <span class="gm-mut">Faible : ${elList(g.weakEl) || "rien"}${g.resistEl.length ? " · résiste : " + elList(g.resistEl) : ""}</span></div></div>`;
  }
  // element guide and combos (lib/rules.js ELEMENT_GUIDE, COMBOS)
  function guideHtml() {
    if (!R.ELEMENT_GUIDE) return "";
    return `<details class="gm-help gm-guide"><summary>Guide des éléments et des combos</summary>
      ${R.ELEMENT_GUIDE.map(([el, t]) => `<div>${elIco(el)} <b style="color:${EL_COLOR[el]}">${EL_NAME[el]}</b> : ${esc(t)}</div>`).join("")}
      <div style="margin-top:6px"><b>Combos</b> (2 persos d'éléments différents) :</div>
      ${R.COMBOS.map(([name, a, b, t]) => `<div>${elIco(a)}+${elIco(b)} <b>${esc(name)}</b> : ${esc(t)}</div>`).join("")}
      <div class="gm-mut" style="margin-top:6px">Le style d'un perso vient de son arbre d'éveil (ou de l'élément de son arme). Faiblesse x1,5, résistance x0,5. Un bouclier de boss se brise vite avec son élément.</div></details>`;
  }
  const elIco = (el) => el ? `<img class="gm-elico" src="${ui("el-" + el + ".png")}" alt="${EL_NAME[el] || el}" title="${EL_NAME[el] || el}" onerror="this.remove()">` : "";
  const unitEl = (u) => (u.perks && u.perks.element) || null;
  function ultButton(d) {
    const full = d.ult >= d.ultMax;
    const pc = Math.round((d.ult / d.ultMax) * 100);
    return `<button class="gm-tap ${full ? "ult" : ""}" id="gm-tap" title="Tape pour remplir la jauge (les victoires aussi). Pleine : touche pour l'ULTIME, tous tes héros lancent leurs compétences.">${full ? "★ ULTIME ! Touche ! ★" : `${ic("donjon")} <span class="gm-ultl">Ultime<small>tape pour charger</small></span> <span class="gm-ultbar"><i style="width:${pc}%"></i><b>${pc} %</b></span>`}</button>`;
  }
  // end game: maps with modifiers
  let mapTier = 1; const mapMods = new Set();
  function mapsHtml(d) {
    const M = d.maps;
    if (!M) return "";
    if (!M.unlocked) return `<div class="gm-card"><h3>Cartes</h3><p class="gm-mut">Débloquées à l'étage ${M.unlockAt} (record : ${d.best}).</p></div>`;
    if (M.active) return `<div class="gm-card"><h3>Carte en cours</h3><p>Palier ${M.active.tier} (niveau de l'étage ${M.active.floor}) · étape ${Math.min(M.active.step + 1, M.active.packs + 1)}/${M.active.packs + 1} · butin +${M.active.loot} %</p>
      <p class="gm-mut">${M.active.modNames.map(esc).join("<br>") || "Aucun modificateur"}</p><button class="gm-btn danger" id="gm-mapquit">Abandonner</button></div>`;
    mapTier = Math.min(mapTier, M.tiers.length);
    const t = M.tiers[mapTier - 1];
    const loot = [...mapMods].reduce((s, id) => s + M.mods[id].loot, 0);
    return `<div class="gm-card"><h3>Cartes</h3>
      <p class="gm-mut">${M.done} carte(s) finie(s). ${8} groupes + un boss. Les modificateurs rendent la carte plus dure et le butin meilleur (4 max).</p>
      <div class="gm-row"><select class="gm-sel" id="gm-maptier">${M.tiers.map((x) => `<option value="${x.tier}" ${x.tier === mapTier ? "selected" : ""}>Palier ${x.tier} (étage ${x.floor})</option>`).join("")}</select></div>
      <div class="gm-mods">${Object.entries(M.mods).map(([id, m]) => `<label><input type="checkbox" data-mapmod="${id}" ${mapMods.has(id) ? "checked" : ""}> ${esc(m.name)} <span class="gm-mut">+${m.loot} %</span></label>`).join("")}</div>
      <p>Butin +${loot} % · coût ${ic("or")} ${fmt(t.cost)}</p>
      <div class="gm-row"><button class="gm-btn gold" id="gm-mapgo" ${V.gold >= t.cost ? "" : "disabled"}>Lancer la carte</button>
      ${M.last && M.tiers[M.last.tier - 1] ? `<button class="gm-btn" id="gm-mapagain" ${V.gold >= M.tiers[M.last.tier - 1].cost ? "" : "disabled"}>↻ Relancer (palier ${M.last.tier}${M.last.mods.length ? " + " + M.last.mods.length + " modif." : ""})</button>` : ""}</div></div>`;
  }

  // Mythique, Céleste and Secret get a full-screen reveal, one after the other (tap to go on).
  // A character with a `portrait` (data/roster.js) gets it too, whatever its tier,
  // and the reveal shows the portrait instead of the combat sprite.
  function reveal(list) {
    const big = list.filter((p) => p.portrait || R.rarityOf(p.rarity).rank >= R.RARITY.mythique.rank);
    const next = () => {
      const p = big.shift();
      if (!p) return;
      const t = R.rarityOf(p.rarity);
      const ov = document.createElement("div");
      ov.className = "gm-reveal r-" + t.id;
      ov.style.setProperty("--c", t.color);
      const stars = t.rank >= R.RARITY.celeste.rank ? Array.from({ length: 28 }, () =>
        `<i class="gm-star" style="left:${Math.random() * 100}%;animation-duration:${2 + Math.random() * 3}s;animation-delay:${Math.random() * 3}s"></i>`).join("") : "";
      ov.innerHTML = `<div class="gm-rays"></div>${stars}<div class="gm-orb"></div><div class="gm-flash"></div>
        <div class="gm-rv-in"><div class="gm-rv-tier">${esc(t.name.toUpperCase())}${p.secret ? " !" : ""}</div>
        ${p.portrait
          ? `<div class="gm-rv-portrait"><img src="/games/gachamax/sprites/${encodeURIComponent(p.portrait)}" alt="" onerror="this.parentNode.remove()"></div>`
          : `<div class="gm-rv-art">${unitArt({ cls: p.cls, art: p.art, className: R.classInfo(p.cls).name }, 144)}</div>`}
        <div class="gm-rv-name">${esc(p.name)}</div><div class="gm-rv-cls">${esc(R.classInfo(p.cls).name)}${p.dup ? " · doublon : +" + p.frag + " fragments" : " · Nouveau !"}</div><div class="gm-rv-roles">${roleTags(p.cls)}</div>
        <div class="gm-rv-tap">Touche pour continuer</div></div>${big.length ? `<button class="gm-btn alt gm-rv-skip">Passer (${big.length + 1})</button>` : ""}`;
      // combat sprite (big), not the small out-of-combat one
      ov.querySelectorAll("img[data-mini]").forEach((im) => im.removeAttribute("data-mini"));
      document.body.appendChild(ov);
      if (window.GMSprite) GMSprite.upgrade(ov);
      const opened = Date.now();
      ov.onclick = (e) => {
        if (e.target.closest(".gm-rv-skip")) { ov.remove(); big.length = 0; return; } // skip all the reveals
        if (Date.now() - opened < 1500) return; ov.remove(); next();
      };
    };
    next();
  }
  function blockedHtml(d) {
    const promo = V.units.filter((u) => u.canPromote);
    const team = V.team.map((id) => V.units.find((u) => u.id === id)).filter(Boolean);
    const tips = [];
    if (d.treeFree > 0) tips.push(`<b style="color:var(--gold)">${d.treeFree} point(s) d'arbre libres</b> : chaque point rend plus fort (onglet Héros → Arbre d'éveil).`);
    if (promo.length) tips.push(`<b style="color:var(--gold)">Promotion disponible</b> pour ${promo.map((u) => esc(u.name)).join(", ")} (onglet Héros).`);
    if (team.some((u) => u.level < (u.maxLevel || 20))) tips.push("Ton équipe s'entraîne à l'étage d'avant : le gardien est retenté dès un niveau gagné ou après 1 min 30.");
    if (!team.some((u) => R.isHealerClass(u.cls))) tips.push("Un soigneur garde l'équipe en vie.");
    const E = V.dungeon.enc, boss = E && E.foes.find((f) => f.boss);
    if (boss && boss.weakEl.length && !team.some((u) => boss.weakEl.includes(unitEl(u)))) tips.push(`Aucun perso de ton équipe n'a son point faible : prends un style ${elList(boss.weakEl)} dans l'arbre, ou une arme de cet élément (composants Essence à la forge).`);
    if (boss && boss.weakEl.length) tips.push(`Son point faible : ${elList(boss.weakEl)} (styles de l'arbre d'éveil). Son bouclier se brise vite avec ${elList([boss.weakEl[0]])}.`);
    if (team.length < R.TEAM_MAX) tips.push(`Ton équipe n'a que ${team.length} membre(s) sur ${R.TEAM_MAX}.`);
    tips.push("Forge de meilleures armes (onglet Forge) et éveille tes persos du gacha.");
    return `<p style="color:var(--bad);font-weight:600;margin-bottom:0">${ic("ko")} Gardien de l'étage ${d.floor} : ${esc(d.blocked)}</p><ul class="gm-hint">${tips.map((t) => `<li>${t}</li>`).join("")}</ul>`;
  }
  function unitMini(u) {
    return `<div class="gm-unit"><div class="gm-row">${unitArt(u, 48)}<div><b>${esc(u.name)}</b> ${elIco(unitEl(u))}${u.treeFree > 0 ? ' <span class="gm-dot" title="Points d\'arbre à dépenser">★</span>' : ""}<br><span class="gm-mut">${esc(u.className)} · ${lvlText(u)}</span>${u.kind === "gacha" ? "<br>" + stars(u.rarity) : ""}</div></div>
      ${xpBar(u)}</div>`;
  }
  const lvlText = (u) => "Niv. " + u.level + (u.maxLevel && u.level >= u.maxLevel ? " (max)" : "");
  const xpBar = (u) => `<div class="gm-bar xp" title="Expérience"><i style="width:${u.xpNext && u.level < (u.maxLevel || 99) ? Math.round((u.xp / u.xpNext) * 100) : 100}%"></i></div>`;
  // what each stat does (shown under the stats of a unit)
  const STAT_COL = { hp: "#ff6b6b", str: "#ff9f43", mag: "#c9a8ff", skl: "#4fd1c5", spd: "#7ee081", lck: "#ffd166", def: "#9fb3d1", res: "#7fd4ff" };
  const STAT_HELP = {
    hp: "PV : la vie du perso en combat.",
    str: "Force : dégâts des armes, chance d'étourdir, saignements plus forts. À la mine : +1,2 % de production par point.",
    mag: "Magie : dégâts des sorts et des éléments, soins, brûlure et poison plus forts.",
    skl: "Technique : précision, critiques, chance de geler. À la forge : ta meilleure Technique / 2 = % de chance de qualité supérieure.",
    spd: "Vitesse : agit avant, 4 de plus que l'ennemi = frappe deux fois, esquive. 20 et 40 de Vitesse : compétences 1 tour plus vite.",
    lck: "Chance : critiques, esquive, chance de geler, protège des critiques. +1 % d'or par point (moyenne de l'équipe).",
    def: "Défense : réduit les dégâts physiques, les saignements et les étourdissements ; renforce la Provocation.",
    res: "Résistance : réduit les dégâts magiques et élémentaires, la brûlure, le poison et le gel.",
  };
  // the class skills of a unit, with ITS numbers (lib/rules.js SKILLS, skillText)
  function skillsHtml(u) {
    const list = (R.SKILLS && R.SKILLS[R.familyOf(u.cls)]) || [];
    if (!list.length) return "";
    const open = R.skillsFor(u.cls, u.level).map((x) => x.i);
    return `<div class="gm-skills">${list.map((sk, i) => `<div class="${open.includes(i) ? "" : "locked"}">${sk.icon ? `<img class="gm-skico" src="${ui(sk.icon)}" alt="">` : ""}<b>${esc(sk.name)}</b>${open.includes(i) ? "" : ` <span class="gm-mut">(niveau ${sk.lvl})</span>`}<br><span class="gm-mut">${rich(R.skillText(sk, u.stats, u.might))}</span></div>`).join("")}</div>`;
  }
  // ASCENDANCE v2 (data/ascend.js): Épreuve, choice between the 2 of the group, then 4 branches
  // (notable -> notable -> one of two), 2 points per notable, 2 points per Épreuve (8 max)
  function ascHtml(u) {
    const A = info && info.ascend, a = u.ascInfo, P = info && info.passives;
    if (!A || !a || !P) return "";
    const mine = A.filter((x) => x.group === a.group);
    const pas = (id) => P.list[id] || { name: id, text: "" };
    const trials = (info.ascTrials || []).map((t, i) => `<span class="gm-pill" style="${(a.trials || [])[i] ? "color:var(--gold);border-color:var(--gold)" : ""}">${(a.trials || [])[i] ? "✓" : "○"} ${esc(t.name)}</span>`).join("");
    let body;
    if ((u.level || 1) < info.ascLevel) body = `<span class="gm-mut">Au niveau ${info.ascLevel} : l'Épreuve, puis une Ascendance au choix (${mine.map((x) => esc(x.name)).join(" ou ")}).</span>`;
    else if (!a.unlocked) body = `<span class="gm-mut">Seul contre un gardien d'Épreuve : bats-le ou tiens 20 tours pour débloquer l'Ascendance.</span><div class="gm-row"><button class="gm-btn gold" data-trial="${u.id}" ${V.gold >= info.trialCost ? "" : "disabled"}>Tenter l'Épreuve (${fmt(info.trialCost)} or)</button></div>`;
    else if (!a.id) body = `<span class="gm-mut">Épreuve réussie ! Choisis (définitif, sauf réinitialisation à 5000 or) :</span>${mine.map((x) => `<div class="gm-asc-c"><b>${esc(x.name)}</b> <span class="gm-mut">· ${esc(x.role)}</span><br><span class="gm-mut">${x.branches.map(esc).join(" · ")}</span><div class="gm-row"><button class="gm-btn ok" data-ascend="${u.id}" data-asc="${x.id}">Choisir</button></div></div>`).join("")}`;
    else {
      const cur = A.find((x) => x.id === a.id), took = (id) => a.nodes.includes(id), has = (b, sl) => took(`${cur.id}-${b}-${sl}`);
      const can = (n) => !took(n.id) && a.used + n.cost <= a.points && (n.slot === 0 || (n.slot === 1 ? has(n.branch, 0) : has(n.branch, 1) && !has(n.branch, n.slot === 2 ? 3 : 2)));
      const node = (n) => { const p = pas(n.passive), t = took(n.id), c = can(n);
        return `<div class="gm-asc-n ${t ? "on" : ""}"><b>${esc(p.name)}</b> <span class="gm-mut">(${n.cost} pt)</span><br><span class="gm-mut">${rich(p.text)}</span>${t ? "" : `<div class="gm-row"><button class="gm-btn ${c ? "ok" : "alt"}" data-asctake="${u.id}" data-node="${n.id}" ${c ? "" : "disabled"}>Prendre</button></div>`}</div>`; };
      body = `<b>${esc(cur.name)}</b> <span class="gm-mut">· ${esc(cur.role)} · ${a.used}/${a.points} point(s)</span>
        <div class="gm-asc-b">${cur.branches.map((bn, b) => { const ns = cur.nodes.filter((n) => n.branch === b).sort((x, y) => x.slot - y.slot);
          return `<div class="gm-asc-br"><b class="gm-mut">${esc(bn)}</b>${node(ns[0])}<div class="gm-asc-ar">▼</div>${node(ns[1])}<div class="gm-asc-ar">▼ l'un OU l'autre</div>${node(ns[2])}${node(ns[3])}</div>`; }).join("")}</div>
        <div class="gm-row"><button class="gm-btn danger" data-ascreset="${u.id}">Changer d'Ascendance (5000 or)</button></div>`;
    }
    return `<div class="gm-ascd"><h4 style="margin:4px 0">Ascendance${a.id ? " : " + esc((A.find((x) => x.id === a.id) || {}).name || "") : ""}</h4><div class="gm-pills" style="margin:4px 0">${trials}</div><div class="gm-mut">2 points par Épreuve réussie ; chaque notable coûte 2 points.</div>${body}</div>`;
  }
  // something to do in the Ascendance: Épreuve to try, Ascendance to choose, points to spend
  function ascTodo(u) {
    const a = u.ascInfo;
    if (!a || !info || (u.level || 1) < info.ascLevel) return false;
    return !a.unlocked || !a.id || a.points - a.used >= 2;
  }
  // item pictures (ui/arm-*.png, ench-*.png, jewel.png), with the emoji if the file is missing
  const itemImg = (file, emoji, px) => `<img class="gm-itm" src="${ui(file)}" alt="${emoji}" style="width:${px || 20}px;height:${px || 20}px" onerror="this.replaceWith(document.createTextNode('${emoji}'))">`;
  // ARMOUR: one select per slot (lib/armor.js); any class can wear any armour
  function armorSlotsHtml(u) {
    const AI = info && info.armor;
    if (!AI || !V.armors) return "";
    return `<div class="gm-armor">${Object.entries(AI.slots).map(([slot, d]) => {
      const list = V.armors.filter((a) => a.slot === slot).sort((a, b) => (b.unique ? 9 : b.quality) - (a.unique ? 9 : a.quality) || b.tier - a.tier);
      const cur = u.armor && u.armor[slot];
      return `<label class="gm-aslot"><span title="${esc(d.name)}">${itemImg("arm-" + slot + ".png", d.icon, 20)}</span><select class="gm-sel" data-aequip="${u.id}" data-aslot="${slot}"><option value="">${esc(d.name)} : rien</option>${list.map((a) => `<option value="${a.id}" ${cur === a.id ? "selected" : ""}>${esc(a.name)} (${esc(a.unique ? "Unique" : QNAME(a.quality))})${a.owner && a.owner !== u.id ? " — prise" : ""}</option>`).join("")}</select></label>`;
    }).join("")}</div>`;
  }
  // BUILD: the families of the unit's passives (tree + weapon), with their effects
  function buildHtml(u) {
    const P = info && info.passives;
    const pass = (u.perks && u.perks.pass) || [];
    if (!P) return "";
    const count = {}, power = {};
    pass.forEach((x) => { const p = P.list[x.id]; if (!p) return; power[x.id] = (power[x.id] || 0) + (x.k || 1); p.fam.forEach((f) => { count[f] = (count[f] || 0) + 1; }); });
    const fams = Object.entries(count).sort((a, b) => b[1] - a[1]);
    const pip = (n, c) => `<span class="pips">${Array.from({ length: Math.max(5, Math.min(10, n)) }, (_, i) => `<i style="${i < n ? "background:" + c : ""}"></i>`).join("")}</span>`;
    // where the passives come from
    const SRC = { arbre: "Arbre", arme: "Arme", armure: "Armure", enchant: "Enchant.", joyau: "Joyaux", ascendance: "Ascendance", kit: "Kit" };
    const bySrc = {}; pass.forEach((x) => { const k = x.src || "arbre"; bySrc[k] = (bySrc[k] || 0) + 1; });
    const D = V.dummy && V.dummy.unitId === u.id ? V.dummy : null;
    const dTotal = D ? Math.max(1, D.total) : 1;
    const dummyHtml = `<div class="gm-row"><button class="gm-btn alt" data-dummy="${u.id}">🎯 Mannequin (étage ${V.dungeon.best || 1})</button></div>
      ${D ? `<div class="gm-dummy"><b>${fmt(D.perRound)} dégâts / tour</b> <span class="gm-mut">(étage ${D.floor}, ${D.rounds} tours)${D.prev ? ` · avant : ${fmt(D.prev.perRound)} (${D.perRound >= D.prev.perRound ? "+" : ""}${Math.round((D.perRound / Math.max(1, D.prev.perRound) - 1) * 100)} %)` : ""}</span>
        ${!D.total ? `<div class="gm-mut">Aucun dégât : un soigneur pur ne frappe pas quand personne n'est blessé. Le nœud « Châtiment » de l'arbre, la Valkyrie ou l'Ascendance Inquisiteur le font frapper.</div>` : ""}
        ${D.parts.slice(0, 8).map(([k, v]) => `<div class="gm-dr"><span>${esc(k)}</span><i style="width:${Math.max(2, Math.round((v / dTotal) * 100))}%"></i><span class="num">${Math.round((v / dTotal) * 100)} %</span></div>`).join("")}</div>` : ""}`;
    return `<div class="gm-build"><b>Build</b> ${window.GMTuto ? `<button class="gm-sndbtn" data-tutob="build" title="Comment marchent les builds ?">❔</button>` : ""} <span class="gm-mut">· ${Object.keys(power).length} passif(s) · ${Object.entries(bySrc).map(([k, n]) => (SRC[k] || k) + " " + n).join(" · ")}</span>
      <div class="fams">${fams.map(([f, n]) => { const F = P.families[f]; return F ? `<span class="fam"><img class="gm-elico" src="${ui(F.icon)}" alt="" onerror="this.remove()"><b style="color:${F.color}">${esc(F.name)}</b>${pip(n, F.color)}</span>` : ""; }).join("")}</div>
      <details><summary class="gm-mut">Voir les passifs</summary>${Object.entries(power).map(([id, k]) => { const p = P.list[id]; const F = P.families[p.fam[0]] || {}; return `<div>${pLink(id, p.name, F.color)}${k > 1.05 ? ` <span class="gm-pw">×${String(Math.round(k * 10) / 10).replace(".", ",")}</span>` : ""} : <span class="gm-mut">${k > 1.05 ? scaleText(p.text, k) : rich(p.text)}</span></div>`; }).join("")}</details>
      ${combosHtml(u)}
      ${dummyHtml}</div>`;
  }
  // rarity tier badge (Commun … Secret)
  const stars = (rar) => { const t = R.rarityOf(rar); return `<span class="gm-rar r-${t.id}" style="color:${t.color}">${esc(t.name)}</span>`; };

  // ----- HEROES: thumbnails on top, ONE hero sheet below with 4 sub-tabs -----
  // heroOpen: the hero sheet is shown (on a phone it replaces the grid; on a wide screen both are side by side)
  let heroSel = "", heroSub = "stats", heroOpen = false, heroSort = "rar", heroFilt = "all";
  try { const o = JSON.parse(localStorage.getItem("gm_hero") || "{}"); heroSel = o.u || ""; heroSub = o.s || "stats"; heroSort = o.so || "rar"; heroFilt = o.f || "all"; } catch (e) {}
  const saveHero = () => { try { localStorage.setItem("gm_hero", JSON.stringify({ u: heroSel, s: heroSub, so: heroSort, f: heroFilt })); } catch (e) {} };
  // ----- COLOUR CODES (one scale for heroes AND items; ui/rframe-<key>.png are the PixelLab frames) -----
  const RKEY = { commun: "commun", rare: "rare", epique: "epique", legendaire: "leg", mythique: "myth", celeste: "cel", secret: "secret" };
  const RCOL = { commun: "#b9bdc9", peu: "#5fd36a", rare: "#4fa8ff", epique: "#b067ff", leg: "#ffb43a", myth: "#ff4f6d", cel: "#7ff3ff", secret: "#ffffff" };
  const heroKey = (u) => (u.kind === "gacha" ? RKEY[u.rarity] || "commun" : "commun");
  const itemKey = (it) => (it.unique ? "secret" : it.renown ? "leg" : ["commun", "peu", "rare", "epique", "leg", "myth"][it.quality || 0] || "commun");
  // "Mon ordre": the order dragged by the player (kept by the server, V.order); new things go at the end
  function byOrder(list, key, idOf) {
    const pos = new Map(((V.order || {})[key] || []).map((id, i) => [id, i]));
    const at = (x, i) => (pos.has(idOf(x)) ? pos.get(idOf(x)) : 1e6 + i);
    return list.map((x, i) => [x, at(x, i)]).sort((a, b) => a[1] - b[1]).map((a) => a[0]);
  }
  // DRAG to reorder ("Ranger" mode), with the finger or the mouse. Items carry data-drag="<id>".
  let dragMode = ""; // "" or the list being arranged: heroes / w / a / j
  function enableDrag(box, list, ids) {
    if (!box) return;
    box.querySelectorAll("[data-drag]").forEach((el) => {
      el.style.touchAction = "none";
      el.onpointerdown = (e) => {
        e.preventDefault();
        const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        const ghost = el.cloneNode(true); ghost.classList.add("gm-ghost");
        Object.assign(ghost.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", zIndex: 90, pointerEvents: "none" });
        document.body.appendChild(ghost); el.classList.add("gm-dragsrc");
        let target = el;
        const move = (ev) => {
          ghost.style.left = ev.clientX - dx + "px"; ghost.style.top = ev.clientY - dy + "px";
          const over = document.elementFromPoint(ev.clientX, ev.clientY); const t = over && over.closest && over.closest("[data-drag]");
          if (t && box.contains(t) && t !== target) { box.querySelectorAll(".gm-dropat").forEach((x) => x.classList.remove("gm-dropat")); target = t; if (t !== el) t.classList.add("gm-dropat"); }
          // scroll the page when the finger is near the top or bottom
          if (ev.clientY < 70) window.scrollBy(0, -12); else if (ev.clientY > innerHeight - 90) window.scrollBy(0, 12);
        };
        const up = () => {
          removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
          ghost.remove(); el.classList.remove("gm-dragsrc"); box.querySelectorAll(".gm-dropat").forEach((x) => x.classList.remove("gm-dropat"));
          if (target === el) return;
          const order = ids.slice(), from = order.indexOf(el.dataset.drag), to = order.indexOf(target.dataset.drag);
          if (from < 0 || to < 0) return;
          order.splice(to, 0, order.splice(from, 1)[0]);
          V.order = Object.assign({}, V.order, { [list]: order }); // shown at once, saved by the server
          send("order", { list, ids: order }); sfx("tap", { vol: 0.4 }); render();
        };
        addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
      };
    });
  }
  const qColor = (it) => it.unique ? "#ff8ad8" : it.renown ? "#ffa94d" : (R.QUALITIES[it.quality] || R.QUALITIES[0]).color;
  const qLabel = (it) => it.unique ? "Unique" : it.renown ? "Renommé · " + QNAME(it.quality) : QNAME(it.quality);
  const HSORTS = [["rar", "Rareté"], ["lvl", "Niveau"], ["el", "Élément"], ["cls", "Classe"], ["mine", "Mon ordre"]];
  const rarIdx = (u) => (u.kind === "gacha" ? R.RARITIES.findIndex((r) => r.id === u.rarity) : -1);
  function heroList() {
    let list = V.units.slice();
    if (dragMode === "heroes") { /* arranging: the whole list, no filter */ }
    else if (heroFilt === "team") list = list.filter((u) => u.inTeam);
    else if (heroFilt !== "all") list = list.filter((u) => unitEl(u) === heroFilt);
    const by = { rar: (a, b) => rarIdx(b) - rarIdx(a) || b.level - a.level, lvl: (a, b) => b.level - a.level || rarIdx(b) - rarIdx(a),
      el: (a, b) => String(unitEl(a)).localeCompare(String(unitEl(b))) || rarIdx(b) - rarIdx(a), cls: (a, b) => String(a.className).localeCompare(String(b.className)) || b.level - a.level }[heroSort];
    return heroSort === "mine" || dragMode === "heroes" ? byOrder(list, "heroes", (u) => u.id) : list.sort(by);
  }
  // one hero thumbnail: PixelLab frame in the rarity colour, chibi, element, level, awakening stars, team mark
  function vignette(u, small) {
    const k = heroKey(u), el = unitEl(u);
    const marks = small ? "" : `${u.awaken ? `<span class="gm-vst">${"★".repeat(u.awaken)}</span>` : ""}${u.inTeam ? '<span class="gm-vtm">ÉQ</span>' : ""}${u.treeFree > 0 || ascTodo(u) || mastToPick(u) ? '<span class="gm-vdot" title="Quelque chose à faire">!</span>' : ""}`;
    const img = u.art ? `<img class="gm-vimg" src="${sprUrl(u.art)}" alt="">` : `<span class="gm-vimg">${unitArt(u, 48)}</span>`;
    return `<span class="gm-vfr r-${k}">${el ? `<img class="gm-vel" src="${ui("el-" + el + ".png")}" alt="">` : ""}${marks}${img}<span class="gm-vlv">${small ? "" : "Nv "}${u.level}</span></span>`;
  }
  function equipeView() {
    const slots = V.createSlots;
    const nextSlot = slots.find((s) => !s.used);
    const canCreate = nextSlot && nextSlot.unlocked;
    if (!V.units.some((u) => u.id === heroSel)) heroSel = (V.units.find((u) => u.inTeam) || V.units[0]).id;
    const u = V.units.find((x) => x.id === heroSel);
    const list = heroList(), arranging = dragMode === "heroes";
    const els = [...new Set(V.units.map(unitEl).filter(Boolean))];
    const team = V.units.filter((x) => x.inTeam);
    const head = `<div class="gm-stick gm-hhead2"><div class="gm-ttl"><b>Héros</b><span>${V.units.length} · équipe ${team.length}/${R.TEAM_MAX}</span></div>
      <div class="gm-row gm-tools">${arranging ? `<span class="gm-hint">✋ Maintiens un héros et glisse-le à sa place.</span><button class="gm-btn ok" id="gm-dragdone">✓ Terminé</button>`
        : `<label class="gm-selw"><span>Trier</span><select class="gm-sel" id="gm-hsort">${HSORTS.map(([id, l]) => `<option value="${id}" ${heroSort === id ? "selected" : ""}>${l}</option>`).join("")}</select></label><button class="gm-btn info" data-arrange="heroes">✋ Ranger</button>`}</div>
      ${arranging ? "" : `<div class="gm-fchips">${[["all", "Tous"], ["team", "Équipe"]].map(([id, l]) => `<button class="gm-px ${heroFilt === id ? "on" : ""}" data-hf="${id}">${l}</button>`).join("")}${els.map((e) => `<button class="gm-px ${heroFilt === e ? "on" : ""}" data-hf="${e}" style="color:${EL_COLOR[e]}"><img src="${ui("el-" + e + ".png")}" alt="">${EL_NAME[e]}</button>`).join("")}</div>`}</div>`;
    const teamStrip = arranging ? "" : `<div class="gm-teamstrip gm-px"><div class="gm-tslab"><span>ÉQUIPE</span><span>${team.length}/${R.TEAM_MAX}</span></div><div class="gm-vgrid four">${team.map((x) => `<button class="gm-v" data-hsel="${x.id}" title="${esc(x.name)}">${vignette(x, true)}</button>`).join("")}</div></div>`;
    const grid = `<div class="gm-vgrid ${arranging ? "arranging" : ""}" id="gm-hgrid">${list.map((x) => `<button class="gm-v ${x.id === heroSel && heroOpen ? "pick" : ""}" ${arranging ? `data-drag="${x.id}"` : `data-hsel="${x.id}"`} title="${esc(x.name)}">${vignette(x)}<span class="gm-vnm">${esc(x.name)}</span></button>`).join("")}
      ${nextSlot && !arranging ? `<button class="gm-v add" id="gm-new" ${canCreate ? "" : "disabled"} title="${canCreate ? "Créer un héros" : "Débloqué à l'étage " + nextSlot.need}"><span class="gm-vfr r-commun"><span class="gm-vplus">+</span></span><span class="gm-vnm">${canCreate ? "Créer" : "Étage " + nextSlot.need}</span></button>` : ""}</div>`;
    return `<div class="gm-heroes2 ${heroOpen ? "open" : ""}"><div class="gm-hlist">${head}${teamStrip}${grid}</div><div class="gm-hsheet2">${heroSheet(u)}</div></div>`;
  }
  // ROLES of a class, as wiki-like tags (lib/rules.js ROLES / CLASS_ROLES)
  const roleTags = (cls) => (R.rolesOf ? R.rolesOf(cls) : []).map((id) => { const r = R.ROLES[id]; return r ? `<span class="gm-role" style="background:${r.color}26;border-color:${r.color};color:${r.color}">${esc(r.name)}</span>` : ""; }).join("");
  // MASTERIES (tree v3): 3 / 6 / 10 notables of a FAMILY -> choose 1 bonus of 3 per tier
  const famOf = (id) => ((info && info.tree && info.tree.families) || []).find((f) => f.id === id) || { name: id, color: "#ccc" };
  function masteryHtml(u) {
    const M = info && info.tree && info.tree.mastery; if (!M || !u.mastery) return "";
    const cnt = u.mastery.cnt || {}, open = u.mastery.open || [];
    const secs = Object.keys(M.list).filter((sec) => cnt[sec]).sort((a, b) => cnt[b] - cnt[a]);
    if (!secs.length) return `<div class="gm-mast"><b>Maîtrises</b> <span class="gm-mut">· prends ${M.at[0]} notables d'une même famille pour en ouvrir une (les ponts comptent pour leurs 2 familles).</span></div>`;
    return `<div class="gm-mast"><b>Maîtrises</b>${secs.map((sec) => `<div class="gm-masts"><b style="color:${famOf(sec).color}">${esc(M.names[sec])}</b> <span class="gm-mut">${cnt[sec]} notable(s) · paliers à ${M.at.join(" / ")}</span>
      ${M.list[sec].map((opts, t) => { const key = sec + "-" + t, isOpen = open.includes(key), pick = (u.masteries || {})[key];
        return `<div class="gm-mrow ${isOpen ? "" : "lock"}"><span class="gm-mut">${isOpen ? "Palier " + (t + 1) : "🔒 " + M.at[t]}</span>${opts.map((txt, i) => `<button class="gm-mopt ${pick === i ? "on" : ""}" ${isOpen ? `data-mast="${key}" data-u="${u.id}" data-c="${i}"` : "disabled"}>${rich(txt)}</button>`).join("")}</div>`; }).join("")}</div>`).join("")}</div>`;
  }
  const mastToPick = (u) => (u.mastery && u.mastery.open || []).filter((k) => !((u.masteries || {})[k] >= 0)).length;
  // the 2 main families of a hero's build, as little pills
  function famPills(u) {
    const P = info && info.passives; if (!P) return "";
    const count = {}; ((u.perks && u.perks.pass) || []).forEach((x) => { const p = P.list[x.id]; if (p) p.fam.forEach((f) => { count[f] = (count[f] || 0) + 1; }); });
    return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n]) => { const F = P.families[f]; return F ? `<span class="gm-pill" style="color:${F.color};border-color:${F.color}">${esc(F.name)} ${n}</span>` : ""; }).join("");
  }
  function heroSheet(u) {
    const SUB = [["stats", "Stats"], ["equip", "Équip."], ["arbre", "Arbre" + (u.treeFree > 0 ? " ★" + u.treeFree : "") + (mastToPick(u) ? " ◆" : "")], ["asc", "Ascend." + (ascTodo(u) ? " !" : "")], ["build", "Build"]];
    const rt = u.kind === "gacha" ? R.rarityOf(u.rarity) : null;
    const rline = rt ? `<div class="gm-mut">Rareté ${esc(rt.name)} : stats de base ×${String(rt.mult).replace(".", ",")} +${rt.bonus}, puis tout (arbre et équipement compris) ×${String(rt.post || 1).replace(".", ",")}. Niveau jamais sous ${Math.round((rt.catch || 0) * 100)} % de ton meilleur héros.</div>` : "";
    // SPLASH ART (or a placeholder: PixelLab backdrop + the chibi in big), then the animated chibi and the id card
    const k = heroKey(u), el = unitEl(u), rname = rt ? rt.name : "Héros créé";
    const splash = u.portrait ? `<img class="gm-spart" src="${sprUrl(u.portrait)}" alt="Splash art de ${esc(u.name)}">`
      : `<div class="gm-spph" style="--elc:${EL_COLOR[el] || "#8a6bff"}">${u.art ? `<img class="gm-spbig" src="${sprUrl(u.art)}" alt="">` : `<span class="gm-spbig">${unitArt(u, 168)}</span>`}<span class="gm-spsoon">Splash art à venir</span></div>`;
    const chibi = u.art ? `<img src="${sprUrl(u.art)}" alt="" data-gms="${esc(u.art)}" data-size="96">` : unitArt(u, 96);
    const head = `<div class="gm-splash r-${k}">${splash}<button class="gm-back gm-px" id="gm-hback">◀ Héros</button><span class="gm-rbadge r-${k}">${esc(rname)}</span>${u.portrait ? `<button class="gm-zoom gm-px" data-portrait="${esc(u.portrait)}" title="Voir en grand">⤢</button>` : ""}</div>
      <div class="gm-idc"><div class="gm-chibi">${chibi}</div><div class="gm-who"><b class="gm-hname">${esc(u.name)}</b>
        <div class="gm-whosub">${el ? `<img src="${ui("el-" + el + ".png")}" alt="">` : ""}${esc(u.className)}${el ? " · " + EL_NAME[el] : ""}</div>
        ${u.awaken ? `<div class="gm-vst big">${"★".repeat(u.awaken)}</div>` : ""}</div></div>
      <div class="gm-pills" style="margin:6px 0 2px">${roleTags(u.cls)}${famPills(u)}</div>
      ${xpBar(u)}${rline}
      <div class="gm-row">
        <button class="gm-btn ${u.inTeam ? "ok" : "alt"}" data-team="${u.id}">${u.inTeam ? "✓ Dans l'équipe" : "+ Équipe"}</button>
        ${u.kind === "gacha" ? `<button class="gm-btn ${u.mining ? "ok" : "info"}" data-mine="${u.id}">${u.mining ? "✓ Mine" : "⛏ Mine"}</button>` : ""}
      </div>`;
    const bar = `<div class="gm-subtabs">${SUB.map(([id, l]) => `<button data-hsub="${id}" class="${heroSub === id ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`;
    let body = "";
    if (heroSub === "equip") body = dollHtml(u);
    else if (heroSub === "arbre") body = `<div class="gm-row"><button class="gm-btn ${u.treeFree > 0 ? "gold" : "alt"}" data-tree="${u.id}">Ouvrir l'arbre d'éveil${u.treeFree > 0 ? " (" + u.treeFree + " pt)" : ""}</button>${u.treeSum && u.treeSum.element && info && info.tree ? `<span class="gm-style" style="color:${info.tree.elements[u.treeSum.element].color}">Style ${esc(info.tree.elements[u.treeSum.element].name)}</span>` : `<span class="gm-mut">${u.tree.length}/${u.treePoints} pt</span>`}</div>${masteryHtml(u)}<div class="gm-row" style="margin-top:8px"><button class="gm-btn alt" data-hsub="asc">Ascendance${ascTodo(u) ? " !" : ""} →</button></div>`;
    else if (heroSub === "asc") body = ascHtml(u) || `<span class="gm-mut">Chargement…</span>`;
    else if (heroSub === "build") body = buildHtml(u);
    else {
      const st = u.stats;
      const ref = (k) => Math.max(1, ...V.units.map((x) => x.stats[k] || 0)); // bar = compared to your best hero
      body = `<div class="gm-sbars gm-px">${R.STATS.map((k) => `<div class="gm-srow" title="${esc(STAT_HELP[k])}"><img src="${ui("st-" + k + ".png")}" alt=""><span style="color:${STAT_COL[k]}">${esc(R.STAT_NAMES[k])}</span><b>${st[k]}</b><i class="gm-sbar" style="--f:${STAT_COL[k]}"><i style="width:${Math.round((st[k] / ref(k)) * 100)}%"></i></i></div>`).join("")}</div>
        ${skillsHtml(u)}
        ${u.wskill ? `<div class="gm-skills"><div class="wsk">${u.wskill.icon ? `<img class="gm-skico" src="${ui(u.wskill.icon)}" alt="">` : ""}<b>${esc(u.wskill.name)}</b> <span class="gm-mut">(arme)</span><br><span class="gm-mut">${rich(u.wskill.text)}</span></div></div>` : ""}
        <details class="gm-help"><summary>À quoi servent les stats ?</summary>${R.STATS.map((k) => `<div>${esc(STAT_HELP[k])}</div>`).join("")}</details>
        ${u.canPromote ? `<div class="gm-row">${u.promos.map((p) => `<button class="gm-btn gold" data-promote="${u.id}" data-to="${p}">→ ${esc(R.classInfo(p).name)}</button>`).join("")}</div>` : ""}
        ${u.statPoints > 0 ? `<div class="gm-card gm-sp"><b>Points de stats</b> <span class="gm-mut">${u.spFree} libre(s) / ${u.statPoints} · 1 par niveau après 100 · +2 (PV +5) par point</span>
          <div class="gm-sprow">${R.STATS.map((k) => `<span>${R.STAT_NAMES[k].slice(0, 3)} <b>${(u.sp || {})[k] || 0}</b><button class="gm-btn alt" data-sp="${k}" data-u="${u.id}" data-d="-1" aria-label="${esc(R.STAT_NAMES[k])} moins" ${(u.sp || {})[k] ? "" : "disabled"}>−</button><button class="gm-btn ${u.spFree > 0 ? "gold" : "alt"}" data-sp="${k}" data-u="${u.id}" data-d="1" aria-label="${esc(R.STAT_NAMES[k])} plus" ${u.spFree > 0 ? "" : "disabled"}>+</button></span>`).join("")}</div></div>` : ""}
        ${u.kind === "gacha" ? `<div class="gm-row"><span class="gm-mut">Fragments : ${u.fragments} · niveau max ${u.maxLevel}</span>${u.awaken < R.AWAKEN_MAX ? `<button class="gm-btn alt" data-awaken="${u.id}" ${u.fragments >= R.AWAKEN_COST[u.awaken] ? "" : "disabled"} title="Stats +5 % et 10 niveaux de plus (chaque niveau donne aussi 1 point d'arbre, jusqu'à 150)">★ Éveil : +5 % stats, niveau max ${u.maxLevel + 10} (${R.AWAKEN_COST[u.awaken]} frag.)</button>` : ""}</div>` : ""}`;
    }
    return head + bar + `<div class="gm-hbody">${body}</div>`;
  }
  // EQUIPMENT DOLL: weapon + 4 armour slots around the hero. A slot opens the drawer (sheetHtml)
  function dollHtml(u) {
    const AI = info && info.armor;
    const w = u.weaponId ? V.weapons.find((x) => x.id === u.weaponId) : null;
    const slot = (key, label, it, img) => it
      ? `<button class="gm-dslot" data-doll="${key}" style="border-color:${qColor(it)}">${img}<span><b style="color:${qColor(it)}">${esc(it.name)}</b><br><small>${esc(qLabel(it))}</small></span></button>`
      : `<button class="gm-dslot empty" data-doll="${key}">${img}<span>+ ${esc(label)}</span></button>`;
    const arm = (sl) => { if (!AI) return ""; const id = u.armor && u.armor[sl], it = id && (V.armors || []).find((a) => a.id === id), d = AI.slots[sl];
      return slot(sl, d.name, it, itemImg("arm-" + sl + ".png", d.icon, 26)); };
    const wSlot = w ? slot("weapon", "Arme", w, wIcon(w, 26)) : `<button class="gm-dslot" data-doll="weapon">${u.weaponIcon ? wIcon({ icon: u.weaponIcon, tint: u.weaponTint }, 26) : ic("forge")}<span><b>${esc(u.weaponName)}</b><br><small>arme de base</small></span></button>`;
    return `<div class="gm-doll"><div class="wide">${wSlot}</div>${arm("casque")}${arm("plastron")}${arm("gants")}${arm("bottes")}</div>
      <p class="gm-mut">Touche un emplacement pour comparer et changer. Puissance ${u.might}.</p>${presetsHtml(u)}`;
  }


  // ----- awakening tree (Path of Exile size, ~1300 nodes). Data: info.tree (lib/tree.js),
  // the server checks every choice. Drag to move, pinch / wheel / buttons to zoom,
  // tap a node to see it; a far node shows the whole path it would take. -----
  let treeHit = -1;
  let treeOpen = null, treeSel = -1, treeSearch = "", treeSumOpen = false, treeKey = "";
  const tv = { x: 0, y: 0, z: 0.8 }; // view center (tree units) and zoom (px per unit)
  const tst = document.createElement("style");
  tst.textContent = `
.gm-treeov{position:fixed;inset:0;z-index:70;background:#07060f;display:flex;flex-direction:column;color:var(--fg);-webkit-user-select:none;user-select:none}
.gm-treeov input{-webkit-user-select:text;user-select:text}
.gm-tmap,.gm-tmap *{-webkit-user-select:none;user-select:none;-webkit-user-drag:none;-webkit-touch-callout:none}
.gm-th{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:2px solid var(--line);background:var(--panel);flex-wrap:wrap}
.gm-th .gm-tname{flex:1;min-width:150px}
.gm-th .gm-in{flex:1 1 100%;padding:6px 8px}
.gm-tmap{flex:1;position:relative;overflow:hidden;touch-action:none;background:radial-gradient(circle at center,rgba(40,30,80,.55) 0,rgba(7,6,15,.2) 75%),url("${ui("tree-bg.png")}") 0 0/256px auto repeat,#07060f;image-rendering:pixelated;cursor:grab}
.gm-tmap svg{position:absolute;inset:0;width:100%;height:100%}
.gm-tmap text{display:none;pointer-events:none}
.gm-tmap svg.z1 text.n,.gm-tmap svg.z0 text.k,.gm-tmap svg:not(.z1) text.f{display:block}
.gm-tmap .can{animation:gmTPulse 1.1s ease-in-out infinite}
@keyframes gmTPulse{50%{stroke:#fff;stroke-opacity:1}}
.gm-tzoom{position:absolute;right:8px;bottom:8px;display:flex;flex-direction:column;gap:6px}
.gm-tzoom .gm-btn{width:40px;padding:8px 0}
.gm-tinfo{padding:8px 10px;border-top:2px solid var(--line);background:var(--panel);min-height:108px;max-height:38vh;overflow:auto}
.gm-tinfo .gm-row{margin-top:6px}
.gm-tleg{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:.5rem;color:var(--mut);margin-top:6px}
.gm-style{display:inline-block;padding:2px 6px;border-radius:6px;border:1px solid currentColor;font-size:.5rem}
@media (prefers-reduced-motion:reduce){.gm-tmap .can{animation:none}}`;
  document.head.appendChild(tst);
  // tree data, unpacked once: arrays of nodes with index links
  let TD = null;
  function treeData() {
    if (TD || !info || !info.tree) return TD;
    const T = info.tree, KIND = { t: "start", s: "small", m: "major", n: "notable", k: "keystone" };
    const FAMS = T.families || [];
    const nodes = T.nodes.map(([id, k, sec, x, y, name, text, style, links, weapon, icon, flags, fam, fam2], i) =>
      ({ i, id, kind: KIND[k], sec, x, y, name, text, style: !!style, links, weapon: weapon || "", icon: icon || "", attr: (flags || "").includes("a"), socket: (flags || "").includes("j"),
        fam: fam >= 0 ? FAMS[fam] : null, fam2: fam2 >= 0 ? FAMS[fam2] : null, low: (name + " " + text + " " + (fam >= 0 ? FAMS[fam].name : "") + " " + (fam2 >= 0 ? FAMS[fam2].name + " pont" : "")).toLowerCase() }));
    // where each family lives (labels on the zoomed-out map)
    const famPos = FAMS.map((f) => { const ns = nodes.filter((n) => n.fam === f && n.kind === "notable"); return ns.length ? { f, x: ns.reduce((t, n) => t + n.x, 0) / ns.length, y: ns.reduce((t, n) => t + n.y, 0) / ns.length } : null; }).filter(Boolean);
    const byId = {};
    nodes.forEach((n) => { byId[n.id] = n; });
    TD = { nodes, byId, sectors: T.sectors, families: FAMS, famPos, affinity: T.affinity || { radius: 450, max: 3 }, pointCap: T.pointCap || 150, elements: T.elements, weapons: T.weapons || {}, classWeapon: T.classWeapon || {} };
    return TD;
  }
  // same shortest path as the server (lib/tree.js pathTo), on indexes
  let treeWeapon = null; // weapon group of the unit whose tree is open
  const nodeAllowed = (n) => !n.weapon || n.weapon === treeWeapon;
  // nodes inside the circle of a "Fil d'espoir" radius jewel: taken with no link (server: lib/save.js freeNodes)
  function treeFree() {
    const u = V.units.find((x) => x.id === treeOpen), out = new Set();
    if (!u || !TD) return out;
    Object.entries(u.jewels || {}).forEach(([sock, jid]) => {
      const j = (V.jewels || []).find((x) => x.id === jid), n = TD.byId[sock];
      if (!j || !j.radius || j.radius.kind !== "fil" || !n || !u.tree.includes(sock)) return;
      TD.nodes.forEach((m) => { if (m !== n && m.kind !== "start" && Math.hypot(m.x - n.x, m.y - n.y) <= j.rpx) out.add(m.i); });
    });
    return out;
  }
  function treePath(owned, target) {
    const D = TD, t = D.nodes[target];
    if (!t || t.kind === "start" || owned.has(target) || !nodeAllowed(t)) return null;
    if (treeFree().has(target)) return [target];
    const next = new Map([[target, -1]]), q = [target];
    while (q.length) {
      const cur = q.shift();
      for (const l of D.nodes[cur].links) {
        if (next.has(l)) continue;
        if (owned.has(l)) { const out = []; let x = cur; while (x !== -1) { out.push(x); x = next.get(x); } return out; }
        if (D.nodes[l].kind === "start" || !nodeAllowed(D.nodes[l])) continue;
        next.set(l, cur); q.push(l);
      }
    }
    return null;
  }
  function openTree(id) {
    if (!treeData()) return toast("Arbre pas encore chargé, réessaie.");
    const u = V.units.find((x) => x.id === id);
    treeOpen = id; treeSel = -1; treeSumOpen = false; treeKey = "";
    const st = TD.byId[u.treeSector + "-start"];
    tv.x = st.x * 1.6; tv.y = st.y * 1.6; tv.z = window.innerWidth >= 900 ? 1.1 : 0.75; // a computer screen shows more: come closer
    buildTreeShell();
    drawTree();
  }
  function closeTree() { treeOpen = null; const ov = document.getElementById("gm-treeov"); if (ov) ov.remove(); }
  function buildTreeShell() {
    let ov = document.getElementById("gm-treeov");
    if (ov) ov.remove();
    ov = document.createElement("div"); ov.id = "gm-treeov"; ov.className = "gm gm-treeov";
    ov.innerHTML = `<div class="gm-th"><div class="gm-tname"></div>
        <button class="gm-btn alt" id="gm-tsum">Résumé</button><button class="gm-btn alt" id="gm-tclose">✕</button>
        <input class="gm-in" id="gm-tsearch" placeholder="Chercher (feu, soins, Fureur…)" value="${esc(treeSearch)}"><button class="gm-btn alt" id="gm-tnext" title="Aller au résultat suivant (le plus proche d'abord)">▸</button></div>
      <div class="gm-tmap"><svg xmlns="http://www.w3.org/2000/svg"></svg>
        <div class="gm-tzoom"><button class="gm-btn alt" data-z="1.4">+</button><button class="gm-btn alt" data-z="0.7">−</button><button class="gm-btn alt" data-z="home" title="Recentrer">⌖</button><button class="gm-btn alt" data-z="all" title="Tout l'arbre">▣</button></div></div>
      <div class="gm-tinfo"></div>`;
    document.body.appendChild(ov);
    ov.querySelector("#gm-tclose").onclick = closeTree;
    ov.querySelector("#gm-tsum").onclick = () => { treeSumOpen = !treeSumOpen; treeSel = -1; drawTree(); };
    const se = ov.querySelector("#gm-tsearch");
    se.oninput = () => { treeSearch = se.value.trim().toLowerCase(); treeKey = ""; treeHit = -1; drawTree(); };
    // QOL: jump from result to result, the closest to what the hero already has first;
    // the node is selected, so its path (the cheapest way to it) is drawn
    ov.querySelector("#gm-tnext").onclick = () => {
      if (!treeSearch) return se.focus();
      const u = V.units.find((x) => x.id === treeOpen); if (!u) return;
      const own = u.tree.map((id) => TD.byId[id]).filter(Boolean).concat([TD.byId[u.treeSector + "-start"]]);
      const dist = (n) => Math.min(...own.map((o) => Math.hypot(o.x - n.x, o.y - n.y)));
      const hits = TD.nodes.filter((n) => n.low.includes(treeSearch) && !u.tree.includes(n.id)).sort((a, b) => dist(a) - dist(b));
      if (!hits.length) return toast("Aucun nœud libre ne correspond.");
      treeHit = (treeHit + 1) % hits.length;
      const n = hits[treeHit];
      tv.x = n.x; tv.y = n.y; tv.z = Math.max(tv.z, 0.6); setView();
      treeSel = n.i; treeSumOpen = false; treeKey = ""; drawTree();
    };
    const map = ov.querySelector(".gm-tmap"), svg = map.querySelector("svg");
    const zoomAt = (f, px, py) => { // keep the point under the finger in place
      const r = map.getBoundingClientRect();
      const wx = tv.x + (px - r.width / 2) / tv.z, wy = tv.y + (py - r.height / 2) / tv.z;
      tv.z = Math.max(0.12, Math.min(2.5, tv.z * f));
      tv.x = wx - (px - r.width / 2) / tv.z; tv.y = wy - (py - r.height / 2) / tv.z;
      setView();
    };
    ov.querySelectorAll("[data-z]").forEach((b) => { b.onclick = () => {
      const z = b.dataset.z, r = map.getBoundingClientRect();
      const u = V.units.find((x) => x.id === treeOpen);
      if (z === "home") { const st = TD.byId[u.treeSector + "-start"]; tv.x = st.x * 1.6; tv.y = st.y * 1.6; tv.z = window.innerWidth >= 900 ? 1.1 : 0.75; setView(); }
      else if (z === "all") { tv.x = 0; tv.y = 0; tv.z = Math.min(r.width, r.height) / 3900; setView(); }
      else zoomAt(+z, r.width / 2, r.height / 2);
    }; });
    // drag / pinch / wheel; a tap (no movement) selects the nearest node
    const pts = new Map(); let moved = 0, pinch = 0;
    // dragging with the mouse must not select text / drag images (preventDefault + user-select:none)
    map.addEventListener("dragstart", (e) => e.preventDefault());
    map.addEventListener("pointerdown", (e) => { if (e.target.closest(".gm-tzoom")) return; if (e.pointerType === "mouse") { e.preventDefault(); const a = document.activeElement; if (a && a.blur && a.tagName === "INPUT") a.blur(); window.getSelection && window.getSelection().removeAllRanges(); } map.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (pts.size === 2) pinch = 0; });
    map.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 1) { tv.x -= (e.clientX - p.x) / tv.z; tv.y -= (e.clientY - p.y) / tv.z; moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; setView(); return; }
      p.x = e.clientX; p.y = e.clientY; moved += 99;
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = map.getBoundingClientRect();
      if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = d;
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId); pinch = 0;
      if (pts.size || moved > 8 || e.type === "pointercancel") return;
      const r = map.getBoundingClientRect();
      const wx = tv.x + (e.clientX - r.left - r.width / 2) / tv.z, wy = tv.y + (e.clientY - r.top - r.height / 2) / tv.z;
      let best = -1, bd = Math.max(18, 26 / tv.z);
      TD.nodes.forEach((n) => { const d = Math.hypot(n.x - wx, n.y - wy); if (d < bd) { bd = d; best = n.i; } });
      treeSel = best; treeSumOpen = false; treeKey = ""; drawTree();
    };
    map.addEventListener("pointerup", up); map.addEventListener("pointercancel", up);
    map.addEventListener("wheel", (e) => { e.preventDefault(); const r = map.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    window.addEventListener("resize", setView);
  }
  function setView() {
    const ov = document.getElementById("gm-treeov"); if (!ov) return;
    const map = ov.querySelector(".gm-tmap"), svg = map.querySelector("svg"), r = map.getBoundingClientRect();
    const w = r.width / tv.z, h = r.height / tv.z;
    svg.setAttribute("viewBox", `${tv.x - w / 2} ${tv.y - h / 2} ${w} ${h}`);
    svg.setAttribute("class", (tv.z > 0.5 ? "z1 " : "") + (tv.z > 0.18 ? "z0" : ""));
    // family names keep a readable size on screen whatever the zoom
    const fz = Math.max(0.08, Math.min(0.5, tv.z));
    svg.querySelectorAll("text.f").forEach((t) => { t.setAttribute("font-size", Math.round(10 / fz)); t.setAttribute("stroke-width", Math.round(3 / fz)); });
  }
  function drawTree() {
    const u = V && V.units.find((x) => x.id === treeOpen);
    const ov = document.getElementById("gm-treeov");
    if (!u || !ov) return closeTree();
    const D = TD, col = (n) => (n.fam ? n.fam.color : n.kind === "start" ? D.sectors[n.sec].color : "#8a86a8");
    const start = D.byId[u.treeSector + "-start"].i;
    treeWeapon = D.classWeapon[u.cls] || null;
    const owned = new Set(u.tree.map((id) => (D.byId[id] || {}).i).filter((x) => x != null));
    owned.add(start);
    const path = treeSel >= 0 ? treePath(owned, treeSel) : null;
    const onPath = new Set(path || []);
    ov.querySelector(".gm-tname").innerHTML = `<b>${esc(u.name)}</b><br><span class="gm-mut">${u.treeFree} point(s) libre(s) / ${u.treePoints}</span>`;
    // the drawing is rebuilt only when something changed (it is big)
    const key = u.treeSector + "|" + u.tree.join(",") + "|" + u.treeFree + "|" + treeSel + "|" + treeSearch + "|" + JSON.stringify(u.aff || {});
    if (key !== treeKey) {
      treeKey = key;
      let dim = "", gold = "", wpath = "";
      D.nodes.forEach((n) => n.links.forEach((l) => {
        if (l < n.i) return; const m = D.nodes[l], seg = `M${n.x} ${n.y}L${m.x} ${m.y}`;
        if (owned.has(n.i) && owned.has(l)) gold += seg;
        else if ((onPath.has(n.i) || onPath.has(l)) && (onPath.has(n.i) || owned.has(n.i)) && (onPath.has(l) || owned.has(l))) wpath += seg;
        else dim += seg;
      }));
      // pixel art frames and icons (PixelLab, games/gachamax/ui/tree-*.png, el-*.png, st-*.png, weapon-*.png)
      const SIZE = { start: 22, small: 8, major: 14, notable: 16, keystone: 28 };
      const FRAME = { start: "tree-start.png", small: "tree-small.png", major: "tree-major.png", notable: "tree-notable.png", keystone: "tree-keystone.png" };
      const canTake = (n) => u.treeFree > 0 && !owned.has(n.i) && n.kind !== "start" && nodeAllowed(n) && n.links.some((l) => owned.has(l));
      const img = (file, x, y, size, extra) => `<image href="${ui(file)}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" style="image-rendering:pixelated"${extra || ""}/>`;
      let dots = "", labels = "";
      D.nodes.forEach((n) => {
        const r = SIZE[n.kind], c = col(n), o = owned.has(n.i), k = canTake(n), p = onPath.has(n.i);
        const locked = !nodeAllowed(n), other = n.kind === "start" && n.i !== start;
        const op = locked ? 0.22 : other ? 0.45 : 1;
        dots += `<g opacity="${op}">`;
        // colored disc behind the frame: the sector color once taken
        // the frame first (its center is dark), then the colour / icon on top
        dots += img(n.weapon ? "tree-weapon.png" : FRAME[n.kind], n.x, n.y, r * 2.2, o || k || p || n.kind === "start" ? "" : ' opacity=".7"');
        if (n.kind === "small") dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 0.5}" fill="${o ? c : p ? "#8a84c0" : c}" opacity="${o || p ? 1 : 0.28}"/>`;
        // BRIDGE: a ring half in each of its 2 family colours
        if (n.fam2) dots += `<path d="M${n.x} ${n.y - r * 1.3}A${r * 1.3} ${r * 1.3} 0 0 0 ${n.x} ${n.y + r * 1.3}" fill="none" stroke="${n.fam.color}" stroke-width="3" vector-effect="non-scaling-stroke"/><path d="M${n.x} ${n.y - r * 1.3}A${r * 1.3} ${r * 1.3} 0 0 1 ${n.x} ${n.y + r * 1.3}" fill="none" stroke="${n.fam2.color}" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
        else if (n.fam && n.kind !== "small") dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 1.3}" fill="none" stroke="${n.fam.color}" stroke-width="2" vector-effect="non-scaling-stroke" opacity="${o ? 1 : 0.55}"/>`;
        if (n.attr) dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 0.85}" fill="none" stroke="#ffffff" stroke-width="1.5" vector-effect="non-scaling-stroke" opacity="${o ? 0.9 : 0.35}"/>`; // attribute node: stat of your choice
        else if (n.kind !== "start" && n.icon) dots += img(n.icon, n.x, n.y, r * 1.2, o ? "" : ' opacity=".6"');
        if (k) dots += `<circle class="can" cx="${n.x}" cy="${n.y}" r="${r * 1.12}" fill="none" stroke="${c}" stroke-width="3"/>`;
        if (o && n.kind !== "small") dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 1.15}" fill="none" stroke="#ffe14a" stroke-width="2" vector-effect="non-scaling-stroke" opacity=".9"/>`;
        dots += "</g>";
        if (n.style) dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 1.1 + 6}" fill="none" stroke="#fff" stroke-dasharray="4 4" stroke-width="2" opacity="${locked ? 0.2 : 0.8}"/>`;
        if (treeSearch && n.low.includes(treeSearch)) dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 1.1 + 14}" fill="none" stroke="#ffe14a" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
        if (n.i === treeSel) dots += `<circle cx="${n.x}" cy="${n.y}" r="${r * 1.1 + 8}" fill="none" stroke="#fff" stroke-width="4"/>`;
        if (n.kind !== "small") {
          const words = (n.kind === "start" ? D.sectors[n.sec].name : n.name).split(" ");
          labels += `<text class="${n.kind === "keystone" || n.kind === "start" ? "k" : "n"}" x="${n.x}" y="${n.y + r * 1.1 + 16}" text-anchor="middle" font-size="${n.kind === "keystone" ? 22 : 13}" fill="${o ? "#fff" : locked ? "#6a6590" : "#b5b0e0"}" font-family="'Press Start 2P',monospace">${words.map((w, i) => `<tspan x="${n.x}" dy="${i ? (n.kind === "keystone" ? 26 : 16) : 0}">${esc(w)}</tspan>`).join("")}</text>`;
        }
      });
      // radius jewels: their circle on the tree (lib/armor.js RADIUS)
      let circles = "";
      // affinity sockets: their circle, in the colour of the family they feed
      Object.entries(u.aff || {}).forEach(([sock, f]) => { const n = D.byId[sock], F = famOf(f); if (n) circles += `<circle cx="${n.x}" cy="${n.y}" r="${D.affinity.radius}" fill="${F.color}14" stroke="${F.color}" stroke-width="2" stroke-dasharray="4 6" vector-effect="non-scaling-stroke"/>`; });
      // family names on the zoomed-out map
      D.famPos.forEach(({ f, x, y }) => { labels += `<text class="f" x="${x}" y="${y}" text-anchor="middle" font-size="${Math.round(10 / Math.max(0.08, Math.min(0.5, tv.z)))}" fill="${f.color}" opacity=".85" stroke="#07060f" stroke-width="${Math.round(3 / Math.max(0.08, Math.min(0.5, tv.z)))}" paint-order="stroke" font-family="'Press Start 2P',monospace">${esc(f.name.toUpperCase())}</text>`; });
      Object.entries(u.jewels || {}).forEach(([sock, jid]) => {
        const j = (V.jewels || []).find((x) => x.id === jid), n = D.byId[sock];
        if (j && j.rpx && n) circles += `<circle cx="${n.x}" cy="${n.y}" r="${j.rpx}" fill="rgba(176,103,255,.10)" stroke="#b067ff" stroke-width="2" stroke-dasharray="8 6" vector-effect="non-scaling-stroke" opacity="${owned.has(n.i) ? 1 : 0.4}"/>`;
      });
      ov.querySelector("svg").innerHTML = circles + `<path d="${dim}" stroke="#4a4580" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/><path d="${gold}" stroke="#e0b04a" stroke-width="4" vector-effect="non-scaling-stroke" fill="none"/><path d="${wpath}" stroke="#fff" stroke-width="3" stroke-dasharray="6 5" vector-effect="non-scaling-stroke" fill="none"/>${dots}${labels}`;
      setView();
    }
    // bottom panel
    const kindName = { start: "Départ", small: "Petit nœud", major: "Nœud de stat", notable: "Nœud majeur", keystone: "Clé de voûte" };
    const sel = treeSel >= 0 ? D.nodes[treeSel] : null;
    const el = u.treeSum && u.treeSum.element ? D.elements[u.treeSum.element] : null;
    const hits = treeSearch ? D.nodes.filter((n) => n.low.includes(treeSearch)).length : 0;
    let html;
    if (treeSumOpen) html = `<b>Résumé de ${esc(u.name)}</b> ${el ? `<span class="gm-style" style="color:${el.color}">Style ${esc(el.name)}</span>` : ""}<br>${esc(u.treeSum.text || "Rien de pris pour l'instant.")}${masteryHtml(u)}
        ${u.tree.length ? `<div class="gm-row"><button class="gm-btn danger" id="gm-treset">Tout réinitialiser (${fmt(u.treeReset)} or)</button></div>` : ""}`;
    else if (sel) {
      const n = path ? path.length : 0;
      const fams = sel.fam ? ` · <span style="color:${sel.fam.color}">${esc(sel.fam.name)}</span>${sel.fam2 ? ` + <span style="color:${sel.fam2.color}">${esc(sel.fam2.name)}</span> (pont : compte pour les 2)` : ""}` : "";
      html = `<b style="color:${col(sel)}">${esc(sel.kind === "small" ? (sel.attr ? "Attribut" : sel.fam ? sel.fam.name : "Petit nœud") : sel.kind === "start" ? D.sectors[sel.sec].name : sel.name)}</b> <span class="gm-mut">· ${kindName[sel.kind]}${sel.style ? " · change ton style" : ""}</span>${fams}<br>${sel.kind === "start" ? esc(sel.i === start ? "Ton point de départ." : "Un autre point de départ : tu peux commencer ton arbre d'ici.") : rich(sel.text)}
        ${owned.has(sel.i) && sel.attr ? `<br><span class="gm-mut">Choisi : <b>${esc(STAT_LABEL[(u.attrs || {})[sel.id] || "hp"])}</b> ${((u.attrs || {})[sel.id] || "hp") === "hp" ? "+15" : "+8"}</span>` : ""}
        ${owned.has(sel.i) && sel.socket ? jewelPicker(u, sel) + `<div class="gm-row"><span class="gm-mut">Affinité :</span><select class="gm-sel" id="gm-taff"><option value="">— aucune —</option>${D.families.map((f) => `<option value="${f.id}" ${(u.aff || {})[sel.id] === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select><span class="gm-mut">ses ${D.affinity.max} notables pris les plus proches comptent aussi pour cette famille (maîtrises)</span></div>` : ""}
        ${!owned.has(sel.i) && path && path.some((i) => D.nodes[i].attr) ? `<div class="gm-row"><span class="gm-mut">${path.filter((i) => D.nodes[i].attr).length} nœud(s) d'attribut sur le chemin :</span><select class="gm-sel" id="gm-tstat">${R.STATS.map((k) => `<option value="${k}" ${k === treeStat ? "selected" : ""}>${esc(STAT_LABEL[k])} ${k === "hp" ? "+15" : "+8"}</option>`).join("")}</select></div>` : ""}
        <div class="gm-row">${owned.has(sel.i) ? `<span class="gm-mut">${sel.i === start ? "Départ" : "✓ Pris"}</span>`
          : path ? `<button class="gm-btn ok" id="gm-ttake" ${n <= u.treeFree ? "" : "disabled"}>Prendre (${n} point${n > 1 ? "s" : ""})</button>${n > u.treeFree ? `<span class="gm-mut">Il te manque ${n - u.treeFree} point(s).</span>` : ""}`
          : sel.kind === "start" ? (u.tree.length ? `<span class="gm-mut">Pour partir d'ici : réinitialise d'abord ton arbre (bouton en bas de la fiche).</span>` : `<button class="gm-btn gold" id="gm-tstart">Commencer mon arbre ici</button>`)
          : !nodeAllowed(sel) ? `<span style="color:var(--bad)">Réservé : ${esc(D.weapons[sel.weapon] || sel.weapon)}. Ton arme : ${esc(D.weapons[treeWeapon] || "?")}.</span>`
          : `<span class="gm-mut">On ne peut pas le prendre.</span>`}</div>`;
    } else html = `<span class="gm-mut">Glisse pour te déplacer, pince ou +/− pour zoomer. Touche un nœud : le chemin s'affiche. Chaque zone est une famille de passifs ; les PONTS (anneau de 2 couleurs) comptent pour 2 familles. 1 point par niveau, ${D.pointCap} max (les niveaux après 100 viennent des éveils avec fragments). Tant que ton arbre est vide, touche un autre point de départ (cercle) pour commencer ailleurs.${treeSearch ? ` · ${hits} résultat(s)` : ""}</span>
        <div class="gm-tleg">${D.families.map((f) => `<span style="color:${f.color}">■ ${esc(f.name)}</span>`).join("")}<span>◐ pont : 2 familles</span><span>◆ clé de voûte</span><span>○ cerclé : +8 au choix</span><span>💎 Joyau : joyau + affinité</span><span>Nœuds d'arme : ${esc(D.weapons[treeWeapon] || "?")} seulement (les autres sont grisés)</span></div>`;
    const inf = ov.querySelector(".gm-tinfo");
    inf.innerHTML = html;
    const ts = inf.querySelector("#gm-tstat"); if (ts) ts.onchange = () => { treeStat = ts.value; };
    const tk = inf.querySelector("#gm-ttake"); if (tk) tk.onclick = () => send("treeTake", { id: u.id, node: sel.id, stat: treeStat });
    const tst = inf.querySelector("#gm-tstart"); if (tst) tst.onclick = () => send("treeStart", { id: u.id, start: sel.id.replace(/-start$/, "") });
    const jp = inf.querySelector("#gm-tjewel"); if (jp) jp.onchange = () => send("socketJewel", { unitId: u.id, socket: sel.id, id: jp.value || null });
    const af = inf.querySelector("#gm-taff"); if (af) af.onchange = () => send("treeAff", { id: u.id, socket: sel.id, fam: af.value || null });
    const rs = inf.querySelector("#gm-treset");
    if (rs) rs.onclick = () => { if (rs.dataset.armed) { send("treeReset", { id: u.id }); treeSel = -1; } else { rs.dataset.armed = "1"; rs.textContent = "Sûr ?"; } };
  }

  let treeStat = "hp"; // the stat chosen for the attribute nodes (PoE2)
  const STAT_LABEL = { hp: "PV", str: "Force", mag: "Magie", skl: "Technique", spd: "Vitesse", lck: "Chance", def: "Défense", res: "Résistance" };
  function jewelPicker(u, sel) {
    const cur = (u.jewels || {})[sel.id];
    const list = (V.jewels || []).slice().sort((a, b) => b.quality - a.quality);
    const j = list.find((x) => x.id === cur);
    return `<div class="gm-row"><select class="gm-sel" id="gm-tjewel"><option value="">— aucun joyau —</option>${list.map((x) => `<option value="${x.id}" ${x.id === cur ? "selected" : ""}>${esc(x.name)} (${esc(QNAME(x.quality))})${x.owner && x.id !== cur ? " — pris" : ""}</option>`).join("")}</select></div>
      ${j ? `<span class="gm-mut">${j.rtext ? "◎ " + esc(j.rtext) : j.ptext.map(esc).join(" · ")}</span>` : list.length ? "" : `<span class="gm-mut">Aucun joyau : ils tombent dans les coffres des cartes et sur les gardiens.</span>`}`;
  }

  // ----- mine -----
  function mineView() {
    const m = V.mine;
    const UPS = [["pick", "⛏", "Pioches", "+25 % de production par niveau"], ["carts", "🛒", "Chariots", "Plus de stockage par minerai"], ["slots", "👷", "Emplacements", "Un mineur de plus"], ["depth", "⬇", "Profondeur", "Débloque de nouveaux minerais"]];
    const miners = V.units.filter((u) => u.mining);
    // miners at work: left half faces the left wall, right half the right wall
    const spots = [22, 250, 78, 196, 136, 300];
    const workers = miners.slice(0, 6).map((u, i) => `<div class="gm-worker ${spots[i] > 160 ? "" : "flip"}" style="left:${spots[i] - 28}px" title="${esc(u.name)}">${unitArt(u, 56)}<img class="gm-tool" src="${ui("icon-mine.png")}" alt="" style="animation-delay:${(i * 0.23).toFixed(2)}s"></div>`).join("");
    const ghosts = Array.from({ length: Math.max(0, Math.min(6, m.slots) - miners.length) }, (_, i) => `<div class="gm-ghost" style="left:${spots[miners.length + i] - 22}px">?</div>`).join("");
    const scene = `<div class="gm-scene" id="gm-mine-scene" style="background-image:url('${ui("mine-bg.png")}')"><span class="gm-tag">${ic("mine")} ${miners.length} mineur(s)</span>${workers}${ghosts}</div>`;
    const full = R.MATERIALS.filter((mt) => m.depth >= mt.depth && (V.mats[mt.id] || 0) >= m.cap);
    const perH = full.reduce((a, mt) => a + (m.rates[mt.id] || 0) * 3600 * (mt.price || 1), 0);
    const ores = `<div class="gm-ores">${R.MATERIALS.map((mt) => { const on = m.depth >= mt.depth, have = V.mats[mt.id] || 0, pct = Math.min(100, Math.round((have / m.cap) * 100)), isFull = have >= m.cap;
      return `<div class="gm-orow gm-px ${on ? "" : "locked"}" style="--oc:${mt.color}">${oreIc(mt.id, 30)}<div class="gm-oinfo"><div class="gm-row" style="justify-content:space-between"><b style="color:${mt.color}">${esc(mt.name)}</b>${on ? `<span class="gm-orate">+${fmt(Math.round((m.rates[mt.id] || 0) * 3600))}/h</span>` : `<span class="gm-mut">🔒 profondeur ${mt.depth}</span>`}</div>
        ${on ? `<i class="gm-sbar" style="--f:${mt.color}"><i style="width:${pct}%"></i></i><small class="gm-mut">${fmt(have)} / ${fmt(m.cap)}${isFull ? ` · <b style="color:#ffc94a">plein → vendu ${mt.price} or/u</b>` : ""}</small>` : ""}</div></div>`; }).join("")}</div>
      <p class="gm-mut">Réserve pleine : le minerai en trop est vendu tout seul.${perH ? ` <b style="color:#ffc94a">En ce moment : +${fmt(perH)} or/h.</b>` : ""}${V.stats && V.stats.oreGold ? ` Déjà gagné : ${fmt(V.stats.oreGold)} or.` : ""}</p>`;
    const ups = `<div class="gm-ups">${UPS.map(([what, icon, name, text]) => { const c = m.costs[what], lvl = m[what], max = R.MINE_MAX[what], maxed = lvl >= max;
      return `<div class="gm-mup gm-px"><div class="gm-upi">${icon}</div><b>${esc(name)}</b><span class="gm-uplv">niv. ${lvl}<small>/${max}</small></span><span class="gm-mut">${esc(text)}</span>
        <button class="gm-btn ${maxed ? "alt" : "gold"}" data-mineup="${what}" ${maxed || !canPay(c) ? "disabled" : ""}>${maxed ? "Max" : costText(c)}</button></div>`; }).join("")}</div>`;
    const free = V.units.filter((u) => u.kind === "gacha" && !u.mining).sort((a, b) => (b.stats.str || 0) - (a.stats.str || 0));
    const slotsHtml = `<div class="gm-vgrid">${miners.map((u) => `<button class="gm-v" data-mine="${u.id}" title="Retirer ${esc(u.name)} de la mine">${vignette(u, true)}<span class="gm-vnm">${esc(u.name)}</span></button>`).join("")}
      ${Array.from({ length: Math.max(0, m.slots - miners.length) }, () => `<span class="gm-v"><span class="gm-vfr r-commun"><span class="gm-vplus">⛏</span></span><span class="gm-vnm gm-mut">libre</span></span>`).join("")}</div>`;
    const pick = miners.length < m.slots && free.length ? `<details class="gm-help" open><summary>Envoyer à la mine</summary><div class="gm-vgrid">${free.map((u) => `<button class="gm-v" data-mine="${u.id}" title="Envoyer ${esc(u.name)} à la mine">${vignette(u, true)}<span class="gm-vnm">${esc(u.name)} · <b style="color:#ff9f43">${u.stats.str}</b> For</span></button>`).join("")}</div></details>` : "";
    return `<div class="gm-stick"><div class="gm-ttl"><b>Mine</b><span>${miners.length}/${m.slots} mineurs · profondeur ${m.depth}</span></div></div>
      <div class="gm-card gm-minec">${scene}${fstep("⛏", "Minerais", ores)}${fstep("⬆", "Améliorations", ups)}
      ${fstep("👷", `Mineurs <small>(${miners.length}/${m.slots})</small>`, `<p class="gm-mut">Chaque héros du gacha à la mine : <b>+40 %</b> de production, <b>+1,2 %</b> par point de Force, Voleurs <b>+15 %</b> en plus. Touche un mineur pour le retirer.</p>${slotsHtml}${pick}`)}</div>`;
  }

  // ----- forge -----
  // ----- forge: a MODEL (data/forge.js) + a metal + up to 3 components (loot) -----
  let forgeType = "sword", forgeTier = 0, forgeModel = null, forgeComps = ["", "", ""];
  let forgeMode = "arme", armSlot = "plastron", armKind = "plaques"; // forge: weapons or armour
  const FI = () => (info && info.forge) || null;
  const QNAME = (q) => R.QUALITIES[q] ? R.QUALITIES[q].name : "?";
  function modelIcon(m, tier) {
    const FD = FI();
    return m.icon ? `<img class="gm-wico" src="${ui(m.icon)}" alt="" style="width:32px;height:32px;filter:${FD.tints[tier] || "none"}">`
      : `<img class="gm-wico" src="${ui("weapon-" + m.type + "-" + R.TIERS[tier].id + ".png")}" alt="" style="width:32px;height:32px">`;
  }
  function compIcon(c, size) { return `<img class="gm-cico" src="${ui(c.icon)}" alt="" style="width:${size || 26}px;height:${size || 26}px;border-color:${FI().rarityColors[c.rarity]}">`; }
  // ===================== QOL: codex, glossary, settings, fight report =====================
  // per-browser settings (vibrations, readable font, light fight effects)
  const OPT = { vib: true, read: true, lite: false }; // read: long texts in a readable font (Nunito), pixel font for titles/buttons/numbers
  try { Object.assign(OPT, JSON.parse(localStorage.getItem("gm_opt") || "{}")); } catch (e) {}
  const saveOpt = () => { try { localStorage.setItem("gm_opt", JSON.stringify(OPT)); } catch (e) {} document.body.classList.toggle("gm-read", !!OPT.read); };
  document.body.classList.toggle("gm-read", !!OPT.read);
  const buzz = (ms) => { if (OPT.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };
  const CX = () => info && info.codex;
  // GLOSSARY: key words of a passive text become tappable (a bubble explains them)
  function kw(text) {
    const G = CX() && CX().glossary; let h = esc(text);
    if (!G) return h;
    const words = Object.keys(G).sort((a, b) => b.length - a.length);
    const re = new RegExp("(^|[^\\wÀ-ÿ])(" + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(s|x)?(?![\\wÀ-ÿ])", "gi");
    return h.replace(re, (m, pre, w, pl) => { const key = words.find((x) => x.toLowerCase() === w.toLowerCase()); return `${pre}<u class="gm-kw" data-kw="${esc(key)}">${w}${pl || ""}</u>`; });
  }
  // RICH TEXT: a passive / skill / node text with its important parts stand out:
  // the trigger ("Au 1er tour :") in blue, numbers in gold, elements in their colour, the price
  // ("mais ...") in red, keywords underlined (glossary). Works on already-escaped text.
  const EL_COL = { "Feu": "#ff7a2f", "Glace": "#7fe0ff", "Foudre": "#ffe14a", "Poison": "#8de04f", "Sacré": "#fff3b0", "Sacrés": "#fff3b0", "Ombre": "#c9a0ff" };
  function rich(text) {
    let h = kw(text || "");
    // trigger at the start, up to the first " :" (short clauses only)
    h = h.replace(/^((?:NŒUD CLÉ|Au |Aux |Quand |Tous les |Toutes les |Chaque |Après |Avant |Sous |Avec |Une fois|Tuer |Frappé|À |Si |Tant que |Contre |Une élimination|Une compétence)[^:<]{0,70}) :/, '<span class="gm-trig">$1</span> :');
    // the price of the effect
    h = h.replace(/(,? mais )([^.<]*)/, '$1<span class="gm-con">$2</span>');
    // numbers and elements, only outside of the tags
    return h.split(/(<[^>]+>)/).map((part) => part.startsWith("<") ? part : part
      .replace(/((?:[+−-]\s?)?\d+(?:[,.]\d+)?\s?%|×\s?\d+(?:,\d+)?|\d+(?:,\d+)?\s?×\s?(?:Force|Magie|Défense|Résistance|Vitesse|Technique|Chance|ta Défense|ta Résistance)|[+−]\s?\d+(?:,\d+)?(?=\s[A-Za-zÉéèêà])|\d+\s(?:tours?|charges?|doses?|cumuls?|fois|spectres?|PV)(?![\wÀ-ÿ]))/g, '<b class="gm-num">$1</b>')
      .replace(/(^|[^\wÀ-ÿ])(Feu|Glace|Foudre|Poison|Sacrés?|Ombre)(?![\wÀ-ÿ])/g, (m, pre, w) => `${pre}<b style="color:${EL_COL[w]}">${w}</b>`)).join("");
  }
  function kwBubble(el) {
    document.querySelectorAll(".gm-kwb").forEach((x) => x.remove());
    const G = CX() && CX().glossary; const t = G && G[el.dataset.kw]; if (!t) return;
    const b = document.createElement("div"); b.className = "gm-kwb";
    b.innerHTML = `<b>${esc(el.dataset.kw)}</b> : ${esc(t)}`;
    document.body.appendChild(b);
    const r = el.getBoundingClientRect(), w = Math.min(280, window.innerWidth - 24);
    b.style.width = w + "px"; b.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
    b.style.top = (r.top > 140 ? r.top - b.offsetHeight - 8 : r.bottom + 8) + "px";
    setTimeout(() => b.remove(), 4000);
  }
  document.addEventListener("click", (e) => {
    const k = e.target.closest && e.target.closest(".gm-kw"); if (k) { e.stopPropagation(); kwBubble(k); return; }
    document.querySelectorAll(".gm-kwb").forEach((x) => x.remove()); // a tap elsewhere closes the bubble
    const c = e.target.closest && e.target.closest("[data-cx]"); if (c && root.contains(c)) { e.stopPropagation(); openCodex(c.dataset.cx); }
  }, true);
  // a passive name that opens its codex page
  const pLink = (id, label, color) => `<span class="gm-cxl" data-cx="${esc(id)}" style="${color ? "color:" + color : ""}">${esc(label)}</span>`;
  // numbers in % of a text, for a power k (the text is written for power 1)
  // a passive text with its % multiplied by the power k (gold = scaled)
  const scaleText = (text, k) => rich(text).replace(/<b class="gm-num">([+−-]?\s?)(\d+(?:[.,]\d+)?)(\s?%)<\/b>/g, (m, sg, n, pc) => { const v = parseFloat(n.replace(",", ".")); return `<b class="gm-scaled">${sg}${String(Math.round(v * k * 10) / 10).replace(".", ",")}${pc}</b>`; });
  // every hero that has this passive: total power and the part of each source
  function holders(id) {
    const SRC = { arbre: "arbre", arme: "arme", armure: "armure", enchant: "enchant.", joyau: "joyau", ascendance: "ascendance", kit: "kit" };
    return V.units.map((u) => {
      const own = ((u.perks && u.perks.pass) || []).filter((x) => x.id === id); if (!own.length) return null;
      const by = {}; own.forEach((x) => { const s = x.src || "arbre"; by[s] = (by[s] || 0) + (x.k || 1); });
      return { u, k: own.reduce((a, x) => a + (x.k || 1), 0), parts: Object.entries(by).map(([s, k]) => (SRC[s] || s) + " ×" + String(Math.round(k * 10) / 10).replace(".", ",")) };
    }).filter(Boolean);
  }
  const WHEN_TAG = { always: "Permanent", mod: "Frappe", guard: "Défense", hit: "Au coup", crit: "Sur critique", kill: "Achève", hurt: "Touché", dodge: "Esquive", skill: "Compétence", preskill: "Compétence", turn: "Chaque tour", start: "Début", status: "Statut", heal: "Soin", allyDown: "Allié KO", barrier: "Barrière", chain: "Rebond", buffed: "Renforcé" };
  const famTag = (f) => { const F = info.passives.families[f]; return F ? `<button class="gm-ctag" data-cxf="${f}" style="background:${F.color}22;border-color:${F.color};color:${F.color}">${esc(F.name)}</button>` : ""; };
  function openCodex(id) { sheet = { kind: "codex", id, prev: sheet && sheet.kind !== "codex" ? sheet : sheet && sheet.prev }; render(); }
  function codexSheet() {
    const P = info && info.passives, C = CX(); const p = P && P.list[sheet.id]; if (!p || !C) { sheet = null; return ""; }
    const c = C.list[sheet.id] || { formula: [], sources: [] };
    const F = P.families[p.fam[0]] || {};
    const H = holders(sheet.id);
    return `<div class="gm-sheet gm-cx" style="border-color:${F.color || "#ffc94a"}"><i class="gm-grip"></i>
      <div class="gm-row" style="justify-content:space-between"><b class="gm-cxn" style="color:${F.color || "#fff"}">${esc(p.name)}</b>${sheet.prev ? '<button class="gm-sndbtn" data-cxback="1">← Retour</button>' : ""}</div>
      <div class="gm-ctags">${p.fam.map(famTag).join("")}<span class="gm-ctag t2">${esc(WHEN_TAG[c.when] || c.when || "")}</span><span class="gm-ctag t3">${esc(c.kind || "")}</span></div>
      <div class="gm-cxbox">${rich(p.text)}</div>
      <h4>Formule exacte</h4><ul class="gm-cxf">${c.formula.map((l) => `<li>${kw(l)}</li>`).join("")}</ul>
      ${H.length ? `<h4>Chez tes héros</h4>${H.map((h) => `<div class="gm-cxh"><b>${esc(h.u.name)}</b> <span class="gm-pw">×${String(Math.round(h.k * 10) / 10).replace(".", ",")}</span> <span class="gm-mut">(${esc(h.parts.join(" + "))})</span><br>${scaleText(p.text, h.k)}</div>`).join("")}` : '<p class="gm-mut">Aucun de tes héros ne l\'a encore.</p>'}
      <h4>Notes</h4><ul class="gm-cxf gm-mut">${(C.notes || []).map((n) => `<li>${kw(n)}</li>`).join("")}</ul>
      <h4>Sources (${c.sources.length})</h4><ul class="gm-cxs">${c.sources.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
      <div class="gm-sheet-a"><button class="gm-btn info" data-cxall="1">📖 Tout le Codex</button><button class="gm-btn alt" data-sclose="1">Fermer</button></div></div>`;
  }
  // the CODEX page (a hidden tab): search, family tags, "mine only"
  let cxFam = "", cxMine = false;
  function codexView() {
    const P = info && info.passives, C = CX();
    if (!P || !C) return '<div class="gm-card"><p class="gm-mut">Codex en chargement…</p></div>';
    const q = (document.getElementById("gm-cxq") || {}).value || "";
    const mine = new Set(); V.units.forEach((u) => ((u.perks && u.perks.pass) || []).forEach((x) => mine.add(x.id)));
    const ql = q.trim().toLowerCase();
    const found = new Set((V.links || []).filter((l) => l.id).map((l) => "lien-" + l.id));
    const ids = Object.keys(P.list).filter((id) => { const p = P.list[id];
      if (id.startsWith("lien-") && !found.has(id)) return false; // hidden links stay hidden
      if (cxFam && !p.fam.includes(cxFam)) return false;
      if (cxMine && !mine.has(id)) return false;
      return !ql || (p.name + " " + p.text + " " + ((C.list[id] || {}).sources || []).join(" ")).toLowerCase().includes(ql); });
    return `<div class="gm-card"><div class="gm-row" style="justify-content:space-between"><h3 style="margin:0">📖 Codex des passifs</h3><button class="gm-btn alt" data-tab="${codexBack}">← Retour</button></div>
      <p class="gm-mut">Chaque passif : ses étiquettes, sa formule exacte, sa valeur chez tes héros et où le trouver. Les mots soulignés s'expliquent d'un tap.</p>
      ${linksHtml()}
      <input class="gm-in" id="gm-cxq" placeholder="Chercher : poison, critique, Hache du boucher…" value="${esc(q)}">
      <div class="gm-chips"><button data-cxf="" class="${cxFam ? "" : "on"}">Toutes</button>${Object.entries(P.families).map(([f, F]) => `<button data-cxf="${f}" class="${cxFam === f ? "on" : ""}" style="${cxFam === f ? "background:" + F.color + ";border-color:" + F.color + ";color:#111" : "color:" + F.color}">${esc(F.name)}</button>`).join("")}<button id="gm-cxmine" class="${cxMine ? "on" : ""}">Mes passifs (${mine.size})</button></div>
      <div class="gm-cxlist">${ids.slice(0, 250).map((id) => { const p = P.list[id], F = P.families[p.fam[0]] || {}, c = C.list[id] || {};
        return `<button class="gm-cxrow" data-cx="${id}" style="border-left-color:${F.color || "#555"}"><b style="color:${F.color || "#fff"}">${esc(p.name)}</b>${mine.has(id) ? ' <span class="gm-pw">✓</span>' : ""} <small class="gm-mut">${esc(WHEN_TAG[c.when] || "")} · ${esc(c.kind || "")}</small><br><span class="gm-mut">${esc(p.text)}</span></button>`; }).join("") || '<span class="gm-mut">Aucun passif.</span>'}</div></div>`;
  }
  let codexBack = "donjon";
  // HIDDEN TEAM LINKS: the discovered ones, and a riddle for each of the others
  function linksHtml() {
    const L = V.links || []; if (!L.length) return "";
    const n = L.filter((l) => l.id).length;
    return `<details class="gm-help gm-links"><summary>Liens d'équipe (${n}/${L.length} découverts)</summary>
      ${L.map((l) => l.id ? `<div class="gm-link on">✨ <b>${esc(l.name)}</b><br><span class="gm-mut">${rich(l.text)}</span></div>` : `<div class="gm-link">❔ <b>???</b><br><span class="gm-mut">« ${esc(l.hint)} »</span></div>`).join("")}
      <p class="gm-mut">Certaines équipes s'accordent mieux que d'autres. À toi de trouver lesquelles.</p></details>`;
  }
  // BUILD COMBOS: which passive feeds which one, and what waits for something nobody gives
  function combosHtml(u) {
    const P = info && info.passives, C = CX(); if (!P || !C) return "";
    const ids = [...new Set(((u.perks && u.perks.pass) || []).map((x) => x.id))].filter((id) => C.list[id]);
    const T = C.tokens || {};
    const lines = [], miss = [];
    ids.forEach((b) => (C.list[b].needs || []).forEach((tok) => {
      const givers = ids.filter((a) => a !== b && (C.list[a].gives || []).includes(tok) || (tok === "anyst" && a !== b && (C.list[a].gives || []).some((g) => R.STATUS_NAMES[g])));
      if (givers.length) lines.push(`${givers.slice(0, 3).map((a) => pLink(a, P.list[a].name, (P.families[P.list[a].fam[0]] || {}).color)).join(", ")} → ${esc(T[tok] || tok)} → ${pLink(b, P.list[b].name, (P.families[P.list[b].fam[0]] || {}).color)}`);
      else if (!["crit", "dodge", "anyst"].includes(tok)) miss.push(`${pLink(b, P.list[b].name)} attend ${esc(T[tok] || tok)}, mais aucun de tes passifs n'en donne (peut-être ton élément ou une compétence).`);
    }));
    if (!lines.length && !miss.length) return "";
    return `<details class="gm-help"><summary>Combos du build (${lines.length})</summary>${lines.map((l) => `<div class="gm-combo">${l}</div>`).join("")}${miss.map((l) => `<div class="gm-combo miss">⚠ ${l}</div>`).join("")}</details>`;
  }
  // SETTINGS sheet
  function settingsSheet() {
    const S = window.GMSfx;
    const sp = V.dungeon.speed || 1;
    return `<div class="gm-sheet"><i class="gm-grip"></i><b>⚙️ Réglages</b>
      ${S ? `<div class="gm-set"><span>Son</span><button class="gm-btn alt" id="gm-snd2">${S.muted() ? "🔇 Coupé" : "🔊 Activé"}</button></div>
      <div class="gm-set"><span>Effets</span><input type="range" id="gm-vol" min="0" max="100" value="${Math.round(S.volume() * 100)}" aria-label="Volume des effets"></div>
      <div class="gm-set"><span>Musique</span><button class="gm-btn alt ${S.musicOn() ? "" : "off"}" id="gm-mus">${S.musicOn() ? "♪ Oui" : "♪ Non"}</button><input type="range" id="gm-mvol" min="0" max="100" value="${Math.round((S.musicVolume ? S.musicVolume() : 0.6) * 100)}" aria-label="Volume de la musique"></div>
      ${S.needsTap && S.needsTap() ? '<p class="gm-mut">Le téléphone attend un tap pour lancer le son. Sur iPhone, vérifie aussi le bouton silencieux et le volume.</p>' : ""}` : ""}
      <div class="gm-set"><span>Vibrations</span><button class="gm-btn alt" data-opt="vib">${OPT.vib ? "Oui" : "Non"}</button></div>
      <div class="gm-set"><span>Texte lisible</span><button class="gm-btn alt" data-opt="read">${OPT.read ? "Police normale" : "Police pixel"}</button></div>
      <div class="gm-set"><span>Vitesse des combats</span><span class="gm-seg">${SPEEDS.map((v) => `<button data-speed="${v}" class="${sp === v ? "on" : ""}">×${v}</button>`).join("")}</span></div>
      <p class="gm-mut">×1 : on voit chaque attaque. Plus vite = plus de combats pendant que tu regardes. Pendant ton absence, les combats avancent toujours à la vitesse normale (×2,2).</p>
      <div class="gm-set"><span>Effets de combat</span><button class="gm-btn alt" data-opt="lite">${OPT.lite ? "Réduits" : "Complets"}</button></div>
      <div class="gm-sheet-a"><button class="gm-btn alt" data-sclose="1">Fermer</button></div></div>`;
  }
  // FIGHT REPORT: built from the events of the last finished fight (scene)
  let lastReport = null;
  function makeReport() {
    if (!scene.events || !scene.units || scene.reported === scene.encId) return;
    scene.reported = scene.encId;
    const U = scene.units, R0 = {};
    Object.keys(U).forEach((id) => { R0[id] = { name: U[id].name, side: U[id].side, dealt: 0, taken: 0, procs: {}, killer: null, hits: 0, crits: 0, bf: 0 }; });
    let lastHit = {};
    scene.events.forEach((e) => {
      if (e.t === "attack" && R0[e.a] && R0[e.d]) { if (e.hit) { R0[e.a].dealt += e.dmg || 0; R0[e.a].bf += e.bf || 0; R0[e.d].taken += e.dmg || 0; R0[e.a].hits++; if (e.crit) R0[e.a].crits++; } lastHit[e.d] = e.a; }
      else if (e.t === "dot" && R0[e.u]) { R0[e.u].taken += e.dmg || 0; if (e.a && R0[e.a]) { R0[e.a].dealt += e.dmg || 0; lastHit[e.u] = e.a; } else lastHit[e.u] = "st:" + e.s; }
      else if (e.t === "passive" && R0[e.u]) R0[e.u].procs[e.name] = (R0[e.u].procs[e.name] || 0) + 1;
      else if (e.t === "ko" && R0[e.u]) R0[e.u].killer = lastHit[e.u] || null;
    });
    const E = V.dungeon.enc && V.dungeon.enc.id === scene.encId ? V.dungeon.enc : scene.encData;
    const end = scene.events.find((e) => e.t === "end");
    lastReport = { win: end ? end.winner === 0 : null, units: R0, foes: E ? E.foes : [], floor: E ? E.floor : 0, at: Date.now() };
  }
  function adviceHtml(rep) {
    const out = [];
    const team = V.units.filter((u) => u.inTeam);
    const weak = {}; (rep.foes || []).forEach((f) => (f.weakEl || []).forEach((e) => { weak[e] = (weak[e] || 0) + 1; }));
    const resist = new Set(); (rep.foes || []).forEach((f) => (f.resistEl || []).forEach((e) => resist.add(e)));
    const best = Object.entries(weak).sort((a, b) => b[1] - a[1]).map(([e]) => e);
    if (best.length) {
      const have = team.filter((u) => best.includes(unitEl(u)));
      const wpn = V.weapons.filter((w) => best.includes(w.el) && !w.owner);
      out.push(`Ces monstres craignent <b>${best.map((e) => EL_NAME[e] || e).join(", ")}</b>.${have.length ? " Tes héros qui en profitent : " + have.map((u) => esc(u.name)).join(", ") + "." : ""}${wpn.length ? ` Tu as ${wpn.length} arme(s) de cet élément dans le Sac (ex. ${esc(wpn[0].name)}).` : " Forge une arme avec un composant de cet élément."}`);
    }
    const bad = team.filter((u) => resist.has(unitEl(u)));
    if (bad.length) out.push(`${bad.map((u) => esc(u.name)).join(", ")} tape(nt) dans une résistance : change d'arme ou de style.`);
    const mine = Object.values(rep.units).filter((x) => x.side === 0);
    const dead = mine.filter((x) => x.killer);
    if (dead.length) out.push(`${dead.length} héros tombé(s) : plus de Défense / PV (armures, nœuds d'attribut PV) ou une Barrière aideraient.`);
    if (team.some((u) => u.treeFree > 0)) out.push("Tu as des points d'arbre non dépensés (onglet Héros → Arbre).");
    const D = V.dungeon; if (D.floor < D.best) out.push("Astuce : redescendre de quelques étages pour gagner niveaux et butin, puis revenir.");
    return out.length ? `<h4>Conseils</h4>${out.map((x) => `<div class="gm-combo">💡 ${x}</div>`).join("")}` : "";
  }
  function reportSheet() {
    const rep = lastReport; if (!rep) { sheet = null; return ""; }
    const rows = (side) => Object.values(rep.units).filter((x) => x.side === side).sort((a, b) => b.dealt - a.dealt);
    const top = Math.max(1, ...Object.values(rep.units).map((x) => x.dealt));
    const nm = (id) => !id ? "?" : id.startsWith("st:") ? (R.STATUS_NAMES[id.slice(3)] || id.slice(3)) : (rep.units[id] ? rep.units[id].name : "?");
    const row = (x) => `<div class="gm-rep"><b>${esc(x.name)}</b>${x.killer ? ` <span class="gm-dn">✝ par ${esc(nm(x.killer))}</span>` : ""}
      <div class="gm-dr"><span>Infligés</span><i style="width:${Math.max(2, Math.round(x.dealt / top * 100))}%"></i><span class="num">${fmt(x.dealt)}</span></div>
      <span class="gm-mut">${x.bf ? `dont <b style="color:#ffd27a">${fmt(x.bf)} grâce aux renforts</b> · ` : ""}Reçus ${fmt(x.taken)} · ${x.hits} coup(s), ${x.crits} critique(s)${Object.keys(x.procs).length ? " · passifs : " + Object.entries(x.procs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, c]) => esc(n) + " ×" + c).join(", ") : ""}</span></div>`;
    return `<div class="gm-sheet" style="border-color:${rep.win ? "#6fe0a0" : "#ff6b6b"}"><i class="gm-grip"></i>
      <b>📊 Dernier combat · étage ${rep.floor} · ${rep.win ? '<span class="up">Victoire</span>' : '<span class="dn">Défaite</span>'}</b>
      <h4>Ton équipe</h4>${rows(0).map(row).join("")}
      <details class="gm-help"><summary>Les monstres</summary>${rows(1).map(row).join("")}</details>
      ${rep.win ? "" : adviceHtml(rep)}
      <div class="gm-sheet-a"><button class="gm-btn alt" data-sclose="1">Fermer</button></div></div>`;
  }

  // ===================== QOL: gear score, best gear, presets, bulk recycle =====================
  // a rough score of an item FOR a hero: its stats + its passives (more if they match the build)
  function heroFams(u) { const P = info && info.passives, c = {}; ((u.perks && u.perks.pass) || []).forEach((x) => { const p = P && P.list[x.id]; if (p) p.fam.forEach((f) => { c[f] = (c[f] || 0) + 1; }); }); return c; }
  function gearScore(it, u, fams) {
    if (!it) return 0;
    const st = it.stats || {}; let v = 0;
    if (it.slot) Object.entries(st).forEach(([k, n]) => { if (typeof n === "number") v += k === "hp" ? n * 0.5 : n * 1.5; });
    else v += (st.might || 0) * 2 + (st.hit || 0) * 0.2 + (st.crit || 0);
    const P = info && info.passives; fams = fams || heroFams(u);
    (it.passives || []).forEach((id) => { const p = P && P.list[id]; v += 8 + (p ? p.fam.reduce((a, f) => a + (fams[f] ? 4 : 0), 0) : 0); });
    if (it.unique || it.renown) v += 10;
    return v + (it.ench || []).length * 6;
  }
  const canWield = (u, w) => R.forgeTypeOf(u.weaponType) === w.type;
  // the best free (or already his) item for each slot of a hero
  function bestGear(u) {
    const fams = heroFams(u), free = (it) => !it.owner || it.owner === u.id;
    const pick = (list) => list.filter(free).sort((a, b) => gearScore(b, u, fams) - gearScore(a, u, fams))[0];
    const w = pick(V.weapons.filter((x) => canWield(u, x)));
    const armor = {}; ["casque", "plastron", "gants", "bottes"].forEach((sl) => { const a = pick((V.armors || []).filter((x) => x.slot === sl)); if (a) armor[sl] = a.id; });
    return { weaponId: w ? w.id : undefined, armor };
  }
  // is this item better than what some hero of the team wears in that slot? (green arrow)
  function betterFor(it) {
    if (it.owner || it.jewel) return null;
    return V.units.filter((u) => u.inTeam).find((u) => {
      if (it.slot) { const cur = (V.armors || []).find((a) => a.id === (u.armor || {})[it.slot]); return gearScore(it, u) > gearScore(cur, u) + 2; }
      if (!canWield(u, it)) return false; const cur = V.weapons.find((w) => w.id === u.weaponId); return gearScore(it, u) > gearScore(cur, u) + 2;
    }) || null;
  }
  // PRESETS: up to 3 outfits per hero, kept in this browser
  let presets = {}; try { presets = JSON.parse(localStorage.getItem("gm_presets") || "{}"); } catch (e) {}
  const savePresets = () => { try { localStorage.setItem("gm_presets", JSON.stringify(presets)); } catch (e) {} };
  function presetsHtml(u) {
    const list = presets[u.id] || [];
    return `<div class="gm-row gm-presets"><button class="gm-btn ok" data-autogear="${u.id}" title="Équipe le meilleur objet libre de chaque emplacement (stats + passifs de ton build)">⚡ Meilleur équipement</button></div>
      <div class="gm-row gm-presets">${[0, 1, 2].map((i) => list[i] ? `<button class="gm-btn alt" data-preset="${i}">${esc(list[i].name)}</button><button class="gm-sndbtn" data-presetdel="${i}" title="Effacer">✕</button>` : `<button class="gm-btn alt" data-presetsave="${i}">+ Tenue ${i + 1}</button>`).join("")}</div>
      <p class="gm-mut">Une tenue retient l'arme et les 4 armures actuelles (ex. une pour les boss, une pour avancer vite).</p>`;
  }
  // BULK RECYCLE sheet
  let bulk = { q: 1, w: true, a: true, renown: false };
  function bulkList() {
    return V.weapons.filter((x) => bulk.w).concat((V.armors || []).filter(() => bulk.a))
      .filter((x) => !x.unique && !x.locked && !x.owner && x.quality <= bulk.q && (bulk.renown || !x.renown));
  }
  function bulkSheet() {
    const L = bulkList();
    return `<div class="gm-sheet"><i class="gm-grip"></i><b>♻️ Recycler en masse</b>
      <div class="gm-set"><span>Jusqu'à</span><select class="gm-sel" id="gm-bq">${R.QUALITIES.slice(0, 5).map((q, i) => `<option value="${i}" ${bulk.q === i ? "selected" : ""}>${esc(q.name)}</option>`).join("")}</select></div>
      <div class="gm-set"><span>Quoi</span><span class="gm-seg"><button data-bk="w" class="${bulk.w ? "on" : ""}">Armes</button><button data-bk="a" class="${bulk.a ? "on" : ""}">Armures</button><button data-bk="renown" class="${bulk.renown ? "on" : ""}">+ Renommés</button></span></div>
      <p class="gm-mut">Jamais : les objets uniques, verrouillés 🔒 ou portés.</p>
      <div class="gm-bulkp">${L.length ? `<b>${L.length} objet(s)</b> : ${L.slice(0, 12).map((x) => `<span style="color:${qColor(x)}">${esc(x.name)}</span>`).join(", ")}${L.length > 12 ? "…" : ""}` : '<span class="gm-mut">Rien avec ces filtres.</span>'}</div>
      <div class="gm-sheet-a"><button class="gm-btn alt" data-sclose="1">Retour</button><button class="gm-btn danger" id="gm-bgo" ${L.length ? "" : "disabled"}>Recycler ${L.length}</button></div></div>`;
  }
  // SAC sort + search
  let sacSort = "rar", sacQ = "";
  const SORTS = [["rar", "Rareté"], ["pow", "Puissance"], ["tier", "Métal"], ["plus", "Amélioration"], ["new", "Nouveaux d'abord"], ["fam", "Famille du héros"], ["mine", "Mon ordre"]];
  let sacRar = ""; // rarity filter of the bag ("" = all)

  // ----- BOTTOM SHEET: the doll's comparison drawer, or the detail of an item of the bag -----
  let sheet = null; // {kind:"doll", unit, slot, pick} | {kind:"item", key}
  const STAT_SHORT = { might: "puiss.", hit: "préc.", crit: "crit." };
  const statName = (k) => STAT_SHORT[k] || (R.STAT_NAMES[k] ? R.STAT_NAMES[k] : k);
  // ▲▼ between the worn item and another one (weapon: might/hit/crit, armour: stats)
  function diffHtml(cur, it) {
    const a = (cur && cur.stats) || {}, b = (it && it.stats) || {};
    const keys = [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((k) => typeof (a[k] || b[k]) === "number");
    const out = keys.map((k) => [k, (b[k] || 0) - (a[k] || 0)]).filter(([, d]) => d)
      .map(([k, d]) => `<span class="${d > 0 ? "up" : "dn"}">${d > 0 ? "▲ +" : "▼ "}${d} ${esc(statName(k))}</span>`);
    return out.length ? out.join(" ") : '<span class="gm-mut">= mêmes stats</span>';
  }
  const ownerName = (o) => { const x = o && V.units.find((y) => y.id === o); return x ? x.name : ""; };
  function dollSheet() {
    const u = V.units.find((x) => x.id === sheet.unit); if (!u) { sheet = null; return ""; }
    const AI = info && info.armor;
    const isW = sheet.slot === "weapon";
    const list = isW ? V.weapons.filter((w) => w.type === R.forgeTypeOf(u.weaponType)) : (V.armors || []).filter((a) => a.slot === sheet.slot);
    list.sort((a, b) => (b.unique ? 9 : b.quality) - (a.unique ? 9 : a.quality) || (b.tier || 0) - (a.tier || 0));
    const curId = isW ? u.weaponId : u.armor && u.armor[sheet.slot];
    const cur = curId && list.find((x) => x.id === curId);
    if (sheet.pick === undefined) sheet.pick = curId || "";
    const title = isW ? "Arme" : AI.slots[sheet.slot].name;
    const row = (it) => { const on = sheet.pick === it.id;
      return `<button class="gm-cmp ${on ? "on" : ""}" data-dpick="${it.id}" style="border-color:${on ? qColor(it) : ""}">${isW ? wIcon(it, 32) : itemImg(it.img || "arm-" + it.slot + ".png", it.icon, 32)}<span><b style="color:${qColor(it)}">${esc(it.name)}</b> <small>${esc(qLabel(it))}${it.id === curId ? " · porté" : it.owner ? " · sur " + esc(ownerName(it.owner)) : ""}</small><br>${it.id === curId ? '<span class="gm-mut">' + esc(isW ? `Puiss. ${it.stats.might} · préc. ${it.stats.hit} · crit. ${it.stats.crit}` : it.stext) + "</span>" : diffHtml(cur, it)}
        ${(it.ptext || []).length ? `<br><small style="color:${qColor(it)}">${it.ptext.map(esc).join(" · ")}</small>` : ""}</span></button>`; };
    const none = `<button class="gm-cmp ${sheet.pick === "" ? "on" : ""}" data-dpick=""><span><b>${isW ? "Arme de base" : "Rien"}</b><br>${diffHtml(cur, null)}</span></button>`;
    const same = sheet.pick === (curId || "");
    return `<div class="gm-sheet"><i class="gm-grip"></i><div class="gm-row" style="justify-content:space-between"><b>${esc(title)} de ${esc(u.name)} : comparer</b><span class="gm-mut">${list.length}</span></div>
      <div class="gm-cmps">${none}${list.map(row).join("")}</div>
      <div class="gm-sheet-a"><button class="gm-btn alt" data-sclose="1">Retour</button><button class="gm-btn ok" id="gm-dok" ${same ? "disabled" : ""}>Équiper</button></div></div>`;
  }
  // ----- BAG: every weapon, armour piece and jewel in one grid -----
  let sacFilter = "all";
  let seen = null; // keys of items the player has already looked at (this browser only)
  function seenSet() {
    if (seen) return seen;
    try { const raw = localStorage.getItem("gm_seen"); if (raw) seen = new Set(JSON.parse(raw)); } catch (e) {}
    if (!seen) { seen = new Set(bagItems().map((x) => x.key)); saveSeen(); } // first time: nothing is "new"
    return seen;
  }
  function saveSeen() { try { const keep = new Set(bagItems().map((x) => x.key)); localStorage.setItem("gm_seen", JSON.stringify([...seen].filter((k) => keep.has(k)))); } catch (e) {} }
  function bagItems() {
    return V.weapons.map((it) => ({ key: "w:" + it.id, t: "w", it }))
      .concat((V.armors || []).map((it) => ({ key: "a:" + it.id, t: "a", it })))
      .concat((V.jewels || []).map((it) => ({ key: "j:" + it.id, t: "j", it })));
  }
  const newCount = () => { const S = seenSet(); return bagItems().filter((x) => !S.has(x.key)).length; };
  const bagImg = (x, px) => x.t === "w" ? wIcon(x.it, px) : x.t === "a" ? itemImg(x.it.img || "arm-" + x.it.slot + ".png", x.it.icon, px) : itemImg("jewel.png", "💎", px);
  // a passive text "Hémorragie (×1,3) : ..." -> a short coloured tag "Hémorragie ×1,3" (colour of its family)
  function itemTags(x) {
    const P = info && info.passives, it = x.it, out = [];
    if (it.eltext) out.push([it.eltext, EL_COLOR[it.el] || "#fff"]);
    (it.ptext || []).forEach((t, i) => { const id = (it.passives || [])[i], fam = P && id && P.list[id] && P.list[id].fam[0], col = (fam && P.families[fam] && P.families[fam].color) || "#c9c4ef";
      out.push([String(t).split(" : ")[0].replace(/[()]/g, ""), col]); });
    (it.etext || []).forEach((e) => out.push([e.name, "#ffd166"]));
    return out.slice(0, 4).map(([t, c]) => `<span class="gm-itag" style="color:${c}">${esc(t)}</span>`).join("");
  }
  function itemLine(x) {
    const it = x.it;
    if (x.t === "w") return `${esc(it.bname || "")} · Puissance <b class="gm-pow">${(it.stats || {}).might || 0}</b>${it.plus ? ` · <b class="gm-plusv">+${it.plus}</b>` : ""}`;
    if (x.t === "a") { const AI = info && info.armor, sl = AI && AI.slots[it.slot]; return `${sl ? esc(sl.name) : ""}${it.stext ? " · " + esc(it.stext) : ""}${it.plus ? ` · <b class="gm-plusv">+${it.plus}</b>` : ""}`; }
    return esc(it.rtext || it.stext || "Joyau");
  }
  const SAC_TABS = [["w", "Armes"], ["a", "Armures"], ["j", "Joyaux"], ["c", "Compos."]];
  function sacList() {
    const S = seenSet();
    let list = bagItems();
    if (sacFilter === "new") list = list.filter((x) => !S.has(x.key));
    else if (sacFilter !== "all") list = list.filter((x) => x.t === sacFilter);
    if (sacRar && dragMode !== sacFilter) list = list.filter((x) => itemKey(x.it) === sacRar);
    const ql = sacQ.trim().toLowerCase();
    if (ql && dragMode !== sacFilter) list = list.filter((x) => (x.it.name + " " + (x.it.ptext || []).join(" ") + " " + (x.it.etext || []).map((e) => e.name).join(" ") + " " + (x.it.stext || "") + " " + (x.it.rtext || "") + " " + (x.it.eltext || "")).toLowerCase().includes(ql));
    if ((sacSort === "mine" || dragMode) && ["w", "a", "j"].includes(sacFilter)) return byOrder(list, sacFilter, (x) => x.it.id);
    const rank = (x) => (x.it.unique ? 9 : x.it.renown ? 6 : 0) + (x.it.quality || 0);
    const hu = V.units.find((u) => u.id === heroSel), hf = hu ? heroFams(hu) : {};
    const key = { rar: (x) => rank(x) * 100 + (x.it.tier || 0), pow: (x) => ((x.it.stats || {}).might || 0) * 100 + rank(x), tier: (x) => (x.it.tier || 0) * 100 + rank(x), plus: (x) => (x.it.plus || 0) * 100 + rank(x),
      new: (x) => (S.has(x.key) ? 0 : 1000) + rank(x), fam: (x) => (hu ? gearScore(x.it, hu, hf) : 0) }[sacSort] || ((x) => rank(x));
    return list.sort((a, b) => key(b) - key(a));
  }
  function sacView() {
    const S = seenSet(), nNew = newCount();
    if (sacFilter === "all") sacFilter = "w";
    const counts = { w: V.weapons.length, a: (V.armors || []).length, j: (V.jewels || []).length, c: Object.values(V.comps || {}).reduce((a, b) => a + b, 0) };
    const arranging = dragMode && dragMode === sacFilter;
    const tabs = `<div class="gm-ptabs">${SAC_TABS.map(([id, l]) => `<button data-sacf="${id}" class="${sacFilter === id ? "on" : ""}">${l}<i>${id === "w" || id === "a" ? counts[id] + "/" + (V.weaponMax || 120) : counts[id]}</i></button>`).join("")}</div>`;
    if (sacFilter === "c") { // components: what the Forge uses
      const FD = FI(), comps = FD ? FD.components.filter((c) => V.comps[c.id]) : [];
      return `<div class="gm-stick">${tabs}</div><div class="gm-ilist">${comps.map((c) => `<div class="gm-irow gm-px" style="--rc:${FD.rarityColors[c.rarity]}"><span class="gm-iic">${compIcon(c, 30)}</span><span class="gm-it"><b class="gm-in2">${esc(c.name)}</b><span class="gm-il">${esc(FD.rarityNames[c.rarity])}${c.desc ? " · " + esc(c.desc) : ""}</span></span><b class="gm-icnt">×${V.comps[c.id]}</b></div>`).join("") || '<span class="gm-mut">Aucun composant. Ils tombent des monstres et des cartes.</span>'}</div><p class="gm-mut">Les composants servent à la Forge.</p>`;
    }
    const list = sacList();
    const head = `<div class="gm-stick">${tabs}
      ${arranging ? `<div class="gm-row gm-tools"><span class="gm-hint">✋ Maintiens un objet et glisse-le à sa place.</span><button class="gm-btn ok" id="gm-dragdone">✓ Terminé</button></div>` : `
      <div class="gm-row gm-tools"><input class="gm-in" id="gm-sacq" placeholder="Chercher : poison, hache, cristal…" value="${esc(sacQ)}"><select class="gm-sel" id="gm-sacsort">${SORTS.map(([id, l]) => `<option value="${id}" ${sacSort === id ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
      <div class="gm-fchips"><button class="gm-px ${sacRar ? "" : "on"}" data-sacr="">Toutes</button>${["peu", "rare", "epique", "leg", "myth", "secret"].map((k) => `<button class="gm-px ${sacRar === k ? "on" : ""}" data-sacr="${k}" style="color:${RCOL[k]}"><i class="gm-rdot r-${k}"></i>${{ peu: "Peu c.", rare: "Rare", epique: "Épique", leg: "Lég.", myth: "Myth.", secret: "Unique" }[k]}</button>`).join("")}${nNew ? `<button class="gm-px ${sacFilter === "new" ? "on" : ""}" data-sacf="new" style="color:#ffd166">Nouveaux ${nNew}</button><button class="gm-px" id="gm-seenall">Tout vu ✓</button>` : ""}</div>
      <div class="gm-row gm-tools">${sacFilter !== "new" ? `<button class="gm-btn info" data-arrange="${sacFilter}">✋ Ranger</button>` : ""}<button class="gm-btn danger" id="gm-bulk">♻ Recycler…</button></div>`}</div>`;
    const rows = list.map((x) => { const k = itemKey(x.it), own = x.it.owner && V.units.find((u) => u.id === x.it.owner);
      return `<button class="gm-irow gm-px r-${k} ${sheet && sheet.key === x.key ? "on" : ""}" ${arranging ? `data-drag="${x.it.id}"` : `data-bag="${x.key}"`} style="--rc:${RCOL[k]}">
        <span class="gm-iic r-${k}">${bagImg(x, 32)}</span>
        <span class="gm-it"><b class="gm-in2">${esc(x.it.name)}</b><span class="gm-il">${itemLine(x)}</span><span class="gm-tags">${itemTags(x)}</span></span>
        <span class="gm-iside">${S.has(x.key) ? "" : '<span class="gm-new">NEW</span>'}${own ? `<span class="gm-iown" title="Porté par ${esc(own.name)}">${own.art ? `<img src="${sprUrl(own.art)}" alt="">` : "E"}</span>` : ""}${x.it.locked ? '<span class="gm-lk2">🔒</span>' : ""}${betterFor(x.it) ? '<span class="gm-up2" title="Mieux pour un héros de l\'équipe">▲</span>' : ""}${arranging ? '<span class="gm-handle">⋮⋮</span>' : ""}</span></button>`; }).join("");
    return `${head}<div class="gm-ilist" id="gm-ilist">${rows || '<span class="gm-mut">Rien ici.</span>'}</div>
      <p class="gm-mut">Touche un objet pour le voir, l'équiper, le verrouiller ou le recycler. <b style="color:#6fe0a0">▲</b> = mieux pour un héros de l'équipe. La Forge sert à en créer.</p>`;
  }
  // in the item sheet: compared to what the hero chosen in the Heroes tab wears
  function cmpHero(x) {
    if (x.t === "j") return "";
    const it = x.it, b = betterFor(it);
    const u = V.units.find((y) => y.id === heroSel) || V.units[0];
    if (!u || (x.t === "w" && !canWield(u, it))) return b ? `<div class="gm-combo">▲ Mieux pour <b>${esc(b.name)}</b> que son équipement actuel.</div>` : "";
    const cur = x.t === "w" ? V.weapons.find((w) => w.id === u.weaponId) : (V.armors || []).find((a) => a.id === (u.armor || {})[it.slot]);
    if (cur && cur.id === it.id) return `<div class="gm-mut">Porté par ${esc(u.name)}.</div>`;
    return `<div class="gm-cmpbox"><span class="gm-mut">Comparé à ${esc(u.name)}${cur ? " (" + esc(cur.name) + ")" : " (rien)"} :</span><br>${diffHtml(cur, it)}${b ? `<br><span class="up">▲ Mieux pour ${esc(b.name)}</span>` : ""}</div>`;
  }
  function itemSheet() {
    const x = bagItems().find((y) => y.key === sheet.key); if (!x) { sheet = null; return ""; }
    const it = x.it, q = qColor(it);
    const who = it.owner ? ownerName(it.owner) : "";
    let stats = "", acts = "", equip = "";
    if (x.t === "w") {
      stats = `Puissance ${it.stats.might} · Précision ${it.stats.hit} · Critique ${it.stats.crit}${it.eltext ? ` · <b style="color:${EL_COLOR[it.el]}">${esc(it.eltext)}</b>` : ""}${it.skill ? `<br>Compétence : <b>${esc(it.skill.name)}</b>` : ""}${it.unique && it.utext ? "<br>" + esc(it.utext) : ""}${it.signature ? `<br><b style="color:#ff8ad8">★ Arme signature : bien plus forte entre les mains de ${esc(it.signame || "son héros")}</b>` : ""}`;
      const can = V.units.filter((u) => R.forgeTypeOf(u.weaponType) === it.type);
      equip = can.length ? `<select class="gm-sel" id="gm-bequip"><option value="">${who ? "Porté par " + esc(who) + " · changer…" : "Équiper sur…"}</option>${can.filter((u) => u.id !== it.owner).map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join("")}</select>` : '<span class="gm-mut">Aucun héros ne manie ce type.</span>';
      const uc = it.plus < R.MAX_PLUS ? R.upgradeCost(it) : null;
      acts = `${uc ? `<button class="gm-btn gold" data-upgrade="${it.id}" ${canPay(uc) ? "" : "disabled"}>+1 (${costText(uc)})</button>` : ""}${it.unique ? "" : `<button class="gm-btn alt" data-lock="${it.id}">${it.locked ? "🔒 Déverrouiller" : "🔓 Verrouiller"}</button>`}${it.unique || it.locked ? "" : `<button class="gm-btn danger" data-scrap="${it.id}">Recycler</button>`}`;
    } else if (x.t === "a") {
      stats = esc(it.stext);
      equip = `<select class="gm-sel" id="gm-bequip"><option value="">${who ? "Portée par " + esc(who) + " · changer…" : "Équiper sur…"}</option>${V.units.filter((u) => u.id !== it.owner).map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join("")}</select>`;
      acts = `${it.upcost ? `<button class="gm-btn alt" data-aup="${it.id}" ${canPay(it.upcost) ? "" : "disabled"}>+1 (${costText(it.upcost)})</button>` : ""}${it.unique ? "" : `<button class="gm-btn alt" data-alock="${it.id}">${it.locked ? "🔒 Déverrouiller" : "🔓 Verrouiller"}</button>`}${it.unique || it.locked ? "" : `<button class="gm-btn danger" data-ascrap="${it.id}">Recycler</button>`}`;
    } else {
      stats = it.rtext ? "◎ " + esc(it.rtext) : (it.ptext || []).map(esc).join(" · ");
      equip = '<span class="gm-mut">Se place dans un emplacement Joyau de l\'arbre d\'éveil.</span>';
      acts = `<button class="gm-btn alt" data-jscrap="${it.id}">Briser (cristal)</button>`;
    }
    return `<div class="gm-sheet" style="border-color:${q}"><i class="gm-grip"></i>
      <div class="gm-row" style="align-items:center">${bagImg(x, 44)}<div style="min-width:0"><b style="color:${q}">${esc(it.name)}${it.plus ? " +" + it.plus : ""}</b><br><small>${esc(x.t === "j" ? (R.QUALITIES[it.quality] || {}).name || "" : qLabel(it))}${who ? " · " + (x.t === "j" ? "sur " : "porté par ") + esc(who) : ""}</small></div></div>
      <div class="gm-mut">${stats}</div>
      ${x.t !== "j" && (it.ptext || []).length ? `<div style="color:${q}">${it.ptext.map(esc).join("<br>")}</div>` : ""}
      ${(it.etext || []).length ? `<div class="gm-mut">✨ ${it.etext.map((e) => esc(e.name + " " + e.roman)).join(" · ")}</div>` : ""}
      ${cmpHero(x)}
      <div class="gm-row">${equip}</div>
      <div class="gm-sheet-a">${acts}<button class="gm-btn alt" data-sclose="1">Fermer</button></div></div>`;
  }
  function sheetHtml() {
    if (!sheet) return "";
    const h = sheet.kind === "doll" ? (tab === "equipe" ? dollSheet() : "") : sheet.kind === "item" ? (tab === "sac" ? itemSheet() : "")
      : sheet.kind === "codex" ? codexSheet() : sheet.kind === "settings" ? settingsSheet() : sheet.kind === "report" ? reportSheet() : sheet.kind === "bulk" ? bulkSheet() : "";
    if (!h) return "";
    const anim = !sheet.shown; sheet.shown = true; // slide in once, not at every refresh
    return `<div class="gm-veil" data-sclose="1"></div>${anim ? h.replace('class="gm-sheet"', 'class="gm-sheet anim"') : h}`;
  }

  // FORGE: shared pieces (a numbered step, component slots, metal chips, the result box)
  const fstep = (n, title, body) => `<section class="gm-fstep gm-px"><h4><i>${n}</i>${title}</h4>${body}</section>`;
  function metalChips(k) {
    return `<div class="gm-mchips">${R.TIERS.map((t, i) => { const c0 = R.craftCost(i), c = k ? Object.assign({}, c0, { gold: Math.ceil(c0.gold * k), mats: Object.fromEntries(Object.entries(c0.mats || {}).map(([m, v]) => [m, Math.ceil(v * k)])) }) : c0, ok = canPay(c);
      return `<button class="gm-px gm-mchip ${i === forgeTier ? "on" : ""} ${ok ? "" : "poor"}" data-ftier="${i}">${oreIc(t.mat, 26)}<b>${esc(t.name)}</b><small>${Object.entries(c.mats || {}).map(([k, v]) => `${v} ${oreIc(k, 12)}`).join(" ")}</small></button>`; }).join("")}</div>`;
  }
  function compSlots(FD) {
    const left = (id, slot) => (V.comps[id] || 0) - forgeComps.filter((x, i) => x === id && i !== slot).length;
    return `<div class="gm-cslots">${[0, 1, 2].map((i) => { const c = forgeComps[i] && FD.components.find((x) => x.id === forgeComps[i]);
      return `<label class="gm-cslot gm-px ${c ? "full" : ""}" style="${c ? "--rc:" + FD.rarityColors[c.rarity] : ""}">${c ? compIcon(c, 30) : '<span class="gm-cplus">+</span>'}<span>${c ? esc(c.name) : "Composant"}</span>
        <select data-cslot="${i}"><option value="">— vide —</option>${FD.components.filter((x) => left(x.id, i) > 0 || forgeComps[i] === x.id).map((x) => `<option value="${x.id}" ${forgeComps[i] === x.id ? "selected" : ""}>${esc(x.name)} (${esc(FD.rarityNames[x.rarity])}) ×${left(x.id, i)}</option>`).join("")}</select></label>`; }).join("")}</div>`;
  }
  function forgeResult(minQ, lines, cost, enough, id, label) {
    return `<div class="gm-fres gm-px"><div class="gm-fresq">Qualité : au moins <b style="color:${R.QUALITIES[minQ].color}">${esc(QNAME(minQ))}</b> <span class="gm-mut">· Technique ${bestSkl()} : ${Math.floor(bestSkl() / 2)} % de chance d'une qualité au-dessus</span></div>
      ${lines ? `<div class="gm-fresl">${lines}</div>` : ""}
      <div class="gm-fcost"><span class="gm-px">${costText(cost)}</span><span class="gm-px">⏱ ${cost.seconds} s</span></div>
      <button class="gm-btn gold gm-big" id="${id}" ${canPay(cost) && enough ? "" : "disabled"}>${label}</button>
      ${!enough ? '<p class="gm-mut">Il te manque un composant.</p>' : !canPay(cost) ? '<p class="gm-mut">Pas assez d\'or ou de minerai.</p>' : ""}</div>`;
  }
  const bagLink = (t, n, label) => `<button class="gm-btn info" data-sacgo="${t}" title="Voir dans le Sac">🎒 ${label} (${n})</button>`;
  function forgeView() {
    const FD = FI();
    if (!FD) return `<div class="gm-card"><h3>Forge</h3><p class="gm-mut">Chargement…</p></div>`;
    const modeBar = `<div class="gm-stick"><div class="gm-ptabs"><button class="${forgeMode === "arme" ? "on" : ""}" data-fmode="arme">Armes</button><button class="${forgeMode === "armure" ? "on" : ""}" data-fmode="armure">Armures</button><button class="${forgeMode === "ench" ? "on" : ""}" data-fmode="ench">Enchanteur</button></div></div>`;
    if (forgeMode === "armure") return armorForgeView(FD, modeBar);
    if (forgeMode === "ench") return enchView(modeBar);
    const job = V.forge;
    const models = FD.models.filter((m) => m.type === forgeType);
    if (!forgeModel || !models.some((m) => m.id === forgeModel)) forgeModel = models[0].id;
    const model = models.find((m) => m.id === forgeModel);
    const comps = forgeComps.filter(Boolean).map((id) => FD.components.find((c) => c.id === id)).filter(Boolean);
    const base = R.craftCost(forgeTier);
    const cost = Object.assign({}, base, { seconds: Math.round(base.seconds * (1 + 0.25 * comps.length)) });
    // what the components give
    const minQ = comps.reduce((m, c) => Math.max(m, FD.minQuality[c.rarity]), 0);
    const add = { might: 0, hit: 0, crit: 0 }; let el = null; const sure = [];
    comps.forEach((c) => { ["might", "hit", "crit"].forEach((k) => { add[k] += c.fx[k] || 0; }); if (c.fx.el) el = c.fx.el; if (c.fx.passive && !sure.includes(c.fx.passive)) sure.push(c.fx.passive); });
    const need = {}; comps.forEach((c) => { need[c.id] = (need[c.id] || 0) + 1; });
    const enough = Object.entries(need).every(([id, n]) => (V.comps[id] || 0) >= n);
    const smithU = V.team.map((id) => V.units.find((u) => u.id === id)).filter(Boolean)[0] || V.units[0];
    const jw = job && job.weapon;
    const sparks = [[-14, -18], [12, -22], [18, -8], [-18, -6], [4, -26]].map(([dx, dy], i) => `<i class="gm-spark" style="--dx:${dx}px;--dy:${dy}px;animation-delay:${(i * 0.03).toFixed(2)}s"></i>`).join("");
    const jm = jw && FD.models.find((m) => m.id === jw.base);
    const scene = `<div class="gm-scene ${job ? "" : "idle"}" style="background-image:url('${ui("forge-bg.png")}')"><div class="gm-glow"></div>
      <span class="gm-tag">${ic("forge")} ${job ? "Au travail !" : "Forge au repos"}</span>
      ${smithU ? `<div class="gm-worker gm-smith" title="${esc(smithU.name)}">${unitArt(smithU, 56)}<img class="gm-tool" src="${ui("icon-forge.png")}" alt=""></div>` : ""}
      ${job ? `<span class="gm-anvil">${jm ? modelIcon(jm, job.tier) : ""}</span>${sparks}` : ""}</div>`;
    const typeName = { sword: "Épées", lance: "Lances", axe: "Haches", bow: "Arcs", tome: "Grimoires", staff: "Bâtons" };
    const modText = (mod) => ["might", "hit", "crit"].filter((k) => mod && mod[k]).map((k) => `${mod[k] > 0 ? "+" : ""}${mod[k]} ${{ might: "puiss.", hit: "préc.", crit: "crit." }[k]}`).join(" · ");
    const firstModel = (t) => FD.models.find((m) => m.type === t);
    const recipe = fstep(1, "Arme", `<div class="gm-ftypes">${R.FORGE_TYPES.map((t) => `<button class="gm-px gm-ftile ${t === forgeType ? "on" : ""}" data-ftype="${t}">${modelIcon(firstModel(t), forgeTier)}<span>${typeName[t] || t}</span></button>`).join("")}</div>
        <div class="gm-models">${models.map((m) => `<button class="gm-model gm-px ${m.id === forgeModel ? "on" : ""}" data-model="${m.id}">${modelIcon(m, forgeTier)}<span><b>${esc(m.name)}</b><br><span class="gm-mut">${esc(m.skill.name)}${modText(m.mod) ? " · " + modText(m.mod) : ""}</span></span></button>`).join("")}</div>
        <p class="gm-mut gm-skt"><b>${esc(model.skill.name)}</b> : ${rich(R.skillText(model.skill, {}, 0).replace(/ \(\+0\)/g, ""))}</p>`)
      + fstep(2, "Métal", metalChips())
      + fstep(3, "Composants <small>(optionnel)</small>", compSlots(FD) + '<p class="gm-mut">Un composant monte la qualité minimale et peut donner un élément ou un passif sûr. Épique : 1 passif, Légendaire : 2, Mythique : 3 (seulement avec un composant mythique).</p>')
      + forgeResult(minQ, `${add.might || add.hit || add.crit ? `<span class="gm-itag" style="color:#ffc94a">${modText(add)}</span>` : ""}${el ? `<span class="gm-itag" style="color:${EL_COLOR[el]}">${EL_NAME[el]}</span>` : ""}${sure.map((p) => `<span class="gm-itag" style="color:#c9a8ff">${esc(FD.passives[p])}</span>`).join("")}`, cost, enough, "gm-craft", "⚒ Forger");
    const jobBox = job ? `<div class="gm-fjob gm-px"><b>En cours :</b> ${esc(job.armor ? "armure (" + job.armor.slot + ")" : jw ? jw.bname + " · " + R.TIERS[job.tier].name : R.TIERS[job.tier].name)} <b style="color:${R.QUALITIES[job.quality].color}">(${esc(QNAME(job.quality))})</b><div class="gm-bar xp"><i id="gm-fbar" style="width:${Math.round((1 - job.left / job.total) * 100)}%"></i></div><p class="gm-mut" id="gm-fleft">${Math.ceil(job.left / 1000)} s</p></div>` : "";
    const nComp = Object.values(V.comps || {}).reduce((a, b) => a + b, 0);
    return `${modeBar}<div class="gm-card gm-forge">${scene}${jobBox || recipe}
      <div class="gm-row gm-flinks">${bagLink("w", V.weapons.length, "Armes")}${bagLink("c", nComp, "Compos.")}</div></div>`;
  }

  // ENCHANTEUR: 3 enchantments per weapon / armour piece (server.js ench* actions)
  let encItem = "", encFam = "", encTo = "", encIdx = 0;
  function enchView(modeBar) {
    const P = info && info.passives, E = V.ench || { scroll: {} };
    if (!P) return `<div class="gm-card"><h3>Enchanteur</h3>${modeBar}</div>`;
    const items = V.weapons.map((w) => ({ key: "w:" + w.id, it: w, name: w.name, q: w.quality, owner: w.owner }))
      .concat((V.armors || []).map((a) => ({ key: "a:" + a.id, it: a, name: a.name, q: a.quality, owner: a.owner })))
      .sort((a, b) => (b.it.unique ? 9 : b.q) - (a.it.unique ? 9 : a.q));
    if (!items.some((x) => x.key === encItem)) encItem = items.length ? items[0].key : "";
    const cur = items.find((x) => x.key === encItem);
    const fams = Object.keys(E.scroll || {}).filter((f) => E.scroll[f] > 0);
    if (!fams.includes(encFam)) encFam = fams[0] || "";
    const famName = (f) => (P.families[f] ? P.families[f].name : f);
    const famCol = (f) => (P.families[f] ? P.families[f].color : "#fff");
    const owner = (o) => { const u = o && V.units.find((x) => x.id === o); return u ? " — " + u.name : ""; };
    // what you have: scrolls (one per family), chaos orbs, sealing runes, cores, dust
    const tile = (img, emo, n, label, col, title) => `<span class="gm-etile gm-px ${n ? "" : "zero"}" title="${esc(title || label)}">${itemImg(img, emo, 26)}<b>${n || 0}</b><small style="${col ? "color:" + col : ""}">${esc(label)}</small></span>`;
    const mats = `<div class="gm-etiles">${tile("ench-chaos.png", "🌀", E.chaos, "Chaos", "#ff8ad8", "Orbe de chaos : relance un enchantement non verrouillé")}${tile("ench-seal.png", "🔏", E.seal, "Scellé", "#7fd4ff", "Rune de scellé : verrouille un enchantement")}${tile("ench-core.png", "💠", E.core, "Noyau", "#c9a8ff", "Noyau raffiné : pour tout transférer")}${tile("", "✨", E.dust, "Poussière", "#ffd166", "Poussière : monte un enchantement de palier")}
      ${fams.map((f) => tile("ench-scroll.png", "📜", E.scroll[f], famName(f), famCol(f), "Parchemin " + famName(f))).join("")}</div>`;
    let body = '<p class="gm-mut">Aucune arme ni armure à enchanter. Forge-en une ou trouve-en dans le donjon.</p>';
    if (cur) {
      const it = cur.it, en = it.etext || [], k = itemKey(it);
      const others = items.filter((x) => x.key !== encItem);
      if (!others.some((x) => x.key === encTo)) encTo = others.length ? others[0].key : "";
      const own = it.owner && V.units.find((u) => u.id === it.owner);
      const target = `<div class="gm-irow gm-px r-${k} gm-etarget" style="--rc:${RCOL[k]}"><span class="gm-iic r-${k}">${cur.key[0] === "a" ? itemImg(it.img || "arm-" + it.slot + ".png", it.icon, 32) : wIcon(it, 32)}</span>
        <span class="gm-it"><b class="gm-in2">${esc(it.name)}</b><span class="gm-il">${esc(it.unique ? "Unique" : QNAME(it.quality))}${own ? " · porté par " + esc(own.name) : ""} · ${en.length}/3 enchantements</span><span class="gm-tags">${itemTags({ it })}</span></span>
        <select class="gm-sel gm-epick" id="gm-eitem" title="Changer d'objet">${items.map((x) => `<option value="${x.key}" ${x.key === encItem ? "selected" : ""}>${x.key[0] === "a" ? "🛡️" : "⚔️"} ${esc(x.name)} (${esc(x.it.unique ? "Unique" : QNAME(x.q))})${esc(owner(x.owner))} · ${(x.it.etext || []).length}/3</option>`).join("")}</select></div>`;
      const slots = [0, 1, 2].map((i) => { const e = en[i];
        if (!e) return `<div class="gm-eslot gm-px empty"><span class="gm-eno">${i + 1}</span><span class="gm-mut">Emplacement libre</span>${i === en.length && fams.length ? `<span class="gm-eapply"><select class="gm-sel" id="gm-efam">${fams.map((f) => `<option value="${f}" ${f === encFam ? "selected" : ""}>📜 ${esc(famName(f))} (${E.scroll[f]})</option>`).join("")}</select><button class="gm-btn ok" id="gm-eapply">Appliquer</button></span>` : i === en.length ? '<span class="gm-mut">· aucun parchemin (coffres des cartes, gardiens)</span>' : ""}</div>`;
        return `<div class="gm-eslot gm-px" style="--c:${famCol(e.fam)}"><span class="gm-eno">${i + 1}</span><div class="gm-ebody"><b style="color:${famCol(e.fam)}">${esc(e.name)} ${e.roman}</b>${e.locked ? ' <span title="Verrouillé">🔒</span>' : ""}<div class="gm-etext">${rich(e.text)}</div>
          <div class="gm-row"><button class="gm-btn info" data-elock="${i}">${e.locked ? "🔓 Déverrouiller" : "🔒 Verrouiller (1 🔏)"}</button>${e.tier < 5 ? `<button class="gm-btn ok" data-eup="${i}" ${(E.dust || 0) >= e.tier ? "" : "disabled"}>Palier ${["", "II", "III", "IV", "V"][e.tier]} (${e.tier} ✨)</button>` : ""}${it.unique ? "" : `<button class="gm-btn danger" data-eext="${i}">Extraire</button>`}</div></div></div>`; }).join("");
      const transfer = en.length && !it.unique && others.length ? `<details class="gm-help"><summary>Transférer vers un autre objet</summary>
          <div class="gm-row"><select class="gm-sel" id="gm-eto">${others.map((x) => `<option value="${x.key}" ${x.key === encTo ? "selected" : ""}>${x.key[0] === "a" ? "🛡️" : "⚔️"} ${esc(x.name)} · ${(x.it.etext || []).length}/3</option>`).join("")}</select></div>
          <div class="gm-row"><select class="gm-sel" id="gm-eidx">${en.map((e, i) => `<option value="${i}" ${i === encIdx ? "selected" : ""}>${esc(e.name)} ${e.roman}</option>`).join("")}</select><button class="gm-btn gold" id="gm-etr1" ${V.gold >= 2000 ? "" : "disabled"}>Transférer 1 (${ic("or")} 2000)</button></div>
          <div class="gm-row"><button class="gm-btn gold" id="gm-etrall" ${V.gold >= 5000 && (E.core || 0) > 0 ? "" : "disabled"}>Tout transférer (${ic("or")} 5000 + 1 💠 · 33 %)</button></div>
          <p class="gm-mut">L'objet de départ est détruit si le transfert réussit.</p></details>` : "";
      body = fstep(1, "Objet", target)
        + fstep(2, "Enchantements", `<div class="gm-eslots">${slots}</div>
          <div class="gm-row"><button class="gm-btn gold" id="gm-ereroll" ${(E.chaos || 0) > 0 && en.some((e) => !e.locked) ? "" : "disabled"}>🌀 Relancer un enchantement non verrouillé (1 chaos)</button></div>
          <p class="gm-mut">« Extraire » garde l'enchantement en parchemin mais <b style="color:#ff5a5a">détruit l'objet</b>.</p>`)
        + transfer;
    }
    return `${modeBar}<div class="gm-card gm-forge gm-enchc"><h3>Enchanteur</h3>${mats}${body}</div>`;
  }
  // FORGE, armour mode: recipe (slot, kind, metal, components) and the pieces owned
  function armorForgeView(FD, modeBar) {
    const AI = info && info.armor;
    if (!AI) return `<div class="gm-card"><h3>Forge</h3>${modeBar}<p class="gm-mut">Chargement…</p></div>`;
    const job = V.forge;
    const comps = forgeComps.filter(Boolean).map((id) => FD.components.find((c) => c.id === id)).filter(Boolean);
    const base = R.craftCost(forgeTier);
    const cost = {}; Object.entries(base).forEach(([k, v]) => { cost[k] = typeof v === "number" && k !== "seconds" ? Math.ceil(v * 0.8) : v; });
    cost.seconds = Math.round(base.seconds * (1 + 0.25 * comps.length));
    const minQ = comps.reduce((m, c) => Math.max(m, FD.minQuality[c.rarity]), 0);
    const need = {}; comps.forEach((c) => { need[c.id] = (need[c.id] || 0) + 1; });
    const enough = Object.entries(need).every(([id, n]) => (V.comps[id] || 0) >= n);
    const kind = AI.kinds[armKind];
    const P = info.passives;
    const famB = (f) => (P && P.families[f] ? `<span class="gm-itag" style="color:${P.families[f].color}">${esc(P.families[f].name)}</span>` : "");
    const recipe = fstep(1, "Pièce", `<div class="gm-ftypes four">${Object.entries(AI.slots).map(([id, d]) => `<button class="gm-px gm-ftile ${id === armSlot ? "on" : ""}" data-fslot="${id}">${itemImg("arm-" + id + ".png", d.icon, 32)}<span>${esc(d.name)}</span></button>`).join("")}</div>`)
      + fstep(2, "Type", `<div class="gm-kinds">${Object.entries(AI.kinds).map(([id, k]) => `<button class="gm-px gm-kind ${id === armKind ? "on" : ""}" data-akind="${id}"><b>${esc(k.name)}</b><span>${esc(k.text)}</span></button>`).join("")}</div>
        <p class="gm-mut">Passifs surtout de ces familles :</p><div class="gm-tags">${kind.families.map(famB).join("")}</div>`)
      + fstep(3, "Métal", metalChips(0.8))
      + fstep(4, "Composants <small>(optionnel)</small>", compSlots(FD) + '<p class="gm-mut">Les composants ajoutent des PV, de la Résistance ou de la Chance, et un passif sûr. Épique : 1 passif, Légendaire : 2, Mythique : 3.</p>')
      + forgeResult(minQ, "", cost, enough, "gm-acraft", "⚒ Forger l'armure");
    const sets = `<details class="gm-help gm-sets"><summary>Panoplies uniques (${AI.sets.length})</summary><p class="gm-mut">Jamais forgées : elles tombent sur les gardiens, les raids et les cartes. Chaque pièce a son passif unique, et la panoplie donne plus avec 2 et 4 pièces sur le même héros.</p>
      ${AI.sets.map((st) => { const have = V.armors.filter((a) => a.set === st.id).length; return `<div class="gm-set gm-px"><div class="gm-row" style="justify-content:space-between"><b style="color:#ff8ad8">${esc(st.name)}</b><span class="gm-setn">${[0, 1, 2, 3].map((i) => `<i class="${i < have ? "on" : ""}"></i>`).join("")}</span></div>
        <div class="gm-setb ${have >= 2 ? "on" : ""}"><b>2</b> ${rich(st.bonus[2])}</div><div class="gm-setb ${have >= 4 ? "on" : ""}"><b>4</b> ${rich(st.bonus[4])}</div></div>`; }).join("")}</details>`;
    return `${modeBar}<div class="gm-card gm-forge">${job ? `<div class="gm-fjob gm-px">La forge est occupée (${Math.ceil(job.left / 1000)} s).</div>` : recipe}
      ${sets}<div class="gm-row gm-flinks">${bagLink("a", V.armors.length, "Armures")}${bagLink("j", (V.jewels || []).length, "Joyaux")}</div></div>`;
  }
  // weapon list: sort / filter (kept in this browser)
  let wSort = "q", wType = "", wFree = false;
  try { const o = JSON.parse(localStorage.getItem("gm_wlist") || "{}"); wSort = o.s || "q"; wType = o.t || ""; wFree = !!o.f; } catch (e) {}
  const saveWList = () => { try { localStorage.setItem("gm_wlist", JSON.stringify({ s: wSort, t: wType, f: wFree })); } catch (e) {} };
  function sortedWeapons() {
    let list = V.weapons.slice();
    if (wType) list = list.filter((w) => w.type === wType);
    if (wFree) list = list.filter((w) => !w.owner);
    const age = (w) => V.weapons.indexOf(w);
    if (wSort === "q") list.sort((a, b) => (b.unique ? 9 : b.quality) - (a.unique ? 9 : a.quality) || b.stats.might - a.stats.might);
    else if (wSort === "p") list.sort((a, b) => b.stats.might - a.stats.might);
    else list.sort((a, b) => age(b) - age(a));
    return list;
  }
  const scrapCount = (q) => V.weapons.filter((w) => !w.unique && !w.locked && !w.owner && w.quality <= q).length;
  // weapon picture: ui/weapon-<type>-<metal>.png or ui/weapon-<unique id>.png (the hammer icon until it exists)
  const wIcon = (w, size) => `<img class="gm-wico" src="${ui(w.icon || "icon-forge.png")}" alt="" style="width:${size || 28}px;height:${size || 28}px${w.tint ? ";filter:" + w.tint : ""}" onerror="this.onerror=null;this.src='${ui("icon-forge.png")}'">`;

  // ----- gacha -----
  function gachaView() {
    const left = R.GACHA.pity - V.pity;
    const tierOf = (id) => R.rarityOf(id);
    const vthumb = (u, k) => `<span class="gm-vfr r-${k}">${u.art ? `<img class="gm-vimg" src="${sprUrl(u.art)}" alt="">` : `<span class="gm-vimg">${unitArt({ cls: u.cls, art: u.art, className: R.classInfo(u.cls).name }, 48)}</span>`}</span>`;
    // RESULT of the last pull: rarity frames, best first; NEW or the fragments of a duplicate
    const pullBox = (p, i) => { const k = RKEY[p.rarity] || "commun", t = tierOf(p.rarity);
      return `<div class="gm-pull3 ${t.rank >= R.RARITY.legendaire.rank ? "big" : ""}" style="animation-delay:${i * 0.08}s">${vthumb(p, k)}<b class="gm-vnm" style="color:${RCOL[k]}">${esc(p.name)}</b>
        <span class="gm-prar" style="color:${RCOL[k]}">${esc(t.name)}</span>${p.dup ? `<span class="gm-pdup">+${p.frag} fragment(s)</span>` : '<span class="gm-pnew">NOUVEAU</span>'}</div>`; };
    const sortedPull = pullResult ? pullResult.slice().sort((a, b) => tierOf(b.rarity).rank - tierOf(a.rarity).rank) : null;
    const news = pullResult ? pullResult.filter((p) => !p.dup).length : 0;
    const res = pullResult ? fstep("★", `Résultat${pullResult.length > 1 ? ` <small>· ${news} nouveau(x)</small>` : ""}`, `<div class="gm-pulls3">${sortedPull.map(pullBox).join("")}</div>`) : "";
    const fmtDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
    // EVENTS: a banner per event with the featured hero
    const events = (V.events || []).map((ev) => {
      const secret = ev.unit.rarity === "secret", k = RKEY[ev.unit.rarity] || "commun";
      return `<div class="gm-evb gm-px ${secret ? "secret" : ""}" style="--c:${RCOL[k]}"><div class="gm-evart">${vthumb(ev.unit, k)}</div>
        <div class="gm-evt"><span class="gm-evtag">ÉVÉNEMENT · jusqu'au ${esc(fmtDay(ev.end))}</span><b class="gm-evn">${esc(ev.name)}</b>
        <span class="gm-evu"><b style="color:${RCOL[k]}">${esc(ev.unit.name)}</b> · ${esc(tierOf(ev.unit.rarity).name)}${ev.unit.owned ? " · <span class='gm-mut'>déjà à toi</span>" : ""}</span>
        <span class="gm-mut">${esc(ev.text)}${secret ? ` Chances : ${String(R.GACHA.secretBoss).replace(".", ",")} % par boss vaincu, ${String(R.GACHA.secretOther).replace(".", ",")} % par invocation, forge, heure de mine ou défi.` : ev.boost ? ` (${ev.boost} % des ${esc(tierOf(ev.unit.rarity).name)}s tirés)` : ""}</span></div></div>`;
    }).join("");
    const rates = R.RARITIES.filter((t) => t.rate > 0).map((t) => { const k = RKEY[t.id] || "commun"; return `<span class="gm-rate gm-px" style="--c:${RCOL[k]}"><i class="gm-rdot r-${k}"></i><b style="color:${RCOL[k]}">${esc(t.name)}</b><span>${String(t.rate).replace(".", ",")} %</span></span>`; }).join("");
    const pityPct = Math.round((V.pity / R.GACHA.pity) * 100);
    const pull = `<div class="gm-gpull gm-px"><div class="gm-orbs">${ic("orbe", "big")}<b>${fmt(V.orbs)}</b><span>Orbes</span></div>
      <div class="gm-row gm-gbtns"><button class="gm-btn gold gm-big" data-pull="1" ${V.orbs >= R.GACHA.cost ? "" : "disabled"}>Tirer ×1<small>${ic("orbe")} ${R.GACHA.cost}</small></button>
      <button class="gm-btn gold gm-big" data-pull="10" ${V.orbs >= R.GACHA.cost * 10 ? "" : "disabled"}>Tirer ×10<small>${ic("orbe")} ${R.GACHA.cost * 10}</small></button></div>
      <div class="gm-pity"><span>${esc(tierOf(R.GACHA.pityFrom).name)} ou mieux garanti dans <b>${left}</b> tirage(s)</span><i class="gm-sbar" style="--f:${RCOL[RKEY[R.GACHA.pityFrom]] || "#b067ff"}"><i style="width:${pityPct}%"></i></i></div></div>`;
    return `<div class="gm-stick"><div class="gm-ttl"><b>Invocation</b><span>${fmt(V.orbs)} Orbes</span></div></div>
      ${res}${events ? `<div class="gm-evs">${events}</div>` : ""}${pull}
      ${fstep("%", "Chances", `<div class="gm-rates2">${rates}</div><p class="gm-mut">Les doublons donnent des fragments pour l'éveil (niveau max +10 par éveil, jusqu'à 150). Les Orbes se gagnent en jouant : étages du donjon, défis du jour, raids. Jamais d'argent réel.</p>`)}`;
  }

  // ----- daily challenges -----
  function defisView() {
    return `<div class="gm-card"><h3>Défis du jour</h3>
      ${V.daily.list.map((c) => `<div style="margin-bottom:8px"><div class="gm-row" style="justify-content:space-between"><span>${c.done ? "✅" : "⬜"} ${esc(c.text)}</span><span class="gm-mut">${Math.floor(c.progress)}/${c.goal}</span></div>
        <div class="gm-bar xp"><i style="width:${Math.round((c.progress / c.goal) * 100)}%"></i></div></div>`).join("")}
      <p class="gm-mut">+${R.DAILY_REWARD} Orbes par défi, +${R.DAILY_BONUS} bonus si les 3 sont faits. Nouveaux défis chaque jour.</p></div>
      <div class="gm-card"><h3>Statistiques</h3><p class="gm-mut">${fmt(V.stats.kills)} monstres · ${fmt(V.stats.taps)} taps · ${fmt(V.stats.ore)} minerais · ${V.stats.forged} armes forgées · ${V.stats.pulls} tirages · ${V.stats.raids || 0} raids</p></div>`;
  }

  // ---------- helpers ----------
  const bestSkl = () => Math.max(0, ...V.units.map((u) => u.stats.skl || 0));
  function canPay(c) {
    if (!c) return false;
    if (V.gold < c.gold) return false;
    return Object.entries(c.mats || {}).every(([k, v]) => (V.mats[k] || 0) >= v);
  }
  function costText(c) {
    if (!c) return "";
    const parts = [`${ic("or")} ${fmt(c.gold)}`];
    Object.entries(c.mats || {}).forEach(([k, v]) => { const m = R.MATERIALS.find((x) => x.id === k); parts.push(`${oreIc(k)} ${v}${m ? "" : " " + k}`); });
    return parts.join(" + ");
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);
    const all = (sel, fn) => root.querySelectorAll(sel).forEach((el) => fn(el));
    const tapBtn = $("#gm-tap");
    if (tapBtn) tapBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (V.dungeon.ult >= V.dungeon.ultMax) { send("ult"); V.dungeon.ult = 0; tapBtn.outerHTML = ultButton(V.dungeon); bind(); return; }
      // same limit as the server (10 taps per second, 20 in reserve): the gauge never lies
      const nowT = Date.now();
      tapBudget = Math.min(20, tapBudget + (nowT - tapBudgetAt) / 100); tapBudgetAt = nowT;
      if (tapBudget < 1) return;
      tapBudget--;
      pendingTaps++;
      sfx("tap", { vol: 0.5, gap: 30 });
      V.dungeon.ult = Math.min(V.dungeon.ultMax, V.dungeon.ult + 1.5);
      const bar = tapBtn.querySelector(".gm-ultbar>i"); if (bar) bar.style.width = Math.round((V.dungeon.ult / V.dungeon.ultMax) * 100) + "%";
      const bpc = tapBtn.querySelector(".gm-ultbar>b"); if (bpc) bpc.textContent = Math.round((V.dungeon.ult / V.dungeon.ultMax) * 100) + " %";
      if (V.dungeon.ult >= V.dungeon.ultMax) { tapBtn.outerHTML = ultButton(V.dungeon); bind(); return; }
      tapBtn.style.filter = "brightness(1.3)"; setTimeout(() => { tapBtn.style.filter = ""; }, 80);
    });
    // the 🔊 button: when the phone still waits for a tap, this tap only switches the sound on
    const sb = $("#gm-snd"); if (sb) sb.onclick = () => { if (!sb.classList.contains("wait")) GMSfx.setMuted(!GMSfx.muted()); setTimeout(render, 150); sfx("coin"); };
    const sb2 = $("#gm-snd2"); if (sb2) sb2.onclick = () => { GMSfx.setMuted(!GMSfx.muted()); render(); };
    const mv = $("#gm-mvol"); if (mv) { mv.oninput = () => { GMSfx.setMusicVolume(mv.value / 100); }; mv.onchange = () => mv.blur(); }
    const mb = $("#gm-mus"); if (mb) mb.onclick = () => { GMSfx.setMusicOn(!GMSfx.musicOn()); render(); };
    const sv = $("#gm-vol"); if (sv) { sv.oninput = () => { GMSfx.setVolume(sv.value / 100); if (GMSfx.muted()) GMSfx.setMuted(false); }; sv.onchange = () => { sfx("coin"); sv.blur(); }; }
    const mt = $("#gm-maptier"); if (mt) mt.onchange = () => { mapTier = Number(mt.value); render(); };
    all("[data-mapmod]", (c) => { c.onchange = () => { if (c.checked) { if (mapMods.size >= 4) { c.checked = false; return toast("4 modificateurs au maximum."); } mapMods.add(c.dataset.mapmod); } else mapMods.delete(c.dataset.mapmod); render(); }; });
    const mg = $("#gm-mapgo"); if (mg) mg.onclick = () => send("mapStart", { tier: mapTier, mods: [...mapMods] });
    const mq = $("#gm-mapquit"); if (mq) mq.onclick = () => { if (mq.dataset.armed) send("mapQuit"); else { mq.dataset.armed = "1"; mq.textContent = "Sûr ? (rien gagné)"; } };
    const nb = $("#gm-new"); if (nb) nb.onclick = () => { createOpen = true; render(); };
    all("[data-team]", (b) => { b.onclick = () => {
      const id = b.dataset.team;
      const ids = V.team.includes(id) ? V.team.filter((x) => x !== id) : V.team.concat([id]);
      if (ids.length > R.TEAM_MAX) return toast(`Équipe pleine (${R.TEAM_MAX} max).`);
      send("team", { ids });
    }; });
    all("[data-mine]", (b) => { b.onclick = () => send("mineAssign", { id: b.dataset.mine, on: !V.units.find((u) => u.id === b.dataset.mine).mining }); });
    all("[data-equip]", (s) => { s.onchange = () => send("equip", { unitId: s.dataset.equip, weaponId: s.value || null }); });
    const eit = $("#gm-eitem"); if (eit) eit.onchange = () => { encItem = eit.value; encIdx = 0; render(); };
    const efm = $("#gm-efam"); if (efm) efm.onchange = () => { encFam = efm.value; };
    const eto = $("#gm-eto"); if (eto) eto.onchange = () => { encTo = eto.value; };
    const eix = $("#gm-eidx"); if (eix) eix.onchange = () => { encIdx = Number(eix.value); };
    const [ek, eid] = (encItem || ":").split(":");
    const eap = $("#gm-eapply"); if (eap) eap.onclick = () => { sfx("enchant", { exact: true }); send("enchApply", { k: ek, id: eid, fam: encFam }); };
    const err = $("#gm-ereroll"); if (err) err.onclick = () => send("enchReroll", { k: ek, id: eid });
    all("[data-elock]", (b) => { b.onclick = () => send("enchLock", { k: ek, id: eid, idx: Number(b.dataset.elock) }); });
    all("[data-eup]", (b) => { b.onclick = () => send("enchUp", { k: ek, id: eid, idx: Number(b.dataset.eup) }); });
    all("[data-eext]", (b) => { b.onclick = () => { if (b.dataset.armed) send("enchExtract", { k: ek, id: eid, idx: Number(b.dataset.eext) }); else { b.dataset.armed = "1"; b.textContent = "Sûr ? L'objet sera détruit"; } }; });
    const [tk2, tid] = (encTo || ":").split(":");
    const et1 = $("#gm-etr1"); if (et1) et1.onclick = () => send("enchTransfer", { fk: ek, from: eid, tk: tk2, to: tid, idx: encIdx });
    const eta = $("#gm-etrall"); if (eta) eta.onclick = () => { if (eta.dataset.armed) send("enchTransfer", { fk: ek, from: eid, tk: tk2, to: tid, all: true }); else { eta.dataset.armed = "1"; eta.textContent = "Sûr ? 33 % de réussite"; } };
    const tb = $("#gm-tuto"); if (tb) tb.onclick = () => GMTuto.show(tutoTopic(), ui, sprUrl);
    all("[data-tutob]", (b) => { b.onclick = () => GMTuto.show(b.dataset.tutob, ui, sprUrl); });
    setTimeout(tutoAuto, 600);
    all("[data-dummy]", (b) => { b.onclick = () => send("dummy", { unitId: b.dataset.dummy }); });
    all("[data-trial]", (b) => { b.onclick = () => send("trial", { unitId: b.dataset.trial }); });
    all("[data-ascend]", (b) => { b.onclick = () => send("ascend", { unitId: b.dataset.ascend, asc: b.dataset.asc }); });
    all("[data-asctake]", (b) => { b.onclick = () => send("ascTake", { unitId: b.dataset.asctake, node: b.dataset.node }); });
    all("[data-ascreset]", (b) => { b.onclick = () => { if (b.dataset.armed) send("ascReset", { unitId: b.dataset.ascreset }); else { b.dataset.armed = "1"; b.textContent = "Sûr ? (5000 or)"; } }; });
    all("[data-jscrap]", (b) => { b.onclick = () => { if (b.dataset.armed) send("scrapJewel", { id: b.dataset.jscrap }); else { b.dataset.armed = "1"; b.textContent = "Sûr ?"; } }; });
    all("[data-aequip]", (s) => { s.onchange = () => { sfx("equip"); send("equipArmor", { unitId: s.dataset.aequip, slot: s.dataset.aslot, id: s.value || null }); }; });
    all("[data-fmode]", (b) => { b.onclick = () => { forgeMode = b.dataset.fmode; render(); }; });
    const asl = $("#gm-aslot"); if (asl) asl.onchange = () => { armSlot = asl.value; render(); };
    const akd = $("#gm-akind"); if (akd) akd.onchange = () => { armKind = akd.value; render(); };
    const acr = $("#gm-acraft"); if (acr) acr.onclick = () => { send("craftArmor", { slot: armSlot, kind: armKind, tier: forgeTier, comps: forgeComps.filter(Boolean) }); forgeComps = ["", "", ""]; };
    all("[data-aup]", (b) => { b.onclick = () => send("upgradeArmor", { id: b.dataset.aup }); });
    all("[data-alock]", (b) => { b.onclick = () => send("lockArmor", { id: b.dataset.alock }); });
    all("[data-ascrap]", (b) => { b.onclick = () => { if (b.dataset.armed) send("scrapArmor", { id: b.dataset.ascrap }); else { b.dataset.armed = "1"; b.textContent = "Sûr ?"; } }; });
    const asa = $("#gm-ascrapall"); if (asa) asa.onclick = () => { if (asa.dataset.armed) send("scrapAllArmor", {}); else { asa.dataset.armed = "1"; asa.textContent = "Sûr ? Tout recycler"; } };
    all("[data-promote]", (b) => { b.onclick = () => send("promote", { id: b.dataset.promote, to: b.dataset.to }); });
    all("[data-tree]", (b) => { b.onclick = () => openTree(b.dataset.tree); });
    all("[data-awaken]", (b) => { b.onclick = () => send("awaken", { id: b.dataset.awaken }); });
    all("[data-mineup]", (b) => { b.onclick = () => send("mineUp", { what: b.dataset.mineup }); });
    const ft = $("#gm-ftype"); if (ft) ft.onchange = () => { forgeType = ft.value; forgeModel = null; render(); };
    const fr = $("#gm-ftier"); if (fr) fr.onchange = () => { forgeTier = Number(fr.value); render(); };
    all("[data-model]", (b) => { b.onclick = () => { forgeModel = b.dataset.model; render(); }; });
    all("[data-ftype]", (b) => { b.onclick = () => { forgeType = b.dataset.ftype; forgeModel = null; render(); sfx("tap", { vol: 0.3 }); }; });
    all("[data-ftier]", (b) => { b.onclick = () => { forgeTier = Number(b.dataset.ftier); render(); sfx("tap", { vol: 0.3 }); }; });
    all("[data-akind]", (b) => { b.onclick = () => { armKind = b.dataset.akind; render(); }; });
    all("[data-fslot]", (b) => { b.onclick = () => { armSlot = b.dataset.fslot; render(); }; });
    all("[data-cslot]", (sel) => { sel.onchange = () => { forgeComps[Number(sel.dataset.cslot)] = sel.value; render(); }; });
    const cr = $("#gm-craft"); if (cr) cr.onclick = () => { send("craft", { base: forgeModel, tier: forgeTier, comps: forgeComps.filter(Boolean) }); forgeComps = ["", "", ""]; };
    all("[data-upgrade]", (b) => { b.onclick = () => send("upgrade", { id: b.dataset.upgrade }); });
    const ws = $("#gm-wsort"); if (ws) ws.onchange = () => { wSort = ws.value; saveWList(); render(); };
    const wt = $("#gm-wtype"); if (wt) wt.onchange = () => { wType = wt.value; saveWList(); render(); };
    const wf = $("#gm-wfree"); if (wf) wf.onchange = () => { wFree = wf.checked; saveWList(); render(); };
    const sa = $("#gm-scrapall"); if (sa) sa.onclick = () => { if (!scrapCount(1)) return toast("Aucune arme à recycler."); if (sa.dataset.armed) send("scrapAll", { quality: 1 }); else { sa.dataset.armed = "1"; sa.textContent = `Sûr ? ${scrapCount(1)} arme(s) recyclée(s)`; } };
    all("[data-lock]", (b) => { b.onclick = () => send("lock", { id: b.dataset.lock }); });
    // a big portrait (data/roster.js "portrait"), full screen on tap
    all("[data-sp]", (b) => { b.onclick = () => send("statPoint", { id: b.dataset.u, stat: b.dataset.sp, d: +b.dataset.d }); });
    all("[data-mast]", (b) => { b.onclick = () => { send("mastery", { id: b.dataset.u, key: b.dataset.mast, choice: +b.dataset.c }); sfx("passive", { vol: 0.6 }); }; });
    all("[data-portrait]", (b) => { b.onclick = () => { const ov = document.createElement("div"); ov.className = "gm-ov gm-portov"; ov.innerHTML = `<img src="${sprUrl(b.dataset.portrait)}" alt="">`; ov.onclick = () => ov.remove(); document.body.appendChild(ov); }; });
    // ----- QOL: codex, settings, report, presets, bulk recycle, bag search -----
    const refocus = (id) => { const i = $("#" + id); if (i) { i.focus(); const n = i.value.length; try { i.setSelectionRange(n, n); } catch (e) {} } };
    const cxo = $("#gm-cxopen"); if (cxo) cxo.onclick = () => { if (tab !== "codex") codexBack = tab; tab = "codex"; sheet = null; render(); window.scrollTo(0, 0); };
    const cxq = $("#gm-cxq"); if (cxq) cxq.oninput = () => { render(); refocus("gm-cxq"); };
    all("[data-cxf]", (b) => { b.onclick = () => { cxFam = b.dataset.cxf; if (tab !== "codex") { codexBack = tab; tab = "codex"; } sheet = null; render(); }; });
    const cxm = $("#gm-cxmine"); if (cxm) cxm.onclick = () => { cxMine = !cxMine; render(); };
    all("[data-cxback]", (b) => { b.onclick = () => { sheet = sheet && sheet.prev ? Object.assign(sheet.prev, { shown: true }) : null; render(); }; });
    all("[data-cxall]", (b) => { b.onclick = () => { if (tab !== "codex") codexBack = tab; tab = "codex"; sheet = null; render(); window.scrollTo(0, 0); }; });
    const nw = $("#gm-news"); if (nw) nw.onclick = () => showNews();
    const st = $("#gm-set"); if (st) st.onclick = () => { sheet = { kind: "settings" }; render(); };
    all("[data-opt]", (b) => { b.onclick = () => { OPT[b.dataset.opt] = !OPT[b.dataset.opt]; saveOpt(); render(); }; });
    all("[data-speed]", (b) => { b.onclick = () => { send("speed", { v: +b.dataset.speed }); setSpeed(+b.dataset.speed); const hb = scene.el && scene.el.querySelector(".gm-spdb"); if (hb) hb.textContent = "×" + b.dataset.speed; render(); }; });
    const rp = $("#gm-rep"); if (rp) rp.onclick = () => { sheet = { kind: "report" }; render(); };
    all("[data-autogear]", (b) => { b.onclick = () => { const u = V.units.find((x) => x.id === b.dataset.autogear); if (!u) return; const g = bestGear(u); sfx("equip"); send("equipSet", Object.assign({ unitId: u.id }, g)); }; });
    all("[data-presetsave]", (b) => { b.onclick = () => { const u = V.units.find((x) => x.id === heroSel); if (!u) return; const i = +b.dataset.presetsave;
      const armor = {}; ["casque", "plastron", "gants", "bottes"].forEach((sl) => { armor[sl] = (u.armor || {})[sl] || null; });
      (presets[u.id] = presets[u.id] || [])[i] = { name: "Tenue " + (i + 1) + " · " + String(u.weaponName || "").slice(0, 14), weaponId: u.weaponId || null, armor }; savePresets(); render(); toast("Tenue enregistrée.", true); }; });
    all("[data-preset]", (b) => { b.onclick = () => { const u = V.units.find((x) => x.id === heroSel), pr = u && (presets[u.id] || [])[+b.dataset.preset]; if (!pr) return; sfx("equip"); send("equipSet", { unitId: u.id, weaponId: pr.weaponId, armor: pr.armor }); }; });
    all("[data-presetdel]", (b) => { b.onclick = () => { const l = presets[heroSel] || []; l[+b.dataset.presetdel] = null; savePresets(); render(); }; });
    const bk = $("#gm-bulk"); if (bk) bk.onclick = () => { sheet = { kind: "bulk" }; render(); };
    const bq = $("#gm-bq"); if (bq) bq.onchange = () => { bulk.q = +bq.value; render(); };
    all("[data-bk]", (b) => { b.onclick = () => { bulk[b.dataset.bk] = !bulk[b.dataset.bk]; render(); }; });
    const bgo = $("#gm-bgo"); if (bgo) bgo.onclick = () => { const kinds = (bulk.w ? ["w"] : []).concat(bulk.a ? ["a"] : []); send("scrapBulk", { quality: bulk.q, kinds, renown: bulk.renown }); sfx("coin"); sheet = null; render(); };
    const sq = $("#gm-sacq"); if (sq) sq.oninput = () => { sacQ = sq.value; render(); refocus("gm-sacq"); };
    const ss = $("#gm-sacsort"); if (ss) ss.onchange = () => { sacSort = ss.value; render(); };
    // heroes, bag, bottom sheet
    all("[data-hsel]", (b) => { b.onclick = () => { heroSel = b.dataset.hsel; heroOpen = true; sheet = null; saveHero(); render(); sfx("tap", { vol: 0.4 }); const hs = $(".gm-hsheet2"); if (hs && innerWidth < 900) hs.scrollIntoView({ block: "start" }); }; });
    const hb = $("#gm-hback"); if (hb) hb.onclick = () => { heroOpen = false; render(); const g = $(".gm-hlist"); if (g) g.scrollIntoView({ block: "start" }); };
    const hso = $("#gm-hsort"); if (hso) hso.onchange = () => { heroSort = hso.value; saveHero(); render(); };
    all("[data-hf]", (b) => { b.onclick = () => { heroFilt = b.dataset.hf; saveHero(); render(); }; });
    all("[data-arrange]", (b) => { b.onclick = () => { dragMode = b.dataset.arrange; if (dragMode === "heroes") heroSort = "mine"; else sacSort = "mine"; saveHero(); render(); }; });
    const dd = $("#gm-dragdone"); if (dd) dd.onclick = () => { dragMode = ""; render(); };
    if (dragMode === "heroes") enableDrag($("#gm-hgrid"), "heroes", heroList().map((u) => u.id));
    all("[data-hsub]", (b) => { b.onclick = () => { heroSub = b.dataset.hsub; saveHero(); render(); }; });
    all("[data-doll]", (b) => { b.onclick = () => { sheet = { kind: "doll", unit: heroSel, slot: b.dataset.doll }; render(); sfx("tap", { vol: 0.4 }); }; });
    all("[data-dpick]", (b) => { b.onclick = () => { sheet.pick = b.dataset.dpick; render(); }; });
    all("[data-sclose]", (b) => { b.onclick = () => { sheet = null; render(); }; });
    const dok = $("#gm-dok"); if (dok) dok.onclick = () => {
      const sh = sheet; sheet = null; sfx("equip");
      if (sh.slot === "weapon") send("equip", { unitId: sh.unit, weaponId: sh.pick || null });
      else send("equipArmor", { unitId: sh.unit, slot: sh.slot, id: sh.pick || null });
      render();
    };
    all("[data-bag]", (b) => { b.onclick = () => { const k = b.dataset.bag; sheet = { kind: "item", key: k }; seenSet().add(k); saveSeen(); render(); sfx("tap", { vol: 0.4 }); }; });
    all("[data-sacf]", (b) => { b.onclick = () => { sacFilter = b.dataset.sacf; dragMode = ""; render(); }; });
    all("[data-sacr]", (b) => { b.onclick = () => { sacRar = b.dataset.sacr; render(); }; });
    if (dragMode && dragMode !== "heroes" && tab === "sac") enableDrag($("#gm-ilist"), dragMode, sacList().map((x) => x.it.id));
    const sva = $("#gm-seenall"); if (sva) sva.onclick = () => { bagItems().forEach((x) => seenSet().add(x.key)); saveSeen(); render(); };
    const beq = $("#gm-bequip"); if (beq) beq.onchange = () => {
      const x = sheet && bagItems().find((y) => y.key === sheet.key); if (!x || !beq.value) return;
      sfx("equip");
      if (x.t === "w") send("equip", { unitId: beq.value, weaponId: x.it.id });
      else send("equipArmor", { unitId: beq.value, slot: x.it.slot, id: x.it.id });
    };
    const jo = $("#gm-jopen"); if (jo) jo.onclick = () => { journalOpen = !journalOpen; render(); };
    const mpb = $("#gm-maps"); if (mpb) mpb.onclick = () => { mapsOpen = !mapsOpen; render(); };
    all("[data-logtab]", (b) => { b.onclick = () => { logTab = b.dataset.logtab; render(); }; });
    const ma = $("#gm-mapagain"); if (ma) ma.onclick = () => { const L = V.dungeon.maps.last; mapTier = L.tier; mapMods.clear(); L.mods.forEach((m) => mapMods.add(m)); send("mapStart", { tier: L.tier, mods: L.mods }); };
    all("[data-scrap]", (b) => { b.onclick = () => { if (b.dataset.armed) send("scrap", { id: b.dataset.scrap }); else { b.dataset.armed = "1"; b.textContent = "Sûr ?"; } }; });
    all("[data-pull]", (b) => { b.onclick = () => { pullResult = null; send("pull", { count: Number(b.dataset.pull) }); }; });
  }

  // ---------- live updates: taps every 400 ms, sync every 5 s, smooth HP bar ----------
  setInterval(() => {
    if (pendingTaps > 0) { const n = Math.min(10, pendingTaps); pendingTaps -= n; send("tap", { n }); }
  }, 400);
  const unseen = () => document.hidden || !!(window.SIDE && window.SIDE.mode === "hidden");
  setInterval(() => { if (!unseen()) send("sync"); }, 5000);
  window.addEventListener("gn:side-mode", () => { if (!unseen()) send("sync"); });
  setInterval(() => { // the smith's hammer while a weapon is being made
    if (!V || tab !== "forge" || !V.forge || V.forge.left - (Date.now() - lastAt) <= 0 || document.hidden) return;
    if (!document.querySelector(".gm-scene:not(.idle)")) return;
    sfx("forge", { vol: 0.35 });
  }, 1100);
  setInterval(() => { // forge countdown
    if (!V || !V.forge || tab !== "forge") return;
    const left = Math.max(0, V.forge.left - (Date.now() - lastAt));
    const b = document.getElementById("gm-fbar"), t = document.getElementById("gm-fleft");
    if (b) b.style.width = Math.round((1 - left / V.forge.total) * 100) + "%";
    if (t) t.textContent = Math.ceil(left / 1000) + " s";
    if (left <= 0) send("sync");
  }, 1000);

  // the rules (same file as the server) — then draw
  const s = document.createElement("script");
  s.src = "/games/gachamax/lib/rules.js";
  s.onload = () => { R = window.GMRules; render(); };
  document.body.appendChild(s);
  // version + patch notes
  const nws = document.createElement("script");
  nws.src = "/games/gachamax/data/changelog.js";
  nws.onload = () => render();
  document.body.appendChild(nws);
  // sounds (shared with the arena)
  const sfs = document.createElement("script");
  sfs.src = "/games/gachamax/lib/sfx.js";
  sfs.onload = () => { soundState(); render(); };
  document.body.appendChild(sfs);
  // visual effects (shared with the arena)
  const fxs = document.createElement("script");
  fxs.src = "/games/gachamax/lib/fx.js";
  document.body.appendChild(fxs);
  // pixelfx effects (lib/pixelfx.bundle.js, MIT, by Patch) + our layer that plays them (lib/pfx.js)
  const pxb = document.createElement("script");
  pxb.src = "/games/gachamax/lib/pixelfx.bundle.js";
  pxb.onload = () => { const pl = document.createElement("script"); pl.src = "/games/gachamax/lib/pfx.js"; document.body.appendChild(pl); };
  document.body.appendChild(pxb);
  // animated tutorials (client/tuto.js)
  const tus = document.createElement("script");
  tus.src = "/games/gachamax/client/tuto.js";
  tus.onload = () => { if (V) render(); };
  document.body.appendChild(tus);
  // animated sprites (shared with the arena)
  const sp = document.createElement("script");
  sp.src = "/games/gachamax/lib/sprite.js";
  sp.onload = () => { if (V) render(); };
  document.body.appendChild(sp);
})();
