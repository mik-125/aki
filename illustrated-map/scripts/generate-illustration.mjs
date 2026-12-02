import { fileURLToPath } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { centralLibrary } from "../../app/map-3d/campus-data.ts";

const source = JSON.parse(await readFile(new URL("../../public/maps/waseda-campus.geojson", import.meta.url), "utf8"));
const dataFile = new URL("../src/campus.json", import.meta.url);
const existing = await readFile(dataFile, "utf8").then(JSON.parse).catch((error) => {
  if (error.code !== "ENOENT") throw error;
  return null;
});
const width = 3200;
const height = 2200;
const origin = [139.7199, 35.70915];
const bearing = 153 * Math.PI / 180;
const latitudeMeters = 111_320;
const longitudeMeters = latitudeMeters * Math.cos(origin[1] * Math.PI / 180);

function ground([longitude, latitude]) {
  const east = (longitude - origin[0]) * longitudeMeters;
  const north = (latitude - origin[1]) * latitudeMeters;
  return [
    east * Math.cos(bearing) + north * Math.sin(bearing),
    (east * Math.sin(bearing) - north * Math.cos(bearing)) * 0.63,
  ];
}

const footprints = source.features.filter(({ geometry, properties }) =>
  geometry.type === "Polygon" && properties.kind === "building");
const roads = source.features.filter(({ geometry, properties }) =>
  geometry.type === "Polygon" && properties.kind === "road");
const projected = footprints.flatMap(({ geometry }) => geometry.coordinates[0].map(ground));
const xLimits = projected.map(([x]) => x);
const yLimits = projected.map(([, y]) => y);
const west = Math.min(...xLimits);
const east = Math.max(...xLimits);
const north = Math.min(...yLimits) - 65;
const south = Math.max(...yLimits);
const scale = Math.min((width - 590) / (east - west), (height - 575) / (south - north));
const pixel = ([x, y], z = 0) => [
  width / 2 + (x - (east + west) / 2) * scale,
  height / 2 + (y - (south + north) / 2 - z * 0.78) * scale,
];
const project = (point, z = 0) => pixel(ground(point), z);
const format = (point) => point.map((value) => value.toFixed(1)).join(",");
const pathOf = (rings) => rings.map((ring) => `M${ring.map(format).join("L")}Z`).join("");
const polygon = (points, style) => `<polygon points="${points.map(format).join(" ")}" ${style}/>`;
const shape = (rings, style) => `<path d="${pathOf(rings)}" fill-rule="evenodd" ${style}/>`;
const mix = (a, b, amount) => "#" + [1, 3, 5].map((i) => Math.round(
  parseInt(a.slice(i, i + 2), 16) * (1 - amount) + parseInt(b.slice(i, i + 2), 16) * amount,
).toString(16).padStart(2, "0")).join("");
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const hex = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value ?? "") ? value : fallback;
const numberOf = ({ properties }) => properties.number ?? properties.label.match(/Building ([\d-]+)/)?.[1];
const heightOf = ({ properties }) => Math.min(58, Math.max(6, properties.height * 0.89));

const looks = {
  "1": ["#e9d7b1", "#a89069"],
  "2": ["#eee4cc", "#ae9d80"],
  "3": ["#c0d2c7", "#688d88"],
  "4": ["#e1cc9e", "#75908c"],
  "5": ["#e8d1a4", "#81695d"],
  "11": ["#e2c0a9", "#819c9a"],
  "14": ["#d8c4b3", "#a38276"],
  "18": ["#c99176", "#a26855"],
  "20": ["#d4a482", "#a2735b"],
  "21": ["#c98468", "#93584e"],
  "26": ["#c5d0c8", "#859d96"],
};
const neutrals = [
  ["#e5d7bd", "#b5a387"], ["#e7d8c1", "#bca384"], ["#d4d7c8", "#9eac9c"],
  ["#e9d0b6", "#c69e81"], ["#e9e0ca", "#b3ab96"], ["#dcd0bd", "#ab9c84"],
];

const centreOf = (ring) => {
  const points = ring.slice(0, -1);
  return points.reduce(([x, y], [px, py]) => [x + px / points.length, y + py / points.length], [0, 0]);
};
const signedArea = (ring) => ring.reduce((sum, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return sum + x * ny - nx * y;
}, 0);

function drawBuilding(feature) {
  const { geometry: { coordinates }, properties } = feature;
  const number = numberOf(feature);
  const [baseWall, baseRoof] = looks[number] ?? neutrals[(Number.parseInt(number) || 0) % neutrals.length];
  const wall = hex(properties.wall, baseWall);
  const roof = hex(properties.roof, baseRoof);
  const rings = coordinates.map((ring) => ring.slice(0, -1).map(ground));
  const elevation = heightOf(feature);
  const center = ground(centreOf(coordinates[0]));
  const outline = "#786b55";
  const sides = rings.flatMap((ring, ringIndex) => {
    const direction = Math.sign(signedArea(ring)) * (ringIndex === 0 ? 1 : -1);
    return ring.flatMap((a, index) => {
      const b = ring[(index + 1) % ring.length];
      const dx = b[0] - a[0];
      if (dx * direction >= 0) return [];
      const dy = b[1] - a[1];
      const length = Math.hypot(dx, dy / 0.63);
      const shade = Math.min(0.34, Math.max(0.025, 0.18 - dy * direction / Math.max(length, 1) * 0.34));
      const facade = mix(wall, "#63594f", shade);
      const strip = (bottom, top, style) => polygon([pixel(a, bottom), pixel(b, bottom), pixel(b, top), pixel(a, top)], style);
      const rows = Math.max(1, Math.floor((elevation - 3) / 4.6));
      const columns = Math.floor(length / 4.8);
      const windows = [];
      const glass = mix(facade, "#49605d", 0.53);
      for (let floor = 0; floor < rows; floor++) {
        const bottom = 2 + floor * 4.3;
        if (bottom + 2.55 >= elevation - 1) continue;
        for (let column = 0; column < columns; column++) {
          const start = (column + 0.23) / columns;
          const end = (column + 0.73) / columns;
          const left = lerp(a, b, start);
          const right = lerp(a, b, end);
          windows.push(polygon(
            [pixel(left, bottom), pixel(right, bottom), pixel(right, bottom + 2.5), pixel(left, bottom + 2.5)],
            `fill="${glass}" stroke="${mix(wall, "#fff8e4", 0.45)}" stroke-width="1.15"`,
          ));
        }
      }
      return [{
        y: (a[1] + b[1]) / 2,
        art: strip(0, elevation, `fill="${facade}" stroke="${outline}" stroke-opacity=".35" stroke-width="1.4"`)
          + strip(0, Math.min(1.4, elevation), `fill="${mix(facade, "#766655", 0.25)}"`)
          + windows.join("")
          + strip(elevation - 1.35, elevation, `fill="${mix(wall, "#fff4d9", 0.43)}"`),
      }];
    });
  }).sort((a, b) => a.y - b.y);
  const roofRings = rings.map((ring) => ring.map((point) => pixel(point, elevation)));
  const roofEdge = shape(roofRings, `fill="${roof}" stroke="${mix(roof, "#715846", 0.50)}" stroke-width="2.2" stroke-linejoin="round"`);
  const ridge = shape(roofRings, `fill="none" stroke="${mix(roof, "#fff3d8", 0.72)}" stroke-opacity=".65" stroke-width="1.05"`);
  const shadow = shape(rings.map((ring) => ring.map(([x, y]) => pixel([x + elevation * 0.35, y + elevation * 0.16]))), 'fill="#705d43" opacity=".22"');
  const curb = shape(rings.map((ring) => ring.map((point) => pixel(point))), 'fill="#d8c9a8" stroke="#cec2a1" stroke-width="16" stroke-linejoin="round"');

  const isAuditorium = number === "21" && properties.height > 26;
  const [cx, cy] = pixel(center, elevation);
  const clockTower = isAuditorium ? `<g transform="translate(${cx} ${cy})" stroke="#764b3f" stroke-width="2" stroke-linejoin="round">
    <path d="M 0 5 L 41 -8 L 41 -61 L 0 -46 Z" fill="#a96e55"/>
    <path d="M 0 5 L -23 -7 L -23 -60 L 0 -46 Z" fill="#c58567"/>
    <path d="M -27 -59 L 0 -46 L 45 -61 L 15 -73 Z" fill="#84584e"/>
    <path d="M 0 -46 L 13 -102 L 45 -61 Z" fill="#735047"/>
    <path d="M -27 -59 L 13 -102 L 0 -46 Z" fill="#9d6953"/>
    <ellipse cx="22" cy="-32" rx="10" ry="11" fill="#f6e8c8" stroke="#654638"/>
    <path d="M 22 -39 v8 l5 3" fill="none" stroke="#654638"/>
  </g>` : "";

  return {
    depth: Math.max(...rings[0].map(([, y]) => y)),
    marker: [cx, cy - (isAuditorium ? 73 : 0)],
    art: sides.map(({ art }) => art).join("") + roofEdge + ridge + clockTower,
    shadow, curb, height: properties.height, feature,
  };
}

let seed = 46228;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function inside(ring, [x, y]) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i];
    const [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) result = !result;
  }
  return result;
}

const gardens = [
  [[139.72165, 35.71000], [139.72230, 35.71067], [139.72290, 35.71062], [139.72318, 35.71029], [139.72311, 35.70948], [139.72283, 35.70922], [139.72217, 35.70943], [139.72182, 35.70969]],
  [[139.71654, 35.71045], [139.71705, 35.71121], [139.71735, 35.71118], [139.71768, 35.71056], [139.71733, 35.71029]],
  [[139.72068, 35.70952], [139.72104, 35.70970], [139.72141, 35.70945], [139.72108, 35.70900], [139.72074, 35.70909]],
  [[139.71905, 35.70953], [139.71917, 35.70975], [139.71845, 35.70984], [139.71836, 35.70956]],
];
const defaultPlants = [
  [[139.71788, 35.71063], [139.71899, 35.71062], 15],
  [[139.71832, 35.70953], [139.72078, 35.70970], 32],
  [[139.72073, 35.70985], [139.72192, 35.71005], 19],
  [[139.71941, 35.70803], [139.72063, 35.70822], 18],
  [[139.72116, 35.70885], [139.72182, 35.70849], 12],
  [[139.71876, 35.70916], [139.71893, 35.70861], 8],
];
const avoid = [...footprints, ...roads].map(({ geometry }) => geometry.coordinates[0]);
const greens = [["#497658", "#91ad6c"], ["#5f8765", "#a4b875"], ["#3f7666", "#8bae7a"], ["#65875c", "#b6bd75"]];

function drawTree(point, size) {
  const [x, y] = project(point);
  const [shade, light] = greens[Math.floor(random() * greens.length)];
  const radius = size * scale;
  return {
    depth: ground(point)[1],
    art: `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${radius.toFixed(2)})">
      <ellipse cx=".65" cy=".08" rx="1.04" ry=".38" fill="#58654a" opacity=".22"/>
      <path d="M0,0 v-1.32 m0,.63 l-.43,-.39 m.43,.32 l.43,-.37" stroke="#735d47" stroke-width=".18" fill="none" stroke-linecap="round"/>
      <path d="M-.87,-1.08 C-1.28,-1.71 -.68,-2.08 -.45,-2.13 C-.13,-2.68 .60,-2.54 .73,-2.04 C1.33,-1.89 1.25,-.97 .75,-.83 C.45,-.44 -.65,-.40 -.87,-1.08Z" fill="${shade}"/>
      <path d="M-.83,-1.50 C-1.00,-1.91 -.55,-2.14 -.41,-2.16 C-.12,-2.56 .47,-2.46 .59,-2.05 C.87,-1.79 .65,-1.52 .43,-1.42 C.14,-1.18 -.57,-1.09 -.83,-1.50Z" fill="${light}"/>
      <path d="M-.52,-1.86 Q-.35,-2.10 .13,-2.12" stroke="#f0eec8" stroke-width=".11" opacity=".43" fill="none" stroke-linecap="round"/>
    </g>`,
  };
}

const lawns = gardens.map((ring, index) => {
  const points = ring.map((point) => project(point));
  const styles = [["#a8ba85", "#91aa74"], ["#b6c28e", "#9eae7b"], ["#a5b686", "#8ca575"], ["#bac797", "#a0b58a"]];
  const [fill, edge] = styles[index];
  return shape([points], `fill="${fill}" stroke="${edge}" stroke-width="8" stroke-linejoin="round"`)
    + shape([points], 'fill="url(#grass)" opacity=".58"');
});
const plantPoints = [];
for (const [index, ring] of gardens.entries()) {
  const lng = ring.map(([x]) => x);
  const lat = ring.map(([, y]) => y);
  const amount = index === 0 ? 48 : 21;
  for (let n = 0; n < amount; n++) {
    const point = [Math.min(...lng) + random() * (Math.max(...lng) - Math.min(...lng)), Math.min(...lat) + random() * (Math.max(...lat) - Math.min(...lat))];
    if (inside(ring, point)) plantPoints.push(point);
  }
}
for (const [a, b, count] of defaultPlants) {
  for (let n = 0; n < count; n++) {
    const point = lerp(a, b, n / count);
    plantPoints.push([point[0] + (random() - 0.5) * 0.00010, point[1] + (random() - 0.5) * 0.000075]);
  }
}
const trees = plantPoints.filter((point) => !avoid.some((ring) => inside(ring, point)))
  .map((point) => drawTree(point, 1.7 + random() * 2.5));

const roadRings = roads.map(({ geometry }) => geometry.coordinates.map((ring) => ring.map((point) => project(point))));
const buildings = footprints.map(drawBuilding);
const roadOuter = roadRings.map((rings) => shape(rings, 'fill="#d8cbb0" stroke="#d8cbb0" stroke-width="8" stroke-linejoin="round"')).join("");
const roadInner = roadRings.map((rings) => shape(rings, 'fill="#fff8e7" stroke="#eee2c8" stroke-width="2.2" stroke-linejoin="round"')).join("");
const ordered = [...buildings, ...trees].sort((a, b) => a.depth - b.depth);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="paper" cx=".48" cy=".46" r=".7"><stop stop-color="#f6efd9"/><stop offset="1" stop-color="#eee5cf"/></radialGradient>
    <pattern id="grain" width="21" height="19" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r=".75" fill="#a89262" opacity=".27"/><circle cx="12" cy="11" r=".55" fill="#af9665" opacity=".23"/></pattern>
    <pattern id="grass" width="23" height="21" patternUnits="userSpaceOnUse"><path d="m4 9 1 -4m3 3 2 -2m8 11 1 -5" stroke="#768a5b" opacity=".42" fill="none" stroke-linecap="round"/></pattern>
  </defs>
  <path d="M0 0H${width}V${height}H0Z" fill="url(#paper)"/>
  <path d="M0 0H${width}V${height}H0Z" fill="url(#grain)"/>
  ${lawns.join("")}${roadOuter}${roadInner}
  ${buildings.map(({ shadow }) => shadow).join("")}
  ${buildings.map(({ curb }) => curb).join("")}
  ${ordered.map(({ art }) => art).join("")}
</svg>`;
await sharp(Buffer.from(svg)).webp({ quality: 88 }).toFile(fileURLToPath(new URL("../public/campus.webp", import.meta.url)));

const metadata = {
  "4": { name: "Haruki Murakami Library", japanese: "早稲田大学国際文学館", aliases: ["村上春樹ライブラリー", "むらかみはるき", "こくさいぶんがくかん"], categories: ["library"], description: "Waseda’s International House of Literature and Haruki Murakami Library." },
  "5": { name: "Theatre Museum", japanese: "演劇博物館", aliases: ["演博", "えんぱく", "えんげきはくぶつかん"], categories: ["landmark"], description: "The Tsubouchi Memorial Theatre Museum, home to collections on theatre and performance." },
  "18": { name: "Central Library", japanese: "中央図書館", aliases: ["ちゅうおうとしょかん", "としょかん", "group study", "commons"], categories: ["library", "study"], description: "Browse group study rooms, collaborative Commons areas and silent reading rooms by floor.", studySpaces: centralLibrary.floors.flatMap(({ id, spaces }) => spaces.map((space) => ({ ...space, floor: id }))) },
  "20": { name: "Okuma Kaikan", japanese: "大隈会館", aliases: ["おおくまかいかん"], categories: ["landmark"], description: "A Waseda campus landmark near Okuma Garden." },
  "21": { name: "Okuma Auditorium", japanese: "大隈記念講堂", aliases: ["おおくまこうどう", "おおくまきねんこうどう", "clock tower"], categories: ["landmark"], description: "Waseda’s landmark auditorium and clock tower, beside Okuma Garden." },
  "121": { name: "Research Innovation Center", japanese: "研究イノベーションセンター", aliases: ["けんきゅういのべーしょんせんたー"], categories: ["academic"], description: "The Research Innovation Center on Waseda Campus." },
};
const bestFootprints = new Map();
for (const building of buildings) {
  const number = numberOf(building.feature);
  if (number && (!bestFootprints.has(number) || bestFootprints.get(number).height < building.height)) bestFootprints.set(number, building);
}
const places = [...bestFootprints].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })).map(([number, building]) => {
  const id = `building-${number}`;
  const previous = existing?.places.find((place) => place.id === id);
  return {
    id, number, name: `Building ${number}`, japanese: `${number}号館`, aliases: [],
    categories: ["academic"], description: `Building ${number} on Waseda Campus.`,
    ...metadata[number], ...previous,
    id, number, x: Math.round(building.marker[0]), y: Math.round(building.marker[1]),
  };
});
const categories = existing?.categories ?? [
  { id: "study", name: "Study spaces", icon: "desk" },
  { id: "library", name: "Libraries", icon: "book" },
  { id: "academic", name: "Academic", icon: "building" },
  { id: "landmark", name: "Landmarks", icon: "landmark" },
];
await writeFile(dataFile, JSON.stringify({
  campus: existing?.campus ?? {
    name: "Waseda Campus", japanese: "早稲田キャンパス",
    attribution: "Project PLATEAU · MLIT, 2025", attributionUrl: source.source,
  },
  image: { width, height }, categories, places, events: existing?.events ?? [],
}, null, 2) + "\n");
console.log(`Rendered ${buildings.length} building footprints and ${trees.length} trees. Saved ${places.length} places.`);
