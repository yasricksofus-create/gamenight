/* MAX Studio — 15-export-audio.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : EXPORT AUDIO (.wav et stems)
   Tone.Offline "joue" le projet en accéléré, sans haut-parleurs.
   Pendant le calcul, un voile empêche de modifier le projet
   (sinon un son créé à ce moment partirait dans le calcul).
   ========================================================= */
function afficherProgression(texte, fraction) {
  document.getElementById("texte-export").textContent = texte;
  document.getElementById("progression-export").style.width = Math.round(Math.min(1, Math.max(0, fraction)) * 100) + "%";
}

// Ce qu'il faut exporter, en unités : [début, fin]
function zoneAExporter() {
  if (projet.mode === "morceau") {
    if (boucleActive()) return [projet.boucle.debut * UNITES_PAR_MESURE, projet.boucle.fin * UNITES_PAR_MESURE];   // la zone de boucle seulement
    return [0, finMorceau()];
  }
  return [0, Number(document.getElementById("nb-boucles").value) * unitesDe(patternActif())];
}

// Rend le projet (ou seulement certaines pistes) en un AudioBuffer
async function rendreAudio(pistesIncluses, ignorerSolo) {
  const pattern = patternActif();
  const morceau = projet.mode === "morceau";
  const [debutU, finU] = zoneAExporter();
  const dureeMusique = (finU - debutU) * dureeUnite();
  const queue = Math.min(8, projet.reverbTaille + 1.5);   // on laisse résonner la fin

  const resultat = await Tone.Offline(async ({ transport }) => {
    transport.bpm.value = projet.bpm;
    transport.swing = projet.swing;
    transport.swingSubdivision = "16n";
    configurerSortie(false);
    const busHorsLigne = creerBus();
    await busHorsLigne.reverb.ready;
    const chaineHorsLigne = {};
    projet.pistes.filter(p => pistesIncluses.includes(p.id))
      .forEach(piste => brancherPiste(piste, chaineHorsLigne, busHorsLigne, { ignorerSolo }));
    let u = debutU;
    transport.scheduleRepeat(temps => {
      if (morceau) jouerMorceau(u, temps, chaineHorsLigne);
      else jouerUnite(pattern, u % unitesDe(pattern), temps, chaineHorsLigne);
      u++;
    }, "16i", 0, dureeMusique - dureeUnite() / 2);
    transport.start(0);
  }, dureeMusique + queue, 2);

  return resultat.get();
}

// Écrit un AudioBuffer en WAV 16 bits, par morceaux (la page reste réactive)
async function encoderWav(audioBuffer, progression) {
  const nbCanaux = audioBuffer.numberOfChannels;
  const frequence = audioBuffer.sampleRate;
  const nbEchantillons = audioBuffer.length;
  const octetsDonnees = nbEchantillons * nbCanaux * 2;
  const vue = new DataView(new ArrayBuffer(44 + octetsDonnees));
  const ecrireTexte = (pos, texte) => { for (let i = 0; i < texte.length; i++) vue.setUint8(pos + i, texte.charCodeAt(i)); };
  ecrireTexte(0, "RIFF"); vue.setUint32(4, 36 + octetsDonnees, true); ecrireTexte(8, "WAVE");
  ecrireTexte(12, "fmt "); vue.setUint32(16, 16, true); vue.setUint16(20, 1, true);
  vue.setUint16(22, nbCanaux, true); vue.setUint32(24, frequence, true);
  vue.setUint32(28, frequence * nbCanaux * 2, true); vue.setUint16(32, nbCanaux * 2, true);
  vue.setUint16(34, 16, true);
  ecrireTexte(36, "data"); vue.setUint32(40, octetsDonnees, true);

  const canaux = [];
  for (let c = 0; c < nbCanaux; c++) canaux.push(audioBuffer.getChannelData(c));
  let pos = 44;
  const TRANCHE = 200000;
  for (let debut = 0; debut < nbEchantillons; debut += TRANCHE) {
    const fin = Math.min(nbEchantillons, debut + TRANCHE);
    for (let i = debut; i < fin; i++) {
      for (let c = 0; c < nbCanaux; c++) {
        const v = Math.max(-1, Math.min(1, canaux[c][i]));
        vue.setInt16(pos, v < 0 ? v * 0x8000 : v * 0x7FFF, true);
        pos += 2;
      }
    }
    if (progression) progression(fin / nbEchantillons);
    await attendre(0);   // laisse le navigateur respirer
  }
  return vue.buffer;
}

/* Fichier .zip sans compression (plusieurs fichiers possibles).
   Sur claude.ai, le .wav doit passer par un .zip. */
const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(octets) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < octets.length; i++) crc = TABLE_CRC[(crc ^ octets[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function creerZip(fichiers) {   // fichiers = [{ nom, contenu (ArrayBuffer) }]
  const morceaux = [], central = [];
  let position = 0;
  fichiers.forEach(f => {
    const donnees = new Uint8Array(f.contenu);
    const nom = new TextEncoder().encode(f.nom);
    const crc = crc32(donnees);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(12, 0x21, true);   // date : 1er janvier 1980 (format DOS)
    local.setUint32(14, crc, true); local.setUint32(18, donnees.length, true);
    local.setUint32(22, donnees.length, true); local.setUint16(26, nom.length, true);
    const entree = new DataView(new ArrayBuffer(46));
    entree.setUint32(0, 0x02014b50, true); entree.setUint16(4, 20, true); entree.setUint16(6, 20, true);
    entree.setUint16(8, 0x0800, true);   // 0x0800 = noms de fichiers en UTF-8
    entree.setUint16(14, 0x21, true);
    entree.setUint32(16, crc, true); entree.setUint32(20, donnees.length, true);
    entree.setUint32(24, donnees.length, true); entree.setUint16(28, nom.length, true);
    entree.setUint32(42, position, true);
    morceaux.push(local, nom, donnees);
    central.push(entree, nom);
    position += 30 + nom.length + donnees.length;
  });
  const tailleCentrale = central.reduce((t, m) => t + m.byteLength, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentrale, true); fin.setUint32(16, position, true);
  return new Blob([...morceaux, ...central, fin], { type: "application/zip" });
}

function patternEstVide(pattern) {
  return !(pattern.autos || []).length && !projet.pistes.some(piste => estMelodique(piste)
    ? notesDe(pattern, piste).some(n => n.pas < pattern.longueur)
    : grilleDe(pattern, piste).slice(0, pattern.longueur).some(v => v > 0));
}

// Vérifie qu'il y a quelque chose à exporter et que ce n'est pas trop long
function exportPossible() {
  if (projet.mode === "morceau" && finMorceau() === 0) {
    afficherMessage("La playlist est vide : pose des patterns dedans, ou repasse en mode PATTERN.", true);
    return false;
  }
  if (projet.mode === "pattern" && patternEstVide(patternActif())) {
    afficherMessage("Le pattern est vide : ajoute quelques sons avant d'exporter.", true);
    return false;
  }
  const [debutU, finU] = zoneAExporter();
  const duree = (finU - debutU) * dureeUnite();
  if (duree > DUREE_MAX_EXPORT) {
    afficherMessage(`Ce morceau dure ${Math.round(duree / 60)} min : l'export est limité à 10 min pour ne pas saturer la mémoire. Exporte-le en plusieurs parties.`, true, 12000);
    return false;
  }
  return true;
}

const nomExport = () => projet.mode === "morceau"
  ? `max-studio-morceau-${projet.bpm}bpm`
  : `max-studio-${patternActif().nom}-${projet.bpm}bpm`;

let exportEnCours = false;
async function avecVoile(action) {
  if (exportEnCours) return;
  exportEnCours = true;
  stop();
  document.getElementById("voile-export").classList.add("visible");
  try { await action(); }
  catch (e) { console.error(e); afficherMessage("L'export a échoué : " + e.message, true); }
  document.getElementById("voile-export").classList.remove("visible");
  exportEnCours = false;
}

async function exporterWav() {
  if (!exportPossible()) return;
  await avecVoile(async () => {
    afficherProgression("CALCUL DU SON…", 0.1);
    const audio = await rendreAudio(projet.pistes.map(p => p.id), false);
    const wav = await encoderWav(audio, f => afficherProgression("ENCODAGE…", 0.4 + f * 0.6));
    const nom = nomExport();
    if (await trouverOutilTelechargement()) await telecharger(nom + ".zip", creerZip([{ nom: nom + ".wav", contenu: wav }]));
    else await telecharger(nom + ".wav", new Blob([wav], { type: "audio/wav" }));
  });
}

async function exporterStems() {
  if (!exportPossible()) return;
  const pistes = projet.pistes.filter(p => !p.mute);
  if (!pistes.length) { afficherMessage("Toutes les pistes sont coupées.", true); return; }
  await avecVoile(async () => {
    const fichiers = [];
    for (let i = 0; i < pistes.length; i++) {
      const piste = pistes[i];
      // Nom de fichier sans accents ni caractères spéciaux
      const nomPropre = nomPiste(piste).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9-]+/gi, "_");
      afficherProgression(`PISTE ${i + 1}/${pistes.length} : ${nomPiste(piste)}`, i / pistes.length);
      const audio = await rendreAudio([piste.id], true);
      const wav = await encoderWav(audio, f => afficherProgression(`PISTE ${i + 1}/${pistes.length} : ${nomPiste(piste)}`, (i + f) / pistes.length));
      fichiers.push({ nom: `${String(i + 1).padStart(2, "0")}-${nomPropre}.wav`, contenu: wav });
    }
    afficherProgression("CRÉATION DU .ZIP…", 1);
    await telecharger(nomExport() + "-stems.zip", creerZip(fichiers));
  });
}


/* =========================================================
   MODULE : CRÉDITS
   ========================================================= */
function construireCredits() {
  const liste = document.getElementById("liste-credits");
  liste.innerHTML = "";
  const entrees = Object.entries(samplesUtilises());
  const intro = document.createElement("p");
  intro.className = "aide";
  intro.textContent = entrees.length
    ? "Complète l'auteur et la licence de chaque sample (c'est obligatoire pour la plupart des licences Creative Commons)."
    : "Aucun sample importé. La batterie et les synthés intégrés sont fabriqués par MAX Studio : pas de crédit nécessaire.";
  liste.appendChild(intro);
  entrees.forEach(([id, s]) => {
    const ligne = document.createElement("div");
    ligne.className = "credit";
    const nom = document.createElement("div");
    nom.className = "nom";
    nom.textContent = s.nom;
    ligne.appendChild(nom);
    [["auteur", "Auteur"], ["licence", "Licence (ex : CC0, CC BY 4.0)"], ["source", "Source (lien)"]].forEach(([cle, indice]) => {
      const champ = document.createElement("input");
      champ.placeholder = indice;
      champ.value = s[cle] || "";
      champ.oninput = () => { s[cle] = champ.value; programmerSauvegardeAuto(); };
      ligne.appendChild(champ);
    });
    liste.appendChild(ligne);
  });
}

function texteCredits() {
  const lignes = ["Crédits — projet MAX Studio", ""];
  const entrees = Object.values(samplesUtilises());
  if (!entrees.length) lignes.push("Aucun sample externe.");
  entrees.forEach(s => lignes.push(`• « ${s.nom} » — auteur : ${s.auteur || "inconnu"} — licence : ${s.licence || "inconnue"}` + (s.source ? ` — source : ${s.source}` : "")));
  lignes.push("", "Batterie et synthés : MAX Studio (moteur audio Tone.js, licence MIT).");
  return lignes.join("\n");
}

async function copierCredits() {
  try {
    await navigator.clipboard.writeText(texteCredits());
    afficherMessage("Crédits copiés : colle-les dans la description de ton morceau.");
  } catch (e) {
    afficherMessage("Copie impossible ici. Recopie les infos à la main depuis l'écran Crédits.", true);
  }
}
