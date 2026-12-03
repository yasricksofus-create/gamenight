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
.arn-btn.ok{border-image-source:url("/games/gachamax/ui/btn-green.png");color:#fff}
.arn-btn.info{border-image-source:url("/games/gachamax/ui/btn-blue.png");color:#fff}
.arn-btn.danger{border-image-source:url("/games/gachamax/ui/btn-red.png");color:#fff}
.arn-btn.on{outline:none;filter:brightness(1.25)}
/* boss cards on the TV: a dark readable panel, not the small pixel button */
.arn .arn-btn.arn-bossc{border:2px solid #4a4370;border-image:none;border-radius:10px;background:#1b1830;padding:10px;color:#eeeaff;text-shadow:none;line-height:1.5}
.arn .arn-btn.arn-bossc.on{border-color:#ffd166;box-shadow:0 0 12px rgba(255,209,102,.45);filter:none;background:#2a2346}
.arn .arn-bossc .arn-mut{color:#b9b4d9}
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
  // ======================================================================
  // BATTLE VIEW, shared by the TV and the phones (each phone shows the whole fight, in landscape).
  //   const B = ARN.battle(el, { mySide, me, compact })   el = an empty box
  //   B.set(battle)                       draw the field (units, HP)
  //   B.push(events, battle)              animate the events of one action, then update
  //   B.aim(uids, onPick) / B.aim(null)   make these units tappable (choose a target)
  //   B.turn(uid)                         highlight the unit whose turn it is
  // My side (mySide) is drawn on the LEFT, facing right. Effects stay inside the field.
  // ======================================================================
  const ELC = { feu: "#ff7a2f", glace: "#7fe0ff", foudre: "#ffe14a", poison: "#8de04f", sacre: "#fff3b0", ombre: "#b06bff" };
  const STN = { burn: "🔥", poison: "☠", bleed: "🩸", freeze: "❄", chill: "🧊", shock: "⚡", curse: "☾", stun: "💫", taunt: "🛡", rage: "💢", mark: "◎", weak: "↓", brittle: "✦", slow: "🐌", fort: "🛡" };
  const HIT = { sword: "hit-sword", dagger: "hit-sword", lance: "hit-lance", axe: "hit-axe", bow: "hit-bow", tome: "hit-magic", staff: "hit-magic", dark: "hit-magic" };
  const cssId = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, "_");
  function battle(el, o) {
    o = o || {};
    const mySide = o.mySide == null ? 0 : o.mySide;
    let units = {}, B = null, queue = [], busy = false, aimCb = null, aimSet = null, turnUid = null;
    const size = o.compact ? 46 : 84, bossSize = o.compact ? 64 : 110;
    el.classList.add("arn-field-wrap");
    el.innerHTML = `<div class="arn-field ${o.compact ? "compact" : ""}"><div class="arn-sidebox l"></div><div class="arn-mid"><b class="arn-round">Tour 1</b><span class="arn-log"></span></div><div class="arn-sidebox r"></div></div>`;
    const field = el.querySelector(".arn-field"), log = el.querySelector(".arn-log"), roundEl = el.querySelector(".arn-round");
    const box = (uid) => el.querySelector("#bu-" + cssId(uid));
    const FX = (fn, ...a) => { if (window.GMFX) GMFX[fn](field, ...a); };
    // colour codes shared with Gacha MAX (one rarity scale for heroes and items)
    const RC = { commun: "#b9bdc9", rare: "#4fa8ff", epique: "#b067ff", leg: "#ffb43a", myth: "#ff4f6d", cel: "#7ff3ff", secret: "#ffffff" };
    function card(u) {
      const boss = !!u.boss, left = u.side === mySide;
      const pct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
      const rk = { rare: "rare", epique: "epique", legendaire: "leg", mythique: "myth", celeste: "cel", secret: "secret" }[u.rarity] || "commun";
      return `<button class="arn-bu ${u.alive ? "" : "ko"} ${boss ? "boss" : ""} ${left ? "mine" : "foe"}" id="bu-${cssId(u.uid)}" data-uid="${esc(u.uid)}" tabindex="-1" style="--rc:${RC[rk]}">
        <span class="arn-ufr" style="--rf:url('/games/gachamax/ui/rframe-${boss ? "myth" : rk}.png')">${art(u, boss ? bossSize : size, boss, { flip: left })}</span>
        <span class="arn-bi"><b>${esc(u.name)}</b><small class="arn-mut">${boss ? "Phase " + (u.boss.phase || 1) : esc(u.ownerName || u.className || "")}</small>
        <span class="arn-bar ${boss ? "boss" : ""}"><i style="width:${pct}%"></i></span><small class="arn-hp">${u.hp} / ${u.maxHp}</small><span class="arn-st">${(u.st || []).map((k) => STN[k] || "").join("")}</span></span></button>`;
    }
    function side(list, cls) {
      const front = list.filter((u) => u.row !== "back"), back = list.filter((u) => u.row === "back");
      // front row toward the middle of the screen
      const col = (arr) => `<div class="arn-col">${arr.map(card).join("")}</div>`;
      return cls === "l" ? (back.length ? col(back) : "") + col(front) : col(front) + (back.length ? col(back) : "");
    }
    function draw() {
      if (!B) return;
      const all = B.units;
      el.querySelector(".arn-sidebox.l").innerHTML = side(all.filter((u) => u.side === mySide), "l");
      el.querySelector(".arn-sidebox.r").innerHTML = side(all.filter((u) => u.side !== mySide), "r");
      roundEl.textContent = "Tour " + B.round;
      upgrade(el); paintAim(); paintTurn();
      el.querySelectorAll(".arn-bu").forEach((b) => { b.onclick = () => { if (aimCb && aimSet && aimSet.includes(b.dataset.uid)) aimCb(b.dataset.uid); }; });
    }
    function paintAim() { el.querySelectorAll(".arn-bu").forEach((b) => b.classList.toggle("aim", !!(aimSet && aimSet.includes(b.dataset.uid)))); field.classList.toggle("aiming", !!aimSet); }
    function paintTurn() { el.querySelectorAll(".arn-bu").forEach((b) => b.classList.toggle("turn", b.dataset.uid === turnUid)); }
    function refresh(uid) {
      const u = units[uid], b = box(uid); if (!u || !b) return;
      b.querySelector(".arn-bar>i").style.width = Math.max(0, Math.round((u.hp / u.maxHp) * 100)) + "%";
      b.querySelector(".arn-hp").textContent = u.hp + " / " + u.maxHp;
      b.classList.toggle("ko", !u.alive);
    }
    const pop = (uid, text, color, big) => { const b = box(uid); if (!b) return; const p = document.createElement("span"); p.className = "arn-pop" + (big ? " crit" : ""); p.textContent = text; if (color) p.style.color = color; b.appendChild(p); setTimeout(() => p.remove(), 900); };
    const name = (uid) => (units[uid] ? units[uid].name : "?");
    function banner(text) { if (!text) return; const b = document.createElement("div"); b.className = "arn-fban"; b.textContent = text; field.appendChild(b); setTimeout(() => b.remove(), 1600); }
    function sound(e) {
      if (!window.GMSfx || o.mute) return;
      const p = (n, x) => GMSfx.play(n, x);
      if (e.t === "attack") { if (e.chain) return p("el-foudre", { vol: 0.6 }); if (e.thorns) return; if (!e.hit) return p("miss", { vol: 0.6 }); if (e.crit) p("crit", { vol: 0.9 });
        if (e.el && ELC[e.el]) return p("el-" + e.el, { vol: 0.8 }); const a = units[e.a] || {}; return p(a.boss || a.cls === "monster" ? "hit-monster" : HIT[a.weaponType] || "hit-sword", { vol: 0.8 }); }
      if (e.t === "heal" && !e.leech) return p("heal", { vol: 0.7 });
      if (e.t === "ko") return p((units[e.u] || {}).side === mySide ? "ko-hero" : "ko-monster");
      if (e.t === "skill") return p(e.sid ? "sk-" + e.sid : "skill", { vol: 0.85, fallback: "skill" });
      if (e.t === "combo") return p("combo");
      if (e.t === "phase") return p("boss-phase", { exact: true });
      if (e.t === "end") return p(e.winner === mySide ? "victory" : "defeat", { exact: true });
    }
    function step() {
      if (busy) return;
      const e = queue.shift();
      if (!e) { if (B) { B.units.forEach((u) => { const x = units[u.uid]; if (x) { x.hp = u.hp; x.alive = u.alive; x.st = u.st; } }); B.units.forEach((u) => { const b = box(u.uid); if (b) { b.querySelector(".arn-st").textContent = (u.st || []).map((k) => STN[k] || "").join(""); refresh(u.uid); } }); } return; }
      busy = true; let wait = 40;
      sound(e);
      if (e.t === "round") roundEl.textContent = "Tour " + e.n;
      else if (e.t === "attack") {
        const a = box(e.a), d = box(e.d);
        if (a) { a.classList.add("act"); setTimeout(() => a.classList.remove("act"), 260); play(a, "attack"); }
        if (units[e.d]) units[e.d].hp = e.hp;
        if (d && e.hit) { d.classList.add("hit"); setTimeout(() => d.classList.remove("hit"), 300); play(d, "hurt"); }
        pop(e.d, e.hit ? (e.crit ? "CRIT " : "") + "-" + e.dmg : "Raté", e.hit ? ELC[e.el] : "#a39fcc", e.crit);
        if (e.hit && e.dmg > 0) { if (e.chain) FX("bolt", a, d); else FX("hit", d, e.thorns ? "phys" : e.el, e.crit || e.weak > 1); if (e.crit) FX("shake", false); }
        refresh(e.d);
        log.textContent = `${name(e.a)} → ${name(e.d)}${e.hit ? " : " + e.dmg + (e.crit ? " (critique !)" : "") : " : raté"}`;
        wait = 140;
      } else if (e.t === "heal") { if (units[e.d]) units[e.d].hp = e.hp; play(box(e.a), "cast"); pop(e.d, "+" + e.amount, "#5fd36a"); refresh(e.d); FX("heal", box(e.d)); if (!e.leech) log.textContent = `${name(e.a)} soigne ${name(e.d)} (+${e.amount})`; wait = 110; }
      else if (e.t === "ko") { FX("ko", box(e.u)); if (units[e.u]) units[e.u].alive = false; play(box(e.u), "death"); refresh(e.u); log.textContent = `${name(e.u)} est K.O. !`; wait = 200; }
      else if (e.t === "skill") { FX("ring", box(e.a), "#ffe14a", 40, 3); play(box(e.a), "cast"); banner(e.name + " !"); log.textContent = `${name(e.a)} : ${e.name}`; wait = 260; }
      else if (e.t === "dot") { FX("dot", box(e.u), e.s); if (units[e.u]) units[e.u].hp = e.hp; pop(e.u, (STN[e.s] || "") + "-" + e.dmg, "#d6b0ff"); refresh(e.u); wait = 90; }
      else if (e.t === "status") { pop(e.u, STN[e.s] || e.s, "#d6b0ff"); }
      else if (e.t === "skip") { pop(e.u, e.s === "freeze" ? "Gelé !" : "Étourdi !", "#a39fcc"); log.textContent = `${name(e.u)} ne peut pas agir.`; wait = 120; }
      else if (e.t === "phase") { FX("flash", "#ff2040"); FX("shake", true); banner(e.text || "Phase " + e.phase); wait = 300; }
      else if (e.t === "special") { banner(e.text); wait = 220; }
      else if (e.t === "combo") { FX("ring", box(e.d), "#ff8ad8", 60, 4); FX("flash", "#ff8ad8"); banner("COMBO : " + e.name + " !"); wait = 250; }
      else if (e.t === "shield") { if (e.up) FX("ring", box(e.u), "#7fe0ff", 70, 4); else if (e.hp <= 0) FX("shake", true); }
      else if (e.t === "summon" && e.u) { units[e.u.uid] = Object.assign({ alive: true, st: [] }, e.u); if (B) { B.units.push(units[e.u.uid]); draw(); } }
      else if (e.t === "end") { banner(e.winner === mySide ? "Victoire !" : "Défaite…"); if (e.winner === mySide) FX("confetti"); }
      setTimeout(() => { busy = false; step(); }, o.fast ? 20 : wait);
    }
    return {
      set(b) { B = b; units = {}; b.units.forEach((u) => { units[u.uid] = Object.assign({}, u); }); draw(); },
      push(events, b) { if (!B) this.set(b); else { B = b; b.units.forEach((u) => { if (!units[u.uid]) { units[u.uid] = Object.assign({}, u); draw(); } }); } events.forEach((e) => queue.push(e)); step(); },
      aim(list, cb) { aimSet = list && list.length ? list.slice() : null; aimCb = cb || null; paintAim(); },
      turn(uid) { turnUid = uid || null; paintTurn(); },
      busy: () => busy || queue.length > 0,
      units: () => units,
    };
  }
  if (!document.getElementById("arn-css2")) {
    const st2 = document.createElement("style"); st2.id = "arn-css2";
    st2.textContent = `
.arn-field-wrap{position:relative}
.arn-field{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:240px;padding:8px;overflow:hidden;
  background:#0b0914 url("/games/gachamax/ui/dungeon-bg.png") center bottom/auto 100% repeat-x;image-rendering:pixelated;border:2px solid #000;box-shadow:0 0 0 2px #6b4a1f}
.arn-sidebox{display:flex;gap:6px;align-items:center;flex:1 1 0;min-width:0}
.arn-sidebox.l{justify-content:flex-start}.arn-sidebox.r{justify-content:flex-end}
.arn-col{display:grid;grid-template-rows:repeat(4,auto);grid-auto-flow:column;gap:5px;min-width:0;align-content:center}
.arn-mid{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:4px;max-width:28%;text-align:center}
.arn-round{color:#f3d58a;font-size:.65rem}
.arn-log{font-size:.5rem;color:#d8d4ff;min-height:2.4em;line-height:1.5}
.arn-bu{position:relative;display:flex;align-items:center;gap:6px;padding:4px 6px;background:rgba(10,8,20,.82);border:2px solid #2c2850;color:#eeeaff;text-align:left;cursor:default;font:inherit;min-width:0;max-width:240px;transition:transform .15s,opacity .4s,filter .4s}
.arn-bu.foe{flex-direction:row-reverse;text-align:right}
.arn-bu{border-color:color-mix(in srgb,var(--rc,#2c2850) 55%,#2c2850)}
.arn-ufr{position:relative;display:inline-flex;flex:0 0 auto;padding:3px;background:radial-gradient(circle,color-mix(in srgb,var(--rc,#888) 30%,#15122a) 0 40%,#15122a 75%)}
.arn-ufr:after{content:"";position:absolute;inset:0;background:var(--rf) center/100% 100% no-repeat;image-rendering:pixelated;pointer-events:none}
.arn-bu .arn-bi{display:flex;flex-direction:column;min-width:0;width:110px}
.arn-bu b{font-size:.55rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.arn-bu small{font-size:.45rem}
.arn-bu .arn-bar{width:100%}
.arn-bu .arn-st{font-size:.6rem;min-height:.9em}
.arn-bu.boss .arn-bi{width:160px}
.arn-bu.ko{opacity:.3;filter:grayscale(1)}
.arn-bu.act{transform:scale(1.06);border-color:#e0b04a}
.arn-bu.hit{animation:arnShake .3s}
.arn-bu.turn{border-color:#5fd36a;box-shadow:0 0 0 2px #1d5a2a,0 0 16px rgba(95,211,106,.55)}
.arn-field.aiming .arn-bu{opacity:.45}
.arn-field.aiming .arn-bu.turn{opacity:1}
.arn-field.aiming .arn-bu.aim{opacity:1;cursor:pointer;border-color:#ffd24a;box-shadow:0 0 0 2px #6b4a1f,0 0 14px rgba(255,210,74,.7);animation:arnAim 1s ease-in-out infinite}
@keyframes arnAim{50%{transform:translateY(-3px)}}
.arn-fban{position:absolute;left:50%;top:10%;transform:translateX(-50%);z-index:20;padding:6px 14px;background:#2a1030;border:2px solid #e0b04a;color:#fff;font-size:.7rem;white-space:nowrap;animation:arnBan 1.6s ease forwards;pointer-events:none}
.arn-field.compact .arn-bu .arn-bi{width:78px}
.arn-field.compact .arn-bu b{font-size:.45rem}
.arn-field.compact .arn-bu small{font-size:.38rem}
.arn-field.compact{min-height:0;height:100%}
.arn-field .gmfx-cut,.arn-field .gmfx-flash{position:absolute}`;
    document.head.appendChild(st2);
  }
  // ---------- turn controls (phone AND TV when the host plays) ----------
  //   const C = ARN.controls({ bar: () => el, field: () => B, me: () => Y, send })
  //   C.setAwait(battle.await) on every server update; C.sync() redraws; C.reset() leaves the fight.
  // When one of MY heroes must act: pick a skill (or the attack), then tap a glowing target.
  function controls(o) {
    let W = null;            // MY hero waiting for a choice (server "await")
    let pick = null;         // chosen action: null = attack, or a skill index
    let pendingTaps = 0;
    function setAwait(w) {
      const Y = o.me(), B = o.field(); if (!Y) return;
      const mine = w && w.owner === Y.me && !Y.auto;
      if (!mine) { W = null; if (B) { B.aim(null); B.turn(w ? w.uid : null); } syncBar(w || null); return; }
      if (!W || W.uid !== w.uid) pick = null; // a new turn: the attack is selected
      W = w;
      B.turn(w.uid);
      aimNow();
      syncBar(w);
      if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
    }
    // the units that can be tapped for the chosen action
    function aimNow() {
      const B = o.field();
      if (!W || !B) return;
      let list;
      if (pick == null) list = W.healer ? W.allies.concat(W.targets) : W.targets;
      else { const sk = W.skills.find((x) => x.i === pick); list = sk && sk.aim ? sk.targets : null; }
      B.aim(list, (uid) => act(uid));
    }
    function act(target) {
      const B = o.field();
      if (!W) return;
      o.send("act", { skill: pick, target: target || null });
      const was = W; W = null; B.aim(null); syncBar(was ? Object.assign({}, was, { sent: true }) : null);
    }
    let timerI = null;
    function syncBar(w) {
      const Y = o.me(), B = o.field(); if (!Y) return;
      const bar = o.bar(); if (!bar) return;
      if (w === undefined) w = (Y.battle && Y.battle.await) || null;
      clearInterval(timerI);
      const cheer = Y.mode === "raid" ? `<button class="arn-btn gold arn-cheer" id="arn-cheer" aria-label="Encourager">📣</button>` : "";
      const auto = Y.role === "fighter" ? `<button class="arn-btn ${Y.auto ? "info" : "alt"}" id="arn-auto">${Y.auto ? "Auto ✓" : "Auto"}</button>` : "";
      if (W) {
        const sel = pick == null ? null : W.skills.find((x) => x.i === pick);
        const help = sel ? (sel.aim ? "Touche une cible qui brille." : "Touche « Lancer ».") : W.healer ? "Touche un allié à soigner (ou un ennemi)." : "Touche une cible qui brille.";
        bar.innerHTML = `<div class="arn-pb-l"><b>À toi : ${esc(W.name)}</b> <span class="arn-mut" id="arn-timer"></span><br><small class="arn-mut">${esc(sel ? sel.text : help)}</small></div>
          <div class="arn-pb-a"><button class="arn-btn ${pick == null ? "gold" : "alt"}" data-act="atk">${W.healer ? "✚ Soin / Attaque" : "⚔ Attaque"}</button>
          ${W.skills.map((k) => `<button class="arn-btn ${pick === k.i ? "gold" : "alt"}" data-act="${k.i}" ${k.cd > 0 ? "disabled" : ""}>${k.icon ? `<img src="/games/gachamax/ui/${esc(k.icon)}" alt="" class="arn-ski">` : ""}${esc(k.name)}${k.cd > 0 ? ` <small>(${k.cd})</small>` : ""}</button>`).join("")}
          ${sel && !sel.aim ? `<button class="arn-btn ok" id="arn-cast">Lancer !</button>` : ""}${auto}</div>`;
        bar.querySelectorAll("[data-act]").forEach((b) => { b.onclick = () => { pick = b.dataset.act === "atk" ? null : +b.dataset.act; aimNow(); syncBar(W); }; });
        const c = bar.querySelector("#arn-cast"); if (c) c.onclick = () => act(null);
        const tEl = bar.querySelector("#arn-timer");
        const tick = () => { if (!W || !W.until || !tEl) return; tEl.textContent = Math.max(0, Math.ceil((W.until - Date.now()) / 1000)) + " s"; };
        tick(); timerI = setInterval(tick, 500);
      } else {
        const who = w && B && B.units()[w.uid];
        const line = !w ? `<span class="arn-mut">Le combat continue…</span>`
          : w.sent ? `<b>${esc(w.name)}</b> : c'est parti !`
          : `Au tour de <b>${esc(who ? who.name : "?")}</b>${who && who.ownerName ? ` <span class="arn-mut">(${esc(who.ownerName)})</span>` : ""}…`;
        bar.innerHTML = `<div class="arn-pb-l">${line}<br><small class="arn-mut">${Y.role === "fighter" ? (Y.auto ? "Auto : l'IA joue tes héros." : "Quand un de tes héros doit agir, ses compétences apparaissent ici.") : "Tu regardes le combat."}${Y.mode === "raid" ? ` Bonus du groupe : +${Math.round(((Y.battle && Y.battle.bonus && Y.battle.bonus[0]) || 0) * 100)} %` : ""}</small></div><div class="arn-pb-a">${cheer}${auto}</div>`;
      }
      const au = bar.querySelector("#arn-auto"); if (au) au.onclick = () => { Y.auto = !Y.auto; o.send("auto", { on: Y.auto }); if (Y.auto) { W = null; if (B) B.aim(null); } syncBar(); };
      const ch = bar.querySelector("#arn-cheer"); if (ch) ch.addEventListener("pointerdown", (e) => { e.preventDefault(); pendingTaps++; });
    }
    setInterval(() => { if (pendingTaps > 0) { const n = Math.min(10, pendingTaps); pendingTaps -= n; o.send("support", { n }); } }, 400);

    return { setAwait, sync: () => syncBar(), reset: () => { W = null; pick = null; clearInterval(timerI); } };
  }
  if (!document.getElementById("arn-ctlcss")) {
    const st = document.createElement("style"); st.id = "arn-ctlcss";
    st.textContent = `
#arn-pbar{flex:0 0 auto;display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 8px;background:#14121f;border-top:2px solid #6b4a1f;min-height:64px}
.arn-pb-l{min-width:0;flex:1 1 30%;font-size:.55rem;line-height:1.6}
.arn-pb-l small{font-size:.45rem}
.arn-pb-a{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;flex:2 1 60%}
.arn-pb-a .arn-btn{font-size:.5rem;min-height:30px;padding:0 6px;display:inline-flex;align-items:center;gap:4px}
.arn-ski{width:18px;height:18px;image-rendering:pixelated}
.arn-cheer{font-size:.9rem!important;min-width:56px;touch-action:manipulation}
`;
    document.head.appendChild(st);
  }
  return { esc, art, miss, family, upgrade, play, battle, controls };
})();
