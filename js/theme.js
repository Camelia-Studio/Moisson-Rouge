/*
 * Bascule du thème clair/sombre (même logique que les sites Camélia Studio).
 * L'attribut data-theme est posé avant le premier rendu par le script inline du <head>.
 */

const STORAGE_KEY = 'mr-theme';
const THEME_COLORS = { light: '#fbf3ea', dark: '#171412' };

const root = document.documentElement;
const meta = document.querySelector('meta[name="theme-color"]');
const toggles = document.querySelectorAll('[data-theme-toggle]');

function updateToggles(theme) {
    const isDark = theme === 'dark';

    toggles.forEach((toggle) => {
        toggle.setAttribute('aria-pressed', String(isDark));
        toggle.setAttribute('aria-label', isDark ? toggle.dataset.labelDark : toggle.dataset.labelLight);
    });

    meta?.setAttribute('content', THEME_COLORS[isDark ? 'dark' : 'light']);
}

function applyTheme(theme) {
    root.setAttribute('data-theme', theme);

    try {
        localStorage.setItem(STORAGE_KEY, theme);
    } catch {
        // Stockage indisponible : le thème vaut pour la visite en cours.
    }

    updateToggles(theme);
}

/** Révélation circulaire centrée sur le bouton, si le navigateur le permet. */
function switchTheme(toggle) {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || !document.startViewTransition) {
        applyTheme(next);
        return;
    }

    const rect = toggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    const transition = document.startViewTransition(() => applyTheme(next));
    transition.ready.then(() => {
        root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
            { duration: 450, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' },
        );
    });
}

updateToggles(root.getAttribute('data-theme'));
toggles.forEach((toggle) => toggle.addEventListener('click', () => switchTheme(toggle)));
