/* MAX Studio — 04-sequenceur.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : SÉQUENCEUR (l'horloge)
   L'horloge tourne à 12 unités par temps. À chaque unité, on regarde
   ce qui doit jouer : pas de grille, notes, arpèges, automations.
   ========================================================= */
let uniteLecture = 0;   // position dans le pattern (mode PATTERN)
let uniteMorceau = 0;   // position dans le morceau (mode MORCEAU)
let patternEnAttente = null;

const dureeUnite = () => 60 / projet.bpm / UNITES_PAR_TEMPS;
const dureePasDe = pattern => upsDe(pattern) * dureeUnite();

// Vitesses d'arpège, en unités : double-croche, croche, triolets
const VITESSES_ARP = { "16n": 3, "8n": 6, "16t": 2, "8t": 4 };

// Humaniser : un petit retard et une force un peu variable
function humaniser(piste, temps, force) {
  if (!piste.humain) return [temps, force];
  return [temps + Math.random() * 0.018 * piste.humain, Math.max(0.1, force * (1 - Math.random() * 0.35 * piste.humain))];
}

// Suite de notes jouée par l'arpégiateur à partir d'un accord
function suiteArpege(notes, arp) {
  const base = [...new Set(notes.map(n => n.note))].sort((a, b) => a - b);
  let suite = [];
  for (let o = 0; o < arp.octaves; o++) base.forEach(n => { if (n + 12 * o <= 127) suite.push(n + 12 * o); });
  if (arp.mode === "bas") suite.reverse();
  if (arp.mode === "hautbas" && suite.length > 2) suite = suite.concat(suite.slice(1, -1).reverse());
  return suite;
}

// Joue ce qui tombe sur l'unité "r" (position dans le pattern)
function jouerUnite(pattern, r, temps, chaine) {
  const ups = upsDe(pattern);
  const surUnPas = r % ups === 0;
  const pas = Math.floor(r / ups);

  projet.pistes.forEach(piste => {
    const c = chaine[piste.id];
    if (!c || piste.mute) return;

    if (estMelodique(piste)) {
      const toutes = pattern.notes[piste.id] || [];
      if (piste.arp && piste.arp.mode) {
        // Arpégiateur : toutes les notes tenues à cet instant forment l'accord
        const vitesse = VITESSES_ARP[piste.arp.vitesse] || 3;
        if (r % vitesse !== 0) return;
        const tenues = toutes.filter(n => n.pas * ups <= r && r < (n.pas + n.duree) * ups && n.pas < pattern.longueur);
        if (!tenues.length) return;
        const suite = suiteArpege(tenues, piste.arp);
        const note = piste.arp.mode === "hasard"
          ? suite[Math.floor(Math.random() * suite.length)]
          : suite[Math.floor(r / vitesse) % suite.length];
        const [t, f] = humaniser(piste, temps, Math.max(...tenues.map(n => n.force || 0.8)));
        jouerNote(c.source, note, vitesse * dureeUnite() * 0.9, t, f);
        declencherSidechain(piste.id, t, chaine);
        return;
      }
      if (!surUnPas) return;
      let notes = toutes.filter(n => n.pas === pas);
      // Synthé à une voix : s'il y a un accord, on ne garde que la note la plus aiguë
      if (notes.length > 1 && !estPolyphonique(c.source)) notes = [notes.reduce((a, b) => (b.note > a.note ? b : a))];
      notes.forEach(n => {
        const [t, f] = humaniser(piste, temps, n.force || 0.8);
        jouerNote(c.source, n.note, n.duree * ups * dureeUnite() * 0.95, t, f);
        declencherSidechain(piste.id, t, chaine);
      });
      return;
    }

    if (!surUnPas) return;
    const force = (pattern.grilles[piste.id] || GRILLE_VIDE)[pas];
    if (!(force > 0)) return;
    const proba = pattern.probas && pattern.probas[piste.id] ? pattern.probas[piste.id][pas] : 1;
    if (proba < 1 && Math.random() >= proba) return;   // probabilité : ce coup-ci, on saute
    const [t, f] = humaniser(piste, temps, force);
    jouerSource(piste, c.source, t, f);
    declencherSidechain(piste.id, t, chaine);
  });

  if (surUnPas) appliquerAutomations(pattern, pas, temps, chaine);
}

/* =========================================================
   MODULE : AUTOMATION
   Une courbe = une valeur (0 à 1) par pas, pour un réglage d'une piste.
   ========================================================= */
const PARAMS_AUTO = {
  volume: { nom: "VOLUME", texte: v => Math.round(-40 + 46 * v) + " dB" },
  filtre: { nom: "FILTRE", texte: v => { const hz = enHertz(v * 100); return hz >= 1000 ? (hz / 1000).toFixed(1) + " kHz" : Math.round(hz) + " Hz"; } },
  pan: { nom: "PAN", texte: v => (v < 0.48 ? "G" : v > 0.52 ? "D" : "C") + (Math.abs(v - 0.5) > 0.02 ? Math.round(Math.abs(v - 0.5) * 200) : "") },
  reverb: { nom: "REVERB", texte: v => Math.round(v * 100) + " %" },
  delay: { nom: "DELAY", texte: v => Math.round(v * 100) + " %" }
};

function appliquerAutomations(pattern, pas, temps, chaine) {
  (pattern.autos || []).forEach(courbe => {
    const v = courbe.valeurs[pas];
    const c = chaine[courbe.idPiste];
    if (v === null || v === undefined || !c) return;
    sansPlanter(() => {
      // Petites rampes de 20 ms : un changement brusque ferait des "clics"
      if (courbe.param === "volume") c.canal.volume.linearRampTo(-40 + 46 * v, 0.02, temps);
      if (courbe.param === "filtre") c.filtre.frequency.exponentialRampTo(enHertz(v * 100), 0.02, temps);
      if (courbe.param === "pan") c.canal.pan.linearRampTo(v * 2 - 1, 0.02, temps);
      if (courbe.param === "reverb") c.envoiReverb.gain.linearRampTo(v, 0.02, temps);
      if (courbe.param === "delay") c.envoiDelay.gain.linearRampTo(v, 0.02, temps);
    });
  });
}

// Après l'arrêt : chaque piste retrouve les réglages du mixeur
function remettreReglages() {
  const maintenant = Tone.now();
  projet.pistes.forEach(piste => {
    const c = chaines[piste.id];
    if (!c) return;
    sansPlanter(() => {
      [[c.canal.volume, piste.volume], [c.canal.pan, piste.pan], [c.filtre.frequency, enHertz(piste.filtre)],
       [c.envoiReverb.gain, piste.reverb], [c.envoiDelay.gain, piste.delay], [c.ducker.gain, 1]].forEach(([param, valeur]) => {
        param.cancelScheduledValues(maintenant);
        param.setValueAtTime(valeur, maintenant);
      });
    });
  });
}

// Mode MORCEAU : chaque bloc de la playlist présent à cette unité joue son pattern
function jouerMorceau(uM, temps, chaine) {
  projet.arrangement.forEach(bloc => {
    const pattern = patternParId(bloc.patternId);
    if (!pattern) return;
    const relatif = uM - bloc.mesure * UNITES_PAR_MESURE;
    if (relatif >= 0 && relatif < mesuresDe(pattern) * UNITES_PAR_MESURE) jouerUnite(pattern, relatif % unitesDe(pattern), temps, chaine);
  });
}

// Quel pas du pattern affiché joue dans le morceau (-1 si aucun)
function pasDuPatternDansMorceau(uM) {
  const pattern = patternActif();
  for (const bloc of projet.arrangement) {
    if (bloc.patternId !== pattern.id) continue;
    const relatif = uM - bloc.mesure * UNITES_PAR_MESURE;
    if (relatif >= 0 && relatif < mesuresDe(pattern) * UNITES_PAR_MESURE) return Math.floor((relatif % unitesDe(pattern)) / upsDe(pattern));
  }
  return -1;
}

let horlogeCreee = false;
function creerHorloge() {
  if (horlogeCreee) return;   // une seule horloge, sinon chaque son serait joué plusieurs fois
  horlogeCreee = true;
  // "16i" = 16 "ticks" Tone.js (192 par temps) = 1 unité
  Tone.Transport.scheduleRepeat(temps => {
    // Un battement déjà programmé peut arriver juste après STOP ou PAUSE : on l'ignore,
    // sinon il relancerait un son qu'on vient de couper.
    if (Tone.Transport.state !== "started") return;
    noterMarge(temps);   // surveille si l'ordinateur suit (voyant MARGE)
    if (projet.mode === "morceau") {
      const fin = finMorceau();
      if (boucleActive()) {
        const debutB = projet.boucle.debut * UNITES_PAR_MESURE, finB = projet.boucle.fin * UNITES_PAR_MESURE;
        if (uniteMorceau < debutB || uniteMorceau >= finB) uniteMorceau = debutB;
      } else if (uniteMorceau >= fin) uniteMorceau = 0;
      const uM = uniteMorceau;
      if (fin > 0) jouerMorceau(uM, temps, chaines);
      jouerMetronome(uM, temps);
      Tone.Draw.schedule(() => afficherLectureMorceau(uM), temps);
      uniteMorceau++;
      return;
    }
    const pattern = patternActif();
    if (uniteLecture >= unitesDe(pattern)) uniteLecture = 0;   // si on a raccourci le pattern
    const r = uniteLecture;
    jouerUnite(pattern, r, temps, chaines);
    jouerMetronome(r, temps);
    if (r % upsDe(pattern) === 0) Tone.Draw.schedule(() => afficherPasCourant(r / upsDe(pattern), false, r), temps);
    uniteLecture++;
    if (uniteLecture >= unitesDe(pattern)) {
      uniteLecture = 0;
      if (patternEnAttente !== null) {
        projet.patternActif = patternEnAttente;
        patternEnAttente = null;
        Tone.Draw.schedule(() => { pageVue = 0; rafraichirTout(); }, temps + dureeUnite());
      }
    }
  }, "16i", 0);
}
