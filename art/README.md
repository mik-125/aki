# AKI campus art

This folder builds the Building 21 style test for Okuma Auditorium. It uses Blender 4.5 LTS and Python from Blender, with no add-ons or downloaded textures.

From the repo root, rebuild the review render and its camera-aligned pin with one command.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/build.py -P art/render.py
```

The default output is `art/output/okuma-style.png`, with pixel coordinates in `okuma-style.pins.json`. For a faster draft, add `-- --width 1000 --samples 12`. Use `--save-blend art/output/okuma-style.blend` after the `--` separator to save the editable scene. The checked-in source of truth is the scripts and [Building 21 recipe](buildings/21.json).

The building solids start from the two existing PLATEAU footprints. The [official catalog query for Waseda Campus](https://api.plateauview.mlit.go.jp/datacatalog/citygml/r:139.71665,35.70655,139.72330,35.71175) reports zero LOD2 buildings in both Shinjuku 2025 mesh tiles, 53394547 and 53394557. Roofs, entrances, clock tower and façade openings are interpreted from architectural references. If matching geographic CityGML LOD2 is available later, pass its local path through `--citygml`. The importer matches feature IDs and currently accepts exterior-only polygon rings with geographic latitude, longitude and height. Source mesh fidelity, surfaces with holes, and material mapping will need checking with a real LOD2 file before use across campus.

The render is for the artwork approval checkpoint. The current app remains usable during review. Campus-wide recipes, tiles, GPS, and the live viewer follow the later checkpoints.

## Sources

- Base data © Project PLATEAU / MLIT, [Shinjuku 3D City Model, 2025](https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Waseda University’s [cultural facilities guide](https://www.waseda.jp/culture/en/about/facilities/) and [Okuma Auditorium campus video](https://www.youtube.com/watch?v=E_hufueVq5g) informed the clock tower and exterior details.
