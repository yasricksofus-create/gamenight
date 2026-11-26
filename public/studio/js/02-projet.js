/* MAX Studio — 02-projet.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : ÉTAT DU PROJET
   - pistes   : les instruments (réglages de mixage inclus)
   - patterns : pour chaque piste,
       grilles[idPiste] = 64 cases, 0 = rien, sinon la force (0.4 à 1)
       notes[idPiste]   = liste de notes { pas, note, duree, force }
   - arrangement : les blocs de la playlist, de deux sortes :
       bloc de pattern : { ligne, mesure, patternId }
       clip audio      : { ligne, mesure, pisteId, longueur (en mesures), mode, id }
         (un sample joué en continu ; mode "une" = une fois, "boucle" = répété,
          "tempo" = étiré pour remplir exactement le bloc)
   ========================================================= */
let compteurId = 0;
function nouvelId(prefixe) {
  compteurId++;
  return prefixe + "-" + Date.now().toString(36) + "-" + compteurId;
}

// Couleurs proposées pour les pistes (une nouvelle piste prend la suivante)
const PALETTE_PISTES = ["#ff2a55", "#f5e400", "#00e5ff", "#39ff88", "#b066ff", "#ff8a00", "#ff4fd8", "#4f7dff", "#b6ff1a", "#e8f6ff"];

function couleurSuivante() {
  // "projet" n'existe pas encore pendant la création du tout premier projet : on prend la 1re couleur
  try { return PALETTE_PISTES[projet.pistes.length % PALETTE_PISTES.length]; } catch (e) { return PALETTE_PISTES[0]; }
}

function nouvellePiste(champs) {
  return Object.assign({
    id: nouvelId("piste"),
    couleur: couleurSuivante(),
    nom: "",            // nom personnalisé (vide = nom de l'instrument)
    volume: 0,          // dB
    pan: 0,             // -1 gauche … 1 droite
    mute: false,
    solo: false,
    eq: { grave: 0, medium: 0, aigu: 0 },   // dB
    filtre: 100,        // filtre passe-bas, 0 à 100 (100 = ouvert)
    comp: false,
    reverb: 0,          // quantité envoyée vers la reverb (0 à 1)
    delay: 0,
    // Réglages propres aux samples
    pitch: 0,           // en demi-tons
    debut: 0,           // début de lecture (0 à 1 de la longueur)
    fin: 1,             // fin de lecture
    inverse: false,
    melodique: false,   // true = sample joué au piano roll, à différentes hauteurs
    humain: 0,          // 0 à 1 : petites variations de timing et de force ("humaniser")
    disto: 0,           // distorsion (0 = éteinte)
    chorus: 0,          // chorus (0 = éteint)
    sidechain: { source: "", quantite: 0.6 },   // piste qui fait baisser celle-ci
    synth: {},          // réglages personnels d'un synthé (vide = préréglage)
    batterie: { hauteur: 0, longueur: 1, ton: 0.5 },   // réglages d'un son de batterie
    arp: { mode: "", vitesse: "16n", octaves: 1 }   // arpégiateur (mode vide = éteint)
  }, champs);
}

function nouveauPattern(nom) {
  return {
    id: nouvelId("pattern"), nom, longueur: 16,
    triolets: false,
    grilles: {},   // grilles[idPiste] = force de chaque pas (0 = rien)
    probas: {},    // probas[idPiste]  = chance que le pas joue (1 = toujours)
    notes: {},
    autos: []      // courbes d'automation : { idPiste, param, valeurs[64] (null = pas de changement) }
  };
}

function projetVide() {
  return {
    app: "MAX Studio",
    format: 6,
    mode: "pattern",
    arrangement: [],
    bpm: 120,
    swing: 0,
    metronome: false,
    volumeMetronome: -12,
    master: -4,
    reverbTaille: 2.8,   // durée de la reverb, en secondes
    delayRetour: 0.35,   // répétitions du delay (0 à 0.85)
    boucle: { debut: 0, fin: 0, active: false },   // zone de la playlist à rejouer en boucle (en mesures)
    lignes: [],          // noms des lignes de la playlist ("" = LIGNE n)
    pistes: Object.keys(BATTERIE).filter(cle => !cle.endsWith("808")).map((cle, i) => nouvellePiste({ type: "batterie", instrument: cle, couleur: PALETTE_PISTES[i % PALETTE_PISTES.length] })),
    patterns: [nouveauPattern("A")],
    patternActif: 0,
    samples: {}   // samples[id] = { nom, source, auteur, licence, mime, donnees (base64) }
  };
}

let projet = projetVide();
const buffers = {};          // sons décodés : buffers[idSample]
const buffersInverses = {};  // copies à l'envers, fabriquées à la demande

function patternActif() { return projet.patterns[projet.patternActif]; }
function patternParId(id) { return projet.patterns.find(p => p.id === id); }
function pisteParId(id) { return projet.pistes.find(p => p.id === id); }

const GRILLE_VIDE = Object.freeze(new Array(PAS_MAX).fill(0));

// Lecture seule : ne crée rien (corrige les grilles vides ajoutées au simple affichage)
function grilleDe(pattern, piste) {
  return pattern.grilles[piste.id] || GRILLE_VIDE;
}

// Écriture d'une case (crée la grille seulement si besoin)
function ecrireCase(pattern, piste, pas, force) {
  if (!pattern.grilles[piste.id]) pattern.grilles[piste.id] = new Array(PAS_MAX).fill(0);
  pattern.grilles[piste.id][pas] = force;
}

function notesDe(pattern, piste) {
  return pattern.notes[piste.id] || [];
}

function notesModifiables(pattern, piste) {
  if (!pattern.notes[piste.id]) pattern.notes[piste.id] = [];
  return pattern.notes[piste.id];
}

const estMelodique = piste => piste.type === "synthe" || (piste.type === "sample" && piste.melodique);

function nomParDefaut(piste) {
  if (piste.type === "batterie") return BATTERIE[piste.instrument].nom;
  if (piste.type === "synthe") return SYNTHES[piste.instrument].nom;
  const s = projet.samples[piste.sampleId];
  return s ? s.nom.toUpperCase() : "SAMPLE ?";
}

function nomPiste(piste) { return piste.nom ? piste.nom.toUpperCase() : nomParDefaut(piste); }

const NB_LIGNES_PLAYLIST = 8;
const COULEURS_PATTERNS = ["#f5e400", "#00e5ff", "#ff2a55", "#b066ff", "#39ff88", "#ff8a00", "#ff4fd8", "#4f7dff"];
function couleurPattern(id) {
  const i = projet.patterns.findIndex(p => p.id === id);
  return COULEURS_PATTERNS[Math.max(0, i) % COULEURS_PATTERNS.length];
}

// Un pattern occupe au moins 1 mesure dans la playlist ; s'il est plus court, il y est rejoué
function mesuresDe(pattern) { return Math.max(1, Math.ceil(unitesDe(pattern) / UNITES_PAR_MESURE)); }

// Un bloc de la playlist est-il un clip audio (et pas un pattern) ?
const estClip = b => Boolean(b && b.pisteId);

// Longueur d'un bloc en mesures (0 si son pattern ou sa piste n'existe plus)
function mesuresBloc(b) {
  if (estClip(b)) return pisteParId(b.pisteId) ? b.longueur : 0;
  const pat = patternParId(b.patternId);
  return pat ? mesuresDe(pat) : 0;
}

// Fin du morceau, en unités (0 si la playlist est vide)
function finMorceau() {
  let fin = 0;
  projet.arrangement.forEach(b => {
    const m = mesuresBloc(b);
    if (m) fin = Math.max(fin, (b.mesure + m) * UNITES_PAR_MESURE);
  });
  return fin;
}

// Zone de boucle valide ? (mode MORCEAU)
const boucleActive = () => projet.boucle.active && projet.boucle.fin > projet.boucle.debut;
