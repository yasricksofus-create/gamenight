// uniques.js -- UNIQUE weapons: named, not forgeable.
//
// Rare loot: dungeon guardians (first time each one is beaten) and raid bosses.
// A bit stronger than a legendary Cristal weapon, plus a small bonus of their own.
// They can be improved at the forge (+1 to +10) like the others.
//
//   id    : never change it once players own the weapon (it is saved)
//   type  : sword, lance, axe, bow, tome or staff (who can hold it)
//   bonus : crit (+ % critical), hit (+ accuracy), stats ({ spd: 3 } = +3 Vitesse…)
//   text  : the bonus shown to the player
//   passive: its UNIQUE build passive (data/passives.js, src "u"); a list for a SIGNATURE weapon
//   signature: the weapon of one special unit (like Genshin): good for every holder of its type,
//              much better in the hands of that unit (passives with cond { tag })
// Picture: games/gachamax/ui/weapon-<id>.png (icon), optional.
module.exports = [
  { id: "lame-givre",       name: "Lame du Givre",      type: "sword", bonus: { crit: 10, passive: "u-lame-givre" },          text: "+10 % de critique" },
  { id: "croc-braise",      name: "Croc de Braise",     type: "sword", bonus: { stats: { str: 3 }, passive: "u-croc-braise" }, text: "+3 Force" },
  { id: "lance-aube",       name: "Lance de l'Aube",    type: "lance", bonus: { hit: 15, passive: "u-lance-aube" },           text: "+15 Précision" },
  { id: "pique-gardien",    name: "Pique du Gardien",   type: "lance", bonus: { stats: { def: 4 }, passive: "u-pique-gardien" }, text: "+4 Défense" },
  { id: "hache-titan",      name: "Hache du Titan",     type: "axe",   bonus: { stats: { hp: 8 }, passive: "u-hache-titan" },  text: "+8 PV" },
  { id: "fendeuse-orage",   name: "Fendeuse d'Orage",   type: "axe",   bonus: { stats: { spd: 3 }, passive: "u-fendeuse-orage" }, text: "+3 Vitesse" },
  { id: "arc-lune",         name: "Arc de Lune",        type: "bow",   bonus: { crit: 12, passive: "u-arc-lune" },          text: "+12 % de critique" },
  { id: "arc-vent-noir",    name: "Arc du Vent Noir",   type: "bow",   bonus: { stats: { spd: 3 }, passive: "u-arc-vent-noir" }, text: "+3 Vitesse" },
  { id: "grimoire-isolde",  name: "Grimoire d'Isolde",  type: "tome",  bonus: { stats: { res: 4 }, passive: "u-grimoire-isolde" }, text: "+4 Résistance" },
  { id: "codex-liriel",     name: "Codex de Liriel",    type: "tome",  bonus: { stats: { mag: 3 }, passive: "u-codex-liriel" }, text: "+3 Magie" },
  { id: "baton-aurore",     name: "Bâton de l'Aurore",  type: "staff", bonus: { stats: { mag: 3 }, passive: "u-baton-aurore" }, text: "+3 Magie (soins plus forts)" },
  { id: "sceptre-glacier",  name: "Sceptre du Glacier", type: "staff", bonus: { stats: { hp: 8 }, passive: "u-sceptre-glacier" },  text: "+8 PV" },
  // SIGNATURE of Ophélia (Séraphine déchue): a mage staff, held as a magic weapon (Grimoire family:
  // mages, sages, sorcerers, shamans… and Ophélia). Its third passive only wakes up in her hands.
  { id: "sceptre-crepuscule", name: "Sceptre du Crépuscule", type: "tome", signature: "g801",
    bonus: { crit: 15, might: 14, stats: { mag: 8, spd: 3 } }, passive: ["u-crep-lumiere", "u-crep-dualite", "u-crep-eclipse"],
    text: "+14 puissance, +8 Magie, +3 Vitesse, +15 % de critique · arme signature d'Ophélia" },
];
