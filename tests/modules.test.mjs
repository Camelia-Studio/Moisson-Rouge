import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

describe('index.html', () => {
    it('charge ou précharge chaque module de js/, et rien d\'autre', async () => {
        const html = await readFile(new URL('index.html', root), 'utf8');
        const loaded = [
            ...html.matchAll(/<script type="module" src="([^"]+)"/g),
            ...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g),
        ].map(([, path]) => path);

        const modules = (await readdir(new URL('js/', root), { recursive: true }))
            .filter((file) => file.endsWith('.js'))
            .map((file) => `js/${file.split('\\').join('/')}`);

        assert.deepEqual([...loaded].sort(), [...modules].sort());
    });
});
