import { refs } from '../dom.js';
import { matches } from '../model.js';
import { MonsterRow, bindRowActions } from './monster-row.js';

/** Vue « A → Z » : tous les monstres dans une seule liste. */
export class MonsterList {
    #store;
    #rows;
    #refs;

    /**
     * @param {HTMLElement} root section portant `data-ref="list"` et `data-ref="empty"`
     * @param {object[]} monsters déjà triés par nom
     */
    constructor(root, monsters, store) {
        this.root = root;
        this.#store = store;
        this.#refs = refs(root, 'list', 'empty');
        this.#rows = monsters.map((monster) => new MonsterRow(monster, { showStep: true }));
        this.#refs.list.append(...this.#rows.map((row) => row.element));
        bindRowActions(root, store);
    }

    update() {
        const { query, simultaneous } = this.#store;
        const hideOwned = this.#store.hidesCompleted('name');
        let found = 0;

        for (const row of this.#rows) {
            const count = this.#store.countOf(row.monster.id);
            const match = matches(row.monster.name, query);
            if (match) found++;

            row.update(count, simultaneous);
            row.element.hidden = !match || (hideOwned && count >= simultaneous);
        }

        this.#refs.empty.hidden = found > 0;
        this.#refs.empty.textContent = `Aucun monstre ne correspond à « ${query} ».`;
    }
}
