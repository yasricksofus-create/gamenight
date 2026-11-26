/* MAX Studio — 21-clavier-midi.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : CLAVIER (raccourcis + clavier piano)
   Le clavier piano utilise la POSITION des touches (e.code),
   donc il marche pareil en AZERTY et en QWERTY.
   ========================================================= */
const TOUCHES_PIANO = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14
};
let octaveClavier = 4;
const notesTenues = {};   // touche -> { piste, midi }

// Vrai si l'utilisateur est en train d'écrire du texte (on ne vole pas ses touches)
function enTrainDEcrire(cible) {
  if (cible.isContentEditable || cible.tagName === "TEXTAREA" || cible.tagName === "SELECT") return true;
  return cible.tagName === "INPUT" && !["range", "checkbox", "button", "file"].includes(cible.type);
}

function jouerAuClavier(midi, force = 0.8) {
  const piste = pisteActive();
  if (!piste) return null;
  const c = chaines[piste.id];
  if (!c) return null;
  reveillerAudio();
  if (estMelodique(piste)) attaquerNote(c.source, midi, force);
  else jouerSource(piste, c.source, Tone.now(), force);
  return piste;
}

function relacherAuClavier(piste, midi) {
  const c = piste && chaines[piste.id];
  if (c && estMelodique(piste)) relacherNote(c.source, midi);
}

function activerClavier() {
  document.addEventListener("keydown", e => {
    if (!audioPret) return;
    if (clavierTutos(e)) return;   // scène ou visite ouverte : ses touches d'abord
    if (enTrainDEcrire(e.target)) return;
    if (e.key === "F2") { e.preventDefault(); ouvrirMenuTutos(false); return; }
    const ctrl = e.ctrlKey || e.metaKey;
    const touche = e.key.toLowerCase();
    const aideOuverte = document.getElementById("fenetre-aide").classList.contains("visible");

    if (e.key === "Escape") {
      if (aideOuverte) basculerAide(false);
      else fermerPianoRoll();
      return;
    }
    if (e.key === "F1" || e.key === "?") { e.preventDefault(); basculerAide(true); return; }
    if (aideOuverte || exportEnCours) return;

    // --- Combinaisons avec Ctrl (Cmd sur Mac) ---
    if (ctrl) {
      if (touche === "z" && !e.shiftKey) { e.preventDefault(); annuler(); }
      else if (touche === "y" || (touche === "z" && e.shiftKey)) { e.preventDefault(); retablir(); }
      else if (touche === "s") { e.preventDefault(); enregistrerProjet(); }
      else if (touche === "o") { e.preventDefault(); document.getElementById("choix-projet").click(); }
      else if (touche === "e") { e.preventDefault(); if (e.shiftKey) exporterStems(); else exporterWav(); }
      else if (touche === "d") { e.preventDefault(); ajouterPattern(true); noterChangement(false); }
      else if (pianoRoll.idPiste && touche === "a") { e.preventDefault(); notesDuPianoRoll().forEach(n => pianoRoll.selection.add(n)); construirePianoRoll(); }
      else if (pianoRoll.idPiste && touche === "c") { e.preventDefault(); copierNotes(false); }
      else if (pianoRoll.idPiste && touche === "x") { e.preventDefault(); copierNotes(true); }
      else if (pianoRoll.idPiste && touche === "v") { e.preventDefault(); collerNotes(); }
      return;
    }
    if (e.altKey) {
      // Alt + 1…6 : ouvrir / mettre devant une fenêtre
      if (/^Digit[1-7]$/.test(e.code)) { e.preventDefault(); basculerFenetre(LISTE_FENETRES[Number(e.code.slice(5)) - 1]); }
      return;
    }

    // --- Espace : lecture / pause ; Maj+Espace : stop ---
    if (e.code === "Space") {
      e.preventDefault();
      if (e.shiftKey) stop(); else lecturePause();
      return;
    }

    // --- Flèches ---
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      if (pianoRoll.idPiste) {
        if (e.key === "ArrowUp") decalerNotes(0, e.shiftKey ? 12 : 1);
        if (e.key === "ArrowDown") decalerNotes(0, e.shiftKey ? -12 : -1);
        if (e.key === "ArrowLeft") decalerNotes(e.shiftKey ? -4 : -1, 0);
        if (e.key === "ArrowRight") decalerNotes(e.shiftKey ? 4 : 1, 0);
      } else {
        if (e.key === "ArrowLeft") choisirPattern((projet.patternActif - 1 + projet.patterns.length) % projet.patterns.length);
        if (e.key === "ArrowRight") choisirPattern((projet.patternActif + 1) % projet.patterns.length);
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const i = projet.pistes.findIndex(p => p.id === pisteSelectionnee);
          const n = projet.pistes.length;
          if (n) selectionnerPiste(projet.pistes[(i + (e.key === "ArrowUp" ? -1 : 1) + n) % n].id);
        }
      }
      return;
    }

    if ((e.key === "Delete" || e.key === "Backspace") && pianoRoll.idPiste) {
      e.preventDefault();
      supprimerNotes([...pianoRoll.selection]);
      construirePianoRoll();
      noterChangement(false);
      return;
    }

    // --- Chiffres de la rangée du haut : choisir un pattern ---
    if (/^Digit[1-9]$/.test(e.code)) { choisirPattern(Number(e.code.slice(5)) - 1); return; }

    // --- Clavier piano (position des touches) ---
    if (e.code in TOUCHES_PIANO) {
      if (e.repeat || notesTenues[e.code]) return;
      const midi = Math.min(127, (octaveClavier + 1) * 12 + TOUCHES_PIANO[e.code]);
      const piste = jouerAuClavier(midi);
      if (piste) notesTenues[e.code] = { piste, midi };
      return;
    }
    if (e.code === "KeyZ") { octaveClavier = Math.max(1, octaveClavier - 1); afficherMessage(`Octave du clavier : ${octaveClavier}`, false, 1200); return; }
    if (e.code === "KeyX") { octaveClavier = Math.min(7, octaveClavier + 1); afficherMessage(`Octave du clavier : ${octaveClavier}`, false, 1200); return; }

    // --- Lettres (selon la lettre affichée sur la touche) ---
    if (touche === "m") basculerMetronome();
    else if (touche === "b") changerMode(projet.mode === "pattern" ? "morceau" : "pattern");
    else if (touche === "n") { ajouterPattern(false); noterChangement(false); }
    else if (touche === "p") {
      if (pianoRoll.idPiste) fermerPianoRoll();
      else {
        const piste = pisteActive();
        if (piste && estMelodique(piste)) ouvrirPianoRoll(piste.id);
        else afficherMessage("Sélectionne d'abord une piste de synthé (ou un sample en mode piano).", false, 2500);
      }
    }
  });

  document.addEventListener("keyup", e => {
    const tenue = notesTenues[e.code];
    if (tenue) { relacherAuClavier(tenue.piste, tenue.midi); delete notesTenues[e.code]; }
  });
  // Si la fenêtre perd le focus, on relâche tout (sinon des notes restent bloquées)
  window.addEventListener("blur", () => {
    Object.entries(notesTenues).forEach(([code, t]) => { relacherAuClavier(t.piste, t.midi); delete notesTenues[code]; });
  });
}

function basculerAide(ouvrir) {
  document.getElementById("fenetre-aide").classList.toggle("visible", ouvrir);
}


/* =========================================================
   MODULE : MIDI (clavier ou pads branchés en USB)
   Marche dans Chrome et Edge sur PC. Une note de batterie MIDI
   standard (36 = kick, 38 = snare…) déclenche le bon instrument.
   ========================================================= */
const notesMidiTenues = {};

async function activerMidi() {
  if (!navigator.requestMIDIAccess) {
    afficherMessage("Ce navigateur ne gère pas le MIDI. Utilise Chrome ou Edge sur ordinateur.", true);
    return;
  }
  try {
    const acces = await navigator.requestMIDIAccess();
    const brancher = () => {
      let n = 0;
      acces.inputs.forEach(entree => { entree.onmidimessage = recevoirMidi; n++; });
      document.getElementById("bouton-midi").classList.toggle("actif", n > 0);
      afficherMessage(n ? `MIDI : ${n} appareil(s) connecté(s). Ils jouent la piste sélectionnée.` : "MIDI activé, mais aucun appareil n'est branché.", !n);
    };
    acces.onstatechange = brancher;
    brancher();
  } catch (e) {
    afficherMessage("Accès MIDI refusé. Sur claude.ai, le MIDI est bloqué : ouvre le fichier sur ton ordinateur.", true, 9000);
  }
}

function recevoirMidi(message) {
  const [statut, note, velocite] = message.data;
  const type = statut & 0xf0;
  if (type === 0x90 && velocite > 0) {
    // Batterie MIDI : si une piste de cet instrument existe, c'est elle qui joue
    const instrument = Object.keys(BATTERIE).find(k => BATTERIE[k].noteMidi === note);
    const pisteBatterie = instrument && projet.pistes.find(p => p.type === "batterie" && p.instrument === instrument);
    const active = pisteActive();
    if (pisteBatterie && !(active && estMelodique(active))) {
      jouerSource(pisteBatterie, chaines[pisteBatterie.id].source, Tone.now(), velocite / 127);
      return;
    }
    const piste = jouerAuClavier(note, velocite / 127);
    if (piste) notesMidiTenues[note] = piste;
  } else if (type === 0x80 || (type === 0x90 && velocite === 0)) {
    relacherAuClavier(notesMidiTenues[note], note);
    delete notesMidiTenues[note];
  }
}
