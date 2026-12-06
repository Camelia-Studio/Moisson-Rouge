import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';

import { localPortrait, SOUL_STONES } from '../js/model.js';
import { precacheList } from '../scripts/precache.mjs';

const root = new URL('../', import.meta.url);
const [html, ...contentPages] = await Promise.all(['index.html', 'infos.html', 'soutenir.html']
    .map((page) => readFile(new URL(page, root), 'utf8')));
const precache = precacheList(await readFile(new URL('sw.js', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));

/** Liens et fichiers locaux référencés par une page, hors ancres et aperçus de partage. */
function localAssets(page) {
    return [...page.matchAll(/\s(?:href|src)="([^"#]+)"/g)]
        .map(([, path]) => path)
        .filter((path) => !/^[a-z]+:/.test(path) && path !== './');
}

describe('mode hors ligne', () => {
    it('met en cache la page et chaque fichier qu\'elle charge', () => {
        assert.ok(precache.includes('./'));
        assert.ok(precache.includes('monsters.json'));
        for (const page of [html, ...contentPages]) {
            for (const path of localAssets(page)) {
                assert.ok(precache.includes(path), `${path} absent de PRECACHE dans sw.js`);
            }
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

    it('dispose de PNG locaux pour tous les portraits et les pierres après l’import', async () => {
        const monsters = JSON.parse(await readFile(new URL('monsters.json', root), 'utf8'));
        assert.ok(monsters.length);
        // Le catalogue de départ reste utilisable pendant que la CI prépare sa première mise à jour.
        if (monsters.every(({ monsterId }) => monsterId === undefined)) {
            assert.ok(monsters.every(({ dofusdbId, img }) => Number.isInteger(dofusdbId) && !localPortrait(img)));
            return;
        }

        for (const { monsterId, img } of monsters) {
            assert.ok(Number.isInteger(monsterId), 'Identifiant de monstre PyDofus3 manquant');
            assert.ok(localPortrait(img), `Portrait local introuvable pour le monstre ${monsterId}`);
        }
        for (const { icon } of SOUL_STONES) assert.match(icon, /^img\/stones\/\d+\.png$/);

        const paths = new Set([...monsters.map(({ img }) => img), ...SOUL_STONES.map(({ icon }) => icon)]);
        for (const path of paths) {
            const image = await readFile(new URL(path, root));
            assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path);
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

    it('a une identité propre à son dossier, pas au domaine partagé avec la Roulette à donjons', () => {
        // L'id se résout par rapport à l'origine : « ./ » vaudrait la racine du domaine,
        // et toutes les PWA de cila.camelia-studio.org seraient la même application.
        const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)[1];
        assert.equal(manifest.id, new URL(canonical).pathname);
    });

    it('ne supprime que ses propres caches (le stockage est partagé par le domaine)', async () => {
        const sw = await readFile(new URL('sw.js', root), 'utf8');
        assert.ok(sw.match(/const PREFIX = '([^']+)'/), 'PREFIX introuvable dans sw.js');
        assert.match(sw, /const CACHE = `\$\{PREFIX\}/);
        assert.match(sw, /const IMAGES = `\$\{PREFIX\}/);
        assert.match(sw, /\.filter\(\(key\) => key\.startsWith\(PREFIX\)/);
    });
});
