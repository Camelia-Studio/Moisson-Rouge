import { element, onAction, refs } from '../dom.js';
import { MapViewport } from '../map-viewport.js';
import { matches, sortByName } from '../model.js';
import { bindRowActions, MonsterRow } from './monster-row.js';

const SVG = 'http://www.w3.org/2000/svg';
const zoneLabel = ({ name, area }) => name === area ? name : `${name} · ${area}`;

export class HuntMap {
    #store;
    #refs;
    #monsters;
    #worlds;
    #world;
    #viewport;
    #paths = new Map();
    #selected = null;
    #offMap;
    #activeZoneIds;
    #lastQuery = '';
    #rows = [];

    constructor(root, monsters, store) {
        this.#store = store;
        this.#monsters = new Map(monsters.filter((monster) => monster.type === 'archi')
            .map((monster) => [monster.monsterId, monster]));
        this.#refs = refs(root, 'mapStatus', 'mapRetry', 'mapContent', 'worldChoice', 'zoneChoice', 'mapViewport',
            'mapScene', 'mapTiles', 'mapZones', 'zoomIn', 'zoomOut', 'mapMissing', 'mapDetails', 'mapDetailsLink',
            'mapResults', 'mapList');

        const { worldChoice, zoneChoice, mapList } = this.#refs;
        worldChoice.addEventListener('change', () => {
            this.#openWorld(this.#worlds.find((world) => world.id === Number(worldChoice.value)));
            this.update();
        });
        zoneChoice.addEventListener('change', () => this.#select(Number(zoneChoice.value), true));
        bindRowActions(mapList, store);
        onAction(root, {
            retryMap: () => this.#load(),
            mapZoomIn: () => this.#viewport.zoom(2),
            mapZoomOut: () => this.#viewport.zoom(0.5),
            mapOverview: () => {
                this.#viewport.overview();
                this.#viewport.refresh();
            },
        });
        window.addEventListener('online', () => this.#viewport?.refresh());
        this.#load();
    }

    async #load() {
        const ui = this.#refs;
        ui.mapStatus.textContent = 'Chargement de la carte…';
        ui.mapRetry.hidden = true;

        try {
            const response = await fetch('map.json');
            if (!response.ok) throw new Error(`map.json : HTTP ${response.status}`);
            const { worlds, tileSize } = await response.json();
            this.#worlds = worlds.map((world) => ({
                ...world,
                zones: world.zones.map((zone) => ({
                    ...zone, monsters: sortByName(zone.monsters.map((id) => this.#monsters.get(id)).filter(Boolean)),
                })).filter((zone) => zone.monsters.length)
                    .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
            })).filter((world) => world.zones.length);
            if (!this.#worlds.length) throw new Error('Aucune sous-zone associée au catalogue.');
            const mapped = new Set(this.#worlds.flatMap((world) => world.zones.flatMap((zone) => zone.monsters)));
            this.#offMap = [...this.#monsters.values()].filter((monster) => !mapped.has(monster));

            this.#viewport = new MapViewport(ui.mapViewport, ui.mapScene, ui.mapTiles, tileSize, {
                onRender: ({ canZoomIn, canZoomOut, hasMissingTiles }) => {
                    ui.zoomIn.disabled = !canZoomIn;
                    ui.zoomOut.disabled = !canZoomOut;
                    ui.mapMissing.hidden = !hasMissingTiles;
                },
                onSelect: (id) => this.#select(id, false),
            });
            for (const world of this.#worlds) ui.worldChoice.add(new Option(world.name, world.id));
            this.#openWorld(this.#worlds[0]);
            ui.mapStatus.hidden = true;
            ui.mapContent.hidden = false;
            this.update();
        } catch (error) {
            ui.mapStatus.textContent = 'Impossible de charger la carte.';
            ui.mapStatus.hidden = false;
            ui.mapRetry.hidden = false;
            console.error(error);
        }
    }

    #openWorld(world) {
        this.#world = world;
        this.#refs.worldChoice.value = world.id;
        this.#refs.mapZones.setAttribute('viewBox', `0 0 ${world.width} ${world.height}`);
        this.#refs.mapZones.setAttribute('width', world.width);
        this.#refs.mapZones.setAttribute('height', world.height);
        this.#selected = null;
        this.#activeZoneIds = null;
        this.#paths.clear();

        for (const zone of world.zones) {
            const path = document.createElementNS(SVG, 'path');
            path.dataset.mapZone = zone.id;
            path.setAttribute('d', zone.rings.map((ring) => `M${ring.map((point) => point.join(',')).join('L')}Z`).join(''));
            const title = document.createElementNS(SVG, 'title');
            title.textContent = zoneLabel(zone);
            path.append(title);
            this.#paths.set(zone.id, path);
        }
        this.#refs.mapZones.replaceChildren(...this.#paths.values());
        this.#viewport.setWorld(world);
    }

    update() {
        if (!this.#world) return;
        const { zoneChoice, mapResults, mapDetails, mapDetailsLink } = this.#refs;
        const query = this.#store.query.trim();
        const zoneQuery = this.#store.zoneQuery.trim();
        const searchKey = `${query}\n${zoneQuery}`;
        const hide = this.#store.hidesCompleted('map');
        const matchesMonster = (monster) => matches(monster.name, query)
            && (!hide || this.#store.countOf(monster.id) < this.#store.simultaneous);
        const listZones = (world) => world.zones.filter((zone) => matches(`${zone.name} ${zone.area}`, zoneQuery)
            && zone.monsters.some(matchesMonster));

        let zones = listZones(this.#world);
        if ((query || zoneQuery) && searchKey !== this.#lastQuery && !zones.length) {
            const other = this.#worlds.find((world) => listZones(world).length);
            if (other) {
                this.#openWorld(other);
                zones = listZones(other);
            }
        }
        this.#lastQuery = searchKey;

        const zoneIds = zones.map((zone) => zone.id).join(',');
        const visible = new Set(zones.map((zone) => zone.id));
        if (this.#selected && !visible.has(this.#selected.id)) this.#selected = null;
        if (zoneIds !== this.#activeZoneIds || zoneChoice.options.length === 0) {
            this.#activeZoneIds = zoneIds;
            zoneChoice.replaceChildren(new Option('Choisir une sous-zone…', ''),
                ...zones.map((zone) => new Option(zoneLabel(zone), zone.id)));
            zoneChoice.disabled = !zones.length;
        }
        zoneChoice.value = this.#selected?.id ?? '';
        for (const [id, path] of this.#paths) {
            path.toggleAttribute('hidden', !visible.has(id));
            path.classList.toggle('is-selected', id === this.#selected?.id);
        }

        const monsters = this.#selected?.monsters.filter(matchesMonster) ?? [];
        const complete = monsters.filter((monster) => this.#store.countOf(monster.id) >= this.#store.simultaneous).length;
        const mapCount = new Set(zones.flatMap((zone) => zone.monsters.filter(matchesMonster))).size;
        const matchingOffMap = this.#offMap.filter((monster) => matchesMonster(monster)
            && (!zoneQuery || monster.zones?.some((zone) => matches(zone, zoneQuery))));
        mapDetails.textContent = this.#selected ? zoneLabel(this.#selected) : 'Sous-zones de chasse';
        mapDetailsLink.hidden = !this.#selected;
        mapResults.textContent = this.#selected
            ? (hide ? `${monsters.length} à capturer` : `${complete} / ${monsters.length} capturés`)
            : this.#summary(zones.length, mapCount, (query || zoneQuery) ? matchingOffMap : []);
        this.#updateRows(monsters);
    }

    #summary(zones, count, offMap) {
        if (count) return `${zones} sous-zone${zones > 1 ? 's' : ''} · ${count} archimonstre${count > 1 ? 's' : ''}`;
        if (!offMap.length) return 'Aucun résultat sur cette carte.';
        const areas = [...new Set(offMap.flatMap((monster) => monster.zones ?? []))];
        return areas.length ? `Sous-zone sans contour disponible · ${areas.join(', ')}` : 'Aucune sous-zone disponible.';
    }

    #select(id, reveal) {
        this.#selected = this.#world.zones.find((zone) => zone.id === id) ?? null;
        this.update();
        if (!reveal || !this.#selected) return;

        const points = this.#selected.rings.flat();
        const x = points.map(([x]) => x), y = points.map(([, y]) => y);
        this.#viewport.reveal({ left: Math.min(...x), top: Math.min(...y), right: Math.max(...x), bottom: Math.max(...y) });
    }

    #updateRows(monsters) {
        const list = this.#refs.mapList;
        if (this.#rows.length !== monsters.length || this.#rows.some((row, i) => row.monster !== monsters[i])) {
            this.#rows = monsters.map((monster) => new MonsterRow(monster, { showStep: false, showZones: false }));
            list.replaceChildren(...this.#rows.map((row) => row.element));
        }
        list.hidden = !this.#rows.length;
        for (const row of this.#rows) row.update(this.#store.countOf(row.monster.id), this.#store.simultaneous);
    }
}
