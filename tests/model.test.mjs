import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
    groupMonsters,
    matches,
    monsterStatus,
    normalize,
    sortByName,
    soulStonesNeeded,
    summarize,
    summarizeSteps,
    trackedMonsters,
} from '../js/model.js';

const monsters = [
    { id: 1, name: 'Écureuil', step: 2, type: 'archi', zones: ['Forêt', 'Plaine'] },
    { id: 2, name: 'Bouftou Royal', step: 1, type: 'boss' },
    { id: 3, name: 'Arakne', step: 1, type: 'archi', zones: ['Plaine'] },
    { id: 4, name: 'Pnj', step: 1, type: 'npc' },
];

describe('normalize / matches', () => {
    it('ignore la casse et les accents', () => {
        assert.equal(normalize('Écureuil Énervé'), 'ecureuil enerve');
        assert.ok(matches('Écureuil', 'ECUR'));
        assert.ok(!matches('Écureuil', 'bouftou'));
    });

    it('une recherche vide correspond à tout', () => {
        assert.ok(matches('Arakne', ''));
        assert.ok(matches('Arakne', undefined));
    });
});

describe('trackedMonsters / sortByName', () => {
    it('ne garde que les gardiens et archimonstres, dans l\'ordre du fichier', () => {
        assert.deepEqual(trackedMonsters(monsters).map((m) => m.id), [1, 2, 3]);
    });

    it('trie par nom en français sans modifier la liste d\'origine', () => {
        const tracked = trackedMonsters(monsters);
        assert.deepEqual(sortByName(tracked).map((m) => m.id), [3, 2, 1]);
        assert.deepEqual(tracked.map((m) => m.id), [1, 2, 3]);
    });
});

describe('groupMonsters', () => {
    const tracked = trackedMonsters(monsters);

    it('regroupe par zone dans l\'ordre d\'apparition, un monstre pouvant être dans plusieurs zones', () => {
        const zones = groupMonsters(tracked, 'zone');
        assert.deepEqual([...zones.keys()], ['Forêt', 'Plaine']);
        assert.deepEqual(zones.get('Plaine').map((m) => m.id), [1, 3]);
    });

    it('regroupe par étape dans l\'ordre numérique, avec des clés texte', () => {
        const steps = groupMonsters([...tracked, { id: 9, name: 'X', step: 10, type: 'boss' }], 'step');
        assert.deepEqual([...steps.keys()], ['1', '2', '10']);
    });

    it('refuse un regroupement inconnu', () => {
        assert.throws(() => groupMonsters(tracked, 'type'));
    });
});

describe('monsterStatus', () => {
    it('dépend du nombre de quêtes simultanées', () => {
        assert.equal(monsterStatus(0, 2), 'none');
        assert.equal(monsterStatus(1, 2), 'partial');
        assert.equal(monsterStatus(2, 2), 'complete');
        assert.equal(monsterStatus(5, 2), 'complete');
    });
});

describe('summarize', () => {
    const tracked = trackedMonsters(monsters);

    it('plafonne les captures de chaque monstre', () => {
        const progress = new Map([[1, 5], [2, 1]]);
        assert.deepEqual(summarize(tracked, progress, 2), { owned: 3, total: 6, percent: 50, complete: false });
    });

    it('arrondit le pourcentage au supérieur', () => {
        assert.equal(summarize(tracked, new Map([[1, 1]]), 1).percent, 34);
    });

    it('est complet quand chaque monstre a toutes ses captures', () => {
        const progress = new Map([[1, 2], [2, 2], [3, 3]]);
        assert.ok(summarize(tracked, progress, 2).complete);
    });

    it('un ensemble vide n\'est ni complet ni divisé par zéro', () => {
        assert.deepEqual(summarize([], new Map(), 1), { owned: 0, total: 0, percent: 0, complete: false });
    });
});

describe('soulStonesNeeded', () => {
    const leveled = [
        { id: 1, name: 'A', level: 40 },
        { id: 2, name: 'B', level: 120 },
        { id: 3, name: 'C' },
    ];

    it('compte une pierre par capture manquante, au niveau du plus fort restant', () => {
        const progress = new Map([[1, 1], [2, 2]]);
        assert.deepEqual(soulStonesNeeded(leveled, progress, 2), { count: 3, level: 40 });
    });

    it('ne demande rien quand tout est capturé', () => {
        const progress = new Map([[1, 1], [2, 3], [3, 1]]);
        assert.deepEqual(soulStonesNeeded(leveled, progress, 1), { count: 0, level: null });
    });

    it('n\'invente pas de niveau quand il est inconnu', () => {
        assert.deepEqual(soulStonesNeeded([leveled[2]], new Map(), 1), { count: 1, level: null });
    });
});

describe('summarizeSteps', () => {
    it('compte les étapes terminées', () => {
        const steps = groupMonsters(trackedMonsters(monsters), 'step');
        const progress = new Map([[2, 1], [3, 1]]);
        assert.deepEqual(summarizeSteps(steps, progress, 1), { completed: 1, total: 2, percent: 50 });
    });
});

describe('monsters.json', () => {
    it('a des identifiants uniques et des données exploitables', async () => {
        const data = JSON.parse(await readFile(new URL('../monsters.json', import.meta.url), 'utf8'));
        const tracked = trackedMonsters(data);

        assert.ok(tracked.length > 0);
        assert.equal(new Set(data.map((m) => m.id)).size, data.length, 'identifiants en double');
        for (const monster of tracked) {
            assert.ok(Number.isInteger(monster.step) && monster.step > 0, `étape invalide : ${monster.name}`);
        }
    });
});
