import { cloneTemplate, element, onAction, refs } from '../dom.js';
import { matches, soulStonesNeeded, summarize } from '../model.js';
import { MonsterRow, bindRowActions } from './monster-row.js';

/** « 12 pierres d'âme · niveau 120 min. », masqué quand le groupe est terminé. */
function renderStones(target, { count, level }) {
    target.hidden = count === 0;
    if (!count) return;
    const stones = `${count} pierre${count > 1 ? 's' : ''} d'âme`;
    target.replaceChildren(
        element('b', '', stones),
        level === null ? '' : ` · niveau ${level} min.`,
    );
}

/**
 * Comment présenter chaque regroupement. Ajouter une vue groupée revient à
 * ajouter une entrée ici et une section dans la page.
 */
export const GROUPINGS = {
    zone: {
        showStep: true,
        searchable: true,
        renderName: (target, key) => target.replaceChildren(key),
    },
    step: {
        showStep: false,
        searchable: false,
        renderName: (target, key) =>
            target.replaceChildren(element('span', 'step-num', key), ` Étape ${key}`),
    },
};

/** Un bloc repliable : en-tête avec progression, puis les lignes de ses monstres. */
class Group {
    constructor(key, monsters, grouping) {
        this.key = key;
        this.monsters = monsters;
        this.ids = monsters.map((monster) => monster.id);
        this.element = cloneTemplate('group-template');
        this.element.dataset.key = key;
        this.refs = refs(this.element, 'toggle', 'name', 'count', 'percent', 'stones', 'bar', 'fill', 'list');
        this.rows = monsters.map((monster) => new MonsterRow(monster, { showStep: grouping.showStep }));

        grouping.renderName(this.refs.name, key);
        this.refs.list.append(...this.rows.map((row) => row.element));
    }
}

/** Vues « Zones » et « Étapes » : les monstres par blocs repliables. */
export class GroupedList {
    #store;
    #view;
    #grouping;
    /** @type {Map<string, Group>} */
    #groups;
    #empty;

    /**
     * @param {HTMLElement} root section des groupes, contenant le message `data-ref="empty"`
     * @param {'zone' | 'step'} view
     * @param {Map<string, object[]>} groups monstres par clé de groupe (voir groupMonsters)
     */
    constructor(root, view, groups, store) {
        this.root = root;
        this.#store = store;
        this.#view = view;
        this.#grouping = GROUPINGS[view];

        this.#empty = refs(root, 'empty').empty;
        this.#groups = new Map([...groups].map(([key, monsters]) => [key, new Group(key, monsters, this.#grouping)]));
        this.#empty.before(...[...this.#groups.values()].map((group) => group.element));

        bindRowActions(root, store);
        onAction(root, {
            collapse: (button) => store.toggleCollapsed(view, this.#groupOf(button).key),
            fill: (button) => this.#fill(this.#groupOf(button)),
        });
    }

    /** Clés de tous les groupes, pour « Tout replier ». */
    get keys() {
        return [...this.#groups.keys()];
    }

    update() {
        const store = this.#store;
        const { query, simultaneous, progress } = store;
        const groupQuery = this.#grouping.searchable ? store.zoneQuery : '';
        const hideCompleted = store.hidesCompleted(this.#view);
        let groupFound = false;

        for (const group of this.#groups.values()) {
            const summary = summarize(group.monsters, progress, simultaneous);
            const collapsed = store.isCollapsed(this.#view, group.key);
            const groupMatch = matches(group.key, groupQuery);
            groupFound ||= groupMatch;

            let rowFound = false;
            for (const row of group.rows) {
                const match = matches(row.monster.name, query);
                rowFound ||= match;
                row.update(store.countOf(row.monster.id), simultaneous);
                row.element.hidden = !match;
            }

            group.element.hidden = !groupMatch || !rowFound || (hideCompleted && summary.complete);
            group.element.classList.toggle('is-complete', summary.complete);
            group.element.classList.toggle('is-collapsed', collapsed);
            group.refs.toggle.setAttribute('aria-expanded', String(!collapsed));
            group.refs.count.textContent = `${summary.owned}/${summary.total}`;
            group.refs.percent.textContent = `${summary.percent} %`;
            renderStones(group.refs.stones, soulStonesNeeded(group.monsters, progress, simultaneous));
            group.refs.bar.style.width = `${summary.percent}%`;
            group.refs.fill.textContent = summary.complete ? 'Tout décocher' : 'Tout cocher';
        }

        this.#empty.hidden = groupFound;
        this.#empty.textContent = `Aucune zone ne correspond à « ${groupQuery} ».`;
    }

    /** « Tout cocher » remplit le groupe ; s'il l'est déjà, « Tout décocher » le vide. */
    #fill(group) {
        const { simultaneous, progress } = this.#store;
        const complete = summarize(group.monsters, progress, simultaneous).complete;
        this.#store.setCount(group.ids, complete ? 0 : simultaneous);
    }

    #groupOf(button) {
        return this.#groups.get(button.closest('[data-key]').dataset.key);
    }
}
