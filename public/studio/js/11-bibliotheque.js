/* MAX Studio — 11-bibliotheque.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : BIBLIOTHÈQUE DE SONS
   On relie un dossier de l'ordinateur où l'on range ses packs :
     MesPacks/
       Pack Trap/        <- chaque sous-dossier = un pack
         kick 01.wav
       Lofi Drums.zip    <- un .zip = un pack aussi (lu sans décompresser)
   Deux façons de relier le dossier :
   - Chrome / Edge (fichier ouvert sur l'ordinateur) : le dossier est RETENU,
     au prochain lancement il suffit de cliquer sur RECONNECTER.
   - Ailleurs (claude.ai, autres navigateurs) : on choisit le dossier, mais
     il faut le re-choisir à chaque visite (le navigateur ne le garde pas).
   Les sons ne sont lus que quand on les écoute ou qu'on les ajoute.
   ========================================================= */
const EXTENSIONS_AUDIO = /\.(wav|mp3|ogg|flac|m4a|aac|aif|aiff)$/i;
const FICHIER_LICENCE = /(licen[cs]e|readme|lisez|credits?|terms)[^/]*\.(txt|md)$/i;
const TAILLE_MAX_ZIP = 400 * 1024 * 1024;   // au-delà, le navigateur risque de manquer de mémoire
const MAX_LIGNES_AFFICHEES = 300;

const bibliotheque = {
  nom: "",          // nom du dossier relié
  entrees: [],      // { pack, chemin, nom, taille, lire: () => Promise<ArrayBuffer> }
  licences: {},     // licences[pack] = () => Promise<texte>
  poignee: null     // dossier retenu (Chrome / Edge seulement)
};

// ---------- Petite base de données du navigateur (pour retenir le dossier) ----------
function ouvrirBase() {
  return new Promise((ok, ko) => {
    const demande = indexedDB.open("max-studio", 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore("cles");
    demande.onsuccess = () => ok(demande.result);
    demande.onerror = () => ko(demande.error);
  });
}
async function baseEcrire(cle, valeur) {
  const base = await ouvrirBase();
  return new Promise(ok => { const t = base.transaction("cles", "readwrite"); t.objectStore("cles").put(valeur, cle); t.oncomplete = () => ok(); t.onerror = () => ok(); });
}
async function baseLire(cle) {
  const base = await ouvrirBase();
  return new Promise(ok => { const r = base.transaction("cles").objectStore("cles").get(cle); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
}

// ---------- Lecture des fichiers .zip, sans bibliothèque externe ----------
/* Un .zip se termine par un "sommaire" (répertoire central) qui liste chaque fichier :
   son nom, sa taille, et où il commence. Les fichiers sont soit stockés tels quels,
   soit compressés en "deflate", que les navigateurs récents savent décompresser. */
async function lireSommaireZip(octets) {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 65557); i--) {
    if (vue.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error("ce fichier n'est pas un .zip valide");
  const nb = vue.getUint16(fin + 10, true);
  let pos = vue.getUint32(fin + 16, true);
  if (pos === 0xffffffff) throw new Error("format ZIP64 (trop gros) non géré");
  const fichiers = [];
  const decodeur = new TextDecoder("utf-8");
  for (let k = 0; k < nb; k++) {
    if (vue.getUint32(pos, true) !== 0x02014b50) break;
    const methode = vue.getUint16(pos + 10, true);
    const tailleCompressee = vue.getUint32(pos + 20, true);
    const taille = vue.getUint32(pos + 24, true);
    const lnom = vue.getUint16(pos + 28, true), lextra = vue.getUint16(pos + 30, true), lcom = vue.getUint16(pos + 32, true);
    const debutLocal = vue.getUint32(pos + 42, true);
    const nom = decodeur.decode(octets.subarray(pos + 46, pos + 46 + lnom));
    fichiers.push({ nom, methode, tailleCompressee, taille, debutLocal });
    pos += 46 + lnom + lextra + lcom;
  }
  return fichiers;
}

async function extraireDuZip(octets, f) {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const debut = f.debutLocal + 30 + vue.getUint16(f.debutLocal + 26, true) + vue.getUint16(f.debutLocal + 28, true);
  const donnees = octets.subarray(debut, debut + f.tailleCompressee);
  if (f.methode === 0) return donnees.slice().buffer;   // stocké sans compression
  if (f.methode !== 8) throw new Error("compression non gérée");
  if (typeof DecompressionStream === "undefined") throw new Error("navigateur trop ancien pour lire ce .zip");
  const flux = new Blob([donnees]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(flux).arrayBuffer();
}

// Ajoute le contenu d'un .zip comme un pack
async function ajouterZip(nomPack, lireOctets, taille) {
  if (taille > TAILLE_MAX_ZIP) {
    afficherMessage(`« ${nomPack} » fait plus de 400 Mo : décompresse-le dans le dossier pour l'utiliser.`, true, 9000);
    return;
  }
  let octets;
  try {
    octets = new Uint8Array(await lireOctets());
    const fichiers = await lireSommaireZip(octets);
    fichiers.forEach(f => {
      const base = f.nom.split("/").pop();
      if (f.nom.endsWith("/") || f.nom.includes("__MACOSX") || base.startsWith("._")) return;   // dossiers et fichiers cachés de Mac
      if (EXTENSIONS_AUDIO.test(f.nom)) {
        bibliotheque.entrees.push({ pack: nomPack, chemin: f.nom, nom: nomSansExtension(base), taille: f.taille, lire: () => extraireDuZip(octets, f) });
      } else if (FICHIER_LICENCE.test(base) && !bibliotheque.licences[nomPack]) {
        bibliotheque.licences[nomPack] = async () => new TextDecoder().decode(await extraireDuZip(octets, f));
      }
    });
  } catch (e) {
    afficherMessage(`Pack « ${nomPack} » illisible : ${e.message}.`, true, 8000);
  }
}

// ---------- Parcours d'un dossier ----------
// Méthode 1 : dossier retenu (Chrome / Edge), parcouru avec ses "poignées"
async function parcourirPoignee(dossier, chemin, pack) {
  for await (const [nom, poignee] of dossier.entries()) {
    const ici = chemin ? chemin + "/" + nom : nom;
    const packIci = pack || (poignee.kind === "directory" ? nom : "(sons en vrac)");
    if (poignee.kind === "directory") { await parcourirPoignee(poignee, ici, packIci); continue; }
    if (EXTENSIONS_AUDIO.test(nom)) {
      const fichier = await poignee.getFile();
      bibliotheque.entrees.push({ pack: packIci, chemin: ici, nom: nomSansExtension(nom), taille: fichier.size, lire: async () => (await poignee.getFile()).arrayBuffer() });
    } else if (/\.zip$/i.test(nom)) {
      const fichier = await poignee.getFile();
      await ajouterZip(pack ? pack + " / " + nomSansExtension(nom) : nomSansExtension(nom), async () => (await poignee.getFile()).arrayBuffer(), fichier.size);
    } else if (FICHIER_LICENCE.test(nom) && pack && !bibliotheque.licences[packIci]) {
      bibliotheque.licences[packIci] = async () => (await poignee.getFile()).text();
    }
  }
}

// Méthode 2 : liste de fichiers (choix de dossier classique, .zip ou fichiers isolés)
async function ajouterListeFichiers(fichiers, packParDefaut) {
  for (const f of fichiers) {
    const morceaux = (f.webkitRelativePath || f.name).split("/");
    // Avec un dossier choisi : morceaux[0] = le dossier relié, morceaux[1] = le pack
    const pack = f.webkitRelativePath ? (morceaux.length > 2 ? morceaux[1] : "(sons en vrac)") : packParDefaut;
    if (EXTENSIONS_AUDIO.test(f.name)) {
      bibliotheque.entrees.push({ pack, chemin: f.webkitRelativePath || f.name, nom: nomSansExtension(f.name), taille: f.size, lire: () => f.arrayBuffer() });
    } else if (/\.zip$/i.test(f.name)) {
      await ajouterZip(f.webkitRelativePath && morceaux.length > 2 ? pack + " / " + nomSansExtension(f.name) : nomSansExtension(f.name), () => f.arrayBuffer(), f.size);
    } else if (FICHIER_LICENCE.test(f.name) && !bibliotheque.licences[pack]) {
      bibliotheque.licences[pack] = () => f.text();
    }
  }
}

function viderBibliotheque(nom) {
  bibliotheque.nom = nom;
  bibliotheque.entrees = [];
  bibliotheque.licences = {};
}

async function scannerPoignee() {
  const poignee = bibliotheque.poignee;
  viderBibliotheque(poignee.name);
  afficherEtatBiblio("Lecture du dossier…");
  try { await parcourirPoignee(poignee, "", null); }
  catch (e) { afficherMessage("Impossible de lire le dossier : " + e.message, true); }
  finScan();
}

function finScan() {
  bibliotheque.entrees.sort((a, b) => a.pack.localeCompare(b.pack) || a.chemin.localeCompare(b.chemin));
  construireBibliotheque();
  const packs = new Set(bibliotheque.entrees.map(e => e.pack)).size;
  afficherMessage(`Bibliothèque : ${bibliotheque.entrees.length} sons dans ${packs} pack(s).`, false, 4000);
}

// Bouton RELIER UN DOSSIER
async function relierDossier() {
  if (window.showDirectoryPicker) {
    try {
      const poignee = await window.showDirectoryPicker({ id: "max-studio-packs", mode: "read" });
      bibliotheque.poignee = poignee;
      try { await baseEcrire("dossier-packs", poignee); } catch (e) { /* pas retenu : tant pis */ }
      await scannerPoignee();
      return;
    } catch (e) {
      if (e.name === "AbortError") return;   // l'utilisateur a annulé
      // Sinon (bloqué dans cette page, ex. claude.ai) : on passe à la méthode classique
    }
  }
  document.getElementById("choix-dossier").click();
}

// Au lancement : si un dossier a été retenu, on le relit (ou on propose RECONNECTER)
async function retrouverDossier() {
  if (!window.showDirectoryPicker || !window.indexedDB) return;
  let poignee = null;
  try { poignee = await baseLire("dossier-packs"); } catch (e) { return; }
  if (!poignee) return;
  bibliotheque.poignee = poignee;
  bibliotheque.nom = poignee.name;
  let permission = "prompt";
  try { permission = await poignee.queryPermission({ mode: "read" }); } catch (e) { /* ignoré */ }
  if (permission === "granted") await scannerPoignee();
  else construireBibliotheque();   // affichera le bouton RECONNECTER
}

async function reconnecterDossier() {
  try {
    const permission = await bibliotheque.poignee.requestPermission({ mode: "read" });
    if (permission === "granted") await scannerPoignee();
  } catch (e) { afficherMessage("Le navigateur a refusé l'accès au dossier.", true); }
}

// ---------- Écoute ----------
const cacheEcoute = new Map();   // sons déjà décodés (les 30 derniers)
let lecteurEcoute = null, volumeEcoute = null, entreeEnEcoute = null;

async function decoderEntree(entree) {
  if (cacheEcoute.has(entree)) return cacheEcoute.get(entree);
  const octets = await entree.lire();
  const buffer = await decoderAudio(octets);
  cacheEcoute.set(entree, buffer);
  if (cacheEcoute.size > 30) cacheEcoute.delete(cacheEcoute.keys().next().value);
  return buffer;
}

async function ecouterEntree(entree, ligne) {
  if (!audioPret) return;
  await reveillerAudio();
  if (!lecteurEcoute) {
    volumeEcoute = new Tone.Volume(Number(document.getElementById("volume-ecoute").value)).toDestination();
    lecteurEcoute = new Tone.Player({ fadeOut: 0.01 }).connect(volumeEcoute);
  }
  if (lecteurEcoute.state === "started") lecteurEcoute.stop();
  document.querySelectorAll(".biblio-ligne.ecoute").forEach(l => l.classList.remove("ecoute"));
  if (entreeEnEcoute === entree) { entreeEnEcoute = null; return; }   // 2e clic = arrêter
  entreeEnEcoute = entree;
  try {
    lecteurEcoute.buffer = await decoderEntree(entree);
    if (entreeEnEcoute !== entree) return;   // on a cliqué ailleurs entre-temps
    ligne.classList.add("ecoute");
    lecteurEcoute.onstop = () => { ligne.classList.remove("ecoute"); if (entreeEnEcoute === entree) entreeEnEcoute = null; };
    lecteurEcoute.start();
  } catch (e) {
    entreeEnEcoute = null;
    afficherMessage(`« ${entree.nom} » ne peut pas être lu.`, true);
  }
}

// ---------- Ajout au projet ----------
async function ajouterEntreeAuProjet(entree) {
  if (!audioPret) return;
  const source = `Bibliothèque — ${entree.pack} / ${entree.chemin.split("/").pop()}`;
  // Déjà importé ? On réutilise le même son au lieu de le copier deux fois
  const deja = Object.entries(projet.samples).find(([, s]) => s.source === source);
  if (deja && buffers[deja[0]]) {
    const piste = ajouterPiste({ type: "sample", sampleId: deja[0] });
    noterChangement(false);
    afficherMessage(`« ${entree.nom} » ajouté (réutilisé).`, false, 2500);
    proposerDansPlaylist(piste);
    return piste;
  }
  try {
    const octets = await entree.lire();
    const licence = bibliotheque.licences[entree.pack] ? "voir la licence du pack" : "";
    return await ajouterSample(octets, { nom: entree.nom, source, licence });
  } catch (e) {
    afficherMessage(`Impossible d'ajouter « ${entree.nom} » : ${e.message}`, true);
  }
}

async function afficherLicence(pack) {
  try {
    const texte = await bibliotheque.licences[pack]();
    const fenetre = document.getElementById("biblio-licence");
    fenetre.querySelector("h4").textContent = "LICENCE — " + pack;
    fenetre.querySelector("pre").textContent = texte.slice(0, 20000);
    fenetre.classList.add("visible");
  } catch (e) { afficherMessage("Impossible de lire la licence.", true); }
}

// ---------- Affichage ----------
function afficherEtatBiblio(texte) { document.getElementById("biblio-etat").textContent = texte; }

const enTaille = o => o > 1048576 ? (o / 1048576).toFixed(1) + " Mo" : Math.max(1, Math.round(o / 1024)) + " Ko";

function construireBibliotheque() {
  const reconnecter = document.getElementById("bouton-reconnecter");
  const besoinPermission = bibliotheque.poignee && !bibliotheque.entrees.length;
  reconnecter.style.display = besoinPermission ? "" : "none";
  reconnecter.textContent = "RECONNECTER « " + (bibliotheque.nom || "dossier") + " »";
  document.getElementById("bouton-actualiser").style.display = bibliotheque.poignee && !besoinPermission ? "" : "none";

  // Liste des packs pour le filtre
  const packs = [...new Set(bibliotheque.entrees.map(e => e.pack))];
  const filtre = document.getElementById("biblio-pack");
  const ancien = filtre.value;
  filtre.innerHTML = '<option value="">tous les packs</option>';
  packs.forEach(p => { const o = document.createElement("option"); o.value = p; o.textContent = p; filtre.appendChild(o); });
  filtre.value = packs.includes(ancien) ? ancien : "";

  afficherEtatBiblio(bibliotheque.entrees.length
    ? `DOSSIER « ${bibliotheque.nom} » · ${bibliotheque.entrees.length} sons · ${packs.length} pack(s)`
    : besoinPermission ? `Le dossier « ${bibliotheque.nom} » est retenu : clique sur RECONNECTER pour le relire.` : "");
  afficherListeBiblio();
}

function afficherListeBiblio() {
  const liste = document.getElementById("biblio-liste");
  liste.innerHTML = "";
  if (!bibliotheque.entrees.length) {
    liste.innerHTML = `<div class="etat-vide">Aucun dossier relié.<br>Range tes packs dans un dossier de ton ordinateur (un sous-dossier ou un .zip par pack), puis clique sur « RELIER UN DOSSIER ».</div>`;
    return;
  }
  const recherche = document.getElementById("biblio-recherche").value.trim().toLowerCase();
  const pack = document.getElementById("biblio-pack").value;
  const mots = recherche.split(/\s+/).filter(Boolean);
  const trouves = bibliotheque.entrees.filter(e =>
    (!pack || e.pack === pack) && mots.every(m => (e.pack + " " + e.chemin).toLowerCase().includes(m)));

  let packCourant = null;
  trouves.slice(0, MAX_LIGNES_AFFICHEES).forEach(entree => {
    if (entree.pack !== packCourant) {
      packCourant = entree.pack;
      const titre = document.createElement("div");
      titre.className = "biblio-pack";
      titre.textContent = entree.pack;
      if (bibliotheque.licences[entree.pack]) {
        const b = petitBouton("LICENCE", false, "Lire la licence de ce pack", () => afficherLicence(entree.pack));
        titre.appendChild(b);
      }
      liste.appendChild(titre);
    }
    const ligne = document.createElement("div");
    ligne.className = "biblio-ligne";
    const ecoute = petitBouton("▶", false, "Écouter (2e clic : arrêter)", () => ecouterEntree(entree, ligne));
    ecoute.classList.add("bouton-ecoute");
    const nom = document.createElement("span");
    nom.className = "biblio-nom";
    nom.textContent = entree.nom;
    const infos = document.createElement("span");
    infos.className = "biblio-infos";
    infos.textContent = enTaille(entree.taille);
    const ajout = petitBouton("+ PISTE", false, "Ajouter ce son comme nouvelle piste (ou double-clic sur la ligne, ou glisser la ligne sur la playlist)", () => ajouterEntreeAuProjet(entree));
    ligne.ondblclick = () => ajouterEntreeAuProjet(entree);
    rendreGlissable(ligne, () => ajouterEntreeAuProjet(entree));
    ligne.append(ecoute, nom, infos, ajout);
    liste.appendChild(ligne);
  });
  if (trouves.length > MAX_LIGNES_AFFICHEES) {
    const plus = document.createElement("div");
    plus.className = "etat-vide";
    plus.textContent = `${trouves.length - MAX_LIGNES_AFFICHEES} autres sons : affine la recherche ou choisis un pack.`;
    liste.appendChild(plus);
  }
  if (!trouves.length) liste.innerHTML = '<div class="etat-vide">Aucun son ne correspond à la recherche.</div>';
}

function activerBibliotheque() {
  relier("bouton-relier-dossier", "click", relierDossier);
  relier("bouton-reconnecter", "click", reconnecterDossier);
  relier("bouton-actualiser", "click", scannerPoignee);
  relier("bouton-biblio-zip", "click", () => document.getElementById("choix-zip").click());
  relier("bouton-biblio-fichiers", "click", () => document.getElementById("choix-biblio-fichiers").click());
  relier("choix-dossier", "change", async e => {
    const fichiers = [...e.target.files];
    e.target.value = "";
    if (!fichiers.length) return;
    bibliotheque.poignee = null;
    viderBibliotheque((fichiers[0].webkitRelativePath || "dossier").split("/")[0]);
    afficherEtatBiblio("Lecture du dossier…");
    await ajouterListeFichiers(fichiers, "(sons en vrac)");
    finScan();
  });
  relier("choix-zip", "change", async e => {
    const fichiers = [...e.target.files];
    e.target.value = "";
    if (!bibliotheque.nom) bibliotheque.nom = "packs ajoutés";
    for (const f of fichiers) await ajouterZip(nomSansExtension(f.name), () => f.arrayBuffer(), f.size);
    finScan();
  });
  relier("choix-biblio-fichiers", "change", async e => {
    const fichiers = [...e.target.files];
    e.target.value = "";
    if (!bibliotheque.nom) bibliotheque.nom = "sons ajoutés";
    await ajouterListeFichiers(fichiers, "Sons ajoutés");
    finScan();
  });
  relier("biblio-recherche", "input", afficherListeBiblio);
  relier("biblio-pack", "change", afficherListeBiblio);
  relier("volume-ecoute", "input", e => { if (volumeEcoute) volumeEcoute.volume.value = Number(e.target.value); });
  relier("fermer-licence", "click", () => document.getElementById("biblio-licence").classList.remove("visible"));
  // Choisir un dossier n'est possible que sur ordinateur
  if (!window.showDirectoryPicker && !("webkitdirectory" in document.createElement("input"))) {
    document.getElementById("bouton-relier-dossier").disabled = true;
  }
  construireBibliotheque();
  retrouverDossier();
}


/* =========================================================
   MODULE : FREESOUND (recherche de sons Creative Commons)
   Freesound est une grande banque de sons sous licences Creative Commons.
   Pour l'interroger, il faut une clé d'API… qui ne doit JAMAIS être visible
   dans la page. On passe donc par le petit serveur MAX Studio (dossier
   « serveur », hébergé sur Render) : la page lui demande, lui demande à Freesound.
   Sur claude.ai, la page n'a pas le droit de contacter d'autres sites :
   la recherche marche dans la version GitHub Pages ou le fichier sur l'ordinateur.
   ========================================================= */
const CLE_SERVEUR = "max-studio-serveur";
let serveurIntegre = "";   // rempli si MAX Studio est servi par Game Night (serveur sur le même site)

function adresseServeur() {
  let enregistre = "";
  try { enregistre = (localStorage.getItem(CLE_SERVEUR) || "").replace(/\/+$/, ""); } catch (e) { /* pas grave */ }
  return enregistre || serveurIntegre;
}

/* MAX Studio hébergé sur Game Night (adresse …/studio/) : le serveur est sur
   le même site, on le trouve tout seul, sans rien configurer. */
async function detecterServeurIntegre() {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const reponse = await fetch("api/sante", { cache: "no-store" });
    if (!reponse.ok) return;
    const infos = await reponse.json();
    if (infos && infos.ok) {
      serveurIntegre = new URL(".", location.href).href.replace(/\/+$/, "");
      majEtatServeur();
    }
  } catch (e) { /* pas de serveur intégré : on reste en mode manuel */ }
}

function enregistrerServeur() {
  const champ = document.getElementById("adresse-serveur");
  const adresse = champ.value.trim().replace(/\/+$/, "");
  if (adresse && !/^https?:\/\//i.test(adresse)) { afficherMessage("L'adresse doit commencer par https://", true); return; }
  try { localStorage.setItem(CLE_SERVEUR, adresse); } catch (e) { /* pas grave */ }
  majEtatServeur();
  if (adresse) testerServeur();
}

async function appelServeur(chemin) {
  const adresse = adresseServeur();
  if (!adresse) throw new Error("aucun serveur configuré");
  let reponse;
  try { reponse = await fetch(adresse + chemin); }
  catch (e) { throw new Error("serveur injoignable (endormi, mauvaise adresse, ou page ouverte sur claude.ai qui bloque les autres sites)"); }
  if (!reponse.ok) {
    let detail = "";
    try { detail = (await reponse.json()).erreur || ""; } catch (e) { /* pas de détail */ }
    throw new Error(detail || "le serveur a répondu " + reponse.status);
  }
  return reponse;
}

async function testerServeur() {
  try {
    const infos = await (await appelServeur("/api/sante")).json();
    afficherMessage(infos.freesound ? "Serveur OK : la recherche Freesound est prête." : "Serveur OK, mais sans clé Freesound (variable FREESOUND_CLE à régler sur Render).", !infos.freesound, 6000);
  } catch (e) { afficherMessage("Serveur : " + e.message, true, 9000); }
}

function majEtatServeur() {
  const adresse = adresseServeur();
  document.getElementById("adresse-serveur").value = adresse === serveurIntegre ? "" : adresse;
  document.getElementById("freesound-recherche").disabled = !adresse;
  document.getElementById("bouton-freesound").disabled = !adresse;
  document.getElementById("freesound-etat").textContent = adresse === serveurIntegre && serveurIntegre
    ? "Serveur intégré (Game Night) : prêt. La recherche demande que la clé FREESOUND_CLE soit réglée sur Render."
    : adresse
    ? "Serveur : " + adresse
    : "Pas encore de serveur : mets en ligne le dossier « serveur » sur Render (voir le README), puis colle son adresse ici.";
}

async function rechercherFreesound() {
  const q = document.getElementById("freesound-recherche").value.trim();
  if (!q) return;
  const liste = document.getElementById("freesound-liste");
  liste.innerHTML = '<div class="etat-vide">Recherche…</div>';
  try {
    const donnees = await (await appelServeur("/api/freesound/recherche?q=" + encodeURIComponent(q))).json();
    afficherResultatsFreesound(donnees.resultats || []);
  } catch (e) {
    liste.innerHTML = "";
    afficherMessage("Recherche impossible : " + e.message, true, 9000);
  }
}

function afficherResultatsFreesound(resultats) {
  const liste = document.getElementById("freesound-liste");
  liste.innerHTML = resultats.length ? "" : '<div class="etat-vide">Aucun son trouvé.</div>';
  resultats.forEach(r => {
    // Une "entrée" comme celles de la bibliothèque : elle sait lire ses octets (via le serveur)
    const entree = { pack: "Freesound", chemin: r.nom, nom: r.nom, taille: 0, lire: async () => (await appelServeur("/api/freesound/son/" + r.id)).arrayBuffer() };
    const ligne = document.createElement("div");
    ligne.className = "biblio-ligne";
    const ecoute = petitBouton("▶", false, "Écouter (2e clic : arrêter)", () => ecouterEntree(entree, ligne));
    ecoute.classList.add("bouton-ecoute");
    const nom = document.createElement("span");
    nom.className = "biblio-nom";
    nom.textContent = r.nom;
    const infos = document.createElement("span");
    infos.className = "biblio-infos" + (r.commercial === false ? " licence-nc" : "");
    infos.textContent = `${r.auteur} · ${r.licence} · ${r.duree.toFixed(1)} s`;
    infos.title = r.commercial === false ? "Licence « non commerciale » : tu ne pourras pas vendre un morceau qui utilise ce son." : "Licence : " + r.licence;
    const ajouter = async () => {
      try {
        const octets = await entree.lire();
        return await ajouterSample(octets, { nom: r.nom, source: r.page, auteur: r.auteur, licence: r.licence });
      } catch (e) { afficherMessage("Impossible de télécharger ce son : " + e.message, true); }
    };
    const ajout = petitBouton("+ PISTE", false, "Ajouter ce son comme piste (crédits remplis automatiquement) — ou glisser la ligne sur la playlist", ajouter);
    rendreGlissable(ligne, ajouter);
    ligne.append(ecoute, nom, infos, ajout);
    liste.appendChild(ligne);
  });
}

function activerFreesound() {
  majEtatServeur();
  detecterServeurIntegre();
  relier("bouton-serveur", "click", enregistrerServeur);
  relier("bouton-freesound", "click", rechercherFreesound);
  relier("freesound-recherche", "keydown", e => { if (e.key === "Enter") rechercherFreesound(); });
}
