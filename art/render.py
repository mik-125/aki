"""Render the style sample and project live pin anchors through the same camera."""

import json
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import arguments


def render(options):
    output = options.out.resolve()
    if output.suffix.lower() != ".png":
        raise ValueError("Render output must use the .png extension")
    output.parent.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    if scene.camera is None:
        raise RuntimeError("Run art/build.py before art/render.py")
    width, height = options.width, round(options.width * 0.78)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(output)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = options.samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 7
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.35
    bpy.context.view_layer.update()

    pins = []
    for obj in sorted(scene.objects, key=lambda item: item.name):
        if not obj.name.startswith("PIN:"):
            continue
        x, y, depth = world_to_camera_view(scene, scene.camera, obj.matrix_world.translation)
        if depth <= 0 or not (0 <= x <= 1 and 0 <= y <= 1):
            raise ValueError(f"Pin outside the rendered camera frame: {obj.name}")
        pins.append({"number": obj.name.removeprefix("PIN:"), "x": round(x * width, 3), "y": round((1 - y) * height, 3)})

    if options.save_blend:
        blend = options.save_blend.resolve()
        blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    bpy.ops.render.render(write_still=True)
    output.with_name(f"{output.stem}.pins.json").write_text(json.dumps({
        "width": width, "height": height, "attribution": scene["plateau_credit"],
        "geometry": {"lod2": scene["plateau_lod2_count"], "footprints": scene["plateau_footprint_count"]},
        "pins": pins,
    }, indent=2) + "\n")


if __name__ == "__main__":
    render(arguments())
