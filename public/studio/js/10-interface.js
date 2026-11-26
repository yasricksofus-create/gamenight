/* MAX Studio — 10-interface.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : ICÔNES (dessinées en SVG dans le code, aucune image externe)
   Chaque icône = le contenu d'un <svg viewBox="0 0 24 24">.
   ========================================================= */
const ICONES = {
  lecture: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M7 4v16M17 4v16"/>',
  stop: '<rect x="5" y="5" width="14" height="14"/>',
  metronome: '<path d="M9 3h6l4 18H5z"/><path d="M12 15l6-9"/>',
  midi: '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M7 6v7M11 6v7M15 6v7M19 6v7"/>',
  annuler: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  retablir: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  aide: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01"/>',
  grille: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  playlist: '<path d="M3 6h8M3 12h13M3 18h6"/><path d="M14 4v4M19 10v4M12 16v4"/>',
  mixeur: '<path d="M6 3v18M12 3v18M18 3v18"/><rect x="4" y="13" width="4" height="3"/><rect x="10" y="6" width="4" height="3"/><rect x="16" y="10" width="4" height="3"/>',
  onde: '<path d="M2 12h3l2-6 3 12 3-15 3 18 2-9h4"/>',
  disquette: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
  credits: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
  agrandir: '<rect x="5" y="5" width="14" height="14"/>',
  reprendre: '<path d="M4 12a8 8 0 108-8H8"/><path d="M8 1v6h6"/>',
  nouveau: '<path d="M12 5v14M5 12h14"/>',
  exemple: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  ouvrir: '<path d="M3 7h6l2 2h10v10H3z"/>',
  biblio: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M16 5l4-1 3 15-4 1z"/>'
};

function svg(nom) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom] || ""}</svg>`; }

// Remplace les attributs data-icone par la vraie icône (et donne un nom lisible aux lecteurs d'écran)
function poserIcones(racine = document) {
  racine.querySelectorAll("[data-icone]").forEach(el => {
    if (el.classList.contains("fenetre")) return;   // les fenêtres utilisent data-icone pour leur barre de titre
    el.innerHTML = svg(el.dataset.icone);
    const texte = el.getAttribute("title") || el.dataset.info;
    if (texte && el.tagName === "BUTTON") el.setAttribute("aria-label", texte.replace(/\s*\(.*\)\s*$/, ""));
  });
}


/* =========================================================
   MODULE : FENÊTRES (bureau façon logiciel)
   Chaque <section class="fenetre"> reçoit une barre de titre,
   se déplace (barre de titre), se redimensionne (coin en bas à droite),
   s'agrandit (double-clic) et se ferme. La disposition est retenue
   dans le navigateur. Sur téléphone : une fenêtre à la fois.
   ========================================================= */
const CLE_FENETRES = "max-studio-fenetres";
const LISTE_FENETRES = ["sequenceur", "playlist", "mixeur", "samples", "projet", "credits", "bibliotheque"];
const etatFenetres = {};     // etatFenetres[id] = { x, y, l, h, ouverte, agrandie }
let ordreFenetres = [];      // de la plus au fond à la plus devant

const estTelephone = () => window.innerWidth <= 700;
const bureau = () => document.getElementById("bureau");

// Disposition de départ, calculée selon la taille de l'écran
function dispositionParDefaut() {
  const L = bureau().clientWidth, H = bureau().clientHeight, m = 8;
  const hautH = Math.round(H * 0.58);
  const gauche = Math.round(L * 0.6);
  return {
    sequenceur: { x: m, y: m, l: gauche - m * 1.5, h: hautH - m * 1.5, ouverte: true },
    playlist: { x: gauche + m / 2, y: m, l: L - gauche - m * 1.5, h: hautH - m * 1.5, ouverte: true },
    mixeur: { x: m, y: hautH + m / 2, l: L - m * 2, h: H - hautH - m * 1.5, ouverte: true },
    samples: { x: L * 0.2, y: H * 0.12, l: 560, h: 330, ouverte: false },
    projet: { x: L * 0.25, y: H * 0.16, l: 600, h: 320, ouverte: false },
    credits: { x: L * 0.3, y: H * 0.2, l: 620, h: 340, ouverte: false },
    bibliotheque: { x: Math.max(m, L - 620), y: m, l: Math.min(600, L - m * 2), h: H - m * 2, ouverte: false }
  };
}

function lireDisposition() {
  try { return JSON.parse(localStorage.getItem(CLE_FENETRES)) || null; } catch (e) { return null; }
}
function enregistrerDisposition() {
  try { localStorage.setItem(CLE_FENETRES, JSON.stringify({ etat: etatFenetres, ordre: ordreFenetres })); } catch (e) { /* stockage indisponible */ }
}

function elementFenetre(id) { return document.getElementById("f-" + id); }

// Place une fenêtre selon son état (en restant dans le bureau)
function placerFenetre(id) {
  const el = elementFenetre(id), e = etatFenetres[id];
  const L = bureau().clientWidth, H = bureau().clientHeight;
  el.classList.toggle("ouverte", e.ouverte);
  el.classList.toggle("agrandie", Boolean(e.agrandie));
  if (e.agrandie) {
    Object.assign(el.style, { left: "0px", top: "0px", width: L + "px", height: H + "px" });
    return;
  }
  e.l = Math.min(Math.max(260, e.l), L);
  e.h = Math.min(Math.max(140, e.h), H);
  e.x = Math.min(Math.max(0, e.x), Math.max(0, L - 80));          // on garde toujours un bout visible
  e.y = Math.min(Math.max(0, e.y), Math.max(0, H - 32));
  Object.assign(el.style, { left: e.x + "px", top: e.y + "px", width: e.l + "px", height: e.h + "px" });
}

function rangerFenetres() {
  const defaut = dispositionParDefaut();
  LISTE_FENETRES.forEach(id => { etatFenetres[id] = defaut[id]; placerFenetre(id); });
  ordreFenetres = ["samples", "projet", "credits", "bibliotheque", "mixeur", "playlist", "sequenceur"];
  appliquerOrdre("sequenceur");
  enregistrerDisposition();
}

// Met une fenêtre devant les autres (et l'ouvre si besoin)
function mettreDevant(id, ouvrir = true) {
  if (ouvrir) etatFenetres[id].ouverte = true;
  ordreFenetres = ordreFenetres.filter(x => x !== id).concat(id);
  placerFenetre(id);
  appliquerOrdre(id);
  enregistrerDisposition();
}

function appliquerOrdre(active) {
  ordreFenetres.forEach((id, i) => { elementFenetre(id).style.zIndex = 10 + i; });
  // La fenêtre active = la plus devant parmi les ouvertes
  const visibles = ordreFenetres.filter(id => etatFenetres[id].ouverte);
  const devant = active && etatFenetres[active].ouverte ? active : visibles[visibles.length - 1];
  LISTE_FENETRES.forEach(id => elementFenetre(id).classList.toggle("active", id === devant));
  majDock(devant);
}

function fermerFenetre(id) {
  etatFenetres[id].ouverte = false;
  placerFenetre(id);
  appliquerOrdre(null);
  enregistrerDisposition();
}

// Bouton du dock (ou Alt+chiffre) : ouvre, met devant, ou ferme si elle est déjà devant
function basculerFenetre(id) {
  const devant = elementFenetre(id).classList.contains("active");
  if (estTelephone()) { mettreDevant(id); return; }   // sur téléphone, un onglet ne se ferme pas
  if (etatFenetres[id].ouverte && devant) fermerFenetre(id);
  else mettreDevant(id);
}

function majDock(active) {
  document.querySelectorAll(".bouton-dock").forEach(b => {
    const id = b.dataset.fenetre;
    b.classList.toggle("ouverte", etatFenetres[id].ouverte);
    b.classList.toggle("active", id === active);
  });
}

function construireFenetres() {
  const memoire = lireDisposition();
  const defaut = dispositionParDefaut();
  LISTE_FENETRES.forEach(id => {
    etatFenetres[id] = Object.assign({}, defaut[id], memoire && memoire.etat && memoire.etat[id]);
  });
  ordreFenetres = memoire && Array.isArray(memoire.ordre)
    ? memoire.ordre.filter(id => LISTE_FENETRES.includes(id))
    : ["samples", "projet", "credits", "bibliotheque", "mixeur", "playlist", "sequenceur"];
  // Une fenêtre ajoutée dans une nouvelle version passe tout au fond
  LISTE_FENETRES.forEach(id => { if (!ordreFenetres.includes(id)) ordreFenetres.unshift(id); });

  const dock = document.getElementById("dock-fenetres");
  LISTE_FENETRES.forEach((id, i) => {
    const el = elementFenetre(id);
    // On range le contenu existant dans une zone qui défile, sous une barre de titre
    const contenu = document.createElement("div");
    contenu.className = "fenetre-contenu";
    while (el.firstChild) contenu.appendChild(el.firstChild);
    const titre = document.createElement("div");
    titre.className = "fenetre-titre";
    titre.innerHTML = `${svg(el.dataset.icone)}<span class="nom">${el.dataset.titre}</span>` +
      `<button class="aide-fenetre" title="Comprendre cette fenêtre (scène animée)" aria-label="Aide">?</button>` +
      `<button class="agrandir" title="Agrandir / réduire (double-clic sur la barre)" aria-label="Agrandir">${svg("agrandir")}</button>` +
      `<button class="fermer" title="Fermer (rouvre-la depuis le dock)" aria-label="Fermer">${svg("fermer")}</button>`;
    const poignee = document.createElement("div");
    poignee.className = "poignee-taille";
    poignee.title = "Glisser pour redimensionner";
    el.append(titre, contenu, poignee);

    titre.querySelector(".fermer").onclick = () => fermerFenetre(id);
    titre.querySelector(".aide-fenetre").onclick = () => aideFenetre(id);
    titre.querySelector(".agrandir").onclick = () => { etatFenetres[id].agrandie = !etatFenetres[id].agrandie; mettreDevant(id); };
    titre.addEventListener("dblclick", e => { if (!e.target.closest("button") && !estTelephone()) titre.querySelector(".agrandir").click(); });
    el.addEventListener("pointerdown", () => { if (!el.classList.contains("active")) mettreDevant(id); }, true);

    activerGlisser(titre, id, "deplacer");
    activerGlisser(poignee, id, "taille");

    // Bouton du dock
    const b = document.createElement("button");
    b.className = "bouton-dock";
    b.dataset.fenetre = id;
    b.title = `${el.dataset.titre} (Alt+${i + 1})`;
    b.innerHTML = `${svg(el.dataset.icone)}<span>${el.dataset.titre}</span><kbd>${i + 1}</kbd>`;
    b.onclick = () => basculerFenetre(id);
    dock.appendChild(b);
    placerFenetre(id);
  });

  // Sur téléphone, il faut toujours une fenêtre devant
  if (estTelephone() && !LISTE_FENETRES.some(id => etatFenetres[id].ouverte)) etatFenetres.sequenceur.ouverte = true;
  appliquerOrdre(null);

  // Si l'écran change de taille, les fenêtres restent dans le bureau
  let minuterie = null;
  window.addEventListener("resize", () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(() => { LISTE_FENETRES.forEach(placerFenetre); construirePlaylist(); }, 150);
  });
}

// Déplacement (barre de titre) et redimensionnement (poignée) au pointeur
function activerGlisser(zone, id, mode) {
  let depart = null;
  zone.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target.closest("button") || estTelephone()) return;
    const etat = etatFenetres[id];
    if (etat.agrandie && mode === "deplacer") {
      // On "décroche" une fenêtre agrandie : elle reprend sa taille sous le pointeur
      etat.agrandie = false;
      etat.x = e.clientX - etat.l / 2;
      etat.y = 0;
      placerFenetre(id);
    }
    depart = { x: e.clientX, y: e.clientY, etat: { ...etat } };
    zone.setPointerCapture(e.pointerId);
    document.body.classList.add("glisse-fenetre");
    e.preventDefault();
  });
  zone.addEventListener("pointermove", e => {
    if (!depart) return;
    const dx = e.clientX - depart.x, dy = e.clientY - depart.y, etat = etatFenetres[id];
    if (mode === "deplacer") { etat.x = depart.etat.x + dx; etat.y = depart.etat.y + dy; }
    else { etat.l = depart.etat.l + dx; etat.h = depart.etat.h + dy; }
    placerFenetre(id);
  });
  const fin = () => {
    if (!depart) return;
    depart = null;
    document.body.classList.remove("glisse-fenetre");
    enregistrerDisposition();
    if (id === "playlist") construirePlaylist();
  };
  zone.addEventListener("pointerup", fin);
  zone.addEventListener("pointercancel", fin);
}


/* =========================================================
   MODULE : INFOBULLES MAISON
   Les "title" natifs sont remplacés par une bulle au style du site,
   qui met en valeur le raccourci clavier écrit entre parenthèses.
   ========================================================= */
function activerInfobulles() {
  const bulle = document.getElementById("infobulle");
  let cible = null;
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const el = e.target.closest("[title], [data-info]");
    if (!el || el === cible) return;
    if (el.title) { el.dataset.info = el.title; el.removeAttribute("title"); }   // évite la bulle native en double
    cible = el;
    const texte = el.dataset.info;
    if (!texte) return;
    // "Lecture / pause (Espace)" -> le raccourci est affiché comme une touche
    const morceaux = texte.match(/^(.*?)\s*\(([^()]*(?:Ctrl|Maj|Alt|Espace|F1|Échap|Suppr|[A-Z])[^()]*)\)\s*$/);
    bulle.innerHTML = "";
    bulle.append(morceaux ? morceaux[1] : texte);
    if (morceaux) { const k = document.createElement("kbd"); k.textContent = morceaux[2]; bulle.appendChild(k); }
    bulle.style.display = "block";
    const r = el.getBoundingClientRect();
    const l = bulle.offsetWidth, h = bulle.offsetHeight;
    let x = r.left + r.width / 2 - l / 2, y = r.bottom + 8;
    if (y + h > window.innerHeight - 4) y = r.top - h - 8;
    bulle.style.left = Math.max(4, Math.min(window.innerWidth - l - 4, x)) + "px";
    bulle.style.top = Math.max(4, y) + "px";
  });
  document.addEventListener("pointerout", e => {
    if (!cible || (e.relatedTarget && cible.contains(e.relatedTarget))) return;
    cible = null;
    bulle.style.display = "none";
  });
  document.addEventListener("pointerdown", () => { bulle.style.display = "none"; cible = null; });
}


/* =========================================================
   MODULE : THÈMES ET MODE ÉCONOMIE
   ========================================================= */
const CLE_THEME = "max-studio-theme";
let modeEco = false;

function appliquerTheme(theme) {
  document.body.dataset.theme = theme;
  document.getElementById("choix-theme").value = theme;
  try { localStorage.setItem(CLE_THEME, theme); } catch (e) { /* pas grave */ }
}

function basculerEco(forcer) {
  modeEco = typeof forcer === "boolean" ? forcer : !modeEco;
  document.getElementById("bouton-eco").classList.toggle("actif", modeEco);
  if (modeEco) {
    // On vide les affichages animés (ils ne sont plus mis à jour)
    document.querySelectorAll(".vumetre div").forEach(d => { d.style.width = ""; d.style.height = "0"; });
    const c = document.getElementById("oscillo");
    c.getContext("2d").clearRect(0, 0, c.width, c.height);
  }
  try { localStorage.setItem("max-studio-eco", modeEco ? "1" : ""); } catch (e) { /* pas grave */ }
}

/* Marge de calcul : à chaque battement d'horloge, on regarde combien de temps
   d'avance on a sur le son. Si cette avance devient trop petite, l'ordinateur
   peine à suivre : le son risque de craquer. */
let margeMin = 1, alerteMargeDonnee = false;
function noterMarge(temps) {
  const avance = temps - Tone.context.rawContext.currentTime;
  if (avance < margeMin) margeMin = avance;
}
function majVoyantMarge() {
  const risque = Tone.Transport.state === "started" && margeMin < 0.015;
  document.getElementById("voyant-marge").classList.toggle("risque", risque);
  if (risque && !alerteMargeDonnee && !modeEco) {
    alerteMargeDonnee = true;
    afficherMessage("L'ordinateur peine à suivre : le son risque de craquer. Essaie le mode ÉCO (en haut à droite), ou coupe quelques effets.", true, 10000);
  }
  margeMin = 1;
}
