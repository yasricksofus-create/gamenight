/* MAX Studio — 16-ui-sequenceur.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : RENOMMER (champ qui remplace un nom le temps de l'écrire)
   ========================================================= */
function editerNom(element, valeur, valider) {
  const champ = document.createElement("input");
  champ.className = "champ-renommer";
  champ.value = valeur;
  champ.maxLength = 24;
  let fini = false;
  const terminer = ok => {
    if (fini) return;
    fini = true;
    if (ok) valider(champ.value); else rafraichirTout();
  };
  champ.onkeydown = e => {
    e.stopPropagation();   // les touches tapées ne déclenchent pas les raccourcis
    if (e.key === "Enter") terminer(true);
    if (e.key === "Escape") terminer(false);
  };
  champ.onblur = () => terminer(true);
  element.replaceWith(champ);
  champ.focus();
  champ.select();
}


/* =========================================================
   MODULE : INTERFACE DU SÉQUENCEUR
   ========================================================= */
let pageVue = 0;
let suivrePage = true;   // la page affichée suit la lecture (désactivé si on choisit une page à la main)

function construirePatterns() {
  const liste = document.getElementById("liste-patterns");
  liste.innerHTML = "";
  projet.patterns.forEach((p, i) => {
    const b = document.createElement("button");
    b.className = "bouton-pattern" + (i === projet.patternActif ? " actif" : "") + (i === patternEnAttente ? " attente" : "");
    b.textContent = p.nom;
    b.style.borderColor = COULEURS_PATTERNS[i % COULEURS_PATTERNS.length];
    b.title = (i === patternEnAttente ? "Démarre à la fin du pattern en cours. " : "") + (i < 9 ? `Touche ${i + 1}. ` : "") + "Double-clic : renommer";
    b.onclick = () => choisirPattern(i);
    b.ondblclick = () => editerNom(b, p.nom, nom => renommerPattern(i, nom));
    liste.appendChild(b);
  });
  // Longueurs proposées : normales ou en triolets
  const pattern = patternActif();
  const choixLongueur = document.getElementById("longueur-pattern");
  choixLongueur.innerHTML = (pattern.triolets ? LONGUEURS_TRIOLETS : LONGUEURS)
    .map(l => `<option value="${l}">${l} pas${pattern.triolets ? " (" + (l / 24 === 1 ? "1 mesure" : l / 24 < 1 ? "½ mesure" : l / 24 + " mesures") + ")" : ""}</option>`).join("");
  choixLongueur.value = pattern.longueur;
  document.getElementById("bouton-triolets").classList.toggle("actif", pattern.triolets);
  document.querySelectorAll("[data-outil]").forEach(b => b.classList.toggle("actif", b.dataset.outil === outilCase));

  const pages = document.getElementById("pages");
  pages.innerHTML = "";
  const parPage = pasParPage(pattern);
  const nbPages = Math.ceil(pattern.longueur / parPage);
  if (pageVue >= nbPages) pageVue = 0;
  if (nbPages > 1) {
    const etiquette = document.createElement("span");
    etiquette.className = "etiquette";
    etiquette.textContent = "PAGE";
    pages.appendChild(etiquette);
    for (let i = 0; i < nbPages; i++) {
      const b = document.createElement("button");
      b.className = "secondaire" + (i === pageVue ? " actif" : "");
      b.textContent = `${i * parPage + 1}-${i * parPage + parPage}`;
      b.onclick = () => {
        pageVue = i;
        if (Tone.Transport.state === "started") suivrePage = false;   // on reste sur cette page
        construireSequenceur(); construirePatterns();
      };
      pages.appendChild(b);
    }
    const suivre = document.createElement("button");
    suivre.className = "secondaire" + (suivrePage ? " actif" : "");
    suivre.textContent = "SUIVRE LA LECTURE";
    suivre.onclick = () => { suivrePage = !suivrePage; construirePatterns(); };
    pages.appendChild(suivre);
  }
}

/* Outil du clic sur une case :
   "allumer" = allumer/éteindre, "force" = changer la force, "proba" = changer la probabilité.
   Raccourcis : Maj+clic ou clic droit = force, Alt+clic = probabilité. */
let outilCase = "allumer";

function probaDe(pattern, piste, pas) {
  return pattern.probas && pattern.probas[piste.id] ? pattern.probas[piste.id][pas] : 1;
}
function ecrireProba(pattern, piste, pas, valeur) {
  if (!pattern.probas) pattern.probas = {};
  if (!pattern.probas[piste.id]) pattern.probas[piste.id] = new Array(PAS_MAX).fill(1);
  pattern.probas[piste.id][pas] = valeur;
}
// 100 % → 75 % → 50 % → 25 % → 100 %
const probaSuivante = p => (p > 0.8 ? 0.75 : p > 0.6 ? 0.5 : p > 0.3 ? 0.25 : 1);

// Force suivante quand on fait un clic droit / Maj+clic sur une case
function forceSuivante(force) {
  if (force <= 0) return 1;
  if (force > 0.85) return 0.7;
  if (force > 0.55) return 0.4;
  return 1;
}

function construireSequenceur() {
  const conteneur = document.getElementById("sequenceur");
  conteneur.innerHTML = "";
  const pattern = patternActif();
  const parPage = pasParPage(pattern);
  const debut = pageVue * parPage;
  const nbCases = Math.min(parPage, pattern.longueur - debut);
  const parTemps = pasParTemps(pattern);
  if (!projet.pistes.length) conteneur.innerHTML = '<p class="aide">Aucune piste. Ajoute-en une juste en dessous.</p>';

  projet.pistes.forEach(piste => {
    const ligne = document.createElement("div");
    ligne.className = "piste" + (piste.id === pisteSelectionnee ? " selectionnee" : "");
    ligne.dataset.piste = piste.id;
    ligne.style.setProperty("--c", piste.couleur);

    const entete = document.createElement("div");
    entete.className = "entete-piste";
    const nom = document.createElement("div");
    nom.className = "nom-piste" + (piste.type !== "batterie" ? " " + (estMelodique(piste) ? "synthe" : piste.type) : "");
    nom.textContent = nomPiste(piste);
    nom.title = "Clic : sélectionner et écouter · double-clic : renommer";
    nom.onclick = () => { selectionnerPiste(piste.id); ecouterPiste(piste); };
    nom.ondblclick = () => editerNom(nom, piste.nom || nomParDefaut(piste), n => renommerPiste(piste, n));
    const suppr = document.createElement("button");
    suppr.className = "bouton-suppr";
    suppr.textContent = "✕";
    suppr.title = "Supprimer cette piste";
    suppr.onclick = () => supprimerPiste(piste.id);
    entete.append(creerPastille(piste), nom, suppr);

    const mute = document.createElement("button");
    mute.className = "bouton-mute" + (piste.mute ? " actif" : "");
    mute.textContent = "M";
    mute.title = "Couper la piste";
    mute.onclick = () => {
      piste.mute = !piste.mute;
      chaines[piste.id].canal.mute = piste.mute;
      mute.classList.toggle("actif", piste.mute);
    };
    const solo = document.createElement("button");
    solo.className = "bouton-solo" + (piste.solo ? " actif" : "");
    solo.textContent = "S";
    solo.title = "Écouter cette piste seule";
    solo.onclick = () => {
      piste.solo = !piste.solo;
      chaines[piste.id].canal.solo = piste.solo;
      solo.classList.toggle("actif", piste.solo);
    };

    const grille = document.createElement("div");
    grille.className = "pas-grille";
    grille.style.gridTemplateColumns = `repeat(${nbCases}, 1fr)`;

    if (estMelodique(piste)) {
      const notes = notesDe(pattern, piste);
      for (let p = debut; p < debut + nbCases; p++) {
        const caseP = document.createElement("div");
        const commence = notes.some(n => n.pas === p);
        const couvre = notes.some(n => p > n.pas && p < n.pas + n.duree);
        caseP.className = "pas" + (commence ? " note debut" : couvre ? " note" : " synthe-vide");
        caseP.dataset.pas = p;
        caseP.title = "Ouvrir le piano roll";
        caseP.onclick = () => { selectionnerPiste(piste.id); ouvrirPianoRoll(piste.id); };
        grille.appendChild(caseP);
      }
    } else {
      for (let p = debut; p < debut + nbCases; p++) {
        const caseP = document.createElement("div");
        const dessiner = () => {
          const force = grilleDe(pattern, piste)[p];
          const proba = probaDe(pattern, piste, p);
          caseP.className = "pas" + (p % parTemps === 0 ? " temps" : "") + (force > 0 ? " allume" : "");
          caseP.style.opacity = force > 0 ? 0.35 + 0.65 * force : "";
          caseP.title = force > 0 ? `Force ${Math.round(force * 100)} %` + (proba < 1 ? ` · joue ${Math.round(proba * 100)} % du temps` : "") : "";
          // Petite étiquette de probabilité (ex : 50) sur les cases qui ne jouent pas toujours
          if (force > 0 && proba < 1) caseP.dataset.proba = Math.round(proba * 100);
          else delete caseP.dataset.proba;
        };
        caseP.dataset.pas = p;
        caseP.onclick = e => {
          const force = grilleDe(pattern, piste)[p];
          const outil = e.altKey ? "proba" : e.shiftKey ? "force" : outilCase;
          if (outil === "proba") {
            if (!(force > 0)) ecrireCase(pattern, piste, p, 1);   // on allume la case au passage
            ecrireProba(pattern, piste, p, probaSuivante(probaDe(pattern, piste, p)));
          } else if (outil === "force") {
            ecrireCase(pattern, piste, p, forceSuivante(force));
          } else {
            ecrireCase(pattern, piste, p, force > 0 ? 0 : 1);
          }
          dessiner();
        };
        caseP.oncontextmenu = e => {
          e.preventDefault();
          ecrireCase(pattern, piste, p, forceSuivante(grilleDe(pattern, piste)[p]));
          dessiner();
          noterChangement(false);
        };
        dessiner();
        grille.appendChild(caseP);
      }
    }
    ligne.append(entete, mute, solo, grille);
    conteneur.appendChild(ligne);
  });
}

// "mesure . temps" à partir d'une position en unités
const texteAfficheur = u => String(Math.floor(u / UNITES_PAR_MESURE) + 1).padStart(2, "0") + " . " +
  String(Math.floor((u % UNITES_PAR_MESURE) / UNITES_PAR_TEMPS) + 1).padStart(2, "0");

let dernierPasAffiche = null;
function afficherLectureMorceau(uM) {
  const tete = document.getElementById("pl-tete");
  if (tete) { tete.style.display = "block"; tete.style.left = (uM / UNITES_PAR_MESURE * zoomPlaylist) + "px"; }
  const pas = pasDuPatternDansMorceau(uM);
  if (pas !== dernierPasAffiche) afficherPasCourant(pas, true);
  if (uM % UNITES_PAR_TEMPS === 0) eclairerBlocs(uM);   // on ne redessine que si ça change
  document.getElementById("afficheur").textContent = texteAfficheur(uM);
}

function afficherPasCourant(pas, depuisMorceau = false, unite = null) {
  dernierPasAffiche = pas;
  document.querySelectorAll(".lecture").forEach(c => c.classList.remove("lecture"));
  const afficheur = document.getElementById("afficheur");
  const tetePr = document.getElementById("pr-tete");
  const tetePl = document.getElementById("pl-tete");
  if (pas < 0) {
    if (!depuisMorceau) {
      afficheur.textContent = "01 . 01";
      if (tetePl) tetePl.style.display = "none";
      document.querySelectorAll(".pl-bloc.joue").forEach(b => b.classList.remove("joue"));
    }
    if (tetePr) tetePr.style.display = "none";
    return;
  }
  const parPage = pasParPage(patternActif());
  const page = Math.floor(pas / parPage);
  if (suivrePage && page !== pageVue && pas % parPage === 0) {
    pageVue = page;
    construireSequenceur();
    construirePatterns();
  }
  document.querySelectorAll(`.pas[data-pas="${pas}"], .auto-col[data-pas="${pas}"]`).forEach(c => c.classList.add("lecture"));
  if (!depuisMorceau && unite !== null) afficheur.textContent = texteAfficheur(unite);
  if (tetePr && pianoRoll.idPiste) { tetePr.style.display = "block"; tetePr.style.left = (pas * pianoRoll.largeur) + "px"; }
}

function majBoutonLecture() {
  const enLecture = Tone.Transport.state === "started";
  const bouton = document.getElementById("bouton-lecture");
  bouton.innerHTML = svg(enLecture ? "pause" : "lecture");
  bouton.classList.toggle("actif", enLecture);
  const boutonPr = document.getElementById("pr-lecture");
  boutonPr.textContent = enLecture ? "❚❚" : "▶";
  boutonPr.classList.toggle("actif", enLecture);
  if (!enLecture) suivrePage = true;
}

function chargerExemple() {
  const pattern = patternActif();
  pattern.longueur = 16;
  pattern.triolets = false;
  const exemple = { kick: [0, 4, 8, 11, 12], snare: [4, 12], clap: [12], hhf: [0, 2, 4, 6, 8, 10, 12, 14], hho: [15], tom: [14] };
  projet.pistes.forEach(piste => {
    if (estMelodique(piste)) return;
    delete pattern.grilles[piste.id];
    if (piste.type === "batterie") (exemple[piste.instrument] || []).forEach(p => ecrireCase(pattern, piste, p, p % 4 === 0 ? 1 : 0.7));
  });
  let basse = projet.pistes.find(p => p.type === "synthe" && p.instrument === "basse");
  if (!basse) basse = ajouterPiste({ type: "synthe", instrument: "basse" });
  pattern.notes[basse.id] = [
    { pas: 0, note: 36, duree: 3, force: 0.9 }, { pas: 3, note: 36, duree: 1, force: 0.7 }, { pas: 6, note: 43, duree: 2, force: 0.8 },
    { pas: 8, note: 39, duree: 3, force: 0.9 }, { pas: 11, note: 39, duree: 1, force: 0.7 }, { pas: 14, note: 41, duree: 2, force: 0.8 }
  ];
  pageVue = 0;
  rafraichirTout();
}

function effacerPattern() {
  const pattern = patternActif();
  pattern.grilles = {};
  pattern.probas = {};
  pattern.notes = {};
  pattern.autos = [];
  rafraichirTout();
}

// Liste "ajouter une piste" : synthés, batterie, et samples déjà importés (réutilisables)
function construireChoixAjout() {
  const choix = document.getElementById("choix-ajout");
  const ancien = choix.value;
  choix.innerHTML = "";
  const groupe = (titre, options) => {
    if (!options.length) return;
    const g = document.createElement("optgroup");
    g.label = titre;
    options.forEach(([valeur, texte]) => { const o = document.createElement("option"); o.value = valeur; o.textContent = texte; g.appendChild(o); });
    choix.appendChild(g);
  };
  groupe("Synthés (piano roll)", Object.entries(SYNTHES).map(([k, s]) => ["synthe:" + k, s.nom.charAt(0) + s.nom.slice(1).toLowerCase()]));
  const enBas = b => b.nom.charAt(0) + b.nom.slice(1).toLowerCase();
  groupe("Batterie", Object.entries(BATTERIE).filter(([k]) => !k.endsWith("808")).map(([k, b]) => ["batterie:" + k, enBas(b)]));
  groupe("Batterie 808 (2e kit)", Object.entries(BATTERIE).filter(([k]) => k.endsWith("808")).map(([k, b]) => ["batterie:" + k, enBas(b)]));
  groupe("Samples du projet (réutiliser)", Object.entries(projet.samples).map(([id, s]) => ["sample:" + id, s.nom]));
  if ([...choix.options].some(o => o.value === ancien)) choix.value = ancien;
}

function ajouterPisteChoisie() {
  const [type, cle] = document.getElementById("choix-ajout").value.split(":");
  const piste = type === "sample" ? ajouterPiste({ type, sampleId: cle }) : ajouterPiste({ type, instrument: cle });
  if (type === "synthe") ouvrirPianoRoll(piste.id);
}


/* =========================================================
   MODULE : INTERFACE DE L'AUTOMATION
   ========================================================= */
function construireAutomations() {
  const pattern = patternActif();
  if (!pattern.autos) pattern.autos = [];
  document.getElementById("auto-nom-pattern").textContent = pattern.nom;

  // Listes "piste" et "réglage"
  const choixPiste = document.getElementById("auto-piste");
  const ancien = choixPiste.value;
  choixPiste.innerHTML = projet.pistes.map(p => `<option value="${p.id}"></option>`).join("");
  [...choixPiste.options].forEach((o, i) => { o.textContent = nomPiste(projet.pistes[i]); });   // textContent : pas de souci avec les noms bizarres
  if (projet.pistes.some(p => p.id === ancien)) choixPiste.value = ancien;
  else if (pisteSelectionnee && pisteParId(pisteSelectionnee)) choixPiste.value = pisteSelectionnee;
  const choixParam = document.getElementById("auto-param");
  if (!choixParam.options.length) choixParam.innerHTML = Object.entries(PARAMS_AUTO).map(([k, p]) => `<option value="${k}">${p.nom}</option>`).join("");

  const liste = document.getElementById("liste-autos");
  liste.innerHTML = "";
  if (!pattern.autos.length) {
    liste.innerHTML = '<div class="etat-vide">Aucune courbe dans ce pattern. Choisis une piste et un réglage, puis « + COURBE ».</div>';
  }
  pattern.autos.forEach((courbe, index) => {
    const piste = pisteParId(courbe.idPiste);
    if (!piste) return;
    const bloc = document.createElement("div");
    bloc.className = "courbe";

    const entete = document.createElement("div");
    entete.className = "courbe-entete";
    const titre = document.createElement("span");
    titre.className = "titre";
    titre.textContent = `${nomPiste(piste)} · ${PARAMS_AUTO[courbe.param].nom}`;
    const valeur = document.createElement("span");
    valeur.className = "valeur";
    const vider = petitBouton("VIDER", false, "Effacer toute la courbe", () => { courbe.valeurs.fill(null); construireAutomations(); });
    const suppr = petitBouton("✕", false, "Supprimer cette courbe", () => { pattern.autos.splice(index, 1); construireAutomations(); });
    entete.append(titre, valeur, vider, suppr);

    const editeur = document.createElement("div");
    editeur.className = "auto-editeur";
    editeur.style.gridTemplateColumns = `repeat(${pattern.longueur}, 1fr)`;
    const colonnes = [];
    for (let p = 0; p < pattern.longueur; p++) {
      const col = document.createElement("div");
      col.className = "auto-col" + (p % pasParTemps(pattern) === 0 ? " temps" : "");
      col.dataset.pas = p;
      const barre = document.createElement("div");
      col.appendChild(barre);
      colonnes.push(barre);
      editeur.appendChild(col);
    }
    const dessiner = p => {
      const v = courbe.valeurs[p];
      colonnes[p].style.height = v === null ? "0" : Math.max(2, v * 100) + "%";
      colonnes[p].parentElement.title = v === null ? "—" : PARAMS_AUTO[courbe.param].texte(v);
    };
    colonnes.forEach((_, p) => dessiner(p));

    // Dessin de la courbe à la souris ou au doigt
    let effacer = false, enCours = false;
    const peindre = e => {
      const rect = editeur.getBoundingClientRect();
      const p = Math.min(pattern.longueur - 1, Math.max(0, Math.floor((e.clientX - rect.left) / rect.width * pattern.longueur)));
      const v = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
      courbe.valeurs[p] = effacer ? null : Math.round(v * 100) / 100;
      dessiner(p);
      valeur.textContent = effacer ? `pas ${p + 1} : effacé` : `pas ${p + 1} : ${PARAMS_AUTO[courbe.param].texte(courbe.valeurs[p])}`;
    };
    editeur.addEventListener("contextmenu", e => e.preventDefault());
    editeur.addEventListener("pointerdown", e => {
      enCours = true;
      effacer = e.button === 2 || e.altKey;
      editeur.setPointerCapture(e.pointerId);
      peindre(e);
    });
    editeur.addEventListener("pointermove", e => { if (enCours) peindre(e); });
    editeur.addEventListener("pointerup", () => { enCours = false; });
    editeur.addEventListener("pointercancel", () => { enCours = false; });

    bloc.append(entete, editeur);
    liste.appendChild(bloc);
  });
}

function ajouterAutomation() {
  const pattern = patternActif();
  const idPiste = document.getElementById("auto-piste").value;
  const param = document.getElementById("auto-param").value;
  if (!idPiste) { afficherMessage("Ajoute d'abord une piste.", true); return; }
  if (pattern.autos.some(a => a.idPiste === idPiste && a.param === param)) {
    afficherMessage("Cette courbe existe déjà dans ce pattern.", false, 3000);
    return;
  }
  const depart = { volume: 0.87, filtre: 1, pan: 0.5, reverb: 0, delay: 0 }[param];
  // On commence avec une valeur au premier pas, le reste vide (= pas de changement)
  const valeurs = new Array(PAS_MAX).fill(null);
  valeurs[0] = depart;
  pattern.autos.push({ idPiste, param, valeurs });
  construireAutomations();
  noterChangement(false);
}
