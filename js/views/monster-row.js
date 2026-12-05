import { cloneTemplate, element, onAction, refs } from '../dom.js';
import { monsterStatus } from '../model.js';

const TYPES = {
    boss: { label: 'Gardien de donjon', icon: '#i-crown' },
    archi: { label: 'Archimonstre', icon: '#i-flame' },
};

const STATUS_CLASSES = ['is-complete', 'is-partial', 'is-none'];

/** Ligne d'un monstre, avec ses boutons +/−. Créée une fois, puis mise à jour sur place. */
export class MonsterRow {
    #refs;

    /**
     * @param {object} monster
     * @param {{ showStep: boolean }} options afficher la puce « Étape n » (inutile dans la vue Étapes)
     */
    constructor(monster, { showStep }) {
        this.monster = monster;
        this.element = cloneTemplate('monster-row-template');
        this.element.dataset.id = monster.id;
        this.#refs = refs(this.element, 'decrease', 'increase', 'count', 'target', 'typeDot', 'typeIcon', 'name', 'tags');

        const type = TYPES[monster.type];
        const { decrease, increase, typeDot, typeIcon, name, tags } = this.#refs;

        decrease.setAttribute('aria-label', `Retirer une capture de ${monster.name}`);
        increase.setAttribute('aria-label', `Ajouter une capture de ${monster.name}`);
        typeDot.classList.add(`type-dot--${monster.type}`);
        typeDot.title = type.label;
        typeIcon.setAttribute('href', type.icon);
        name.textContent = monster.name;

        if (monster.img) {
            const image = element('img', 'row-img');
            Object.assign(image, { src: monster.img, alt: '', width: 40, height: 40, loading: 'lazy', decoding: 'async' });
            // Image indisponible (hors ligne, DofusDB injoignable) : on la retire plutôt que d'afficher un cadre cassé.
            image.addEventListener('error', () => image.remove(), { once: true });
            name.before(image);
        }

        if (showStep) tags.append(element('span', 'chip chip--step', `Étape ${monster.step}`));
        if (monster.type === 'boss') tags.append(element('span', 'chip chip--boss', 'Gardien'));
        (monster.zones ?? []).forEach((zone) => tags.append(element('span', 'chip', zone)));
    }

    update(count, simultaneous) {
        this.element.classList.remove(...STATUS_CLASSES);
        this.element.classList.add(`is-${monsterStatus(count, simultaneous)}`);
        this.#refs.count.textContent = count;
        this.#refs.target.textContent = `/${simultaneous}`;
        this.#refs.decrease.disabled = count === 0;
    }
}

/** Branche les boutons +/− de toutes les lignes contenues dans `root` sur le store. */
export function bindRowActions(root, store) {
    const idOf = (button) => Number(button.closest('[data-id]').dataset.id);
    onAction(root, {
        increase: (button) => store.increase(idOf(button)),
        decrease: (button) => store.decrease(idOf(button)),
    });
}
