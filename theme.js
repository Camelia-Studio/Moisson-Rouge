/*
 * Bascule du thème clair/sombre (même logique que les sites Camélia Studio).
 * L'attribut data-theme est posé avant le premier rendu par le script inline du <head>.
 */
(function () {
    var STORAGE_KEY = 'mr-theme';
    var root = document.documentElement;
    var meta = document.querySelector('meta[name="theme-color"]');
    var toggles = document.querySelectorAll('[data-theme-toggle]');

    function updateToggles(theme) {
        var isDark = theme === 'dark';

        Array.prototype.forEach.call(toggles, function (toggle) {
            toggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
            toggle.setAttribute('aria-label', isDark ? toggle.dataset.labelDark : toggle.dataset.labelLight);
        });

        if (meta) {
            meta.setAttribute('content', isDark ? '#171412' : '#fbf3ea');
        }
    }

    function applyTheme(theme) {
        root.setAttribute('data-theme', theme);

        try {
            localStorage.setItem(STORAGE_KEY, theme);
        } catch (e) {}

        updateToggles(theme);
    }

    updateToggles(root.getAttribute('data-theme'));

    Array.prototype.forEach.call(toggles, function (toggle) {
        toggle.addEventListener('click', function () {
            var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            if (reduceMotion || !document.startViewTransition) {
                applyTheme(next);
                return;
            }

            // Révélation circulaire centrée sur le bouton.
            var rect = toggle.getBoundingClientRect();
            var x = rect.left + rect.width / 2;
            var y = rect.top + rect.height / 2;
            var endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

            var transition = document.startViewTransition(function () {
                applyTheme(next);
            });

            transition.ready.then(function () {
                root.animate(
                    { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + endRadius + 'px at ' + x + 'px ' + y + 'px)'] },
                    { duration: 450, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }
                );
            });
        });
    });
}());
