// rewards.js -- What a RAID victory gives (Gacha MAX Arène). Fill it as you like.
//
// Every player whose units fought (and every supporter) gets:
//   - everything in `always`
//   - ONE random line of `random` (weight = chance compared to the others)
//   - cosmetics: `firstWin` the first time a boss is beaten by this profile
//
// Types: orbs, gold, material (id: cuivre / fer / argent / mithril / cristal), cosmetic.
// A cosmetic: { kind: "title" | "color" | "frame", id (unique), label (shown), value (color #hex for color/frame) }
module.exports = {
  always: [
    { type: "orbs", amount: 10 },
    { type: "gold", amount: 300 },
  ],
  random: [
    { weight: 40, type: "material", id: "fer", amount: 40 },
    { weight: 30, type: "material", id: "argent", amount: 25 },
    { weight: 15, type: "material", id: "mithril", amount: 10 },
    { weight: 10, type: "orbs", amount: 15 },
    { weight: 5, type: "material", id: "cristal", amount: 5 },
  ],
  firstWin: {
    golem: [{ type: "cosmetic", kind: "title", id: "t-brise-golem", label: "Brise-Golem" },
            { type: "cosmetic", kind: "frame", id: "f-cristal", label: "Cadre cristal", value: "#6fd3ff" }],
    dragon: [{ type: "cosmetic", kind: "title", id: "t-tueur-dragon", label: "Tueur de dragon" },
             { type: "cosmetic", kind: "color", id: "c-cendre", label: "Pseudo braise", value: "#ff7a3a" }],
    liche: [{ type: "cosmetic", kind: "title", id: "t-porte-lumiere", label: "Porte-lumière" },
            { type: "cosmetic", kind: "color", id: "c-spectral", label: "Pseudo spectral", value: "#b48cff" }],
  },
  // PvP: the winners get this (losers get nothing; it stays friendly)
  pvpWin: [
    { type: "orbs", amount: 5 },
  ],
};
