/* MAX Studio — 99-demarrage.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   DÉMARRAGE
   ========================================================= */
let audioPret = false;

function rafraichirTout() {
  construirePlaylist();
  construirePatterns();
  construireSequenceur();
  construireAutomations();
  construireMixeur();
  construireCredits();
  construireChoixAjout();
  if (pianoRoll.idPiste) {
    const piste = pisteDuPianoRoll();
    if (piste && estMelodique(piste)) majPianoRoll();
    else fermerPianoRoll();
  }
}

let demarrageEnCours = false;
async function demarrer(sessionAReprendre, avecExemple = false) {
  if (demarrageEnCours || audioPret) return;   // un double-clic ne démarre pas deux fois
  demarrageEnCours = true;
  document.getElementById("bouton-demarrer").disabled = true;
  document.getElementById("bouton-reprendre").disabled = true;
  document.getElementById("bouton-demarrer-exemple").disabled = true;
  document.getElementById("bouton-demarrer-fichier").disabled = true;
  await Tone.start();
  configurerSortie(true);
  bus = creerBus();
  creerMetronome();
  creerHorloge();
  reconstruireSons();
  changerBpm(projet.bpm);
  changerSwing(0);
  audioPret = true;
  activerGlisserDeposer();
  activerPianoRoll();
  activerPlaylist();
  activerRegleBoucle();
  activerClavier();
  rafraichirTout();
  reinitialiserHistorique();

  // Toute action peut avoir modifié le projet : on le note (le curseur qu'on glisse compte pour 1 action)
  ["click", "input", "change", "pointerup"].forEach(type => document.addEventListener(type, e => {
    if (e.target.closest && e.target.closest("#bouton-annuler, #bouton-retablir")) return;
    noterChangement(e.type === "input");
  }));
  // Un bouton cliqué rend la main tout de suite : Espace et Ctrl+Z restent disponibles
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button");
    if (b) b.blur();
  });
  // Un curseur rend la main quand on le lâche
  document.addEventListener("change", e => { if (e.target.type === "range" || e.target.tagName === "SELECT") e.target.blur(); });
  // Retour sur l'onglet (ou déverrouillage du téléphone) : on relance l'audio
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reveillerAudio(); });
  setInterval(animerAffichages, 50);

  document.getElementById("ecran-demarrage").style.display = "none";
  document.getElementById("aide-export").textContent =
    "Mode PATTERN : l'export joue le pattern affiché. Mode MORCEAU : toute la playlist. Sans le métronome. " +
    ((await trouverOutilTelechargement())
      ? "Sur claude.ai, les .wav sont livrés dans un .zip (le site n'autorise pas le .wav direct)."
      : "Les samples sont rangés dans le .json : il peut devenir lourd.");

  if (sessionAReprendre) await chargerDonnees(sessionAReprendre, "session précédente");
  else afficherMessage("Astuce : déplace les fenêtres par leur barre de titre, et appuie sur F1 pour voir tous les raccourcis.", false, 6000);
  if (avecExemple) { chargerExemple(); reinitialiserHistorique(); }
  proposerTutosPremiereFois();
}

function relier(id, evenement, action) { document.getElementById(id).addEventListener(evenement, action); }

if (typeof Tone === "undefined") {
  document.getElementById("erreur-tone").style.display = "block";
  document.getElementById("bouton-demarrer").disabled = true;
} else {
  // Démarrage : nouvelle session, ou reprise de la sauvegarde automatique
  // Présentation : icônes, fenêtres, infobulles, thème (avant même le démarrage du son)
  poserIcones();
  construireFenetres();
  activerInfobulles();
  activerBibliotheque();
  activerFreesound();
  activerTutos();
  activerLot4();
  appliquerTheme((() => { try { return localStorage.getItem(CLE_THEME) || "neon"; } catch (e) { return "neon"; } })());
  try { if (localStorage.getItem("max-studio-eco")) basculerEco(true); } catch (e) { /* pas grave */ }
  relier("choix-theme", "change", e => appliquerTheme(e.target.value));
  relier("bouton-eco", "click", () => basculerEco());
  relier("bouton-ranger", "click", rangerFenetres);

  const sauvegarde = lireSauvegardeAuto();
  if (sauvegarde && sauvegarde.app === "MAX Studio") {
    const bouton = document.getElementById("bouton-reprendre");
    bouton.style.display = "flex";
    if (sauvegarde.sauvegardeLe) document.getElementById("date-session").textContent =
      "session du " + new Date(sauvegarde.sauvegardeLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
    bouton.addEventListener("click", () => demarrer(sauvegarde));
  }
  relier("bouton-demarrer", "click", () => demarrer(null));
  // « Partir d'un modèle » : on montre les choix
  relier("bouton-demarrer-exemple", "click", () => document.getElementById("choix-modeles-depart").classList.toggle("visible"));
  document.querySelectorAll("[data-depart]").forEach(b => b.addEventListener("click", async () => {
    const choix = b.dataset.depart;
    await demarrer(null, choix === "exemple");
    if (choix !== "exemple") await chargerModele(choix);
  }));
  relier("bouton-demarrer-fichier", "click", () => {
    document.getElementById("choix-projet").click();   // le sélecteur de fichier s'ouvre tout de suite (il faut le clic)
    demarrer(null);
  });

  // Transport
  relier("bouton-lecture", "click", lecturePause);
  relier("bouton-stop", "click", stop);
  relier("champ-bpm", "change", e => changerBpm(e.target.value));
  relier("bouton-tap", "click", taperTempo);
  relier("champ-swing", "input", e => changerSwing(e.target.value));
  relier("bouton-metronome", "click", basculerMetronome);
  relier("bouton-midi", "click", activerMidi);
  relier("bouton-annuler", "click", annuler);
  relier("bouton-retablir", "click", retablir);
  relier("bouton-aide", "click", () => basculerAide(true));
  relier("fermer-aide", "click", () => basculerAide(false));

  // Patterns et pistes
  relier("bouton-nouveau-pattern", "click", () => ajouterPattern(false));
  relier("bouton-dupliquer-pattern", "click", () => ajouterPattern(true));
  relier("bouton-suppr-pattern", "click", supprimerPattern);
  relier("longueur-pattern", "change", e => changerLongueur(e.target.value));
  relier("bouton-ajout-piste", "click", ajouterPisteChoisie);
  relier("bouton-exemple", "click", chargerExemple);
  relier("bouton-effacer", "click", effacerPattern);

  // Playlist
  relier("mode-pattern", "click", () => changerMode("pattern"));
  relier("mode-morceau", "click", () => changerMode("morceau"));
  relier("bouton-vider-playlist", "click", () => { projet.arrangement = []; construirePlaylist(); });
  relier("bouton-boucle", "click", basculerBoucle);
  relier("bouton-triolets", "click", basculerTriolets);
  relier("bouton-ajout-auto", "click", ajouterAutomation);
  document.querySelectorAll("[data-outil]").forEach(b => b.addEventListener("click", () => {
    outilCase = b.dataset.outil;
    document.querySelectorAll("[data-outil]").forEach(x => x.classList.toggle("actif", x === b));
  }));

  // Piano roll
  relier("pr-fermer", "click", fermerPianoRoll);
  relier("pr-lecture", "click", lecturePause);
  relier("pr-effacer", "click", () => {
    const piste = pisteDuPianoRoll();
    if (piste) { patternActif().notes[piste.id] = []; pianoRoll.selection.clear(); construirePianoRoll(); }
  });

  // Samples
  relier("bouton-importer", "click", () => document.getElementById("choix-fichier").click());
  relier("bouton-micro", "click", basculerMicro);
  relier("choix-fichier", "change", e => { importerFichiers(e.target.files); e.target.value = ""; });
  relier("bouton-url", "click", importerDepuisLien);
  relier("champ-url", "keydown", e => { if (e.key === "Enter") importerDepuisLien(); });

  // Projet
  relier("bouton-sauver", "click", enregistrerProjet);
  relier("bouton-ouvrir", "click", () => document.getElementById("choix-projet").click());
  relier("choix-projet", "change", e => { if (e.target.files[0]) ouvrirProjet(e.target.files[0]); e.target.value = ""; });
  relier("bouton-wav", "click", exporterWav);
  relier("bouton-stems", "click", exporterStems);
  relier("bouton-copier-credits", "click", copierCredits);
}
