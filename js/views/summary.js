import { element, refs, setFraction } from '../dom.js';
import { SOUL_STONES, soulStonesNeeded, summarize, summarizeSteps } from '../model.js';

const stoneNumber = new Intl.NumberFormat('fr-FR');

/** En-tête : nombre de chasses simultanées, anneau de progression et statistiques. */
export class Summary {
    #store;
    #refs;
    #monsters;
    #steps;
    #byType;
    #stoneCounts;

    /**
     * @param {HTMLElement} root
     * @param {object[]} monsters
     * @param {Map<string, object[]>} steps monstres par étape
     */
    constructor(root, monsters, steps, store) {
        this.#store = store;
        this.#monsters = monsters;
        this.#steps = steps;
        this.#byType = {
            boss: monsters.filter((monster) => monster.type === 'boss'),
            archi: monsters.filter((monster) => monster.type === 'archi'),
        };
        this.#refs = refs(
            root,
            'huntsInput', 'huntsLess', 'huntsMore',
            'ring', 'ringValue', 'ringSub',
            'bossValue', 'bossBar', 'archiValue', 'archiBar', 'stepsValue', 'stepsBar',
            'stoneSummary', 'stoneBands', 'stoneTotal', 'stoneUnknown',
        );

        const hasStoneIcons = monsters.some((monster) => monster.img);
        this.#stoneCounts = new Map(SOUL_STONES.map((stone, index) => {
            const item = element('li', 'stone-band');
            const count = element('strong');
            const name = element('span', 'stone-band-label', stone.name.replace(" pierre d'âme", ''));
            const min = (SOUL_STONES[index - 1]?.power ?? 0) + 1;
            const range = index === SOUL_STONES.length - 1 ? `${min} et +` : `${min} à ${stone.power}`;
            const level = element('span', 'stone-band-level', `Niv. ${range}`);
            if (hasStoneIcons) {
                const icon = element('img', 'stone-icon');
                Object.assign(icon, { src: stone.icon, alt: '', width: 20, height: 20 });
                item.append(icon);
            }
            item.append(count, name, level);
            this.#refs.stoneBands.append(item);
            return [stone, count];
        }));

        const { huntsInput, huntsLess, huntsMore } = this.#refs;
        huntsLess.addEventListener('click', () => store.setSimultaneous(store.simultaneous - 1));
        huntsMore.addEventListener('click', () => store.setSimultaneous(store.simultaneous + 1));
        // Valeur prise en compte dès la frappe si elle est valide ; sinon remise en place en quittant le champ.
        huntsInput.addEventListener('input', () => store.setSimultaneous(huntsInput.value));
        huntsInput.addEventListener('change', () => {
            huntsInput.value = store.simultaneous;
        });
    }

    update() {
        const { progress, simultaneous } = this.#store;
        const r = this.#refs;

        // Ne pas réécrire le champ pendant la frappe (ex. « 1 » effacé pour taper « 12 »).
        if (Number(r.huntsInput.value) !== simultaneous && document.activeElement !== r.huntsInput) {
            r.huntsInput.value = simultaneous;
        }
        r.huntsLess.disabled = simultaneous <= 1;

        const total = summarize(this.#monsters, progress, simultaneous);
        r.ring.style.setProperty('--p', total.percent);
        r.ring.setAttribute('aria-label', `Progression totale : ${total.percent} %`);
        r.ringValue.replaceChildren(String(total.percent), element('small', '', '%'));
        r.ringSub.textContent = `${total.owned} / ${total.total}`;

        for (const type of ['boss', 'archi']) {
            const summary = summarize(this.#byType[type], progress, simultaneous);
            setFraction(r[`${type}Value`], summary.owned, summary.total);
            r[`${type}Bar`].style.width = `${summary.percent}%`;
        }

        const steps = summarizeSteps(this.#steps, progress, simultaneous);
        setFraction(r.stepsValue, steps.completed, steps.total);
        r.stepsBar.style.width = `${steps.percent}%`;

        const { total: missing, stones, unknown } = soulStonesNeeded(this.#monsters, progress, simultaneous);
        const counts = new Map(stones.map(({ stone, count }) => [stone, count]));
        for (const [stone, count] of this.#stoneCounts) {
            count.textContent = stoneNumber.format(counts.get(stone) ?? 0);
        }
        const stoneTotal = `${stoneNumber.format(missing - unknown)} au total`;
        if (r.stoneTotal.textContent !== stoneTotal) r.stoneTotal.textContent = stoneTotal;
        r.stoneUnknown.hidden = unknown === 0;
        r.stoneUnknown.textContent = `${stoneNumber.format(unknown)} à déterminer (niveau inconnu)`;
        r.stoneSummary.hidden = false;
    }
}
