/* MAX Studio — 08-samples.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : IMPORT DE SAMPLES
   ========================================================= */
async function decoderAudio(arrayBuffer) {
  const audioBuffer = await Tone.context.rawContext.decodeAudioData(arrayBuffer.slice(0));
  return new Tone.ToneAudioBuffer(audioBuffer);
}

async function ajouterSample(arrayBuffer, infos) {
  if (arrayBuffer.byteLength > TAILLE_MAX_SAMPLE) {
    afficherMessage(`« ${infos.nom} » est trop lourd (plus de 10 Mo). Coupe-le ou convertis-le en .mp3 / .ogg.`, true);
    return;
  }
  let buffer;
  try {
    buffer = await decoderAudio(arrayBuffer);
  } catch (e) {
    afficherMessage(`« ${infos.nom} » n'a pas pu être lu. Utilise un fichier .wav, .mp3 ou .ogg.`, true);
    return;
  }
  const idSample = nouvelId("sample");
  buffers[idSample] = buffer;
  projet.samples[idSample] = {
    nom: infos.nom, source: infos.source || "", auteur: infos.auteur || "",
    licence: infos.licence || "", mime: infos.mime || "", donnees: versBase64(arrayBuffer)
  };
  const piste = ajouterPiste({ type: "sample", sampleId: idSample });
  noterChangement(false);
  afficherMessage(`Sample « ${infos.nom} » ajouté (${buffer.duration.toFixed(2)} s). Pense à compléter ses crédits.`);
  proposerDansPlaylist(piste);
  return piste;
}

function nomSansExtension(nom) { return nom.replace(/\.[^.\/]+$/, "") || "sample"; }

// Importe des fichiers ; renvoie les pistes créées
async function importerFichiers(listeFichiers) {
  const pistes = [];
  for (const fichier of listeFichiers) {
    const estAudio = fichier.type.startsWith("audio/") || /\.(wav|mp3|ogg|flac|m4a|aac)$/i.test(fichier.name);
    if (!estAudio) { afficherMessage(`« ${fichier.name} » n'est pas un fichier audio.`, true); continue; }
    if (fichier.size > TAILLE_MAX_SAMPLE) { afficherMessage(`« ${fichier.name} » est trop lourd (plus de 10 Mo).`, true); continue; }
    const octets = await fichier.arrayBuffer();
    const piste = await ajouterSample(octets, { nom: nomSansExtension(fichier.name), source: "Fichier local : " + fichier.name, mime: fichier.type });
    if (piste) pistes.push(piste);
  }
  return pistes;
}

/* Import par lien.
   CORS, en simple : un navigateur interdit à une page de lire un fichier
   hébergé sur un AUTRE site, sauf si ce site l'autorise. Beaucoup ne le font pas.
   Solution qui marche toujours : télécharger le fichier puis l'importer. */
async function importerDepuisLien() {
  const champ = document.getElementById("champ-url");
  const url = champ.value.trim();
  if (!/^https?:\/\//i.test(url)) { afficherMessage("Colle un lien complet qui commence par http:// ou https://", true); return; }
  afficherMessage("Chargement du lien…", false, 2500);
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), 20000);   // 20 s maximum
  try {
    const reponse = await fetch(url, { signal: controle.signal });
    if (!reponse.ok) { afficherMessage(`Le site a répondu « erreur ${reponse.status} ». Vérifie le lien.`, true); return; }
    const taille = Number(reponse.headers.get("content-length"));
    if (taille > TAILLE_MAX_SAMPLE) {
      controle.abort();   // on n'attend pas la fin d'un fichier trop lourd
      afficherMessage("Ce fichier fait plus de 10 Mo : trop lourd pour MAX Studio.", true);
      return;
    }
    const octets = await reponse.arrayBuffer();
    const nomFichier = decodeURIComponent(url.split("?")[0].split("/").pop() || "sample");
    await ajouterSample(octets, { nom: nomSansExtension(nomFichier), source: url, mime: reponse.headers.get("content-type") || "" });
    champ.value = "";
  } catch (e) {
    if (e.name === "AbortError") { afficherMessage("Le site met trop de temps à répondre (plus de 20 s).", true); return; }
    // Le site bloque (CORS) : si un serveur MAX Studio est configuré, il va chercher le fichier à notre place
    if (typeof adresseServeur === "function" && adresseServeur()) {
      try {
        const octets = await (await appelServeur("/api/proxy?url=" + encodeURIComponent(url))).arrayBuffer();
        const nomFichier = decodeURIComponent(url.split("?")[0].split("/").pop() || "sample");
        await ajouterSample(octets, { nom: nomSansExtension(nomFichier), source: url });
        champ.value = "";
        return;
      } catch (err) { afficherMessage("Même en passant par le serveur : " + err.message, true, 9000); return; }
    }
    afficherMessage("Ce site bloque le chargement depuis une autre page (sécurité « CORS »), ou il est hors ligne. Solution : télécharge le fichier, puis « IMPORTER UN FICHIER » (ou configure le serveur MAX Studio dans la bibliothèque).", true, 12000);
  } finally {
    clearTimeout(minuterie);
  }
}
