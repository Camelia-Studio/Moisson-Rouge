const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Coordonnées, en pixels HD, des seules tuiles qui coupent le cadre visible. */
export function visibleTiles(world, tileSize, level, { left, top, right, bottom }) {
    const reduction = 2 ** level;
    const width = Math.ceil(world.width / reduction);
    const height = Math.ceil(world.height / reduction);
    const unitX = tileSize * world.width / width;
    const unitY = tileSize * world.height / height;
    const tiles = [];

    for (let y = Math.max(0, Math.floor(top / unitY)); y < Math.ceil(Math.min(bottom, world.height) / unitY); y++) {
        for (let x = Math.max(0, Math.floor(left / unitX)); x < Math.ceil(Math.min(right, world.width) / unitX); x++) {
            tiles.push({
                level, x, y, left: x * unitX, top: y * unitY,
                width: Math.min(unitX, world.width - x * unitX),
                height: Math.min(unitY, world.height - y * unitY),
            });
        }
    }
    return tiles;
}

export class MapViewport {
    #view;
    #scene;
    #layer;
    #tileSize;
    #world;
    #x;
    #y;
    #scale;
    #minScale;
    #frame = 0;
    #tiles = new Map();
    #pointers = new Map();
    #dragged = false;
    #onRender;
    #onSelect;

    constructor(view, scene, layer, tileSize, { onRender, onSelect }) {
        this.#view = view;
        this.#scene = scene;
        this.#layer = layer;
        this.#tileSize = tileSize;
        this.#onRender = onRender;
        this.#onSelect = onSelect;

        new ResizeObserver(() => this.#schedule()).observe(view);
        view.addEventListener('keydown', (event) => this.#key(event));
        view.addEventListener('wheel', (event) => {
            // Le défilement de la page reste disponible tant que la carte n'a pas le focus.
            if (document.activeElement !== view || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1;
            this.#zoomAt(Math.exp(clamp(-event.deltaY * unit * 0.002, -1, 1)), event.clientX, event.clientY);
        }, { passive: false });
        view.addEventListener('pointerdown', (event) => {
            if (event.button !== 0 || this.#pointers.size >= 2) return;
            if (!this.#pointers.size) this.#dragged = false;
            this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            event.target.setPointerCapture(event.pointerId);
            if (event.pointerType === 'mouse') view.focus({ preventScroll: true });
        });
        view.addEventListener('pointermove', (event) => this.#move(event));
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            view.addEventListener(type, (event) => {
                this.#pointers.delete(event.pointerId);
                if (!this.#pointers.size) view.classList.remove('is-dragging');
            });
        }
        view.addEventListener('click', (event) => {
            if (!this.#dragged) this.#onSelect(Number(event.target.closest('[data-map-zone]')?.dataset.mapZone));
        });
    }

    setWorld(world) {
        this.#world = world;
        this.#tiles.clear();
        this.#layer.replaceChildren();
        this.#minScale = 0;
        this.overview();
    }

    overview() {
        this.#x = this.#world.width / 2;
        this.#y = this.#world.height / 2;
        this.#scale = this.#minScale;
        this.#schedule();
    }

    reveal({ left, top, right, bottom }) {
        this.#x = (left + right) / 2;
        this.#y = (top + bottom) / 2;
        this.#scale = Math.max(this.#minScale, Math.min(1, this.#view.clientWidth * 0.72 / (right - left),
            this.#view.clientHeight * 0.72 / (bottom - top)));
        this.#schedule();
    }

    zoom(factor) {
        const bounds = this.#view.getBoundingClientRect();
        this.#zoomAt(factor, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    }

    refresh() {
        for (const [key, image] of this.#tiles) {
            if (image.dataset.failed) {
                image.remove();
                this.#tiles.delete(key);
            }
        }
        this.#schedule();
    }

    #zoomAt(factor, x, y) {
        if (!this.#scale) return;
        const bounds = this.#view.getBoundingClientRect();
        const scale = clamp(this.#scale * factor, this.#minScale, 1);
        const delta = 1 / this.#scale - 1 / scale;
        this.#x += (x - bounds.left - bounds.width / 2) * delta;
        this.#y += (y - bounds.top - bounds.height / 2) * delta;
        this.#scale = scale;
        this.#schedule();
    }

    #pan(dx, dy) {
        if (!this.#scale) return;
        this.#x -= dx / this.#scale;
        this.#y -= dy / this.#scale;
        this.#schedule();
    }

    #move(event) {
        const previous = this.#pointers.get(event.pointerId);
        if (!previous) return;
        const x = event.clientX, y = event.clientY;
        const other = [...this.#pointers].find(([id]) => id !== event.pointerId)?.[1];
        const dx = x - previous.x, dy = y - previous.y;
        if (!other && !this.#dragged && Math.hypot(dx, dy) < 4) return;

        this.#pointers.set(event.pointerId, { x, y });
        this.#dragged = true;
        this.#view.classList.add('is-dragging');
        if (other) {
            const before = Math.hypot(previous.x - other.x, previous.y - other.y);
            const after = Math.hypot(x - other.x, y - other.y);
            this.#pan(dx / 2, dy / 2);
            if (before && after) this.#zoomAt(after / before, (x + other.x) / 2, (y + other.y) / 2);
        } else {
            this.#pan(dx, dy);
        }
    }

    #key(event) {
        switch (event.key) {
            case 'ArrowLeft': this.#pan(80, 0); break;
            case 'ArrowRight': this.#pan(-80, 0); break;
            case 'ArrowUp': this.#pan(0, 80); break;
            case 'ArrowDown': this.#pan(0, -80); break;
            case '+': case '=': this.zoom(2); break;
            case '-': this.zoom(0.5); break;
            case 'Home': this.overview(); break;
            default: return;
        }
        event.preventDefault();
    }

    #schedule() {
        if (this.#frame) return;
        this.#frame = requestAnimationFrame(() => {
            this.#frame = 0;
            this.#render();
        });
    }

    #render() {
        const width = this.#view.clientWidth, height = this.#view.clientHeight;
        if (!width || !height || !this.#world) return;

        const world = this.#world;
        const previousMin = this.#minScale;
        this.#minScale = Math.min(1, (width - 24) / world.width, (height - 24) / world.height);
        if (this.#scale === previousMin) {
            this.#x = world.width / 2;
            this.#y = world.height / 2;
            this.#scale = this.#minScale;
        }
        const scale = this.#scale = Math.max(this.#scale, this.#minScale);
        const padX = Math.min(width / (2 * scale), world.width / 2);
        const padY = Math.min(height / (2 * scale), world.height / 2);
        this.#x = clamp(this.#x, padX, world.width - padX);
        this.#y = clamp(this.#y, padY, world.height - padY);
        this.#scene.style.transform = `translate(${width / 2 - this.#x * scale}px, ${height / 2 - this.#y * scale}px) scale(${scale})`;

        const frame = {
            left: this.#x - width / (2 * scale), top: this.#y - height / (2 * scale),
            right: this.#x + width / (2 * scale), bottom: this.#y + height / (2 * scale),
        };
        const level = clamp(Math.floor(-Math.log2(scale * window.devicePixelRatio)), 0, world.maxLevel);
        const tiles = visibleTiles(world, this.#tileSize, world.maxLevel, frame);
        if (level !== world.maxLevel) tiles.push(...visibleTiles(world, this.#tileSize, level, frame));
        const keys = new Set(tiles.map(({ level, x, y }) => `${level}/${x}-${y}`));
        for (const [key, image] of this.#tiles) {
            if (keys.has(key)) continue;
            image.remove();
            this.#tiles.delete(key);
        }
        for (const tile of tiles) this.#addTile(tile);
        this.#report();
    }

    #addTile({ level, x, y, left, top, width, height }) {
        const key = `${level}/${x}-${y}`;
        if (this.#tiles.has(key)) return;

        const image = document.createElement('img');
        image.className = 'map-tile';
        if (level === this.#world.maxLevel) image.classList.add('map-tile--overview');
        image.alt = '';
        image.draggable = false;
        image.decoding = 'async';
        Object.assign(image.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
        image.addEventListener('error', () => {
            if (!image.isConnected) return;
            image.dataset.failed = 'true';
            this.#report();
        }, { once: true });
        image.src = `img/map/${this.#world.id}/${key}.webp?v=${this.#world.version}`;
        this.#tiles.set(key, image);
        this.#layer.append(image);
    }

    #report() {
        this.#onRender({
            canZoomIn: this.#scale < 1,
            canZoomOut: this.#scale > this.#minScale,
            hasMissingTiles: [...this.#tiles.values()].some((image) => image.dataset.failed),
        });
    }
}
