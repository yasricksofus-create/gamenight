SPRITES DE GACHA MAX (à faire par toi)

Mets ici les images PNG (fond transparent). Tant qu'une image manque, le jeu
affiche un carré de la couleur de la classe avec ses initiales.

1) Héros créés par les joueurs : un sprite par CLASSE DE BASE
   class-epeiste.png, class-lancier.png, class-hachier.png, class-mage.png,
   class-soigneur.png, class-chaman.png, class-archer.png, class-voleur.png,
   class-cavalier.png, class-pegase.png, class-wyverne.png, class-armure.png
   (les classes promues utilisent pour l'instant le sprite de leur classe de base)

2) Personnages du gacha : nom de fichier libre, à indiquer dans
   games/gachamax/data/roster.js  ->  art: "mon-perso.png"

3) Boss des raids : nom libre, à indiquer dans
   games/gachamax/data/bosses.js  ->  art: "golem.png"

Taille conseillée : carré (ex. 48x48 ou 64x64), personnage tourné vers la GAUCHE.
Le jeu les agrandit sans flou (pixel art net).

ANIMATIONS (facultatif)
Une image fixe peut être animée : mets à côté un fichier .json du même nom
(ex. class-soigneur.png + class-soigneur.json) qui décrit une feuille de sprites.
Exemple complet : class-soigneur.json.
  - "image" : la feuille (une ligne par animation, images de gauche à droite)
  - "cell"  : taille d'une image (ex. 48x48)
  - "anims" : idle (en boucle), attack ou cast, hurt, death ("hold": true = reste au sol)
              -> chaque animation : "row" (numéro de ligne, 0 = la première) et
                 "durations" (durée de chaque image en millisecondes)
  - "mini"  : petite version hors combat (téléphone), même format, facultatif
Sur la TV, les héros sont retournés pour regarder le boss (dessine-les vers la GAUCHE).
Taille d'affichage : 96 px sur la TV (x2 pour du 48), 48 px sur le téléphone (x2 pour du 24).

Le dossier lpc/ contient une version LPC de la soigneuse (non utilisée par le jeu),
avec ses crédits obligatoires (CREDITS-LPC.txt et CREDITS.md à la racine).
