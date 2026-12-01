# AKI campus art

This folder builds the Okuma Auditorium style test and the ten-building core-campus review. It uses Blender 4.5 LTS and Python from Blender, with no add-ons or downloaded textures.

From the repo root, rebuild the review render and its camera-aligned pin with one command.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/build.py -P art/render.py
```

The default output is `art/output/okuma-style.png`, with pixel coordinates in `okuma-style.pins.json`. For a faster draft, add `-- --width 1000 --samples 12`. Use `--save-blend art/output/okuma-style.blend` after the `--` separator to save the editable scene. The checked-in source of truth is the scripts and [Building 21 recipe](buildings/21.json).

## Core-campus review

```sh
blender -b --factory-startup --python-exit-code 1 -P art/build.py -P art/render.py -- --scene core --save-blend art/output/core-campus.blend
```

This renders `art/output/core-campus.png` and writes `core-campus.pins.json` from the same orthographic camera. With `--scene core`, the default review width is 2,600 pixels. For a draft, append `--width 1200 --samples 12`.

The core section follows the axis from the auditorium and Main Gate through the quad toward Central Library. It includes buildings 1, 2, 3, 4, 5, 6, 7, 8, 18 and 21, plus an original stylized statue of Shigenobu Okuma. Each building has a recipe in `art/buildings/`. The original PLATEAU rings set the position and total footprint. Recipe parameters set the storeys, glazing, materials, roof and entrance geometry. The render interprets the artistic landscaping and statue placement.

## Source geometry

The building solids start from the two existing PLATEAU footprints. The [official catalog query for Waseda Campus](https://api.plateauview.mlit.go.jp/datacatalog/citygml/r:139.71665,35.70655,139.72330,35.71175) reports zero LOD2 buildings in both Shinjuku 2025 mesh tiles, 53394547 and 53394557. Roofs, entrances, clock tower and façade openings are interpreted from architectural references. If matching geographic CityGML LOD2 is available later, pass its local path through `--citygml`. The importer matches feature IDs and currently accepts exterior-only polygon rings with geographic latitude, longitude and height. Source mesh fidelity, surfaces with holes, and material mapping will need checking with a real LOD2 file before use across campus.

The core-campus render is the Stage 7 artwork approval checkpoint. Later stages cover the rest of campus, zoom tiles, GPS, and the app viewer.

## Sources

- Base data © Project PLATEAU / MLIT, [Shinjuku 3D City Model, 2025](https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Waseda University’s [cultural facilities guide](https://www.waseda.jp/culture/en/about/facilities/) and [Okuma Auditorium campus video](https://www.youtube.com/watch?v=E_hufueVq5g) informed the clock tower and exterior details.
- Waseda’s [campus and landmark guide](https://www.waseda.jp/top/en/information/85736), [Building 1 profile](https://www.waseda.jp/top/en/news/83270), [Aizu Museum history](https://www.waseda.jp/culture/aizu-museum/home/about/history/), [Building 3 profile](https://www.waseda.jp/top/en/news/13700), and [library exterior](https://www.waseda.jp/library/libraries/central/about/) informed the campus review models.
