// bosses.js -- Raid bosses (Gacha MAX Arène). Names/art are placeholders: change freely.
//   stats   : for 12 units; the server scales HP to the real number of units
//   weak    : weapon types that deal x1.5 (bow, tome, dark, sword, lance, axe, dagger)
//   tags    : "flying" (arcs x3) / "armored" (magie x2)
//   phases  : texts shown when it reaches 66 % and 33 % of its HP
module.exports = [
  {
    id: "golem", name: "Golem de cristal", art: null, level: 1,
    weapon: "axe", tags: ["armored"], weak: ["tome", "dark"],
    stats: { hp: 2600, str: 20, mag: 0, skl: 8, spd: 4, lck: 2, def: 14, res: 4 },
    phaseText: ["", "Ses cristaux s'illuminent : il frappe deux fois !", "Il se fissure… et s'enrage !"],
    special: "Onde de choc sur la première ligne !",
    desc: "Lent mais très solide. La magie le brise.",
  },
  {
    id: "dragon", name: "Dragon des cendres", art: null, level: 2,
    weapon: "tome", tags: ["flying"], weak: ["bow", "lance"],
    stats: { hp: 3000, str: 0, mag: 20, skl: 12, spd: 10, lck: 6, def: 9, res: 12 },
    phaseText: ["", "Il prend son envol : deux attaques par tour !", "Il crache des flammes partout !"],
    special: "Souffle de feu sur la première ligne !",
    desc: "Volant : les arcs lui font très mal.",
  },
  {
    id: "liche", name: "Liche éternelle", art: null, level: 3,
    weapon: "dark", tags: [], weak: ["staff", "sword"],
    stats: { hp: 2600, str: 0, mag: 21, skl: 14, spd: 12, lck: 10, def: 10, res: 18 },
    phaseText: ["", "Elle invoque des ombres : deux sorts par tour !", "Elle aspire la vie de tout le monde !"],
    special: "Vague d'ombre sur la première ligne !",
    desc: "Très résistante à la magie. Les épées passent mieux.",
  },
];
