import { readFileSync, writeFileSync } from "node:fs";

const mapFile = new URL("../public/maps/waseda-campus.geojson", import.meta.url);
const mapData = JSON.parse(readFileSync(mapFile, "utf8"));
const metersPerDegreeLatitude = 111_320;
const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos(35.70914 * Math.PI / 180);
// Warm, illustrated facade colours. Landmarks are picked from photos of the real buildings;
// the rest rotate through soft neutrals so neighbours differ. First pass: adjust by eye.
const facadeColours = {
  "1": ["#efdcbc", "#b98f6a"],
  "2": ["#f5ead6", "#c7a27c"],
  "3": ["#a9d3c9", "#c98b6c"],
  "4": ["#e6cfa3", "#a77b55"],
  "5": ["#f6ecda", "#8f6a4c"],
  "11": ["#efcabd", "#a8cfc8"],
  "18": ["#d9a587", "#a96f55"],
  "20": ["#d3a184", "#9c6a52"],
  "21": ["#c98466", "#8e5645"],
};
const softNeutrals = [
  ["#f3e6cf", "#d9bf98"],
  ["#f0dccf", "#d3ad9a"],
  ["#e9e1cc", "#c9b88f"],
  ["#f6eee0", "#dcc7a6"],
  ["#e8dcc8", "#c4a98a"],
];

function withFacade(feature) {
  const number = feature.properties.number ?? "";
  const hash = [...number].reduce((total, character) => total + character.charCodeAt(0), 0);
  const [wall, roof] = facadeColours[number] ?? softNeutrals[hash % softNeutrals.length];
  return { ...feature, properties: { ...feature.properties, wall, roof } };
}

const generatedKinds = ["shadow", "tree", "lawn"];
const sourceFeatures = mapData.features
  .filter(({ properties }) => !generatedKinds.includes(properties.kind))
  .map((feature) => feature.properties.kind === "building" ? withFacade(feature) : feature);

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

// Deterministic pseudo-random numbers, so re-running the script gives the same map.
let seed = 20261201;
function random() {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
}

function offset([longitude, latitude], east, north) {
  return [longitude + east / metersPerDegreeLongitude, latitude + north / metersPerDegreeLatitude];
}

function insideAny(polygons, point) {
  return polygons.some(([outer, ...holes]) => ringContains(outer, point) && !holes.some((hole) => ringContains(hole, point)));
}

const roadShapes = sourceFeatures
  .filter(({ properties, geometry }) => properties.kind === "road" && geometry.type === "Polygon")
  .map(({ geometry }) => geometry.coordinates);

// Keeps lawns and trees off buildings (with a small margin) and off roads.
function isOpenGround(point, margin) {
  const probes = [point, offset(point, margin, 0), offset(point, -margin, 0), offset(point, 0, margin), offset(point, 0, -margin)];
  return !probes.some((probe) => insideAny(buildingFootprints, probe)) && !insideAny(roadShapes, point);
}

// Rough green areas, traced by eye. Okuma Garden is the large lawn east of Okuma Auditorium.
const lawnZones = [
  { name: "Okuma Garden", ring: [[139.72185, 35.71062], [139.72318, 35.71062], [139.72318, 35.70905], [139.72198, 35.70905]], trees: 34 },
  { name: "North-west green", ring: [[139.71668, 35.71030], [139.71765, 35.71030], [139.71765, 35.71098], [139.71668, 35.71098]], trees: 10 },
  { name: "Building 1 lawn", ring: [[139.72100, 35.70905], [139.72130, 35.70905], [139.72130, 35.70960], [139.72100, 35.70960]], trees: 4 },
];
const cellSize = 3;
// Planted beds: a green border a few metres wide around every building, like the illustrated campus maps.
const bedWidth = 12;
const bedArea = [[139.7166, 35.7068], [139.7233, 35.7068], [139.7233, 35.7115], [139.7166, 35.7115]];

function isNearBuilding(point) {
  return [0, 45, 90, 135, 180, 225, 270, 315].some((degrees) => {
    const angle = degrees * Math.PI / 180;
    return insideAny(buildingFootprints, offset(point, Math.cos(angle) * bedWidth, Math.sin(angle) * bedWidth));
  });
}

// Lawns are rows of small cells merged into strips; they read as one smooth area on the map.
const lawns = [...lawnZones, { ring: bedArea, beds: true }].flatMap(({ ring, beds }) => {
  const longitudes = ring.map(([longitude]) => longitude);
  const latitudes = ring.map(([, latitude]) => latitude);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const stepLongitude = cellSize / metersPerDegreeLongitude;
  const stepLatitude = cellSize / metersPerDegreeLatitude;
  const strips = [];
  // Integer steps keep every row edge identical, so neighbouring strips meet without seams.
  for (let row = 0; south + row * stepLatitude < north; row++) {
    const latitude = south + row * stepLatitude;
    let stripStart = null;
    for (let column = 0; west + column * stepLongitude <= east + stepLongitude; column++) {
      const longitude = west + column * stepLongitude;
      const centre = [longitude + stepLongitude / 2, latitude + stepLatitude / 2];
      const green = longitude <= east && ringContains([...ring, ring[0]], centre) && isOpenGround(centre, 1.5)
        && (!beds || isNearBuilding(centre));
      if (green && stripStart === null) stripStart = longitude;
      if (!green && stripStart !== null) {
        const box = [[stripStart, latitude], [longitude, latitude], [longitude, latitude + stepLatitude], [stripStart, latitude + stepLatitude]]
          .map(([x, y]) => [Number(x.toFixed(8)), Number(y.toFixed(8))]);
        strips.push({ type: "Feature", properties: { kind: "lawn" }, geometry: { type: "Polygon", coordinates: [[...box, box[0]]] } });
        stripStart = null;
      }
    }
  }
  return strips;
});

function treePart(center, radius, part, base, height, shade) {
  const ring = Array.from({ length: 12 }, (_, index) => {
    const angle = 2 * Math.PI * index / 12;
    return [
      Number((center[0] + Math.cos(angle) * radius / metersPerDegreeLongitude).toFixed(8)),
      Number((center[1] + Math.sin(angle) * radius / metersPerDegreeLatitude).toFixed(8)),
    ];
  });
  return {
    type: "Feature",
    properties: { kind: "tree", part, base, height, shade },
    geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
  };
}

// One tree with a little variety in size and shade, so groups look hand-drawn rather than stamped.
function tree(point) {
  // Trees are drawn larger than life, as in illustrated maps, so they read at campus zoom.
  const size = 1.3 + random() * 0.7;
  const shade = Math.floor(random() * 3);
  const crownRadius = 2.1 * size;
  if (!isOpenGround(point, crownRadius)) return [];
  return [
    treePart(point, 0.38 * size, "trunk", 0, 1.5 * size, shade),
    treePart(point, crownRadius, "crown", 1.5 * size, 4.4 * size, shade),
    treePart(point, 1.45 * size, "tip", 4.4 * size, 5.6 * size, shade),
  ];
}

// Path-side rows become loose groups: every point gets a small jitter and some get a neighbour.
const rowTrees = treeRows.flatMap(({ from, to, count }) =>
  Array.from({ length: count }, (_, index) => {
    const position = index / (count - 1);
    const point = from.map((coordinate, axis) => coordinate + (to[axis] - coordinate) * position);
    const jittered = offset(point, (random() - 0.5) * 3, (random() - 0.5) * 3);
    const neighbour = random() < 0.45 ? tree(offset(jittered, (random() - 0.5) * 7, (random() - 0.5) * 7)) : [];
    return [...tree(jittered), ...neighbour];
  }).flat(),
);

// Clusters of 3-8 trees scattered inside each green area.
const lawnTrees = lawnZones.flatMap(({ ring, trees: total }) => {
  const longitudes = ring.map(([longitude]) => longitude);
  const latitudes = ring.map(([, latitude]) => latitude);
  const placed = [];
  let attempts = 0;
  while (placed.length < total && attempts < total * 40) {
    attempts++;
    const centre = [
      Math.min(...longitudes) + random() * (Math.max(...longitudes) - Math.min(...longitudes)),
      Math.min(...latitudes) + random() * (Math.max(...latitudes) - Math.min(...latitudes)),
    ];
    if (!ringContains([...ring, ring[0]], centre)) continue;
    const groupSize = 3 + Math.floor(random() * 6);
    for (let index = 0; index < groupSize && placed.length < total; index++) {
      const parts = tree(offset(centre, (random() - 0.5) * 12, (random() - 0.5) * 12));
      if (parts.length) placed.push(parts);
    }
  }
  return placed.flat();
});

const trees = [...rowTrees, ...lawnTrees];

writeFileSync(mapFile, JSON.stringify({ ...mapData, features: [...sourceFeatures, ...lawns, ...shadows, ...trees] }));
