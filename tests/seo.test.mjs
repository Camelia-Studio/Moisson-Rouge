import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

/** Valeur d'une balise <meta> par son name ou sa property. */
function meta(key) {
    const tag = html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`));
    assert.ok(tag, `<meta> ${key} absente`);
    return tag[1];
}

const title = html.match(/<title>([^<]*)<\/title>/)[1];
const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);

describe('SEO de index.html', () => {
    it('a un titre et une description à la bonne longueur pour les résultats de recherche', () => {
        assert.ok(title.length <= 60, `titre de ${title.length} caractères`);
        assert.ok(meta('description').length <= 160, `description de ${meta('description').length} caractères`);
    });

    it('donne partout la même URL, le même titre et la même description', () => {
        assert.match(canonical, /^https:\/\/.+\/$/);
        assert.equal(meta('og:url'), canonical);
        assert.equal(jsonLd.url, canonical);

        assert.equal(meta('og:title'), title);
        assert.equal(meta('og:description'), meta('description'));
        assert.equal(jsonLd.description, meta('description'));
    });

    it('pointe l\'image de partage vers un fichier du site', () => {
        const image = meta('og:image');
        assert.ok(image.startsWith(canonical), image);
        assert.equal(jsonLd.image, image);
    });

    it('déclare des données structurées schema.org valides', () => {
        assert.equal(jsonLd['@context'], 'https://schema.org');
        assert.equal(jsonLd['@type'], 'WebApplication');
        assert.equal(jsonLd.name, 'Moisson Rouge');
    });
});
