import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

describe('modules des pages', () => {
    it('charge ou précharge chaque module de js/, et rien d\'autre', async () => {
        const pages = await Promise.all(['index.html', 'infos.html', 'soutenir.html']
            .map((page) => readFile(new URL(page, root), 'utf8')));
        const loaded = new Set(pages.flatMap((html) => [
            ...html.matchAll(/<script type="module" src="([^"]+)"/g),
            ...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g),
        ].map(([, path]) => path)));

        const modules = (await readdir(new URL('js/', root), { recursive: true }))
            .filter((file) => file.endsWith('.js'))
            .map((file) => `js/${file.split('\\').join('/')}`);

        assert.deepEqual([...loaded].sort(), [...modules].sort());
    });
});
