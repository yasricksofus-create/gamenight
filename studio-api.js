/* =========================================================
   MAX Studio — petite API côté serveur (montée sur /studio par server.js)
   MAX Studio lui-même est un site statique (public/studio/). Ce fichier
   ajoute seulement deux services qui ont besoin d'un serveur :
   1) Freesound : la page demande ici, ce serveur demande à Freesound avec
      la clé d'API (variable FREESOUND_CLE sur Render). La clé ne va jamais
      dans la page.
   2) Proxy audio : quand un site bloque le chargement direct d'un son
      (sécurité CORS), ce serveur va le chercher à la place de la page.
   Adresses :  /studio/api/sante
               /studio/api/freesound/recherche?q=...
               /studio/api/freesound/son/:id
               /studio/api/proxy?url=...
   ========================================================= */
const express = require("express");
const dns = require("dns").promises;
const net = require("net");

const API_FREESOUND = process.env.FREESOUND_API || "https://freesound.org/apiv2";
const TAILLE_MAX = 10 * 1024 * 1024;   // 10 Mo, comme dans MAX Studio
const DELAI_MAX = 20000;               // 20 s
const cle = () => process.env.FREESOUND_CLE || "";
const autoriserLocal = () => process.env.STUDIO_AUTORISER_LOCAL === "1";   // seulement pour les tests

/* ---------- Limite : 60 demandes par minute et par visiteur ---------- */
const compteurs = new Map();
function tropDeDemandes(ip) {
  const maintenant = Date.now();
  const c = compteurs.get(ip) || { debut: maintenant, n: 0 };
  if (maintenant - c.debut > 60000) { c.debut = maintenant; c.n = 0; }
  c.n++;
  compteurs.set(ip, c);
  return c.n > 60;
}
setInterval(() => { const limite = Date.now() - 120000; compteurs.forEach((c, ip) => { if (c.debut < limite) compteurs.delete(ip); }); }, 60000).unref();

/* ---------- Sécurité du proxy : pas d'adresses internes ---------- */
// Empêche d'utiliser le serveur pour fouiller un réseau privé (attaque "SSRF")
function adressePrivee(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const bas = ip.toLowerCase();
  return bas === "::1" || bas === "::" || bas.startsWith("fc") || bas.startsWith("fd") || bas.startsWith("fe80") || bas.startsWith("::ffff:");
}

async function verifierAdresse(adresse) {
  let url;
  try { url = new URL(adresse); } catch (e) { throw Object.assign(new Error("adresse invalide"), { statut: 400 }); }
  if (!["http:", "https:"].includes(url.protocol)) throw Object.assign(new Error("seuls les liens http et https sont acceptés"), { statut: 400 });
  if (!autoriserLocal()) {
    const ips = await dns.lookup(url.hostname, { all: true }).catch(() => []);
    if (!ips.length) throw Object.assign(new Error("site introuvable"), { statut: 400 });
    if (ips.some(i => adressePrivee(i.address))) throw Object.assign(new Error("adresse interdite"), { statut: 403 });
  }
  return url;
}

// Télécharge un fichier audio en respectant la taille et le délai maximum
async function telechargerAudio(url, redirections = 3) {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), DELAI_MAX);
  try {
    const reponse = await fetch(url, { signal: controle.signal, redirect: "manual", headers: { "User-Agent": "MAX-Studio/1.0" } });
    // Les redirections sont suivies à la main, pour vérifier chaque adresse
    if (reponse.status >= 300 && reponse.status < 400 && reponse.headers.get("location")) {
      if (!redirections) throw new Error("trop de redirections");
      const suivante = await verifierAdresse(new URL(reponse.headers.get("location"), url).href);
      return telechargerAudio(suivante, redirections - 1);
    }
    if (!reponse.ok) throw new Error("le site a répondu " + reponse.status);
    const type = (reponse.headers.get("content-type") || "").toLowerCase();
    if (type && !type.startsWith("audio/") && !type.includes("octet-stream") && !type.includes("ogg")) throw new Error("ce lien n'est pas un fichier audio");
    if (Number(reponse.headers.get("content-length")) > TAILLE_MAX) throw new Error("fichier trop lourd (plus de 10 Mo)");
    const morceaux = [];
    let total = 0;
    for await (const morceau of reponse.body) {
      total += morceau.length;
      if (total > TAILLE_MAX) throw new Error("fichier trop lourd (plus de 10 Mo)");
      morceaux.push(morceau);
    }
    return { octets: Buffer.concat(morceaux), type: type || "application/octet-stream" };
  } catch (e) {
    if (e.name === "AbortError") throw new Error("le site met trop de temps à répondre");
    throw e;
  } finally {
    clearTimeout(minuterie);
  }
}

/* ---------- Freesound ---------- */
// Transforme l'adresse d'une licence Creative Commons en nom lisible
function nomLicence(lien) {
  const l = (lien || "").toLowerCase();
  if (l.includes("publicdomain/zero")) return { licence: "CC0", commercial: true };
  if (l.includes("sampling+")) return { licence: "Sampling+", commercial: true };
  const version = (l.match(/\/(\d\.\d)\/?$/) || [])[1] || "";
  if (l.includes("by-nc")) return { licence: ("CC BY-NC " + version).trim(), commercial: false };
  if (l.includes("/by/")) return { licence: ("CC BY " + version).trim(), commercial: true };
  return { licence: lien || "inconnue", commercial: null };
}

function exigerCle() {
  if (!cle()) throw Object.assign(new Error("clé Freesound manquante sur le serveur (variable FREESOUND_CLE sur Render)"), { statut: 503 });
}

const routeur = express.Router();

routeur.use("/api", (req, res, next) => {
  if (tropDeDemandes(req.ip)) { res.status(429).json({ erreur: "trop de demandes, attends une minute" }); return; }
  next();
});

routeur.get("/api/sante", (req, res) => res.json({ ok: true, freesound: Boolean(cle()) }));

routeur.get("/api/freesound/recherche", async (req, res, next) => {
  try {
    exigerCle();
    const q = String(req.query.q || "").trim().slice(0, 100);
    if (!q) throw Object.assign(new Error("recherche vide"), { statut: 400 });
    const params = new URLSearchParams({
      query: q, fields: "id,name,username,license,duration,url", page_size: "20",
      filter: "duration:[0 TO 30]",   // des sons courts : ce sont des samples
      token: cle()
    });
    const reponse = await fetch(`${API_FREESOUND}/search/text/?${params}`);
    if (!reponse.ok) throw new Error("Freesound a répondu " + reponse.status);
    const donnees = await reponse.json();
    res.json({
      resultats: (donnees.results || []).map(s => ({
        id: s.id, nom: s.name, auteur: s.username, duree: Number(s.duration) || 0, page: s.url, ...nomLicence(s.license)
      }))
    });
  } catch (e) { next(e); }
});

routeur.get("/api/freesound/son/:id(\\d+)", async (req, res, next) => {
  try {
    exigerCle();
    // On demande les infos du son, puis on télécharge son aperçu mp3 (qualité haute)
    const reponse = await fetch(`${API_FREESOUND}/sounds/${req.params.id}/?fields=previews&token=${encodeURIComponent(cle())}`);
    if (!reponse.ok) throw new Error("Freesound a répondu " + reponse.status);
    const { previews } = await reponse.json();
    const adresse = previews && (previews["preview-hq-mp3"] || previews["preview-lq-mp3"]);
    if (!adresse) throw new Error("pas d'aperçu pour ce son");
    const { octets, type } = await telechargerAudio(await verifierAdresse(adresse));
    res.type(type).send(octets);
  } catch (e) { next(e); }
});

routeur.get("/api/proxy", async (req, res, next) => {
  try {
    const cible = await verifierAdresse(String(req.query.url || ""));
    const { octets, type } = await telechargerAudio(cible);
    res.type(type).send(octets);
  } catch (e) { next(e); }
});

// Erreurs : toujours une réponse JSON lisible par la page
routeur.use("/api", (err, req, res, next) => {
  res.status(err.statut || 502).json({ erreur: err.message || "erreur du serveur" });
});

module.exports = routeur;
