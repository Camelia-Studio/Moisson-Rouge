/** Point d'entrée : charge les monstres puis démarre l'application. */

import { App } from './app.js';
import { initDialogs } from './dialogs.js';
import { trackedMonsters } from './model.js';
import { ProgressStore } from './store.js';

initDialogs();

try {
    const response = await fetch('monsters.json');
    if (!response.ok) throw new Error(`monsters.json : HTTP ${response.status}`);

    new App(document, trackedMonsters(await response.json()), new ProgressStore());
} catch (error) {
    document.querySelector('[data-ref="startupError"]').hidden = false;
    throw error;
}
