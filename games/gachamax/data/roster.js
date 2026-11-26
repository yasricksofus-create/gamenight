// roster.js -- The characters you can get from the GACHA.
//
// ⚠ PLACEHOLDERS: names, classes and art are yours to decide. Each line is one
// character. Change the name, the class, the rarity; add `art` (a file name in
// games/gachamax/sprites/, e.g. "lyra.png") when the sprite exists.
//   id      : never change it once players own the character (it is saved)
//   cls     : a class id from lib/rules.js (base class, or a promoted class for 5★)
//   rarity  : 3, 4 or 5
//   bonus   : optional extra stats, e.g. { spd: 2 }
module.exports = [
  // ----- 5★ (promoted classes) -----
  { id: "g501", name: "À nommer ★5 (Bretteur)", cls: "bretteur", rarity: 5, art: null },
  { id: "g502", name: "À nommer ★5 (Sage)", cls: "sage", rarity: 5, art: null },
  { id: "g503", name: "À nommer ★5 (Paladin)", cls: "paladin", rarity: 5, art: null },
  { id: "g504", name: "À nommer ★5 (Seigneur Wyverne)", cls: "seigneur_wyverne", rarity: 5, art: null },
  // ----- 4★ -----
  { id: "g401", name: "À nommer ★4 (Lancier)", cls: "lancier", rarity: 4, art: null },
  { id: "g402", name: "À nommer ★4 (Hachier)", cls: "hachier", rarity: 4, art: null },
  { id: "g403", name: "À nommer ★4 (Soigneur)", cls: "soigneur", rarity: 4, art: null },
  { id: "g404", name: "À nommer ★4 (Chaman)", cls: "chaman", rarity: 4, art: null },
  { id: "g405", name: "À nommer ★4 (Archer)", cls: "archer", rarity: 4, art: null },
  { id: "g406", name: "À nommer ★4 (Voleur)", cls: "voleur", rarity: 4, art: null },
  { id: "g407", name: "À nommer ★4 (Chevalier Pégase)", cls: "pegase", rarity: 4, art: null },
  { id: "g408", name: "À nommer ★4 (Chevalier en armure)", cls: "armure", rarity: 4, art: null },
  // ----- 3★ (one per class) -----
  { id: "g301", name: "À nommer ★3 (Épéiste)", cls: "epeiste", rarity: 3, art: null },
  { id: "g302", name: "À nommer ★3 (Lancier)", cls: "lancier", rarity: 3, art: null },
  { id: "g303", name: "À nommer ★3 (Hachier)", cls: "hachier", rarity: 3, art: null },
  { id: "g304", name: "À nommer ★3 (Mage)", cls: "mage", rarity: 3, art: null },
  { id: "g305", name: "À nommer ★3 (Soigneur)", cls: "soigneur", rarity: 3, art: null },
  { id: "g306", name: "À nommer ★3 (Chaman)", cls: "chaman", rarity: 3, art: null },
  { id: "g307", name: "À nommer ★3 (Archer)", cls: "archer", rarity: 3, art: null },
  { id: "g308", name: "À nommer ★3 (Voleur)", cls: "voleur", rarity: 3, art: null },
  { id: "g309", name: "À nommer ★3 (Cavalier)", cls: "cavalier", rarity: 3, art: null },
  { id: "g310", name: "À nommer ★3 (Chevalier Pégase)", cls: "pegase", rarity: 3, art: null },
  { id: "g311", name: "À nommer ★3 (Chevalier Wyverne)", cls: "wyverne", rarity: 3, art: null },
  { id: "g312", name: "À nommer ★3 (Chevalier en armure)", cls: "armure", rarity: 3, art: null },
];
