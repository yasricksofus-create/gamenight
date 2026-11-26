/* MAX Studio — 09-fichiers.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : TÉLÉCHARGEMENTS
   - Fichier ouvert sur ton ordi : téléchargement classique.
   - Page publiée sur claude.ai : outil de téléchargement de Claude.
   ========================================================= */
let outilTelechargement;   // undefined = pas encore cherché, null = absent

async function trouverOutilTelechargement() {
  if (outilTelechargement !== undefined) return outilTelechargement;
  outilTelechargement = null;
  if (window.claude && typeof window.claude.use === "function") {
    try { outilTelechargement = await window.claude.use("downloads"); } catch (e) { outilTelechargement = null; }
  }
  return outilTelechargement;
}

async function telecharger(nomFichier, blob) {
  const outil = await trouverOutilTelechargement();
  if (outil) {
    try {
      await outil.save({ filename: nomFichier, data: blob });
      afficherMessage(`« ${nomFichier} » enregistré.`);
    } catch (e) {
      if (e && e.code === "declined") afficherMessage("Téléchargement annulé.");
      else afficherMessage("Le téléchargement n'a pas marché ici (" + (e && e.code || "erreur") + ").", true);
    }
    return;
  }
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(blob);
  lien.download = nomFichier;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 5000);
}


/* =========================================================
   MODULE : SAUVEGARDE / CHARGEMENT (.json)
   ========================================================= */
function samplesUtilises() {
  const utilises = {};
  projet.pistes.forEach(p => { if (p.type === "sample" && projet.samples[p.sampleId]) utilises[p.sampleId] = projet.samples[p.sampleId]; });
  return utilises;
}

// Copie "propre" du projet pour le fichier : sans les grilles et listes vides
function projetPourFichier(avecSamples = true) {
  const copie = JSON.parse(JSON.stringify(Object.assign({}, projet, { samples: {} })));
  copie.patterns.forEach(p => {
    Object.keys(p.grilles).forEach(id => { if (!p.grilles[id].some(v => v > 0)) delete p.grilles[id]; });
    Object.keys(p.notes).forEach(id => { if (!p.notes[id].length) delete p.notes[id]; });
    Object.keys(p.probas || {}).forEach(id => { if (!p.probas[id].some(v => v < 1)) delete p.probas[id]; });
  });
  copie.samples = avecSamples ? samplesUtilises() : {};
  return copie;
}

function enregistrerProjet() {
  const date = new Date().toISOString().slice(0, 10);
  telecharger(`max-studio-${date}.json`, new Blob([JSON.stringify(projetPourFichier())], { type: "application/json" }));
}

// Remet au propre un projet lu dans un fichier (valeurs manquantes, anciennes versions 1 à 3…)
function nettoyerProjet(donnees, samplesValides) {
  const pistes = [];
  const correspondance = {};
  (donnees.pistes || []).forEach(p => {
    const type = p.type === "synth" ? "batterie" : p.type;
    const valide = (type === "batterie" && BATTERIE[p.instrument]) ||
                   (type === "synthe" && SYNTHES[p.instrument]) ||
                   (type === "sample" && samplesValides[p.sampleId]);
    if (!valide) return;
    const piste = nouvellePiste({
      type, instrument: p.instrument, sampleId: p.sampleId,
      nom: typeof p.nom === "string" ? p.nom.slice(0, 24) : "",
      volume: borner(p.volume, VOLUME_MIN, 6, 0),
      pan: borner(p.pan, -1, 1, 0),
      mute: Boolean(p.mute), solo: Boolean(p.solo),
      eq: {
        grave: borner(p.eq && p.eq.grave, -12, 12, 0),
        medium: borner(p.eq && p.eq.medium, -12, 12, 0),
        aigu: borner(p.eq && p.eq.aigu, -12, 12, 0)
      },
      filtre: borner(p.filtre, 0, 100, 100),
      comp: Boolean(p.comp),
      reverb: borner(p.reverb, 0, 1, 0),
      delay: borner(p.delay, 0, 1, 0),
      pitch: Math.round(borner(p.pitch, -24, 24, 0)),
      debut: borner(p.debut, 0, 0.99, 0),
      fin: borner(p.fin, 0.01, 1, 1),
      inverse: Boolean(p.inverse),
      melodique: type === "sample" && Boolean(p.melodique),
      humain: borner(p.humain, 0, 1, 0),
      couleur: /^#[0-9a-f]{6}$/i.test(p.couleur) ? p.couleur : PALETTE_PISTES[pistes.length % PALETTE_PISTES.length],
      disto: borner(p.disto, 0, 1, 0),
      chorus: borner(p.chorus, 0, 1, 0),
      sidechain: { source: (p.sidechain && typeof p.sidechain.source === "string") ? p.sidechain.source : "", quantite: borner(p.sidechain && p.sidechain.quantite, 0, 1, 0.6) },
      synth: (() => {
        const s = p.synth || {}, r = {};
        if (ONDES.some(([v]) => v && v === s.onde)) r.onde = s.onde;
        [["attack", 0.001, 4], ["decay", 0.01, 4], ["sustain", 0, 1], ["release", 0.01, 6], ["detune", -100, 100]].forEach(([k, min, max]) => { if (Number.isFinite(s[k])) r[k] = borner(s[k], min, max, min); });
        return r;
      })(),
      batterie: {
        hauteur: Math.round(borner(p.batterie && p.batterie.hauteur, -12, 12, 0)),
        longueur: borner(p.batterie && p.batterie.longueur, 0.3, 3, 1),
        ton: borner(p.batterie && p.batterie.ton, 0, 1, 0.5)
      },
      arp: {
        mode: ["haut", "bas", "hautbas", "hasard"].includes(p.arp && p.arp.mode) ? p.arp.mode : "",
        vitesse: VITESSES_ARP[p.arp && p.arp.vitesse] ? p.arp.vitesse : "16n",
        octaves: Math.round(borner(p.arp && p.arp.octaves, 1, 3, 1))
      }
    });
    correspondance[p.id] = piste.id;
    pistes.push({ piste, ancien: p });
  });

  // Format 1 : un seul pattern, rangé directement dans les pistes
  let patternsBruts = donnees.patterns;
  if (!Array.isArray(patternsBruts) || !patternsBruts.length) {
    const p = { nom: "A", longueur: 16, grilles: {}, notes: {} };
    pistes.forEach(({ ancien }) => { if (Array.isArray(ancien.pas)) p.grilles[ancien.id] = ancien.pas; });
    patternsBruts = [p];
  }

  const idsPatterns = {};
  const patterns = patternsBruts.slice(0, 26).map((pb, i) => {
    const pattern = nouveauPattern(String(pb.nom || LETTRES[i]).slice(0, 12));
    if (pb.id) idsPatterns[pb.id] = pattern.id;
    pattern.triolets = Boolean(pb.triolets);
    const permises = pattern.triolets ? LONGUEURS_TRIOLETS : LONGUEURS;
    pattern.longueur = permises.includes(Number(pb.longueur)) ? Number(pb.longueur) : permises[1];
    Object.entries(pb.probas || {}).forEach(([ancienId, valeurs]) => {
      const id = correspondance[ancienId];
      if (id && Array.isArray(valeurs)) pattern.probas[id] = [...Array(PAS_MAX).keys()].map(k => borner(valeurs[k], 0.05, 1, 1));
    });
    (Array.isArray(pb.autos) ? pb.autos : []).forEach(a => {
      const id = a && correspondance[a.idPiste];
      if (!id || !PARAMS_AUTO[a.param] || !Array.isArray(a.valeurs)) return;
      pattern.autos.push({ idPiste: id, param: a.param, valeurs: [...Array(PAS_MAX).keys()].map(k => (a.valeurs[k] === null || a.valeurs[k] === undefined) ? null : borner(a.valeurs[k], 0, 1, 0)) });
    });
    Object.entries(pb.grilles || {}).forEach(([ancienId, cases]) => {
      const id = correspondance[ancienId];
      if (!id || !Array.isArray(cases)) return;
      // Avant la v4, une case était vrai/faux ; maintenant c'est une force de 0 à 1
      const grille = [...Array(PAS_MAX).keys()].map(k => cases[k] === true ? 1 : borner(cases[k], 0, 1, 0));
      if (grille.some(v => v > 0)) pattern.grilles[id] = grille;
    });
    Object.entries(pb.notes || {}).forEach(([ancienId, liste]) => {
      const id = correspondance[ancienId];
      if (!id || !Array.isArray(liste)) return;
      const notes = liste
        .filter(n => n && Number.isFinite(n.pas) && Number.isFinite(n.note))
        .map(n => ({
          pas: Math.round(borner(n.pas, 0, PAS_MAX - 1, 0)),
          note: Math.round(borner(n.note, NOTE_BASSE, NOTE_HAUTE, 60)),
          duree: Math.round(borner(n.duree, 1, PAS_MAX, 1)),
          force: borner(n.force, 0.1, 1, 0.8)
        }));
      if (notes.length) pattern.notes[id] = notes;
    });
    return pattern;
  });

  const pistesSample = new Set(pistes.filter(x => x.piste.type === "sample").map(x => x.piste.id));
  const arrangement = (Array.isArray(donnees.arrangement) ? donnees.arrangement : [])
    .filter(b => b && (idsPatterns[b.patternId] || pistesSample.has(correspondance[b.pisteId])))
    .map(b => {
      const place = {
        ligne: Math.round(borner(b.ligne, 0, NB_LIGNES_PLAYLIST - 1, 0)),
        mesure: Math.round(borner(b.mesure, 0, 255, 0))
      };
      if (idsPatterns[b.patternId]) return Object.assign(place, { patternId: idsPatterns[b.patternId] });
      // Clip audio (depuis la v6.1)
      return Object.assign(place, {
        pisteId: correspondance[b.pisteId],
        longueur: Math.round(borner(b.longueur, 1, LONGUEUR_CLIP_MAX, 1)),
        mode: MODES_CLIP[b.mode] ? b.mode : "une",
        id: nouvelId("clip")
      });
    });

  return {
    app: "MAX Studio", format: 6,
    lignes: [...Array(8).keys()].map(i => (Array.isArray(donnees.lignes) && typeof donnees.lignes[i] === "string") ? donnees.lignes[i].slice(0, 14) : ""),
    boucle: {
      debut: Math.round(borner(donnees.boucle && donnees.boucle.debut, 0, 255, 0)),
      fin: Math.round(borner(donnees.boucle && donnees.boucle.fin, 0, 256, 0)),
      active: Boolean(donnees.boucle && donnees.boucle.active)
    },
    mode: donnees.mode === "morceau" ? "morceau" : "pattern",
    arrangement,
    bpm: borner(donnees.bpm, 40, 240, 120),
    swing: borner(donnees.swing, 0, 0.6, 0),
    metronome: Boolean(donnees.metronome),
    volumeMetronome: borner(donnees.volumeMetronome, -40, 0, -12),
    master: borner(donnees.master, VOLUME_MIN, 6, -4),
    reverbTaille: borner(donnees.reverbTaille, 0.5, 8, 2.8),
    delayRetour: borner(donnees.delayRetour, 0, 0.85, 0.35),
    pistes: pistes.map(x => { const s = x.piste.sidechain; s.source = correspondance[s.source] || ""; return x.piste; }),
    patterns,
    patternActif: Math.min(patterns.length - 1, Math.max(0, Number(donnees.patternActif) || 0)),
    samples: Object.fromEntries(Object.entries(donnees.samples || {}).filter(([id]) => samplesValides[id]))
  };
}

// Charge un projet (depuis un fichier ou la sauvegarde automatique)
async function chargerDonnees(donnees, origine) {
  if (!donnees || donnees.app !== "MAX Studio" || !Array.isArray(donnees.pistes)) {
    afficherMessage("Ce fichier n'est pas un projet MAX Studio.", true);
    return false;
  }
  stop();
  fermerPianoRoll();
  const avertissements = [];
  const nouveauxBuffers = {};
  for (const [id, s] of Object.entries(donnees.samples || {})) {
    try { nouveauxBuffers[id] = await decoderAudio(depuisBase64(s.donnees)); }
    catch (e) { avertissements.push(`Le sample « ${s.nom} » est abîmé : sa piste est ignorée.`); }
  }
  const pistesSansSon = (donnees.pistes || []).filter(p => p.type === "sample" && !(donnees.samples || {})[p.sampleId]).length;
  if (pistesSansSon) avertissements.push(`${pistesSansSon} piste(s) de sample n'ont pas leur son dans ce fichier : elles sont ignorées.`);

  Object.keys(buffers).forEach(id => delete buffers[id]);
  Object.keys(buffersInverses).forEach(id => delete buffersInverses[id]);
  Object.assign(buffers, nouveauxBuffers);
  projet = nettoyerProjet(donnees, nouveauxBuffers);

  changerBpm(projet.bpm);
  changerSwing(Math.round(projet.swing * 100));
  appliquerReglagesGeneraux();
  reconstruireSons();
  pageVue = 0;
  pisteSelectionnee = null;
  rafraichirTout();
  reinitialiserHistorique();
  afficherMessage(`Projet « ${origine} » chargé.`);
  // Les avertissements s'affichent APRÈS (ils ne sont plus écrasés)
  avertissements.forEach(a => afficherMessage(a, true, 12000));
  return true;
}

async function ouvrirProjet(fichier) {
  let donnees;
  try { donnees = JSON.parse(await fichier.text()); }
  catch (e) { afficherMessage("Ce fichier n'est pas un projet valide (JSON illisible).", true); return; }
  await chargerDonnees(donnees, fichier.name);
}

function appliquerReglagesGeneraux() {
  Tone.getDestination().volume.value = projet.master;
  if (synthMetronome) synthMetronome.volume.value = projet.volumeMetronome;
  if (bus) {
    if (bus.reverb.decay !== projet.reverbTaille) bus.reverb.decay = projet.reverbTaille;   // recalcul seulement si besoin
    bus.delay.feedback.value = projet.delayRetour;
  }
  document.getElementById("bouton-metronome").classList.toggle("actif", projet.metronome);
}
