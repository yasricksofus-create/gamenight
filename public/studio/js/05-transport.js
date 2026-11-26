/* MAX Studio — 05-transport.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : TRANSPORT
   ========================================================= */
// Relance l'audio s'il a été suspendu (iPhone verrouillé, onglet en arrière-plan…)
async function reveillerAudio() {
  if (Tone.context.state !== "running") {
    try { await Tone.start(); } catch (e) { /* le navigateur refuse : on réessaiera au prochain clic */ }
  }
}

async function lecturePause() {
  await reveillerAudio();
  if (Tone.Transport.state === "started") {
    Tone.Transport.pause();
    couperSons();
  } else {
    Tone.Transport.start();
  }
  majBoutonLecture();
}

function stop() {
  Tone.Transport.stop();
  Tone.Draw.cancel(0);
  couperSons();
  remettreReglages();
  uniteLecture = 0;
  uniteMorceau = 0;
  if (patternEnAttente !== null) {
    projet.patternActif = patternEnAttente;
    patternEnAttente = null;
    rafraichirTout();
  }
  afficherPasCourant(-1);
  majBoutonLecture();
}

function changerBpm(valeur) {
  const bpm = Math.round(Math.min(240, Math.max(40, Number(valeur) || 120)));
  projet.bpm = bpm;
  Tone.Transport.bpm.value = bpm;
  if (bus) bus.delay.delayTime.value = tempsDelay();
  document.getElementById("champ-bpm").value = bpm;
  // La forme d'onde des clips audio dépend du tempo : on la redessine
  if (projet.arrangement.some(estClip)) construirePlaylist();
}

function changerSwing(pourcentage) {
  const valeur = Math.min(60, Math.max(0, Number(pourcentage) || 0));
  projet.swing = valeur / 100;
  Tone.Transport.swing = projet.swing;
  Tone.Transport.swingSubdivision = "16n";
  document.getElementById("champ-swing").value = valeur;
  document.getElementById("valeur-swing").textContent = valeur + "%";
}

// Tap tempo : la moyenne des derniers écarts entre les tapes donne le tempo
const tapes = [];
function taperTempo() {
  const maintenant = performance.now();
  if (tapes.length && maintenant - tapes[tapes.length - 1] > 2000) tapes.length = 0;   // pause trop longue : on recommence
  tapes.push(maintenant);
  if (tapes.length > 5) tapes.shift();
  if (tapes.length >= 2) {
    const ecarts = tapes.slice(1).map((t, i) => t - tapes[i]);
    const moyenne = ecarts.reduce((a, b) => a + b, 0) / ecarts.length;
    changerBpm(60000 / moyenne);
    afficherMessage(`Tempo : ${projet.bpm} BPM`, false, 1500);
  }
}

function basculerMetronome() {
  projet.metronome = !projet.metronome;
  document.getElementById("bouton-metronome").classList.toggle("actif", projet.metronome);
}
