/**
 * Formats d'échange de la progression : la sauvegarde texte de l'outil et
 * l'export JSON de Metamob. Fonctions pures, sans état ni accès au DOM.
 */

import { normalize } from './model.js';

/** Erreur affichable telle quelle à l'utilisateur. */
export class SaveError extends Error {
    name = 'SaveError';
}

/**
 * Sauvegarde texte : les paires « id,captures » mises bout à bout, séparées
 * par des virgules (« 251,2,182,1 »). C'est le format qu'affichait la version
 * AngularJS : il doit rester lisible par les deux versions.
 */
export function serializeSave(progress) {
    return [...progress]
        .filter(([, count]) => count > 0)
        .map(([id, count]) => `${id},${count}`)
        .join(',');
}

/**
 * Lit une sauvegarde texte. Tout ce qui n'est pas une paire de nombres est ignoré,
 * ce qui tolère les espaces et retours à la ligne d'un copier-coller.
 *
 * @returns {Map<number, number>}
 * @throws {SaveError} si le texte ne contient aucune paire.
 */
export function parseSave(text) {
    const pairs = String(text ?? '').match(/\d+\s*,\s*\d+/g);
    if (!pairs) {
        throw new SaveError('Cette sauvegarde est vide ou illisible.');
    }

    return new Map(pairs.map((pair) => pair.split(',').map(Number)));
}

/**
 * Lit un export Metamob et renvoie ses quêtes du Dofus Ocre.
 *
 * @throws {SaveError} si le fichier n'est pas un export Metamob ou n'a pas de quête Ocre.
 */
export function parseMetamobExport(json) {
    let data;
    try {
        data = JSON.parse(json);
    } catch {
        throw new SaveError("Ce fichier n'est pas un export Metamob valide.");
    }

    const quests = (data?.quests ?? []).filter(
        (quest) => quest?.quest_type?.slug === 'ocre' && Array.isArray(quest.monsters),
    );
    if (!quests.length) {
        throw new SaveError('Aucune quête du Dofus Ocre trouvée dans ce fichier.');
    }
    return quests;
}

/**
 * Export texte pour l'import de Metamob : une ligne « NOM,QUANTITÉ » par
 * monstre, sans en-tête. Un nom contenant une virgule passerait au point-virgule,
 * l'autre séparateur accepté par Metamob.
 */
export function serializeMetamob(monsters, progress) {
    return monsters
        .map((monster) => {
            const separator = monster.name.includes(',') ? ';' : ',';
            return `${monster.name}${separator}${progress.get(monster.id) ?? 0}`;
        })
        .join('\n');
}

/** Libellé d'une quête Metamob dans la liste de choix. */
export function metamobQuestLabel(quest) {
    const owner = [quest.server, quest.character_name].filter(Boolean).join(' · ');
    const count = quest.parallel_quests;
    return `${owner} — étape ${quest.current_step}, ${count} ${count > 1 ? 'quêtes' : 'quête'}`;
}

/**
 * Convertit une quête Metamob en progression pour nos monstres.
 *
 * Les monstres sont rapprochés par nom, dans n'importe quelle langue fournie
 * par Metamob. Metamob remet à 0 les monstres des étapes déjà validées : tout
 * ce qui précède l'étape en cours est donc considéré comme complet.
 *
 * @returns {{ progress: Map<number, number>, simultaneous: number, matched: number, currentStep: number }}
 */
export function progressFromMetamob(quest, monsters) {
    const quantities = new Map();
    for (const monster of quest.monsters) {
        const names = typeof monster.name === 'string' ? [monster.name] : Object.values(monster.name ?? {});
        const quantity = Math.max(0, Number(monster.quantity) || 0);
        names.forEach((name) => quantities.set(normalize(name), quantity));
    }

    const simultaneous = Math.max(1, Number(quest.parallel_quests) || 1);
    const currentStep = Number(quest.current_step) || 1;
    const progress = new Map();
    let matched = 0;

    for (const monster of monsters) {
        const key = normalize(monster.name);
        let count = 0;
        if (quantities.has(key)) {
            count = quantities.get(key);
            matched++;
        }
        if (monster.step < currentStep) count = Math.max(count, simultaneous);
        progress.set(monster.id, count);
    }

    return { progress, simultaneous, matched, currentStep };
}
