/* MAX Studio — 07-outils.js
   Fichier chargé par index.html (dans l'ordre des numéros). */
/* =========================================================
   MODULE : OUTILS
   ========================================================= */
function versBase64(arrayBuffer) {
  const octets = new Uint8Array(arrayBuffer);
  let texte = "";
  const bloc = 0x8000;
  for (let i = 0; i < octets.length; i += bloc) texte += String.fromCharCode.apply(null, octets.subarray(i, i + bloc));
  return btoa(texte);
}

function depuisBase64(base64) {
  const texte = atob(base64);
  const octets = new Uint8Array(texte.length);
  for (let i = 0; i < texte.length; i++) octets[i] = texte.charCodeAt(i);
  return octets.buffer;
}

// Messages empilés : un nouveau message n'efface plus les précédents
function afficherMessage(texte, erreur = false, duree) {
  const zone = document.getElementById("messages");
  const toast = document.createElement("div");
  toast.className = "toast" + (erreur ? " erreur" : "");
  toast.textContent = texte;
  zone.appendChild(toast);
  while (zone.children.length > 4) zone.firstChild.remove();
  setTimeout(() => toast.remove(), duree || (erreur ? 9000 : 5000));
}

const borner = (v, min, max, defaut) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};

const attendre = ms => new Promise(r => setTimeout(r, ms));
