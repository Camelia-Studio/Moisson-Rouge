#!/usr/bin/env node
// Télécharge les polices depuis Google Fonts pour les servir depuis le site.
//
// Les fichiers ne sont pas versionnés : ils sont récupérés au moment de
// construire le site (scripts/build.mjs), ou à la main pour le développement.
// Les @font-face qui les utilisent sont dans css/style.css, avec les mêmes noms
// de fichiers et la même plage de caractères (latin).
//
// Usage : node scripts/fonts.mjs [dossier]   (par défaut : fonts/)

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Polices du site : famille, fichier écrit, et graisses demandées à Google Fonts. */
export const FONTS = [
    { family: 'DM Sans', file: 'dm-sans-latin.woff2', query: 'DM+Sans:wght@400..900' },
    { family: 'Fraunces', file: 'fraunces-latin.woff2', query: 'Fraunces:opsz,wght@9..144,600..800' },
];

// Google Fonts ne sert du woff2 qu'aux navigateurs qu'il reconnaît.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/**
 * URL du fichier woff2 « latin » d'une famille dans une feuille Google Fonts.
 * Google précède chaque @font-face d'un commentaire nommant le sous-ensemble.
 * L'URL n'a pas toujours d'extension (Google sert parfois `/l/font?kit=…`) :
 * c'est le `format('woff2')` qui fait foi.
 *
 * @throws {Error} si la feuille n'a pas exactement un woff2 latin pour cette famille.
 */
export function latinFontUrl(css, family) {
    const urls = [...css.matchAll(/\/\*\s*latin\s*\*\/\s*@font-face\s*{([^}]*)}/g)]
        .map(([, block]) => block)
        .filter((block) => block.includes(`font-family: '${family}'`))
        .map((block) => block.match(/src:\s*url\(([^)]+)\)\s*format\(['"]woff2['"]\)/)?.[1])
        .filter(Boolean);

    if (urls.length !== 1) {
        throw new Error(`${family} : ${urls.length} fichier(s) woff2 latin trouvé(s) au lieu d'un.`);
    }
    return urls[0];
}

async function download(url, init) {
    const response = await fetch(url, init);
    if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
    return response;
}

/** Télécharge les polices dans `dir` et renvoie les chemins écrits. */
export async function fetchFonts(dir) {
    await mkdir(dir, { recursive: true });
    const written = [];

    for (const font of FONTS) {
        const cssUrl = `https://fonts.googleapis.com/css2?family=${font.query}&display=swap`;
        const css = await (await download(cssUrl, { headers: { 'User-Agent': USER_AGENT } })).text();
        const data = Buffer.from(await (await download(latinFontUrl(css, font.family))).arrayBuffer());

        if (data.subarray(0, 4).toString('latin1') !== 'wOF2') {
            throw new Error(`${font.family} : le fichier reçu n'est pas un woff2.`);
        }

        const path = join(dir, font.file);
        await writeFile(path, data);
        written.push(path);
        console.log(`${font.family} → ${path} (${Math.round(data.length / 1024)} Ko)`);
    }
    return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await fetchFonts(process.argv[2] ?? fileURLToPath(new URL('../fonts', import.meta.url)));
}
