// events.js -- Gacha EVENTS ("bannières") that announce a unit.
//
// One line per event. While an event is on (start <= now < end):
//   - its unit is shown in the Gacha tab;
//   - when a pull lands on that unit's tier, it has `boost` % chance to be that unit
//     (instead of a random unit of the same tier);
//   - if the unit is "secret", it can't be pulled normally: it drops with a small chance
//     (rules.js GACHA: 2 % per boss beaten, 0.5 % per pull, forge, hour of mine, daily challenge).
// Dates: "YYYY-MM-DD" (the event starts at 00:00 and stops at 00:00 of the end day, UTC).
// Several events can run at the same time.
//
// ⚠ The two events below are EXAMPLES so you can see how it works: change or remove them.
module.exports = [
  { id: "lancement", name: "Lancement de Gacha MAX", unit: "g501", start: "2026-11-26", end: "2026-12-10", boost: 50,
    text: "Le Bretteur légendaire a plus de chances d'apparaître." },
  { id: "ombre-secrete", name: "L'Ombre secrète", unit: "g801", start: "2026-11-26", end: "2026-12-10",
    text: "Une unité Secrète rôde : bats des boss, mine, forge et invoque pour tenter ta chance." },
];
