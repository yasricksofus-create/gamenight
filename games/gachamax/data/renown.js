// renown.js -- Gacha MAX: RENOWNED weapons and armour pieces.
// Game data (games/gachamax/), read by lib/save.js (dropRenown) and lib/forge.js / lib/armor.js (names).
//
// Between the forged items and the uniques: a name, and a fixed PAIR of build passives
// (data/passives.js) that work together. Not unique: the same one can drop again, and
// they can be recycled or enchanted. Quality Épique (sometimes Légendaire).
// Dropped by rare monsters (3 %), guardians (25 %), map chests (20 % + 3 % per tier), raids.
//   id: saved in the item (w.renown / a.renown): never change it.
const W = (id, name, type, base, passives) => ({ id, name, type, base, passives, kind: "weapon" });
const A = (id, name, slot, kind, passives) => ({ id, name, slot, armor: kind, passives, kind: "armor" });

const LIST = [
  // swords
  W("r-croc-loup", "Croc du loup", "sword", "epee", ["sang-scie", "sang-odeur"]),
  W("r-duelliste", "Lame du duelliste", "sword", "rapiere", ["crit-faille", "crit-chaine"]),
  W("r-fendoir-cendres", "Fendoir des cendres", "sword", "claymore", ["feu-ignition", "feu-calcine"]),
  W("r-murmure", "Murmure d'acier", "sword", "katana", ["crit-oeil", "crit-letal"]),
  // lances
  W("r-pique-herissee", "Pique hérissée", "lance", "lance", ["ep-riposte", "ep-acier"]),
  W("r-javelot-tonnant", "Javelot tonnant", "lance", "javeline", ["ch-fourche", "ch-surcharge"]),
  W("r-trident-abysses", "Trident des abysses", "lance", "trident", ["gel-froid", "gel-brisure"]),
  W("r-lance-rempart", "Lance du rempart", "lance", "pique", ["ep-defi", "ba-plein"]),
  // axes
  W("r-hache-boucher", "Hache du boucher", "axe", "hache", ["sang-curee", "sang-festin"]),
  W("r-machoire", "Mâchoire du berserker", "axe", "double-hache", ["be-rage", "be-frenesie"]),
  W("r-marteau-tonnerre", "Marteau du tonnerre", "axe", "marteau", ["chg-accu", "chg-decharge"]),
  W("r-couperet", "Couperet sanglant", "axe", "hache-bourreau", ["crit-exec", "be-massacre"]),
  // bows
  W("r-arc-venimeux", "Arc venimeux", "bow", "arc", ["poi-lame", "poi-pourri"]),
  W("r-arc-chasseur", "Arc du chasseur", "bow", "arc-long", ["crit-oeil", "crit-faille"]),
  W("r-arbalete-eclairs", "Arbalète à éclairs", "bow", "arbalete", ["ch-arc", "ch-ampli"]),
  W("r-arc-vent", "Arc du vent", "bow", "arc-court", ["vi-rafale", "vi-elan"]),
  // tomes
  W("r-grimoire-incandescent", "Grimoire incandescent", "tome", "grimoire", ["feu-brasier", "feu-foret"]),
  W("r-codex-givre", "Codex du givre", "tome", "grimoire-givre", ["gel-givre", "gel-brise"]),
  W("r-livre-ombres", "Livre des ombres", "tome", "codex", ["om-fleau", "om-terreur"]),
  W("r-orbe-necro", "Orbe nécromantique", "tome", "orbe", ["in-necro", "in-explose"]),
  // staves
  W("r-baton-martyr", "Bâton du martyr", "staff", "baton", ["sa-surplus", "sa-martyr"]),
  W("r-crosse-protectrice", "Crosse protectrice", "staff", "crosse", ["ba-surplus", "ba-equipe"]),
  W("r-baton-ronces", "Bâton des ronces", "staff", "baton-druide", ["poi-venin", "poi-symbiose"]),
  W("r-sceptre-ames", "Sceptre des âmes", "staff", "sceptre-celeste", ["in-depart", "in-lien"]),
  // helmets
  A("r-heaume-chevalier", "Heaume du chevalier", "casque", "plaques", ["ep-defi", "ep-mur"]),
  A("r-capuche-assassin", "Capuche de l'assassin", "casque", "cuir", ["crit-embuscade", "crit-froid"]),
  A("r-couronne-mage", "Couronne du mage", "casque", "tissu", ["chg-tour", "ba-mage"]),
  A("r-casque-loup", "Casque du loup", "casque", "mailles", ["be-cri", "sang-lent"]),
  A("r-tiare-sacree", "Tiare sacrée", "casque", "ecailles", ["sa-aura", "sa-sanct"]),
  // chests
  A("r-cuirasse-epineuse", "Cuirasse épineuse", "plastron", "plaques", ["ep-pointes", "ep-repr"]),
  A("r-veste-rodeur", "Veste du rôdeur", "plastron", "cuir", ["vi-danse", "vi-contre"]),
  A("r-robe-arcaniste", "Robe de l'arcaniste", "plastron", "tissu", ["ch-conduit", "ch-choc"]),
  A("r-cotte-massacre", "Cotte du massacre", "plastron", "mailles", ["be-colosse", "be-chaud"]),
  A("r-armure-gardien", "Armure du gardien", "plastron", "ecailles", ["gel-armure", "gel-cristal"]),
  // gloves
  A("r-gantelets-fer", "Gantelets de fer", "gants", "plaques", ["ep-marteau", "ep-colere"]),
  A("r-mitaines-voleur", "Mitaines du voleur", "gants", "cuir", ["sang-lames", "chg-crit"]),
  A("r-gants-sorcier", "Gants du sorcier", "gants", "tissu", ["feu-ardente", "feu-combustion"]),
  A("r-poings-combattant", "Poings du combattant", "gants", "mailles", ["chg-puiss", "chg-garde"]),
  A("r-griffes-givre", "Griffes de givre", "gants", "ecailles", ["gel-peau", "gel-hiver"]),
  // boots
  A("r-greves-forteresse", "Grèves de la forteresse", "bottes", "plaques", ["be-tenace", "ba-sacrifice"]),
  A("r-bottes-eclair", "Bottes de l'éclair", "bottes", "cuir", ["vi-eclair", "vi-feinte"]),
  A("r-sandales-spectrales", "Sandales spectrales", "bottes", "tissu", ["in-hurt", "in-errant"]),
  A("r-bottes-vent", "Bottes du vent", "bottes", "mailles", ["vi-insaisi", "vi-ralenti"]),
  A("r-solerets-benis", "Solerets bénis", "bottes", "ecailles", ["sa-grace", "sa-zele"]),
];
const byId = Object.fromEntries(LIST.map((x) => [x.id, x]));
module.exports = { LIST, byId };
