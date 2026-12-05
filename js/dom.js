/**
 * Petits utilitaires DOM partagés par les vues.
 *
 * Le HTML marque les éléments utiles au code par `data-ref="nom"` (et les
 * boutons d'action par `data-action`) : les classes restent réservées au style.
 */

/**
 * Récupère les éléments `data-ref` demandés sous `root`.
 * Échoue tout de suite si l'un manque, plutôt que plus tard sur un `null`.
 *
 * @returns {Record<string, HTMLElement>}
 */
export function refs(root, ...names) {
    const found = {};
    for (const name of names) {
        const element = root.querySelector(`[data-ref="${name}"]`);
        if (!element) throw new Error(`Élément [data-ref="${name}"] introuvable.`);
        found[name] = element;
    }
    return found;
}

/** Copie du premier élément d'un <template> de la page. */
export function cloneTemplate(id) {
    const template = document.getElementById(id);
    if (!(template instanceof HTMLTemplateElement)) throw new Error(`Gabarit #${id} introuvable.`);
    return template.content.firstElementChild.cloneNode(true);
}

/** Crée un élément avec ses classes et son texte. */
export function element(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

/** Affiche « valeur<span>/total</span> », la forme des compteurs de l'outil. */
export function setFraction(target, value, total) {
    target.replaceChildren(String(value), element('span', '', `/${total}`));
}

/**
 * Affiche un message sous un champ, ou le masque si `text` est vide.
 * `tone` choisit la variante de style : 'warn' ou 'ok'.
 */
export function setHint(target, text, tone = 'warn') {
    target.textContent = text;
    target.hidden = !text;
    target.classList.toggle('field-hint--warn', tone === 'warn');
    target.classList.toggle('field-hint--ok', tone === 'ok');
}

/**
 * Délègue les clics sur les boutons `data-action` de `root`.
 * Chaque gestionnaire reçoit le bouton cliqué ; les actions inconnues sont ignorées,
 * ce qui permet à plusieurs délégations de cohabiter sur la même racine.
 *
 * @param {Record<string, (button: HTMLElement) => void>} handlers
 */
export function onAction(root, handlers) {
    root.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (!button || !root.contains(button)) return;
        handlers[button.dataset.action]?.(button);
    });
}
