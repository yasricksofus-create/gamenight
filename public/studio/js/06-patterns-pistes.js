/* MAX Studio — 06-patterns-pistes.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : PATTERNS
   ========================================================= */
function choisirPattern(index) {
  if (index < 0 || index >= projet.patterns.length) return;
  // En mode PATTERN pendant la lecture : on attend la fin du pattern en cours.
  // En mode MORCEAU, la playlist décide de ce qui joue : on change tout de suite.
  if (projet.mode === "pattern" && Tone.Transport.state === "started" && index !== projet.patternActif) {
    patternEnAttente = index;
  } else {
    patternEnAttente = null;
    projet.patternActif = index;
    pageVue = 0;
  }
  rafraichirTout();
}

function lettreLibre() {
  const prises = projet.patterns.map(p => p.nom);
  for (const l of LETTRES) if (!prises.includes(l)) return l;
  return String(projet.patterns.length + 1);
}

function ajouterPattern(copie) {
  if (projet.patterns.length >= 26) { afficherMessage("26 patterns maximum.", true); return; }
  const p = nouveauPattern(lettreLibre());
  if (copie) {
    const source = patternActif();
    p.longueur = source.longueur;
    p.triolets = source.triolets;
    p.grilles = JSON.parse(JSON.stringify(source.grilles));
    p.probas = JSON.parse(JSON.stringify(source.probas || {}));
    p.notes = JSON.parse(JSON.stringify(source.notes));
    p.autos = JSON.parse(JSON.stringify(source.autos || []));
  }
  projet.patterns.push(p);
  choisirPattern(projet.patterns.length - 1);
}

function supprimerPattern() {
  if (projet.patterns.length <= 1) { afficherMessage("Il faut garder au moins un pattern.", true); return; }
  const index = projet.patternActif;
  const supprime = projet.patterns[index];
  projet.arrangement = projet.arrangement.filter(b => b.patternId !== supprime.id);
  projet.patterns.splice(index, 1);
  // La lecture continue : on recale les numéros de pattern
  if (patternEnAttente !== null) {
    if (patternEnAttente === index) patternEnAttente = null;
    else if (patternEnAttente > index) patternEnAttente--;
  }
  projet.patternActif = Math.max(0, Math.min(index, projet.patterns.length - 1));
  uniteLecture = 0;
  pageVue = 0;
  rafraichirTout();
}

function changerLongueur(valeur) {
  const pattern = patternActif();
  const ancienne = mesuresDe(pattern);
  const permises = pattern.triolets ? LONGUEURS_TRIOLETS : LONGUEURS;
  pattern.longueur = permises.includes(Number(valeur)) ? Number(valeur) : permises[1];
  pageVue = 0;
  if (mesuresDe(pattern) > ancienne && blocsQuiSeChevauchent().length) {
    afficherMessage("Attention : ce pattern est plus long, certains de ses blocs recouvrent maintenant d'autres blocs dans la playlist.", true, 9000);
  }
  const caches = projet.pistes.reduce((n, piste) => n + notesDe(pattern, piste).filter(x => x.pas >= pattern.longueur).length, 0);
  if (caches) afficherMessage(`${caches} note(s) dépassent la nouvelle longueur : elles sont gardées (et réapparaîtront si tu rallonges).`, false, 7000);
  rafraichirTout();
}

/* Triolets : on passe le pattern d'une grille de double-croches (4 pas par temps)
   à une grille de triolets (6 pas par temps), en gardant la même durée environ.
   Les cases déjà remplies gardent leur numéro : le rythme change, c'est normal. */
function basculerTriolets() {
  const pattern = patternActif();
  const versTriolets = { 8: 12, 16: 24, 32: 48, 64: 48 };
  const versNormal = { 12: 8, 24: 16, 48: 32 };
  pattern.longueur = pattern.triolets ? versNormal[pattern.longueur] || 16 : versTriolets[pattern.longueur] || 24;
  pattern.triolets = !pattern.triolets;
  pageVue = 0;
  afficherMessage(pattern.triolets
    ? "Pattern en TRIOLETS : 6 pas par temps (idéal pour les hi-hats rapides et les rythmes ternaires)."
    : "Pattern en double-croches : 4 pas par temps.", false, 5000);
  rafraichirTout();
}

function blocsQuiSeChevauchent() {
  const resultat = [];
  projet.arrangement.forEach((a, i) => projet.arrangement.forEach((b, j) => {
    if (i >= j || a.ligne !== b.ligne) return;
    const ma = mesuresBloc(a), mb = mesuresBloc(b);
    if (!ma || !mb) return;
    if (a.mesure < b.mesure + mb && b.mesure < a.mesure + ma) resultat.push([a, b]);
  }));
  return resultat;
}

function renommerPattern(index, nom) {
  const propre = nom.trim().slice(0, 12);
  if (propre) projet.patterns[index].nom = propre;
  rafraichirTout();
}


/* =========================================================
   MODULE : PISTES
   ========================================================= */
let pisteSelectionnee = null;   // id de la piste jouée par le clavier et le MIDI

function ajouterPiste(champs) {
  const piste = nouvellePiste(champs);
  projet.pistes.push(piste);
  brancherEnDirect(piste);
  pisteSelectionnee = piste.id;
  rafraichirTout();
  return piste;
}

function supprimerPiste(idPiste) {
  const index = projet.pistes.findIndex(p => p.id === idPiste);
  if (index < 0) return;
  debrancherPiste(idPiste);
  projet.pistes.splice(index, 1);
  projet.arrangement = projet.arrangement.filter(b => b.pisteId !== idPiste);   // ses clips audio partent avec elle
  projet.patterns.forEach(p => {
    delete p.grilles[idPiste]; delete p.notes[idPiste];
    if (p.probas) delete p.probas[idPiste];
    p.autos = (p.autos || []).filter(a => a.idPiste !== idPiste);
  });
  // Les données d'un sample restent en mémoire (pour pouvoir annuler) ;
  // elles ne sont pas enregistrées si plus aucune piste ne les utilise.
  projet.pistes.forEach(p => { if (p.sidechain && p.sidechain.source === idPiste) p.sidechain.source = ""; });
  if (pisteSelectionnee === idPiste) pisteSelectionnee = null;
  if (pianoRoll.idPiste === idPiste) fermerPianoRoll();
  rafraichirTout();
}

function pisteActive() {
  return pisteParId(pianoRoll.idPiste) || pisteParId(pisteSelectionnee) || projet.pistes[0];
}

function selectionnerPiste(idPiste) {
  pisteSelectionnee = idPiste;
  document.querySelectorAll(".piste").forEach(l => l.classList.toggle("selectionnee", l.dataset.piste === idPiste));
}

function ecouterPiste(piste) {
  const c = chaines[piste.id];
  if (!c) return;
  if (piste.mute) { afficherMessage(`« ${nomPiste(piste)} » est coupée (bouton M) : réactive-la pour l'entendre.`, false, 3000); return; }
  reveillerAudio();
  if (estMelodique(piste)) jouerNote(c.source, piste.type === "synthe" ? SYNTHES[piste.instrument].octave : 60, 0.3, Tone.now());
  else jouerSource(piste, c.source, Tone.now());
}

function renommerPiste(piste, nom) {
  piste.nom = nom.trim().slice(0, 24);
  rafraichirTout();
}
