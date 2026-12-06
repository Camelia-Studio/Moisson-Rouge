/** Mode hors ligne : enregistre le service worker (sw.js) et lui confie les images à garder. */

/**
 * Enregistre le service worker, puis lui envoie les images que la page peut
 * afficher : elles se chargent à la demande (lazy), il les met donc en cache
 * d'avance pour qu'elles soient là hors ligne.
 *
 * @param {string[]} imageUrls
 */
export async function enableOffline(imageUrls) {
    if (!('serviceWorker' in navigator)) return;

    try {
        await navigator.serviceWorker.register('sw.js');
        const { active } = await navigator.serviceWorker.ready;
        const cacheImages = (worker) => worker?.postMessage({ type: 'cache-images', urls: imageUrls });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            const { controller } = navigator.serviceWorker;
            if (controller !== active) cacheImages(controller);
        });
        cacheImages(active);
    } catch (error) {
        // Le site marche sans : on le signale seulement.
        console.warn('Mode hors ligne indisponible :', error);
    }
}
