#!/usr/bin/env node
// Construit le site prêt à envoyer sur le FTP : les fichiers servis, plus les
// polices téléchargées (voir scripts/fonts.mjs). Rien n'est transformé : le
// dépôt est déjà servi tel quel, on ne fait que trier ce qui doit partir.
//
// Usage : node scripts/build.mjs [dossier]   (par défaut : dist/moisson-rouge/)

import { cp, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { localPortrait, SOUL_STONES } from '../js/model.js';
import { fetchFonts } from './fonts.mjs';
import { precacheList } from './precache.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Tout ce que le site sert. Le reste du dépôt (tests, scripts, CI…) ne part pas.
 * logo.png (500 px) ne sert qu'à l'aperçu de partage (og:image) ; la page affiche logo-80.png.
 */
export const SITE_FILES = ['index.html', 'infos.html', 'soutenir.html', 'favicon.png', 'logo.png', 'logo-80.png',
    'monsters.json', 'assets', 'css', 'js', 'icons', 'manifest.webmanifest', 'sw.js'];

const output = process.argv[2] ?? join(ROOT, 'dist', 'moisson-rouge');
const monsters = JSON.parse(await readFile(join(ROOT, 'monsters.json'), 'utf8'));
const portraits = monsters.map((monster) => localPortrait(monster.img)).filter(Boolean);

await rm(output, { recursive: true, force: true });
for (const file of SITE_FILES) {
    await cp(join(ROOT, file), join(output, file), { recursive: true });
}
if (portraits.length) {
    await cp(join(ROOT, 'img'), join(output, 'img'), { recursive: true });
    for (const path of new Set([...portraits, ...SOUL_STONES.map((stone) => stone.icon)])) {
        await stat(join(output, path));
    }
}
await fetchFonts(join(output, 'fonts'));

// Garde-fou : la page doit trouver tout ce qu'elle charge au démarrage.
for (const file of ['index.html', 'js/main.js', 'css/style.css', 'favicon.png', 'logo-80.png', 'fonts/dm-sans-latin.woff2', 'fonts/fraunces-latin.woff2']) {
    await stat(join(output, file));
}
// Le service worker met en cache tout PRECACHE à l'installation : un seul fichier absent et il échoue.
const sw = await readFile(join(output, 'sw.js'), 'utf8');
for (const path of precacheList(sw)) {
    if (path !== './') await stat(join(output, path));
}
console.log(`Site construit dans ${output}`);
