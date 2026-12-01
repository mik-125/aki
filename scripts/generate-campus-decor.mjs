import { readFileSync, writeFileSync } from "node:fs";

const mapFile = new URL("../public/maps/waseda-campus.geojson", import.meta.url);
const mapData = JSON.parse(readFileSync(mapFile, "utf8"));
const sourceFeatures = mapData.features.filter(({ properties }) => !["shadow", "tree"].includes(properties.kind));
const metersPerDegreeLatitude = 111_320;
const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos(35.70914 * Math.PI / 180);
// The opposite of the directional light vector used by CampusMap.
const shadowBearing = 315 * Math.PI / 180;

const shadows = sourceFeatures
  .filter(({ properties, geometry }) => properties.kind === "building" && geometry.type === "Polygon")
  .map(({ id, properties, geometry }) => {
    const length = Math.min(properties.height * 0.36, 18);
    const longitudeShift = Math.sin(shadowBearing) * length / metersPerDegreeLongitude;
    const latitudeShift = Math.cos(shadowBearing) * length / metersPerDegreeLatitude;

    return {
      type: "Feature",
      id: `${id}-shadow`,
      properties: { kind: "shadow" },
      geometry: {
        type: "Polygon",
        coordinates: geometry.coordinates.map((ring) => ring.map(([longitude, latitude]) => [
          Number((longitude + longitudeShift).toFixed(8)),
          Number((latitude + latitudeShift).toFixed(8)),
        ])),
      },
    };
  });

// Hand-placed rows along campus paths. These are decorative, approximate locations.
const treeRows = [
  { from: [139.71791, 35.71068], to: [139.71895, 35.71064], count: 9 },
  { from: [139.71896, 35.71029], to: [139.71906, 35.70967], count: 9 },
  { from: [139.71830, 35.70954], to: [139.71944, 35.70947], count: 10 },
  { from: [139.71946, 35.70948], to: [139.72077, 35.70970], count: 11 },
  { from: [139.72069, 35.70988], to: [139.72157, 35.71007], count: 10 },
  { from: [139.72110, 35.70964], to: [139.72186, 35.70960], count: 7 },
  { from: [139.72124, 35.70874], to: [139.72159, 35.70839], count: 7 },
  { from: [139.71940, 35.70805], to: [139.72050, 35.70819], count: 10 },
  { from: [139.72043, 35.70912], to: [139.72042, 35.70860], count: 7 },
];

const buildingFootprints = sourceFeatures
  .filter(({ properties }) => properties.kind === "building")
  .map(({ geometry }) => geometry.coordinates);

function ringContains(ring, [longitude, latitude]) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1];
    const [x2, y2] = ring[i];
    if ((y1 > latitude) !== (y2 > latitude) && longitude < x1 + (x2 - x1) * (latitude - y1) / (y2 - y1)) {
      inside = !inside;
    }
  }
  return inside;
}

function treePart(center, radius, part, base, height) {
  const ring = Array.from({ length: 12 }, (_, index) => {
    const angle = 2 * Math.PI * index / 12;
    return [
      Number((center[0] + Math.cos(angle) * radius / metersPerDegreeLongitude).toFixed(8)),
      Number((center[1] + Math.sin(angle) * radius / metersPerDegreeLatitude).toFixed(8)),
    ];
  });
  return {
    type: "Feature",
    properties: { kind: "tree", part, base, height },
    geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
  };
}

const trees = treeRows.flatMap(({ from, to, count }) => {
  const points = Array.from({ length: count }, (_, index) => {
    const position = index / (count - 1);
    return from.map((coordinate, axis) => coordinate + (to[axis] - coordinate) * position);
  });
  return points.flatMap((point) => {
    const crown = treePart(point, 2.1, "crown", 1.5, 4.2);
    const crownPoints = [point, ...crown.geometry.coordinates[0]];
    if (buildingFootprints.some(([outer, ...holes]) => crownPoints.some(
      (coordinate) => ringContains(outer, coordinate) && !holes.some((hole) => ringContains(hole, coordinate)),
    ))) return [];

    return [treePart(point, 0.38, "trunk", 0, 1.5), crown, treePart(point, 1.45, "tip", 4.2, 5.3)];
  });
});

writeFileSync(mapFile, JSON.stringify({ ...mapData, features: [...sourceFeatures, ...shadows, ...trees] }));
