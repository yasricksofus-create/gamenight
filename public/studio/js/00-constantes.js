/* =========================================================
   MAX Studio — v6.0
   Le code est rangé en plusieurs fichiers dans le dossier js/,
   chargés dans l'ordre de leurs numéros par index.html :
     00 constantes · 01 instruments · 02 projet · 03 moteur audio
     04 séquenceur · 05 transport · 06 patterns et pistes · 07 outils
     08 samples · 09 fichiers · 10 interface (fenêtres, icônes, thèmes)
     11 bibliothèque + Freesound · 12 tutos · 13 micro
     14 modèles + exports MIDI/mp3 + partage · 15 export audio + crédits
     16 à 19 interfaces (séquenceur, mixeur, piano roll, playlist)
     20 historique · 21 clavier + MIDI · 22 affichages · 99 démarrage
   Ce sont des scripts "classiques" (pas des modules ES) : ils partagent
   les mêmes variables, et la page s'ouvre même en double-cliquant dessus.
   ========================================================= */

const PAS_MAX = 64;                    // un pattern fait au maximum 64 pas
const LONGUEURS = [8, 16, 32, 64];            // pattern "normal" : des double-croches
const LONGUEURS_TRIOLETS = [12, 24, 48];     // pattern en triolets : 6 pas par temps

/* L'horloge avance par petites "unités" : 12 unités par temps (48 par mesure).
   Un pas normal (double-croche) = 3 unités ; un pas en triolet = 2 unités.
   C'est ce qui permet de mélanger patterns normaux et triolets. */
const UNITES_PAR_TEMPS = 12;
const UNITES_PAR_MESURE = 48;
const upsDe = pattern => (pattern.triolets ? 2 : 3);                 // unités par pas
const pasParTemps = pattern => (pattern.triolets ? 6 : 4);
const pasParPage = pattern => (pattern.triolets ? 12 : 16);         // le séquenceur affiche une page à la fois
const unitesDe = pattern => pattern.longueur * upsDe(pattern);
const TAILLE_MAX_SAMPLE = 10 * 1024 * 1024;   // 10 Mo par sample
const DUREE_MAX_EXPORT = 600;                 // 10 minutes : au-delà, risque de manquer de mémoire
const NOTE_BASSE = 24, NOTE_HAUTE = 96;       // piano roll : de C1 à C7
const VOLUME_MIN = -40;                        // volume minimum d'une piste (dB)
const NOMS_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Clips audio de la playlist (samples joués en continu)
const LONGUEUR_CLIP_MAX = 128;   // en mesures
const MODES_CLIP = {
  une:    { nom: "UNE FOIS",   aide: "Le sample est joué une fois, à sa vitesse normale. Il s'arrête à la fin du bloc ou du son." },
  boucle: { nom: "BOUCLE",     aide: "Le sample recommence dès qu'il est fini, jusqu'à la fin du bloc. Idéal pour une nappe ou une ambiance." },
  tempo:  { nom: "CALÉ TEMPO", aide: "Le sample est étiré ou resserré pour remplir exactement le bloc : une boucle reste calée même si tu changes le BPM (le son devient un peu plus aigu ou plus grave)." }
};
