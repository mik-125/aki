"use client";

import type { ExpressionSpecification, GeoJSONSourceSpecification, Map as CampusMapInstance, Marker as CampusMarker, Popup as CampusPopup, StyleSpecification } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { campusBounds, campusCenter, campusMapUrl, centralLibrary, plateauDatasetUrl } from "./campus-data";

const campusSource = "waseda-campus";
const buildingLayer = "buildings";
const libraryLayer = "central-library";
const roofLayer = "building-roofs";
const initialBuildingScale = 0.08;
const revealDuration = 800;
const mapGround = "#e6e3df";
const fullBuildingHeight: ExpressionSpecification = ["get", "height"];
const wallHeight: ExpressionSpecification = ["max", 0, ["-", fullBuildingHeight, 0.65]];
const wallColor: ExpressionSpecification = [
  "match", ["get", "accent"],
  "brick", "#d6a295",
  "bronze", "#d0b894",
  ["step", fullBuildingHeight, "#faf9f6", 28, "#edece9"],
];
const roofColor: ExpressionSpecification = [
  "match", ["get", "accent"],
  "brick", "#a66e63",
  "bronze", "#a48b66",
  ["step", fullBuildingHeight, "#dedcd8", 28, "#cbc9c6"],
];
const windowPatterns = ["stone-windows", "brick-windows", "bronze-windows"] as const;
const wallPattern: ExpressionSpecification = [
  "match", ["get", "accent"],
  "brick", "brick-windows",
  "bronze", "bronze-windows",
  "stone-windows",
];
const overview = { bearing: 155, pitch: 57 };
const overviewFieldOfView = 30;
const selectionClasses = "min-h-11 rounded-lg border px-3 py-2 text-sm font-medium";
const selectedClasses = "border-maroon bg-maroon-soft text-maroon-dark";
const unselectedClasses = "border-neutral-200 bg-white hover:bg-neutral-50";

type CampusFeatureCollection = Extract<GeoJSONSourceSpecification["data"], { type: "FeatureCollection" }>;
type NumberedBuilding = {
  number: string;
  label: string;
  location: [number, number];
  height: number;
  priority: number;
};

function getNumberedBuildings({ features }: CampusFeatureCollection) {
  const buildings = new Map<string, NumberedBuilding>();
  for (const { properties, geometry } of features) {
    if (properties?.kind !== "building" || typeof properties.number !== "string"
      || typeof properties.label !== "string" || typeof properties.height !== "number"
      || geometry.type !== "Polygon") continue;

    const ring = geometry.coordinates[0]?.slice(0, -1);
    if (!ring?.length) continue;
    const existing = buildings.get(properties.number);
    if (existing && existing.height >= properties.height) continue;

    const center = ring.reduce(([x, y], [longitude, latitude]) => [x + longitude, y + latitude], [0, 0]);
    const isLibrary = properties.building === centralLibrary.id;
    buildings.set(properties.number, {
      number: properties.number,
      label: properties.label,
      location: [center[0] / ring.length, center[1] / ring.length],
      height: properties.height,
      priority: isLibrary ? 2 : properties.accent ? 1 : 0,
    });
  }
  return [...buildings.values()].sort((a, b) =>
    b.priority - a.priority || a.number.localeCompare(b.number, "en", { numeric: true }),
  );
}

function addBuildingPins(
  map: CampusMapInstance,
  Marker: typeof CampusMarker,
  buildings: NumberedBuilding[],
  onSelect: (building: NumberedBuilding) => void,
) {
  const pins = buildings.map((building) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-maroon";
    button.setAttribute("aria-label", building.label);
    button.setAttribute("aria-controls", "campus-building-details");

    const label = document.createElement("span");
    label.className = "relative grid h-7 min-w-7 place-items-center rounded-full border border-line bg-white px-1.5 text-xs leading-none font-bold whitespace-nowrap text-maroon-dark shadow-sm after:absolute after:-bottom-0.5 after:size-1.5 after:rotate-45 after:border-r after:border-b after:border-line after:bg-white";
    label.textContent = building.number;
    button.append(label);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelect(building);
    });
    const marker = new Marker({ element: button, offset: [0, -9] }).setLngLat(building.location).addTo(map);
    return { button, building, marker };
  });

  function updateVisibility() {
    const { clientWidth, clientHeight } = map.getCanvas();
    const visible: { x: number; y: number }[] = [];
    for (const { button, building } of pins) {
      const { x, y } = map.project(building.location);
      const inFrame = x >= 22 && x <= clientWidth - 22 && y >= 31 && y <= clientHeight - 13;
      const overlaps = visible.some((point) => Math.abs(x - point.x) < 42 && Math.abs(y - point.y) < 42);
      button.hidden = !inFrame || overlaps;
      if (!button.hidden) visible.push({ x, y });
    }
  }

  map.on("move", updateVisibility);
  map.on("resize", updateVisibility);
  updateVisibility();
  return () => {
    map.off("move", updateVisibility);
    map.off("resize", updateVisibility);
    pins.forEach(({ marker }) => marker.remove());
  };
}

const style: Omit<StyleSpecification, "sources"> = {
  version: 8,
  light: { anchor: "map", color: "#fffaf2", intensity: 0.52, position: [1.35, 315, 50] },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": mapGround } },
    {
      id: "roads",
      type: "fill",
      source: campusSource,
      filter: ["==", ["get", "kind"], "road"],
      paint: { "fill-color": "#ffffff", "fill-outline-color": "#dedbd7" },
    },
    {
      id: "building-shadows",
      type: "fill",
      source: campusSource,
      filter: ["==", ["get", "kind"], "shadow"],
      paint: { "fill-color": "#514940", "fill-opacity": 0.15 },
    },
    {
      id: "campus-trees",
      type: "fill-extrusion",
      source: campusSource,
      filter: ["==", ["get", "kind"], "tree"],
      paint: {
        "fill-extrusion-color": ["match", ["get", "part"], "trunk", "#816b54", "tip", "#80a664", "#619457"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-height": ["get", "height"],
      },
    },
    {
      id: buildingLayer,
      type: "fill-extrusion",
      source: campusSource,
      filter: ["all", ["==", ["get", "kind"], "building"], ["!", ["has", "building"]]],
      paint: {
        "fill-extrusion-color": wallColor,
        "fill-extrusion-height": wallHeight,
        "fill-extrusion-vertical-gradient": true,
      },
    },
    {
      id: libraryLayer,
      type: "fill-extrusion",
      source: campusSource,
      filter: ["==", ["get", "building"], centralLibrary.id],
      paint: {
        "fill-extrusion-color": wallColor,
        "fill-extrusion-height": wallHeight,
        "fill-extrusion-vertical-gradient": true,
      },
    },
    {
      id: roofLayer,
      type: "fill-extrusion",
      source: campusSource,
      filter: ["==", ["get", "kind"], "building"],
      paint: {
        "fill-extrusion-color": roofColor,
        "fill-extrusion-base": wallHeight,
        "fill-extrusion-height": fullBuildingHeight,
        "fill-extrusion-vertical-gradient": false,
      },
    },
  ],
};

function resetCampusView(map: CampusMapInstance) {
  const padding = map.getCanvas().clientWidth < 480 ? 30 : 36;
  const boundsCamera = map.cameraForBounds(campusBounds, { padding, bearing: overview.bearing });
  map.jumpTo({ ...overview, center: boundsCamera?.center ?? campusCenter, zoom: boundsCamera?.zoom ?? 15.6 });
}

function scaledHeight(height: ExpressionSpecification, scale: number): ExpressionSpecification {
  return scale === 1 ? height : ["*", height, scale];
}

function revealBuildings(map: CampusMapInstance, reducedMotion: MediaQueryList) {
  let frame = 0;
  let start: number | undefined;
  let nextUpdate = 0;

  function render(now: number) {
    start ??= now;
    const progress = reducedMotion.matches ? 1 : Math.min((now - start) / revealDuration, 1);
    if (now >= nextUpdate || progress === 1) {
      const eased = 1 - (1 - progress) ** 3;
      const scale = initialBuildingScale + (1 - initialBuildingScale) * eased;
      const walls = scaledHeight(wallHeight, scale);
      map.setPaintProperty(buildingLayer, "fill-extrusion-height", walls);
      map.setPaintProperty(libraryLayer, "fill-extrusion-height", walls);
      map.setPaintProperty(roofLayer, "fill-extrusion-base", walls);
      map.setPaintProperty(roofLayer, "fill-extrusion-height", scaledHeight(fullBuildingHeight, scale));
      nextUpdate = now + 1000 / 30;
    }
    if (progress < 1) frame = requestAnimationFrame(render);
  }

  frame = requestAnimationFrame(render);
  return () => cancelAnimationFrame(frame);
}

export default function CampusMap() {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<CampusMapInstance | null>(null);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<NumberedBuilding | null>(null);
  const [floorId, setFloorId] = useState(centralLibrary.floors[0].id);
  const [roomName, setRoomName] = useState<string | null>(null);
  const floor = centralLibrary.floors.find((item) => item.id === floorId) ?? centralLibrary.floors[0];
  const room = floor.spaces.find((space) => space.name === roomName);
  const floorMapUrl = `${centralLibrary.floorMap}#page=${floor.mapPage}`;

  const openLibrary = useCallback(() => {
    setSelectedBuilding(null);
    setLibraryOpen(true);
    requestAnimationFrame(() => detailsHeading.current?.focus());
  }, []);

  const openBuilding = useCallback((building: NumberedBuilding) => {
    if (building.number === centralLibrary.buildingNumber) {
      openLibrary();
      return;
    }
    setLibraryOpen(false);
    setSelectedBuilding(building);
    requestAnimationFrame(() => detailsHeading.current?.focus());
  }, [openLibrary]);

  useEffect(() => {
    const container = mapContainer.current;
    if (!container) return;

    const controller = new AbortController();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let map: CampusMapInstance | undefined;
    let hoverPopup: CampusPopup | undefined;
    let stopReveal: (() => void) | undefined;
    let removePins: (() => void) | undefined;
    let loaded = false;

    async function initializeMap(container: HTMLDivElement) {
      try {
        const [{ Map, Marker, NavigationControl, Popup, setWorkerUrl }, response] = await Promise.all([
          import("maplibre-gl"),
          fetch("/maps/waseda-campus.geojson?v=building-number-pins", {
            signal: controller.signal,
            cache: "no-store",
          }),
        ]);
        if (!response.ok) throw new Error("Campus map data is unavailable");
        const data: GeoJSONSourceSpecification["data"] = await response.json();
        if (disposed) return;
        if (!data || typeof data !== "object" || data.type !== "FeatureCollection" || !data.features.length) {
          throw new Error("Campus map data is invalid");
        }
        const buildings = getNumberedBuildings(data);

        // Use the URL emitted by Next.js for the worker bundle.
        const worker = new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url);
        setWorkerUrl(new URL(worker.pathname, window.location.origin).href);

        const animateBuildings = !reducedMotion.matches;
        const layers = animateBuildings ? style.layers.map((layer) => layer.type === "fill-extrusion" && layer.id !== "campus-trees" ? {
          ...layer,
          paint: {
            ...layer.paint,
            "fill-extrusion-height": scaledHeight(layer.id === roofLayer ? fullBuildingHeight : wallHeight, initialBuildingScale),
            ...(layer.id === roofLayer ? { "fill-extrusion-base": scaledHeight(wallHeight, initialBuildingScale) } : {}),
          },
        } : layer) : style.layers;

        const campusMap = new Map({
          container,
          style: { ...style, layers, sources: { [campusSource]: { type: "geojson", data } } },
          center: campusCenter,
          ...overview,
          minZoom: 14.8,
          maxZoom: 19.5,
          dragRotate: false,
          touchPitch: false,
          scrollZoom: true,
          attributionControl: false,
          canvasContextAttributes: { antialias: true },
        });
        map = campusMap;
        mapRef.current = campusMap;
        campusMap.keyboard.disableRotation();
        campusMap.touchZoomRotate.disableRotation();
        campusMap.setVerticalFieldOfView(overviewFieldOfView);
        campusMap.addControl(new NavigationControl({ showCompass: false }), "top-right");
        resetCampusView(campusMap);

        campusMap.on("error", () => {
          if (!loaded) setMapStatus("unavailable");
        });
        campusMap.on("webglcontextlost", () => setMapStatus("unavailable"));
        campusMap.on("webglcontextrestored", () => setMapStatus(loaded ? "ready" : "loading"));
        campusMap.once("load", () => {
          loaded = true;
          hoverPopup = new Popup({ closeButton: false, closeOnClick: false, offset: 12 });
          removePins = addBuildingPins(campusMap, Marker, buildings, openBuilding);
          campusMap.on("click", libraryLayer, openLibrary);
          campusMap.on("mousemove", roofLayer, (event) => {
            const feature = event.features?.[0];
            if (!feature || !hoverPopup) return;
            const label = typeof feature.properties?.label === "string"
              ? feature.properties.label
              : "Waseda campus building";
            const content = document.createElement("strong");
            content.className = "block text-xs font-semibold text-maroon-dark";
            content.textContent = label;
            campusMap.getCanvas().style.cursor = "pointer";
            hoverPopup.setLngLat(event.lngLat).setDOMContent(content).addTo(campusMap);
          });
          campusMap.on("mouseleave", roofLayer, () => {
            campusMap.getCanvas().style.cursor = "";
            hoverPopup?.remove();
          });
          setMapStatus((current) => current === "unavailable" ? current : "ready");
          if (animateBuildings) stopReveal = revealBuildings(campusMap, reducedMotion);

          void Promise.all(windowPatterns.map(async (id) => {
            const { data: texture } = await campusMap.loadImage(`/maps/${id}.png`);
            return { id, texture };
          })).then((images) => {
            if (disposed) return;
            for (const { id, texture } of images) {
              campusMap.addImage(id, texture, { pixelRatio: 2 });
            }
            campusMap.setPaintProperty(buildingLayer, "fill-extrusion-pattern", wallPattern);
            campusMap.setPaintProperty(libraryLayer, "fill-extrusion-pattern", wallPattern);
          }).catch(() => {
            // The solid wall colors remain available when a texture cannot load.
          });
        });
      } catch {
        if (!disposed) setMapStatus("unavailable");
      }
    }

    void initializeMap(container);
    return () => {
      disposed = true;
      controller.abort();
      stopReveal?.();
      removePins?.();
      hoverPopup?.remove();
      map?.remove();
      mapRef.current = null;
    };
  }, [openBuilding, openLibrary]);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="overflow-hidden rounded-2xl border border-neutral-200">
        <div className="relative h-[min(52dvh,33rem)] min-h-80 sm:h-[min(62dvh,35rem)]" style={{ backgroundColor: mapGround }}>
          <div
            ref={mapContainer}
            className="h-full w-full [&_.maplibregl-ctrl-group>button]:size-11!"
            inert={mapStatus !== "ready"}
          />
          {mapStatus !== "ready" && (
            <div role="status" className="absolute inset-0 grid place-items-center bg-neutral-50 px-6 text-center text-sm text-neutral-700">
              {mapStatus === "loading"
                ? "Loading the campus map…"
                : "The 3D view is unavailable. You can still browse Central Library below or beside the map."}
            </div>
          )}
          {mapStatus === "ready" && (
            <button
              type="button"
              onClick={() => { if (mapRef.current) resetCampusView(mapRef.current); }}
              className="absolute bottom-3 left-3 min-h-11 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold shadow-sm hover:bg-neutral-50"
            >
              Reset view
            </button>
          )}
        </div>
        {mapStatus === "ready" && (
          <p className="border-t border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-700">
            Drag to move. Pinch, scroll, or use + and − to zoom.
          </p>
        )}
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-600">
          <a href={plateauDatasetUrl} className="underline underline-offset-2">Map data adapted from Project PLATEAU (MLIT, 2025)</a>
          <a href={campusMapUrl} className="underline underline-offset-2">Waseda campus guide</a>
        </div>
      </div>

      <aside id="campus-building-details" aria-label="Building details" className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
        {selectedBuilding ? (
          <>
            <h2 ref={detailsHeading} tabIndex={-1} className="text-lg font-semibold">{selectedBuilding.label}</h2>
            <p className="mt-1 text-sm leading-relaxed text-neutral-600">Indoor browsing is currently available for Central Library.</p>
            <a href={campusMapUrl} className="inline-flex min-h-11 items-center text-sm font-medium text-maroon-dark underline underline-offset-2">
              Open Waseda campus guide
            </a>
            <button type="button" onClick={openLibrary} className={`mt-2 w-full text-left ${selectionClasses} ${unselectedClasses}`}>
              Browse Central Library
            </button>
          </>
        ) : !libraryOpen ? (
          <>
            <h2 className="text-lg font-semibold">Choose a building</h2>
            <p className="mt-1 text-sm leading-relaxed text-neutral-600">
              Indoor browsing is available for Central Library.
            </p>
            <button type="button" onClick={openLibrary} className={`mt-4 w-full text-left ${selectionClasses} ${unselectedClasses}`}>
              <span className="block font-semibold text-maroon-dark">{centralLibrary.name}</span>
              <span className="block text-xs text-neutral-600">Building {centralLibrary.buildingNumber}</span>
            </button>
          </>
        ) : (
          <>
            <p className="text-xs font-medium text-neutral-600">Building {centralLibrary.buildingNumber}</p>
            <h2 ref={detailsHeading} tabIndex={-1} className="mt-1 text-lg font-semibold">{centralLibrary.name}</h2>
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold">Choose a floor</legend>
              <div className="mt-2 flex gap-2">
                {centralLibrary.floors.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.id === floor.id}
                    onClick={() => {
                      if (item.id !== floor.id) {
                        setFloorId(item.id);
                        setRoomName(null);
                      }
                    }}
                    className={`min-w-14 ${selectionClasses} ${item.id === floor.id ? selectedClasses : unselectedClasses}`}
                  >
                    {item.id}
                  </button>
                ))}
              </div>
            </fieldset>
            <a
              href={floorMapUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-maroon-dark underline underline-offset-2"
            >
              Open official {floor.id} floor map (PDF)
            </a>

            <h3 className="mt-2 text-sm font-semibold">{floor.id} study spaces</h3>
            <ul className="mt-2 space-y-2">
              {floor.spaces.map((space) => (
                <li key={space.name}>
                  <button
                    type="button"
                    aria-expanded={room?.name === space.name}
                    onClick={() => setRoomName(room?.name === space.name ? null : space.name)}
                    className={`w-full text-left ${selectionClasses} ${room?.name === space.name ? selectedClasses : unselectedClasses}`}
                  >
                    {space.name}
                  </button>
                  {room?.name === space.name && (
                    <div className="space-y-2 px-2 pt-2 pb-1 text-sm text-neutral-700">
                      <p>{room.description}</p>
                      <p className="font-medium">Availability unknown</p>
                      <a href={centralLibrary.rules} className="inline-flex min-h-11 items-center text-maroon-dark underline underline-offset-2">
                        Central Library access and use rules
                      </a>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}
