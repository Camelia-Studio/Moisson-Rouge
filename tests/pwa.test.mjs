import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';

import { precacheList } from '../scripts/precache.mjs';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const precache = precacheList(await readFile(new URL('sw.js', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));

/** Fichiers locaux référencés par index.html (href/src relatifs), hors aperçus de partage. */
function localAssets() {
    return [...html.matchAll(/\s(?:href|src)="([^"#]+)"/g)]
        .map(([, path]) => path)
        .filter((path) => !/^[a-z]+:/.test(path) && path !== './');
}

describe('mode hors ligne', () => {
    it('met en cache la page et chaque fichier qu\'elle charge', () => {
        assert.ok(precache.includes('./'));
        assert.ok(precache.includes('monsters.json'));
        for (const path of localAssets()) {
            assert.ok(precache.includes(path), `${path} absent de PRECACHE dans sw.js`);
        }
    });

    it('met en cache chaque module de js/', async () => {
        const modules = (await readdir(new URL('js/', root), { recursive: true }))
            .filter((file) => file.endsWith('.js'))
            .map((file) => `js/${file.split('\\').join('/')}`);
        for (const module of modules) {
            assert.ok(precache.includes(module), `${module} absent de PRECACHE dans sw.js`);
        }
    });

    it('ne met en cache que des fichiers qui existent (hors polices, téléchargées au build)', async () => {
        for (const path of precache.filter((p) => p !== './' && !p.startsWith('fonts/'))) {
            await stat(new URL(path, root));
        }
    });

    it('a un manifeste installable', async () => {
        assert.equal(manifest.start_url, './');
        assert.equal(manifest.display, 'standalone');
        const sizes = manifest.icons.map((icon) => icon.sizes);
        assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
        for (const icon of manifest.icons) {
            await stat(new URL(icon.src, root));
            assert.ok(precache.includes(icon.src), `${icon.src} absent de PRECACHE`);
        }
        assert.equal(manifest.theme_color, html.match(/<meta name="theme-color" content="([^"]+)">/)[1]);
    });
});
