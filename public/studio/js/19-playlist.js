/* MAX Studio — 19-playlist.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : PLAYLIST
   ========================================================= */
let zoomPlaylist = window.innerWidth < 700 ? 36 : 44;   // largeur d'une mesure, en pixels
const HAUTEUR_LIGNE_PL = 30;

function changerMode(mode) {
  projet.mode = mode;
  uniteMorceau = 0;
  uniteLecture = 0;
  patternEnAttente = null;
  if (mode === "pattern") { const t = document.getElementById("pl-tete"); if (t) t.style.display = "none"; }
  construirePlaylist();
  construirePatterns();
}

function construirePlaylist() {
  document.getElementById("mode-pattern").classList.toggle("actif", projet.mode === "pattern");
  document.getElementById("mode-morceau").classList.toggle("actif", projet.mode === "morceau");
  document.getElementById("pl-pattern-choisi").textContent = patternActif().nom;

  const largeur = zoomPlaylist;
  const nbMesures = Math.max(32, finMorceau() / UNITES_PAR_MESURE + 8, projet.boucle.fin + 4);
  const boutonBoucle = document.getElementById("bouton-boucle");
  boutonBoucle.classList.toggle("actif", boucleActive());
  boutonBoucle.textContent = boucleActive() ? `BOUCLE ${projet.boucle.debut + 1}→${projet.boucle.fin}` : "BOUCLE";
  const regle = document.getElementById("pl-regle");
  regle.innerHTML = "";
  regle.style.width = (nbMesures * largeur) + "px";
  for (let m = 0; m < nbMesures; m++) {
    const d = document.createElement("div");
    d.style.width = largeur + "px";
    d.textContent = m + 1;
    d.dataset.mesure = m;
    if (m % 4 === 0) d.classList.add("fort");   // repère toutes les 4 mesures
    if (projet.boucle.fin > projet.boucle.debut && m >= projet.boucle.debut && m < projet.boucle.fin) d.classList.add(boucleActive() ? "dans-boucle" : "boucle-eteinte");
    if (m === debutBoucleEnCours) d.classList.add("dans-boucle");
    regle.appendChild(d);
  }

  const grille = document.getElementById("pl-grille");
  grille.innerHTML = "";
  grille.style.width = (nbMesures * largeur) + "px";
  grille.style.height = (NB_LIGNES_PLAYLIST * HAUTEUR_LIGNE_PL) + "px";
  grille.style.backgroundImage =
    `repeating-linear-gradient(90deg, #3a3a55 0 1px, transparent 1px ${largeur * 4}px),` +
    `repeating-linear-gradient(90deg, #1f1f2e 0 1px, transparent 1px ${largeur}px)`;
  for (let l = 0; l < NB_LIGNES_PLAYLIST; l++) {
    const ligne = document.createElement("div");
    ligne.className = "pl-ligne";
    ligne.style.top = (l * HAUTEUR_LIGNE_PL) + "px";
    ligne.style.height = HAUTEUR_LIGNE_PL + "px";
    grille.appendChild(ligne);
  }
  projet.arrangement.forEach(bloc => {
    const pattern = patternParId(bloc.patternId);
    if (!pattern) return;
    const div = document.createElement("div");
    div.className = "pl-bloc" + (glissePlaylist && glissePlaylist.bloc === bloc && glissePlaylist.bouge ? " deplace" : "");
    const position = glissePlaylist && glissePlaylist.bloc === bloc && glissePlaylist.bouge ? glissePlaylist.cible : bloc;
    div.style.left = (position.mesure * largeur + 1) + "px";
    div.style.top = (position.ligne * HAUTEUR_LIGNE_PL + 2) + "px";
    div.style.width = (mesuresDe(pattern) * largeur - 2) + "px";
    div.style.height = (HAUTEUR_LIGNE_PL - 4) + "px";
    div.style.setProperty("--couleur-bloc", couleurPattern(pattern.id));
    div.dataset.index = projet.arrangement.indexOf(bloc);
    div.title = `Pattern ${pattern.nom} · ${mesuresDe(pattern)} mesure(s)${pattern.triolets ? " · triolets" : ""}`;
    // Aperçu miniature du contenu du pattern (coups de batterie et notes)
    div.innerHTML = apercuPattern(pattern, mesuresDe(pattern) * largeur - 2, HAUTEUR_LIGNE_PL - 4);
    const nom = document.createElement("span");
    nom.className = "pl-bloc-nom";
    nom.textContent = pattern.nom;
    div.appendChild(nom);
    grille.appendChild(div);
  });
  construireEtiquettesLignes();
  // Zone de boucle dessinée sur la grille
  if (boucleActive()) {
    const zone = document.createElement("div");
    zone.className = "pl-zone-boucle";
    zone.style.left = (projet.boucle.debut * largeur) + "px";
    zone.style.width = ((projet.boucle.fin - projet.boucle.debut) * largeur) + "px";
    grille.appendChild(zone);
  }
  if (!projet.arrangement.length) {
    const vide = document.createElement("div");
    vide.className = "pl-vide";
    vide.textContent = `PLAYLIST VIDE · CLIQUE DANS LA GRILLE POUR POSER LE PATTERN ${patternActif().nom}`;
    grille.appendChild(vide);
  }
  const tete = document.createElement("div");
  tete.className = "pl-tete";
  tete.id = "pl-tete";
  grille.appendChild(tete);
}

/* Aperçu d'un pattern dans son bloc de playlist (petit dessin SVG) :
   - en haut, une ligne de petits traits par piste de batterie/sample (les coups) ;
   - en bas, les notes des synthés (plus haut = plus aigu). */
function apercuPattern(pattern, largeur, hauteur) {
  const unites = mesuresDe(pattern) * UNITES_PAR_MESURE;
  const xDe = pas => (pas * upsDe(pattern)) / unites * largeur;
  const largeurPas = Math.max(1.2, upsDe(pattern) / unites * largeur * 0.55);
  const repetitions = Math.max(1, Math.round(unites / unitesDe(pattern)));
  const decalage = r => r * unitesDe(pattern) / unites * largeur;
  let traits = "";

  const batteries = projet.pistes.filter(p => !estMelodique(p) && (pattern.grilles[p.id] || []).slice(0, pattern.longueur).some(v => v > 0)).slice(0, 4);
  const melodies = projet.pistes.filter(p => estMelodique(p) && notesDe(pattern, p).some(n => n.pas < pattern.longueur));
  const hBatterie = melodies.length ? hauteur * 0.42 : hauteur * 0.7;
  const hLigne = batteries.length ? (hBatterie - 6) / batteries.length : 0;

  for (let r = 0; r < repetitions; r++) {
    batteries.forEach((piste, i) => {
      const y = 4 + i * hLigne;
      (pattern.grilles[piste.id] || []).slice(0, pattern.longueur).forEach((force, pas) => {
        if (force > 0) traits += `<rect x="${(decalage(r) + xDe(pas)).toFixed(1)}" y="${(y + hLigne * (1 - force) * 0.4).toFixed(1)}" width="${largeurPas.toFixed(1)}" height="${Math.max(1.5, hLigne * (0.6 + 0.4 * force) - 1).toFixed(1)}"/>`;
      });
    });
    if (melodies.length) {
      const notes = melodies.flatMap(p => notesDe(pattern, p).filter(n => n.pas < pattern.longueur));
      const bas = Math.min(...notes.map(n => n.note)), haut = Math.max(...notes.map(n => n.note));
      const zoneHaut = hBatterie + 2, zoneH = hauteur - zoneHaut - 3;
      notes.forEach(n => {
        const y = zoneHaut + (haut === bas ? zoneH / 2 : (1 - (n.note - bas) / (haut - bas)) * (zoneH - 2));
        const l = Math.max(1.5, Math.min(n.duree, pattern.longueur - n.pas) * upsDe(pattern) / unites * largeur - 1);
        traits += `<rect x="${(decalage(r) + xDe(n.pas)).toFixed(1)}" y="${y.toFixed(1)}" width="${l.toFixed(1)}" height="2"/>`;
      });
    }
  }
  return `<svg class="pl-apercu" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}" aria-hidden="true">${traits}</svg>`;
}

// Noms des 8 lignes de la playlist (double-clic pour renommer)
function construireEtiquettesLignes() {
  const zone = document.getElementById("pl-etiquettes");
  zone.innerHTML = '<div class="pl-etiquette-haut"></div>';
  for (let l = 0; l < NB_LIGNES_PLAYLIST; l++) {
    const e = document.createElement("div");
    e.className = "pl-etiquette";
    e.style.height = HAUTEUR_LIGNE_PL + "px";
    e.textContent = (projet.lignes && projet.lignes[l]) || "LIGNE " + (l + 1);
    e.title = "Double-clic : renommer la ligne (ex : BATTERIE, BASSE…)";
    e.ondblclick = () => editerNom(e, (projet.lignes && projet.lignes[l]) || "", nom => {
      if (!projet.lignes) projet.lignes = [];
      projet.lignes[l] = nom.trim().slice(0, 14).toUpperCase();
      noterChangement(false);
      construirePlaylist();
    });
    zone.appendChild(e);
  }
}

// Les blocs en train de jouer s'illuminent
function eclairerBlocs(uM) {
  document.querySelectorAll(".pl-bloc").forEach(div => {
    const bloc = projet.arrangement[Number(div.dataset.index)];
    const pattern = bloc && patternParId(bloc.patternId);
    const dedans = pattern && uM >= bloc.mesure * UNITES_PAR_MESURE && uM < (bloc.mesure + mesuresDe(pattern)) * UNITES_PAR_MESURE;
    div.classList.toggle("joue", Boolean(dedans));
  });
}

/* Zone de boucle : on fait glisser sur la règle (les numéros de mesure).
   Au doigt : on touche la mesure de début, puis celle de fin. */
let debutBoucleEnCours = null;

function definirBoucle(a, b) {
  projet.boucle = { debut: Math.min(a, b), fin: Math.max(a, b) + 1, active: true };
  debutBoucleEnCours = null;
  uniteMorceau = projet.boucle.debut * UNITES_PAR_MESURE;
  if (projet.mode !== "morceau") changerMode("morceau");
  construirePlaylist();
  noterChangement(false);
  afficherMessage(`Boucle sur les mesures ${projet.boucle.debut + 1} à ${projet.boucle.fin} (lecture en mode MORCEAU).`, false, 3500);
}

function activerRegleBoucle() {
  const regle = document.getElementById("pl-regle");
  let depart = null;
  const mesureSous = e => {
    const rect = regle.getBoundingClientRect();
    return Math.max(0, Math.floor((e.clientX - rect.left) / zoomPlaylist));
  };
  regle.addEventListener("pointerdown", e => {
    depart = { mesure: mesureSous(e), x: e.clientX, souris: e.pointerType === "mouse" };
    if (depart.souris) regle.setPointerCapture(e.pointerId);
  });
  regle.addEventListener("pointerup", e => {
    if (!depart) return;
    const fin = mesureSous(e);
    const d = depart;
    depart = null;
    if (d.souris && fin !== d.mesure) { definirBoucle(d.mesure, fin); return; }   // glissé à la souris
    if (!d.souris && Math.abs(e.clientX - d.x) > 8) return;                       // défilement au doigt
    // Un clic / appui : début, puis fin
    if (debutBoucleEnCours === null) {
      debutBoucleEnCours = fin;
      construirePlaylist();
      afficherMessage(`Début de boucle : mesure ${fin + 1}. Touche maintenant la mesure de fin.`, false, 3500);
    } else definirBoucle(debutBoucleEnCours, fin);
  });
  regle.addEventListener("pointercancel", () => { depart = null; });
}

function basculerBoucle() {
  if (projet.boucle.fin <= projet.boucle.debut) {
    afficherMessage("Choisis d'abord la zone : fais glisser sur les numéros de mesure de la playlist (ou touche le début puis la fin).", false, 6000);
    return;
  }
  projet.boucle.active = !projet.boucle.active;
  construirePlaylist();
}

function blocSur(ligne, mesure) {
  return projet.arrangement.find(b => {
    const pat = patternParId(b.patternId);
    return pat && b.ligne === ligne && mesure >= b.mesure && mesure < b.mesure + mesuresDe(pat);
  });
}

// Pose un bloc ; ceux qu'il recouvrirait sur la même ligne sont retirés
function poserBloc(ligne, mesure, patternId, ignorer) {
  const pattern = patternParId(patternId);
  const longueur = mesuresDe(pattern);
  projet.arrangement = projet.arrangement.filter(b => {
    if (b === ignorer || b.ligne !== ligne) return true;
    const pat = patternParId(b.patternId);
    const finB = b.mesure + (pat ? mesuresDe(pat) : 1);
    return finB <= mesure || b.mesure >= mesure + longueur;
  });
  projet.arrangement.push({ ligne, mesure, patternId });
}

let glissePlaylist = null;

function activerPlaylist() {
  const grille = document.getElementById("pl-grille");
  grille.addEventListener("contextmenu", e => e.preventDefault());
  const position = e => {
    const rect = grille.getBoundingClientRect();
    return {
      mesure: Math.max(0, Math.floor((e.clientX - rect.left) / zoomPlaylist)),
      ligne: Math.floor((e.clientY - rect.top) / HAUTEUR_LIGNE_PL)
    };
  };

  grille.addEventListener("pointerdown", e => {
    const ici = position(e);
    if (ici.ligne < 0 || ici.ligne >= NB_LIGNES_PLAYLIST) return;
    const bloc = blocSur(ici.ligne, ici.mesure);
    if (e.pointerType === "mouse" && e.button === 2) {   // clic droit : retirer
      if (bloc) { projet.arrangement.splice(projet.arrangement.indexOf(bloc), 1); construirePlaylist(); noterChangement(false); }
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    glissePlaylist = { bloc, depart: ici, x: e.clientX, y: e.clientY, bouge: false, souris: e.pointerType === "mouse" };
    if (bloc && glissePlaylist.souris) grille.setPointerCapture(e.pointerId);
  });

  grille.addEventListener("pointermove", e => {
    const g = glissePlaylist;
    if (!g || !g.bloc || !g.souris) return;
    const ici = position(e);
    const cible = {
      mesure: Math.max(0, g.bloc.mesure + ici.mesure - g.depart.mesure),
      ligne: Math.min(NB_LIGNES_PLAYLIST - 1, Math.max(0, g.bloc.ligne + ici.ligne - g.depart.ligne))
    };
    if (cible.mesure !== g.bloc.mesure || cible.ligne !== g.bloc.ligne) g.bouge = true;
    if (g.bouge) { g.cible = cible; construirePlaylist(); }
  });

  grille.addEventListener("pointerup", e => {
    const g = glissePlaylist;
    glissePlaylist = null;
    if (!g) return;
    const ici = position(e);
    if (g.bouge && g.cible) {
      const copie = e.ctrlKey || e.altKey || e.metaKey;
      poserBloc(g.cible.ligne, g.cible.mesure, g.bloc.patternId, copie ? null : g.bloc);
      if (!copie) projet.arrangement.splice(projet.arrangement.indexOf(g.bloc), 1);
    } else {
      if (Math.abs(e.clientX - g.x) > 8 || Math.abs(e.clientY - g.y) > 8) { construirePlaylist(); return; }   // défilement
      if (ici.ligne < 0 || ici.ligne >= NB_LIGNES_PLAYLIST) return;
      const bloc = blocSur(ici.ligne, ici.mesure);
      if (bloc) projet.arrangement.splice(projet.arrangement.indexOf(bloc), 1);
      else poserBloc(ici.ligne, ici.mesure, patternActif().id, null);
    }
    construirePlaylist();
    noterChangement(false);
  });

  grille.addEventListener("pointercancel", () => { glissePlaylist = null; construirePlaylist(); });

  document.getElementById("pl-zoom-moins").addEventListener("click", () => { zoomPlaylist = Math.max(16, zoomPlaylist - 8); construirePlaylist(); });
  document.getElementById("pl-zoom-plus").addEventListener("click", () => { zoomPlaylist = Math.min(120, zoomPlaylist + 8); construirePlaylist(); });
}
