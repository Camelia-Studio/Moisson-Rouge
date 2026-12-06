« *Mais où est donc ce satané Otomaï, toujours caché dans son arbre ? Et vais-je avoir toutes les captures requises afin de compléter mon étape de l'Eternelle Moisson ?* »

Si vous vous êtes déjà retrouvés dans cette situation, alors **Moisson Rouge** est faite pour vous.

Au-delà de vous aider à retrouver votre chemin jusque chez Otomaï (les potions et les montures autopilotées faisant déjà cela très bien), ce projet vous accompagnera si tout comme nous, vous avez une véritable mémoire de *Moisson Rouge*.

**MoissonRouge** est un fork du projet de **Mopolo**, nommé **EternelleMoisson**.

Le code original peut être retrouvé [ici](https://github.com/Mopolo/Eternelle-Moisson).

## Développement

Le site est en HTML, CSS et JavaScript natif (modules ES), sans framework ni dépendance : les fichiers du dépôt sont servis tels quels. Seules les polices (DM Sans, Fraunces) ne sont pas versionnées : elles sont téléchargées depuis Google Fonts puis servies par le site.

```bash
npm run fonts                 # une fois : télécharge les polices dans fonts/
python3 -m http.server 8765   # puis http://localhost:8765 (les modules ES ne marchent pas en file://)
npm test                      # tests, avec le lanceur intégré à Node (22 ou plus)
npm run build                 # site prêt pour le FTP dans dist/moisson-rouge/, polices comprises
```

## Mise en ligne

- **À chaque push sur `master`**, le workflow `moisson` construit le site (`npm run build`) et l'envoie sur le FTP.
- **Pour une version**, pousser un tag `X.Y.Z` (ou `vX.Y.Z`) depuis `master`. Le workflow `release` crée la release avec les notes tirées des commits ([Conventional Commits](https://www.conventionalcommits.org/fr/)), lance les tests, puis attache `moisson-rouge-X.Y.Z.zip` : le dossier `moisson-rouge/` prêt à déposer sur le FTP, polices comprises.

```bash
git tag 1.0.0 && git push origin 1.0.0
```

### Organisation

```
index.html               structure de la page, gabarits <template> et fenêtres <dialog>
css/style.css            polices, styles et thèmes clair/sombre
js/main.js               point d'entrée : charge monsters.json et démarre l'application
js/app.js                assemble les vues autour du store et les redessine à chaque changement
js/store.js              état (progression, préférences) et sa persistance dans localStorage
js/model.js              calculs purs : regroupements, progression, recherche
js/save.js               formats d'échange purs : sauvegarde texte, export Metamob
js/dom.js                utilitaires DOM partagés par les vues
js/dialogs.js            ouverture et fermeture des fenêtres
js/theme.js              bascule du thème
js/views/                une classe par zone de l'écran (liste A → Z, zones/étapes, en-tête, barre d'outils, sauvegarde)
scripts/fonts.mjs        téléchargement des polices (fichiers non versionnés)
scripts/build.mjs        construction du site à envoyer : fichiers servis + polices
tests/                   tests de model.js, save.js, store.js et du téléchargement des polices
```

Quelques règles pour garder le code simple :

- **Le store est la seule source de vérité.** Les vues ne modifient rien elles-mêmes : elles appellent ses méthodes, et il émet un événement `change` auquel `App` répond en redessinant.
- **Les calculs restent purs** dans `model.js` et `save.js`, sans DOM ni état, pour être testés directement.
- **Les vues créent leurs éléments une fois**, puis ne changent que textes, classes et attributs `hidden`. Le texte des données passe toujours par `textContent`, jamais `innerHTML`.
- **Le HTML désigne au code les éléments utiles** par `data-ref` (et `data-action` pour les boutons) ; les classes restent réservées au style.
- **Les clés `locker.*` de localStorage ne doivent pas changer** : ce sont celles de l'ancienne version AngularJS, qui portent la progression des joueurs. Le format de la sauvegarde texte (`id,captures,id,captures…`) non plus.

## Données

La CI extrait le catalogue `monsters.json`, les portraits et les icônes de pierres d’âme du client Dofus Unity d’Ankama avec [PyDofus3](https://github.com/PyDofus/pydofus3). Le premier import est livré dans sa propre pull request. En attendant sa fusion, le catalogue existant s’affiche avec les noms des monstres et des pierres d’âme. Après la fusion, le site sert les images depuis le dépôt et les met en cache pour le mode hors ligne. Les données et illustrations du jeu appartiennent à Ankama.

L’import suit les objectifs « rapporter une âme » de la quête « L’Éternelle Moisson ». Il utilise les identifiants du client (`monsterId`) et préserve les identifiants de sauvegarde (`id`). Le niveau maximal de chaque monstre sert à calculer la taille des pierres d’âme nécessaires.

En local, installez la CLI avec `uv` et Python 3.14, puis indiquez le dossier d’installation de Dofus ouvert depuis l’Ankama Launcher. Ce dossier contient `Dofus_Data` ou, sur macOS, `DofusContent` et `Dofus.app`.

```bash
uv tool install --python 3.14 'git+https://github.com/PyDofus/pydofus3.git@1cfce8ab9073d9ab7c16be714a0f26062678b931'
npm run import -- "/chemin/vers/Dofus-dofus3"
npm run import:check -- "/chemin/vers/Dofus-dofus3"
```

`DOFUS_PATH` peut aussi fournir le chemin du client. L’import extrait les images manquantes. `import:check` vérifie le catalogue et la présence des images sans écrire dans le dépôt.

Le [workflow Gitea `import-dofus`](.gitea/workflows/import-dofus.yml) exécute l’import et les tests chaque lundi à 4 h UTC ou à la demande. Il télécharge les fichiers requis du client Linux depuis le CDN d’Ankama avec `cytrus-v6`. Sur `master`, il ouvre une pull request brouillon ou met sa branche à jour si le catalogue ou les images ont changé.

### Carte des archimonstres

L’onglet **Carte** affiche les sous-zones de chasse et partage la progression des captures avec les listes. Les tuiles WebP de 512 px sont dérivées des fonds du client à l’échelle 1. Le navigateur demande le niveau de détail adapté au zoom et à l’écran pour le cadre visible. Le mode hors ligne retrouve les fonds et les tuiles déjà chargés.

Pour régénérer `map.json` et `img/map/`, utilisez le dossier `Dofus_Data/StreamingAssets/Content` extrait avec PyDofus3 comme dans le PoC. L’export doit contenir les tables `WorldMaps`, `Areas`, `SuperAreas`, `SubAreas` et `Monsters`, le dictionnaire `I18n/i18n.json` et les JPEG numérotés de `Picto/Worldmaps/worldmaps/<id>/1/` issus du bundle `worldmap_assets_.bundle`.

```bash
python3 -m pip install Pillow # dans un environnement virtuel
python3 scripts/import-map.py /chemin/vers/export/Dofus_Data/StreamingAssets/Content
```
