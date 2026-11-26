/* MAX Studio — 13-micro.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : ENREGISTREMENT AU MICRO
   Le son du micro est enregistré (60 s maximum), puis devient un sample.
   Sur claude.ai, le micro est bloqué par la page : il faut ouvrir le
   fichier MAX Studio sur l'ordinateur (Chrome ou Edge).
   ========================================================= */
let enregistrementMicro = null;

async function basculerMicro() {
  const bouton = document.getElementById("bouton-micro");
  if (enregistrementMicro) { await arreterMicro(); return; }
  await reveillerAudio();
  const micro = new Tone.UserMedia();
  try {
    await micro.open();
  } catch (e) {
    micro.dispose();
    afficherMessage("Micro indisponible ou refusé. Sur claude.ai, le micro est bloqué : ouvre le fichier MAX Studio sur ton ordinateur (Chrome ou Edge) et autorise le micro.", true, 12000);
    return;
  }
  const enregistreur = new Tone.Recorder();
  micro.connect(enregistreur);
  enregistreur.start();
  const debut = Date.now();
  bouton.classList.add("actif", "enregistre");
  const majTemps = () => {
    const s = Math.floor((Date.now() - debut) / 1000);
    bouton.textContent = `■ ARRÊTER (${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")})`;
    if (s >= 60) arreterMicro();   // 60 s maximum : au-delà, le projet deviendrait très lourd
  };
  majTemps();
  enregistrementMicro = { micro, enregistreur, minuterie: setInterval(majTemps, 250) };
  afficherMessage("Enregistrement en cours… Reclique sur le bouton pour arrêter.", false, 4000);
}

async function arreterMicro() {
  const e = enregistrementMicro;
  if (!e) return;
  enregistrementMicro = null;
  clearInterval(e.minuterie);
  const bouton = document.getElementById("bouton-micro");
  bouton.classList.remove("actif", "enregistre");
  bouton.textContent = "● ENREGISTRER AU MICRO";
  try {
    const blob = await e.enregistreur.stop();
    const octets = await blob.arrayBuffer();
    const heure = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    await ajouterSample(octets, { nom: "micro " + heure, source: "Enregistrement au micro", auteur: "moi", licence: "enregistrement personnel", mime: blob.type });
  } catch (err) {
    afficherMessage("L'enregistrement n'a pas pu être récupéré : " + err.message, true);
  } finally {
    e.micro.close();
    e.micro.dispose();
    e.enregistreur.dispose();
  }
}
