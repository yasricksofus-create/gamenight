# Game Night : notes pour Claude

## Carte du code (Graphify)
Le projet est gros (moteur + 6 jeux + studio). Avant une recherche large dans le code, construire puis interroger la carte :

```bash
uv tool install graphifyy            # une fois par session (le paquet a deux « y »)
graphify update .                    # construit graphify-out/ (code seulement, aucun coût, ~20 s)
graphify query "arbre d'éveil maîtrises" --budget 1500
graphify explain "finishEncounter()" # une fonction et ses voisins
graphify affected "normalize()"      # ce qui casse si on change cette fonction
graphify path "ultimate()" "makeReport()"
```

`.graphifyignore` exclut les fichiers minifiés (tone.js, pixelfx.bundle.js). `graphify-out/` n'est pas versionné.
Après une grosse modification, relancer `graphify update .` pour garder la carte à jour.

## Règles du projet
- **Arbre de Gacha MAX : ajout seulement.** Ne jamais modifier ni retirer un nœud existant (les joueurs l'ont pris). Ajouter de nouveaux nœuds, puis `node tools/tree-snapshot.js`. Le test « tree APPEND ONLY » le vérifie.
- **Lire `ERREURS.md` avant de modifier le code** : erreurs déjà rencontrées, leurs causes et la liste de vérification avant chaque envoi. Y ajouter chaque nouveau bug corrigé.
- Moteur générique (server.js, engine/, public/js/) séparé des jeux (games/<jeu>/). Un jeu = server.js avec handle() + écrans client avec render().
- Tests : `node test-gachamax.js`, `node test-games.js`, `node test-engine.js` avant chaque envoi.
- Gacha MAX : `games/gachamax/lib/rules.js` est partagé serveur + téléphone. Effets : lib/fx.js (maison) et lib/pfx.js + lib/pixelfx.bundle.js (pixelfx, MIT, voir pixelfx.LICENSE.txt).
