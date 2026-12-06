/**
 * État de l'application et sa persistance dans le navigateur.
 *
 * Le store est la seule source de vérité : les vues lisent ses accesseurs et
 * passent par ses méthodes pour tout changement. Chaque changement émet un
 * événement « change » auquel l'application s'abonne pour se redessiner.
 */

import { serializeSave } from './save.js';

/** Vues de la liste. Leur position est la valeur enregistrée sous `sorting`. */
export const VIEWS = ['name', 'zone', 'step', 'map'];

/**
 * Clés de stockage. Ce sont celles d'angular-locker (préfixe « locker. »,
 * valeurs en JSON), utilisé par la version AngularJS : les garder telles
 * quelles conserve la progression des joueurs sans migration.
 */
const KEYS = {
    progress: 'locker.save',
    simultaneous: 'locker.simultaneous',
    view: 'locker.sorting',
    // « display » était un abus de langage : ces cases ont toujours masqué.
    hideCompleted: {
        name: 'locker.displayOwnedMonsters',
        zone: 'locker.displayFinishedZones',
        step: 'locker.displayFinishedSteps',
        map: 'locker.displayOwnedOnMap',
    },
    collapsed: {
        zone: 'locker.collapsedZones',
        step: 'locker.collapsedSteps',
    },
};

const isCount = (value) => Number.isInteger(value) && value >= 0;

export class ProgressStore extends EventTarget {
    #storage;
    /** @type {Map<number, number>} id du monstre -> captures */
    #progress;
    #simultaneous;
    #view;
    /** @type {Record<string, boolean>} par vue */
    #hideCompleted;
    /** @type {Record<string, Set<string>>} clés de groupe repliées, par vue groupée */
    #collapsed;
    // Les recherches ne sont pas enregistrées : elles repartent vides à chaque visite.
    #query = '';
    #zoneQuery = '';

    /** @param {Storage} storage localStorage, ou un équivalent pour les tests. */
    constructor(storage = globalThis.localStorage) {
        super();
        this.#storage = storage;
        this.#load();
    }

    // ---------- Lecture ----------

    /** Progression complète. Ne pas la modifier : passer par les méthodes du store. */
    get progress() {
        return this.#progress;
    }

    countOf(id) {
        return this.#progress.get(id) ?? 0;
    }

    get simultaneous() {
        return this.#simultaneous;
    }

    get view() {
        return this.#view;
    }

    get query() {
        return this.#query;
    }

    get zoneQuery() {
        return this.#zoneQuery;
    }

    /** Sauvegarde texte à copier dans un autre navigateur. */
    get saveText() {
        return serializeSave(this.#progress);
    }

    /** Vrai si la vue masque les monstres possédés (A → Z) ou les groupes terminés. */
    hidesCompleted(view = this.#view) {
        return this.#hideCompleted[view];
    }

    /** Une recherche en cours déplie tout, pour montrer les résultats. */
    isCollapsed(view, key) {
        if (this.#query) return false;
        return this.#collapsed[view]?.has(String(key)) ?? false;
    }

    // ---------- Progression ----------

    increase(id) {
        this.setCount([id], this.countOf(id) + 1);
    }

    decrease(id) {
        this.setCount([id], Math.max(0, this.countOf(id) - 1));
    }

    /** Fixe les captures de plusieurs monstres d'un coup. */
    setCount(ids, count) {
        ids.forEach((id) => this.#progress.set(id, count));
        this.#saveProgress();
        this.#changed();
    }

    /** Remplace toute la progression (chargement d'une sauvegarde, import). */
    replaceProgress(progress, simultaneous = this.#simultaneous) {
        this.#progress = new Map(progress);
        this.#saveProgress();
        if (!this.setSimultaneous(simultaneous)) this.#changed();
    }

    /** @returns {boolean} faux si la valeur est refusée (pas un entier ≥ 1) ou inchangée. */
    setSimultaneous(value) {
        const number = Number(value);
        if (!Number.isInteger(number) || number < 1 || number === this.#simultaneous) return false;

        this.#simultaneous = number;
        this.#write(KEYS.simultaneous, number);
        this.#changed();
        return true;
    }

    // ---------- Préférences d'affichage ----------

    setView(view) {
        if (!VIEWS.includes(view) || view === this.#view) return;
        this.#view = view;
        this.#write(KEYS.view, VIEWS.indexOf(view));
        this.#changed();
    }

    setHidesCompleted(view, hide) {
        this.#hideCompleted[view] = Boolean(hide);
        this.#write(KEYS.hideCompleted[view], this.#hideCompleted[view]);
        this.#changed();
    }

    toggleCollapsed(view, key) {
        const collapsed = this.#collapsed[view];
        key = String(key);
        if (collapsed.has(key)) collapsed.delete(key);
        else collapsed.add(key);
        this.#saveCollapsed(view);
    }

    /** Replie (ou déplie, avec une liste vide) exactement les groupes donnés. */
    setCollapsed(view, keys) {
        this.#collapsed[view] = new Set(Array.from(keys, String));
        this.#saveCollapsed(view);
    }

    setQuery(query) {
        this.#query = String(query);
        this.#changed();
    }

    setZoneQuery(query) {
        this.#zoneQuery = String(query);
        this.#changed();
    }

    /** Efface toute la progression et les préférences. Le thème n'est pas touché. */
    reset() {
        const keys = [
            KEYS.progress,
            KEYS.simultaneous,
            KEYS.view,
            ...Object.values(KEYS.hideCompleted),
            ...Object.values(KEYS.collapsed),
        ];
        keys.forEach((key) => {
            try {
                this.#storage.removeItem(key);
            } catch {
                // Stockage indisponible : rien à effacer.
            }
        });
        this.#query = '';
        this.#zoneQuery = '';
        this.#load();
        this.#changed();
    }

    // ---------- Persistance ----------

    #load() {
        const saved = this.#read(KEYS.progress, []);
        const pairs = Array.isArray(saved) ? saved : [];
        this.#progress = new Map(
            pairs.filter((pair) => Array.isArray(pair) && Number.isInteger(pair[0]) && isCount(pair[1])),
        );

        const simultaneous = this.#read(KEYS.simultaneous, 1);
        this.#simultaneous = Number.isInteger(simultaneous) && simultaneous >= 1 ? simultaneous : 1;

        this.#view = VIEWS[this.#read(KEYS.view, 0)] ?? VIEWS[0];

        this.#hideCompleted = {};
        for (const [view, key] of Object.entries(KEYS.hideCompleted)) {
            this.#hideCompleted[view] = this.#read(key, view !== 'map') !== false;
        }

        this.#collapsed = {};
        for (const [view, key] of Object.entries(KEYS.collapsed)) {
            const keys = this.#read(key, []);
            this.#collapsed[view] = new Set(Array.isArray(keys) ? keys.map(String) : []);
        }
    }

    #saveProgress() {
        this.#write(KEYS.progress, [...this.#progress]);
    }

    #saveCollapsed(view) {
        this.#write(KEYS.collapsed[view], [...this.#collapsed[view]]);
        this.#changed();
    }

    #read(key, fallback) {
        try {
            const raw = this.#storage.getItem(key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    #write(key, value) {
        try {
            this.#storage.setItem(key, JSON.stringify(value));
        } catch {
            // Stockage plein ou désactivé (navigation privée) : l'outil reste utilisable
            // pour la session en cours, seule la persistance est perdue.
        }
    }

    #changed() {
        this.dispatchEvent(new Event('change'));
    }
}
