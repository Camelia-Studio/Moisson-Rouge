#!/usr/bin/env python3
"""Construit la carte à partir du dossier Content extrait avec PyDofus3."""

import argparse
import json
import shutil
from collections import defaultdict
from hashlib import sha256
from math import ceil
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TILE_SIZE = 512
CLIENT_TILE_SIZE = 1024
QUALITY = 84


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_table(content, name):
    path = content / "Data" / f"{name.lower()}dataroot.json"
    if not path.is_file():
        path = content / "Data" / f"{name}DataRoot.asset"
    return {row["id"]: row for row in read_json(path)["objectsById"].values()}


def decode_shape(shape):
    """Chaque contour commence par une paire à laquelle le client ajoute 11000."""
    rings = []
    ring = []
    for x, y in zip(shape[::2], shape[1::2], strict=True):
        if x > 10000 and y > 10000:
            rings.append(ring)
            ring = []
            x, y = x - 11000, y - 11000
        if not ring or ring[-1] != (x, y):
            ring.append((x, y))
    rings.append(ring)

    rings = [ring[:-1] if ring[0] == ring[-1] else ring for ring in rings if len(ring) >= 3]
    rings = [ring for ring in rings if len(set(ring)) >= 3]
    # Des sous-zones éloignées contiennent parfois un carré parasite en [0, 0].
    origin = {(0, 0), (0, 1), (1, 0), (1, 1)}
    distant = [ring for ring in rings if all(max(abs(x), abs(y)) > 5 for x, y in ring)]
    if distant and all(ring in distant or set(ring) == origin for ring in rings):
        return distant
    return rings


def outline_cells(cells):
    """Contour d’un ensemble de maps, chacune couvrant le carré [x, x + 1] × [y, y + 1]."""
    # Comme dans les contours, une map parasite en [0, 0] accompagne parfois les sous-zones éloignées.
    if any(max(abs(x), abs(y)) > 5 for x, y in cells):
        cells = cells - {(0, 0)}
    edges = set()
    for x, y in cells:
        corners = [(x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1)]
        for edge in zip(corners, corners[1:] + corners[:1]):
            # Un côté partagé par deux maps voisines est parcouru dans les deux sens et disparaît.
            if edge[::-1] in edges:
                edges.remove(edge[::-1])
            else:
                edges.add(edge)

    following = defaultdict(list)
    for start, end in sorted(edges):
        following[start].append(end)
    rings = []
    while following:
        start = point = min(following)
        ring = []
        while True:
            ring.append(point)
            ends = following[point]
            following_point = ends.pop()
            if not ends:
                del following[point]
            point = following_point
            if point == start:
                break
        rings.append(ring)
    return rings


def collect_zones(content, catalog):
    worlds = read_table(content, "WorldMaps")
    areas = read_table(content, "Areas")
    superareas = read_table(content, "SuperAreas")
    subareas = read_table(content, "SubAreas")
    monsters = read_table(content, "Monsters")
    maps = read_table(content, "MapsInformation")
    texts = read_json(content / "I18n" / "i18n.json")

    # Une map sans fond de carte (worldMap = -1) est un intérieur, rattaché à la carte de sa sous-zone.
    cells = defaultdict(set)
    for map_info in maps.values():
        cells[map_info["subAreaId"], map_info["worldMap"]].add((map_info["posX"], map_info["posY"]))

    def name(row):
        text = row["nameId"]
        if not isinstance(text, dict):
            text = texts[str(text)]
        return text["fr"]

    base_zones = defaultdict(set)
    for monster in monsters.values():
        base_zones[monster["correspondingMiniBossId"]].update(monster["subareas"])

    targets = defaultdict(list)
    for monster in catalog:
        if monster["type"] != "archi":
            continue
        monster_id = monster["monsterId"]
        for zone_id in monsters[monster_id]["subareas"] or sorted(base_zones[monster_id]):
            targets[zone_id].append(monster_id)

    zones = defaultdict(list)
    for zone_id, ids in sorted(targets.items()):
        zone = subareas[zone_id]
        area = areas[zone["areaId"]]
        custom = zone["customWorldMapId"]
        world_id = custom if custom > 0 else area["worldmapId"] or superareas[area["superAreaId"]]["worldmapId"]
        world = worlds.get(world_id)
        # Les souterrains d’archimonstres sont masqués sur la carte du jeu (displayOnWorldMap = 0),
        # mais leurs maps sont bien placées sur le fond de carte : on les affiche quand même.
        if not world:
            continue
        shape = decode_shape(zone["shape"]) or outline_cells(cells[zone_id, world_id] | cells[zone_id, -1])
        rings = [
            [[round(world["origineX"] + x * world["mapWidth"], 1),
              round(world["origineY"] + y * world["mapHeight"], 1)] for x, y in ring]
            for ring in shape
        ]
        # Le datacenter contient aussi des contours de salles hors du fond de carte.
        rings = [ring for ring in rings if max(x for x, _ in ring) > 0 and max(y for _, y in ring) > 0
                 and min(x for x, _ in ring) < world["totalWidth"] and min(y for _, y in ring) < world["totalHeight"]]
        if rings:
            zones[world_id].append({"id": zone_id, "name": name(zone), "area": name(area), "rings": rings, "monsters": ids})

    order = sorted(zones, key=lambda world_id: (world_id != 1, name(worlds[world_id])))
    return [(worlds[world_id], name(worlds[world_id]), zones[world_id]) for world_id in order]


def import_tiles(source, destination, world):
    width, height = world["totalWidth"], world["totalHeight"]
    cols, rows = ceil(width / CLIENT_TILE_SIZE), ceil(height / CLIENT_TILE_SIZE)
    if len(list(source.glob("*.jpg"))) != cols * rows:
        raise ValueError(f"Nombre de tuiles HD inattendu dans {source}")

    max_level = 0
    while max(width, height) > TILE_SIZE * 2**max_level:
        max_level += 1

    fingerprint = sha256()
    with Image.new("RGB", (width, height)) as canvas:
        for index in range(cols * rows):
            y, x = divmod(index, cols)
            left, top = x * CLIENT_TILE_SIZE, y * CLIENT_TILE_SIZE
            needed = min(CLIENT_TILE_SIZE, width - left), min(CLIENT_TILE_SIZE, height - top)
            with Image.open(source / f"{index + 1}.jpg") as tile:
                # Certains bords sont complétés par le client jusqu’au multiple de 4 suivant.
                if any(not (size <= actual <= size + 3) for size, actual in zip(needed, tile.size)):
                    raise ValueError(f"Dimensions inattendues : {tile.filename} ({tile.size}, attendu {needed})")
                if tile.size == needed:
                    canvas.paste(tile, (left, top))
                else:
                    with tile.crop((0, 0, *needed)) as cropped:
                        canvas.paste(cropped, (left, top))

        for level in range(max_level + 1):
            directory = destination / str(level)
            directory.mkdir(parents=True)
            dimensions = ceil(width / 2**level), ceil(height / 2**level)
            # Chaque niveau est rééchantillonné depuis le fond HD, avant le découpage.
            image = canvas.resize(dimensions, Image.Resampling.LANCZOS) if level else canvas
            for y in range(0, image.height, TILE_SIZE):
                for x in range(0, image.width, TILE_SIZE):
                    path = directory / f"{x // TILE_SIZE}-{y // TILE_SIZE}.webp"
                    with image.crop((x, y, min(x + TILE_SIZE, image.width), min(y + TILE_SIZE, image.height))) as tile:
                        tile.save(path, quality=QUALITY, method=4)
                    fingerprint.update(path.read_bytes())
            if level:
                image.close()

    return {"width": width, "height": height, "maxLevel": max_level, "version": fingerprint.hexdigest()[:12]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("content", type=Path, help="Dossier Dofus_Data/StreamingAssets/Content extrait")
    parser.add_argument("--catalog", type=Path, default=ROOT / "monsters.json", help="Catalogue du même client")
    parser.add_argument("--output", type=Path, default=ROOT, help="Dossier cible pour map.json et img/map")
    options = parser.parse_args()
    catalog = read_json(options.catalog)
    world_zones = collect_zones(options.content, catalog)
    if not world_zones or world_zones[0][0]["id"] != 1:
        raise ValueError("La carte du Monde des Douze est introuvable.")

    images = options.output / "img"
    images.mkdir(parents=True, exist_ok=True)
    worlds = []
    with TemporaryDirectory(dir=images) as temporary:
        staging = Path(temporary) / "map"
        for world, name, zones in world_zones:
            world_id = world["id"]
            source = options.content / "Picto" / "Worldmaps" / "worldmaps" / str(world_id) / "1"
            tiles = import_tiles(source, staging / str(world_id), world)
            worlds.append({"id": world_id, "name": name, **tiles, "zones": zones})
            print(f"{name} : {len(zones)} sous-zone(s), {tiles['width']} × {tiles['height']} px", flush=True)

        destination = images / "map"
        if destination.exists():
            shutil.rmtree(destination)
        staging.rename(destination)
        data = json.dumps({"tileSize": TILE_SIZE, "worlds": worlds}, ensure_ascii=False, separators=(",", ":"))
        (options.output / "map.json").write_text(data + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
