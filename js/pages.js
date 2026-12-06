import { enableOffline } from './offline.js';

enableOffline([]);

const share = document.querySelector('[data-share-project]');
if (share) {
    const fallback = document.querySelector('[data-share-fallback]');
    const link = fallback.querySelector('input');
    const status = document.querySelector('[data-share-status]');

    share.hidden = false;
    share.addEventListener('click', async () => {
        fallback.hidden = true;
        status.textContent = '';

        if (typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: 'Moisson Rouge', url: link.value });
                return;
            } catch (error) {
                if (error.name === 'AbortError') return;
            }
        }

        if (typeof navigator.clipboard?.writeText === 'function') {
            try {
                await navigator.clipboard.writeText(link.value);
                status.textContent = 'Lien copié.';
                return;
            } catch {
                // Le champ reste disponible si le navigateur refuse l'accès au presse-papiers.
            }
        }

        fallback.hidden = false;
        link.focus();
        link.select();
    });
}
