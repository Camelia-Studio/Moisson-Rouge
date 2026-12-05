// Service worker : le site fonctionne hors ligne une fois visité.
//
// - Fichiers du site (même origine) : réseau d'abord, pour toujours servir la
//   dernière version en ligne, et cache en secours hors ligne. Chaque réponse
//   réseau met le cache à jour : pas besoin de changer CACHE à chaque mise en ligne.
// - Images de DofusDB (autre origine, fichiers qui ne changent pas) : cache
//   d'abord. La page envoie la liste de ses images (message « cache-images »)
//   pour qu'elles soient toutes disponibles hors ligne, même celles pas encore
//   affichées (chargement paresseux).
//
// tests/pwa.test.mjs vérifie que PRECACHE couvre chaque fichier chargé par la page.

// Le stockage des caches est partagé par tout le domaine (la Roulette à donjons
// et les autres outils de cila.camelia-studio.org) : on ne touche qu'aux caches
// portant ce préfixe.
const PREFIX = 'moisson-rouge-';
const CACHE = `${PREFIX}v1`;
const IMAGES = `${PREFIX}images-v1`;

/** Tout ce que la page charge au démarrage, mis en cache dès l'installation. */
const PRECACHE = [
    './',
    'manifest.webmanifest',
    'favicon.png',
    'logo-80.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/apple-touch-icon.png',
    'monsters.json',
    'css/style.css',
    'fonts/dm-sans-latin.woff2',
    'fonts/fraunces-latin.woff2',
    'js/app.js',
    'js/dialogs.js',
    'js/dom.js',
    'js/main.js',
    'js/model.js',
    'js/offline.js',
    'js/save.js',
    'js/store.js',
    'js/theme.js',
    'js/views/grouped-list.js',
    'js/views/monster-list.js',
    'js/views/monster-row.js',
    'js/views/save-dialog.js',
    'js/views/summary.js',
    'js/views/toolbar.js',
];

/** Délai avant de se rabattre sur le cache quand le réseau traîne (connexion instable). */
const NETWORK_TIMEOUT = 4000;

self.addEventListener('install', (event) => {
    // `reload` : ignorer le cache HTTP pour ne pas figer une ancienne version.
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(PRECACHE.map((path) => new Request(path, { cache: 'reload' }))))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys
                .filter((key) => key.startsWith(PREFIX) && key !== CACHE && key !== IMAGES)
                .map((key) => caches.delete(key))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('message', (event) => {
    if (event.data?.type === 'cache-images' && Array.isArray(event.data.urls)) {
        event.waitUntil(cacheImages(event.data.urls));
    }
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin === self.location.origin) {
        event.respondWith(networkFirst(request));
    } else if (request.destination === 'image') {
        event.respondWith(cacheFirst(request));
    }
});

/** Réseau d'abord (avec délai), cache en secours ; la page d'accueil sert de secours aux navigations. */
async function networkFirst(request) {
    const cache = await caches.open(CACHE);
    try {
        const response = await withTimeout(fetch(request), NETWORK_TIMEOUT);
        if (response.ok) await cache.put(request, response.clone());
        return response;
    } catch (error) {
        const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' })
            ?? (request.mode === 'navigate' ? await cache.match('./') : undefined);
        if (cached) return cached;
        throw error;
    }
}

/** Cache d'abord, réseau sinon (la réponse est alors gardée). */
async function cacheFirst(request) {
    const cache = await caches.open(IMAGES);
    const cached = await cache.match(request.url);
    if (cached) return cached;

    const response = await fetchImage(request.url);
    if (response.ok) await cache.put(request.url, response.clone());
    return response;
}

/** Met en cache les images pas encore gardées, sans bloquer sur celles qui échouent. */
async function cacheImages(urls) {
    const cache = await caches.open(IMAGES);
    await Promise.allSettled([...new Set(urls)].map(async (url) => {
        if (await cache.match(url)) return;
        const response = await fetchImage(url);
        if (response.ok) await cache.put(url, response);
    }));
}

/**
 * DofusDB autorise le CORS : on demande l'image en `cors` pour obtenir une vraie
 * réponse (une réponse opaque compte pour plusieurs Mo dans le quota de Chrome).
 * Si une origine ne l'autorise pas, on rend la réponse opaque sans la garder.
 */
async function fetchImage(url) {
    try {
        return await fetch(url, { mode: 'cors', credentials: 'omit' });
    } catch {
        return fetch(url, { mode: 'no-cors' });
    }
}

function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Délai réseau dépassé')), ms);
        promise.then(resolve, reject).finally(() => clearTimeout(timer));
    });
}
