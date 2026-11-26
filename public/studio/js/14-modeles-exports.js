/* MAX Studio — 14-modeles-exports.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : MODÈLES DE PROJET (trap, house, lo-fi)
   Des projets de départ originaux, écrits ici en code.
   Une grille = la liste des pas allumés ; une note = [pas, note MIDI, durée].
   ========================================================= */
function grille(pas, force = 1) {
  const g = new Array(PAS_MAX).fill(0);
  pas.forEach(p => { if (Array.isArray(p)) g[p[0]] = p[1]; else g[p] = force; });
  return g;
}
const notes = liste => liste.map(([pas, note, duree, force = 0.8]) => ({ pas, note, duree, force }));
// Un accord posé sur un pas : chaque note de l'accord dure "duree" pas
const accord = (pas, liste, duree, force = 0.7) => liste.map(note => [pas, note, duree, force]);

const MODELES = {
  trap: () => ({
    nom: "Trap", bpm: 140, swing: 0,
    pistes: [
      { id: "k", type: "batterie", instrument: "kick808", couleur: "#ff2a55", batterie: { hauteur: 0, longueur: 1.4, ton: 0.5 } },
      { id: "s", type: "batterie", instrument: "clap", couleur: "#f5e400", reverb: 0.2 },
      { id: "h", type: "batterie", instrument: "hat808", couleur: "#00e5ff", humain: 0.3 },
      { id: "o", type: "batterie", instrument: "hho", couleur: "#39ff88", volume: -6 },
      { id: "b", type: "synthe", instrument: "subbasse", couleur: "#b066ff", sidechain: { source: "", quantite: 0 } },
      { id: "m", type: "synthe", instrument: "cloches", couleur: "#ff4fd8", reverb: 0.35, delay: 0.25, filtre: 85 }
    ],
    patterns: [
      { id: "p1", nom: "INTRO", longueur: 16, grilles: { h: grille([0, 2, 4, 6, 8, 10, 12, 14]) },
        notes: { m: notes([[0, 75, 2], [3, 72, 2], [6, 70, 2], [8, 75, 2], [11, 77, 2], [14, 72, 2]]) } },
      { id: "p2", nom: "COUPLET", longueur: 16,
        grilles: {
          k: grille([0, 7, 10]), s: grille([4, 12]), o: grille([[14, 0.6]]),
          h: grille([0, 2, 4, 6, 8, [9, 0.5], 10, [11, 0.5], 12, 14, [15, 0.4]])
        },
        probas: { h: [...Array(PAS_MAX).keys()].map(i => (i === 9 || i === 11 || i === 15 ? 0.5 : 1)) },
        notes: { b: notes([[0, 36, 6, 1], [7, 36, 3, 0.9], [10, 39, 5, 0.9]]), m: notes([[0, 75, 2], [3, 72, 2], [6, 70, 2], [8, 75, 2], [11, 77, 2], [14, 72, 2]]) } }
    ],
    arrangement: [
      { ligne: 0, mesure: 0, patternId: "p1" }, { ligne: 0, mesure: 1, patternId: "p1" },
      { ligne: 0, mesure: 2, patternId: "p2" }, { ligne: 0, mesure: 3, patternId: "p2" }, { ligne: 0, mesure: 4, patternId: "p2" }, { ligne: 0, mesure: 5, patternId: "p2" }
    ],
    lignes: ["TRAP"]
  }),

  house: () => ({
    nom: "House", bpm: 124, swing: 0.1,
    pistes: [
      { id: "k", type: "batterie", instrument: "kick", couleur: "#ff2a55", comp: true },
      { id: "c", type: "batterie", instrument: "clap", couleur: "#f5e400", reverb: 0.25 },
      { id: "o", type: "batterie", instrument: "hho", couleur: "#00e5ff" },
      { id: "h", type: "batterie", instrument: "hhf", couleur: "#39ff88", volume: -4, humain: 0.25 },
      { id: "b", type: "synthe", instrument: "basse", couleur: "#b066ff", sidechain: { source: "k", quantite: 0.7 } },
      { id: "a", type: "synthe", instrument: "keys", couleur: "#ff8a00", reverb: 0.3, sidechain: { source: "k", quantite: 0.5 } }
    ],
    patterns: [
      { id: "p1", nom: "GROOVE", longueur: 16,
        grilles: { k: grille([0, 4, 8, 12]), c: grille([4, 12]), o: grille([2, 6, 10, 14]), h: grille([[1, 0.4], [3, 0.6], [5, 0.4], [7, 0.6], [9, 0.4], [11, 0.6], [13, 0.4], [15, 0.6]]) },
        notes: { b: notes([[2, 38, 1], [6, 38, 1], [10, 41, 1], [14, 43, 1]]) } },
      { id: "p2", nom: "ACCORDS", longueur: 32, grilles: {},
        notes: { a: notes([...accord(0, [62, 65, 69], 3), ...accord(6, [62, 65, 69], 2), ...accord(16, [60, 64, 67], 3), ...accord(22, [60, 64, 67], 2)]) } }
    ],
    arrangement: [
      { ligne: 0, mesure: 0, patternId: "p1" }, { ligne: 0, mesure: 1, patternId: "p1" }, { ligne: 0, mesure: 2, patternId: "p1" }, { ligne: 0, mesure: 3, patternId: "p1" },
      { ligne: 1, mesure: 2, patternId: "p2" }
    ],
    lignes: ["RYTHME", "ACCORDS"]
  }),

  lofi: () => ({
    nom: "Lo-fi", bpm: 82, swing: 0.35,
    pistes: [
      { id: "k", type: "batterie", instrument: "kick", couleur: "#ff8a00", filtre: 80, humain: 0.4, batterie: { hauteur: -2, longueur: 1.2, ton: 0.3 } },
      { id: "s", type: "batterie", instrument: "snare", couleur: "#f5e400", filtre: 70, humain: 0.4, reverb: 0.3, batterie: { hauteur: 0, longueur: 1.3, ton: 0.25 } },
      { id: "h", type: "batterie", instrument: "hhf", couleur: "#e8f6ff", filtre: 75, humain: 0.5, volume: -6 },
      { id: "a", type: "synthe", instrument: "keys", couleur: "#ff4fd8", filtre: 65, humain: 0.4, reverb: 0.35, chorus: 0.3 },
      { id: "b", type: "synthe", instrument: "basse", couleur: "#b066ff", filtre: 70 }
    ],
    patterns: [
      { id: "p1", nom: "BOUCLE", longueur: 32,
        grilles: {
          k: grille([0, 10, 16, 23, 26]), s: grille([8, 24]),
          h: grille([0, 4, 8, [11, 0.5], 12, 16, 20, 24, [27, 0.5], 28])
        },
        // Cmaj7 – Am7 – Dm7 – G7 (une mesure = 16 pas, chaque accord dure 2 temps)
        notes: {
          a: notes([...accord(0, [60, 64, 67, 71], 7), ...accord(8, [57, 60, 64, 67], 7), ...accord(16, [62, 65, 69, 72], 7), ...accord(24, [55, 59, 62, 65], 7)]),
          b: notes([[0, 36, 6], [8, 33, 6], [16, 38, 6], [24, 31, 6]])
        } }
    ],
    arrangement: [{ ligne: 0, mesure: 0, patternId: "p1" }, { ligne: 0, mesure: 2, patternId: "p1" }],
    lignes: ["CHILL"]
  })
};

async function chargerModele(cle) {
  const m = MODELES[cle]();
  const donnees = Object.assign(projetVide(), {
    bpm: m.bpm, swing: m.swing, mode: "morceau", arrangement: m.arrangement, lignes: m.lignes,
    pistes: m.pistes, patterns: m.patterns, patternActif: 0, samples: {}
  });
  await chargerDonnees(donnees, "modèle " + m.nom);
  afficherMessage(`Modèle ${m.nom} chargé (${m.bpm} BPM). Appuie sur Espace pour l'écouter, puis modifie tout ce que tu veux.`, false, 7000);
}

// Charger un modèle remplace le projet : on demande de cliquer deux fois
let confirmationModele = null;
function demanderModele(bouton, cle) {
  if (confirmationModele === bouton) {
    confirmationModele = null;
    chargerModele(cle);
    return;
  }
  confirmationModele = bouton;
  const texte = bouton.textContent;
  bouton.textContent = "REMPLACER LE PROJET ?";
  bouton.classList.add("actif");
  setTimeout(() => { if (confirmationModele === bouton) confirmationModele = null; bouton.textContent = texte; bouton.classList.remove("actif"); }, 3000);
}


/* =========================================================
   MODULE : PRÉRÉGLAGES DE MIXAGE (une piste à la fois)
   ========================================================= */
const PRESETS_MIX = {
  neutre: { nom: "Neutre", r: { eq: { grave: 0, medium: 0, aigu: 0 }, filtre: 100, comp: false, reverb: 0, delay: 0, disto: 0, chorus: 0, pan: 0 } },
  punchy: { nom: "Punchy", r: { eq: { grave: 3, medium: -2, aigu: 2 }, comp: true } },
  doux: { nom: "Doux", r: { eq: { grave: 0, medium: 0, aigu: -4 }, filtre: 78, reverb: 0.2 } },
  lointain: { nom: "Lointain", r: { filtre: 62, reverb: 0.55, delay: 0.2, volume: -4 } },
  radio: { nom: "Radio", r: { eq: { grave: -12, medium: 6, aigu: -6 }, filtre: 72, disto: 0.2 } },
  large: { nom: "Large", r: { chorus: 0.4, reverb: 0.25 } },
  sature: { nom: "Saturé", r: { disto: 0.45, comp: true, eq: { grave: 2, medium: 0, aigu: -2 } } }
};

function appliquerPresetMix(piste, cle) {
  const r = PRESETS_MIX[cle].r;
  Object.entries(r).forEach(([k, v]) => { piste[k] = typeof v === "object" ? Object.assign({}, v) : v; });
  reconstruirePiste(piste);
  construireMixeur();
  noterChangement(false);
  afficherMessage(`Préréglage « ${PRESETS_MIX[cle].nom} » appliqué à ${nomPiste(piste)}.`, false, 2500);
}


/* =========================================================
   MODULE : EXPORT MIDI (.mid)
   Un fichier MIDI ne contient pas de son : seulement les notes et les coups.
   On peut l'ouvrir dans un autre logiciel de musique.
   La batterie va sur le canal 10 (la batterie standard du MIDI).
   ========================================================= */
const PROGRAMMES_GM = { basse: 38, subbasse: 38, lead: 81, nappe: 89, cordes: 48, pluck: 45, keys: 4, cloches: 14 };
const TICKS_PAR_UNITE = 8;   // 96 ticks par temps / 12 unités par temps

function longueurVariable(n) {   // le format MIDI écrit les durées sur 1 à 4 octets
  const octets = [n & 0x7f];
  while ((n >>= 7)) octets.unshift((n & 0x7f) | 0x80);
  return octets;
}

function pisteMidi(evenements, nom) {
  const texte = [...new TextEncoder().encode(nom)].slice(0, 60);
  const donnees = [0x00, 0xff, 0x03, texte.length, ...texte];
  evenements.sort((a, b) => a.tick - b.tick || a.ordre - b.ordre);
  let dernier = 0;
  evenements.forEach(e => { donnees.push(...longueurVariable(e.tick - dernier), ...e.octets); dernier = e.tick; });
  donnees.push(0x00, 0xff, 0x2f, 0x00);
  const l = donnees.length;
  return [0x4d, 0x54, 0x72, 0x6b, (l >>> 24) & 255, (l >>> 16) & 255, (l >>> 8) & 255, l & 255, ...donnees];
}

function construireMidi() {
  const [debutU, finU] = zoneAExporter();
  const parPiste = {};
  projet.pistes.forEach(p => { parPiste[p.id] = []; });
  const canaux = {};
  let canalLibre = 0;
  projet.pistes.forEach(p => {
    if (!estMelodique(p)) canaux[p.id] = 9;
    else { canaux[p.id] = canalLibre === 9 ? 10 : canalLibre; canalLibre = Math.min(15, canaux[p.id] + 1); }
  });
  const ajouterNote = (piste, u, note, duree, force) => {
    const canal = canaux[piste.id], tick = (u - debutU) * TICKS_PAR_UNITE;
    const v = Math.max(1, Math.min(127, Math.round(force * 127)));
    parPiste[piste.id].push({ tick, ordre: 1, octets: [0x90 | canal, note, v] });
    parPiste[piste.id].push({ tick: tick + Math.max(1, Math.round(duree * TICKS_PAR_UNITE)), ordre: 0, octets: [0x80 | canal, note, 0] });
  };
  // Même logique que la lecture : on parcourt le temps unité par unité
  const lireUnite = (pattern, r, u) => {
    const ups = upsDe(pattern);
    if (r % ups !== 0) return;
    const pas = r / ups;
    projet.pistes.forEach(piste => {
      if (piste.mute) return;
      if (estMelodique(piste)) {
        (pattern.notes[piste.id] || []).filter(n => n.pas === pas).forEach(n => ajouterNote(piste, u, n.note, n.duree * ups, n.force || 0.8));
      } else {
        const force = (pattern.grilles[piste.id] || GRILLE_VIDE)[pas];
        if (force > 0) ajouterNote(piste, u, piste.type === "batterie" ? BATTERIE[piste.instrument].noteMidi : 60, ups, force);
      }
    });
  };
  for (let u = debutU; u < finU; u++) {
    if (projet.mode === "morceau") {
      projet.arrangement.forEach(bloc => {
        const pattern = patternParId(bloc.patternId);
        if (!pattern) return;
        const relatif = u - bloc.mesure * UNITES_PAR_MESURE;
        if (relatif >= 0 && relatif < mesuresDe(pattern) * UNITES_PAR_MESURE) lireUnite(pattern, relatif % unitesDe(pattern), u);
      });
    } else lireUnite(patternActif(), u % unitesDe(patternActif()), u);
  }

  // Piste 0 : tempo et signature (4/4)
  const microsecondes = Math.round(60000000 / projet.bpm);
  const pistes = [pisteMidi([
    { tick: 0, ordre: 0, octets: [0xff, 0x51, 0x03, (microsecondes >> 16) & 255, (microsecondes >> 8) & 255, microsecondes & 255] },
    { tick: 0, ordre: 0, octets: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] }
  ], "MAX Studio")];
  projet.pistes.forEach(p => {
    if (!parPiste[p.id].length) return;
    const ev = parPiste[p.id];
    if (p.type === "synthe") ev.push({ tick: 0, ordre: -1, octets: [0xc0 | canaux[p.id], PROGRAMMES_GM[p.instrument] || 0] });
    pistes.push(pisteMidi(ev, nomPiste(p)));
  });
  const entete = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (pistes.length >> 8) & 255, pistes.length & 255, 0, 96];
  return new Uint8Array([...entete, ...pistes.flat()]);
}

async function exporterMidi() {
  if (!exportPossible()) return;
  const midi = construireMidi();
  const nom = nomExport();
  if (await trouverOutilTelechargement()) await telecharger(nom + "-midi.zip", creerZip([{ nom: nom + ".mid", contenu: midi.buffer }]));
  else await telecharger(nom + ".mid", new Blob([midi], { type: "audio/midi" }));
}


/* =========================================================
   MODULE : EXPORT MP3
   Utilise la bibliothèque libre « lamejs » (licence LGPL-3.0), chargée
   depuis internet seulement quand on en a besoin. La LGPL autorise
   à l'utiliser telle quelle dans un projet, sans changer ta licence.
   ========================================================= */
const ADRESSE_LAMEJS = "https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js";

function chargerLamejs() {
  if (window.lamejs) return Promise.resolve();
  return new Promise((ok, ko) => {
    const script = document.createElement("script");
    script.src = ADRESSE_LAMEJS;
    script.onload = () => (window.lamejs ? ok() : ko(new Error("bibliothèque mp3 illisible")));
    script.onerror = () => ko(new Error("impossible de télécharger l'encodeur mp3 (connexion internet ?)"));
    document.head.appendChild(script);
  });
}

async function encoderMp3(audioBuffer, progression) {
  const enEntiers = canal => {
    const d = audioBuffer.getChannelData(Math.min(canal, audioBuffer.numberOfChannels - 1));
    const r = new Int16Array(d.length);
    for (let i = 0; i < d.length; i++) { const v = Math.max(-1, Math.min(1, d[i])); r[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    return r;
  };
  const gauche = enEntiers(0), droite = enEntiers(1);
  const encodeur = new lamejs.Mp3Encoder(2, audioBuffer.sampleRate, 192);
  const morceaux = [];
  const TAILLE = 1152;
  for (let i = 0; i < gauche.length; i += TAILLE) {
    const bloc = encodeur.encodeBuffer(gauche.subarray(i, i + TAILLE), droite.subarray(i, i + TAILLE));
    if (bloc.length) morceaux.push(new Uint8Array(bloc));
    if (i % (TAILLE * 200) === 0) { progression(i / gauche.length); await attendre(0); }
  }
  const fin = encodeur.flush();
  if (fin.length) morceaux.push(new Uint8Array(fin));
  return new Blob(morceaux, { type: "audio/mpeg" });
}

async function exporterMp3() {
  if (!exportPossible()) return;
  await avecVoile(async () => {
    afficherProgression("CHARGEMENT DE L'ENCODEUR MP3…", 0.05);
    await chargerLamejs();
    afficherProgression("CALCUL DU SON…", 0.1);
    const audio = await rendreAudio(projet.pistes.map(p => p.id), false);
    const mp3 = await encoderMp3(audio, f => afficherProgression("ENCODAGE MP3…", 0.4 + f * 0.6));
    const nom = nomExport();
    if (await trouverOutilTelechargement()) await telecharger(nom + "-mp3.zip", creerZip([{ nom: nom + ".mp3", contenu: await mp3.arrayBuffer() }]));
    else await telecharger(nom + ".mp3", mp3);
  });
}


/* =========================================================
   MODULE : PARTAGE PAR CODE
   Le projet (sans les samples, trop lourds) est compressé en un code texte
   à copier-coller (message, mail…). La personne colle le code dans
   « OUVRIR CE CODE » et retrouve le projet.
   ========================================================= */
const PREFIXE_CODE = "MAXS1:";

async function compresserTexte(texte) {
  const flux = new Blob([texte]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const octets = new Uint8Array(await new Response(flux).arrayBuffer());
  let binaire = "";
  octets.forEach(o => { binaire += String.fromCharCode(o); });
  return btoa(binaire).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function decompresserTexte(code) {
  const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
  const binaire = atob(b64 + "===".slice((b64.length + 3) % 4));
  const octets = Uint8Array.from(binaire, c => c.charCodeAt(0));
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(flux).text();
}

async function creerCodePartage() {
  const zone = document.getElementById("code-partage");
  if (typeof CompressionStream === "undefined") { afficherMessage("Ce navigateur est trop ancien pour créer un code.", true); return; }
  const code = PREFIXE_CODE + await compresserTexte(JSON.stringify(projetPourFichier(false)));
  zone.value = code;
  zone.select();
  const avecSamples = Object.keys(samplesUtilises()).length;
  try {
    await navigator.clipboard.writeText(code);
    afficherMessage(`Code copié (${Math.round(code.length / 1024 * 10) / 10} Ko) : colle-le dans un message.` + (avecSamples ? " Les samples ne sont pas dans le code : envoie-les à part, ou partage plutôt le .json." : ""), false, 8000);
  } catch (e) {
    afficherMessage("Code créé : sélectionne-le dans la case et copie-le (Ctrl+C).", false, 6000);
  }
}

async function ouvrirCodePartage() {
  const code = document.getElementById("code-partage").value.trim();
  if (!code.startsWith(PREFIXE_CODE)) { afficherMessage("Ce n'est pas un code MAX Studio (il doit commencer par MAXS1:).", true); return; }
  try {
    const donnees = JSON.parse(await decompresserTexte(code.slice(PREFIXE_CODE.length)));
    await chargerDonnees(donnees, "code partagé");
  } catch (e) {
    afficherMessage("Code abîmé ou incomplet : vérifie que tout a été copié.", true);
  }
}

function activerLot4() {
  relier("bouton-midi-export", "click", exporterMidi);
  relier("bouton-mp3", "click", exporterMp3);
  relier("bouton-creer-code", "click", creerCodePartage);
  relier("bouton-ouvrir-code", "click", ouvrirCodePartage);
  document.querySelectorAll("[data-modele]").forEach(b => b.addEventListener("click", () => demanderModele(b, b.dataset.modele)));
}
