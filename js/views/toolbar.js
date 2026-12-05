import { onAction, refs } from '../dom.js';

/**
 * Barre d'outils : choix de la vue, recherches, filtre « masquer » et repli.
 * Les éléments propres à certaines vues portent `data-only-views="zone step"`.
 */
export class Toolbar {
    #store;
    #root;
    #refs;
    #tabs;
    #hideSwitches;

    /**
     * @param {HTMLElement} root
     * @param {(collapse: boolean) => void} onCollapseAll « Tout replier » / « Tout déplier » sur la vue en cours
     */
    constructor(root, store, onCollapseAll) {
        this.#store = store;
        this.#root = root;
        this.#refs = refs(root, 'query', 'zoneQuery');
        this.#tabs = [...root.querySelectorAll('[data-view-tab]')];
        this.#hideSwitches = [...root.querySelectorAll('[data-hide-completed]')];

        const { query, zoneQuery } = this.#refs;
        query.addEventListener('input', () => store.setQuery(query.value));
        zoneQuery.addEventListener('input', () => store.setZoneQuery(zoneQuery.value));

        this.#hideSwitches.forEach((input) =>
            input.addEventListener('change', () => store.setHidesCompleted(input.dataset.hideCompleted, input.checked)),
        );

        onAction(root, {
            view: (button) => store.setView(button.dataset.viewTab),
            collapseAll: () => onCollapseAll(true),
            expandAll: () => onCollapseAll(false),
        });
    }

    update() {
        const store = this.#store;

        for (const tab of this.#tabs) {
            const active = tab.dataset.viewTab === store.view;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', String(active));
        }

        for (const item of this.#root.querySelectorAll('[data-only-views]')) {
            item.hidden = !item.dataset.onlyViews.split(' ').includes(store.view);
        }

        for (const input of this.#hideSwitches) {
            input.checked = store.hidesCompleted(input.dataset.hideCompleted);
        }

        // Après une remise à zéro, les recherches sont vidées par le store.
        if (this.#refs.query.value !== store.query) this.#refs.query.value = store.query;
        if (this.#refs.zoneQuery.value !== store.zoneQuery) this.#refs.zoneQuery.value = store.zoneQuery;
    }
}
