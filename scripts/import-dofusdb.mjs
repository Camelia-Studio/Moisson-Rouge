#!/usr/bin/env node
// Régénère monsters.json à partir de l'API DofusDB.
//
// Source de vérité : la quête « L'éternelle moisson » (étapes et objectifs
// « rapporter une âme »), complétée par les fiches monstres et sous-zones.
//
// Les identifiants locaux existants sont conservés (ils servent de clé aux
// sauvegardes des joueurs) : un monstre déjà connu est retrouvé par son
// identifiant DofusDB, ou à défaut par son nom.
//
// Usage : node scripts/import-dofusdb.mjs [--check]
//   --check  n'écrit rien, sort en erreur si monsters.json n'est pas à jour.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API = process.env.DOFUSDB_API || 'https://api.dofusdb.fr';
const QUEST_ID = 439; // L'éternelle moisson
const OBJECTIVE_BRING_SOUL = 12;
const PAGE_SIZE = 50; // limite maximale de l'API
const OUTPUT = fileURLToPath(new URL('../monsters.json', import.meta.url));
const CHECK = process.argv.includes('--check');

async function get(path, params = []) {
    const url = new URL(path, API);
    for (const [key, value] of params) url.searchParams.append(key, value);

    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url, { headers: { Accept: 'application/json' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } catch (error) {
            if (attempt >= 3) throw new Error(`${url} : ${error.message}`);
            await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        }
    }
}

// Récupère des entités par lots d'identifiants (l'API plafonne à 50 résultats).
async function getByIds(path, ids, fields) {
    const result = new Map();
    const unique = [...new Set(ids)];

    for (let i = 0; i < unique.length; i += PAGE_SIZE) {
        const batch = unique.slice(i, i + PAGE_SIZE);
        const params = [
            ['$limit', String(PAGE_SIZE)],
            ...batch.map((id) => ['id[$in][]', String(id)]),
            ...['id', ...fields].map((field) => ['$select[]', field]),
        ];
        const { data } = await get(path, params);
        for (const entity of data) result.set(entity.id, entity);
    }

    const missing = unique.filter((id) => !result.has(id));
    if (missing.length) throw new Error(`${path} introuvables : ${missing.join(', ')}`);
    return result;
}

function normalize(text) {
    return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function monsterType(monster) {
    if (monster.isBoss) return 'boss';
    if (monster.isMiniBoss) return 'archi';
    return 'monstre';
}

async function main() {
    // 1. La quête : un objectif « rapporter une âme » par monstre, groupés par étape.
    const quest = await get(`/quests/${QUEST_ID}`);
    const stepsById = new Map(quest.steps.map((step) => [step.id, step]));
    const entries = [];

    quest.stepIds.forEach((stepId, index) => {
        const step = stepsById.get(stepId);
        if (!step) throw new Error(`Étape ${stepId} absente de la quête ${QUEST_ID}`);
        for (const objective of step.objectives || []) {
            if (objective.typeId !== OBJECTIVE_BRING_SOUL) continue;
            entries.push({ dofusdbId: objective.parameters.parameter1, step: index + 1 });
        }
    });

    if (!entries.length) throw new Error('Aucun monstre trouvé dans la quête');

    // 2. Les fiches monstres et les noms des sous-zones.
    const monsters = await getByIds('/monsters', entries.map((e) => e.dofusdbId),
        // gfxId fait renvoyer à l'API l'URL de l'image (img) ; grades.level donne le niveau.
        ['name', 'subareas', 'isBoss', 'isMiniBoss', 'gfxId', 'grades.level']);
    const subareas = await getByIds('/subareas',
        [...monsters.values()].flatMap((m) => m.subareas || []), ['name']);

    // 3. Conservation des identifiants locaux existants.
    let previous = [];
    try {
        previous = JSON.parse(await readFile(OUTPUT, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    const byDofusdbId = new Map(previous.filter((m) => m.dofusdbId).map((m) => [m.dofusdbId, m]));
    const byName = new Map(previous.map((m) => [normalize(m.name), m]));
    let nextId = previous.reduce((max, m) => Math.max(max, m.id), 0) + 1;
    const usedIds = new Set();

    const result = entries.map(({ dofusdbId, step }) => {
        const monster = monsters.get(dofusdbId);
        const name = monster.name.fr;
        const known = byDofusdbId.get(dofusdbId) || byName.get(normalize(name));
        const id = known && !usedIds.has(known.id) ? known.id : nextId++;
        usedIds.add(id);

        const type = monsterType(monster);
        const entry = { id, dofusdbId, name, step, type };

        // Niveau du grade le plus haut : la pierre d'âme doit au moins l'atteindre.
        const levels = (monster.grades || []).map((grade) => grade.level).filter(Number.isFinite);
        if (levels.length) entry.level = Math.max(...levels);
        if (monster.img) entry.img = monster.img;

        // Les zones ne sont affichées que pour les archimonstres (vue « par zone »).
        if (type === 'archi') {
            const zones = [...new Set((monster.subareas || []).map((s) => subareas.get(s).name.fr))];
            if (zones.length) entry.zones = zones.sort((a, b) => a.localeCompare(b, 'fr'));
        }
        return entry;
    });

    const incomplete = result.filter((m) => !m.img || !m.level);
    if (incomplete.length) {
        console.warn(`Attention : ${incomplete.length} monstre(s) sans image ou niveau :`,
            incomplete.map((m) => m.name).join(', '));
    }

    // 4. Garde-fous et résumé.
    const others = result.filter((m) => m.type === 'monstre');
    if (others.length) {
        console.warn(`Attention : ${others.length} monstre(s) ni boss ni archi (ignorés par l'application) :`,
            others.map((m) => m.name).join(', '));
    }

    const added = result.filter((m) => !previous.some((p) => p.id === m.id));
    const removed = previous.filter((p) => !usedIds.has(p.id));
    console.log(`${result.length} monstres sur ${quest.stepIds.length} étapes ` +
        `(${added.length} ajouté(s), ${removed.length} retiré(s)).`);
    for (const m of added) console.log(`  + ${m.name} (étape ${m.step})`);
    for (const m of removed) console.log(`  - ${m.name} (étape ${m.step})`);

    if (previous.length && result.length < previous.length * 0.8) {
        throw new Error(`Import suspect : ${result.length} monstres contre ${previous.length} auparavant`);
    }

    const json = JSON.stringify(result, null, 2) + '\n';
    const current = previous.length ? await readFile(OUTPUT, 'utf8') : '';

    if (CHECK) {
        if (json !== current) {
            console.error('monsters.json n\'est pas à jour avec DofusDB.');
            process.exit(1);
        }
        console.log('monsters.json est à jour.');
        return;
    }

    if (json === current) {
        console.log('Aucun changement.');
    } else {
        await writeFile(OUTPUT, json);
        console.log('monsters.json mis à jour.');
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
