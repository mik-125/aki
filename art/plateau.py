"""Read building footprints and optional CityGML LOD2 surfaces by PLATEAU feature ID."""

import json
import math
from pathlib import Path
from xml.etree import ElementTree as ET

GML_NS = "{http://www.opengis.net/gml}"
XLINK_NS = "{http://www.w3.org/1999/xlink}"
ROOT = Path(__file__).resolve().parent.parent


def project(recipe, longitude, latitude):
    origin_lon, origin_lat = recipe["origin"]
    east = (longitude - origin_lon) * 111_320 * math.cos(math.radians(origin_lat))
    north = (latitude - origin_lat) * 111_320
    angle = math.radians(recipe["frontAxisDegrees"])
    return (
        east * math.cos(angle) + north * math.sin(angle),
        -east * math.sin(angle) + north * math.cos(angle),
    )


def read_footprints(recipe):
    data = json.loads((ROOT / "public/maps/waseda-campus.geojson").read_text())
    wanted = set(recipe["featureIds"])
    footprints = {}
    for feature in data["features"]:
        if feature.get("id") not in wanted or feature["geometry"]["type"] != "Polygon":
            continue
        rings = feature["geometry"]["coordinates"]
        if len(rings) != 1:
            raise ValueError(f"Style sample expects a simple footprint: {feature['id']}")
        ring = rings[0]
        if len(ring) < 4 or ring[0] != ring[-1]:
            raise ValueError(f"Invalid PLATEAU footprint: {feature['id']}")
        footprints[feature["id"]] = ([project(recipe, x, y) for x, y in ring[:-1]], feature["properties"]["height"])
    if wanted - footprints.keys():
        raise ValueError(f"Missing building footprints: {sorted(wanted - footprints.keys())}")
    return footprints


def local_name(tag):
    return tag.rsplit("}", 1)[-1]


def read_lod2_surfaces(path, recipe):
    """Read geographic lat/lon/height LOD2 polygon exteriors, including internal xlinks."""
    tree = ET.parse(path)
    wanted = set(recipe["featureIds"])
    gis_ids = {element.get(GML_NS + "id"): element for element in tree.iter() if element.get(GML_NS + "id")}
    surfaces = {}
    for building_id in wanted & gis_ids.keys():
        building = gis_ids[building_id]
        shapes = [element for element in building.iter() if local_name(element.tag) in {"lod2MultiSurface", "lod2Solid"}]
        polygons = {}
        for shape in shapes:
            for element in shape.iter():
                href = element.get(XLINK_NS + "href", "")
                polygon = gis_ids.get(href[1:]) if href.startswith("#") else element
                if polygon is None or local_name(polygon.tag) != "Polygon":
                    continue
                exterior = polygon.find(f"{GML_NS}exterior/{GML_NS}LinearRing/{GML_NS}posList")
                if exterior is None or not exterior.text:
                    continue
                if polygon.find(f"{GML_NS}interior") is not None:
                    raise ValueError(f"LOD2 polygon with holes requires preprocessing: {building_id}")
                values = [float(value) for value in exterior.text.split()]
                if len(values) < 12 or len(values) % 3:
                    raise ValueError(f"Expected a three-dimensional CityGML posList: {building_id}")
                ring = tuple(zip(values[::3], values[1::3], values[2::3]))
                if ring[0] != ring[-1]:
                    raise ValueError(f"CityGML exterior ring is not closed: {building_id}")
                if any(not (-90 <= lat <= 90 and -180 <= lon <= 180) for lat, lon, _ in ring):
                    raise ValueError(f"Expected geographic latitude, longitude, height: {building_id}")
                if any(math.dist((lat, lon), (recipe["origin"][1], recipe["origin"][0])) > 0.03 for lat, lon, _ in ring):
                    raise ValueError(f"CityGML coordinates are outside the auditorium vicinity: {building_id}")
                polygons[polygon.get(GML_NS + "id") or ring] = ring[:-1]
        if polygons:
            surfaces[building_id] = list(polygons.values())

    ground_level = min((z for rings in surfaces.values() for ring in rings for _, _, z in ring), default=0)
    return {building_id: [
        [(*project(recipe, lon, lat), z - ground_level) for lat, lon, z in ring] for ring in rings
    ] for building_id, rings in surfaces.items()}
