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

À FAIRE
   - Isolde n'a pas encore de chibi : en attendant, le jeu affiche le sprite de
     sa classe de base (soigneur). Faire isolde.png (64 x 64) à partir de son
     portrait et de la planche chibi de Liriel, puis mettre art: "isolde.png".
