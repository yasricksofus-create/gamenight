# Journal des erreurs — Game Night / Gacha MAX

Chaque erreur signalée ou trouvée est notée ici : ce qu'on voyait, pourquoi ça arrivait, comment c'est réparé, et **la règle qui évite que ça recommence**.
À relire avant de toucher au code, et à compléter à chaque nouveau bug.

---

## Liste de vérification avant chaque envoi

1. `node test-gachamax.js`, `node test-games.js` et `node test-engine.js` (+ `node test-salon.js` si on touche au Salon ou à `engine/music.js`) : la dernière ligne ne doit **pas** contenir « ÉCHEC ».
2. Une donnée ajoutée côté serveur (dans la sauvegarde) doit aussi arriver au téléphone : vérifier `unitSources()` et `view()` dans `games/gachamax/lib/save.js`.
3. Si on change une mise en page « de prototype » (fichier JSON de l'arbre, liste de nœuds…), vérifier que **rien n'a disparu** par rapport à l'ancienne version (noms, styles, nœuds spéciaux).
4. Les scripts de test qui prennent des captures d'écran les enregistrent dans le dossier de travail, **jamais** à la racine du dépôt.
5. Regarder l'écran pour de vrai (téléphone **et** TV) après un changement visuel : un test qui passe ne veut pas dire que c'est lisible.
6. Ajouter une ligne dans les Nouveautés du jeu (`games/gachamax/data/changelog.js`) pour tout changement visible par les joueurs.

---

## Erreurs corrigées

### 1. Le point de départ choisi dans l'arbre ne s'affichait pas (v0.45)
- **Ce qu'on voyait** : après « Commencer mon arbre ici », l'arbre revenait au départ de la classe.
- **Cause** : le serveur enregistrait bien `treeStart`, mais `unitSources()` ne le recopiait pas dans les données envoyées au téléphone.
- **Correction** : `treeStart` ajouté dans `unitSources()` (héros créés et gacha). Test « tree start » ajouté.
- **Règle** : tout nouveau champ d'un héros doit être recopié dans `unitSources()`. Écrire un test qui lit `SV.view()` (ce que voit le téléphone), pas seulement la sauvegarde.

### 2. Le mage élémentaire ne pouvait pas monter ses compétences de feu (v0.45)
- **Ce qu'on voyait** : aucun nœud de style Feu atteignable près du départ des mages (le premier était à 23 points).
- **Cause** : en passant à l'arbre v3 (mise en page venue du prototype), 3 styles de dégâts ont disparu : **Infusion de feu**, **Arme ensorcelée** (mages) et **Flamme purifiante** (soigneurs).
- **Correction** : ils sont replacés automatiquement sur un nœud d'attribut, à 4–6 points du départ de leur secteur (`STYLE_HOME` dans `lib/tree.js`). Test « every damage style exists » ajouté.
- **Règle** : quand on remplace une mise en page, comparer la liste des noms avant/après.

### 3. L'Ascendance « n'apparaissait pas » (v0.45)
- **Ce qu'on voyait** : impossible de trouver l'Ascendance.
- **Cause** : elle était cachée tout en bas de l'onglet Arbre, dans un menu replié.
- **Correction** : un onglet « Ascend. » dans la fiche du héros, avec un **!** quand il y a quelque chose à faire.
- **Règle** : une fonction importante ne se cache pas dans un menu replié.

### 4. Les nœuds d'arme bloquaient le labyrinthe (arbre v3)
- **Ce qu'on voyait** : certaines classes ne pouvaient pas atteindre des zones entières de l'arbre.
- **Cause** : un nœud réservé à une autre arme faisait mur sur le seul passage.
- **Correction** : boucle qui « ouvre » ces nœuds à toutes les armes quand ils coupent le chemin (`lib/tree.js`). Test : chaque classe atteint tous ses nœuds depuis chaque départ.
- **Règle** : après tout changement de l'arbre, relancer le test d'accessibilité.

### 5. Le PvP à niveaux égalisés jouait tout seul (arène v2)
- **Ce qu'on voyait** : en duel, les joueurs ne pouvaient pas choisir leurs actions.
- **Cause** : `R.equalized()` recrée les unités et perdait le champ `owner` (à qui est l'unité).
- **Correction** : `owner` et `auto` remis après l'égalisation (`games/gachamax-arene/server.js`).
- **Règle** : une fonction qui recopie des unités doit garder **tous** les champs, ou on les remet juste après.

### 6. Boutons qui se chevauchaient pendant le combat de l'arène
- **Cause** : le bouton flottant Gacha MAX et le bouton Feedback recouvraient la barre d'actions.
- **Correction** : ils sont cachés pendant le combat.
- **Règle** : tester l'écran en paysage sur téléphone avec tous les boutons de la plateforme.

### 7. L'animation spéciale d'Ophélia couvrait toute la page
- **Cause** : l'animation était posée sur toute la fenêtre.
- **Correction** : `GMFX.cutin` s'ajoute dans la zone de combat (`position:absolute`).
- **Règle** : les effets visuels restent dans leur zone de jeu.

### 8. La fenêtre « Nouveautés » était trop étroite et peu lisible
- **Cause** : la fenêtre est posée hors du jeu, donc sans les couleurs du jeu (les variables CSS sont définies sur `.gm`).
- **Correction** : largeur et couleurs écrites directement.
- **Règle** : une fenêtre ajoutée à `document.body` ne reçoit pas les styles de `.gm`.

### 9. Cartes de boss illisibles sur la TV
- **Cause** : le style « bouton pixel » violet clair était utilisé pour de grandes cartes de texte.
- **Correction** : classe `arn-bossc`, fond sombre, contour doré pour le boss choisi.
- **Règle** : les gros blocs de texte n'utilisent pas le style des petits boutons.

### 10. Captures d'écran de test envoyées sur le site
- **Cause** : un script de test enregistrait ses images dans le dossier courant (la racine du dépôt).
- **Correction** : fichiers supprimés, `/*.png` ajouté au `.gitignore`.
- **Règle** : voir la liste de vérification, point 4.

### 11. Les tests affichaient « OK » même quand un test échouait
- **Cause** : le résumé de `test-gachamax.js` ne comptait que les réussites.
- **Correction** : il affiche maintenant « N ÉCHEC(S) » avec leurs noms.
- **Règle** : lire la **dernière ligne** des tests, pas seulement le nombre.

### 12. Pièges de style trouvés pendant la refonte pixel (v0.47)
- **Nom de classe déjà pris** : dans la maquette, une vignette « sélectionnée » avec la classe `sel` prenait le style des menus déroulants (`.sel`), et elle s'affichait vide.
- **Police forcée partout** : `.gm *` impose la police pixel avec `!important`. Pour mettre un texte en police lisible, il faut une règle plus précise, par exemple `.gm .ma-classe{font-family:… !important}`.
- **Règle** : préfixer les nouvelles classes (`gm-…`), vérifier avec `grep` qu'elles n'existent pas déjà, et regarder l'écran (capture) après chaque changement de style.

### 13. Encore des noms déjà pris (v0.48)
- `gm-up` était la petite flèche « mieux » : les cartes d'amélioration de la Mine devenaient invisibles. Renommées `gm-mup`.
- `gm-ore` était une particule animée de la Mine : les icônes de minerai sautaient hors de leur case. Renommées `gm-oreic`.
- `gm-tag` était l'étiquette des scènes (« Forge au repos ») : renommée `gm-itag` pour les étiquettes d'objets.
- `data-aslot` servait déjà à équiper les armures sur la fiche héros : le choix de pièce de la Forge utilise `data-fslot`.
- **Règle** : avant d'inventer une classe ou un `data-…`, lancer `grep -n "nom" games/gachamax/client/side.js`. Si ça existe déjà, choisir un autre nom.

### 14. Build Foudre impossible pour les mages (v0.48)
- **Ce qu'on voyait** : la famille « Chaîne / éclairs » (rebonds) ne servait à rien sans attaque de Foudre.
- **Cause** : les mages n'avaient aucun style Foudre, et les styles de l'arbre v3 étaient éparpillés (Pointes de foudre à 25 points des archers).
- **Correction** : nouveau style « Infusion de foudre », et chaque secteur a ses styles placés près de son départ (`STYLE_HOME` dans `lib/tree.js`). Deux copies d'un même style comptent une seule fois. Test ajouté : chaque classe a un style Foudre à 10 points ou moins.
- **Règle** : une famille qui dépend d'un élément doit avoir une source de cet élément accessible à toutes les classes.

### 15. Des nœuds déjà pris changeaient de nature (v0.45 → v0.48)
- **Ce qu'on voyait** : des nœuds d'attribut déjà pris par des joueurs (ex. +PV) devenaient des styles. Le joueur perdait la stat choisie, et son élément pouvait changer sans qu'il le sache.
- **Cause** : pour placer les styles, je transformais des nœuds existants au lieu d'en ajouter.
- **Correction (v0.49)** : les 20 nœuds sont redevenus des attributs, et les styles sont de **nouveaux** nœuds (`xs-…`) accrochés à côté. La sauvegarde v4 donne le nouveau nœud à ceux qui avaient pris l'ancien pour son style. J'ai vérifié sur les vraies sauvegardes qu'aucun nœud n'est retiré.
- **Règle (demandée par Diddy)** : l'arbre est en **ajout seulement**. Le test « tree APPEND ONLY » compare l'arbre à `tests/tree-snapshot.json` et échoue si un nœud est changé ou retiré. Après avoir AJOUTÉ des nœuds : `node tools/tree-snapshot.js`.
- **Comment vérifier les joueurs** : la base Neon garde 6 h d'historique. Une branche créée à une heure passée permet de comparer les arbres avant et après.

### 16. Erreurs plus anciennes (novembre)
- La Glace ne faisait pas vraiment rater les ennemis.
- Les textes des éléments étaient faux.
- On pouvait lancer une carte sans équipe.
- Il n'y avait pas de butin pendant les longues absences.
- Le test du gardien échouait parfois au hasard (corrigé avec un dé fixe).
- **Règle** : un test qui dépend du hasard utilise un dé fixe (`R.rng(graine)`).

### 17. L'écran host « assis » à la table (v0.50)
- **Nouveau moteur** : `host:sit` crée une place (`hostSeat`) liée à la connexion de l'écran host, pour les jeux qui ont `hostSeat: true` dans `meta.js`. Le jeu lui parle avec `toPlayer` (ça arrive sur l'écran host) et ses actions arrivent avec `actor.isHost = true` **et** `actor.seatId`.
- **Piège** : un jeu qui fait `if (actor.isHost) { … return; }` avale les actions de joueur de l'host. L'Arène trie par type d'action (`HOST_TYPES`).
- **Piège** : exclure (✕) la place de l'host ne doit pas envoyer « tu as été exclu » à l'écran host (c'est sa propre connexion).
- **Règle** : un nouveau jeu qui veut l'host joueur met `hostSeat: true` et vérifie ces deux points.

### 18. Test du donjon qui échoue parfois
- `dungeon: the ultimate replays the fight…` a échoué une fois sur plusieurs lancements, puis est passé : il dépend du hasard de `SV.advance`.
- **À faire** : lui donner un dé fixe (règle du point 16).

### 19. Niveaux 101 à 150 : points d'arbre, pas points de stats (v0.52)
- **Ce qu'on voyait** : au-dessus du niveau 100, chaque niveau donnait un point de **stat**, et l'arbre s'arrêtait à 100 points.
- **Cause** : j'avais mal compris la demande. Diddy voulait des points d'**arbre** jusqu'à 150.
- **Correction** : `POINT_CAP = 150` dans `lib/tree.js`, `statPoints()` renvoie 0. Les anciens points de stats sont effacés au chargement et deviennent des points d'arbre libres. Vérifié dans la base : seuls 2 héros dépassaient 100 (compte Wiip0Wiip), sans point de stat placé, donc personne n'a rien perdu.
- **Règle** : quand une règle de progression est ambiguë (« des points » : stats ou arbre ?), poser la question avant de coder.

### 20. Le titre du Salon recouvrait le surtitre (Salon, déc. 2026)
- **Ce qu'on voyait** : le surligneur jaune du mot « SALON » cachait « GAME NIGHT · HORS JEU ».
- **Cause** : `line-height:1` + `padding` sur `.z-word` : le fond jaune déborde au-dessus des lettres.
- **Correction** : plus de marge au-dessus du titre (`.s-head .z-title{margin-top:16px}`).
- **Règle** : un mot surligné dans un gros titre a besoin d'air au-dessus ; vérifier sur la capture.

### 23. Bouton « ▶ Regarder » illisible dans le thème Noël (Salon, thèmes)
- **Ce qu'on voyait** : bouton allumé (lecture bloquée) en or avec un texte crème : contraste 1,65.
- **Cause** : le bouton principal prend la couleur « texte sur rouge » du thème (crème en Noël), mais allumé il passe sur le surligneur (or).
- **Correction** : `.s-play.z-hl` force le texte en encre.
- **Règle** : toute couleur de fond qui change avec l'état doit fixer AUSSI la couleur du texte ; le test passe chaque thème au contraste.

### 22. Le nouveau nom d'une playlist s'effaçait (Salon, playlists)
- **Ce qu'on voyait** : en mode « Modifier », taper un nom puis retirer ou déplacer un élément remettait l'ancien nom.
- **Cause** : la liste est redessinée à chaque changement, et le champ du nom était redessiné avec le nom enregistré.
- **Correction** : `renderListHead()` reprend ce qui est en train d'être tapé.
- **Règle** : un champ de texte dans un bloc redessiné doit garder sa valeur (même règle que `kktPatch` dans Kietkoutsa).

### 21. Test navigateur de Kietkoutsa qui échoue parfois
- `test-kietkoutsa-browser.js` s'arrête parfois sur `TimeoutError: page.waitForFunction: Timeout 4000ms` dans le scénario 3 (mode playlist), à l'attente « Son 2 » après que tout le monde a passé (ligne ~463). Déjà le cas avant le Salon (vérifié sur la version d'origine) ; ça dépend de la vitesse de la machine.
- **À faire** : trouver l'attente concernée et lui donner plus de temps ou une condition plus sûre.

---

## À surveiller (pas une erreur de code, mais un problème de rythme)

### Monter au niveau 100 était très long → corrigé en v0.46
- **Correction** : courbe d'XP passée de `25 × niveau^1,8` à `25 × niveau^1,6`. Même simulation : niveau 100 en **~3 jours** de jeu continu (au lieu de ~8). Il faut environ deux fois plus de temps si on ouvre le jeu une fois par jour.
- **Règle** : après tout changement d'XP, de monstres ou de récompenses, relancer la simulation et noter le résultat ici.

### Combats perdus au temps → simulation v0.50
`node tools/gachamax-fight-sim.js mage,epeiste,soigneur 5` : % de combats perdus au temps, étage par étage (héros sans forge : c'est le pire cas).
- Gardiens : sans équipement, ils sont presque tous perdus **au temps** (30 tours) à partir de l'étage 30. Les vrais joueurs (forge, gacha) passent l'étage 100 : ce n'est pas un mur pour eux.
- Les joueurs bloqués au gardien 10 jouent avec **1 ou 2 héros** (souvent créés et pas promus, donc bloqués au niveau 20). Correction v0.50 : PV du gardien −35 % avec 1 héros, −15 % avec 2.
- PvP 1 contre 1 (3 héros chacun, niveau 40) : **2,6 tours** en moyenne avant, **5,6** avec PV x2,5.

### Combats ralentis (v0.51)
- Les étapes de combat durent `PACE` = 2,2 fois plus longtemps, et chaque coup d'un même tour (rebonds, zone) attend `HIT_GAP` = 260 ms de plus.
- **Piège évité** : le temps d'un combat = la vitesse de progression. Chaque combat garde donc aussi sa durée « ancienne » (`base`) et le temps d'**absence** avance avec elle (`fight(..., away)`). Simulation : niveau 100 en ~2,5 j (avant : ~2,3 j, le hasard compte).
- Jeu ouvert : ×1 = 2,2 fois plus lent qu'avant (on gagne moins en regardant), ×2 ≈ l'ancienne vitesse, ×4 et ×6 plus vite.
- **Règle** : si on change la durée des combats, garder la progression d'absence identique et relancer `tools/gachamax-xp-sim.js`.

Mesures **avant** la correction (v0.45) :
Mesuré avec une simulation (`node tools/gachamax-xp-sim.js mage`) : un héros créé seul, jeu ouvert en continu.

| Niveau | Temps de jeu (en continu) |
|---|---|
| 20 | ~2 h |
| 40 | ~8 h |
| 60 | ~1 jour |
| 75 | ~3 jours |
| 95 | ~7 jours |
| 100 | ~8 jours |

- XP demandée par niveau : `25 × niveau^1,8` (`xpToNext` dans `lib/rules.js`). Du 1 au 100 : **3,5 millions** d'XP, dont 2,7 millions entre 60 et 100.
- L'XP d'un monstre dépend de l'étage. Si l'équipe bloque sur un gardien (ex. étage 40), elle gagne toujours la même petite XP, et les niveaux 75→100 deviennent très lents.
- L'absence est comptée **12 h au maximum** : un joueur qui ouvre le jeu une fois par jour met environ deux fois plus de temps.
- Un héros créé **non promu** reste bloqué au niveau 20 : toute son XP est perdue jusqu'à la promotion.
