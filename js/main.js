/** Point d'entrée : charge les monstres puis démarre l'application. */

import { App } from './app.js';
import { initDialogs } from './dialogs.js';
import { SOUL_STONES, trackedMonsters } from './model.js';
import { enableOffline } from './offline.js';
import { ProgressStore } from './store.js';

initDialogs();

try {
    const response = await fetch('monsters.json');
    if (!response.ok) throw new Error(`monsters.json : HTTP ${response.status}`);

    const monsters = trackedMonsters(await response.json());
    new App(document, monsters, new ProgressStore());

    enableOffline([...SOUL_STONES.map((stone) => stone.icon), ...monsters.map((monster) => monster.img).filter(Boolean)]);
} catch (error) {
    document.querySelector('[data-ref="startupError"]').hidden = false;
    throw error;
}
