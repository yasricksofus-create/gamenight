// changelog.js -- the game's version and its patch notes ("Nouveautés" in the game).
// Read by the phone (window.GMNews) and by Node (require) if the server needs it.
//
// TO ANNOUNCE AN UPDATE: put a new entry at the TOP of LOG and change VERSION.
// Every player sees the notes once by themselves the next time they open the game.
//   tag: "new" (nouveauté), "unit" (nouvelle unité), "buff", "nerf", "fix" (correctif), "qol" (confort)
//   text: one line; **like this** = in bold.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GMNews = api;
})(typeof self !== "undefined" ? self : this, function () {
  const VERSION = "0.52";

  const TAGS = {
    new: { label: "Nouveau", color: "#6c78d6" },
    unit: { label: "Unité", color: "#e0b04a" },
    buff: { label: "Buff", color: "#5fd36a" },
    nerf: { label: "Nerf", color: "#ff6b6b" },
    fix: { label: "Correctif", color: "#a39fcc" },
    qol: { label: "Confort", color: "#4fc3c9" },
  };

  const LOG = [
    {
      v: "0.52", date: "2026-12-04", title: "Jusqu'à 150 points d'arbre",
      items: [
        { tag: "buff", text: "Les niveaux **101 à 150** (éveils avec fragments) donnent maintenant **1 point d'arbre par niveau**, au lieu d'un point de stat. L'arbre monte jusqu'à **150 points**." },
        { tag: "fix", text: "Les points de stats disparaissent : s'il t'en restait, ils deviennent des points d'arbre (tes héros au-dessus du niveau 100 ont leurs points à placer tout de suite)." },
      ],
    },
    {
      v: "0.51", date: "2026-12-03", title: "Des combats qu'on peut suivre",
      items: [
        { tag: "qol", text: "Les combats du donjon vont **2,2 fois moins vite** : on voit chaque attaque et ses dégâts." },
        { tag: "new", text: "Le **nom de l'attaque** s'affiche au-dessus du héros qui frappe (Tir, Coup d'épée, Sort de Feu, compétences…) et dans les 3 dernières actions." },
        { tag: "qol", text: "Les **rebonds** (éclairs en chaîne) et les coups de zone tombent **l'un après l'autre**, avec un éclair bien visible." },
        { tag: "new", text: "**Vitesse ×1, ×2, ×4 ou ×6** : bouton dans la scène ou dans ⚙️. ×2 = l'ancienne vitesse normale." },
        { tag: "qol", text: "Pendant ton **absence**, rien ne change : les combats comptent toujours à l'ancienne vitesse." },
      ],
    },
    {
      v: "0.50", date: "2026-12-03", title: "Combats plus lisibles, l'host joue à l'Arène",
      items: [
        { tag: "new", text: "**Arène** : l'écran host peut **jouer aussi** (« Je joue aussi sur cet écran ») : il se connecte à ton profil, tu choisis tes héros et tu joues tes tours **à la souris sur la TV**, en Raid comme en PvP." },
        { tag: "new", text: "**Donjon** : scène de combat **plus grande**, bouton **⛶ plein écran** (en paysage sur téléphone)." },
        { tag: "qol", text: "**Noms** sous chaque combattant, barres de vie plus grosses, statuts plus visibles, et l'icône du **point faible** à côté du nom des monstres." },
        { tag: "qol", text: "**Tour 7/25** affiché : tu vois combien de tours il reste avant la défaite au temps, et le **😡 Rage** quand les monstres frappent plus fort." },
        { tag: "qol", text: "Les **3 dernières actions** s'écrivent en bas de la scène. Les annonces passent en haut, elles ne cachent plus les combattants." },
        { tag: "qol", text: "Bouton **Ultime** plus clair : la jauge affiche son **%**." },
        { tag: "buff", text: "Les **gardiens** ont moins de PV face à une équipe de **1 héros (-35 %)** ou **2 héros (-15 %)**." },
        { tag: "buff", text: "**PvP** : les héros ont plus de PV (**x2,5** en duel, **x2** en 2 contre 2). Les duels durent plus longtemps et dépendent moins de qui frappe en premier." },
      ],
    },
    {
      v: "0.49", date: "2026-12-03", title: "Arbre : rien ne t'est enlevé",
      items: [
        { tag: "fix", text: "Les nœuds d'**attribut** qui étaient devenus des styles redeviennent des attributs, avec **la stat que tu avais choisie**." },
        { tag: "new", text: "Les styles (Infusion de foudre, Pointes de foudre…) sont maintenant de **nouveaux nœuds** accrochés à côté : rien de ce que tu as pris ne change." },
        { tag: "fix", text: "Si tu avais pris un de ces nœuds pour son style (Infusion de feu, Arme ensorcelée, Flamme purifiante), tu **gardes le style** : le nouveau nœud t'est donné." },
        { tag: "qol", text: "Règle à partir de maintenant : les mises à jour de l'arbre ne font qu'**ajouter** des nœuds, jamais en changer ni en retirer." },
      ],
    },
    {
      v: "0.48", date: "2026-12-03", title: "Forge, Enchanteur, Mine et Gacha refaits",
      items: [
        { tag: "new", text: "**Forge** en étapes : choisis l'arme (ou la pièce d'armure), le **métal**, les **composants**, et vois le résultat et le coût avant de forger." },
        { tag: "new", text: "**Enchanteur** : tes parchemins et orbes en un coup d'œil, l'objet choisi en carte, et les **3 emplacements** d'enchantement bien séparés." },
        { tag: "new", text: "**Mine** : réserve de chaque minerai en barre, améliorations en cartes, et envoie tes héros à la mine directement depuis la Mine." },
        { tag: "new", text: "**Gacha** : bannières d'événement, gros boutons de tirage, barre de garantie et résultats dans les cadres de rareté." },
        { tag: "new", text: "Nouvelles icônes de **minerais** (cuivre, fer, argent, mithril, cristal) partout où ils coûtent." },
        { tag: "buff", text: "**Build Foudre** possible pour tous : nouveau style **Infusion de foudre** (mages et chamanes), et chaque classe a maintenant un style Foudre à **10 points** ou moins de son départ." },
        { tag: "fix", text: "Les styles de chaque secteur sont désormais près de leur départ (avant, **Pointes de foudre** était à 25 points des archers)." },
      ],
    },
    {
      v: "0.47", date: "2026-12-03", title: "Nouvelle interface pixel",
      items: [
        { tag: "new", text: "**Héros** en grille de vignettes (4 à 6 par ligne selon l'écran), avec un **cadre pixel** à la couleur de la rareté." },
        { tag: "new", text: "**Trier** (rareté, niveau, élément, classe) et **filtrer** les héros et les objets. Le choix est gardé." },
        { tag: "new", text: "Bouton **✋ Ranger** : glisse tes héros, armes, armures et joyaux dans **ton ordre** (gardé sur tous tes appareils)." },
        { tag: "new", text: "**Fiche héros** : splash art en grand, chibi animé, stats en barres de couleur." },
        { tag: "new", text: "**Sac** en sous-onglets (Armes, Armures, Joyaux, Composants), recherche et filtres qui restent en haut." },
        { tag: "qol", text: "Codes couleurs partout : **vert** = valider, **or** = ça coûte, **rouge** = on perd quelque chose, **bleu** = infos/ranger." },
        { tag: "qol", text: "Une seule échelle de rareté pour héros et objets : le **Mythique** est rouge partout, le **Céleste** scintille, le **Secret** change de couleur." },
        { tag: "qol", text: "Textes longs dans une police **plus lisible** (le pixel reste pour les titres, boutons et chiffres ; réglable dans ⚙️)." },
      ],
    },
    {
      v: "0.46", date: "2026-12-03", title: "Montée en niveau",
      items: [
        { tag: "buff", text: "Les niveaux montent **2 fois plus vite** à haut niveau : le niveau **100** arrive en environ **3-4 jours** de jeu au lieu de 8. Tes niveaux actuels sont gardés." },
        { tag: "buff", text: "Les niveaux **101 à 150** (héros éveillés) demandent aussi beaucoup moins d'XP." },
        { tag: "qol", text: "Les cartes de boss de l'Arène sont lisibles sur la TV." },
      ],
    },
    {
      v: "0.45", date: "2026-12-03", title: "L'Arène dans ta poche",
      items: [
        { tag: "new", text: "**Arène (PvP et Donjon) refaite** : le combat s'affiche sur le téléphone de **chaque joueur**, en paysage. Plus besoin que l'host montre son écran (la TV reste un bonus)." },
        { tag: "new", text: "**Tour par tour** : quand c'est ton héros, choisis une compétence puis une cible. Tu as **25 s**, sinon l'IA joue pour toi. Bouton **Auto** pour la laisser faire." },
        { tag: "new", text: "Le **chef** (premier joueur du salon) choisit le mode et le boss et lance le combat depuis son téléphone." },
        { tag: "new", text: "**Arbre d'éveil v3** : un labyrinthe avec des **ponts** entre familles, des **maîtrises par famille** et des **joyaux d'affinité**. Tes points ont été rendus." },
        { tag: "new", text: "**Choisis ton point de départ** dans l'arbre : touche un autre point de commencement puis « Commencer mon arbre ici » (arbre vide seulement)." },
        { tag: "new", text: "4 nouvelles clés de voûte : **Battlebot**, **Chef d'orchestre**, **Conduit** et **Canon de verre**." },
        { tag: "buff", text: "Niveau max **100**. Les héros du gacha montent jusqu'à **150** avec les fragments de doublons. Les héros créés s'arrêtent à 100." },
        { tag: "new", text: "Au-delà du niveau 100, chaque niveau donne un **point de stat** à placer." },
        { tag: "new", text: "**Ascendances v2** : 16 notables par Ascendance, **4 Épreuves** qui donnent 2 points chacune, et des **choix exclusifs**." },
        { tag: "qol", text: "Textes plus lisibles : **chiffres**, conditions et contreparties mis en couleur, noms de compétences en évidence." },
        { tag: "qol", text: "Nouveaux effets de combat (pilier sacré, sphère d'ombre, plumes, critiques, soins…)." },
        { tag: "fix", text: "Les styles **Infusion de feu** et **Arme ensorcelée** (mages) et **Flamme purifiante** (soigneurs) manquaient dans l'arbre : ils sont de retour, à **4** à **6** points de leur départ." },
        { tag: "fix", text: "Le **point de départ** choisi dans l'arbre s'affiche bien (avant, il revenait à celui de ta classe)." },
        { tag: "qol", text: "L'**Ascendance** a son propre onglet dans la fiche du héros (avec un **!** quand il y a quelque chose à faire)." },
        { tag: "fix", text: "L'animation spéciale d'**Ophélia** reste dans la zone de combat au lieu de couvrir toute la page." },
      ],
    },
    {
      v: "Avant 0.45", date: "2026-11", title: "Les débuts",
      items: [
        { tag: "unit", text: "**Ophélia**, Séraphine déchue (Secrète), avec son arme signature, le **Sceptre du Crépuscule**." },
        { tag: "unit", text: "**Liriel** et **Isolde** (Légendaires), et 15 autres nouveaux héros." },
        { tag: "new", text: "Système de builds : passifs, armures, panoplies uniques, l'**Enchanteur**, les joyaux et le mannequin d'entraînement." },
        { tag: "new", text: "Combat refait, raids avec boucliers et faiblesses, cartes de fin de jeu, sons et musiques." },
        { tag: "qol", text: "Nouvelle interface, tutoriels animés, Codex des passifs, vitesse x2/x3." },
      ],
    },
  ];

  return { VERSION, TAGS, LOG };
});
