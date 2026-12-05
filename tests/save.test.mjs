import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    SaveError,
    metamobQuestLabel,
    parseMetamobExport,
    parseSave,
    progressFromMetamob,
    serializeMetamob,
    serializeSave,
} from '../js/save.js';

describe('export Metamob', () => {
    it('écrit une ligne NOM,QUANTITÉ par monstre, sans en-tête', () => {
        const monsters = [
            { id: 1, name: 'Bouftou Royal' },
            { id: 2, name: 'Arakne' },
            { id: 3, name: 'Nom, bizarre' },
        ];
        const progress = new Map([[1, 2], [3, 1]]);
        assert.equal(serializeMetamob(monsters, progress), 'Bouftou Royal,2\nArakne,0\nNom, bizarre;1');
    });
});

describe('sauvegarde texte', () => {
    it('produit le même format que la version AngularJS', () => {
        assert.equal(serializeSave(new Map([[251, 2], [182, 0], [478, 1]])), '251,2,478,1');
    });

    it('relit une sauvegarde produite par serializeSave', () => {
        const progress = new Map([[251, 2], [478, 1]]);
        assert.deepEqual(parseSave(serializeSave(progress)), progress);
    });

    it('tolère les espaces et retours à la ligne', () => {
        assert.deepEqual(parseSave(' 251, 2,\n478,1 '), new Map([[251, 2], [478, 1]]));
    });

    it('refuse une sauvegarde vide ou illisible', () => {
        assert.throws(() => parseSave(''), SaveError);
        assert.throws(() => parseSave('bonjour'), SaveError);
    });
});

describe('import Metamob', () => {
    const quest = {
        server: 'Draconiros',
        character_name: 'Perso',
        current_step: 2,
        parallel_quests: 2,
        quest_type: { slug: 'ocre' },
        monsters: [
            { name: { fr: 'Écureuil', en: 'Squirrel' }, quantity: 1 },
            { name: { fr: 'Arakne' }, quantity: '3' },
        ],
    };
    const monsters = [
        { id: 1, name: 'Ecureuil', step: 2 },
        { id: 2, name: 'Bouftou Royal', step: 1 },
        { id: 3, name: 'Arakne', step: 3 },
        { id: 4, name: 'Inconnu', step: 3 },
    ];

    it('ne garde que les quêtes du Dofus Ocre', () => {
        const json = JSON.stringify({ quests: [quest, { ...quest, quest_type: { slug: 'autre' } }] });
        assert.equal(parseMetamobExport(json).length, 1);
    });

    it('signale un fichier invalide ou sans quête Ocre', () => {
        assert.throws(() => parseMetamobExport('pas du json'), SaveError);
        assert.throws(() => parseMetamobExport('{"quests": []}'), SaveError);
        assert.throws(() => parseMetamobExport('null'), SaveError);
    });

    it('rapproche les noms et complète les étapes déjà validées', () => {
        const result = progressFromMetamob(quest, monsters);

        assert.deepEqual(result.progress, new Map([[1, 1], [2, 2], [3, 3], [4, 0]]));
        assert.equal(result.simultaneous, 2);
        assert.equal(result.matched, 2);
        assert.equal(result.currentStep, 2);
    });

    it('décrit la quête', () => {
        assert.equal(metamobQuestLabel(quest), 'Draconiros · Perso — étape 2, 2 quêtes');
    });
});
