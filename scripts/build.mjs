#!/usr/bin/env node
// Construit le site prêt à envoyer sur le FTP : les fichiers servis, plus les
// polices téléchargées (voir scripts/fonts.mjs). Rien n'est transformé : le
// dépôt est déjà servi tel quel, on ne fait que trier ce qui doit partir.
//
// Usage : node scripts/build.mjs [dossier]   (par défaut : dist/moisson-rouge/)

import { cp, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fetchFonts } from './fonts.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Tout ce que le site sert. Le reste du dépôt (tests, scripts, CI…) ne part pas.
 * logo.png (500 px) ne sert qu'à l'aperçu de partage (og:image) ; la page affiche logo-80.png.
 */
export const SITE_FILES = ['index.html', 'favicon.png', 'logo.png', 'logo-80.png', 'monsters.json', 'css', 'js'];

const output = process.argv[2] ?? join(ROOT, 'dist', 'moisson-rouge');

await rm(output, { recursive: true, force: true });
for (const file of SITE_FILES) {
    await cp(join(ROOT, file), join(output, file), { recursive: true });
}
await fetchFonts(join(output, 'fonts'));

// Garde-fou : la page doit trouver tout ce qu'elle charge au démarrage.
for (const file of ['index.html', 'js/main.js', 'css/style.css', 'favicon.png', 'logo-80.png', 'fonts/dm-sans-latin.woff2', 'fonts/fraunces-latin.woff2']) {
    await stat(join(output, file));
}
console.log(`Site construit dans ${output}`);
