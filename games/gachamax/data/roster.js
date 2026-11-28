// roster.js -- The characters you can get from the GACHA.
//
// ⚠ PLACEHOLDERS: names, classes and art are yours to decide. Each line is one
// character. Change the name, the class, the rarity; add `art` (a file name in
// games/gachamax/sprites/, e.g. "lyra.png") when the sprite exists.
//   id      : never change it once players own the character (it is saved)
//   cls     : a class id from lib/rules.js (base class, or a promoted class for the high tiers)
//   rarity  : "commun", "rare", "epique", "legendaire", "mythique", "celeste" or "secret"
//             (a "secret" unit is only obtainable during an event that announces it: data/events.js)
//   bonus   : optional extra stats, e.g. { spd: 2 }
//   portrait: optional big illustration (file in sprites/), shown full screen when the
//             character is pulled. Style reference: sprites/references/README.txt
// Every tier except "secret" must have at least one character.
module.exports = [
  // ----- Secret (events only) -----
  { id: "g801", name: "À nommer — Secret (Séraphin)", cls: "seraphin", rarity: "secret", art: "chibi-g801.png" },
  // ----- Céleste -----
  { id: "g701", name: "À nommer — Céleste (Héros)", cls: "heros", rarity: "celeste", art: "chibi-g701.png" },
  // ----- Mythique -----
  { id: "g601", name: "À nommer — Mythique (Sorcier)", cls: "sorcier", rarity: "mythique", art: "chibi-g601.png" },
  { id: "g602", name: "À nommer — Mythique (Grand chevalier)", cls: "grand_chevalier", rarity: "mythique", art: "chibi-g602.png" },
  // ----- Légendaire (promoted classes) -----
  { id: "g501", name: "À nommer — Légendaire (Bretteur)", cls: "bretteur", rarity: "legendaire", art: "chibi-g501.png" },
  { id: "g502", name: "Liriel", cls: "sage", rarity: "legendaire", art: "liriel.png", portrait: "portrait-liriel.png" },
  { id: "g503", name: "À nommer — Légendaire (Paladin)", cls: "paladin", rarity: "legendaire", art: "chibi-g503.png" },
  // g504 was an empty "Seigneur Wyverne" slot: now Isolde (chibi made with PixelLab, sheet in sprites/references/)
  { id: "g504", name: "Isolde", cls: "valkyrie", rarity: "legendaire", art: "isolde.png", portrait: "portrait-isolde.png" },
  // ----- Épique -----
  { id: "g451", name: "À nommer — Épique (Épéiste)", cls: "epeiste", rarity: "epique", art: "chibi-g451.png", bonus: { spd: 2 } },
  { id: "g452", name: "À nommer — Épique (Mage)", cls: "mage", rarity: "epique", art: "chibi-g452.png", bonus: { mag: 2 } },
  { id: "g453", name: "À nommer — Épique (Soigneur)", cls: "soigneur", rarity: "epique", art: "chibi-g453.png", bonus: { res: 2 } },
  { id: "g454", name: "À nommer — Épique (Chevalier Wyverne)", cls: "wyverne", rarity: "epique", art: "chibi-g454.png", bonus: { str: 2 } },
  // added 28 nov. (chibis made with PixelLab)
  { id: "g455", name: "À nommer — Épique (Chevalier en armure)", cls: "armure", rarity: "epique", art: "chibi-g455.png", bonus: { def: 2 } },
  { id: "g456", name: "À nommer — Épique (Mage)", cls: "mage", rarity: "epique", art: "chibi-g456.png", bonus: { res: 2 } },
  { id: "g457", name: "À nommer — Épique (Épéiste)", cls: "epeiste", rarity: "epique", art: "chibi-g457.png", bonus: { skl: 2 } },
  { id: "g458", name: "À nommer — Épique (Chevalier Wyverne)", cls: "wyverne", rarity: "epique", art: "chibi-g458.png", bonus: { def: 2 } },
  { id: "g459", name: "À nommer — Épique (Lancier)", cls: "lancier", rarity: "epique", art: "chibi-g459.png", bonus: { res: 2 } },
  { id: "g460", name: "À nommer — Épique (Cavalier)", cls: "cavalier", rarity: "epique", art: "chibi-g460.png", bonus: { str: 2 } },
  // ----- Rare -----
  { id: "g401", name: "À nommer — Rare (Lancier)", cls: "lancier", rarity: "rare", art: "chibi-g401.png" },
  { id: "g402", name: "À nommer — Rare (Hachier)", cls: "hachier", rarity: "rare", art: "chibi-g402.png" },
  { id: "g403", name: "À nommer — Rare (Soigneur)", cls: "soigneur", rarity: "rare", art: "chibi-g403.png" },
  { id: "g404", name: "À nommer — Rare (Chaman)", cls: "chaman", rarity: "rare", art: "chibi-g404.png" },
  { id: "g405", name: "À nommer — Rare (Archer)", cls: "archer", rarity: "rare", art: "chibi-g405.png" },
  { id: "g406", name: "À nommer — Rare (Voleur)", cls: "voleur", rarity: "rare", art: "chibi-g406.png" },
  { id: "g407", name: "À nommer — Rare (Chevalier Pégase)", cls: "pegase", rarity: "rare", art: "chibi-g407.png" },
  { id: "g408", name: "À nommer — Rare (Chevalier en armure)", cls: "armure", rarity: "rare", art: "chibi-g408.png" },
  // added 28 nov. (chibis made with PixelLab)
  { id: "g409", name: "À nommer — Rare (Archer)", cls: "archer", rarity: "rare", art: "chibi-g409.png" },
  { id: "g410", name: "À nommer — Rare (Hachier)", cls: "hachier", rarity: "rare", art: "chibi-g410.png" },
  { id: "g411", name: "À nommer — Rare (Lancier)", cls: "lancier", rarity: "rare", art: "chibi-g411.png" },
  { id: "g412", name: "À nommer — Rare (Cavalier)", cls: "cavalier", rarity: "rare", art: "chibi-g412.png" },
  { id: "g413", name: "À nommer — Rare (Épéiste)", cls: "epeiste", rarity: "rare", art: "chibi-g413.png" },
  { id: "g414", name: "À nommer — Rare (Voleur)", cls: "voleur", rarity: "rare", art: "chibi-g414.png" },
  { id: "g415", name: "À nommer — Rare (Chevalier Pégase)", cls: "pegase", rarity: "rare", art: "chibi-g415.png" },
  // ----- Commun (one per class) -----
  { id: "g301", name: "À nommer — Commun (Épéiste)", cls: "epeiste", rarity: "commun", art: "chibi-g301.png" },
  { id: "g302", name: "À nommer — Commun (Lancier)", cls: "lancier", rarity: "commun", art: "chibi-g302.png" },
  { id: "g303", name: "À nommer — Commun (Hachier)", cls: "hachier", rarity: "commun", art: "chibi-g303.png" },
  { id: "g304", name: "À nommer — Commun (Mage)", cls: "mage", rarity: "commun", art: "chibi-g304.png" },
  { id: "g305", name: "À nommer — Commun (Soigneur)", cls: "soigneur", rarity: "commun", art: "chibi-g305.png" },
  { id: "g306", name: "À nommer — Commun (Chaman)", cls: "chaman", rarity: "commun", art: "chibi-g306.png" },
  { id: "g307", name: "À nommer — Commun (Archer)", cls: "archer", rarity: "commun", art: "chibi-g307.png" },
  { id: "g308", name: "À nommer — Commun (Voleur)", cls: "voleur", rarity: "commun", art: "chibi-g308.png" },
  { id: "g309", name: "À nommer — Commun (Cavalier)", cls: "cavalier", rarity: "commun", art: "chibi-g309.png" },
  { id: "g310", name: "À nommer — Commun (Chevalier Pégase)", cls: "pegase", rarity: "commun", art: "chibi-g310.png" },
  { id: "g311", name: "À nommer — Commun (Chevalier Wyverne)", cls: "wyverne", rarity: "commun", art: "chibi-g311.png" },
  { id: "g312", name: "À nommer — Commun (Chevalier en armure)", cls: "armure", rarity: "commun", art: "chibi-g312.png" },
  { id: "g313", name: "À nommer — Commun (Lancier)", cls: "lancier", rarity: "commun", art: "chibi-g313.png" },
  { id: "g314", name: "À nommer — Commun (Hachier)", cls: "hachier", rarity: "commun", art: "chibi-g314.png" },
];
