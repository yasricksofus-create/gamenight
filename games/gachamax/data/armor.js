// armor.js -- Gacha MAX: ARMOUR pieces (forged like the weapons) and unique sets.
// Game data (games/gachamax/), read by lib/armor.js (server). The phone receives
// what it needs in info.armor.
//
// 4 SLOTS, 5 KINDS. Pictures: ui/arm-<slot>.png (PixelLab), the emoji when missing.
// A piece = slot + kind + metal (lib/rules.js TIERS) + quality.
// Its stats: the slot's base x the kind's multipliers, grown by the metal and the quality.
// Its passives (épique 1, légendaire 2, mythique 3) are mostly BUILD passives
// (data/passives.js) of the kind's families. Any class can wear any armour.
const SLOTS = {
  casque: { name: "Casque", icon: "⛑️", base: { res: 2, def: 1, hp: 4, mag: 1 } },
  plastron: { name: "Plastron", icon: "🛡️", base: { def: 3, hp: 10, res: 1 } },
  gants: { name: "Gants", icon: "🧤", base: { str: 1, skl: 2, def: 1 } },
  bottes: { name: "Bottes", icon: "🥾", base: { spd: 2, def: 1, hp: 4 } },
};
// mult: multiplies a base stat · add: per piece, before the metal
const KINDS = {
  plaques: { name: "Plaques", mult: { def: 1.8, hp: 1.5, res: 0.6 }, add: { spd: -1 }, families: ["epines", "berserk", "barriere"], text: "Défense et PV, un peu lent" },
  cuir: { name: "Cuir", mult: { def: 0.8, skl: 1.3 }, add: { spd: 1, lck: 1 }, families: ["vitesse", "crit", "poison", "sang"], text: "Vitesse, Chance, esquive" },
  tissu: { name: "Tissu", mult: { def: 0.4, res: 1.8, hp: 0.8 }, add: { mag: 2 }, families: ["feu", "gel", "chaine", "ombre", "invoc", "sacre", "cmd"], text: "Résistance et Magie" },
  mailles: { name: "Mailles", mult: { def: 1.3 }, add: { spd: 1 }, families: ["epines", "vitesse", "crit", "charges"], text: "Défense et un peu de Vitesse" },
  ecailles: { name: "Écailles", mult: { def: 1.2, res: 1.3 }, add: {}, families: ["sacre", "epines", "gel", "barriere"], text: "Défense et Résistance" },
};

// UNIQUE SETS: never forged; each piece has its own unique passive, the set gives more
// with 2 and 4 pieces worn by the same hero. Dropped by guardians, raids and maps
// (lib/save.js dropUnique). ids are saved: never change them.
const SETS = [
  { id: "dragon", name: "Écailles du dragon", kind: "ecailles", tier: 4,
    pieces: { casque: "u-dragon-casque", plastron: "u-dragon-plastron", gants: "u-dragon-gants", bottes: "u-dragon-bottes" },
    bonus: { 2: "set-dragon-2", 4: "set-dragon-4" } },
  { id: "rempart", name: "Rempart", kind: "plaques", tier: 4,
    pieces: { casque: "u-rempart-casque", plastron: "u-rempart-plastron", gants: "u-rempart-gants", bottes: "u-rempart-bottes" },
    bonus: { 2: "set-rempart-2", 4: "set-rempart-4" } },
  { id: "vent", name: "Ombre du vent", kind: "cuir", tier: 4,
    pieces: { casque: "u-vent-casque", plastron: "u-vent-plastron", gants: "u-vent-gants", bottes: "u-vent-bottes" },
    bonus: { 2: "set-vent-2", 4: "set-vent-4" } },
];

module.exports = { SLOTS, KINDS, SETS };
