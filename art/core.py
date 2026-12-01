"""Build the approved-style campus section, using PLATEAU rings in a common scene frame."""

import json
import math
import random
import re

import bpy
from mathutils import Vector
from mathutils.geometry import convex_hull_2d

from build import (
    ART,
    add_masonry,
    arch,
    block,
    build_annex,
    build_clock_tower,
    build_hall,
    disc,
    face_point,
    face_prism,
    frame_origin,
    inset,
    material,
    mesh,
    ordered_ccw,
    panel,
    pipe,
    prism,
    recess_batch,
    setup_render_scene,
    slab,
    tree,
)
from plateau import ROOT, project, read_lod2_surfaces

CORE_BUILDINGS = ("1", "2", "3", "4", "5", "6", "7", "8", "18", "21")


def outlines(data, recipe):
    by_number = {}
    for feature in data["features"]:
        properties = feature["properties"]
        match = re.match(r"Building ([\d-]+)", properties.get("label", ""))
        if feature["geometry"]["type"] != "Polygon" or properties.get("kind") != "building" or not match:
            continue
        number = match.group(1)
        rings = [
            [project(recipe, longitude, latitude) for longitude, latitude in ring[:-1]]
            for ring in feature["geometry"]["coordinates"]
        ]
        by_number.setdefault(number, []).append((rings, properties["height"], feature["id"]))
    missing = set(CORE_BUILDINGS).difference(by_number)
    if missing:
        raise ValueError(f"Missing PLATEAU building numbers: {sorted(missing)}")
    return by_number


def inside(point, ring):
    x, y = point
    result = False
    for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1]):
        if (b > y) != (d > y) and x < a + (c - a) * (y - b) / (d - b):
            result = not result
    return result


def in_building(point, rings):
    return inside(point, rings[0]) and not any(inside(point, hole) for hole in rings[1:])


def roof_center(rings):
    exterior = rings[0]
    left, right = min(x for x, _ in exterior), max(x for x, _ in exterior)
    bottom, top = min(y for _, y in exterior), max(y for _, y in exterior)
    middle = ((left + right) / 2, (bottom + top) / 2)
    if in_building(middle, rings):
        return middle
    candidates = [
        (left + (right - left) * i / 12, bottom + (top - bottom) * j / 12)
        for i in range(1, 12)
        for j in range(1, 12)
    ]
    return min(
        (point for point in candidates if in_building(point, rings)),
        key=lambda point: math.dist(point, middle),
    )


def cut_courtyard(wall, holes, bottom, top):
    for hole in holes:
        cutter = slab("PLATEAU courtyard cutter", hole, bottom - 1, top + 1)
        bpy.context.view_layer.objects.active = wall
        modifier = wall.modifiers.new("Cut open courtyard", "BOOLEAN")
        modifier.operation, modifier.solver, modifier.object = "DIFFERENCE", "EXACT", cutter
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter, do_unlink=True)


def roof_shell(name, rings, bottom, top, mat):
    outer, *holes = rings
    roof = slab(name, outer, bottom, top, mat)
    cut_courtyard(roof, holes, bottom, top)
    return roof


def face_edges(rings):
    for index, ring in enumerate(rings):
        ordered = ordered_ccw(ring)
        if index:
            ordered = list(reversed(ordered))
        for start, stop in zip(ordered, ordered[1:] + ordered[:1]):
            length = math.dist(start, stop)
            if length > 0.25:
                yield length, frame_origin(start, stop)


def facing_edge(edges, angle):
    direction = Vector((math.cos(math.radians(angle)), math.sin(math.radians(angle))))
    return max(
        (edge for edge in edges if edge[0] > 8),
        key=lambda edge: edge[0] * (1.0 + 1.8 * edge[1][2].dot(direction)),
    )


def facade_bays(config, edges, levels, height, materials):
    openings = []
    for length, frame in edges:
        if length < 4.4:
            continue
        bay = config["window"]
        count = max(1, math.floor((length - 1.0) / bay["spacing"]))
        step = (length - 0.95) / count
        for floor, level in enumerate(levels):
            if level + bay["height"] > height - 0.4:
                continue
            if floor and config["facade"] != "glass":
                face_prism(
                    "Stone floor ribbon",
                    frame,
                    panel(0, level - 0.33, length, 0.13),
                    0.005,
                    0.095,
                    materials["stone"],
                )
            for index in range(count):
                x = (index - (count - 1) / 2) * step
                window_shape = (
                    arch if config["landmark"] in {"historic", "aizu", "theatre"} and floor == 0 else panel
                )
                openings.append(
                    inset(
                        "Recessed facade bay",
                        frame,
                        window_shape,
                        x,
                        level,
                        min(bay["width"], step * 0.72),
                        bay["height"],
                        materials,
                        0.31,
                    )
                )
    return openings


def parapet(edges, height, mat):
    for length, frame in edges:
        if length > 1.2:
            face_prism("Roof parapet", frame, panel(0, height - 0.05, length, 0.68), -0.24, 0.14, mat)


def hip(rings, height, mat, trim, centre):
    edge = max(face_edges(rings[:1]), key=lambda item: item[0])[1][1]
    cross = Vector((-edge.y, edge.x))
    points = [Vector(point) - Vector(centre) for point in rings[0]]
    major, minor = [point.dot(edge) for point in points], [point.dot(cross) for point in points]
    # A principal-axis roof fits the main rectangle, while the stone eaves retain the full footprint.
    left, right = min(major) + 0.36, max(major) - 0.36
    front, back = min(minor) + 0.36, max(minor) - 0.36

    def corner(u, v, z):
        point = Vector(centre) + edge * u + cross * v
        return (point.x, point.y, z)

    peak = height + min(3.8, (back - front) * 0.20)
    low = [corner(u, v, height) for u, v in [(left, front), (right, front), (right, back), (left, back)]]
    ridge = [
        corner(left + (right - left) * 0.22, (front + back) / 2, peak),
        corner(right - (right - left) * 0.22, (front + back) / 2, peak),
    ]
    mesh(
        "Hipped standing-seam roof",
        low + ridge,
        [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4), (3, 2, 1, 0)],
        mat,
    )
    pipe("Ridge flashing", ridge, 0.12, trim)
    for index in range(1, 12):
        t = index / 12
        for a, b in [(0, 1), (3, 2)]:
            ends = [Vector(low[a]).lerp(Vector(low[b]), t), Vector(ridge[0]).lerp(Vector(ridge[1]), t)]
            pipe("Hand-spaced roof seams", [point + Vector((0, 0, 0.04)) for point in ends], 0.034, trim)
    return peak


def entry_canopy(frame, width, z, projection, stone, curve=False):
    corners = [(-width / 2, 0.04), (width / 2, 0.04)]
    if curve:
        corners += [
            (width / 2 * math.cos(math.pi * i / 16), projection * math.sin(math.pi * i / 16) + 0.05)
            for i in range(17)
        ]
    else:
        corners += [(width / 2, projection), (-width / 2, projection)]
    prism(
        "Entry canopy",
        [face_point(frame, x, z, depth) for x, depth in corners],
        [face_point(frame, x, z + 0.45, depth) for x, depth in corners],
        stone,
    )


def landmark_entry(kind, frame, width, materials):
    stone, glass = materials["stone"], materials["glass"]
    width = min(width * 0.65, 19)
    if kind == "historic":
        for bay in (-0.31, 0, 0.31):
            face_prism(
                "Historic arched entrance glazing",
                frame,
                arch(width * bay, 0.72, 2.25, 4.7),
                0.10,
                0.21,
                glass,
            )
        for edge in (-0.49, -0.16, 0.16, 0.49):
            face_prism(
                "History museum stone entrance pier",
                frame,
                panel(width * edge, 0, 0.58, 6.2),
                0.12,
                0.84,
                stone,
            )
        entry_canopy(frame, width, 5.6, 1.5, stone)
    elif kind == "aizu":
        face_prism(
            "Former library grand arch surround", frame, arch(0, 0.6, width * 0.47, 8.2), 0.12, 0.44, stone
        )
        face_prism(
            "Aizu Museum central glazed arch", frame, arch(0, 0.77, width * 0.39, 7.55), 0.28, 0.55, glass
        )
        for x in (-width * 0.37, width * 0.37):
            face_prism("Aizu pilaster", frame, panel(x, 0, 1.05, 10.0), 0.1, 0.52, stone)
    elif kind == "theatre":
        entry_canopy(frame, width, 5.2, 3.7, stone)
        for x in (-width * 0.43, -width * 0.17, width * 0.17, width * 0.43):
            face_prism("Tudor portico post", frame, panel(x, 0.14, 0.48, 5.1), 3.0, 3.45, stone)
        face_prism(
            "Timbered upper gable",
            frame,
            [(-width * 0.52, 9.2), (width * 0.52, 9.2), (0, 15.5)],
            0.23,
            0.85,
            stone,
        )
        for x in (-width * 0.29, -width * 0.14, 0, width * 0.14, width * 0.29):
            pipe(
                "Tudor gable upright",
                [
                    face_point(frame, x, 9.2, 0.89),
                    face_point(frame, x, 15.5 - 6.3 * abs(x) / (width * 0.52), 0.89),
                ],
                0.075,
                materials["roof"],
            )
        disc("Theatre gable medallion", frame, 0, 12.0, 1.03, 0.76, 0.27, materials["clock"])
    elif kind == "library":
        face_prism(
            "Central Library glazed entry", frame, panel(0, 0.65, width * 0.82, 6.2), 0.08, 0.44, glass
        )
        entry_canopy(frame, width, 6.85, 4.25, stone, curve=True)
        for step in range(4):
            face_prism(
                "Library forecourt steps",
                frame,
                panel(0, 0, width + 1.1, 0.24 * (step + 1)),
                0,
                3.9 - step * 0.60,
                stone,
            )
        for x in (-width * 0.32, 0, width * 0.32):
            face_prism(
                "Library glazed facade bronze mullion",
                frame,
                panel(x, 0.76, 0.15, 6.0),
                0.45,
                0.58,
                materials["roof"],
            )
    elif kind == "timber-entry":
        entry_canopy(frame, width * 0.72, 4.88, 3.0, stone, curve=True)
        for offset in range(-3, 4):
            x = width * offset / 9
            pipe(
                "Library timber screen rib",
                [
                    face_point(frame, x, 0.12, 1.35),
                    face_point(frame, x, 4.2, 1.10),
                    face_point(frame, x, 7.8, 0.16),
                ],
                0.17,
                materials["roof"],
            )


def campus_building(config, rings, height):
    colors = config["colors"]
    mat = {key: material(f"{config['number']} {key}", value) for key, value in colors.items()}
    if config["facade"] == "brick":
        bsdf = mat["wall"].node_tree.nodes.get("Principled BSDF")
        add_masonry(mat["wall"], bsdf, mat["wall"].diffuse_color)
    mat["stone"], mat["clock"] = mat["trim"], mat["trim"]
    base = config["baseHeight"]
    center = roof_center(rings)
    edges = list(face_edges(rings))
    outer_edges = list(face_edges(rings[:1]))
    roof_shell(f"{config['name']} · stone plinth", rings, 0.02, base, mat["trim"])
    wall = roof_shell(f"{config['name']} · structural walls", rings, base, height, mat["wall"])
    rooms = config["storeys"]
    usable = height - base - 1.7
    levels = [base + i * usable / rooms + 0.68 for i in range(rooms)]
    if config["landmark"] == "glass-podium":
        plinth = min(height * 0.24, 11.2)
        roof_shell("Restored masonry podium", rings, base - 0.04, plinth, mat["trim"])
        # Only the glazing above the masonry podium is cut into the main shell.
        levels = [floor for floor in levels if floor > plinth + 0.5]
        for length, frame in outer_edges:
            if length > 11:
                for index in range(int(length / 4.1)):
                    x = (index + 0.5) * length / max(1, int(length / 4.1)) - length / 2
                    face_prism(
                        "Podium historic tall window",
                        frame,
                        arch(x, base + 0.9, 1.3, 4.8),
                        0.10,
                        0.21,
                        mat["glass"],
                    )
                face_prism(
                    "Podium limestone cornice",
                    frame,
                    panel(0, plinth - 0.45, length, 0.54),
                    0.02,
                    0.36,
                    mat["trim"],
                )
    recess_batch(wall, facade_bays(config, edges, levels, height, mat))
    roof_shell("Capped roof slab", rings, height - 0.08, height + 0.02, mat["roof"])
    if config["roof"] == "hip" and not rings[1:]:
        roof_z = hip(rings, height, mat["roof"], mat["trim"], center)
    else:
        roof_z = height
        if config["roof"] != "flat":
            parapet(edges, height, mat["trim"])
        if all(
            in_building((center[0] + dx, center[1] + dy), rings)
            for dx, dy in [(-2, -2), (-2, 2), (2, -2), (2, 2)]
        ):
            block("Roof mechanical enclosure", *center, height, 3.7, 3.5, 1.24, mat["trim"])
            block("Roof mechanical cap", *center, height + 1.24, 3.95, 3.7, 0.19, mat["roof"])
    if config["landmark"] not in {"none", "glass-podium"}:
        length, frame = facing_edge(outer_edges, config["entranceBearing"])
        landmark_entry(config["landmark"], frame, length, mat)
    return (*center, roof_z + 0.35)


def founder_statue(x, y, materials):
    stone = materials["stoneShade"]
    bronze = material("Founder statue patinated bronze", "#554c3d")
    base = 1.85
    for size, height, z in [(4.2, 0.33, 0.02), (3.35, 0.24, 0.35), (2.55, 1.12, 0.59), (2.88, 0.16, 1.71)]:
        block("Founder statue stone pedestal", x, y, z, size, size * 0.85, height, stone)
    tiers = []
    for z, width, depth in [
        (0, 0.69, 0.58),
        (0.25, 0.84, 0.6),
        (1.15, 1.05, 0.65),
        (1.81, 1.38, 0.69),
        (2.18, 0.62, 0.55),
    ]:
        tiers.extend(
            (
                x + width * math.cos(i * math.tau / 10) / 2,
                y + depth * math.sin(i * math.tau / 10) / 2,
                base + z,
            )
            for i in range(10)
        )
    faces = [
        (i, t, j, k)
        for row in range(4)
        for n in range(10)
        for i, t, j, k in [
            (row * 10 + n, row * 10 + (n + 1) % 10, (row + 1) * 10 + (n + 1) % 10, (row + 1) * 10 + n)
        ]
    ]
    faces += [tuple(range(10)), tuple(range(40, 50))]
    mesh("Founder statue academic gown", tiers, faces, bronze)
    for dx, offset in [(-0.59, 0), (0.58, 0.04)]:
        pipe(
            "Bronze academic gown sleeve",
            [
                (x + dx * 0.8, y, base + 1.85),
                (x + dx * 1.15, y + 0.12, base + 1.33),
                (x + dx * 0.52, y + 0.35, base + 1.14 + offset),
            ],
            0.20,
            bronze,
        )
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.31, location=(x, y + 0.02, base + 2.43))
    bpy.context.object.name = "Founder statue stylized head"
    bpy.context.object.scale = (0.85, 0.88, 1.18)
    bpy.context.object.data.materials.append(bronze)
    block("Founder statue mortarboard", x, y, base + 2.69, 0.70, 0.67, 0.095, bronze)


def path_outline(path, width):
    points = [Vector(point) for point in path]
    directions = [(stop - start).normalized() for start, stop in zip(points, points[1:])]
    normals = [Vector((-direction.y, direction.x)) for direction in directions]
    offsets = []
    for index in range(len(points)):
        before = normals[max(0, index - 1)]
        after = normals[min(index, len(normals) - 1)]
        join = (before + after).normalized()
        offsets.append(join * width / (2 * max(0.7, join.dot(after))))
    left = [point + offset for point, offset in zip(points, offsets)]
    right = [point - offset for point, offset in zip(points, offsets)]
    return left + list(reversed(right))


def campus_perimeter(occupied):
    offsets = [Vector((math.cos(i * math.tau / 10), math.sin(i * math.tau / 10))) * 24 for i in range(10)]
    cloud = [Vector(point) + offset for rings in occupied for point in rings[0] for offset in offsets]
    return ordered_ccw([cloud[index] for index in convex_hull_2d(cloud)])


def clip_to_perimeter(ring, perimeter):
    output = [Vector(point) for point in ring]
    for first, last in zip(perimeter, perimeter[1:] + perimeter[:1]):
        edge = last - first

        def distance(point):
            offset = point - first
            return edge.x * offset.y - edge.y * offset.x

        incoming, output = output, []
        for a, b in zip(incoming, incoming[1:] + incoming[:1]):
            one, two = distance(a), distance(b)
            if (one >= 0) != (two >= 0):
                output.append(a.lerp(b, one / (one - two)))
            if two >= 0:
                output.append(b)
    return output


def road_and_greenery(data, recipe, occupied, materials):
    perimeter = campus_perimeter(occupied)
    min_x, min_y = min(x for x, _ in perimeter), min(y for _, y in perimeter)
    max_x, max_y = max(x for x, _ in perimeter), max(y for _, y in perimeter)
    cx, cy = (min_x + max_x) / 2, (min_y + max_y) / 2
    width, depth = max_x - min_x, max_y - min_y
    block("Seamless warm canvas", cx, cy, -0.9, width * 3, depth * 3, 0.55, materials["canvas"])
    # The edge is the footprint hull expanded for visual context.
    slab("Warm illustrated campus ground", perimeter, -0.33, -0.02, materials["plaza"])
    garden_rings = [
        [[139.71812, 35.71053], [139.71888, 35.71067], [139.71879, 35.71019], [139.71827, 35.71012]],
        [[139.71935, 35.70940], [139.72036, 35.70958], [139.72005, 35.70996], [139.71935, 35.70978]],
        [[139.72028, 35.70902], [139.72091, 35.70911], [139.72087, 35.70949], [139.72039, 35.70940]],
    ]
    greens = [[(-38, -26), (-29, -34), (20, -31), (28, -19), (26, 16), (-28, 18)]]
    greens.extend([[project(recipe, *point) for point in ring] for ring in garden_rings])
    greens.extend(
        [
            [(18, -94), (27, -104), (60, -150), (59, -164), (70, -162), (67, -143), (36, -97), (27, -85)],
            [(-105, -348), (-98, -343), (-70, -369), (-81, -386), (-100, -378)],
        ]
    )
    greens = [clipped for ring in greens if len(clipped := clip_to_perimeter(ring, perimeter)) >= 3]
    for index, ring in enumerate(greens):
        top = 0.025 + index * 0.0005
        slab("Sculpted lawn edge", ring, -0.012, top, materials["lawn"])
    for index, feature in enumerate(data["features"]):
        if feature["properties"]["kind"] != "road" or feature["geometry"]["type"] != "Polygon":
            continue
        ring = [project(recipe, *point) for point in feature["geometry"]["coordinates"][0][:-1]]
        if len(ring) < 3 or not any(min_x < x < max_x and min_y < y < max_y for x, y in ring):
            continue
        ring = clip_to_perimeter(ring, perimeter)
        if len(ring) < 3:
            continue
        top = 0.034 + index * 0.00002
        slab("PLATEAU pedestrian / street surface", ring, 0.028, top, materials["street"])
    # Connect the auditorium, quad and library with recognizably continuous walking routes.
    paths = [
        ([(1, -30), (6, -59), (27, -102), (46, -135), (65, -166), (73, -202), (82, -245)], 8.2),
        ([(23, -162), (-6, -179), (-38, -208), (-59, -243), (-75, -277), (-101, -319)], 6.8),
        ([(-89, -337), (-117, -349), (-143, -351), (-155, -360)], 9.2),
        ([(19, -99), (-10, -113), (-44, -133)], 7.5),
    ]
    for index, (path, width) in enumerate(paths):
        level = 0.051 + index * 0.005
        edge = clip_to_perimeter(path_outline(path, width + 1.6), perimeter)
        surface = clip_to_perimeter(path_outline(path, width), perimeter)
        if len(edge) >= 3 and len(surface) >= 3:
            slab("Beveled walkway edge", edge, 0.050, level + 0.020, materials["lawnEdge"])
            slab("Continuous ivory walkway", surface, level + 0.022, level + 0.029, materials["pavers"])

    rng = random.Random(7526)
    tree_pts = []
    rows = [
        ((-28, -28), (-8, -83), 7),
        ((24, -72), (53, -135), 8),
        ((42, -201), (15, -236), 7),
        ((-30, -154), (-52, -213), 7),
        ((-90, -246), (-57, -303), 8),
        ((-144, -321), (-173, -375), 7),
        ((15, -26), (9, -68), 5),
        ((49, -135), (75, -203), 8),
    ]
    for a, b, count in rows:
        for i in range(count):
            t = i / max(1, count - 1)
            tree_pts.append(tuple(a[k] + (b[k] - a[k]) * t + rng.uniform(-1.65, 1.65) for k in range(2)))
    for garden in greens:
        for _ in range(18):
            point = tuple(rng.uniform(min(p[i] for p in garden), max(p[i] for p in garden)) for i in range(2))
            if inside(point, garden):
                tree_pts.append(point)
    for x, y in tree_pts:
        if inside((x, y), perimeter) and not any(
            in_building((x + dx, y + dy), rings)
            for rings in occupied
            for dx, dy in [(0, 0), (-2, 0), (2, 0), (0, -2), (0, 2)]
        ):
            tree(x, y, rng.uniform(2.1, 4.1), materials, rng)


def select_collection(label):
    collection = bpy.data.collections.new(label)
    bpy.context.scene.collection.children.link(collection)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[
        collection.name
    ]


def create_core_scene(recipe, citygml_paths):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = json.loads((ROOT / "public/maps/waseda-campus.geojson").read_text())
    buildings = outlines(data, recipe)
    materials = {key: material(key, value) for key, value in recipe["materials"].items()}
    materials.update(
        {
            "canvas": material("Paper backdrop", "#ede6d8"),
            "plaza": material("Warm campus paving", "#ded0b7"),
            "street": material("Pedestrian street stone", "#f5ebd7"),
            "lawn": material("Sage and fresh green lawns", "#a7bd83"),
        }
    )
    all_rings = [rings for number in CORE_BUILDINGS for rings, _, _ in buildings[number]]
    select_collection("Campus ground and greenery")
    road_and_greenery(data, recipe, all_rings, materials)

    wanted = {feature_id for number in CORE_BUILDINGS for _, _, feature_id in buildings[number]}
    lod2 = {}
    for path in citygml_paths:
        lod2.update(read_lod2_surfaces(path, {**recipe, "featureIds": sorted(wanted)}))
    pins = {}
    for number in CORE_BUILDINGS:
        select_collection(f"Building {number}")
        if number != "21":
            config = json.loads((ART / "buildings" / f"{number}.json").read_text())
        for rings, height, feature_id in buildings[number]:
            if feature_id in lod2:
                faces, vertices = [], []
                for surface in lod2[feature_id]:
                    faces.append(tuple(range(len(vertices), len(vertices) + len(surface))))
                    vertices.extend(surface)
                mesh(f"PLATEAU LOD2 · {number}", vertices, faces, materials["brick"])
                pin = (*roof_center(rings), max(point[2] for point in vertices) + 0.45)
            elif number == "21":
                if feature_id == recipe["primaryFootprint"]:
                    build_hall(rings[0], recipe["main"], materials)
                    build_clock_tower(recipe["clockTower"], materials)
                else:
                    build_annex(rings[0], recipe["annex"], materials)
                pin = recipe["pinAnchor"]
            else:
                pin = campus_building(config, rings, height)
            if number not in pins or pins[number][0] < height:
                pins[number] = (height, pin)
    # The statue position is approximate and referenced to the Main Gate axis.
    select_collection("Founder statue and forecourt")
    statue = project(recipe, 139.71972, 35.70877)
    square = [
        (statue[0] + 7.6 * math.cos(i * math.tau / 8), statue[1] + 7.6 * math.sin(i * math.tau / 8))
        for i in range(8)
    ]
    slab("Founder statue plaza", square, 0.15, 0.23, materials["pavers"])
    founder_statue(*statue, materials)
    select_collection("Camera, lights and live pin anchors")
    setup_render_scene(
        (-9, -193, 13),
        482,
        380,
        {number: point for number, (_, point) in pins.items()},
        len(lod2),
        len(wanted) - len(lod2),
        camera_direction=(35, -145, 185),
    )
