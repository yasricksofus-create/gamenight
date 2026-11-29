// links.js -- Gacha MAX: HIDDEN TEAM LINKS ("liens"). Game data (games/gachamax/).
//
// Nothing in the game tells the player which teams are good. Some team shapes quietly
// switch on a bonus; the first fight where it happens shows "Lien découvert !" and the
// Codex lists it from then on (the others stay "???" with a vague riddle).
// Used by lib/save.js (teamUnits: the bonus is given as a passive "lien-*", src "lien").
//
//   need : role counts in the team (lib/rules.js ROLES), e.g. { nuker: 1, support: 2 }
//          "support" = soutien OR soin; "tag:eclipse" = a unit with that class tag
//   to   : who gets the passive: "carry" (the ally who hits hardest), "all", or a role id
//   passive: the effect (data/passives.js, src "l")
//   hint : the riddle shown while it is still hidden
module.exports = [
  { id: "choeur", name: "Chœur des anges", need: { carry: 1, support: 2 }, to: "carry", passive: "lien-choeur",
    hint: "Une seule voix, portée par d'autres…" },
  { id: "rempart", name: "Mur et lumière", need: { tank: 1, soin: 1 }, to: "all", passive: "lien-rempart",
    hint: "Celui qui encaisse et celle qui répare." },
  { id: "meute", name: "La meute", need: { dps: 3 }, to: "all", passive: "lien-meute",
    hint: "Trois crocs valent mieux qu'un." },
  { id: "malefice", name: "Maléfice partagé", need: { debuff: 2 }, to: "all", passive: "lien-malefice",
    hint: "Deux malédictions s'appellent l'une l'autre." },
  { id: "ciel", name: "Ciel et terre", need: { volant: 1, tank: 1 }, to: "volant", passive: "lien-ciel",
    hint: "Les pieds dans la boue, les ailes dans le vent." },
  { id: "eclair", name: "Vif comme l'éclair", need: { rapide: 2 }, to: "all", passive: "lien-eclair",
    hint: "Ceux qui courent ensemble frappent d'abord." },
  { id: "garde", name: "Garde du corps", need: { tank: 1, nuker: 1 }, to: "nuker", passive: "lien-garde",
    hint: "Un bouclier devant la lame la plus dangereuse." },
  { id: "eclipse", name: "Éclipse totale", need: { "tag:eclipse": 1, debuff: 1 }, to: "carry", passive: "lien-eclipse",
    hint: "Quand l'ombre rencontre l'ombre, l'aube se lève plus tôt." },
  { id: "chasse", name: "Chasseurs", need: { antiair: 1, crit: 2 }, to: "all", passive: "lien-chasse",
    hint: "Un œil pour le ciel, deux lames pour la chair." },
];
