/* MAX Studio — 03-moteur-audio.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : SOURCES SONORES + CHAÎNE DE MIXAGE
     source → EQ → filtre → [compresseur] → canal (volume, pan, mute, solo)
                                              ├→ haut-parleurs
                                              ├→ vumètre
                                              ├→ envoi reverb → reverb partagée
                                              └→ envoi delay  → delay partagé
   ========================================================= */
// Le son d'un sample, à l'endroit ou à l'envers
function bufferPour(piste) {
  const original = buffers[piste.sampleId];
  if (!original || !piste.inverse) return original;
  if (!buffersInverses[piste.sampleId]) {
    // On fabrique une copie retournée (l'original sert peut-être à d'autres pistes)
    const brut = original.get();
    const copie = Tone.context.rawContext.createBuffer(brut.numberOfChannels, brut.length, brut.sampleRate);
    for (let c = 0; c < brut.numberOfChannels; c++) {
      copie.getChannelData(c).set(brut.getChannelData(c).slice().reverse());
    }
    buffersInverses[piste.sampleId] = new Tone.ToneAudioBuffer(copie);
  }
  return buffersInverses[piste.sampleId];
}

function creerSource(piste) {
  if (piste.type === "batterie") { const s = BATTERIE[piste.instrument].creer(); appliquerReglagesBatterie(piste, s); return s; }
  if (piste.type === "synthe") { const s = SYNTHES[piste.instrument].creer(); appliquerReglagesSynthe(piste, s); return s; }
  const buffer = bufferPour(piste);
  if (piste.melodique) {
    // Sampler : rejoue le sample plus aigu ou plus grave selon la note
    return new Tone.Sampler({ urls: { C4: buffer }, release: 0.3 });
  }
  const lecteur = new Tone.Player({ url: buffer, fadeIn: 0.002, fadeOut: 0.008 });   // les fondus évitent les "clics"
  lecteur.playbackRate = Math.pow(2, piste.pitch / 12);
  return lecteur;
}

// Déclenche un coup de batterie ou de sample (pas les notes)
function jouerSource(piste, source, temps, force = 1) {
  sansPlanter(() => jouerSourceBrut(piste, source, temps, force));
}

function jouerSourceBrut(piste, source, temps, force) {
  if (piste.type === "batterie") {
    BATTERIE[piste.instrument].jouer(source, temps, force, piste.batterie || REGLAGES_BATTERIE_DEFAUT);
  } else if (piste.type === "sample" && !piste.melodique && source.loaded) {
    const duree = source.buffer.duration;
    const debut = Math.min(piste.debut, piste.fin - 0.01) * duree;
    const longueur = Math.max(0.01, (piste.fin - piste.debut) * duree);
    source.volume.setValueAtTime(Tone.gainToDb(force), temps);
    source.start(temps, debut, longueur);
  }
}

const tempsDelay = () => (60 / projet.bpm) * 0.75;   // croche pointée

function creerBus() {
  const reverb = new Tone.Reverb({ decay: projet.reverbTaille, preDelay: 0.02, wet: 1 }).toDestination();
  // maxDelay 2 s : à 40 BPM, la croche pointée dure 1,1 s (au-delà de la limite de 1 s par défaut)
  const delay = new Tone.FeedbackDelay({ delayTime: tempsDelay(), maxDelay: 2, feedback: projet.delayRetour, wet: 1 }).toDestination();
  return { reverb, delay };
}

// Filtre : 0-100 -> 40 Hz à 20 kHz (échelle "logarithmique", plus naturelle à l'oreille)
const enHertz = v => 40 * Math.pow(500, v / 100);

function brancherPiste(piste, chaine, bus, options = {}) {
  const source = creerSource(piste);
  const eq = new Tone.EQ3(piste.eq.grave, piste.eq.medium, piste.eq.aigu);
  const filtre = new Tone.Filter(enHertz(piste.filtre), "lowpass");
  const comp = new Tone.Compressor({ threshold: -24, ratio: 4, attack: 0.005, release: 0.15 });
  const canal = new Tone.Channel({
    volume: piste.volume, pan: piste.pan,
    mute: piste.mute, solo: options.ignorerSolo ? false : piste.solo
  }).toDestination();
  const envoiReverb = new Tone.Gain(piste.reverb);
  const envoiDelay = new Tone.Gain(piste.delay);
  // "ducker" : le volume baissé par le sidechain (1 = normal)
  const ducker = new Tone.Gain(1).connect(canal);
  (source.sortie || source).connect(eq);
  eq.connect(filtre);
  canal.connect(envoiReverb);
  canal.connect(envoiDelay);
  envoiReverb.connect(bus.reverb);
  envoiDelay.connect(bus.delay);
  const c = { source, eq, filtre, comp, canal, envoiReverb, envoiDelay, ducker, disto: null, chorus: null };
  if (options.vumetre) {
    c.vumetre = new Tone.Meter({ smoothing: 0.7 });
    canal.connect(c.vumetre);
  }
  routerChaine(c, piste);
  chaine[piste.id] = c;
}

/* Relie les effets de la piste dans l'ordre :
     filtre → [distorsion] → [chorus] → [compresseur] → ducker → canal
   Un effet réglé à 0 n'est même pas créé : il ne coûte rien au processeur. */
function routerChaine(c, piste) {
  if (piste.disto > 0 && !c.disto) c.disto = new Tone.Distortion({ distortion: piste.disto, oversample: "2x" });
  if (!(piste.disto > 0) && c.disto) { c.disto.dispose(); c.disto = null; }
  if (c.disto) c.disto.distortion = piste.disto;
  if (piste.chorus > 0 && !c.chorus) c.chorus = new Tone.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.7, wet: piste.chorus }).start();
  if (!(piste.chorus > 0) && c.chorus) { c.chorus.dispose(); c.chorus = null; }
  if (c.chorus) c.chorus.wet.value = piste.chorus;
  [c.filtre, c.disto, c.chorus, c.comp].forEach(n => { if (n) n.disconnect(); });
  const suite = [c.filtre, c.disto, c.chorus, piste.comp ? c.comp : null, c.ducker].filter(Boolean);
  for (let i = 0; i < suite.length - 1; i++) suite[i].connect(suite[i + 1]);
}

// Ancien nom, gardé pour le reste du code
function routerCompresseur(c, actif) {
  const piste = projet.pistes.find(p => chaines[p.id] === c);
  if (piste) { piste.comp = actif; routerChaine(c, piste); }
}

/* Sidechain : quand la piste "source" (souvent le kick) joue, les pistes
   qui l'écoutent baissent un court instant, puis remontent. */
function declencherSidechain(idSource, temps, chaine) {
  projet.pistes.forEach(p => {
    if (!p.sidechain || p.sidechain.source !== idSource || !(p.sidechain.quantite > 0)) return;
    const c = chaine[p.id];
    if (!c) return;
    sansPlanter(() => {
      const g = c.ducker.gain;
      g.cancelAndHoldAtTime(temps);
      g.linearRampToValueAtTime(1 - 0.92 * p.sidechain.quantite, temps + 0.008);
      g.linearRampToValueAtTime(1, temps + 0.008 + 0.22);
    });
  });
}

const chaines = {};   // lecture en direct : chaines[idPiste]
let bus = null;
let vumetreMaster = null, oscilloscope = null;

function configurerSortie(enDirect) {
  const sortie = Tone.getDestination();
  sortie.volume.value = projet.master;
  if (enDirect) {
    vumetreMaster = new Tone.Meter({ smoothing: 0.6 });
    oscilloscope = new Tone.Waveform(256);
    sortie.chain(new Tone.Limiter(-1), vumetreMaster, oscilloscope);   // les mesures laissent passer le son
  } else {
    sortie.chain(new Tone.Limiter(-1));
  }
}

function debrancherPiste(idPiste) {
  const c = chaines[idPiste];
  if (!c) return;
  if (c.source.sortie) c.source.sortie.dispose();
  ["source", "eq", "filtre", "comp", "canal", "envoiReverb", "envoiDelay", "vumetre", "ducker", "disto", "chorus"].forEach(cle => { if (c[cle]) c[cle].dispose(); });
  delete chaines[idPiste];
}

function brancherEnDirect(piste) { brancherPiste(piste, chaines, bus, { vumetre: true }); }

function reconstruirePiste(piste) {
  debrancherPiste(piste.id);
  brancherEnDirect(piste);
}

function reconstruireSons() {
  Object.keys(chaines).forEach(debrancherPiste);
  projet.pistes.forEach(brancherEnDirect);
}

// Coupe tout ce qui sonne encore (samples longs, notes tenues) — utilisé par STOP et PAUSE
function couperSons() {
  Object.values(chaines).forEach(({ source }) => {
    try {
      if (typeof source.releaseAll === "function") source.releaseAll();
      else if (source instanceof Tone.Player) { if (source.state === "started") source.stop(); }
      else if (typeof source.triggerRelease === "function") source.triggerRelease();
    } catch (e) { /* un son déjà arrêté : rien à faire */ }
  });
  arreterClips(chaines);
}


/* =========================================================
   MODULE : MÉTRONOME
   ========================================================= */
let synthMetronome = null;

function creerMetronome() {
  synthMetronome = new Tone.Synth({
    oscillator: { type: "square" },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
    volume: projet.volumeMetronome
  }).toDestination();
}

function jouerMetronome(unite, temps) {
  if (!projet.metronome || unite % UNITES_PAR_TEMPS !== 0) return;   // seulement sur les temps
  synthMetronome.triggerAttackRelease(unite % UNITES_PAR_MESURE === 0 ? "C6" : "C5", "32n", temps);
}
