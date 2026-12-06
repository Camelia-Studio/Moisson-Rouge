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
    constructor(key, name, monsters, grouping, area) {
        this.key = key;
        this.name = name;
        this.area = area;
        this.monsters = monsters;
        this.ids = monsters.map((monster) => monster.id);
        this.element = cloneTemplate('group-template');
        this.element.dataset.key = key;
        this.refs = refs(this.element, 'toggle', 'name', 'count', 'percent', 'stones', 'bar', 'fill', 'list');
        this.rows = monsters.map((monster) => new MonsterRow(monster, { showStep: grouping.showStep }));

        this.stones = new SoulStones(this.refs.stones, monsters.some((monster) => monster.img));
        grouping.renderName(this.refs.name, name);
        this.refs.list.append(...this.rows.map((row) => row.element));
    }
}

/** Vues « Zones » et « Étapes » : les monstres par blocs repliables. */
export class GroupedList {
    #store;
    #view;
    #grouping;
    /** @type {Map<string, Group>} */
    #groups = new Map();
    #regions = [];
    #empty;

    /**
     * @param {HTMLElement} root section des groupes, contenant le message `data-ref="empty"`
     * @param {'zone' | 'step'} view
     * @param {ReturnType<import('../model.js').groupMonsters>} groups
     */
    constructor(root, view, groups, store) {
        this.root = root;
        this.#store = store;
        this.#view = view;
        this.#grouping = GROUPINGS[view];

        this.#empty = refs(root, 'empty').empty;
        if (view === 'zone') {
            this.#addRegions(groups);
        } else {
            for (const [step, monsters] of groups) {
                const group = new Group(step, step, monsters, this.#grouping);
                this.#groups.set(step, group);
                this.#empty.before(group.element);
            }
        }

        bindRowActions(root, store);
        onAction(root, {
            collapse: (button) => store.toggleCollapsed(view, this.#groupOf(button).key),
            fill: (button) => this.#fill(this.#groupOf(button)),
        });
    }

    #addRegions(areas) {
        const occurrences = new Map();
        for (const zones of areas.values()) {
            for (const name of zones.keys()) occurrences.set(name, (occurrences.get(name) ?? 0) + 1);
        }

        for (const [area, zones] of areas) {
            const region = element('div', 'zone-region');
            const list = element('div', 'groups');
            region.append(element('h2', 'zone-region-title', area), list);
            for (const [name, monsters] of zones) {
                // Garder les clés historiques, en distinguant les sous-zones homonymes.
                const key = occurrences.get(name) === 1 ? name : JSON.stringify([area, name]);
                const group = new Group(key, name, monsters, this.#grouping, area);
                this.#groups.set(key, group);
                list.append(group.element);
            }
            this.#regions.push({ region, list });
            this.#empty.before(region);
        }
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
            const groupMatch = matches(group.name, groupQuery) || matches(group.area, groupQuery);

            let rowFound = false;
            for (const row of group.rows) {
                const match = matches(row.monster.name, query);
                rowFound ||= match;
                row.update(store.countOf(row.monster.id), simultaneous);
                row.element.hidden = !match;
            }

            group.element.hidden = !groupMatch || !rowFound || (hideCompleted && summary.complete);
            groupFound ||= !group.element.hidden;
            group.element.classList.toggle('is-complete', summary.complete);
            group.element.classList.toggle('is-collapsed', collapsed);
            group.refs.toggle.setAttribute('aria-expanded', String(!collapsed));
            group.refs.count.textContent = `${summary.owned}/${summary.total}`;
            group.refs.percent.textContent = `${summary.percent} %`;
            group.stones.update(soulStonesNeeded(group.monsters, progress, simultaneous));
            group.refs.bar.style.width = `${summary.percent}%`;
            group.refs.fill.textContent = summary.complete ? 'Tout décocher' : 'Tout cocher';
        }

        for (const { region, list } of this.#regions) {
            region.hidden = [...list.children].every((group) => group.hidden);
        }
        this.#empty.hidden = groupFound;
        this.#empty.textContent = this.#view === 'zone' ? 'Aucune zone à afficher.' : 'Aucune étape à afficher.';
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
