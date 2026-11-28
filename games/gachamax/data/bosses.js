// bosses.js -- Raid bosses (Gacha MAX Arène). Names/art are placeholders: change freely.
//   stats   : for 12 units; the server scales HP to the real number of units
//   weak    : weapon types that deal x1.5 (bow, tome, dark, sword, lance, axe, dagger)
//   tags    : "flying" (arcs x3) / "armored" (magie x2)
//   phases  : texts shown when it reaches 66 % and 33 % of its HP
//   el      : element of its attacks (lib/rules.js: burns, freezes, poisons...)
//   weakEl  : its elemental weakness in phase 1, 2, 3 (x1.5) -- it changes with the phase
//   resistEl: elements it resists (x0.5)
//   shieldEl: in phase 2 it raises a shield that only this element breaks fast
//   art     : picture in games/gachamax/sprites/ (made with PixelLab)
module.exports = [
  {
    id: "golem", name: "Golem de cristal", art: "boss-golem.png", level: 1,
    el: null, weakEl: ["mag", "foudre", "glace"], resistEl: ["phys", "poison"], shieldEl: "foudre",
    weapon: "axe", tags: ["armored"], weak: ["tome", "dark"],
    stats: { hp: 2600, str: 20, mag: 0, skl: 8, spd: 4, lck: 2, def: 14, res: 4 },
    phaseText: ["", "Ses cristaux s'illuminent : il frappe deux fois !", "Il se fissure… et s'enrage !"],
    special: "Onde de choc sur la première ligne !",
    desc: "Lent mais très solide. La magie le brise.",
  },
  {
    id: "dragon", name: "Dragon des cendres", art: "boss-dragon.png", level: 2,
    el: "feu", weakEl: ["glace", "foudre", "glace"], resistEl: ["feu"], shieldEl: "glace",
    weapon: "tome", tags: ["flying"], weak: ["bow", "lance"],
    stats: { hp: 3000, str: 0, mag: 20, skl: 12, spd: 10, lck: 6, def: 9, res: 12 },
    phaseText: ["", "Il prend son envol : deux attaques par tour !", "Il crache des flammes partout !"],
    special: "Souffle de feu sur la première ligne !",
    desc: "Volant : les arcs lui font très mal.",
  },
  {
    id: "liche", name: "Liche éternelle", art: "boss-liche.png", level: 3,
    el: "ombre", weakEl: ["sacre", "feu", "sacre"], resistEl: ["ombre", "poison", "mag"], shieldEl: "sacre",
    weapon: "dark", tags: [], weak: ["staff", "sword"],
    stats: { hp: 2600, str: 0, mag: 21, skl: 14, spd: 12, lck: 10, def: 10, res: 18 },
    phaseText: ["", "Elle invoque des ombres : deux sorts par tour !", "Elle aspire la vie de tout le monde !"],
    special: "Vague d'ombre sur la première ligne !",
    desc: "Très résistante à la magie. Les épées passent mieux.",
  },
  {
    id: "hydre", name: "Hydre des marais", art: "boss-hydre.png", level: 2,
    el: "poison", weakEl: ["feu", "foudre", "feu"], resistEl: ["poison", "glace"], shieldEl: "feu",
    weapon: "axe", tags: [], weak: ["axe", "sword"],
    stats: { hp: 3200, str: 19, mag: 0, skl: 10, spd: 8, lck: 4, def: 11, res: 8 },
    phaseText: ["", "Une deuxième tête repousse : deux attaques par tour !", "Toutes ses têtes crachent du venin !"],
    special: "Vague de venin sur la première ligne !",
    desc: "Empoisonne tout le monde. Le feu la cautérise.",
  },
  {
    id: "demon", name: "Seigneur démon", art: "boss-demon.png", level: 4,
    el: "feu", weakEl: ["sacre", "glace", "sacre"], resistEl: ["feu", "ombre"], shieldEl: "sacre",
    weapon: "dark", tags: [], weak: ["staff", "lance"],
    stats: { hp: 3600, str: 0, mag: 24, skl: 16, spd: 13, lck: 12, def: 14, res: 16 },
    phaseText: ["", "Ses ailes s'ouvrent : deux sorts par tour !", "L'enfer se déchaîne !"],
    special: "Pluie de flammes infernales !",
    desc: "Le plus fort. La lumière sacrée le brûle.",
  },
];
