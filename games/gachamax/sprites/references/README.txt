RÉFÉRENCES DE STYLE — GACHA MAX

Ces images servent de modèle pour tous les nouveaux personnages (à donner à
PixelLab avec « garde la référence »). Elles ne sont pas toutes affichées
telles quelles dans le jeu.

1) PORTRAITS (grande illustration, affichée en plein écran au tirage)
   - ../portrait-liriel.png  (Liriel, Légendaire, Sage)          124 x 192
   - ../portrait-isolde.png  (Isolde, Légendaire, Valkyrie)      256 x 256
   Style à garder :
   - pixel art détaillé, contour sombre, ombrage doux en plusieurs tons
   - personnage en buste ou en pied, de 3/4, regard vers le joueur
   - décor de fond peint qui raconte le perso (donjon/torches, tempête de neige)
   - une couleur de magie qui brille (vert-turquoise) + reflets dorés ou glacés
   - format : portrait vertical 128 x 192, ou carré 256 x 256
   Dans roster.js : portrait: "portrait-<nom>.png"

2) CHIBI (petit perso hors combat, sur le téléphone)
   - chibi-liriel-planche.png : planche 4 x 4 de 64 x 64 (poses et émotions)
   - ../liriel.png : la 1re case, utilisée comme image du perso dans le jeu
   Style à garder :
   - grosse tête (environ la moitié de la hauteur), corps court
   - mêmes couleurs et mêmes accessoires que le portrait du perso
   - fond transparent, case de 64 x 64, perso centré avec de la marge en haut
   Dans roster.js : art: "<nom>.png"

FAIT (27 nov.) avec PixelLab
   - isolde.png (chibi 64 x 64) + chibi-isolde-planche.png (16 variantes)
   - animations de combat : liriel-sheet.png + liriel.json, isolde-sheet.png + isolde.json
     (repos, sort, dégâts, mort ; perso tourné vers la gauche ; 64 x 64)

AJOUTÉ (28 nov.) avec PixelLab
   - 25 chibis 64 x 64 : chibi-g313/314, g409-g415, g451-g460, g501, g503, g601, g602, g701, g801
     (deux planches 3 x 3 générées + les 7 chibis de chibis-en-reserve.png).
     Tous les persos du gacha ont maintenant une image.
