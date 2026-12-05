import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { FONTS, latinFontUrl } from '../scripts/fonts.mjs';

// Extrait réduit d'une feuille Google Fonts.
const css = `
/* latin-ext */
@font-face {
  font-family: 'DM Sans';
  src: url(https://fonts.gstatic.com/s/dmsans/latin-ext.woff2) format('woff2');
}
/* latin */
@font-face {
  font-family: 'DM Sans';
  font-weight: 400 900;
  src: url(https://fonts.gstatic.com/s/dmsans/latin.woff2) format('woff2');
}
/* latin */
@font-face {
  font-family: 'Fraunces';
  src: url(https://fonts.gstatic.com/l/font?kit=abc&skey=def&v=v38) format('woff2');
}
`;

describe('latinFontUrl', () => {
    it('trouve le woff2 latin de chaque famille, pas le latin-ext', () => {
        assert.equal(latinFontUrl(css, 'DM Sans'), 'https://fonts.gstatic.com/s/dmsans/latin.woff2');
    });

    it('accepte les URL sans extension que Google sert parfois', () => {
        assert.equal(latinFontUrl(css, 'Fraunces'), 'https://fonts.gstatic.com/l/font?kit=abc&skey=def&v=v38');
    });

    it('échoue si la famille est absente', () => {
        assert.throws(() => latinFontUrl(css, 'Inconnue'), /0 fichier/);
    });
});

describe('style.css', () => {
    it('déclare chaque police téléchargée', async () => {
        const style = await readFile(new URL('../css/style.css', import.meta.url), 'utf8');
        for (const font of FONTS) {
            assert.match(style, new RegExp(`font-family: "${font.family}";[^}]*url\\("\\.\\./fonts/${font.file}"\\)`));
        }
    });
});
