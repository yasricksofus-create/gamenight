/* MAX Studio — 17-ui-mixeur.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : INTERFACE DU MIXEUR (avec vumètres)
   ========================================================= */
function creerReglage(etiquette, min, max, pas, valeur, format, quandChange, defaut = 0) {
  const ligne = document.createElement("label");
  ligne.className = "reglage";
  const texte = document.createElement("span");
  texte.textContent = etiquette;
  const curseur = document.createElement("input");
  curseur.type = "range";
  curseur.min = min; curseur.max = max; curseur.step = pas;
  curseur.value = valeur;
  const affichage = document.createElement("output");
  affichage.textContent = format(valeur);
  curseur.oninput = () => {
    const v = Number(curseur.value);
    affichage.textContent = format(v);
    quandChange(v);
  };
  curseur.ondblclick = () => { curseur.value = defaut; curseur.oninput(); noterChangement(false); };   // valeur par défaut de CE réglage
  ligne.append(texte, curseur, affichage);
  return ligne;
}

const enDb = v => (v > 0 ? "+" : "") + v;
const enPourcent = v => Math.round(v * 100) + "%";
const enPan = v => v === 0 ? "C" : (v < 0 ? "G" : "D") + Math.round(Math.abs(v) * 100);
const enFiltre = v => { const hz = enHertz(v); return v >= 100 ? "OFF" : hz >= 1000 ? (hz / 1000).toFixed(1) + "k" : Math.round(hz) + ""; };
const enDemiTons = v => (v > 0 ? "+" : "") + v;

function creerChoix(options, valeur, quandChange, titre) {
  const choix = document.createElement("select");
  choix.title = titre;
  options.forEach(([v, texte]) => { const o = document.createElement("option"); o.value = v; o.textContent = texte; choix.appendChild(o); });
  choix.value = valeur;
  choix.onchange = () => quandChange(choix.value);
  return choix;
}

function petitBouton(texte, actif, titre, action) {
  const b = document.createElement("button");
  b.className = "secondaire" + (actif ? " actif" : "");
  b.textContent = texte;
  b.title = titre;
  b.onclick = action;
  return b;
}

/* Slicer : découpe un sample en tranches égales ; chaque tranche devient une piste
   (même son, début et fin différents). Pratique pour réarranger une boucle de batterie. */
function decouperSample(piste, n) {
  const base = nomPiste(piste);
  const largeur = (piste.fin - piste.debut) / n;
  for (let i = 0; i < n; i++) {
    ajouterPiste({
      type: "sample", sampleId: piste.sampleId, nom: `${base} #${i + 1}`.slice(0, 24),
      debut: piste.debut + i * largeur, fin: piste.debut + (i + 1) * largeur,
      pitch: piste.pitch, inverse: piste.inverse, couleur: piste.couleur
    });
  }
  noterChangement(false);
  afficherMessage(`« ${base} » découpé en ${n} tranches : une piste par tranche, à allumer dans le séquenceur.`, false, 6000);
}

// Sections repliables du mixeur qui sont ouvertes (retenu pendant la séance)
const sectionsOuvertes = new Set();

function section(cle, titre, enfants) {
  const d = document.createElement("details");
  d.open = sectionsOuvertes.has(cle);
  d.ontoggle = () => { if (d.open) sectionsOuvertes.add(cle); else sectionsOuvertes.delete(cle); };
  const s = document.createElement("summary");
  s.textContent = titre;
  d.append(s, ...enfants);
  return d;
}

// Fader vertical (haut = plus fort) + vumètre vertical à côté
function creerFader(idVumetre, valeur, min, max, quandChange, defaut) {
  const zone = document.createElement("div");
  zone.className = "fader-zone";
  const vu = document.createElement("div");
  vu.className = "vumetre vertical";
  vu.dataset.piste = idVumetre;
  vu.appendChild(document.createElement("div"));
  const fader = document.createElement("input");
  fader.type = "range";
  fader.className = "fader";
  fader.min = min; fader.max = max; fader.step = 1; fader.value = valeur;
  fader.setAttribute("aria-label", "Volume");
  const affichage = document.createElement("div");
  affichage.className = "valeur-fader";
  affichage.textContent = enDb(valeur) + " dB";
  fader.oninput = () => { const v = Number(fader.value); affichage.textContent = enDb(v) + " dB"; quandChange(v); };
  fader.ondblclick = () => { fader.value = defaut; fader.oninput(); noterChangement(false); };
  zone.append(vu, fader);
  return [zone, affichage];
}

// Pastille de couleur : un clic passe à la couleur suivante
function creerPastille(piste) {
  const b = document.createElement("button");
  b.className = "pastille";
  b.title = "Couleur de la piste (clic : couleur suivante)";
  b.setAttribute("aria-label", "Changer la couleur de la piste");
  b.onclick = e => {
    e.stopPropagation();
    const i = PALETTE_PISTES.indexOf(piste.couleur);
    piste.couleur = PALETTE_PISTES[(i + 1) % PALETTE_PISTES.length];
    construireSequenceur();
    construireMixeur();
    if (pianoRoll.idPiste === piste.id) construirePianoRoll();
  };
  return b;
}

function construireMixeur() {
  const mixeur = document.getElementById("mixeur");
  mixeur.innerHTML = "";

  projet.pistes.forEach(piste => {
    const c = () => chaines[piste.id];
    const tranche = document.createElement("div");
    tranche.className = "tranche coupe " + (estMelodique(piste) ? "synthe" : piste.type);
    tranche.style.setProperty("--c", piste.couleur);

    const titre = document.createElement("h3");
    const nom = document.createElement("span");
    nom.textContent = nomPiste(piste);
    nom.style.overflow = "hidden";
    nom.style.textOverflow = "ellipsis";
    titre.append(creerPastille(piste), nom);

    const [zoneFader, valeurFader] = creerFader(piste.id, piste.volume, VOLUME_MIN, 6, v => { piste.volume = v; c().canal.volume.value = v; }, 0);

    // Mute / solo (les mêmes que dans le séquenceur)
    const ms = document.createElement("div");
    ms.className = "ms";
    ms.append(
      petitBouton("M", piste.mute, "Couper la piste", () => { piste.mute = !piste.mute; c().canal.mute = piste.mute; construireSequenceur(); construireMixeur(); }),
      petitBouton("S", piste.solo, "Écouter cette piste seule", () => { piste.solo = !piste.solo; c().canal.solo = piste.solo; construireSequenceur(); construireMixeur(); })
    );
    ms.children[0].classList.add("bouton-mute");
    ms.children[1].classList.add("bouton-solo");

    const preset = creerChoix([["", "préréglage…"]].concat(Object.entries(PRESETS_MIX).map(([k, p]) => [k, p.nom])), "",
      v => { if (v) appliquerPresetMix(piste, v); }, "Réglages tout prêts pour cette piste");
    preset.className = "choix-preset";
    tranche.append(titre, preset, zoneFader, valeurFader, ms,
      creerReglage("PAN", -1, 1, 0.05, piste.pan, enPan, v => { piste.pan = v; c().canal.pan.value = v; }));

    tranche.append(section(piste.id + ":eq", "ÉGALISEUR", [
      creerReglage("GRAVE", -12, 12, 1, piste.eq.grave, enDb, v => { piste.eq.grave = v; c().eq.low.value = v; }),
      creerReglage("MEDIUM", -12, 12, 1, piste.eq.medium, enDb, v => { piste.eq.medium = v; c().eq.mid.value = v; }),
      creerReglage("AIGU", -12, 12, 1, piste.eq.aigu, enDb, v => { piste.eq.aigu = v; c().eq.high.value = v; }),
      creerReglage("FILTRE", 0, 100, 1, piste.filtre, enFiltre, v => { piste.filtre = v; c().filtre.frequency.value = enHertz(v); }, 100)
    ]));

    const comp = petitBouton("COMPRESSEUR", piste.comp, "Rend le son plus régulier et plus « compact »", e => {
      piste.comp = !piste.comp;
      routerCompresseur(c(), piste.comp);
      e.currentTarget.classList.toggle("actif", piste.comp);
    });
    const ligneComp = document.createElement("div");
    ligneComp.className = "ligne-boutons";
    ligneComp.appendChild(comp);
    // Distorsion et chorus : créés seulement quand on les monte au-dessus de 0
    const reglerEffet = (cle, v) => {
      const avant = piste[cle] > 0;
      piste[cle] = v;
      if (avant !== v > 0) routerChaine(c(), piste);
      else if (cle === "disto" && c().disto) c().disto.distortion = v;
      else if (cle === "chorus" && c().chorus) c().chorus.wet.value = v;
    };
    tranche.append(section(piste.id + ":fx", "EFFETS" + (piste.disto > 0 || piste.chorus > 0 || piste.comp ? " ●" : ""), [
      creerReglage("REVERB", 0, 1, 0.05, piste.reverb, enPourcent, v => { piste.reverb = v; c().envoiReverb.gain.value = v; }),
      creerReglage("DELAY", 0, 1, 0.05, piste.delay, enPourcent, v => { piste.delay = v; c().envoiDelay.gain.value = v; }),
      creerReglage("DISTO", 0, 1, 0.05, piste.disto || 0, enPourcent, v => reglerEffet("disto", v)),
      creerReglage("CHORUS", 0, 1, 0.05, piste.chorus || 0, enPourcent, v => reglerEffet("chorus", v)),
      creerReglage("HUMAIN", 0, 1, 0.05, piste.humain || 0, enPourcent, v => { piste.humain = v; }),
      ligneComp
    ]));

    // Réglages du son de batterie
    if (piste.type === "batterie") {
      const r = piste.batterie;
      const appliquer = () => appliquerReglagesBatterie(piste, c().source);
      tranche.append(section(piste.id + ":son", "SON", [
        creerReglage("HAUTEUR", -12, 12, 1, r.hauteur, enDemiTons, v => { r.hauteur = v; }),
        creerReglage("LONGUEUR", 0.3, 3, 0.05, r.longueur, v => "×" + v.toFixed(2), v => { r.longueur = v; appliquer(); }, 1),
        creerReglage("TON", 0, 1, 0.05, r.ton, v => v < 0.45 ? "sombre" : v > 0.55 ? "brillant" : "neutre", v => { r.ton = v; appliquer(); }, 0.5)
      ]));
    }

    // Éditeur de synthé : forme d'onde, enveloppe, désaccord
    if (piste.type === "synthe") {
      const r = piste.synth;
      const actuel = (() => { try { return c().source.get(); } catch (e) { return {}; } })();
      const env = actuel.envelope || {};
      const valeur = (cle, defaut) => typeof r[cle] === "number" ? r[cle] : (typeof env[cle] === "number" ? env[cle] : defaut);
      const appliquer = () => appliquerReglagesSynthe(piste, c().source);
      const enS = v => v < 1 ? Math.round(v * 1000) + "ms" : v.toFixed(1) + "s";
      const onde = creerChoix(ONDES, r.onde || "", v => { if (v) r.onde = v; else delete r.onde; reconstruirePiste(piste); }, "Forme d'onde : le timbre de base");
      const ligneOnde = document.createElement("div");
      ligneOnde.className = "ligne-arp";
      ligneOnde.append(onde);
      const origine = petitBouton("D'ORIGINE", false, "Revenir au son de départ de ce synthé", () => {
        piste.synth = {};
        reconstruirePiste(piste);
        construireMixeur();
        noterChangement(false);
      });
      const ligneOrigine = document.createElement("div");
      ligneOrigine.className = "ligne-boutons";
      ligneOrigine.appendChild(origine);
      tranche.append(section(piste.id + ":synth", "SYNTHÉ" + (Object.keys(r).length ? " ●" : ""), [
        ligneOnde,
        creerReglage("ATTAQUE", 0.001, 2, 0.001, valeur("attack", 0.01), enS, v => { r.attack = v; appliquer(); }, 0.01),
        creerReglage("DÉCLIN", 0.01, 2, 0.01, valeur("decay", 0.2), enS, v => { r.decay = v; appliquer(); }, 0.2),
        creerReglage("MAINTIEN", 0, 1, 0.01, valeur("sustain", 0.5), enPourcent, v => { r.sustain = v; appliquer(); }, 0.5),
        creerReglage("RELÂCHE", 0.01, 4, 0.01, valeur("release", 0.3), enS, v => { r.release = v; appliquer(); }, 0.3),
        creerReglage("DÉSACCORD", -50, 50, 1, typeof r.detune === "number" ? r.detune : 0, v => (v > 0 ? "+" : "") + v + "c", v => { r.detune = v; appliquer(); }, 0),
        ligneOrigine
      ]));
    }

    // Sidechain : une autre piste (souvent le kick) fait baisser celle-ci à chaque coup
    const sc = piste.sidechain;
    const choixSource = creerChoix([["", "aucune"]].concat(projet.pistes.filter(p => p.id !== piste.id).map(p => [p.id, nomPiste(p)])), sc.source,
      v => { sc.source = v; construireMixeur(); }, "Quelle piste fait baisser celle-ci");
    const ligneSc = document.createElement("div");
    ligneSc.className = "ligne-arp";
    ligneSc.append(choixSource);
    tranche.append(section(piste.id + ":sc", "SIDECHAIN" + (sc.source ? " ●" : ""), [
      ligneSc,
      creerReglage("QUANTITÉ", 0, 1, 0.05, sc.quantite, enPourcent, v => { sc.quantite = v; }, 0.6)
    ]));

    // Réglages propres aux samples
    if (piste.type === "sample") {
      const enfants = [];
      if (!piste.melodique) {
        enfants.push(creerReglage("HAUTEUR", -24, 24, 1, piste.pitch, enDemiTons, v => {
          piste.pitch = v;
          c().source.playbackRate = Math.pow(2, v / 12);
        }));
      }
      enfants.push(
        creerReglage("DÉBUT", 0, 0.95, 0.01, piste.debut, enPourcent, v => { piste.debut = Math.min(v, piste.fin - 0.05); }),
        creerReglage("FIN", 0.05, 1, 0.01, piste.fin, enPourcent, v => { piste.fin = Math.max(v, piste.debut + 0.05); }, 1)
      );
      const ligneSample = document.createElement("div");
      ligneSample.className = "ligne-boutons";
      ligneSample.append(
        petitBouton("INVERSER", piste.inverse, "Jouer le sample à l'envers", () => { piste.inverse = !piste.inverse; reconstruirePiste(piste); construireMixeur(); }),
        petitBouton("PIANO", piste.melodique, "Jouer ce sample au piano roll, à différentes hauteurs", () => {
          piste.melodique = !piste.melodique;
          reconstruirePiste(piste);
          rafraichirTout();
          if (piste.melodique) afficherMessage("Mode piano : clique sur la ligne de la piste pour ouvrir le piano roll. C4 = hauteur d'origine.");
        })
      );
      enfants.push(ligneSample);
      const ligneDecoupe = document.createElement("div");
      ligneDecoupe.className = "ligne-arp";
      const tranches = creerChoix([["4", "4 tranches"], ["8", "8 tranches"], ["16", "16 tranches"]], "8", () => {}, "En combien de morceaux découper");
      const bouton = petitBouton("DÉCOUPER", false, "Crée une piste par tranche du sample (pour rejouer une boucle dans le désordre)", () => decouperSample(piste, Number(tranches.value)));
      bouton.style.flex = "1";
      ligneDecoupe.append(tranches, bouton);
      enfants.push(ligneDecoupe);
      tranche.append(section(piste.id + ":sample", "SAMPLE", enfants));
    }

    // Arpégiateur (pistes jouées au piano roll)
    if (estMelodique(piste)) {
      const arp = piste.arp;
      const ligneArp = document.createElement("div");
      ligneArp.className = "ligne-arp";
      ligneArp.append(
        creerChoix([["", "éteint"], ["haut", "montant"], ["bas", "descendant"], ["hautbas", "aller-retour"], ["hasard", "au hasard"]], arp.mode, v => { arp.mode = v; }, "Joue les notes d'un accord l'une après l'autre"),
        creerChoix([["16n", "1/16"], ["8n", "1/8"], ["16t", "1/16 T"], ["8t", "1/8 T"]], arp.vitesse, v => { arp.vitesse = v; }, "Vitesse (T = triolets)"),
        creerChoix([["1", "1 oct"], ["2", "2 oct"], ["3", "3 oct"]], String(arp.octaves), v => { arp.octaves = Number(v); }, "Nombre d'octaves parcourues"));
      tranche.append(section(piste.id + ":arp", "ARPÈGE" + (arp.mode ? " ●" : ""), [ligneArp]));
    }
    mixeur.appendChild(tranche);
  });

  // Tranche MASTER + effets partagés + métronome
  const master = document.createElement("div");
  master.className = "tranche coupe master";
  master.style.setProperty("--c", "var(--cyan)");
  const titre = document.createElement("h3");
  titre.textContent = "MASTER";
  const [zoneFader, valeurFader] = creerFader("master", projet.master, VOLUME_MIN, 6, v => { projet.master = v; Tone.getDestination().volume.value = v; }, -4);
  let minuterieReverb = null;
  master.append(titre, zoneFader, valeurFader,
    section("master:fx", "EFFETS PARTAGÉS", [
      creerReglage("TAILLE REV", 0.5, 8, 0.1, projet.reverbTaille, v => v.toFixed(1) + "s", v => {
        projet.reverbTaille = v;
        // Recalculer la reverb est un peu lourd : on attend que le curseur s'arrête
        clearTimeout(minuterieReverb);
        minuterieReverb = setTimeout(() => { bus.reverb.decay = v; }, 300);
      }, 2.8),
      creerReglage("RETOUR DLY", 0, 0.85, 0.05, projet.delayRetour, enPourcent, v => { projet.delayRetour = v; bus.delay.feedback.value = v; }, 0.35)
    ]),
    creerReglage("MÉTRONOME", -40, 0, 1, projet.volumeMetronome, enDb, v => { projet.volumeMetronome = v; synthMetronome.volume.value = v; }, -12)
  );
  mixeur.appendChild(master);
}
