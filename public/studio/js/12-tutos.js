/* MAX Studio — 12-tutos.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : TUTOS
   1) Scènes « COMPRENDRE » : petites scènes en 3D, animées étape par
      étape avec un texte (inspirées du principe des tutos animés de
      certains jeux : on montre le mécanisme au lieu de l'expliquer).
   2) VISITE GUIDÉE : on éclaire les vrais boutons de l'interface, un par un.
   ========================================================= */
const U = 34;   // taille d'une "case" de scène, en pixels

/* ---------- Les sons des scènes (petits synthés à part) ---------- */
let sonsScene = null, sonScenesActif = true;
function jouerSonScene(nom, valeur = 1) {
  if (!audioPret || !sonScenesActif) return;
  if (!sonsScene) {
    const sortie = new Tone.Volume(-8).toDestination();
    sonsScene = {
      kick: new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 6, envelope: { decay: 0.3, sustain: 0 } }).connect(sortie),
      snare: new Tone.NoiseSynth({ envelope: { decay: 0.15, sustain: 0 } }).connect(new Tone.Filter(1500, "highpass").connect(sortie)),
      hat: new Tone.MetalSynth({ envelope: { decay: 0.05, release: 0.01 }, harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5, volume: -16 }).connect(sortie),
      note: new Tone.PolySynth(Tone.Synth, { oscillator: { type: "triangle" }, envelope: { attack: 0.005, decay: 0.3, sustain: 0.2, release: 0.3 }, volume: -6 }).connect(sortie)
    };
  }
  const t = Tone.now();
  sansPlanter(() => {
    if (nom === "kick") sonsScene.kick.triggerAttackRelease("C1", "8n", t, valeur);
    if (nom === "snare") sonsScene.snare.triggerAttackRelease("16n", t, valeur);
    if (nom === "hat") sonsScene.hat.triggerAttackRelease(300, "32n", t, valeur);
    if (nom === "note") sonsScene.note.triggerAttackRelease(enFrequence(valeur), "8n", t, 0.7);
  });
}

/* ---------- Le moteur de scène ---------- */
const scene = { def: null, etape: 0, objets: new Map(), minuteries: [], auto: true, minuterieAuto: null, angle: -32, etat: {} };

function plateau() { return document.getElementById("ponder-plateau"); }

// Outils donnés aux étapes. "instant" = on rejoue une étape passée sans animation.
function outilsScene(instant) {
  const o = {
    instant,
    // Un cube : x, y = position sur le plateau (en cases), z = hauteur de départ,
    // l, p, h = largeur, profondeur, hauteur ; c = couleur
    cube(id, { x, y, z = 0, l = 1, p = 1, h = 1, c = "#f5e400", classe = "", opacite = 1 }) {
      let el = scene.objets.get(id);
      const nouveau = !el;
      if (nouveau) {
        el = document.createElement("div");
        el.className = "cube";
        el.innerHTML = '<i class="f-dessus"></i><i class="f-s"></i><i class="f-n"></i><i class="f-e"></i><i class="f-o"></i>';
        plateau().appendChild(el);
        scene.objets.set(id, el);
      }
      el.className = "cube " + classe;
      el.style.setProperty("--c", c);
      el.style.opacity = opacite;
      const [L, P, H] = [l * U, p * U, h * U];
      el.style.width = L + "px"; el.style.height = P + "px";
      const f = el.children;
      f[0].style.cssText = `width:${L}px;height:${P}px;transform:translateZ(${H}px)`;
      f[1].style.cssText = `width:${L}px;height:${H}px;top:${P}px`;
      f[2].style.cssText = `width:${L}px;height:${H}px;top:0`;
      f[3].style.cssText = `width:${H}px;height:${P}px;left:${L}px`;
      f[4].style.cssText = `width:${H}px;height:${P}px;left:0`;
      const final = `translate3d(${x * U}px, ${y * U}px, ${z * U}px)`;
      if (nouveau && !instant) {
        // Arrivée : le cube tombe du ciel
        el.style.transition = "none";
        el.style.transform = `translate3d(${x * U}px, ${y * U}px, ${z * U + 160}px)`;
        el.style.opacity = 0;
        el.getBoundingClientRect();
        el.style.transition = "";
        el.style.opacity = opacite;
      }
      el.style.transform = final;
      return el;
    },
    // Texte qui flotte en faisant toujours face à la caméra
    etiquette(id, { x, y, z = 0.2, texte, c = "#d8d8e8", taille = 11 }) {
      let el = scene.objets.get(id);
      if (!el) {
        el = document.createElement("div");
        el.className = "etiquette-3d";
        plateau().appendChild(el);
        scene.objets.set(id, el);
      }
      el.textContent = texte;
      el.style.color = c;
      el.style.fontSize = taille + "px";
      el.style.setProperty("--pos", `translate3d(${x * U}px, ${y * U}px, ${z * U}px)`);
      return el;
    },
    enlever(id) {
      const el = scene.objets.get(id);
      if (!el) return;
      scene.objets.delete(id);
      if (instant) { el.remove(); return; }
      el.style.opacity = 0;
      setTimeout(() => el.remove(), 400);
    },
    // Fait briller un objet un court instant
    eclair(id, duree = 220) {
      const el = scene.objets.get(id);
      if (!el || instant) return;
      el.classList.add("eclair");
      setTimeout(() => el.classList.remove("eclair"), duree);
    },
    apres(ms, action) {
      if (instant) { action(); return; }
      scene.minuteries.push(setTimeout(action, ms));
    },
    boucle(ms, action) {
      if (instant) return;   // les animations qui tournent en rond ne sont pas rejouées
      scene.minuteries.push(setInterval(action, ms));
    },
    son: (nom, valeur) => { if (!instant) jouerSonScene(nom, valeur); },
    etat: scene.etat
  };
  return o;
}

// Sol en damier (la "plaque" sur laquelle tout se passe)
function preparerPlateau(colonnes, lignes) {
  const p = plateau();
  p.innerHTML = "";
  scene.objets.clear();
  p.style.width = colonnes * U + "px";
  p.style.height = lignes * U + "px";
  p.style.marginLeft = -colonnes * U / 2 + "px";
  p.style.marginTop = -lignes * U / 2 + "px";
  // Le plateau tient dans l'écran, même sur téléphone
  const zone = document.getElementById("ponder-scene");
  const echelle = Math.min(1.25, (zone.clientWidth * 0.95) / (Math.max(colonnes, lignes) * U * 1.15), (zone.clientHeight * 0.9) / (Math.max(colonnes, lignes) * U * 0.75));
  document.getElementById("ponder-camera").style.setProperty("--echelle", echelle.toFixed(2));
}

function arreterMinuteries() {
  scene.minuteries.forEach(m => { clearTimeout(m); clearInterval(m); });
  scene.minuteries = [];
  clearTimeout(scene.minuterieAuto);
}

function allerEtape(i) {
  const def = scene.def;
  scene.etape = Math.max(0, Math.min(def.etapes.length - 1, i));
  arreterMinuteries();
  // On repart de zéro, on rejoue les étapes passées sans animation, puis l'étape courante
  scene.etat = {};
  preparerPlateau(def.colonnes, def.lignes);
  plateau().classList.add("sans-transition");
  for (let k = 0; k < scene.etape; k++) def.etapes[k].action(outilsScene(true));
  plateau().getBoundingClientRect();
  plateau().classList.remove("sans-transition");
  def.etapes[scene.etape].action(outilsScene(false));

  // Texte de l'étape, qui s'écrit lettre par lettre
  const texte = def.etapes[scene.etape].texte;
  const boite = document.getElementById("ponder-texte");
  boite.textContent = "";
  boite.classList.remove("apparait");
  boite.getBoundingClientRect();
  boite.classList.add("apparait");
  let n = 0;
  const ecrire = setInterval(() => {
    n += 2;
    boite.textContent = texte.slice(0, n);
    if (n >= texte.length) clearInterval(ecrire);
  }, 18);
  scene.minuteries.push(ecrire);

  // Points de progression
  const points = document.getElementById("ponder-points");
  points.innerHTML = "";
  def.etapes.forEach((_, k) => {
    const b = document.createElement("button");
    b.className = "point" + (k === scene.etape ? " actif" : "") + (k < scene.etape ? " vu" : "");
    b.setAttribute("aria-label", "Étape " + (k + 1));
    b.onclick = () => allerEtape(k);
    points.appendChild(b);
  });
  document.getElementById("ponder-etape").textContent = `${scene.etape + 1} / ${def.etapes.length}`;
  if (scene.auto && scene.etape < def.etapes.length - 1) {
    scene.minuterieAuto = setTimeout(() => allerEtape(scene.etape + 1), def.etapes[scene.etape].duree || 7500);
  }
}

function ouvrirScene(cle) {
  const def = SCENES[cle];
  if (!def) return;
  fermerMenuTutos();
  scene.def = def;
  scene.auto = true;
  document.getElementById("ponder-titre").textContent = "COMPRENDRE · " + def.titre;
  document.getElementById("ponder-auto").classList.add("actif");
  document.getElementById("ponder").classList.add("visible");
  requestAnimationFrame(() => allerEtape(0));
  animerCamera();
}

function fermerScene() {
  arreterMinuteries();
  document.getElementById("ponder").classList.remove("visible");
  cancelAnimationFrame(scene.animation);
}

// La caméra se balance doucement ; on peut la tourner en glissant
function animerCamera() {
  const camera = document.getElementById("ponder-camera");
  const depart = performance.now();
  const tourner = t => {
    if (!document.getElementById("ponder").classList.contains("visible")) return;
    const balance = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : Math.sin((t - depart) / 2600) * 5;
    camera.style.setProperty("--angle", (scene.angle + balance).toFixed(2) + "deg");
    scene.animation = requestAnimationFrame(tourner);
  };
  scene.animation = requestAnimationFrame(tourner);
}

/* ---------- Les scènes ---------- */
const COUL = { kick: "#ff2a55", snare: "#f5e400", hat: "#00e5ff", basse: "#b066ff", note: "#ff4fd8", gris: "#2a2a3d", vert: "#39ff88", orange: "#ff8a00" };

// Lecture animée commune : une tête de lecture qui avance colonne par colonne
function lecture(o, { colonnes, lignes, vitesse = 170, auPassage }) {
  o.cube("tete", { x: 0, y: -0.2, l: 0.12, p: lignes + 0.4, h: 1.7, c: "#00e5ff", classe: "tete", opacite: 0.5 });
  let col = 0;
  o.boucle(vitesse, () => {
    o.cube("tete", { x: col + 0.44, y: -0.2, l: 0.12, p: lignes + 0.4, h: 1.7, c: "#00e5ff", classe: "tete", opacite: 0.5 });
    auPassage(col);
    col = (col + 1) % colonnes;
  });
}

const SCENES = {
  sequenceur: {
    titre: "LE SÉQUENCEUR", colonnes: 16, lignes: 3,
    etapes: [
      { texte: "Voici le séquenceur. Chaque ligne est un instrument, et une ligne de 16 cases = 1 mesure. On la lit de gauche à droite.",
        action: o => {
          ["KICK", "SNARE", "HI-HAT"].forEach((n, r) => o.etiquette("nom" + r, { x: -1.9, y: r + 0.35, texte: n }));
          for (let r = 0; r < 3; r++) for (let i = 0; i < 16; i++) o.cube(`case${r}-${i}`, { x: i + 0.06, y: r + 0.06, l: 0.88, p: 0.88, h: 0.1, c: i % 4 === 0 ? "#2f2f48" : "#22223a" });
          [0, 4, 8, 12].forEach((i, k) => o.etiquette("temps" + k, { x: i + 0.1, y: -0.6, z: 1.6, texte: "temps " + (k + 1), c: "#7a7a95", taille: 10 }));
        } },
      { texte: "Un clic sur une case l'allume : l'instrument jouera à cet instant précis. Ici, un kick sur chaque temps.",
        action: o => {
          o.etat.coups = [];
          [0, 4, 8, 12].forEach((i, k) => o.apres(k * 180, () => { o.cube(`k${i}`, { x: i + 0.1, y: 0.1, l: 0.8, p: 0.8, h: 1, c: COUL.kick }); o.son("kick"); }));
          [0, 4, 8, 12].forEach(i => o.etat.coups.push({ i, son: "kick", id: `k${i}` }));
        } },
      { texte: "Pendant la lecture, la tête de lecture avance d'une case à la fois. Chaque cube qu'elle touche fait son son.",
        action: o => lecture(o, { colonnes: 16, lignes: 3, auPassage: col => o.etat.coups.filter(c => c.i === col).forEach(c => { o.eclair(c.id); o.son(c.son, c.force || 1); }) }) },
      { texte: "Ajoute une snare sur les temps 2 et 4, et des hi-hats entre les deux… et ça devient un vrai rythme !",
        action: o => {
          [4, 12].forEach((i, k) => o.apres(k * 200, () => o.cube(`s${i}`, { x: i + 0.1, y: 1.1, l: 0.8, p: 0.8, h: 1, c: COUL.snare })));
          [0, 2, 4, 6, 8, 10, 12, 14].forEach((i, k) => o.apres(400 + k * 90, () => o.cube(`h${i}`, { x: i + 0.15, y: 2.15, l: 0.7, p: 0.7, h: 0.7, c: COUL.hat })));
          [4, 12].forEach(i => o.etat.coups.push({ i, son: "snare", id: `s${i}` }));
          [0, 2, 4, 6, 8, 10, 12, 14].forEach(i => o.etat.coups.push({ i, son: "hat", id: `h${i}` }));
          if (!o.instant) lecture(o, { colonnes: 16, lignes: 3, auPassage: col => o.etat.coups.filter(c => c.i === col).forEach(c => { o.eclair(c.id); o.son(c.son, c.force || 1); }) });
        } },
      { texte: "Clic droit (ou Maj+clic) sur une case = un coup plus doux : ici, un cube plus petit. Ces petites différences rendent le rythme vivant.",
        action: o => {
          [2, 6, 10, 14].forEach((i, k) => o.apres(k * 150, () => o.cube(`h${i}`, { x: i + 0.15, y: 2.15, l: 0.7, p: 0.7, h: 0.3, c: COUL.hat })));
          o.etat.coups.forEach(c => { if (c.son === "hat" && [2, 6, 10, 14].includes(c.i)) c.force = 0.4; });
          if (!o.instant) lecture(o, { colonnes: 16, lignes: 3, auPassage: col => o.etat.coups.filter(c => c.i === col).forEach(c => { o.eclair(c.id); o.son(c.son, c.force || 1); }) });
        } },
      { texte: "À toi ! Ferme cette scène, ouvre la fenêtre SÉQUENCEUR et allume tes premières cases. La barre d'espace lance la lecture.",
        action: o => { if (!o.instant) lecture(o, { colonnes: 16, lignes: 3, auPassage: col => o.etat.coups.filter(c => c.i === col).forEach(c => { o.eclair(c.id); o.son(c.son, c.force || 1); }) }); } }
    ]
  },

  playlist: {
    titre: "PATTERNS ET PLAYLIST", colonnes: 16, lignes: 3,
    etapes: [
      { texte: "Un PATTERN, c'est un petit bout de musique qui se répète, souvent 1 mesure. Voici le pattern A : la batterie.",
        action: o => {
          o.etiquette("lA", { x: -1.6, y: 0.35, texte: "LIGNE 1" });
          o.etiquette("lB", { x: -1.6, y: 1.35, texte: "LIGNE 2" });
          for (let m = 0; m < 4; m++) o.etiquette("m" + m, { x: m * 4 + 1.5, y: -0.9, texte: "mesure " + (m + 1), c: "#7a7a95", taille: 10 });
          o.cube("A0", { x: 0.1, y: 0.1, l: 3.8, p: 0.8, h: 0.6, c: COUL.snare });
          o.etiquette("tA0", { x: 1.7, y: 0.4, z: 1, texte: "A", c: "#05050a", taille: 14 });
        } },
      { texte: "La PLAYLIST, c'est la ligne du temps du morceau. On y pose le pattern autant de fois qu'on veut, mesure après mesure.",
        action: o => [1, 2, 3].forEach((m, k) => o.apres(k * 250, () => {
          o.cube("A" + m, { x: m * 4 + 0.1, y: 0.1, l: 3.8, p: 0.8, h: 0.6, c: COUL.snare });
          o.etiquette("tA" + m, { x: m * 4 + 1.7, y: 0.4, z: 1, texte: "A", c: "#05050a", taille: 14 });
        })) },
      { texte: "Un deuxième pattern, B (la basse), posé sur une autre ligne, joue EN MÊME TEMPS que A.",
        action: o => [1, 2].forEach((m, k) => o.apres(k * 250, () => {
          o.cube("B" + m, { x: m * 4 + 0.1, y: 1.1, l: 3.8, p: 0.8, h: 0.6, c: COUL.basse });
          o.etiquette("tB" + m, { x: m * 4 + 1.7, y: 1.4, z: 1, texte: "B", c: "#05050a", taille: 14 });
        })) },
      { texte: "En mode MORCEAU, la tête de lecture parcourt la playlist : chaque bloc s'illumine quand il joue.",
        action: o => lecture(o, { colonnes: 16, lignes: 2, vitesse: 150, auPassage: col => {
          const m = Math.floor(col / 4);
          if (col % 4 === 0) { o.eclair("A" + m, 600); o.son("kick"); if (m === 1 || m === 2) { o.eclair("B" + m, 600); o.son("note", 36); } }
          if (col % 4 === 2) o.son("hat", 0.6);
        } }) },
      { texte: "Astuce : fais glisser sur les numéros de mesure pour créer une BOUCLE. La lecture tourne alors seulement dans cette zone.",
        action: o => {
          o.cube("zone", { x: 4, y: -0.3, l: 8, p: 2.6, h: 0.02, c: "#00e5ff", opacite: 0.25 });
          if (o.instant) return;
          o.cube("tete", { x: 4, y: -0.2, l: 0.12, p: 2.4, h: 1.7, c: "#00e5ff", classe: "tete", opacite: 0.5 });
          let col = 4;
          o.boucle(150, () => {
            o.cube("tete", { x: col + 0.44, y: -0.2, l: 0.12, p: 2.4, h: 1.7, c: "#00e5ff", classe: "tete", opacite: 0.5 });
            if (col % 4 === 0) { o.eclair("A" + col / 4, 600); o.eclair("B" + col / 4, 600); o.son("kick"); o.son("note", 36); }
            col = col >= 11 ? 4 : col + 1;
          });
        } }
    ]
  },

  pianoroll: {
    titre: "LE PIANO ROLL", colonnes: 16, lignes: 8,
    etapes: [
      { texte: "Le piano roll sert aux mélodies. De gauche à droite : le temps. D'avant en arrière : la hauteur des notes (au fond = aigu).",
        action: o => {
          for (let r = 0; r < 8; r++) {
            const noire = [1, 3, 6].includes(r);
            o.cube("touche" + r, { x: -1.3, y: r + 0.05, l: 1.1, p: 0.9, h: noire ? 0.5 : 0.25, c: noire ? "#1b1b28" : "#cfcfe0" });
          }
          o.etiquette("aigu", { x: -1.6, y: -0.8, texte: "AIGU", c: "#7a7a95" });
          o.etiquette("grave", { x: -1.6, y: 8.3, texte: "GRAVE", c: "#7a7a95" });
        } },
      { texte: "Chaque note est une barre : plus elle est longue, plus la note dure. On la dessine d'un clic, on l'allonge en glissant.",
        action: o => {
          o.etat.notes = [[0, 6, 2], [2, 4, 2], [4, 3, 1], [5, 4, 1], [6, 2, 2], [8, 4, 3], [11, 5, 1], [12, 6, 4]];
          o.etat.notes.forEach(([x, y, d], k) => o.apres(k * 160, () => { o.cube("n" + k, { x: x + 0.05, y: y + 0.1, l: d - 0.1, p: 0.8, h: 0.5, c: COUL.note }); o.son("note", 72 - y * 2); }));
        } },
      { texte: "À la lecture, la tête joue chaque note quand elle passe dessus.",
        action: o => lecture(o, { colonnes: 16, lignes: 8, vitesse: 190, auPassage: col => o.etat.notes.forEach(([x, y], k) => { if (x === col) { o.eclair("n" + k, 300); o.son("note", 72 - y * 2); } }) }) },
      { texte: "Plusieurs notes empilées au même moment = un ACCORD. Avec l'arpégiateur (dans le mixeur), elles sont jouées l'une après l'autre.",
        action: o => {
          [[13, 1], [13, 3], [13, 5]].forEach(([x, y], k) => o.apres(k * 200, () => { o.cube("acc" + k, { x: x + 0.05, y: y + 0.1, l: 2.9, p: 0.8, h: 0.5, c: COUL.vert }); o.son("note", 72 - y * 2); }));
          if (o.instant) return;
          let k = 0;
          o.boucle(220, () => { o.eclair("acc" + (k % 3), 200); o.son("note", 72 - [1, 3, 5][k % 3] * 2); k++; });
        } }
    ]
  },

  mixeur: {
    titre: "LE MIXEUR", colonnes: 9, lignes: 4,
    etapes: [
      { texte: "Chaque piste arrive dans une TRANCHE du mixeur. La hauteur du fader = le volume de la piste.",
        action: o => {
          o.etat.pistes = [["KICK", COUL.kick, 2.2], ["SNARE", COUL.snare, 1.6], ["HI-HAT", COUL.hat, 1.1], ["BASSE", COUL.basse, 1.9]];
          o.etat.pistes.forEach(([n, c, h], k) => o.apres(k * 180, () => {
            o.cube("f" + k, { x: k * 1.5 + 0.2, y: 1.6, l: 0.9, p: 0.9, h, c });
            o.etiquette("nf" + k, { x: k * 1.5 + 0.1, y: 3, texte: n, taille: 10 });
          }));
        } },
      { texte: "Monte ou baisse un fader : la piste est plus ou moins forte par rapport aux autres. C'est ça, « mixer ».",
        action: o => {
          if (o.instant) return;
          let t = 0;
          o.boucle(500, () => {
            t++;
            o.cube("f1", { x: 1.7, y: 1.6, l: 0.9, p: 0.9, h: t % 2 ? 0.6 : 2.4, c: COUL.snare });
            o.son("snare", t % 2 ? 0.3 : 1);
          });
        } },
      { texte: "Tout se rejoint dans le MASTER : la sortie finale, celle que tu entends et que tu exportes.",
        action: o => {
          o.cube("master", { x: 7, y: 1.2, l: 1.4, p: 1.4, h: 2.6, c: "#e8f6ff" });
          o.etiquette("nm", { x: 7, y: 3, texte: "MASTER", taille: 11 });
          if (o.instant) return;
          let k = 0;
          o.boucle(420, () => {
            const id = "flux" + (k % 6), d = k % 4;
            o.cube(id, { x: d * 1.5 + 0.45, y: 1.85, z: 0.3, l: 0.4, p: 0.4, h: 0.4, c: o.etat.pistes[d][1] });
            setTimeout(() => o.cube(id, { x: 7.5, y: 1.7, z: 1.2, l: 0.4, p: 0.4, h: 0.4, c: o.etat.pistes[d][1] }), 40);
            o.eclair("master", 150);
            k++;
          });
        } },
      { texte: "La reverb et le delay sont PARTAGÉS : chaque piste en envoie plus ou moins dans un même effet. C'est plus léger pour l'ordinateur.",
        action: o => {
          o.cube("reverb", { x: 2, y: -0.2, z: 3, l: 4, p: 1, h: 0.8, c: COUL.hat, opacite: 0.35, classe: "nuage" });
          o.etiquette("nr", { x: 3.3, y: 0, z: 4.2, texte: "REVERB", c: COUL.hat });
        } },
      { texte: "Si le voyant CLIP s'allume en haut de l'écran, le son sature : baisse un peu le MASTER.",
        action: o => {
          if (o.instant) return;
          let rouge = false;
          o.boucle(700, () => { rouge = !rouge; o.cube("master", { x: 7, y: 1.2, l: 1.4, p: 1.4, h: rouge ? 3.4 : 2.2, c: rouge ? "#ff2a55" : "#e8f6ff" }); });
        } }
    ]
  },

  bibliotheque: {
    titre: "LA BIBLIOTHÈQUE", colonnes: 12, lignes: 5,
    etapes: [
      { texte: "Range tes packs de sons dans UN dossier de ton ordinateur. Chaque sous-dossier (ou fichier .zip) = un pack.",
        action: o => {
          o.cube("dossier", { x: 0, y: 0, l: 12, p: 2.6, h: 0.15, c: "#3a3a55" });
          o.etiquette("nd", { x: 0.2, y: -0.7, texte: "MON DOSSIER DE PACKS", c: "#7a7a95" });
          [["PACK TRAP", COUL.kick], ["LOFI.ZIP", COUL.basse], ["VOCALS", COUL.hat]].forEach(([n, c], k) => o.apres(k * 220, () => {
            o.cube("caisse" + k, { x: k * 4 + 0.8, y: 0.5, z: 0.15, l: 2.4, p: 1.6, h: 1, c });
            o.etiquette("nc" + k, { x: k * 4 + 0.9, y: 1.1, z: 1.4, texte: n, taille: 10 });
          }));
        } },
      { texte: "Relie ce dossier dans la fenêtre BIBLIOTHÈQUE : tous les sons apparaissent, rangés par pack.",
        action: o => {
          for (let k = 0; k < 3; k++) for (let s = 0; s < 3; s++) {
            o.apres((k * 3 + s) * 90, () => o.cube(`son${k}-${s}`, { x: k * 4 + 0.9 + s * 0.8, y: 0.8, z: 1.5, l: 0.6, p: 0.6, h: 0.6, c: ["#ff2a55", "#b066ff", "#00e5ff"][k] }));
          }
        } },
      { texte: "Clique sur ▶ pour écouter un son avant de le choisir. Le volume d'écoute est séparé de ton morceau.",
        action: o => {
          if (o.instant) return;
          let n = 0;
          o.boucle(600, () => { o.eclair("son0-" + (n % 3), 400); o.son(["kick", "snare", "hat"][n % 3]); n++; });
        } },
      { texte: "+ PISTE (ou double-clic) : le son file dans le séquenceur, prêt à être utilisé.",
        action: o => {
          for (let i = 0; i < 12; i++) o.cube("piste" + i, { x: i + 0.06, y: 3.8, l: 0.88, p: 0.88, h: 0.1, c: "#22223a" });
          o.etiquette("np", { x: 0.1, y: 4.9, texte: "NOUVELLE PISTE", c: "#7a7a95", taille: 10 });
          o.apres(300, () => o.cube("son0-0", { x: 0.15, y: 3.95, z: 0, l: 0.6, p: 0.6, h: 0.6, c: COUL.kick }));
          o.apres(900, () => [4, 8].forEach(i => o.cube("copie" + i, { x: i + 0.15, y: 3.95, l: 0.6, p: 0.6, h: 0.6, c: COUL.kick })));
        } },
      { texte: "Pense à la licence : si le pack en a une, le bouton LICENCE te dit ce que l'auteur autorise (citer son nom, ne pas revendre…).",
        action: o => { o.etiquette("lic", { x: 4.2, y: 2.4, z: 2.5, texte: "📄 LICENCE", c: "#f5e400", taille: 13 }); } }
    ]
  }
};

/* ---------- Menu des tutos ---------- */
const CLE_TUTO_VU = "max-studio-tuto-vu";

function ouvrirMenuTutos(premiereFois = false) {
  document.getElementById("tutos-bienvenue").style.display = premiereFois ? "" : "none";
  document.getElementById("menu-tutos").classList.add("visible");
}
function fermerMenuTutos() { document.getElementById("menu-tutos").classList.remove("visible"); }

// Le bouton « ? » de chaque fenêtre ouvre la scène qui l'explique
const SCENE_DE_FENETRE = { sequenceur: "sequenceur", playlist: "playlist", mixeur: "mixeur", bibliotheque: "bibliotheque", samples: "bibliotheque" };
function aideFenetre(id) {
  if (SCENE_DE_FENETRE[id]) ouvrirScene(SCENE_DE_FENETRE[id]);
  else basculerAide(true);
}

/* ---------- Visite guidée ---------- */
const VISITE = [
  { texte: "Bienvenue dans MAX Studio ! Cette visite (1 minute) te montre où tout se trouve. Tu pourras la relancer depuis le bouton TUTOS." },
  { cible: "#bouton-lecture", texte: "Lecture / pause (ou la barre d'espace). À côté : stop, et la position dans le morceau (mesure . temps)." },
  { cible: ".champ-bpm", texte: "Le tempo, en BPM : la vitesse du morceau. TAP : tape en rythme pour le trouver." },
  { cible: "#f-sequenceur .piste", fenetre: "sequenceur", texte: "Le séquenceur : une ligne par instrument, une case par moment. Clique sur une case pour l'allumer. La pastille de couleur change la couleur de la piste." },
  { cible: "#choix-ajout", fenetre: "sequenceur", texte: "Ajoute des pistes : synthés (pour les mélodies, au piano roll), batterie, ou sons déjà importés." },
  { cible: "#f-playlist .pl-temps", fenetre: "playlist", texte: "La playlist : pose tes patterns dans le temps pour construire un morceau. Double-clic sur LIGNE 1… pour la renommer." },
  { cible: "#f-mixeur .mixeur", fenetre: "mixeur", texte: "Le mixeur : le volume de chaque piste (les faders), le pan, l'égaliseur et les effets." },
  { cible: ".bouton-dock[data-fenetre=bibliotheque]", texte: "La bibliothèque : relie le dossier où tu ranges tes packs de sons, écoute-les, ajoute-les." },
  { cible: "#dock", texte: "Le dock ouvre et range les fenêtres. Glisse la barre de titre d'une fenêtre pour la déplacer, son coin pour la redimensionner." },
  { cible: "#bouton-tutos", texte: "Besoin d'aide ? TUTOS pour les scènes animées « Comprendre », le « ? » de chaque fenêtre, et F1 pour les raccourcis. À toi de jouer !" }
];
let etapeVisite = -1;

function lancerVisite() {
  fermerMenuTutos();
  etapeVisite = 0;
  document.getElementById("visite").classList.add("visible");
  afficherEtapeVisite();
}

function finirVisite() {
  etapeVisite = -1;
  document.getElementById("visite").classList.remove("visible");
}

function afficherEtapeVisite() {
  const etape = VISITE[etapeVisite];
  if (etape.fenetre && typeof mettreDevant === "function") mettreDevant(etape.fenetre);
  const anneau = document.getElementById("visite-anneau");
  const bulle = document.getElementById("visite-bulle");
  document.getElementById("visite-texte").textContent = etape.texte;
  document.getElementById("visite-compte").textContent = `${etapeVisite + 1} / ${VISITE.length}`;
  document.getElementById("visite-precedent").disabled = etapeVisite === 0;
  document.getElementById("visite-suivant").textContent = etapeVisite === VISITE.length - 1 ? "TERMINER" : "SUIVANT ▶";

  // On attend que la fenêtre soit au premier plan avant de mesurer
  requestAnimationFrame(() => {
    const el = etape.cible && document.querySelector(etape.cible);
    let r = el && el.getBoundingClientRect();
    // On limite le cadre à la partie visible (fenêtre qui défile, bord de l'écran)
    if (r) {
      const conteneur = el.closest(".fenetre-contenu");
      const limite = conteneur ? conteneur.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const left = Math.max(r.left, limite.left, 0), top = Math.max(r.top, limite.top, 0);
      const right = Math.min(r.right, limite.right, window.innerWidth), bottom = Math.min(r.bottom, limite.bottom, window.innerHeight);
      r = { left, top, width: right - left, height: bottom - top };
    }
    const visible = r && r.width > 0 && r.height > 0;
    if (!visible) {
      // Pas de cible : la bulle au centre, l'écran assombri
      anneau.style.cssText = `left:50%;top:45%;width:0;height:0`;
      bulle.style.left = Math.max(8, (window.innerWidth - bulle.offsetWidth) / 2) + "px";
      bulle.style.top = Math.max(8, window.innerHeight * 0.4) + "px";
      return;
    }
    const m = 6;
    const haut = Math.max(0, r.top - m), hauteur = Math.min(r.height + m * 2, window.innerHeight - haut - 4);
    anneau.style.cssText = `left:${r.left - m}px;top:${haut}px;width:${r.width + m * 2}px;height:${hauteur}px`;
    const l = bulle.offsetWidth, h = bulle.offsetHeight;
    let y = haut + hauteur + 12;
    if (y + h > window.innerHeight - 8) y = Math.max(8, haut - h - 12);
    if (y + h > window.innerHeight - 8) y = window.innerHeight - h - 8;   // cible très grande : bulle en bas
    bulle.style.left = Math.max(8, Math.min(window.innerWidth - l - 8, r.left + r.width / 2 - l / 2)) + "px";
    bulle.style.top = y + "px";
  });
}

function activerTutos() {
  relier("bouton-tutos", "click", () => ouvrirMenuTutos(false));
  relier("fermer-tutos", "click", fermerMenuTutos);
  relier("tuto-visite", "click", lancerVisite);
  document.querySelectorAll("[data-scene]").forEach(b => b.addEventListener("click", () => ouvrirScene(b.dataset.scene)));
  relier("ponder-fermer", "click", fermerScene);
  relier("ponder-precedent", "click", () => { scene.auto = false; document.getElementById("ponder-auto").classList.remove("actif"); allerEtape(scene.etape - 1); });
  relier("ponder-suivant", "click", () => { scene.auto = false; document.getElementById("ponder-auto").classList.remove("actif"); allerEtape(scene.etape + 1); });
  relier("ponder-rejouer", "click", () => allerEtape(scene.etape));
  relier("ponder-auto", "click", e => {
    scene.auto = !scene.auto;
    e.currentTarget.classList.toggle("actif", scene.auto);
    if (scene.auto) allerEtape(scene.etape);
    else clearTimeout(scene.minuterieAuto);
  });
  relier("ponder-son", "click", e => { sonScenesActif = !sonScenesActif; e.currentTarget.classList.toggle("actif", sonScenesActif); });
  relier("visite-suivant", "click", () => { if (etapeVisite >= VISITE.length - 1) finirVisite(); else { etapeVisite++; afficherEtapeVisite(); } });
  relier("visite-precedent", "click", () => { if (etapeVisite > 0) { etapeVisite--; afficherEtapeVisite(); } });
  relier("visite-passer", "click", finirVisite);
  window.addEventListener("resize", () => { if (etapeVisite >= 0) afficherEtapeVisite(); });

  // Tourner la scène en glissant (souris ou doigt)
  const zone = document.getElementById("ponder-scene");
  let glisse = null;
  zone.addEventListener("pointerdown", e => { glisse = { x: e.clientX, angle: scene.angle }; zone.setPointerCapture(e.pointerId); });
  zone.addEventListener("pointermove", e => { if (glisse) scene.angle = Math.max(-80, Math.min(10, glisse.angle + (e.clientX - glisse.x) * 0.25)); });
  zone.addEventListener("pointerup", () => { glisse = null; });
  zone.addEventListener("pointercancel", () => { glisse = null; });
}

// Clavier pendant une scène ou la visite (appelé avant les autres raccourcis)
function clavierTutos(e) {
  const ponder = document.getElementById("ponder").classList.contains("visible");
  if (ponder) {
    if (e.key === "Escape") fermerScene();
    else if (e.key === "ArrowRight") document.getElementById("ponder-suivant").click();
    else if (e.key === "ArrowLeft") document.getElementById("ponder-precedent").click();
    else if (e.code === "Space") document.getElementById("ponder-auto").click();
    else return false;
    e.preventDefault();
    return true;
  }
  if (etapeVisite >= 0) {
    if (e.key === "Escape") finirVisite();
    else if (e.key === "ArrowRight" || e.key === "Enter") document.getElementById("visite-suivant").click();
    else if (e.key === "ArrowLeft") document.getElementById("visite-precedent").click();
    else return true;   // pendant la visite, on bloque les autres raccourcis
    e.preventDefault();
    return true;
  }
  if (document.getElementById("menu-tutos").classList.contains("visible") && e.key === "Escape") { fermerMenuTutos(); return true; }
  return false;
}

// Première visite : on propose les tutos
function proposerTutosPremiereFois() {
  let dejaVu = false;
  try { dejaVu = Boolean(localStorage.getItem(CLE_TUTO_VU)); localStorage.setItem(CLE_TUTO_VU, "1"); } catch (e) { dejaVu = true; }
  if (!dejaVu) ouvrirMenuTutos(true);
}
