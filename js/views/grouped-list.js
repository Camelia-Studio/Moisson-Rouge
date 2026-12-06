import { cloneTemplate, element, onAction, refs } from '../dom.js';
import { SOUL_STONES, matches, soulStonesNeeded, summarize } from '../model.js';
import { MonsterRow, bindRowActions } from './monster-row.js';

/**
 * Ligne « Pierres d'âme pour cette liste » d'un groupe : une pastille par type de pierre,
 * créée une fois puis mise à jour. Les pierres inutiles
 * sont masquées, et la ligne entière quand le groupe est terminé.
 */
class SoulStones {
    #root;
    #items;
    #unknown;

    constructor(root, showIcons) {
        this.#root = root;
        this.#items = new Map(SOUL_STONES.map((stone) => {
            // Focusable pour que l'infobulle s'ouvre aussi au clavier et au toucher.
            const item = element('span', 'stone');
            item.tabIndex = 0;
            const label = showIcons ? element('img', 'stone-icon') : element('span', '', `${stone.name} ×`);
            if (showIcons) Object.assign(label, { src: stone.icon, alt: stone.name, width: 20, height: 20, loading: 'lazy', decoding: 'async' });
            const count = element('span', 'stone-count');
            const tooltip = element('span', 'stone-tip', `${stone.name} · niveau ${stone.power} max.`);
            tooltip.setAttribute('aria-hidden', 'true');
            item.append(label, count, tooltip);
            return [stone, { item, count }];
        }));
        this.#unknown = element('span', 'stone stone--unknown');
        this.#unknown.title = 'Monstres dont le niveau est inconnu';
        root.replaceChildren(
            element('span', 'stones-label', "Pierres d'âme pour cette liste"),
            ...[...this.#items.values()].map(({ item }) => item),
            this.#unknown,
        );
    }

    update({ total, stones, unknown }) {
        this.#root.hidden = total === 0;
        const counts = new Map(stones.map(({ stone, count }) => [stone, count]));
        for (const [stone, { item, count }] of this.#items) {
            item.hidden = !counts.has(stone);
            count.textContent = counts.get(stone) ?? '';
        }
        this.#unknown.hidden = unknown === 0;
        this.#unknown.textContent = `${unknown} de niveau inconnu`;
    }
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

        this.stones = new SoulStones(this.refs.stones, monsters.some((monster) => monster.img));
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
            group.stones.update(soulStonesNeeded(group.monsters, progress, simultaneous));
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
