// meta.js -- Gacha MAX: a SIDE game ("jeu d'à-côté"). It is not played in a room:
// each player trains their characters on their phone (drawer over any game, or
// its own page from the home grid). Progress lives in the player's profile.
// Its group part (raids, PvP on the TV) is the separate game "gachamax-arene".
module.exports = {
  id: "gachamax",
  kind: "side",
  order: 1,
  name: "Gacha MAX",
  tagline: "Entraîne tes héros pendant les autres jeux",
  emoji: "⚔️",
  // pixel-art images (optional meta fields, used by the home page, the drawer and side.html)
  icon: "/games/gachamax/ui/gachamax-icon.png",
  logo: "/games/gachamax/ui/gachamax-logo.png",
  theme: { primary: "#6c78d6", secondary: "#2a2748", background: "#0d0b18", text: "#eeeaff" },
  cheats: [],
};
