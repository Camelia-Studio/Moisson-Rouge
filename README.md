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

`monsters.json` est généré depuis l'[API DofusDB](https://api.dofusdb.fr) à partir de la quête « L'éternelle moisson ». Chaque monstre y porte son image (servie par DofusDB) et son niveau maximal, qui sert à répartir par pierre d'âme (petite 50, moyenne 100, grande 150, énorme 190, gigantesque 1000) les captures restantes de chaque étape et zone :

```bash
node scripts/import-dofusdb.mjs          # met à jour monsters.json
node scripts/import-dofusdb.mjs --check  # vérifie seulement qu'il est à jour
```

Le workflow `import-dofusdb` relance l'import chaque lundi (ou à la demande) et ouvre une pull request si les données ont changé. Les identifiants existants sont conservés pour ne pas casser les sauvegardes.