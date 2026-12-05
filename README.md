« *Mais où est donc ce satané Otomaï, toujours caché dans son arbre ? Et vais-je avoir toutes les captures requises afin de compléter mon étape de l'Eternelle Moisson ?* »

Si vous vous êtes déjà retrouvés dans cette situation, alors **Moisson Rouge** est faite pour vous.

Au-delà de vous aider à retrouver votre chemin jusque chez Otomaï (les potions et les montures autopilotées faisant déjà cela très bien), ce projet vous accompagnera si tout comme nous, vous avez une véritable mémoire de *Moisson Rouge*.

**MoissonRouge** est un fork du projet de **Mopolo**, nommé **EternelleMoisson**.

Le code original peut être retrouvé [ici](https://github.com/Mopolo/Eternelle-Moisson).

## Données

`monsters.json` est généré depuis l'[API DofusDB](https://api.dofusdb.fr) à partir de la quête « L'éternelle moisson » :

```bash
node scripts/import-dofusdb.mjs          # met à jour monsters.json
node scripts/import-dofusdb.mjs --check  # vérifie seulement qu'il est à jour
```

Le workflow `import-dofusdb` relance l'import chaque lundi (ou à la demande) et ouvre une pull request si les données ont changé. Les identifiants existants sont conservés pour ne pas casser les sauvegardes.