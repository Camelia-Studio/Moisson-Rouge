#!/usr/bin/env node
// Extrait les cibles de L'Éternelle Moisson, leurs images et la carte du client Dofus Unity.

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

import { normalize, SOUL_STONES } from '../js/model.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUTPUT = join(ROOT, 'monsters.json');
const CONTENT = 'Dofus_Data/StreamingAssets/Content';
const TABLES = ['Quests', 'QuestSteps', 'QuestObjectives', 'Monsters', 'Areas', 'SubAreas', 'Items'];
const QUEST_ID = 439;
const OBJECTIVE_BRING_SOUL = 12;
// Valeurs de MonsterFlags dans le client Unity.
const IS_BOSS = 4;
const IS_MINI_BOSS = 8;
// Les nouvelles cibles ont un ID stable dans une plage distincte des anciens IDs de sauvegarde.
const SAVE_ID_OFFSET = 1_000_000;
const run = promisify(execFile);

async function exists(path) {
    try {
        await access(path);
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

async function readJson(path) {
    return JSON.parse(await readFile(path, 'utf8'));
}

async function extract(temp, ...args) {
    try {
        await run('pydofus3', args, { cwd: temp });
    } catch (error) {
        if (error.code === 'ENOENT') throw new Error('PyDofus3 est introuvable dans le PATH. Voir le README.');
        throw new Error(`PyDofus3 (${args[0]}) : ${error.stderr?.trim() || error.message}`);
    }
}

async function readClient(client, content, temp) {
    const bundles = [...TABLES, 'SuperAreas', 'WorldMaps', 'MapsInformation']
        .map((table) => `${content}/Data/data_assets_${table.toLowerCase()}dataroot.asset.bundle`);
    const manifest = join(temp, 'tables.json');
    await writeFile(manifest, JSON.stringify(bundles));
    await extract(temp, 'data', '--output', temp, '--process-reference', 'json', manifest, client);
    await extract(temp, 'i18n', client, temp);
    await extract(temp, 'version', temp, client);

    const tables = await Promise.all(TABLES.map(async (table) => {
        const { objectsById } = await readJson(join(temp, CONTENT, 'Data', `${table}DataRoot.asset`));
        if (!objectsById || !Object.keys(objectsById).length) throw new Error(`Table PyDofus3 vide : ${table}.`);
        return [table, objectsById];
    }));
    const texts = await readJson(join(temp, CONTENT, 'I18n', 'i18n.json'));
    const { Version: version } = await readJson(join(temp, CONTENT, '..', 'version.json'));
    if (!version) throw new Error('Version du client Dofus introuvable.');
    return { ...Object.fromEntries(tables), texts, version };
}

function nameOf(row, texts, label) {
    const name = texts[row?.nameId]?.fr;
    if (!name || name.startsWith('UNKNOWN_TEXT_ID_')) throw new Error(`Nom français introuvable : ${label}.`);
    return name;
}

function monsterType(flags) {
    if (flags & IS_BOSS) return 'boss';
    if (flags & IS_MINI_BOSS) return 'archi';
    return 'monstre';
}

function makeCatalog(game, previous) {
    const quest = game.Quests[QUEST_ID];
    if (!quest?.stepIds?.length) throw new Error(`Étapes introuvables pour la quête ${QUEST_ID}.`);

    const knownByMonster = new Map();
    const knownByName = new Map();
    for (const entry of previous) {
        const monsterId = entry.monsterId ?? entry.dofusdbId;
        if (monsterId) knownByMonster.set(monsterId, entry.id);
        else knownByName.set(normalize(entry.name).trim(), entry.id);
    }

    const ids = new Set();
    const monsters = [];
    const images = new Map();
    for (const [index, stepId] of quest.stepIds.entries()) {
        const step = game.QuestSteps[stepId];
        if (!step || step.questId !== QUEST_ID) throw new Error(`Étape ${stepId} absente de la quête ${QUEST_ID}.`);
        for (const objectiveId of step.objectiveIds) {
            const objective = game.QuestObjectives[objectiveId];
            if (!objective || objective.stepId !== stepId) throw new Error(`Objectif ${objectiveId} absent de l’étape ${stepId}.`);
            if (objective.typeId !== OBJECTIVE_BRING_SOUL) continue;

            const monsterId = objective.parameters.parameter1;
            const monster = game.Monsters[monsterId];
            const name = nameOf(monster, game.texts, `monstre ${monsterId}`);
            const id = knownByMonster.get(monsterId) ?? knownByName.get(normalize(name).trim()) ?? SAVE_ID_OFFSET + monsterId;
            if (ids.has(id)) throw new Error(`Identifiant de sauvegarde en double : ${id} (${name}).`);
            ids.add(id);

            const type = monsterType(monster.m_flags);
            const level = Math.max(...monster.grades.map((grade) => grade.level));
            const gfxId = monster.gfxId;
            if (!Number.isInteger(level) || !Number.isInteger(gfxId) || !Number.isInteger(monster.m_flags)) {
                throw new Error(`Fiche incomplète pour ${name} (${monsterId}).`);
            }
            const img = `img/monsters/${gfxId}.png`;
            const entry = { id, monsterId, name, step: index + 1, type, level, img };
            if (type === 'archi' && monster.subareas.length) {
                const zones = new Set();
                const areas = new Map();
                for (const subareaId of monster.subareas) {
                    const subarea = game.SubAreas[subareaId];
                    const zone = nameOf(subarea, game.texts, `sous-zone ${subareaId}`);
                    const area = nameOf(game.Areas[subarea.areaId], game.texts, `zone principale ${subarea.areaId}`);
                    if (!areas.has(area)) areas.set(area, new Set());
                    areas.get(area).add(zone);
                    zones.add(zone);
                }
                const byName = (a, b) => a.localeCompare(b, 'fr');
                entry.zones = [...zones].sort(byName);
                entry.areas = Object.fromEntries([...areas.keys()].sort(byName)
                    .map((area) => [area, [...areas.get(area)].sort(byName)]));
            }
            monsters.push(entry);
            images.set(img, `Monsters/monsters/1x/${gfxId}.png`);
        }
    }

    if (!monsters.length || monsters.length < previous.length * 0.8) {
        throw new Error(`Extraction incomplète : ${monsters.length} monstres contre ${previous.length} auparavant.`);
    }

    for (const { itemId, icon } of SOUL_STONES) {
        const iconId = game.Items[itemId]?.iconId;
        if (!Number.isInteger(iconId)) throw new Error(`Icône introuvable pour la pierre d’âme ${itemId}.`);
        images.set(icon, `Items/items/1x/${iconId}.png`);
    }
    return { monsters, images, ids, steps: quest.stepIds.length };
}

async function extractImages(temp, client, content, bundles) {
    const manifest = join(temp, 'pictos.json');
    await writeFile(manifest, JSON.stringify(bundles.map((bundle) => `${content}/Picto/${bundle}`)));
    await extract(temp, 'data', '--output', temp, '--force-texture2d', 'json', manifest, client);
}

async function copyImages(missing, temp, client, content) {
    await extractImages(temp, client, content, ['Monsters/monster_assets_1x.bundle', 'Items/item_assets_1x.bundle']);

    for (const [, source] of missing) {
        if (!(await exists(join(temp, CONTENT, 'Picto', source)))) {
            throw new Error(`Image introuvable dans le client Dofus : ${source}.`);
        }
    }
    for (const [target, source] of missing) {
        const path = join(ROOT, target);
        await mkdir(dirname(path), { recursive: true });
        await copyFile(join(temp, CONTENT, 'Picto', source), path, constants.COPYFILE_EXCL).catch((error) => {
            if (error.code !== 'EEXIST') throw error;
        });
    }
}

async function buildMap(temp, client, content, catalog) {
    await extractImages(temp, client, content, ['Worldmaps/worldmap_assets_.bundle']);
    const generated = join(temp, 'map-output');
    const catalogPath = join(temp, 'monsters.json');
    await writeFile(catalogPath, catalog);
    const python = process.platform === 'win32' ? 'python' : 'python3';
    try {
        const { stdout } = await run(python, [join(ROOT, 'scripts', 'import-map.py'), join(temp, CONTENT),
            '--catalog', catalogPath, '--output', generated], { cwd: temp });
        process.stdout.write(stdout);
    } catch (error) {
        if (error.code === 'ENOENT') throw new Error('Python est introuvable dans le PATH. Voir le README.');
        throw new Error(`Import de la carte : ${error.stderr?.trim() || error.message}`);
    }
    return generated;
}

async function mapFiles(root) {
    const tiles = await readdir(join(root, 'img', 'map'), { recursive: true, withFileTypes: true }).catch((error) => {
        if (error.code === 'ENOENT') return [];
        throw error;
    });
    return [...tiles.filter((entry) => entry.isFile() && entry.name.endsWith('.webp'))
        .map((entry) => relative(root, join(entry.parentPath, entry.name))).sort(), 'map.json'];
}

async function mapChanges(generated) {
    const stale = new Set(await mapFiles(ROOT));
    const updates = new Map();
    for (const path of await mapFiles(generated)) {
        stale.delete(path);
        const data = await readFile(join(generated, path));
        const current = await readFile(join(ROOT, path)).catch((error) => {
            if (error.code === 'ENOENT') return null;
            throw error;
        });
        if (!current || !data.equals(current)) updates.set(path, data);
    }
    return { updates, stale };
}

async function replaceFile(path, data) {
    await mkdir(dirname(path), { recursive: true });
    const staged = `${path}.${randomUUID()}.tmp`;
    try {
        await writeFile(staged, data);
        await rename(staged, path);
    } finally {
        await rm(staged, { force: true });
    }
}

async function main() {
    const { values, positionals } = parseArgs({ options: { check: { type: 'boolean' } }, allowPositionals: true });
    const clientPath = positionals[0] ?? process.env.DOFUS_PATH;
    if (!clientPath || positionals.length > 1) {
        throw new Error('Indiquez le dossier du client avec npm run import -- <dossier> ou DOFUS_PATH.');
    }
    const client = resolve(clientPath);
    const content = await exists(join(client, CONTENT, 'Data')) ? CONTENT : 'DofusContent/Content';
    if (!(await exists(join(client, content, 'Data')))) throw new Error(`Client Dofus incomplet ou introuvable : ${client}`);

    const current = await readFile(OUTPUT, 'utf8');
    const previous = JSON.parse(current);
    const temp = await mkdtemp(join(tmpdir(), 'moisson-dofus-'));
    try {
        const game = await readClient(client, content, temp);
        const { monsters, images, ids, steps } = makeCatalog(game, previous);
        const json = JSON.stringify(monsters, null, 2) + '\n';
        const missing = [];
        for (const [target, source] of images) {
            if (!(await exists(join(ROOT, target)))) missing.push([target, source]);
        }

        const previousIds = new Set(previous.map((entry) => entry.id));
        console.log(`Dofus ${game.version} via PyDofus3 : ${monsters.length} cibles sur ${steps} étapes.`);
        for (const entry of monsters) {
            if (!previousIds.has(entry.id)) console.log(`  + ${entry.name} (étape ${entry.step})`);
            if (entry.type === 'monstre') console.log(`  ? ${entry.name} n’est ni gardien ni archimonstre.`);
        }
        for (const entry of previous) {
            if (!ids.has(entry.id)) console.log(`  - ${entry.name} (étape ${entry.step})`);
        }
        if (missing.length) console.log(`${missing.length} image(s) à extraire.`);

        const { updates, stale } = await mapChanges(await buildMap(temp, client, content, json));
        if (updates.size || stale.size) {
            console.log(`Carte : ${updates.size} fichier(s) à mettre à jour, ${stale.size} ancienne(s) tuile(s) à retirer.`);
        }
        if (json === current && !missing.length && !updates.size && !stale.size) {
            console.log('Le catalogue, les images et la carte sont à jour.');
            return;
        }
        if (values.check) throw new Error('Le catalogue, les images ou la carte doivent être régénérés.');
        if (missing.length) await copyImages(missing, temp, client, content);
        // mapFiles place le manifeste après les tuiles pour publier d'abord les nouveaux fonds.
        for (const [path, data] of updates) await replaceFile(join(ROOT, path), data);
        for (const path of stale) await rm(join(ROOT, path), { force: true });
        if (json !== current) await replaceFile(OUTPUT, json);
        console.log('Synchronisation du catalogue, des images et de la carte terminée.');
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
