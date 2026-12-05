import { groupMonsters, sortByName } from './model.js';
import { GroupedList } from './views/grouped-list.js';
import { MonsterList } from './views/monster-list.js';
import { SaveDialog } from './views/save-dialog.js';
import { Summary } from './views/summary.js';
import { Toolbar } from './views/toolbar.js';

/**
 * Assemble les vues autour du store et les redessine à chaque changement.
 *
 * Les lignes de monstres sont créées une seule fois au démarrage ; une mise à
 * jour ne fait que changer textes, classes et attributs `hidden`. Seule la vue
 * affichée est mise à jour, les autres le sont quand on y revient.
 */
export class App {
    #store;
    #views;
    #panels;

    /**
     * @param {Document} doc
     * @param {object[]} monsters monstres suivis, dans l'ordre de monsters.json (voir trackedMonsters)
     * @param {import('./store.js').ProgressStore} store
     */
    constructor(doc, monsters, store) {
        this.#store = store;
        const section = (view) => doc.querySelector(`[data-view="${view}"]`);
        const steps = groupMonsters(monsters, 'step');

        this.#views = {
            name: new MonsterList(section('name'), sortByName(monsters), store),
            zone: new GroupedList(section('zone'), 'zone', groupMonsters(monsters, 'zone'), store),
            step: new GroupedList(section('step'), 'step', steps, store),
        };

        this.#panels = [
            // L'en-tête et les statistiques sont deux sections du contenu principal.
            new Summary(doc.getElementById('contenu'), monsters, steps, store),
            new Toolbar(doc.querySelector('[data-component="toolbar"]'), store, (collapse) => this.#collapseAll(collapse)),
            new SaveDialog(doc.getElementById('saveModal'), monsters, store),
        ];

        store.addEventListener('change', () => this.update());
        this.update();
    }

    update() {
        this.#panels.forEach((panel) => panel.update());

        for (const [name, view] of Object.entries(this.#views)) {
            view.root.hidden = name !== this.#store.view;
        }
        this.#views[this.#store.view].update();
    }

    #collapseAll(collapse) {
        const view = this.#views[this.#store.view];
        if (!(view instanceof GroupedList)) return;
        this.#store.setCollapsed(this.#store.view, collapse ? view.keys : []);
    }
}
