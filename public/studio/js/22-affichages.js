/* MAX Studio — 22-affichages.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : AFFICHAGES ANIMÉS (vumètres, oscilloscope, voyant CLIP)
   Rafraîchis 20 fois par seconde, seulement si la page est visible.
   ========================================================= */
let finVoyantClip = 0;

function dbEnPourcent(db) { return Math.max(0, Math.min(100, (db + 60) / 60 * 100)); }

let compteurAnimations = 0;
function animerAffichages() {
  if (document.hidden || !audioPret) return;
  if (++compteurAnimations % 10 === 0) majVoyantMarge();   // toutes les 0,5 s
  if (modeEco) return;   // mode économie : pas d'animations
  document.querySelectorAll(".vumetre").forEach(vu => {
    const id = vu.dataset.piste;
    const meter = id === "master" ? vumetreMaster : (chaines[id] && chaines[id].vumetre);
    if (!meter) return;
    const valeur = meter.getValue();
    const pourcent = dbEnPourcent(typeof valeur === "number" ? valeur : Math.max(...valeur)) + "%";
    if (vu.classList.contains("vertical")) vu.firstChild.style.height = pourcent;
    else vu.firstChild.style.width = pourcent;
  });
  // Voyant de saturation : s'allume 1 s si le master dépasse -0,5 dB
  if (vumetreMaster) {
    const v = vumetreMaster.getValue();
    if ((typeof v === "number" ? v : Math.max(...v)) > -0.5) finVoyantClip = performance.now() + 1000;
    document.getElementById("voyant-clip").classList.toggle("allume", performance.now() < finVoyantClip);
  }
  dessinerOscilloscope();
}

function dessinerOscilloscope() {
  const canvas = document.getElementById("oscillo");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!oscilloscope) return;
  const valeurs = oscilloscope.getValue();
  const couleur = getComputedStyle(document.body).getPropertyValue("--cyan").trim() || "#00e5ff";   // suit le thème
  ctx.strokeStyle = couleur;
  ctx.lineWidth = 2;
  ctx.shadowColor = couleur;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  valeurs.forEach((v, i) => {
    const x = i / (valeurs.length - 1) * canvas.width;
    const y = (0.5 - v * 0.45) * canvas.height;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}


/* =========================================================
   MODULE : GLISSER-DÉPOSER DE FICHIERS
   ========================================================= */
function activerGlisserDeposer() {
  const zone = document.getElementById("zone-depot");
  let compteur = 0;
  const contientFichier = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  const contientSon = e => e.dataTransfer && [...e.dataTransfer.types].includes(TYPE_GLISSE);   // ligne de la bibliothèque
  document.addEventListener("dragenter", e => { if (!contientFichier(e)) return; e.preventDefault(); compteur++; zone.classList.add("visible"); });
  document.addEventListener("dragleave", e => { if (!contientFichier(e)) return; compteur = Math.max(0, compteur - 1); if (!compteur) { zone.classList.remove("visible"); montrerFantome(null); } });
  document.addEventListener("dragover", e => {
    if (!contientFichier(e) && !contientSon(e)) return;
    // Au-dessus de la playlist : le son sera posé là où on le lâche
    const place = caseSousPointeur(e.clientX, e.clientY);
    montrerFantome(place);
    zone.classList.toggle("sur-playlist", Boolean(place));
    if (contientFichier(e) || place) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }
  });
  document.addEventListener("dragend", () => montrerFantome(null));
  document.addEventListener("drop", e => {
    const place = caseSousPointeur(e.clientX, e.clientY);
    montrerFantome(null);
    zone.classList.remove("sur-playlist");
    if (contientSon(e)) {
      if (!place) return;
      e.preventDefault();
      if (!exportEnCours) deposerSonGlisse(e.dataTransfer.getData(TYPE_GLISSE), place);
      return;
    }
    if (!contientFichier(e)) return;
    e.preventDefault();
    compteur = 0;
    zone.classList.remove("visible");
    if (exportEnCours) return;
    importerFichiers(e.dataTransfer.files).then(pistes => { if (place) poserClipsALaSuite(pistes, place); });
  });
}
