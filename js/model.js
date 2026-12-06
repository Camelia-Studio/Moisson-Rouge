/**
 * Calculs sur les monstres de la quête, sans état ni accès au DOM.
 *
 * Un monstre vient tel quel de monsters.json :
 *   { id, monsterId?, name, step, type: 'boss' | 'archi' | 'monstre', level, img?, zones?: string[], areas?: Record<string, string[]> }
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

/** Chemin d'un portrait publié avec le catalogue PyDofus3. */
export function localPortrait(path) {
    return typeof path === 'string' && /^img\/monsters\/\d+\.png$/.test(path) ? path : undefined;
}

/** Copie triée par nom, pour la vue « A → Z ». */
export function sortByName(monsters) {
    return [...monsters].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Les clés des zones principales et des sous-zones suivent l'ordre alphabétique. */
function groupZones(monsters) {
    const areas = new Map();
    for (const monster of monsters) {
        // Les anciens catalogues en cache ne contiennent que les noms des sous-zones.
        const locations = monster.areas ?? { 'Zone principale inconnue': monster.zones ?? [] };
        for (const [area, zones] of Object.entries(locations)) {
            for (const zone of zones) {
                if (!areas.has(area)) areas.set(area, new Map());
                const groups = areas.get(area);
                if (!groups.has(zone)) groups.set(zone, []);
                groups.get(zone).push(monster);
            }
        }
    }

    const byName = ([a], [b]) => a.localeCompare(b, 'fr');
    return new Map([...areas].sort(byName).map(([area, zones]) => [area, new Map([...zones].sort(byName))]));
}

/**
 * Regroupe les monstres par zone principale puis sous-zone, ou par étape en ordre numérique.
 * @returns {Map<string, Map<string, object[]>> | Map<string, object[]>}
 */
export function groupMonsters(monsters, by) {
    if (by === 'zone') return groupZones(monsters);
    if (by !== 'step') throw new Error(`Regroupement inconnu : ${by}`);

    const groups = new Map();
    for (const monster of monsters) {
        if (!(monster.step > 0)) continue;
        const step = String(monster.step);
        if (!groups.has(step)) groups.set(step, []);
        groups.get(step).push(monster);
    }
    return new Map([...groups].sort(([a], [b]) => a - b));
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
 * Pierres d'âme du jeu, de la plus faible à la plus forte. Une pierre capture
 * un monstre dont le niveau ne dépasse pas sa puissance.
 */
export const SOUL_STONES = [
    { id: 'petite', itemId: 9686, name: "Petite pierre d'âme", power: 50 },
    { id: 'moyenne', itemId: 9687, name: "Moyenne pierre d'âme", power: 100 },
    { id: 'grande', itemId: 9688, name: "Grande pierre d'âme", power: 150 },
    { id: 'enorme', itemId: 9689, name: "Énorme pierre d'âme", power: 190 },
    { id: 'gigantesque', itemId: 9690, name: "Gigantesque pierre d'âme", power: 1000 },
].map((stone) => ({ ...stone, icon: `img/stones/${stone.itemId}.png` }));

/** La plus petite pierre capable de capturer un monstre de ce niveau, ou null si le niveau est inconnu. */
export function soulStoneFor(level) {
    if (!Number.isFinite(level)) return null;
    return SOUL_STONES.find((stone) => level <= stone.power) ?? SOUL_STONES.at(-1);
}

/**
 * Pierres d'âme encore nécessaires pour un ensemble de monstres : une par
 * capture manquante, de la plus petite puissance suffisante pour ce monstre.
 * `unknown` compte les captures de monstres dont le niveau n'est pas connu.
 *
 * @returns {{ total: number, stones: { stone: object, count: number }[], unknown: number }}
 */
export function soulStonesNeeded(monsters, progress, simultaneous) {
    const counts = new Map();
    let total = 0;
    let unknown = 0;
    for (const monster of monsters) {
        const missing = simultaneous - Math.min(countOf(progress, monster), simultaneous);
        if (missing <= 0) continue;
        total += missing;
        const stone = soulStoneFor(monster.level);
        if (stone) counts.set(stone, (counts.get(stone) ?? 0) + missing);
        else unknown += missing;
    }

    const stones = SOUL_STONES.filter((stone) => counts.has(stone)).map((stone) => ({ stone, count: counts.get(stone) }));
    return { total, stones, unknown };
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
