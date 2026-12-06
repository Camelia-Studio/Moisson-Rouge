import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { describe, it } from 'node:test';

import { visibleTiles } from '../js/map-viewport.js';
import { precacheList } from '../scripts/precache.mjs';

const root = new URL('../', import.meta.url);

describe('carte', () => {
    it('demande seulement les tuiles qui coupent le cadre, y compris les bords partiels', () => {
        const world = { width: 1200, height: 900 };
        const frame = { left: 1024, top: 500, right: 1280, bottom: 950 };
        assert.deepEqual(visibleTiles(world, 512, 0, frame).map(({ x, y, width, height }) => [x, y, width, height]), [
            [2, 0, 176, 512], [2, 1, 176, 388],
        ]);
        assert.deepEqual(visibleTiles(world, 512, 1, frame).map(({ x, y, width, height }) => [x, y, width, height]), [
            [1, 0, 176, 900],
        ]);
    });

    it('livre la pyramide déclarée pour chaque fond et charge ses images à la demande', async () => {
        const { tileSize, worlds } = JSON.parse(await readFile(new URL('map.json', root), 'utf8'));
        const sw = await readFile(new URL('sw.js', root), 'utf8');
        assert.equal(worlds[0].id, 1);
        assert.ok(!precacheList(sw).some((path) => path === 'map.json' || path.startsWith('img/map/')));
        for (const world of worlds) {
            const frame = { left: 0, top: 0, right: world.width, bottom: world.height };
            assert.equal(visibleTiles(world, tileSize, world.maxLevel, frame).length, 1);
            for (let level = 0; level <= world.maxLevel; level++) {
                const directory = new URL(`img/map/${world.id}/${level}/`, root);
                const files = await readdir(directory);
                const expected = visibleTiles(world, tileSize, level, frame).map(({ x, y }) => `${x}-${y}.webp`);
                assert.deepEqual(files.sort(), expected.sort(), `${world.name}, niveau ${level}`);
            }
        }
    });
});
