const hero = document.querySelector('#contenu .hero');
const heading = hero.querySelector('h1');
const button = document.querySelector('[data-back-to-top]');

const observer = new IntersectionObserver(([entry]) => {
    button.hidden = entry.isIntersecting;
});
observer.observe(hero);

button.addEventListener('click', () => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
});
