/** Point d'entrée : charge les monstres puis démarre l'application. */

import { App } from './app.js';
import { initDialogs } from './dialogs.js';
import { localPortrait, SOUL_STONES, trackedMonsters } from './model.js';
import { enableOffline } from './offline.js';
import { ProgressStore } from './store.js';

initDialogs();

try {
    const response = await fetch('monsters.json');
    if (!response.ok) throw new Error(`monsters.json : HTTP ${response.status}`);

    const monsters = trackedMonsters(await response.json())
        .map((monster) => ({ ...monster, img: localPortrait(monster.img) }));
    const portraits = monsters.map((monster) => monster.img).filter(Boolean);
    new App(document, monsters, new ProgressStore());

    const stoneIcons = portraits.length ? SOUL_STONES.map((stone) => stone.icon) : [];
    enableOffline([...stoneIcons, ...portraits]);
} catch (error) {
    document.querySelector('[data-ref="startupError"]').hidden = false;
    throw error;
}
