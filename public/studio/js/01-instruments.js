/* MAX Studio — 01-instruments.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : INSTRUMENTS DE BATTERIE (synthétisés)
     - creer() : fabrique le synthé
     - jouer() : déclenche le son (force = vélocité de 0 à 1)
   ========================================================= */
/* Chaque son de batterie peut être réglé (fenêtre MIXEUR, section SON) :
     r.hauteur  = en demi-tons (-12 à +12)
     r.longueur = multiplie la durée du son (0,3 à 3)
     r.ton      = plus sombre (0) ou plus brillant (1)
   "decay" = durée de base du son ; "filtre" = fréquence de base du filtre (si le son en a un). */
const transposer = (note, demiTons) => Tone.Frequency(note).transpose(demiTons || 0).toFrequency();

function bruitFiltre(type, frequence, Q, decay, bruit = "white") {
  const filtre = new Tone.Filter({ frequency: frequence, type, Q });
  const synth = new Tone.NoiseSynth({ noise: { type: bruit }, envelope: { attack: 0.001, decay, sustain: 0 } }).connect(filtre);
  synth.sortie = filtre;   // c'est le filtre qu'on branche à la suite
  return synth;
}

const BATTERIE = {
  kick: {
    nom: "KICK", noteMidi: 36, decay: 0.35,   // noteMidi : la touche d'une batterie MIDI qui le déclenche
    creer: () => new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 6, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.1 } }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(transposer("C1", r.hauteur), "8n", temps, force)
  },
  snare: {
    nom: "SNARE", noteMidi: 38, decay: 0.18, filtre: 1200,
    creer: () => bruitFiltre("highpass", 1200, 1, 0.18),
    jouer: (synth, temps, force) => synth.triggerAttackRelease("16n", temps, force)
  },
  clap: {
    nom: "CLAP", noteMidi: 39, decay: 0.15, filtre: 1500,
    creer: () => bruitFiltre("bandpass", 1500, 1.5, 0.15, "pink"),
    jouer: (synth, temps, force) => synth.triggerAttackRelease("16n", temps, force)
  },
  hhf: {
    nom: "HI-HAT FERMÉ", noteMidi: 42, decay: 0.05, metal: true,
    creer: () => new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.05, release: 0.01 }, harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5, volume: -14 }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(300 * Math.pow(2, (r.hauteur || 0) / 12), "32n", temps, force)
  },
  hho: {
    nom: "HI-HAT OUVERT", noteMidi: 46, decay: 0.3, metal: true,
    creer: () => new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.3, release: 0.1 }, harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5, volume: -16 }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(300 * Math.pow(2, (r.hauteur || 0) / 12), "8n", temps, force)
  },
  tom: {
    nom: "TOM", noteMidi: 45, decay: 0.3,
    creer: () => new Tone.MembraneSynth({ pitchDecay: 0.08, octaves: 3, envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 } }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(transposer("G2", r.hauteur), "8n", temps, force)
  },
  // ---- Kit « 808 » : un deuxième kit, synthétisé lui aussi (aucun fichier, aucun souci de licence) ----
  kick808: {
    nom: "KICK 808", noteMidi: 35, decay: 1.2,
    creer: () => new Tone.MembraneSynth({ pitchDecay: 0.12, octaves: 4, oscillator: { type: "sine" }, envelope: { attack: 0.001, decay: 1.2, sustain: 0, release: 0.3 } }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(transposer("A0", r.hauteur), "4n", temps, force)
  },
  snare808: {
    nom: "SNARE 808", noteMidi: 40, decay: 0.28, filtre: 900,
    creer: () => bruitFiltre("highpass", 900, 0.7, 0.28),
    jouer: (synth, temps, force) => synth.triggerAttackRelease("8n", temps, force)
  },
  hat808: {
    nom: "HI-HAT 808", noteMidi: 44, decay: 0.035, metal: true,
    creer: () => new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.035, release: 0.01 }, harmonicity: 3.1, modulationIndex: 16, resonance: 7000, octaves: 1, volume: -18 }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(420 * Math.pow(2, (r.hauteur || 0) / 12), "32n", temps, force)
  },
  cloche808: {
    nom: "CLOCHE 808", noteMidi: 56, decay: 0.35,
    creer: () => new Tone.FMSynth({ harmonicity: 1.48, modulationIndex: 2, oscillator: { type: "square" }, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.1 }, modulationEnvelope: { attack: 0.001, decay: 0.2, sustain: 0 }, volume: -14 }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(transposer("C#5", r.hauteur), "16n", temps, force)
  },
  rim808: {
    nom: "RIM 808", noteMidi: 37, decay: 0.04,
    creer: () => new Tone.MembraneSynth({ pitchDecay: 0.005, octaves: 2, oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 }, volume: -6 }),
    jouer: (synth, temps, force, r) => synth.triggerAttackRelease(transposer("E5", r.hauteur), "32n", temps, force)
  }
};

const REGLAGES_BATTERIE_DEFAUT = { hauteur: 0, longueur: 1, ton: 0.5 };

// Applique longueur et ton à un son de batterie déjà créé
function appliquerReglagesBatterie(piste, source) {
  const def = BATTERIE[piste.instrument];
  const r = piste.batterie || REGLAGES_BATTERIE_DEFAUT;
  sansPlanter(() => {
    if (source.envelope) source.envelope.decay = def.decay * r.longueur;
    if (def.filtre && source.sortie) source.sortie.frequency.value = def.filtre * Math.pow(2, (r.ton - 0.5) * 4);
    if (def.metal) source.resonance = Math.max(800, 4000 * Math.pow(2, (r.ton - 0.5) * 3));
  });
}


/* =========================================================
   MODULE : SYNTHÉS MÉLODIQUES (joués par le piano roll)
   PolySynth = peut jouer plusieurs notes en même temps (accords).
   "octave" = note affichée en premier dans le piano roll.
   ========================================================= */
const SYNTHES = {
  basse: {
    nom: "BASSE", octave: 36,
    creer: () => new Tone.MonoSynth({
      oscillator: { type: "sawtooth" },
      filter: { Q: 2, type: "lowpass" },
      filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.2, baseFrequency: 80, octaves: 3 },
      envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.15 },
      volume: -8
    })
  },
  subbasse: {
    nom: "SUB-BASSE", octave: 36,
    creer: () => new Tone.MonoSynth({
      oscillator: { type: "sine" },
      filter: { type: "lowpass", Q: 0 },
      filterEnvelope: { baseFrequency: 400, octaves: 0 },
      envelope: { attack: 0.01, decay: 0.3, sustain: 0.9, release: 0.25 },
      volume: -4
    })
  },
  lead: {
    nom: "LEAD", octave: 60,
    creer: () => new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fatsawtooth", count: 3, spread: 20 },
      envelope: { attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.3 },
      volume: -16
    })
  },
  nappe: {
    nom: "NAPPE", octave: 55,
    creer: () => new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fattriangle", count: 3, spread: 30 },
      envelope: { attack: 0.4, decay: 0.3, sustain: 0.8, release: 1.5 },
      volume: -16
    })
  },
  cordes: {
    nom: "CORDES", octave: 55,
    creer: () => new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fatsawtooth", count: 5, spread: 40 },
      envelope: { attack: 0.25, decay: 0.2, sustain: 0.9, release: 1 },
      volume: -22
    })
  },
  pluck: {
    nom: "PLUCK", octave: 60,
    creer: () => new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.002, decay: 0.3, sustain: 0, release: 0.3 },
      volume: -8
    })
  },
  keys: {
    nom: "KEYS", octave: 55,
    creer: () => new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3, modulationIndex: 10,
      envelope: { attack: 0.01, decay: 0.6, sustain: 0.2, release: 0.8 },
      modulationEnvelope: { attack: 0.01, decay: 0.3, sustain: 0.1, release: 0.5 },
      volume: -14
    })
  },
  cloches: {
    nom: "CLOCHES", octave: 72,
    creer: () => new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3.01, modulationIndex: 14,
      envelope: { attack: 0.001, decay: 1.2, sustain: 0, release: 1.2 },
      modulationEnvelope: { attack: 0.002, decay: 0.8, sustain: 0, release: 0.5 },
      volume: -16
    })
  }
};

const enFrequence = midi => Tone.Frequency(midi, "midi").toFrequency();

/* Réglages personnels d'un synthé (fenêtre MIXEUR, section SYNTHÉ).
   Un réglage absent = celui du préréglage d'origine. */
const ONDES = [["", "d'origine"], ["sine", "sinus"], ["triangle", "triangle"], ["square", "carrée"], ["sawtooth", "dent de scie"], ["fatsawtooth", "scie épaisse"], ["fatsquare", "carrée épaisse"]];

function appliquerReglagesSynthe(piste, source) {
  const r = piste.synth || {};
  const options = {};
  if (r.onde) options.oscillator = { type: r.onde };
  const env = {};
  ["attack", "decay", "sustain", "release"].forEach(k => { if (typeof r[k] === "number") env[k] = r[k]; });
  if (Object.keys(env).length) options.envelope = env;
  if (typeof r.detune === "number") options.detune = r.detune;
  if (Object.keys(options).length) sansPlanter(() => source.set(options));
}

// Un synthé "à une voix" (basse, sub-basse) ne peut jouer qu'une note à la fois
const estPolyphonique = synth => synth instanceof Tone.PolySynth || synth instanceof Tone.Sampler;

/* Tone.js refuse de démarrer un son "avant" le précédent sur un synthé à une voix
   (ex : clic d'écoute pendant la lecture). Sans protection, l'erreur coupait
   tous les autres sons du même pas. On l'attrape et on continue. */
function sansPlanter(action) {
  try { action(); } catch (e) { console.warn("Son ignoré :", e.message); }
}

function jouerNote(synth, midi, duree, temps, force = 0.8) {
  sansPlanter(() => synth.triggerAttackRelease(enFrequence(midi), duree, temps, force));
}

// Note tenue (clavier, MIDI) : on l'attaque, puis on la relâche plus tard
function attaquerNote(synth, midi, force = 0.8) {
  sansPlanter(() => synth.triggerAttack(enFrequence(midi), Tone.now(), force));
}
function relacherNote(synth, midi) {
  sansPlanter(() => {
    if (estPolyphonique(synth)) synth.triggerRelease(enFrequence(midi), Tone.now());
    else synth.triggerRelease(Tone.now());
  });
}

function nomNote(midi) {
  return NOMS_NOTES[midi % 12] + (Math.floor(midi / 12) - 1);
}
