/* MAX Studio — 20-historique.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : HISTORIQUE (annuler / rétablir)
   Une "photo" du contenu du projet après chaque action.
   La navigation (pattern affiché, mode, métronome) n'en fait
   pas partie : Ctrl+Z annule seulement de vraies modifications.
   ========================================================= */
const historique = { photos: [], position: -1, minuterie: null };
const TAILLE_HISTORIQUE = 100;

function photoDuProjet() {
  const { bpm, swing, master, reverbTaille, delayRetour, volumeMetronome, pistes, patterns, arrangement, boucle, lignes } = projet;
  return JSON.stringify({ bpm, swing, master, reverbTaille, delayRetour, volumeMetronome, pistes, patterns, arrangement, boucle, lignes });
}

function reinitialiserHistorique() {
  historique.photos = [photoDuProjet()];
  historique.position = 0;
  majBoutonsHistorique();
}

function prendrePhoto() {
  clearTimeout(historique.minuterie);
  const photo = photoDuProjet();
  if (photo === historique.photos[historique.position]) return;
  historique.photos = historique.photos.slice(0, historique.position + 1);
  historique.photos.push(photo);
  if (historique.photos.length > TAILLE_HISTORIQUE) historique.photos.shift();
  historique.position = historique.photos.length - 1;
  majBoutonsHistorique();
  programmerSauvegardeAuto();
}

function noterChangement(attendreFin) {
  clearTimeout(historique.minuterie);
  if (attendreFin) historique.minuterie = setTimeout(prendrePhoto, 350);
  else prendrePhoto();
}

function restaurerPhoto(position) {
  clearTimeout(historique.minuterie);
  historique.position = position;
  const contenu = JSON.parse(historique.photos[position]);
  Object.assign(projet, contenu);   // le pattern affiché, le mode et les samples restent
  projet.patternActif = Math.min(projet.patternActif, projet.patterns.length - 1);
  if (patternEnAttente !== null && patternEnAttente >= projet.patterns.length) patternEnAttente = null;
  pianoRoll.selection.clear();
  changerBpm(projet.bpm);
  changerSwing(Math.round(projet.swing * 100));
  appliquerReglagesGeneraux();
  reconstruireSons();
  rafraichirTout();
  majBoutonsHistorique();
  programmerSauvegardeAuto();
}

function annuler() {
  prendrePhoto();
  if (historique.position > 0) restaurerPhoto(historique.position - 1);
}

function retablir() {
  if (historique.position < historique.photos.length - 1) restaurerPhoto(historique.position + 1);
}

function majBoutonsHistorique() {
  document.getElementById("bouton-annuler").disabled = historique.position <= 0;
  document.getElementById("bouton-retablir").disabled = historique.position >= historique.photos.length - 1;
}


/* =========================================================
   MODULE : SAUVEGARDE AUTOMATIQUE (dans ce navigateur)
   Si les samples sont trop lourds pour le navigateur (~5 Mo),
   on garde le projet sans eux et on prévient une fois.
   ========================================================= */
const CLE_SAUVEGARDE = "max-studio-session";
let minuterieSauvegarde = null, prevenuSansSamples = false;

function programmerSauvegardeAuto() {
  clearTimeout(minuterieSauvegarde);
  minuterieSauvegarde = setTimeout(sauvegarderAuto, 1500);
}

function sauvegarderAuto() {
  try {
    let texte = JSON.stringify(Object.assign(projetPourFichier(true), { sauvegardeLe: Date.now() }));
    if (texte.length > 4000000) {
      texte = JSON.stringify(Object.assign(projetPourFichier(false), { sauvegardeLe: Date.now() }));
      if (!prevenuSansSamples) {
        prevenuSansSamples = true;
        afficherMessage("Samples trop lourds pour la sauvegarde automatique : pense à ENREGISTRER (.json) pour les garder.", false, 9000);
      }
    }
    localStorage.setItem(CLE_SAUVEGARDE, texte);
  } catch (e) { /* stockage indisponible ou plein : pas grave, l'enregistrement manuel reste possible */ }
}

function lireSauvegardeAuto() {
  try { const t = localStorage.getItem(CLE_SAUVEGARDE); return t ? JSON.parse(t) : null; }
  catch (e) { return null; }
}
