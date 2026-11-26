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

/* Ce que le clic dans la grille pose : "" = le pattern sélectionné,
   sinon l'id d'une piste de sample (on pose alors un clip audio). */
let aPoser = "";
let clipChoisi = null;   // le clip audio sélectionné (barre d'options au-dessus de la grille)

function construireChoixAPoser() {
  const choix = document.getElementById("pl-a-poser");
  if (!choix) return;
  // Seulement les samples "normaux" : un sample en mode instrument se joue au piano roll
  const samples = projet.pistes.filter(p => p.type === "sample" && !p.melodique);
  if (aPoser && !samples.some(p => p.id === aPoser)) aPoser = "";
  choix.innerHTML = "";
  const opt = (valeur, texte) => { const o = document.createElement("option"); o.value = valeur; o.textContent = texte; choix.appendChild(o); };
  opt("", "PATTERN " + patternActif().nom);
  samples.forEach(p => opt(p.id, "♪ " + nomPiste(p)));
  choix.value = aPoser;
}

function construireBarreClip() {
  const barre = document.getElementById("pl-clip-barre");
  if (!barre) return;
  if (clipChoisi && !projet.arrangement.includes(clipChoisi)) clipChoisi = null;
  const piste = clipChoisi && pisteParId(clipChoisi.pisteId);
  barre.hidden = !piste;
  if (!piste) return;
  document.getElementById("pl-clip-nom").textContent = "♪ " + nomPiste(piste);
  document.querySelectorAll("[data-mode-clip]").forEach(b => b.classList.toggle("actif", b.dataset.modeClip === clipChoisi.mode));
  document.getElementById("pl-clip-longueur").textContent = clipChoisi.longueur + " MES.";
  const naturel = mesuresNaturelles(piste);
  document.getElementById("pl-clip-info").textContent = naturel ? `son : ${naturel.toFixed(2)} mesure(s) à ${projet.bpm} BPM` : "";
}

function construirePlaylist() {
  document.getElementById("mode-pattern").classList.toggle("actif", projet.mode === "pattern");
  document.getElementById("mode-morceau").classList.toggle("actif", projet.mode === "morceau");
  document.getElementById("pl-pattern-choisi").textContent = patternActif().nom;
  construireChoixAPoser();
  construireBarreClip();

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
    if (estClip(bloc)) { dessinerClip(grille, bloc, largeur); return; }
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
    const piste = aPoser && pisteParId(aPoser);
    vide.textContent = piste ? `PLAYLIST VIDE · CLIQUE DANS LA GRILLE POUR POSER LE SAMPLE ${nomPiste(piste)}`
      : `PLAYLIST VIDE · CLIQUE DANS LA GRILLE POUR POSER LE PATTERN ${patternActif().nom}`;
    grille.appendChild(vide);
  }
  const tete = document.createElement("div");
  tete.className = "pl-tete";
  tete.id = "pl-tete";
  grille.appendChild(tete);
}

/* Un clip audio dans la grille : sa forme d'onde, son nom, son mode,
   et une poignée sur le bord droit pour changer sa longueur. */
function dessinerClip(grille, bloc, largeur) {
  const piste = pisteParId(bloc.pisteId);
  if (!piste) return;
  const g = glissePlaylist;
  const deplace = g && g.bloc === bloc && g.bouge && !g.redim;
  const position = deplace ? g.cible : bloc;
  const div = document.createElement("div");
  div.className = "pl-bloc pl-clip" + (deplace ? " deplace" : "") + (bloc === clipChoisi ? " choisi" : "");
  const l = bloc.longueur * largeur - 2, h = HAUTEUR_LIGNE_PL - 4;
  div.style.left = (position.mesure * largeur + 1) + "px";
  div.style.top = (position.ligne * HAUTEUR_LIGNE_PL + 2) + "px";
  div.style.width = l + "px";
  div.style.height = h + "px";
  div.style.setProperty("--couleur-bloc", piste.couleur);
  div.dataset.index = projet.arrangement.indexOf(bloc);
  div.title = `Sample ${nomPiste(piste)} · ${bloc.longueur} mesure(s) · ${MODES_CLIP[bloc.mode].nom}\nClic : options · glisser : déplacer · bord droit : longueur · clic droit : retirer`;
  div.innerHTML = formeOndeClip(piste, bloc, l, h);
  const nom = document.createElement("span");
  nom.className = "pl-bloc-nom";
  nom.textContent = (bloc.mode === "boucle" ? "↻ " : bloc.mode === "tempo" ? "⇔ " : "♪ ") + nomPiste(piste);
  div.appendChild(nom);
  const poignee = document.createElement("div");
  poignee.className = "pl-poignee";
  div.appendChild(poignee);
  grille.appendChild(div);
}

// Forme d'onde (les "pics" du son), calculée une fois puis gardée en mémoire
const cachePics = new Map();
function picsSample(piste, n) {
  const buffer = bufferPour(piste);
  if (!buffer || !buffer.loaded) return [];
  const cle = [piste.sampleId, piste.inverse, piste.debut, piste.fin, n].join("|");
  if (cachePics.has(cle)) return cachePics.get(cle);
  const donnees = buffer.getChannelData(0);
  const debut = Math.floor(piste.debut * donnees.length), fin = Math.max(debut + 1, Math.floor(piste.fin * donnees.length));
  const pas = (fin - debut) / n, pics = [];
  for (let i = 0; i < n; i++) {
    let max = 0;
    const a = Math.floor(debut + i * pas), b = Math.floor(debut + (i + 1) * pas);
    for (let k = a; k < b; k += Math.max(1, Math.floor((b - a) / 64))) max = Math.max(max, Math.abs(donnees[k]));
    pics.push(max);
  }
  const plusFort = Math.max(0.01, ...pics);
  const resultat = pics.map(p => p / plusFort);
  if (cachePics.size > 200) cachePics.clear();
  cachePics.set(cle, resultat);
  return resultat;
}

function formeOndeClip(piste, bloc, largeur, hauteur) {
  const naturel = mesuresNaturelles(piste);
  if (!naturel) return "";
  // Largeur occupée par UN passage du son dans le bloc
  const unPassage = bloc.mode === "tempo" ? largeur : Math.max(4, naturel / bloc.longueur * largeur);
  const passages = bloc.mode === "boucle" ? Math.ceil(largeur / unPassage) : 1;
  const n = Math.max(8, Math.min(300, Math.round(unPassage / 2)));
  const pics = picsSample(piste, n);
  const milieu = hauteur / 2 + 3, demi = hauteur / 2 - 5;
  let traits = "";
  for (let r = 0; r < passages; r++) {
    pics.forEach((p, i) => {
      const x = r * unPassage + i * unPassage / n;
      if (x > largeur) return;
      const hp = Math.max(0.8, p * demi);
      traits += `<rect x="${x.toFixed(1)}" y="${(milieu - hp).toFixed(1)}" width="${Math.max(0.8, unPassage / n - 0.4).toFixed(1)}" height="${(hp * 2).toFixed(1)}"/>`;
    });
    if (r > 0) traits += `<rect class="pl-raccord" x="${(r * unPassage).toFixed(1)}" y="0" width="1" height="${hauteur}"/>`;
  }
  return `<svg class="pl-apercu" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}" aria-hidden="true">${traits}</svg>`;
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
    const m = bloc ? mesuresBloc(bloc) : 0;
    const dedans = m && uM >= bloc.mesure * UNITES_PAR_MESURE && uM < (bloc.mesure + m) * UNITES_PAR_MESURE;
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
    const m = mesuresBloc(b);
    return m && b.ligne === ligne && mesure >= b.mesure && mesure < b.mesure + m;
  });
}

// Retire les blocs qui recouvrent la zone [mesure, mesure + longueur[ sur une ligne
function libererZone(ligne, mesure, longueur, garder) {
  projet.arrangement = projet.arrangement.filter(b => {
    if (b === garder || b.ligne !== ligne) return true;
    const finB = b.mesure + (mesuresBloc(b) || 1);
    return finB <= mesure || b.mesure >= mesure + longueur;
  });
}

/* Pose un bloc à partir d'un "modèle" (un bloc existant, ou { patternId } / { pisteId, … }) ;
   ceux qu'il recouvrirait sur la même ligne sont retirés. */
function poserBloc(ligne, mesure, modele, ignorer) {
  libererZone(ligne, mesure, mesuresBloc(modele) || 1, ignorer);
  const bloc = estClip(modele)
    ? { ligne, mesure, pisteId: modele.pisteId, longueur: modele.longueur, mode: modele.mode || "une", id: nouvelId("clip") }
    : { ligne, mesure, patternId: modele.patternId };
  projet.arrangement.push(bloc);
  return bloc;
}

// Un nouveau clip prend la durée de son sample (arrondie à la mesure au-dessus)
function nouveauClip(piste) {
  const naturel = mesuresNaturelles(piste);
  return { pisteId: piste.id, longueur: Math.min(LONGUEUR_CLIP_MAX, Math.max(1, Math.ceil(naturel - 0.02))), mode: "une" };
}

function modeleAPoser() {
  const piste = aPoser && pisteParId(aPoser);
  return piste ? nouveauClip(piste) : { patternId: patternActif().id };
}

function changerModeClip(mode) {
  if (!clipChoisi || !MODES_CLIP[mode]) return;
  clipChoisi.mode = mode;
  // CALÉ TEMPO : on prend le nombre de mesures le plus proche, pour étirer le moins possible
  if (mode === "tempo") {
    const piste = pisteParId(clipChoisi.pisteId);
    const longueur = Math.max(1, Math.round(mesuresNaturelles(piste)));
    libererZone(clipChoisi.ligne, clipChoisi.mesure, longueur, clipChoisi);
    clipChoisi.longueur = longueur;
  }
  afficherMessage(MODES_CLIP[mode].aide, false, 6000);
  construirePlaylist();
  noterChangement(false);
}

function changerLongueurClip(longueur) {
  if (!clipChoisi) return;
  longueur = Math.max(1, Math.min(LONGUEUR_CLIP_MAX, Math.round(longueur)));
  libererZone(clipChoisi.ligne, clipChoisi.mesure, longueur, clipChoisi);
  clipChoisi.longueur = longueur;
  construirePlaylist();
  noterChangement(false);
}

/* ---------- Poser un son directement dans la playlist ----------
   Un sample "normal" (pas en mode instrument) peut être glissé sur la playlist :
   un fichier de l'ordinateur, une ligne de la BIBLIOTHÈQUE ou un résultat Freesound.
   Il devient une piste ET un clip audio, à l'endroit où on le lâche. */
const SEUIL_SON_LONG = 1.5;   // secondes : au-delà, c'est sans doute une boucle, une nappe, une voix…

// Après un import : un son long est proposé tout de suite dans POSER (pratique au doigt)
function proposerDansPlaylist(piste) {
  if (!piste || piste.melodique || dureeUtileSample(piste) < SEUIL_SON_LONG) return;
  aPoser = piste.id;
  construirePlaylist();
  afficherMessage(`Son long : « ${nomPiste(piste)} » est prêt à être posé. Clique dans la PLAYLIST pour le poser (menu POSER pour revenir aux patterns).`, false, 6000);
}

// La case de la playlist sous la souris (ou null si on n'est pas au-dessus)
function caseSousPointeur(x, y) {
  const grille = document.getElementById("pl-grille");
  const fenetre = document.getElementById("f-playlist");
  if (!grille || !fenetre || fenetre.hidden || getComputedStyle(fenetre).display === "none") return null;
  const sous = document.elementFromPoint(x, y);
  if (!sous || !grille.contains(sous)) return null;
  const rect = grille.getBoundingClientRect();
  const ligne = Math.floor((y - rect.top) / HAUTEUR_LIGNE_PL);
  if (ligne < 0 || ligne >= NB_LIGNES_PLAYLIST) return null;
  return { ligne, mesure: Math.max(0, Math.floor((x - rect.left) / zoomPlaylist)) };
}

// Petit rectangle qui montre où le son va tomber
function montrerFantome(place) {
  let f = document.getElementById("pl-fantome");
  if (!place) { if (f) f.remove(); return; }
  if (!f) {
    f = document.createElement("div");
    f.id = "pl-fantome";
    f.className = "pl-fantome";
    document.getElementById("pl-grille").appendChild(f);
  }
  f.style.left = (place.mesure * zoomPlaylist) + "px";
  f.style.top = (place.ligne * HAUTEUR_LIGNE_PL) + "px";
  f.style.width = (zoomPlaylist * 2) + "px";
  f.style.height = HAUTEUR_LIGNE_PL + "px";
  f.textContent = "+ CLIP";
}

// Pose le sample d'une piste comme clip, à une place donnée ; renvoie le clip
function poserClipA(piste, place) {
  if (!piste || !place) return null;
  if (piste.melodique) {
    afficherMessage(`« ${nomPiste(piste)} » est en mode instrument (sons différents selon la note) : il se joue dans le piano roll, pas comme clip.`, true, 6000);
    return null;
  }
  const clip = poserBloc(place.ligne, place.mesure, nouveauClip(piste), null);
  clipChoisi = clip;
  passerEnMorceauPourClip();
  construirePlaylist();
  noterChangement(false);
  return clip;
}

// Pose plusieurs pistes à la suite sur la même ligne
function poserClipsALaSuite(pistes, place) {
  let mesure = place.mesure;
  pistes.forEach(piste => {
    const clip = poserClipA(piste, { ligne: place.ligne, mesure });
    if (clip) mesure += clip.longueur;
  });
}

// Une ligne de la bibliothèque (ou de Freesound) qu'on peut glisser sur la playlist
const TYPE_GLISSE = "text/x-max-studio-son";
const sonsGlisses = new Map();
let compteurGlisse = 0;
function rendreGlissable(ligne, ajouter) {
  ligne.draggable = true;
  ligne.addEventListener("dragstart", e => {
    const cle = String(++compteurGlisse);
    sonsGlisses.set(cle, ajouter);
    e.dataTransfer.setData(TYPE_GLISSE, cle);
    e.dataTransfer.effectAllowed = "copy";
  });
}

async function deposerSonGlisse(cle, place) {
  const ajouter = sonsGlisses.get(cle);
  sonsGlisses.delete(cle);
  if (!ajouter) return;
  const piste = await ajouter();
  if (piste && place) poserClipA(piste, place);
}

// Pour entendre un clip, il faut être en mode MORCEAU
function passerEnMorceauPourClip() {
  if (projet.mode === "morceau") return;
  changerMode("morceau");
  afficherMessage("Lecture passée en mode MORCEAU : les clips audio ne jouent que dans le morceau.", false, 5000);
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
    // Poignée du bord droit d'un clip : on change sa longueur
    const redim = e.target.closest(".pl-poignee") ? projet.arrangement[Number(e.target.closest(".pl-bloc").dataset.index)] : null;
    glissePlaylist = { bloc: redim || bloc, redim: Boolean(redim), depart: ici, x: e.clientX, y: e.clientY, bouge: false, souris: e.pointerType === "mouse" };
    if ((bloc || redim) && (glissePlaylist.souris || redim)) grille.setPointerCapture(e.pointerId);
  });

  grille.addEventListener("pointermove", e => {
    const g = glissePlaylist;
    if (g && g.redim) {
      const rect = grille.getBoundingClientRect();
      const longueur = Math.max(1, Math.min(LONGUEUR_CLIP_MAX, Math.round((e.clientX - rect.left) / zoomPlaylist - g.bloc.mesure)));
      if (longueur !== g.bloc.longueur) { g.bloc.longueur = longueur; g.bouge = true; construirePlaylist(); }
      return;
    }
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
    if (g.redim) {
      if (!g.bouge) { clipChoisi = g.bloc; construirePlaylist(); return; }
      libererZone(g.bloc.ligne, g.bloc.mesure, g.bloc.longueur, g.bloc);
      clipChoisi = g.bloc;
    } else if (g.bouge && g.cible) {
      const copie = e.ctrlKey || e.altKey || e.metaKey;
      const nouveau = poserBloc(g.cible.ligne, g.cible.mesure, g.bloc, copie ? null : g.bloc);
      if (!copie) projet.arrangement.splice(projet.arrangement.indexOf(g.bloc), 1);
      if (estClip(nouveau)) clipChoisi = nouveau;
    } else {
      if (Math.abs(e.clientX - g.x) > 8 || Math.abs(e.clientY - g.y) > 8) { construirePlaylist(); return; }   // défilement
      if (ici.ligne < 0 || ici.ligne >= NB_LIGNES_PLAYLIST) return;
      const bloc = blocSur(ici.ligne, ici.mesure);
      if (bloc && estClip(bloc)) {
        // Clic sur un clip : on le sélectionne (ses options s'affichent au-dessus)
        clipChoisi = clipChoisi === bloc ? null : bloc;
        construirePlaylist();
        return;
      }
      if (bloc) projet.arrangement.splice(projet.arrangement.indexOf(bloc), 1);
      else {
        const nouveau = poserBloc(ici.ligne, ici.mesure, modeleAPoser(), null);
        if (estClip(nouveau)) { clipChoisi = nouveau; passerEnMorceauPourClip(); }
      }
    }
    construirePlaylist();
    noterChangement(false);
  });

  grille.addEventListener("pointercancel", () => { glissePlaylist = null; construirePlaylist(); });

  document.getElementById("pl-a-poser").addEventListener("change", e => {
    aPoser = e.target.value;
    const piste = aPoser && pisteParId(aPoser);
    if (piste) afficherMessage(`Clique dans la grille pour poser le sample ${nomPiste(piste)} : il jouera en continu, sur toute sa durée.`, false, 5000);
    construirePlaylist();
  });
  document.querySelectorAll("[data-mode-clip]").forEach(b => b.addEventListener("click", () => changerModeClip(b.dataset.modeClip)));
  document.getElementById("pl-clip-moins").addEventListener("click", () => clipChoisi && changerLongueurClip(clipChoisi.longueur - 1));
  document.getElementById("pl-clip-plus").addEventListener("click", () => clipChoisi && changerLongueurClip(clipChoisi.longueur + 1));
  document.getElementById("pl-clip-ajuster").addEventListener("click", () => {
    if (!clipChoisi) return;
    const piste = pisteParId(clipChoisi.pisteId);
    changerLongueurClip(Math.ceil(mesuresNaturelles(piste) - 0.02));
  });
  document.getElementById("pl-clip-suppr").addEventListener("click", () => {
    if (!clipChoisi) return;
    projet.arrangement.splice(projet.arrangement.indexOf(clipChoisi), 1);
    clipChoisi = null;
    construirePlaylist();
    noterChangement(false);
  });
  document.getElementById("pl-clip-fermer").addEventListener("click", () => { clipChoisi = null; construirePlaylist(); });

  document.getElementById("pl-zoom-moins").addEventListener("click", () => { zoomPlaylist = Math.max(16, zoomPlaylist - 8); construirePlaylist(); });
  document.getElementById("pl-zoom-plus").addEventListener("click", () => { zoomPlaylist = Math.min(120, zoomPlaylist + 8); construirePlaylist(); });
}
