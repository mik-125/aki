import { readFileSync, writeFileSync } from "node:fs";

const mapFile = new URL("../public/maps/waseda-campus.geojson", import.meta.url);
const mapData = JSON.parse(readFileSync(mapFile, "utf8"));
const sourceFeatures = mapData.features.filter(({ properties }) => properties.kind !== "shadow");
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

writeFileSync(mapFile, JSON.stringify({ ...mapData, features: [...sourceFeatures, ...shadows] }));
