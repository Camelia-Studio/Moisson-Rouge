/**
 * Calculs sur les monstres de la quête, sans état ni accès au DOM.
 *
 * Un monstre vient tel quel de monsters.json :
 *   { id, dofusdbId, name, step, type: 'boss' | 'archi', level?: number, img?: string, zones?: string[] }
 * La progression est une Map « id du monstre -> nombre de captures ».
 * `simultaneous` est le nombre de quêtes menées en parallèle : un monstre est
 * complet quand il a été capturé autant de fois.
 */

/** Types de monstres suivis par l'outil. */
export const TRACKED_TYPES = ['boss', 'archi'];

/** Texte en minuscules, sans accents, pour les recherches. */
export function normalize(text) {
    return String(text ?? '')
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();
}

/** Vrai si `text` contient `query` (casse et accents ignorés). Une recherche vide correspond à tout. */
export function matches(text, query) {
    return !query || normalize(text).includes(normalize(query));
}

/** Ne garde que les monstres suivis, dans l'ordre de monsters.json (celui des vues groupées). */
export function trackedMonsters(monsters) {
    return monsters.filter((monster) => TRACKED_TYPES.includes(monster.type));
}

/** Copie triée par nom, pour la vue « A → Z ». */
export function sortByName(monsters) {
    return [...monsters].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/**
 * Regroupe les monstres par zone ou par étape.
 * Les zones gardent l'ordre de première apparition, les étapes l'ordre numérique.
 * Les clés sont toujours des chaînes, comme celles mémorisées pour le repli.
 *
 * @returns {Map<string, object[]>}
 */
export function groupMonsters(monsters, by) {
    const groups = new Map();
    const add = (key, monster) => {
        const list = groups.get(key) ?? [];
        list.push(monster);
        groups.set(key, list);
    };

    for (const monster of monsters) {
        if (by === 'zone') {
            (monster.zones ?? []).forEach((zone) => add(zone, monster));
        } else if (by === 'step') {
            if (monster.step > 0) add(String(monster.step), monster);
        } else {
            throw new Error(`Regroupement inconnu : ${by}`);
        }
    }

    if (by === 'step') {
        return new Map([...groups].sort(([a], [b]) => a - b));
    }
    return groups;
}

/** Captures d'un monstre (0 s'il n'apparaît pas dans la progression). */
export function countOf(progress, monster) {
    return progress.get(monster.id) ?? 0;
}

/** 'complete', 'partial' ou 'none' selon les captures d'un monstre. */
export function monsterStatus(count, simultaneous) {
    if (count >= simultaneous) return 'complete';
    if (count > 0) return 'partial';
    return 'none';
}

/**
 * Progression d'un ensemble de monstres. Les captures en trop sur un monstre
 * ne comptent pas pour les autres.
 *
 * @returns {{ owned: number, total: number, percent: number, complete: boolean }}
 */
export function summarize(monsters, progress, simultaneous) {
    let owned = 0;
    for (const monster of monsters) {
        owned += Math.min(countOf(progress, monster), simultaneous);
    }
    const total = monsters.length * simultaneous;

    return {
        owned,
        total,
        percent: total === 0 ? 0 : Math.ceil((owned * 100) / total),
        complete: total > 0 && owned === total,
    };
}

/**
 * Pierres d'âme encore nécessaires pour un ensemble de monstres : une par
 * capture manquante, d'une puissance au moins égale au niveau du plus fort
 * monstre restant (`level` vaut null si aucun niveau n'est connu).
 *
 * @returns {{ count: number, level: number | null }}
 */
export function soulStonesNeeded(monsters, progress, simultaneous) {
    let count = 0;
    let level = null;
    for (const monster of monsters) {
        const missing = simultaneous - Math.min(countOf(progress, monster), simultaneous);
        if (missing <= 0) continue;
        count += missing;
        if (Number.isFinite(monster.level)) level = Math.max(level ?? 0, monster.level);
    }
    return { count, level };
}

/** Nombre d'étapes terminées sur le total, et le pourcentage correspondant. */
export function summarizeSteps(steps, progress, simultaneous) {
    let completed = 0;
    for (const monsters of steps.values()) {
        if (summarize(monsters, progress, simultaneous).complete) completed++;
    }
    const total = steps.size;

    return {
        completed,
        total,
        percent: total === 0 ? 0 : Math.ceil((completed * 100) / total),
    };
}
