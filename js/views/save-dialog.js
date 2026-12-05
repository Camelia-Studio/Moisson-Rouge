import { refs, setHint } from '../dom.js';
import {
    SaveError,
    metamobQuestLabel,
    parseMetamobExport,
    parseSave,
    progressFromMetamob,
    serializeMetamob,
} from '../save.js';

const METAMOB_FILE = 'moisson-rouge-metamob.csv';

const COPIED_DELAY = 1500;

/** Fenêtre « Sauvegarde » : copier, charger, importer depuis Metamob, remettre à zéro. */
export class SaveDialog {
    #store;
    #monsters;
    #refs;
    /** Quêtes Ocre du dernier export Metamob lu. */
    #quests = [];

    /**
     * @param {HTMLDialogElement} root
     * @param {object[]} monsters
     */
    constructor(root, monsters, store) {
        this.root = root;
        this.#store = store;
        this.#monsters = monsters;
        this.#refs = refs(
            root,
            'save', 'copy',
            'load', 'loadButton', 'loadWarning', 'loadHint',
            'metamobFile', 'metamobChoice', 'metamobQuest', 'metamobImport', 'metamobWarning', 'metamobHint',
            'metamobExport', 'reset',
        );

        const r = this.#refs;
        r.copy.addEventListener('click', () => this.#copy());
        r.load.addEventListener('input', () => this.#onLoadInput());
        r.loadButton.addEventListener('click', () => this.#load());
        r.metamobFile.addEventListener('change', () => this.#readMetamob(r.metamobFile.files[0]));
        r.metamobImport.addEventListener('click', () => this.#importMetamob());
        r.metamobExport.addEventListener('click', () => this.#exportMetamob());
        r.reset.addEventListener('click', () => this.#reset());
    }

    /** Télécharge la progression au format d'import de Metamob. */
    #exportMetamob() {
        const text = serializeMetamob(this.#monsters, this.#store.progress);
        const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/csv;charset=utf-8' }));
        const link = Object.assign(document.createElement('a'), { href: url, download: METAMOB_FILE });
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    update() {
        this.#refs.save.value = this.#store.saveText;
    }

    async #copy() {
        const { save, copy } = this.#refs;
        try {
            await navigator.clipboard.writeText(save.value);
        } catch {
            // Presse-papiers indisponible (page non sécurisée, refus) : ancienne méthode.
            save.select();
            document.execCommand('copy');
        }
        copy.textContent = 'Copiée !';
        setTimeout(() => {
            copy.textContent = 'Copier';
        }, COPIED_DELAY);
    }

    #onLoadInput() {
        const filled = this.#refs.load.value.trim() !== '';
        this.#refs.loadButton.disabled = !filled;
        this.#refs.loadWarning.hidden = !filled;
        setHint(this.#refs.loadHint, '');
    }

    #load() {
        try {
            this.#store.replaceProgress(parseSave(this.#refs.load.value));
            this.#refs.load.value = '';
            this.#onLoadInput();
            setHint(this.#refs.loadHint, 'Sauvegarde chargée.', 'ok');
        } catch (error) {
            this.#showError(this.#refs.loadHint, error);
        }
    }

    async #readMetamob(file) {
        this.#setQuests([]);
        setHint(this.#refs.metamobHint, '');
        if (!file) return;

        try {
            this.#setQuests(parseMetamobExport(await file.text()));
        } catch (error) {
            this.#showError(this.#refs.metamobHint, error);
        }
    }

    #setQuests(quests) {
        this.#quests = quests;
        this.#refs.metamobQuest.replaceChildren(
            ...quests.map((quest, index) => new Option(metamobQuestLabel(quest), String(index))),
        );
        this.#refs.metamobChoice.hidden = quests.length === 0;
        this.#refs.metamobWarning.hidden = quests.length === 0;
    }

    #importMetamob() {
        const quest = this.#quests[Number(this.#refs.metamobQuest.value)];
        if (!quest) return;

        const { progress, simultaneous, matched, currentStep } = progressFromMetamob(quest, this.#monsters);
        this.#store.replaceProgress(progress, simultaneous);

        const finished = currentStep > 1 ? `, étapes 1 à ${currentStep - 1} marquées comme terminées.` : '.';
        setHint(this.#refs.metamobHint, `${matched} monstres importés sur ${this.#monsters.length}${finished}`, 'ok');
        this.#setQuests([]);
        this.#refs.metamobFile.value = '';
    }

    #reset() {
        if (!confirm('Dernière chance ! Toute ta progression sera effacée.')) return;
        this.#store.reset();
        this.root.close();
    }

    /** Affiche les erreurs prévues ; les autres sont des bugs, laissés visibles dans la console. */
    #showError(target, error) {
        if (!(error instanceof SaveError)) {
            setHint(target, 'Une erreur inattendue est survenue.');
            throw error;
        }
        setHint(target, error.message);
    }
}
