// meta.js -- Gacha MAX — Arène: the GROUP part of Gacha MAX, played in a room on
// the TV. Raids against a boss (everyone together) and PvP. Each player brings the
// characters trained in Gacha MAX (read from their profile).
module.exports = {
  id: "gachamax-arene",
  order: 2,
  name: "Gacha MAX — Arène",
  tagline: "Raids de boss en groupe et duels avec vos héros",
  emoji: "🏟️",
  // the host screen can play too (it logs into a profile and takes a seat)
  hostSeat: true,
  theme: { primary: "#6c78d6", secondary: "#8e2f3c", background: "#0d0b18", text: "#eeeaff" },
  cheats: [
    { id: "heal-all", label: "Soigner mon camp", emoji: "💚" },
    { id: "boss-half", label: "Boss à moitié", emoji: "💥" },
    { id: "speed", label: "Combat accéléré", emoji: "⏩" },
    { id: "win", label: "Victoire immédiate", emoji: "🏆", secret: true },
  ],
};
