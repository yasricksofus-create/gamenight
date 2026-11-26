/* MAX Studio — 18-piano-roll.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : PIANO ROLL
   ========================================================= */
const pianoRoll = { idPiste: null, largeur: 32, hauteur: 20, glisse: null, selection: new Set() };
let pressePapiers = [];
const GAMMES = { majeure: [0, 2, 4, 5, 7, 9, 11], mineure: [0, 2, 3, 5, 7, 8, 10], penta: [0, 3, 5, 7, 10] };

function pisteDuPianoRoll() { return pisteParId(pianoRoll.idPiste); }
function notesDuPianoRoll() { return notesModifiables(patternActif(), pisteDuPianoRoll()); }
const ligneVersNote = ligne => NOTE_HAUTE - ligne;
const estNoire = midi => [1, 3, 6, 8, 10].includes(midi % 12);

function dansLaGamme(midi) {
  const gamme = document.getElementById("pr-gamme").value;
  if (!gamme) return null;   // pas de gamme choisie
  const tonique = Number(document.getElementById("pr-tonique").value);
  return GAMMES[gamme].includes(((midi - tonique) % 12 + 12) % 12);
}

function ouvrirPianoRoll(idPiste) {
  const piste = pisteParId(idPiste);
  if (!piste || !estMelodique(piste)) return;
  const dejaOuvert = pianoRoll.idPiste === idPiste;
  pianoRoll.idPiste = idPiste;
  if (!dejaOuvert) pianoRoll.selection.clear();
  document.getElementById("piano-roll").classList.add("visible");
  majPianoRoll();
  if (!dejaOuvert) {
    const notes = notesDe(patternActif(), piste);
    const reference = piste.type === "synthe" ? SYNTHES[piste.instrument].octave : 60;
    const cible = notes.length ? Math.max(...notes.map(n => n.note)) + 4 : reference + 12;
    document.getElementById("pr-zone").scrollTop = Math.max(0, (NOTE_HAUTE - cible) * pianoRoll.hauteur);
  }
}

// Redessine le piano roll SANS changer le défilement (corrige le "saut" pendant la lecture)
function majPianoRoll() {
  const piste = pisteDuPianoRoll();
  if (!piste) return;
  document.getElementById("pr-titre").textContent = `// ${nomPiste(piste)} — PATTERN ${patternActif().nom}`;
  construireClavier();
  construirePianoRoll();
}

function fermerPianoRoll() {
  if (!pianoRoll.idPiste) return;
  pianoRoll.idPiste = null;
  pianoRoll.selection.clear();
  document.getElementById("piano-roll").classList.remove("visible");
  construireSequenceur();
}

function construireClavier() {
  const clavier = document.getElementById("pr-clavier");
  clavier.innerHTML = "";
  for (let midi = NOTE_HAUTE; midi >= NOTE_BASSE; midi--) {
    const touche = document.createElement("div");
    const gamme = dansLaGamme(midi);
    touche.className = "pr-touche" + (estNoire(midi) ? " noire" : "") + (midi % 12 === 0 ? " do" : "") + (gamme ? " dans-gamme" : "");
    touche.style.height = pianoRoll.hauteur + "px";
    touche.textContent = midi % 12 === 0 ? nomNote(midi) : "";
    touche.onclick = () => { const c = chaines[pianoRoll.idPiste]; if (c) { reveillerAudio(); jouerNote(c.source, midi, 0.3, Tone.now()); } };
    clavier.appendChild(touche);
  }
}

function construirePianoRoll() {
  const grille = document.getElementById("pr-grille");
  const pattern = patternActif();
  const piste = pisteDuPianoRoll();
  const { largeur, hauteur } = pianoRoll;
  const nbLignes = NOTE_HAUTE - NOTE_BASSE + 1;
  grille.innerHTML = "";
  grille.style.setProperty("--c", piste.couleur);
  grille.style.width = (pattern.longueur * largeur) + "px";
  grille.style.height = (nbLignes * hauteur) + "px";

  for (let i = 0; i < nbLignes; i++) {
    const midi = ligneVersNote(i);
    const gamme = dansLaGamme(midi);
    const bande = document.createElement("div");
    bande.className = "pr-ligne" + (gamme === null ? (estNoire(midi) ? " noire" : "") : gamme ? " dans-gamme" : " hors-gamme") + (midi % 12 === 0 ? " do" : "");
    bande.style.top = (i * hauteur) + "px";
    bande.style.height = hauteur + "px";
    grille.appendChild(bande);
  }
  const colonnes = document.createElement("div");
  colonnes.className = "pr-colonnes";
  colonnes.style.backgroundImage =
    `repeating-linear-gradient(90deg, #3a3a55 0 1px, transparent 1px ${largeur * pasParTemps(pattern)}px),` +
    `repeating-linear-gradient(90deg, #1f1f2e 0 1px, transparent 1px ${largeur}px)`;
  grille.appendChild(colonnes);

  const notes = notesDe(pattern, piste);
  notes.forEach(n => {
    if (n.pas >= pattern.longueur) return;
    const bloc = document.createElement("div");
    bloc.className = "pr-note" + (pianoRoll.selection.has(n) ? " choisie" : "");
    bloc.style.left = (n.pas * largeur) + "px";
    bloc.style.top = ((NOTE_HAUTE - n.note) * hauteur) + "px";
    bloc.style.height = (hauteur - 2) + "px";
    bloc.style.width = Math.max(4, Math.min(n.duree, pattern.longueur - n.pas) * largeur - 1) + "px";
    bloc.style.opacity = 0.5 + 0.5 * (n.force || 0.8);
    bloc.title = nomNote(n.note);
    const poignee = document.createElement("div");
    poignee.className = "poignee";
    bloc.appendChild(poignee);
    grille.appendChild(bloc);
  });

  // Notes cachées car au-delà de la longueur du pattern
  const hors = notes.filter(n => n.pas >= pattern.longueur).length;
  const etiquette = document.getElementById("pr-hors");
  etiquette.style.display = hors ? "inline" : "none";
  etiquette.innerHTML = "";
  if (hors) {
    etiquette.append(`${hors} note(s) au-delà du pattern `);
    const b = document.createElement("button");
    b.className = "secondaire petit";
    b.textContent = "LES SUPPRIMER";
    b.onclick = () => {
      pattern.notes[piste.id] = notes.filter(n => n.pas < pattern.longueur);
      construirePianoRoll();
      noterChangement(false);
    };
    etiquette.appendChild(b);
  }

  const tete = document.createElement("div");
  tete.className = "pr-tete";
  tete.id = "pr-tete";
  grille.appendChild(tete);
}

function caseSousPointeur(e) {
  const rect = document.getElementById("pr-grille").getBoundingClientRect();
  return {
    pas: Math.min(patternActif().longueur - 1, Math.max(0, Math.floor((e.clientX - rect.left) / pianoRoll.largeur))),
    note: Math.min(NOTE_HAUTE, Math.max(NOTE_BASSE, ligneVersNote(Math.floor((e.clientY - rect.top) / pianoRoll.hauteur))))
  };
}

const noteSur = (notes, pas, note) => notes.find(n => n.note === note && pas >= n.pas && pas < n.pas + n.duree);

function previsualiser(midi) {
  const c = chaines[pianoRoll.idPiste];
  if (c) jouerNote(c.source, midi, 0.2, Tone.now());
}

function supprimerNotes(liste) {
  const notes = notesDuPianoRoll();
  liste.forEach(n => { const i = notes.indexOf(n); if (i >= 0) notes.splice(i, 1); pianoRoll.selection.delete(n); });
}

// Déplace / transpose les notes choisies (ou toutes s'il n'y a pas de sélection)
function decalerNotes(dPas, dNote) {
  const pattern = patternActif();
  const cibles = pianoRoll.selection.size ? [...pianoRoll.selection] : notesDuPianoRoll();
  if (!cibles.length) return;
  // On vérifie que tout reste dans la grille avant de bouger
  const ok = cibles.every(n => n.pas + dPas >= 0 && n.pas + dPas < pattern.longueur && n.note + dNote >= NOTE_BASSE && n.note + dNote <= NOTE_HAUTE);
  if (!ok) { afficherMessage("Impossible : des notes sortiraient de la grille.", true, 2500); return; }
  cibles.forEach(n => { n.pas += dPas; n.note += dNote; });
  construirePianoRoll();
  noterChangement(false);
}

function copierNotes(couper) {
  const choisies = [...pianoRoll.selection];
  if (!choisies.length) { afficherMessage("Sélectionne d'abord des notes (Maj+clic, ou Ctrl+A).", false, 2500); return; }
  const debut = Math.min(...choisies.map(n => n.pas));
  pressePapiers = choisies.map(n => ({ pas: n.pas - debut, note: n.note, duree: n.duree, force: n.force }));
  pressePapiers.etendue = Math.max(...choisies.map(n => n.pas + n.duree)) - debut;
  pressePapiers.origine = debut;
  if (couper) { supprimerNotes(choisies); construirePianoRoll(); noterChangement(false); }
  afficherMessage(`${choisies.length} note(s) ${couper ? "coupée(s)" : "copiée(s)"}.`, false, 1500);
}

function collerNotes() {
  if (!pressePapiers.length) return;
  const pattern = patternActif();
  const notes = notesDuPianoRoll();
  // On colle juste après la sélection actuelle, sinon juste après l'endroit copié
  const choisies = [...pianoRoll.selection];
  const depart = choisies.length ? Math.max(...choisies.map(n => n.pas + n.duree)) : pressePapiers.origine + pressePapiers.etendue;
  pianoRoll.selection.clear();
  let horsGrille = 0;
  pressePapiers.forEach(c => {
    const pas = depart + c.pas;
    if (pas >= pattern.longueur) { horsGrille++; return; }
    const n = { pas, note: c.note, duree: c.duree, force: c.force };
    notes.push(n);
    pianoRoll.selection.add(n);
  });
  if (horsGrille) afficherMessage(`${horsGrille} note(s) ne rentraient pas dans le pattern.`, false, 2500);
  construirePianoRoll();
  noterChangement(false);
}

function activerPianoRoll() {
  const grille = document.getElementById("pr-grille");
  grille.addEventListener("contextmenu", e => e.preventDefault());

  grille.addEventListener("pointerdown", e => {
    const piste = pisteDuPianoRoll();
    if (!piste) return;
    const notes = notesDuPianoRoll();
    const ici = caseSousPointeur(e);
    const existante = noteSur(notes, ici.pas, ici.note);

    if (e.pointerType !== "mouse") {   // doigt / stylet : on décide au relâchement (permet de faire défiler)
      pianoRoll.glisse = { mode: "toucher", existante, ici, x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button === 2) {   // clic droit = supprimer
      if (existante) { supprimerNotes([existante]); construirePianoRoll(); noterChangement(false); }
      return;
    }
    if (e.button !== 0) return;

    if (existante) {
      if (e.shiftKey) {   // Maj+clic = ajouter / retirer de la sélection
        if (pianoRoll.selection.has(existante)) pianoRoll.selection.delete(existante);
        else pianoRoll.selection.add(existante);
        construirePianoRoll();
        return;
      }
      if (!pianoRoll.selection.has(existante)) { pianoRoll.selection.clear(); pianoRoll.selection.add(existante); }
      const surBord = e.target.classList.contains("poignee");
      const groupe = [...pianoRoll.selection];
      pianoRoll.glisse = {
        mode: surBord ? "etirer" : "deplacer", note: existante, ici, bouge: false,
        origines: groupe.map(n => ({ n, pas: n.pas, note: n.note, duree: n.duree }))
      };
      grille.setPointerCapture(e.pointerId);
      previsualiser(existante.note);
      construirePianoRoll();
      return;
    }
    // Case vide : nouvelle note, qu'on allonge en glissant
    const n = { pas: ici.pas, note: ici.note, duree: Number(document.getElementById("pr-duree").value), force: 0.8 };
    notes.push(n);
    pianoRoll.selection.clear();
    previsualiser(n.note);
    pianoRoll.glisse = { mode: "creer", note: n, ici, bouge: false, origines: [{ n, pas: n.pas, note: n.note, duree: n.duree }] };
    grille.setPointerCapture(e.pointerId);
    construirePianoRoll();
  });

  grille.addEventListener("pointermove", e => {
    const g = pianoRoll.glisse;
    if (!g || g.mode === "toucher") return;
    const ici = caseSousPointeur(e);
    const dPas = ici.pas - g.ici.pas, dNote = ici.note - g.ici.note;
    if (dPas || dNote) g.bouge = true;
    if (!g.bouge) return;
    const longueur = patternActif().longueur;
    if (g.mode === "deplacer") {
      // On limite le déplacement pour que tout le groupe reste dans la grille
      const minPas = Math.max(...g.origines.map(o => -o.pas)), maxPas = Math.min(...g.origines.map(o => longueur - 1 - o.pas));
      const minNote = Math.max(...g.origines.map(o => NOTE_BASSE - o.note)), maxNote = Math.min(...g.origines.map(o => NOTE_HAUTE - o.note));
      const dp = Math.min(maxPas, Math.max(minPas, dPas)), dn = Math.min(maxNote, Math.max(minNote, dNote));
      const changeHauteur = g.origines[0].n.note !== g.origines[0].note + dn;
      g.origines.forEach(o => { o.n.pas = o.pas + dp; o.n.note = o.note + dn; });
      if (changeHauteur) previsualiser(g.note.note);
    } else {
      // etirer ou creer : on change la durée
      g.origines.forEach(o => { o.n.duree = Math.max(1, o.duree + dPas); });
    }
    construirePianoRoll();
  });

  grille.addEventListener("pointerup", e => {
    const g = pianoRoll.glisse;
    pianoRoll.glisse = null;
    if (!g) return;
    if (g.mode === "toucher") {
      if (Math.abs(e.clientX - g.x) > 8 || Math.abs(e.clientY - g.y) > 8) return;   // c'était un défilement
      if (g.existante) supprimerNotes([g.existante]);
      else {
        const n = { pas: g.ici.pas, note: g.ici.note, duree: Number(document.getElementById("pr-duree").value), force: 0.8 };
        notesDuPianoRoll().push(n);
        previsualiser(n.note);
      }
      construirePianoRoll();
      noterChangement(false);
      return;
    }
    if ((g.mode === "creer" || g.mode === "etirer") && g.bouge) {
      document.getElementById("pr-duree").value = String(Math.min(16, g.note.duree));
    }
    noterChangement(false);
  });

  // Double-clic sur une note = la supprimer
  grille.addEventListener("dblclick", e => {
    const ici = caseSousPointeur(e);
    const n = noteSur(notesDuPianoRoll(), ici.pas, ici.note);
    if (n) { supprimerNotes([n]); construirePianoRoll(); noterChangement(false); }
  });

  grille.addEventListener("pointercancel", () => { pianoRoll.glisse = null; });

  // Listes de gamme et boutons
  const tonique = document.getElementById("pr-tonique");
  NOMS_NOTES.forEach((n, i) => { const o = document.createElement("option"); o.value = i; o.textContent = n; tonique.appendChild(o); });
  ["pr-tonique", "pr-gamme"].forEach(id => document.getElementById(id).addEventListener("change", majPianoRoll));
  document.querySelectorAll("[data-transpo]").forEach(b => b.addEventListener("click", () => decalerNotes(0, Number(b.dataset.transpo))));
  document.getElementById("pr-zoom-moins").addEventListener("click", () => { pianoRoll.largeur = Math.max(12, pianoRoll.largeur - 6); construirePianoRoll(); });
  document.getElementById("pr-zoom-plus").addEventListener("click", () => { pianoRoll.largeur = Math.min(72, pianoRoll.largeur + 6); construirePianoRoll(); });
}
