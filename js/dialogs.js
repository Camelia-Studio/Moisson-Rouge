/**
 * Fenêtres <dialog> natives, sans état propre :
 *   - un bouton `data-open-dialog="id"` ouvre la fenêtre `#id` ;
 *   - un bouton `data-close-dialog` ferme la fenêtre qui le contient ;
 *   - un clic sur le fond assombri ferme la fenêtre.
 */
export function initDialogs(root = document) {
    root.addEventListener('click', (event) => {
        const opener = event.target.closest('[data-open-dialog]');
        if (opener) {
            const dialog = document.getElementById(opener.dataset.openDialog);
            if (dialog && !dialog.open) dialog.showModal();
            return;
        }

        if (event.target.closest('[data-close-dialog]')) {
            event.target.closest('dialog')?.close();
            return;
        }

        // Le fond d'un <dialog> modal est le <dialog> lui-même : le clic n'a touché aucun enfant.
        if (event.target instanceof HTMLDialogElement) {
            event.target.close();
        }
    });
}
