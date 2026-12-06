import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
    groupMonsters,
    matches,
    monsterStatus,
    normalize,
    sortByName,
    soulStoneFor,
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

    it('regroupe les sous-zones par zone principale sans fusionner les homonymes', () => {
        const zones = groupMonsters([
            { id: 1, areas: { Bonta: ['Plaine', 'Forêt'], Amakna: ['Plaine'] } },
            { id: 2, areas: { Bonta: ['Plaine'] } },
        ], 'zone');
        assert.deepEqual([...zones.keys()], ['Amakna', 'Bonta']);
        assert.deepEqual([...zones.get('Bonta').keys()], ['Forêt', 'Plaine']);
        assert.deepEqual(zones.get('Bonta').get('Plaine').map((m) => m.id), [1, 2]);
        assert.deepEqual(zones.get('Amakna').get('Plaine').map((m) => m.id), [1]);
    });

    it('conserve les sous-zones d’un ancien catalogue même sans zone principale', () => {
        const zones = groupMonsters(tracked, 'zone').get('Zone principale inconnue');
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
        { id: 3, name: 'C', level: 50 },
        { id: 4, name: 'D' },
    ];
    const summary = (result) => ({
        ...result,
        stones: result.stones.map(({ stone, count }) => [stone.id, count]),
    });

    it('choisit la plus petite pierre assez puissante', () => {
        assert.equal(soulStoneFor(50).id, 'petite');
        assert.equal(soulStoneFor(51).id, 'moyenne');
        assert.equal(soulStoneFor(190).id, 'enorme');
        assert.equal(soulStoneFor(200).id, 'gigantesque');
        assert.equal(soulStoneFor(undefined), null);
    });

    it('compte une pierre par capture manquante, rangées de la plus faible à la plus forte', () => {
        const progress = new Map([[1, 1], [2, 1]]);
        assert.deepEqual(summary(soulStonesNeeded(leveled, progress, 2)), {
            total: 6,
            stones: [['petite', 3], ['grande', 1]],
            unknown: 2,
        });
    });

    it('ne demande rien quand tout est capturé', () => {
        const progress = new Map([[1, 1], [2, 3], [3, 1], [4, 1]]);
        assert.deepEqual(summary(soulStonesNeeded(leveled, progress, 1)), { total: 0, stones: [], unknown: 0 });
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
            if (monster.zones?.length) {
                const locations = Object.entries(monster.areas);
                assert.ok(locations.every(([area, zones]) => area && zones.length), `zone principale invalide : ${monster.name}`);
                assert.deepEqual(new Set(locations.flatMap(([, zones]) => zones)), new Set(monster.zones), monster.name);
            }
        }
    });
});
