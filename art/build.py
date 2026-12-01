"""Build the Stage 5 Okuma Auditorium scene in Blender 4.5 LTS."""

import argparse
import json
import math
from pathlib import Path
import random
import sys

import bmesh
import bpy
from mathutils import Vector

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from plateau import read_footprints, read_lod2_surfaces

def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scene", choices=["okuma", "core"], default="okuma")
    parser.add_argument("--citygml", type=Path, action="append", default=[])
    parser.add_argument("--out", type=Path)
    parser.add_argument("--width", type=int)
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--save-blend", type=Path)
    extra = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    options = parser.parse_args(extra)
    if options.out is None:
        options.out = ART / "output" / ("core-campus.png" if options.scene == "core" else "okuma-style.png")
    if options.width is None:
        options.width = 2600 if options.scene == "core" else 1800
    if options.width < 240 or options.samples < 1:
        parser.error("width must be at least 240 and samples must be positive")
    return options


def material(name, color):
    def linear(channel):
        return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4

    rgba = tuple(linear(int(color[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1.0,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgba
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = 0.33 if name == "glass" else 0.74
    if name == "brick":
        add_masonry(mat, bsdf, rgba)
    return mat


def add_masonry(mat, bsdf, rgba):
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    geometry = nodes.new("ShaderNodeNewGeometry")
    position = nodes.new("ShaderNodeSeparateXYZ")
    normal = nodes.new("ShaderNodeSeparateXYZ")
    link(geometry.outputs["Position"], position.inputs[0])
    link(geometry.outputs["Normal"], normal.inputs[0])
    x_normal = nodes.new("ShaderNodeMath")
    x_normal.operation = "ABSOLUTE"
    link(normal.outputs["X"], x_normal.inputs[0])
    # Interpolate between world X and Y so the staggered courses wrap around corners.
    wall_u = nodes.new("ShaderNodeMix")
    wall_u.data_type = "FLOAT"
    link(x_normal.outputs[0], wall_u.inputs[0])
    link(position.outputs["X"], wall_u.inputs[2])
    link(position.outputs["Y"], wall_u.inputs[3])
    coordinates = nodes.new("ShaderNodeCombineXYZ")
    link(wall_u.outputs[0], coordinates.inputs["X"])
    link(position.outputs["Z"], coordinates.inputs["Y"])
    brick = nodes.new("ShaderNodeTexBrick")
    link(coordinates.outputs[0], brick.inputs["Vector"])
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Brick Width"].default_value = 0.56
    brick.inputs["Row Height"].default_value = 0.26
    brick.inputs["Mortar Size"].default_value = 0.010
    brick.inputs["Mortar Smooth"].default_value = 0.009
    brick.inputs["Color1"].default_value = rgba
    brick.inputs["Color2"].default_value = tuple(value * 0.87 for value in rgba[:3]) + (1.0,)
    brick.inputs["Mortar"].default_value = tuple(value * 1.09 for value in rgba[:3]) + (1.0,)
    link(brick.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.invert = True
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.023
    link(brick.outputs["Fac"], bump.inputs["Height"])
    link(bump.outputs["Normal"], bsdf.inputs["Normal"])


def mesh(name, vertices, faces, mat=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def prism(name, bottom, top, mat=None):
    count = len(bottom)
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces.extend((i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count))
    return mesh(name, [*bottom, *top], faces, mat)


def slab(name, ring, bottom, top, mat=None):
    return prism(name, [(x, y, bottom) for x, y in ring], [(x, y, top) for x, y in ring], mat)


def rectangle(cx, cy, width, depth):
    return [(cx + sx * width / 2, cy + sy * depth / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def block(name, x, y, z, width, depth, height, mat):
    return slab(name, rectangle(x, y, width, depth), z, z + height, mat)


def arch(cx, bottom, width, height, segments=14):
    radius = width / 2
    spring = bottom + height - radius
    if spring <= bottom:
        raise ValueError("Arch must be taller than its radius")
    return [(cx - radius, bottom), (cx + radius, bottom), *[
        (cx + radius * math.cos(math.pi * i / segments), spring + radius * math.sin(math.pi * i / segments))
        for i in range(segments + 1)
    ]]


def panel(cx, bottom, width, height):
    return [(cx - width / 2, bottom), (cx + width / 2, bottom),
            (cx + width / 2, bottom + height), (cx - width / 2, bottom + height)]


def frame_origin(start, end):
    start, end = Vector(start), Vector(end)
    tangent = (end - start).normalized()
    return (start + end) / 2, tangent, Vector((tangent.y, -tangent.x))


def face_point(frame, horizontal, z, depth):
    origin, tangent, normal = frame
    xy = origin + tangent * horizontal + normal * depth
    return Vector((xy.x, xy.y, z))


def face_prism(name, frame, profile, inner, outer, mat=None):
    return prism(name,
                 [face_point(frame, x, z, inner) for x, z in profile],
                 [face_point(frame, x, z, outer) for x, z in profile], mat)


def face_trim(name, frame, inner, outer, depth, mat):
    vertices = [face_point(frame, x, z, depth + offset) for offset in (-0.15, 0.09) for ring in (inner, outer) for x, z in ring]
    n = len(inner)
    faces = []
    for index in range(n):
        nxt = (index + 1) % n
        faces.extend([
            (index, nxt, n + nxt, n + index),
            (2*n + index, 3*n + index, 3*n + nxt, 2*n + nxt),
            (index, 2*n + index, 2*n + nxt, nxt),
            (n + index, n + nxt, 3*n + nxt, 3*n + index),
        ])
    return mesh(name, vertices, faces, mat)


def recess_batch(wall, openings):
    if not openings:
        return
    vertices, faces = [], []
    for frame, profile, depth in openings:
        n, offset = len(profile), len(vertices)
        vertices.extend(face_point(frame, x, z, level) for level in (-depth, 0.28) for x, z in profile)
        faces.extend([tuple(offset + i for i in reversed(range(n))), tuple(offset + n + i for i in range(n))])
        faces.extend((offset + i, offset + (i + 1) % n, offset + (i + 1) % n + n, offset + i + n) for i in range(n))
    cutter = mesh(f"{wall.name} recess cutters", vertices, faces)
    bpy.context.view_layer.objects.active = wall
    modifier = wall.modifiers.new("Inset window and door openings", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.solver = "EXACT"
    modifier.object = cutter
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def inset(name, frame, shape, center, bottom, width, height, materials, depth=0.52):
    opening = shape(center, bottom, width, height)
    rim = shape(center, bottom - 0.08, width + 0.24, height + 0.21)
    face_prism(f"{name} recessed glass", frame, opening, -depth + 0.02, -depth + 0.13, materials["glass"])
    face_trim(f"{name} carved stone surround", frame, opening, rim, 0.045, materials["stone"])
    return frame, opening, depth


def pipe(name, points, radius, mat):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for vertex, point in zip(spline.points, points):
        vertex.co = (*point, 1.0)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def disc(name, frame, x, z, depth, radius, thickness, mat):
    profile = [(x + radius * math.cos(i * math.tau / 40), z + radius * math.sin(i * math.tau / 40)) for i in range(40)]
    return face_prism(name, frame, profile, depth - thickness / 2, depth + thickness / 2, mat)


def build_entrance(config, materials):
    x, y = config["center"]
    width, depth, height = (config[field] for field in ("width", "depth", "height"))
    front_y = y - depth / 2
    facade = block("Three-bay entrance front", x, y, 0.65, width, depth, height - 0.65, materials["brick"])
    frame = frame_origin((x - width / 2, front_y), (x + width / 2, front_y))
    openings = []
    for index, bay in enumerate(config["bays"], start=1):
        door = inset(f"Great arch {index}", frame, arch, bay, 1.14, config["archWidth"], config["archHeight"], materials, 0.86)
        openings.append(door)
        # Thin freestanding gate bars fit inside the open arch.
        for column in (-2, -1, 0, 1, 2):
            offset = column * 0.53
            top = 4.47 + math.sqrt(max(0, 1.58**2 - offset**2))
            pipe("Bronze gate upright", [face_point(frame, bay + offset, 1.18, -0.42),
                 face_point(frame, bay + offset, top, -0.42)], 0.038, materials["bronze"])
        disc("Carved oculus rim", frame, bay, 8.8, 0.13, 0.84, 0.25, materials["stone"])
        disc("Oculus glazing", frame, bay, 8.8, 0.275, 0.61, 0.05, materials["glass"])
        for offset in (-0.84, 0.84):
            openings.append(inset("Upper lancet", frame, arch, bay + offset, 11.2, 0.83, 2.35, materials))
        face_prism("Stone arch keystone", frame, panel(bay, 6.15, 0.32, 0.48), 0.0, 0.17, materials["stone"])
    recess_batch(facade, openings)
    for offset in (-11.5, -3.65, 3.65, 11.5):
        block("Front buttress", x + offset, front_y - 0.13, 1.0, 0.54, 0.43, 13.3, materials["brick"])
    for level, band_height in ((1.02, 0.26), (7.55, 0.23), (10.48, 0.18), (14.45, 0.36), (14.9, 0.27)):
        block("Entrance stone course", x, front_y - 0.12, level, width + 0.74, 0.5, band_height, materials["stone"])
    block("Entrance canopy roof", x, y - 0.12, height, width + 1.2, depth + 0.85, 0.24, materials["roof"])
    for step in range(5):
        block("Forecourt stair", x, front_y - 1.42 + step * 0.22, 0,
              width + 2.3 - step * 0.24, 3.45 - step * 0.48, (step + 1) * 0.218, materials["stoneShade" if step % 2 else "stone"])
    return openings


def hip_roof(config, materials):
    west, front, east, back = config["roofBounds"]
    z = config["wallHeight"] - 0.02
    peak = z + config["roofRise"]
    middle = (west + east) / 2
    ring = [(west, front, z), (east, front, z), (east, back, z), (west, back, z)]
    ridge = [(middle, front + 8.3, peak), (middle, back - 8.3, peak)]
    mesh("Standing-seam hipped auditorium roof", ring + ridge,
         [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5), (3, 2, 1, 0)], materials["roof"])
    pipe("Ridge cap", ridge, 0.13, materials["metal"])
    for index in (0, 1, 2, 3):
        pipe("Roof hip cap", [ring[index], ridge[int(index in (2, 3))]], 0.08, materials["metal"])
    for index in range(1, 13):
        part = index / 13
        for side in (west, east):
            y = front + (back - front) * part
            ridge_y = ridge[0][1] + (ridge[1][1] - ridge[0][1]) * part
            pipe("Standing roof seam", [(side, y, z + 0.025), (middle, ridge_y, peak + 0.025)], 0.036, materials["metal"])
    block("Roof access hatch", middle + 3.8, 4.6, z + 1.8, 1.4, 1.25, 0.34, materials["metal"])


def ordered_ccw(ring):
    area = sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(ring, ring[1:] + ring[:1]))
    return ring if area > 0 else list(reversed(ring))


def build_hall(ring, config, materials):
    ring = ordered_ccw(ring)
    slab("PLATEAU building footprint and stone plinth", ring, 0, config["foundationHeight"], materials["stoneShade"])
    wall = slab("Architectural wall solid from PLATEAU footprint", ring, config["foundationHeight"], config["wallHeight"], materials["brick"])
    openings = []
    for one, two in zip(ring, ring[1:] + ring[:1]):
        length = math.dist(one, two)
        if length < 10 or (one[1] < -22 and two[1] < -22):
            continue
        frame = frame_origin(one, two)
        spacing = config["windowSpacing"]
        count = max(1, int((length - 2) / spacing))
        for bay in range(count):
            x = (bay - (count - 1) / 2) * spacing
            for floor, z in enumerate(config["storeyHeights"]):
                openings.append(inset("Stone-lined hall window", frame, arch if floor == 2 else panel, x, z,
                                      config["windowWidth"], config["windowHeight"], materials))
        for z in (3.0, 11.85, 17.05, 17.62):
            face_prism("Continuous facade stone course", frame, panel(0, z, length, 0.18), 0, 0.18, materials["stone"])
    entrance_openings = build_entrance(config["entrance"], materials)
    recess_batch(wall, openings + entrance_openings)
    slab("Eaves cornice", ring, config["wallHeight"] - 0.27, config["wallHeight"] + 0.02, materials["stoneShade"])
    if config["roofType"] == "hip":
        hip_roof(config, materials)


def build_annex(ring, config, materials):
    ring = ordered_ccw(ring)
    z = config["wallHeight"]
    wall = slab("East annex shell from PLATEAU footprint", ring, 0.1, z, materials["annex"])
    openings = []
    for one, two in zip(ring, ring[1:] + ring[:1]):
        length = math.dist(one, two)
        frame = frame_origin(one, two)
        if config["roofType"] == "parapet":
            face_prism("Annex parapet", frame, panel(0, z, length, 0.76), -0.26, 0.10, materials["stone"])
        if length >= 6 and min(one[1], two[1]) > 6:
            for index in range(max(1, int(length / 3.4))):
                x = (index + 0.5) * length / max(1, int(length / 3.4)) - length / 2
                for row in (3.8, 7.8):
                    openings.append(inset("Annex sash window", frame, panel, x, row, 0.95, 1.8, materials))
    recess_batch(wall, openings)
    block("Low annex ventilation housing", 1.7, 12.55, z, 4.2, 1.1, 0.42, materials["stoneShade"])


def draw_clock(frame, z, materials):
    disc("Clock stone bezel", frame, 0, z, 0.23, 1.36, 0.25, materials["stone"])
    disc("Clock bronze rim", frame, 0, z, 0.37, 1.17, 0.09, materials["bronze"])
    disc("Ivory clock face", frame, 0, z, 0.43, 1.07, 0.10, materials["clock"])
    for index in range(12):
        angle = math.tau * index / 12
        x, y = math.sin(angle), math.cos(angle)
        pipe("Clock hour mark", [face_point(frame, x * 0.84, z + y * 0.84, 0.49),
             face_point(frame, x * 0.98, z + y * 0.98, 0.49)], 0.031, materials["bronze"])
    for x, y, width in [(-0.58, 0.43, 0.045), (0.55, 0.72, 0.031)]:
        pipe("Clock hand", [face_point(frame, 0, z, 0.50), face_point(frame, x, z + y, 0.50)], width, materials["bronze"])


def build_clock_tower(config, materials):
    x, y = config["center"]
    width, shaft = config["width"], config["shaftHeight"]
    belfry, crown = config["belfryHeight"], config["crownHeight"]
    ring = rectangle(x, y, width, width)
    tower = slab("Clock tower brick shaft", ring, 0.2, shaft, materials["brick"])
    openings = []
    for start, end in zip(ring, ring[1:] + ring[:1]):
        frame = frame_origin(start, end)
        for level in (10.4, 15.2, 19.9, 23.0):
            openings.append(inset("Tower lancet recess", frame, arch, 0, level, 0.88, 2.05, materials))
        draw_clock(frame, config["clockHeight"], materials)
    recess_batch(tower, openings)
    for z, size, h in ((shaft - 3.7, width + 0.4, 0.23), (shaft - 0.15, width + 0.8, 0.5),
                        (shaft + 0.45, width + 0.43, 0.26), (belfry - 0.2, width + 0.75, 0.49),
                        (belfry + 0.65, width + 0.94, 0.42)):
        block("Tower limestone cornice", x, y, z, size, size, h, materials["stone"])
    ring = rectangle(x, y, width - 0.1, width - 0.1)
    upper = slab("Pale stone belfry", ring, shaft + 0.52, belfry, materials["stone"])
    openings = []
    for start, end in zip(ring, ring[1:] + ring[:1]):
        frame = frame_origin(start, end)
        for offset in (-1.74, 0, 1.74):
            openings.append(inset("Open belfry arch", frame, arch, offset, shaft + 1.2, 1.20, 3.95, materials, 1.0))
        for offset in (-2.05, 0, 2.05):
            face_prism("Belfry parapet merlon", frame, panel(offset, belfry + 1.0, 0.75, 0.75), -0.32, 0.42, materials["stone"])
    recess_batch(upper, openings)
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        corner_x, corner_y = x + dx * (width / 2 - 0.22), y + dy * (width / 2 - 0.22)
        block("Tower corner pier", corner_x, corner_y, shaft + 0.25, 0.88, 0.88, crown - shaft - 0.72, materials["stone"])
        block("Tower finial collar", corner_x, corner_y, crown - 0.7, 1.04, 1.04, 0.24, materials["stoneShade"])
        slab("Tower corner finial", rectangle(corner_x, corner_y, 0.7, 0.7), crown - 0.51, crown, materials["stone"])
    block("Belfry roof deck", x, y, belfry + 0.24, width - 0.40, width - 0.40, 0.30, materials["metal"])


def tree(x, y, size, materials, rng):
    pipe("Tree trunk", [(x, y, 0.05), (x - 0.13, y + 0.14, size * 0.8)], size * 0.052, materials["trunk"])
    for dx, dy, z, radius, color in [
        (-0.30, 0.06, 0.89, 0.52, "treeDark"), (0.28, -0.14, 1.06, 0.50, "treeMid"),
        (-0.18, -0.40, 1.19, 0.53, "treeMid"), (0.06, 0.27, 1.21, 0.52, "treeDark"),
        (0.0, -0.13, 1.50, 0.55, "treeLight"), (-0.18, 0.19, 1.36, 0.51, "treeMid"),
    ]:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=size * radius, location=(x + dx*size, y + dy*size, z*size))
        crown = bpy.context.object
        crown.name = "Rounded tree canopy"
        crown.scale = (1.0 + rng.uniform(-0.13, 0.13), 1.05, 0.90)
        crown.data.materials.append(materials[color])
        for face in crown.data.polygons:
            face.use_smooth = True


def landscape(materials):
    block("Seamless pale studio ground", 0, 0, -0.45, 540, 540, 0.34, materials["ground"])
    slab("Illustrated lawn edging", [(-31,-35),(-24,-42),(25,-42),(35,-25),(35,18),(23,24),(-29,22),(-35,11)],
         -0.12, -0.01, materials["lawnEdge"])
    slab("Illustrated lawn", [(-30,-34),(-24,-41),(24,-41),(34,-25),(34,17),(23,23),(-28,21),(-34,11)],
         -0.01, 0.032, materials["lawn"])
    # Pavers stop before the lawn. Individual stone joints stay visible in a close crop.
    slab("Cream forecourt", [(-31,-38),(25,-40),(27,-26),(20,-20),(-26,-20),(-32,-26)],
         0.035, 0.085, materials["lawnEdge"])
    for row in range(6):
        for col in range(18):
            x = -25.5 + col * 2.82 + (0.4 if row % 2 else 0)
            y = -38.05 + row * 2.62
            block("Cream forecourt paver", x, y, 0.086, 2.78, 2.58, 0.038, materials["pavers"])
    block("Side garden path", 24.1, 1.0, 0.035, 4.7, 43.0, 0.055, materials["pavers"])
    rng = random.Random(2113)
    for x, y, scale in [(-30,-26,3.2),(-30,-17,3.9),(-28,-8,2.7),(-31,2,3.5),(-27,13,3.9),
                         (-23,18,2.7),(-12,19,3.4),(0,20,3.0),(10,19,4.1),(20,20,2.6),
                         (28,15,3.7),(30,7,3.2),(30,-3,4.0),(31,-13,3.1),(28,-23,3.9),
                         (19,-35,2.8),(-22,-36,2.3)]:
        tree(x, y, scale, materials, rng)


def light(name, kind, location, target, energy, size):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    if kind == "SUN":
        data.angle = size
    else:
        data.shape = "DISK"
        data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def create_scene(recipe, lod2):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {key: material(key, value) for key, value in recipe["materials"].items()}
    footprints = read_footprints(recipe)
    primary = recipe["primaryFootprint"]
    for building_id, (ring, measured_height) in footprints.items():
        if building_id in lod2:
            vertices, faces = [], []
            for surface in lod2[building_id]:
                faces.append(tuple(range(len(vertices), len(vertices) + len(surface))))
                vertices.extend(surface)
            mesh(f"PLATEAU CityGML LOD2 · {building_id}", vertices, faces, materials["brick"])
        elif building_id == primary:
            build_hall(ring, recipe["main"], materials)
            build_clock_tower(recipe["clockTower"], materials)
        elif recipe.get("annex"):
            build_annex(ring, recipe["annex"], materials)
        else:
            slab("Measured-height footprint fallback", ring, 0, measured_height, materials["annex"])
    landscape(materials)
    setup_render_scene((-1, -10, 6.5), 109, Vector((75, -116, 109)).length,
                       {recipe["number"]: recipe["pinAnchor"]}, len(lod2), len(footprints) - len(lod2))


def setup_render_scene(target, ortho_scale, distance, pins, lod2_count, footprint_count,
                       camera_direction=(75, -116, 109)):
    scene = bpy.context.scene
    target = Vector(target)
    scene.world = bpy.data.worlds.new("Warm overcast fill")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.79, 0.84, 0.93, 1)
    bg.inputs["Strength"].default_value = 0.41
    origin = target + Vector((1, 10, -target.z))
    key = light("Broad upper-left sun", "SUN", origin + Vector((-36, -47, 112)),
                origin + Vector((-2, -5, 0)), 2.65, math.radians(14))
    key.data.color = (1.0, 0.91, 0.79)
    fill = max(1.0, ortho_scale / 109 * 0.62)
    light("Soft front fill", "AREA", origin + Vector((24, -30, 48)) * fill,
          origin + Vector((0, -12, 0)), 2300 * fill**2, 43 * fill)
    camera_data = bpy.data.cameras.new("Fixed orthographic map camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = ortho_scale
    camera_data.clip_end = distance + ortho_scale * 2
    camera = bpy.data.objects.new("Orthographic map camera", camera_data)
    bpy.context.collection.objects.link(camera)
    camera.location = target + Vector(camera_direction).normalized() * distance
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    for number, point in pins.items():
        pin = bpy.data.objects.new(f"PIN:{number}", None)
        pin.location = point
        bpy.context.collection.objects.link(pin)
    scene["plateau_credit"] = "Project PLATEAU / MLIT — Shinjuku 3D City Model, 2025 (CC BY 4.0)"
    scene["plateau_lod2_count"] = lod2_count
    scene["plateau_footprint_count"] = footprint_count


if __name__ == "__main__":
    options = arguments()
    recipe = json.loads((ART / "buildings/21.json").read_text())
    if options.scene == "core":
        from core import create_core_scene

        create_core_scene(recipe, options.citygml)
    else:
        lod2 = {}
        for citygml_path in options.citygml:
            lod2.update(read_lod2_surfaces(citygml_path, recipe))
        create_scene(recipe, lod2)
