import { groupMonsters, sortByName } from './model.js';
import { GroupedList } from './views/grouped-list.js';
import { HuntMap } from './views/hunt-map.js';
import { MonsterList } from './views/monster-list.js';
import { SaveDialog } from './views/save-dialog.js';
import { Summary } from './views/summary.js';
import { Toolbar } from './views/toolbar.js';

/**
 * Assemble les vues autour du store et les redessine à chaque changement.
 *
 * Chaque vue de la liste est construite la première fois qu'elle s'affiche :
 * les trois réunies font plus de 20 000 éléments, inutile de les créer toutes
 * au chargement. Une fois construite, une vue garde ses lignes ; une mise à jour
 * ne change que textes, classes et attributs `hidden`. Seule la vue affichée est
 * mise à jour, les autres le sont quand on y revient.
 */
export class App {
    #store;
    /** @type {Record<string, HTMLElement>} section de chaque vue */
    #sections = {};
    /** @type {Record<string, () => MonsterList | GroupedList | HuntMap>} */
    #factories;
    /** @type {Record<string, MonsterList | GroupedList | HuntMap>} vues déjà construites */
    #views = {};
    #panels;

    /**
     * @param {Document} doc
     * @param {object[]} monsters monstres suivis, dans l'ordre de monsters.json (voir trackedMonsters)
     * @param {import('./store.js').ProgressStore} store
     */
    constructor(doc, monsters, store) {
        this.#store = store;
        const steps = groupMonsters(monsters, 'step');

        for (const view of ['name', 'zone', 'step', 'map']) {
            this.#sections[view] = doc.querySelector(`[data-view="${view}"]`);
        }
        this.#factories = {
            name: () => new MonsterList(this.#sections.name, sortByName(monsters), store),
            zone: () => new GroupedList(this.#sections.zone, 'zone', groupMonsters(monsters, 'zone'), store),
            step: () => new GroupedList(this.#sections.step, 'step', steps, store),
            map: () => new HuntMap(this.#sections.map, monsters, store),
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

        const current = this.#store.view;
        for (const [name, section] of Object.entries(this.#sections)) {
            section.hidden = name !== current;
        }
        this.#view(current).update();
    }

    /** La vue demandée, construite au premier appel. */
    #view(name) {
        this.#views[name] ??= this.#factories[name]();
        return this.#views[name];
    }

    #collapseAll(collapse) {
        const view = this.#view(this.#store.view);
        if (!(view instanceof GroupedList)) return;
        this.#store.setCollapsed(this.#store.view, collapse ? view.keys : []);
    }
}
