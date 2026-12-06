import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ProgressStore } from '../js/store.js';

/** Stockage en mémoire avec l'interface de localStorage. */
class MemoryStorage {
    #data;
    constructor(entries = {}) {
        this.#data = new Map(Object.entries(entries));
    }
    getItem(key) {
        return this.#data.has(key) ? this.#data.get(key) : null;
    }
    setItem(key, value) {
        this.#data.set(key, String(value));
    }
    removeItem(key) {
        this.#data.delete(key);
    }
    get keys() {
        return [...this.#data.keys()];
    }
}

/** Compte les événements « change » émis par le store. */
function watch(store) {
    const counter = { changes: 0 };
    store.addEventListener('change', () => counter.changes++);
    return counter;
}

describe('ProgressStore : reprise des données angular-locker', () => {
    it('relit les clés de la version AngularJS', () => {
        const store = new ProgressStore(new MemoryStorage({
            'locker.save': '[[478,1],[251,2]]',
            'locker.simultaneous': '2',
            'locker.sorting': '1',
            'locker.displayOwnedMonsters': 'false',
            'locker.collapsedZones': '["Plaine"]',
            'locker.collapsedSteps': '["3"]',
        }));

        assert.equal(store.countOf(478), 1);
        assert.equal(store.countOf(251), 2);
        assert.equal(store.simultaneous, 2);
        assert.equal(store.view, 'zone');
        assert.equal(store.hidesCompleted('name'), false);
        assert.equal(store.hidesCompleted('zone'), true);
        assert.ok(store.isCollapsed('zone', 'Plaine'));
        assert.ok(store.isCollapsed('step', 3));
        assert.equal(store.saveText, '478,1,251,2');
    });

    it('a des valeurs par défaut sans données', () => {
        const store = new ProgressStore(new MemoryStorage());
        assert.equal(store.simultaneous, 1);
        assert.equal(store.view, 'name');
        assert.equal(store.hidesCompleted('step'), true);
        assert.equal(store.saveText, '');
    });

    it('ignore les données corrompues', () => {
        const store = new ProgressStore(new MemoryStorage({
            'locker.save': '[[1,2],["x",1],[3,-1],"nimp"]',
            'locker.simultaneous': '0',
            'locker.sorting': '9',
            'locker.collapsedZones': '{pas du json',
        }));
        assert.deepEqual([...store.progress], [[1, 2]]);
        assert.equal(store.simultaneous, 1);
        assert.equal(store.view, 'name');
        assert.ok(!store.isCollapsed('zone', 'Plaine'));
    });

    it('fonctionne même si le stockage est indisponible', () => {
        const broken = {
            getItem() { throw new Error('refusé'); },
            setItem() { throw new Error('refusé'); },
            removeItem() { throw new Error('refusé'); },
        };
        const store = new ProgressStore(broken);
        store.increase(1);
        assert.equal(store.countOf(1), 1);
        store.reset();
        assert.equal(store.countOf(1), 0);
    });
});

describe('ProgressStore : progression', () => {
    it('enregistre chaque capture au format angular-locker', () => {
        const storage = new MemoryStorage();
        const store = new ProgressStore(storage);
        const counter = watch(store);

        store.increase(5);
        store.increase(5);
        store.decrease(7);

        assert.equal(store.countOf(5), 2);
        assert.equal(store.countOf(7), 0);
        assert.equal(storage.getItem('locker.save'), '[[5,2],[7,0]]');
        assert.equal(counter.changes, 3);
    });

    it('fixe plusieurs monstres d\'un coup', () => {
        const store = new ProgressStore(new MemoryStorage());
        store.setCount([1, 2, 3], 2);
        assert.equal(store.saveText, '1,2,2,2,3,2');
    });

    it('remplace la progression et le nombre de quêtes en un seul changement', () => {
        const store = new ProgressStore(new MemoryStorage({ 'locker.save': '[[1,1]]' }));
        const counter = watch(store);

        store.replaceProgress(new Map([[2, 3]]), 3);

        assert.equal(store.countOf(1), 0);
        assert.equal(store.countOf(2), 3);
        assert.equal(store.simultaneous, 3);
        assert.equal(counter.changes, 1);
    });

    it('refuse un nombre de quêtes simultanées invalide', () => {
        const store = new ProgressStore(new MemoryStorage());
        assert.equal(store.setSimultaneous('abc'), false);
        assert.equal(store.setSimultaneous(0), false);
        assert.equal(store.setSimultaneous(1.5), false);
        assert.equal(store.setSimultaneous('3'), true);
        assert.equal(store.simultaneous, 3);
    });
});

describe('ProgressStore : affichage', () => {
    it('mémorise la vue sous son ancien numéro', () => {
        const storage = new MemoryStorage();
        const store = new ProgressStore(storage);
        store.setView('step');
        assert.equal(storage.getItem('locker.sorting'), '2');
        store.setView('inconnue');
        assert.equal(store.view, 'step');
    });

    it('mémorise la carte et son filtre après les trois vues historiques', () => {
        const storage = new MemoryStorage();
        const store = new ProgressStore(storage);
        assert.equal(store.hidesCompleted('map'), false);
        store.setView('map');
        store.setHidesCompleted('map', true);
        assert.equal(storage.getItem('locker.sorting'), '3');
        assert.equal(new ProgressStore(storage).hidesCompleted('map'), true);
        assert.equal(new ProgressStore(storage).view, 'map');
        store.reset();
        assert.equal(store.hidesCompleted('map'), false);
    });

    it('replie et déplie les groupes, sauf pendant une recherche', () => {
        const store = new ProgressStore(new MemoryStorage());
        store.toggleCollapsed('zone', 'Plaine');
        assert.ok(store.isCollapsed('zone', 'Plaine'));

        store.setQuery('arak');
        assert.ok(!store.isCollapsed('zone', 'Plaine'));
        store.setQuery('');

        store.setCollapsed('step', [1, 2]);
        assert.ok(store.isCollapsed('step', '2'));
        store.setCollapsed('step', []);
        assert.ok(!store.isCollapsed('step', '2'));
    });

    it('la remise à zéro efface les données de l\'outil mais pas le thème', () => {
        const storage = new MemoryStorage({ 'mr-theme': '"dark"' });
        const store = new ProgressStore(storage);
        store.increase(1);
        store.setSimultaneous(4);
        store.setQuery('x');

        store.reset();

        assert.deepEqual(storage.keys, ['mr-theme']);
        assert.equal(store.countOf(1), 0);
        assert.equal(store.simultaneous, 1);
        assert.equal(store.query, '');
    });
});
