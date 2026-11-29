// tuto.js -- Gacha MAX: animated tutorials (game-specific, games/gachamax/).
// Same idea as Kietkoutsa's "Ponder" player (games/kietkoutsa/client/common.js):
// one small animated scene per step, a clickable timeline, auto-advance, replay.
//
//   GMTuto.show("donjon", ui)   ui = the game's picture function (file -> URL)
//   GMTuto.topics()             [{ id, title }]
//   GMTuto.firstTime(id, ui)    shows the tutorial once per browser (localStorage "gm_tuto")
(function () {
  if (window.GMTuto) return;
  let UI = (f) => "/games/gachamax/ui/" + f;
  let SPR = (f) => "/games/gachamax/sprites/" + f;
  const im = (f, cls, style) => `<img class="gt-im ${cls || ""}" src="${UI(f)}" alt="" style="${style || ""}" onerror="this.style.visibility='hidden'">`;
  // a hero: its chibi (sprites/), a coloured block if the picture is missing
  const hero = (c, i, x, y) => `<div class="gt-hero" style="--i:${i};left:${x}%;top:${y}%;--c:${c}"><img src="${SPR("chibi-g30" + (i + 1) + ".png")}" alt="" onerror="this.remove()"></div>`;
  const pop = (txt, x, y, d, c) => `<div class="gt-pop" style="left:${x}%;top:${y}%;animation-delay:${d}s;color:${c || "#ffe14a"}">${txt}</div>`;
  const card = (title, lines, x, y, d) => `<div class="gt-card" style="left:${x}%;top:${y}%;animation-delay:${d || 0}s"><b>${title}</b>${lines.map((l) => `<div>${l}</div>`).join("")}</div>`;
  const bar = (label, x, y, w, d, c) => `<div class="gt-bar" style="left:${x}%;top:${y}%;width:${w}%"><span>${label}</span><i style="animation-delay:${d || 0}s;background:${c || "#ffc94a"}"></i></div>`;
  const btn = (txt, x, y, d) => `<div class="gt-btn" style="left:${x}%;top:${y}%;animation-delay:${d || 0}s">${txt}</div>`;
  const tap = (x, y, d) => `<div class="gt-tap" style="left:${x}%;top:${y}%;animation-delay:${d || 0}s"></div>`;
  const node = (cls, x, y, d) => `<div class="gt-node ${cls}" style="left:${x}%;top:${y}%;animation-delay:${d || 0}s"></div>`;
  const line = (x1, y1, x2, y2, d) => { const dx = x2 - x1, dy = (y2 - y1) * 0.55, len = Math.hypot(dx, dy), a = Math.atan2(dy, dx) * 180 / Math.PI;
    return `<div class="gt-line" style="left:${x1}%;top:${y1}%;width:${len}%;transform:rotate(${a}deg);animation-delay:${d || 0}s"></div>`; };
  const fly = (f, x0, y0, x1, y1, d) => `<div class="gt-fly" style="--x0:${x0}%;--y0:${y0}%;--x1:${x1}%;--y1:${y1}%;animation-delay:${d || 0}s">${im(f)}</div>`;

  const TOPICS = {
    donjon: { title: "Le donjon", steps: () => [
      { t: "Ton équipe se bat <b>toute seule</b>, même quand le jeu est fermé (jusqu'à 12 h). Tu reviens, tu ramasses.",
        h: hero("#4fa8ff", 0, 12, 40) + hero("#ff7a2f", 1, 22, 55) + hero("#6fe0a0", 2, 12, 70) + im("boss-liche.png", "gt-foe", "left:70%;top:35%") + pop("-24", 72, 30, 0.6) + pop("-31", 74, 28, 1.4) + pop("CRIT -88", 70, 24, 2.2, "#ff6b6b") },
      { t: "Chaque étage = 3 groupes de monstres. Tous les <b>10 étages</b>, un <b>gardien</b> : regarde ses <b>points faibles</b> avant !",
        h: im("boss-liche.png", "gt-big", "left:38%;top:12%") + card("Faible :", [im("el-sacre.png", "gt-ico") + " Sacré", im("el-feu.png", "gt-ico") + " Feu"], 64, 20, 0.8) + card("Résiste :", [im("el-ombre.png", "gt-ico") + " Ombre"], 6, 30, 1.4) },
      { t: "Bloqué au gardien ? Ton équipe <b>s'entraîne</b> sur les étages d'avant (or, expérience), puis réessaie toute seule.",
        h: bar("Expérience", 10, 25, 80, 0.3, "#6fe0a0") + bar("Or", 10, 50, 80, 0.6) + pop("Niveau 23 !", 40, 72, 2.4, "#6fe0a0") },
      { t: "Touche <b>Charger</b> pour remplir la jauge d'<b>Ultime</b> : toute l'équipe lance sa compétence d'un coup (×1,5).",
        h: btn("⚔️ Charger", 30, 55, 0) + tap(45, 62, 0.4) + tap(45, 62, 1.0) + tap(45, 62, 1.6) + bar("Ultime", 20, 25, 60, 0.4, "#ff8ad8") + pop("ULTIME !", 38, 10, 2.8, "#ff8ad8") },
      { t: "Dès l'étage 30 : les <b>cartes</b>. 9 groupes + un coffre : Orbes, armes, armures, joyaux, parchemins. Plus c'est dur, plus c'est riche.",
        h: im("ench-core.png", "gt-chest", "left:42%;top:30%") + fly("jewel.png", 45, 35, 10, 10, 0.6) + fly("arm-casque.png", 45, 35, 80, 10, 0.9) + fly("ench-scroll.png", 45, 35, 12, 75, 1.2) + fly("comp-cristal.png", 45, 35, 80, 72, 1.5) },
    ] },
    equipe: { title: "Héros et arbre d'éveil", steps: () => [
      { t: "1 <b>point d'arbre</b> par niveau, +5 par éveil. Une <b>★</b> sur l'onglet Équipe = des points à dépenser !",
        h: card("Diddy · Niv. 24", ["Arbre d'éveil (3 pt) ★"], 30, 25, 0) + pop("+1 point", 42, 15, 1, "#ffc94a") },
      { t: "Touche un nœud : le <b>chemin</b> s'allume. « Prendre » dépense un point par nœud du chemin.",
        h: node("start", 10, 45) + line(14, 48, 34, 38, 0.3) + node("small", 34, 35, 0.3) + line(38, 38, 58, 48, 0.6) + node("small", 58, 45, 0.6) + line(62, 48, 80, 38, 0.9) + node("notable", 80, 33, 0.9) + btn("Prendre (3 points)", 30, 75, 1.4) },
      { t: "Les nœuds <b>cerclés</b> donnent <b>+5 dans la stat de ton choix</b> (+10 PV). Tu choisis au moment de les prendre.",
        h: node("small attr", 45, 30) + card("Choisis :", ["Force +5 · Vitesse +5", "Magie +5 · PV +10…"], 25, 55, 0.6) },
      { t: "Les gros nœuds portent des <b>passifs</b>. Au bord de l'arbre, les <b>nœuds clés</b> changent une règle… avec un défaut.",
        h: node("notable", 20, 35) + card("Hémorragie", ["le saignement se cumule"], 6, 60, 0.4) + node("key", 70, 30, 0.8) + card("Vitesse pure", ["Défense = 0", "+1 % dégâts / Vitesse"], 55, 60, 1.2) },
      { t: "Les emplacements <b>Joyau</b> de l'arbre accueillent des joyaux (coffres, gardiens) : 1 à 3 passifs de plus.",
        h: node("notable", 30, 40) + line(34, 43, 56, 43, 0.2) + im("jewel.png", "gt-ico2", "left:56%;top:34%") + fly("jewel.png", 85, 5, 58, 36, 0.8) },
      { t: "Au <b>niveau 30</b> : l'<b>Épreuve</b>. Ton héros seul doit battre un gardien ou tenir 20 tours. Il gagne alors son <b>Ascendance</b>.",
        h: hero("#4fa8ff", 0, 20, 45) + im("boss-golem.png", "gt-foe", "left:65%;top:30%") + pop("Épreuve réussie !", 25, 12, 2, "#ffc94a") },
    ] },
    build: { title: "Passifs et builds", steps: () => [
      { t: "Un passif dit <b>Quand</b> il se déclenche, <b>Si</b> une condition est vraie, <b>Alors</b> ce qu'il fait… et quelle <b>stat</b> le renforce.",
        h: card("Plaies ouvertes", ["QUAND : au coup", "SI : la cible saigne", "ALORS : +1 cumul", "ÉCHELLE : Force × 0,3"], 28, 10, 0) },
      { t: "Les passifs d'une même <b>famille</b> s'enchaînent. C'est ça, un build !",
        h: card("Critique", ["→ saignement"], 4, 30, 0) + card("Saignement ×3", ["→ +20 % dégâts"], 36, 30, 0.8) + card("Curée", ["→ explosion !"], 68, 30, 1.6) + pop("💥", 80, 10, 2.4, "#ff4d5e") },
      { t: "Les passifs viennent de 6 sources : l'arbre, l'arme, l'armure, les enchantements, les joyaux et l'Ascendance.",
        h: card("BUILD", ["Saignement ●●●○○", "Critique ●●○○○"], 36, 30, 1.6) + fly("tree-notable.png", 5, 5, 40, 35, 0) + fly("wb-katana.png", 85, 5, 50, 35, 0.3) + fly("arm-plastron.png", 5, 80, 40, 40, 0.6) + fly("ench-scroll.png", 85, 80, 50, 40, 0.9) + fly("jewel.png", 45, 90, 45, 40, 1.2) },
      { t: "Les <b>stats</b> comptent : une même stat pèse très différemment selon tes passifs (Défense → Force, Vitesse → coups en plus…).",
        h: bar("Défense", 10, 25, 50, 0, "#c9c9d6") + pop("→ +30 % en Force", 62, 24, 0.8, "#ff7a2f") + bar("Vitesse", 10, 55, 70, 0.4, "#7cf5ff") + pop("→ +2 coups", 62, 54, 1.4, "#7cf5ff") },
      { t: "Le <b>Mannequin</b> (fiche Build) teste ton héros : dégâts par tour et d'où ils viennent. Compare avant / après un changement.",
        h: bar("Saignement 41 %", 10, 20, 80, 0, "#ff4d5e") + bar("Explosions 25 %", 10, 40, 60, 0.4, "#ffc94a") + bar("Coups 18 %", 10, 60, 45, 0.8, "#e8e8f0") + pop("+35 % !", 70, 78, 1.8, "#6fe0a0") },
    ] },
    forge: { title: "La forge", steps: () => [
      { t: "Choisis un <b>type</b> et un <b>modèle</b> d'arme : chaque modèle donne sa propre <b>compétence</b>.",
        h: im("wb-katana.png", "gt-big", "left:20%;top:18%") + card("Katana", ["Iaijutsu : gros critique"], 55, 30, 0.5) },
      { t: "Le <b>métal</b> fait la puissance. Les <b>composants</b> (butin des monstres) ajoutent un élément, un passif sûr et une qualité minimum.",
        h: im("comp-os.png", "gt-ico2", "left:15%;top:25%") + im("comp-essence.png", "gt-ico2", "left:15%;top:55%") + line(25, 40, 55, 45, 0.3) + im("wb-katana.png", "gt-big", "left:55%;top:20%") + pop("Feu !", 70, 15, 1.2, "#ff7a2f") },
      { t: "La <b>qualité</b> est tirée au hasard (la Technique du meilleur forgeron aide). Épique : 1 passif, Légendaire : 2, Mythique : 3.",
        h: ["Commune", "Rare", "Épique", "Légendaire"].map((q, i) => `<div class="gt-q" style="top:${12 + i * 20}%;animation-delay:${i * 0.4}s;color:${["#b8b8c8", "#4fa8ff", "#b067ff", "#ffb43a"][i]}">${q}</div>`).join("") },
      { t: "Mode <b>Armures</b> : 4 emplacements (casque, plastron, gants, bottes) et 5 types, chacun avec ses familles de passifs.",
        h: im("arm-casque.png", "gt-ico2", "left:15%;top:20%") + im("arm-plastron.png", "gt-ico2", "left:38%;top:20%") + im("arm-gants.png", "gt-ico2", "left:60%;top:20%") + im("arm-bottes.png", "gt-ico2", "left:80%;top:20%") + card("Plaques", ["Épines, Berserk, Barrière"], 30, 60, 0.6) },
      { t: "Trop d'objets ? <b>🔒 Verrouille</b> ceux que tu gardes, puis « Recycler les communes » : ça rend du métal et des composants.",
        h: btn("🔒", 20, 30, 0) + btn("Recycler les communes (12)", 35, 60, 0.6) + pop("+ métal + composants", 40, 15, 1.4, "#6fe0a0") },
    ] },
    ench: { title: "L'Enchanteur", steps: () => [
      { t: "Chaque arme ou armure peut porter <b>3 enchantements</b>, en plus de ses passifs. Du palier <b>I</b> au <b>V</b>.",
        h: im("wb-katana.png", "gt-big", "left:12%;top:20%") + card("Enchantements", ["Hémorragie II", "Coups létaux IV", "— libre —"], 50, 20, 0.5) },
      { t: "Un <b>parchemin</b> d'une famille donne un enchantement au hasard de cette famille.",
        h: fly("ench-scroll.png", 10, 70, 40, 30, 0) + card("Saignement", ["→ Curée I"], 55, 30, 1.0) },
      { t: "<b>Orbe de chaos</b> : relance un enchantement. <b>Rune de scellé</b> : protège celui que tu veux garder.",
        h: im("ench-chaos.png", "gt-ico2 gt-spin", "left:20%;top:30%") + im("ench-seal.png", "gt-ico2", "left:65%;top:30%") + pop("relancé !", 15, 12, 1.2, "#b067ff") + pop("🔒 gardé", 62, 12, 1.6, "#ffc94a") },
      { t: "La <b>poussière</b> fait monter un palier. <b>Extraire</b> détruit l'objet mais rend un parchemin et de la poussière.",
        h: `<div class="gt-q" style="top:30%;animation-delay:0s">II</div><div class="gt-q" style="top:30%;left:55%;animation-delay:.8s;color:#ffb43a">III</div>` + pop("✨ ×2", 40, 20, 0.4) },
      { t: "<b>Transférer</b> : 1 enchantement (sûr, 2000 or) ou tous d'un coup (Noyau raffiné, 33 % de réussite). L'objet de départ est détruit.",
        h: im("wb-katana.png", "gt-ico2", "left:12%;top:30%") + fly("ench-scroll.png", 15, 35, 70, 35, 0.4) + im("arm-plastron.png", "gt-ico2", "left:70%;top:30%") + im("ench-core.png", "gt-ico2", "left:43%;top:65%") },
    ] },
    gacha: { title: "Le gacha", steps: () => [
      { t: "Les <b>Orbes</b> servent à invoquer des héros. Les cartes en donnent le plus.",
        h: btn("Invoquer ×1", 15, 40, 0) + btn("Invoquer ×10", 55, 40, 0.3) + tap(70, 48, 0.8) + pop("★★★★", 58, 15, 1.6, "#ffb43a") },
      { t: "Un doublon donne des <b>fragments</b>. Les fragments servent à l'<b>Éveil</b> : niveau max +5 et +5 points d'arbre.",
        h: card("Doublon", ["→ 10 fragments"], 10, 25, 0) + card("Éveil ★", ["Niveau max +5", "+5 points d'arbre"], 55, 25, 0.8) },
      { t: "Pendant les <b>événements</b>, un héros <b>Secret</b> peut tomber (gacha, forge, cartes difficiles…).",
        h: pop("SECRET !", 35, 35, 0.4, "#ff4fd8") },
    ] },
  };
  const ORDER = ["donjon", "equipe", "build", "forge", "ench", "gacha"];

  const CSS = `.gt-ov{position:fixed;inset:0;z-index:90;background:rgba(5,4,12,.82);display:flex;align-items:center;justify-content:center;padding:12px}
  .gt-box{width:min(560px,100%);max-height:96vh;overflow:auto;background:#171428;border:2px solid #ffc94a;border-radius:14px;padding:14px;color:#ece8ff;font:14px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}
  .gt-box h3{margin:0 0 8px;color:#ffc94a;font-family:"Press Start 2P",monospace;font-size:.85rem}
  .gt-tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}.gt-tabs button{font:inherit;font-size:.75rem;padding:4px 8px;border-radius:8px;border:1px solid #2f2a52;background:#1f1b36;color:#a49dc8;cursor:pointer}
  .gt-tabs button.on{background:#8a6bff;color:#fff;border-color:#8a6bff}
  .gt-text{min-height:3.2em}.gt-n{display:inline-block;background:#ffc94a;color:#2a1d00;font-weight:800;border-radius:6px;padding:0 6px;margin-right:4px}
  .gt-scene{position:relative;height:210px;overflow:hidden;border-radius:10px;border:1px solid #2f2a52;margin:8px 0;
    background-color:#120f22;background-image:radial-gradient(circle at 50% 40%,#241c4a,#0d0b17 75%);background-size:cover;background-position:center}
  .gt-time{display:flex;gap:4px;margin:8px 0}.gt-time button{flex:1;height:10px;padding:0;border:1px solid #2f2a52;border-radius:4px;background:#1f1b36;cursor:pointer}
  .gt-time button.done{background:#8a6bff}.gt-time button.on i{display:block;height:100%;background:#ffc94a;animation:gtFill 4.6s linear both;border-radius:3px}
  .gt-row{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}.gt-row button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid #2f2a52;background:#1f1b36;color:#ece8ff;cursor:pointer}
  .gt-row button.go{background:#ffc94a;color:#2a1d00;border-color:#ffc94a;font-weight:700}
  .gt-im{position:absolute;image-rendering:pixelated}.gt-foe{width:70px;height:70px;animation:gtPop .5s both}.gt-big{width:96px;height:96px;animation:gtPop .5s both}
  .gt-ico{position:static;width:16px;height:16px;vertical-align:-3px}.gt-ico2{width:44px;height:44px;animation:gtPop .4s both}.gt-chest{width:56px;height:56px;animation:gtPop .4s both}
  .gt-spin{animation:gtSpin 1.2s linear infinite}
  .gt-hero{position:absolute;width:44px;height:52px;border-radius:8px 8px 4px 4px;background:transparent;animation:gtPop .4s both,gtBob 1s ease-in-out infinite;animation-delay:calc(var(--i) * .15s)}
  .gt-hero img{width:100%;height:100%;object-fit:contain;image-rendering:pixelated;filter:drop-shadow(0 2px 0 #000)}
  .gt-pop{position:absolute;font-weight:800;font-size:1rem;text-shadow:0 2px 0 #000;opacity:0;animation:gtUp 1.4s ease-out both;white-space:nowrap}
  .gt-card{position:absolute;min-width:110px;background:#1f1b36;border:1px solid #8a6bff;border-radius:8px;padding:5px 8px;font-size:.75rem;opacity:0;animation:gtIn .5s both}
  .gt-card b{display:block;color:#ffc94a;margin-bottom:2px}
  .gt-bar{position:absolute;height:16px;background:#0d0b17;border:1px solid #2f2a52;border-radius:6px;overflow:hidden}
  .gt-bar span{position:absolute;left:6px;top:0;font-size:.68rem;line-height:16px;z-index:1;color:#fff;text-shadow:0 1px 0 #000}.gt-bar i{display:block;height:100%;animation:gtFill 1.6s ease-out both}
  .gt-btn{position:absolute;padding:8px 12px;border-radius:10px;background:#ffc94a;color:#2a1d00;font-weight:800;font-size:.8rem;animation:gtIn .4s both}
  .gt-tap{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border:3px solid #fff;border-radius:50%;opacity:0;animation:gtRing .6s ease-out both}
  .gt-node{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#3a3366;border:2px solid #8a84c0;animation:gtLit .4s both}
  .gt-node.start{background:#8a6bff}.gt-node.notable{width:30px;height:30px;margin:-15px 0 0 -15px;background:#ffc94a;border-color:#fff3b0}
  .gt-node.key{width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:6px;transform:rotate(45deg);background:#ff6b7a;border-color:#ffd0d6}
  .gt-node.attr{box-shadow:0 0 0 4px rgba(255,255,255,.5)}
  .gt-line{position:absolute;height:3px;background:#ffe14a;transform-origin:0 50%;opacity:0;animation:gtLine .4s both}
  .gt-fly{position:absolute;left:var(--x1);top:var(--y1);animation:gtFly 1s ease-in-out both}.gt-fly .gt-im{position:static;width:34px;height:34px}
  .gt-q{position:absolute;left:30%;font-family:"Press Start 2P",monospace;font-size:1rem;opacity:0;animation:gtIn .5s both}
  @keyframes gtPop{from{transform:scale(.3);opacity:0}to{transform:none;opacity:1}}
  @keyframes gtIn{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
  @keyframes gtUp{0%{opacity:0;transform:translateY(8px)}20%{opacity:1}100%{opacity:0;transform:translateY(-26px)}}
  @keyframes gtBob{50%{transform:translateY(-4px)}}
  @keyframes gtFill{from{width:0}to{width:100%}}
  @keyframes gtRing{from{transform:scale(.4);opacity:1}to{transform:scale(1.5);opacity:0}}
  @keyframes gtLit{from{background:#3a3366;transform:scale(.6)}to{transform:none}}
  @keyframes gtLine{from{opacity:0;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}
  @keyframes gtFly{from{left:var(--x0);top:var(--y0);opacity:0}30%{opacity:1}to{left:var(--x1);top:var(--y1);opacity:1}}
  @keyframes gtSpin{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion: reduce){.gt-box *{animation-duration:.01s !important;animation-delay:0s !important;animation-iteration-count:1 !important}}`;
  let styled = false;
  const STEP_MS = 4600;

  function show(id, ui, spr) {
    if (ui) UI = ui;
    if (spr) SPR = spr;
    if (!styled) { const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st); styled = true; }
    const old = document.querySelector(".gt-ov"); if (old) old.remove();
    const ov = document.createElement("div");
    ov.className = "gt-ov";
    ov.innerHTML = `<div class="gt-box" role="dialog" aria-modal="true"><h3></h3>
      <div class="gt-tabs">${ORDER.map((k) => `<button data-gt="${k}">${TOPICS[k].title}</button>`).join("")}</div>
      <p class="gt-text"></p><div class="gt-scene"></div><div class="gt-time"></div>
      <div class="gt-row"><button data-gtp>◀</button><button data-gta>⟲ Rejouer</button><button data-gtn>▶</button><button class="go" data-gtc>J'ai compris</button></div></div>`;
    const text = ov.querySelector(".gt-text"), scene = ov.querySelector(".gt-scene"), time = ov.querySelector(".gt-time"), h3 = ov.querySelector("h3");
    let steps = [], cur = 0, timer = null, curTopic = id;
    function step(i) {
      cur = Math.max(0, Math.min(steps.length - 1, i));
      text.innerHTML = `<span class="gt-n">${cur + 1}/${steps.length}</span> ${steps[cur].t}`;
      scene.innerHTML = steps[cur].h; // new elements = the CSS animations play again
      scene.style.backgroundImage = curTopic === "donjon" ? `linear-gradient(rgba(13,11,23,.45),rgba(13,11,23,.45)),url("${UI("dungeon-bg.png")}")` : curTopic === "forge" ? `linear-gradient(rgba(13,11,23,.5),rgba(13,11,23,.5)),url("${UI("forge-bg.png")}")` : "";
      time.querySelectorAll("button").forEach((b, k) => { b.className = k < cur ? "done" : k === cur ? "on" : ""; b.innerHTML = k === cur ? "<i></i>" : ""; });
      clearTimeout(timer);
      if (cur < steps.length - 1) timer = setTimeout(() => step(cur + 1), STEP_MS);
    }
    function topic(k) {
      const T = TOPICS[k] || TOPICS.donjon;
      steps = T.steps(); h3.textContent = "Tuto · " + T.title; curTopic = k;
      ov.querySelectorAll("[data-gt]").forEach((b) => b.classList.toggle("on", b.dataset.gt === k));
      time.innerHTML = steps.map((_, i) => `<button aria-label="Étape ${i + 1}"></button>`).join("");
      time.querySelectorAll("button").forEach((b, i) => { b.onclick = () => step(i); });
      seen(k);
      step(0);
    }
    ov.querySelectorAll("[data-gt]").forEach((b) => { b.onclick = () => topic(b.dataset.gt); });
    ov.querySelector("[data-gtp]").onclick = () => step(cur - 1);
    ov.querySelector("[data-gtn]").onclick = () => step(cur + 1);
    ov.querySelector("[data-gta]").onclick = () => step(0);
    const close = () => { clearTimeout(timer); ov.remove(); };
    ov.querySelector("[data-gtc]").onclick = close;
    ov.onclick = (e) => { if (e.target === ov) close(); };
    document.body.appendChild(ov);
    topic(id);
  }
  // seen topics, in this browser
  const KEY = "gm_tuto";
  const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch (e) { return new Set(); } };
  function seen(k) { try { const s = seenSet(); s.add(k); localStorage.setItem(KEY, JSON.stringify([...s])); } catch (e) {} }
  function firstTime(k, ui, spr) { if (!TOPICS[k] || seenSet().has(k) || document.querySelector(".gt-ov")) return false; show(k, ui, spr); return true; }
  window.GMTuto = { show, firstTime, topics: () => ORDER.map((k) => ({ id: k, title: TOPICS[k].title })) };
})();
