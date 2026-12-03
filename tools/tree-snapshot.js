// Refresh tests/tree-snapshot.json AFTER adding nodes to the Gacha MAX tree (append only: the test
// "tree APPEND ONLY" checks that no node of the snapshot is ever changed or removed).
const T = require("../games/gachamax/lib/tree.js");
const snap = T.NODES.map((n) => [n.id, n.kind, n.attr ? 1 : 0, n.name || "", n.weapon || "", n.style ? 1 : 0, n.links.slice().sort()]);
require("fs").writeFileSync(require("path").join(__dirname, "..", "tests", "tree-snapshot.json"), JSON.stringify({ nodes: snap }));
console.log(snap.length + " nodes saved");
