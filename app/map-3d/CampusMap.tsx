"use client";

import type { ExpressionSpecification, GeoJSONSourceSpecification, Map as CampusMapInstance, Popup as CampusPopup, StyleSpecification } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { campusBounds, campusCenter, campusMapUrl, centralLibrary, plateauDatasetUrl, studyBuildings } from "./campus-data";
import StudySpacePanel from "./StudySpacePanel";

const campusSource = "waseda-campus";
const buildingLayer = "buildings";
const libraryLayer = "central-library";
const roofLayer = "building-roofs";
const initialBuildingScale = 0.08;
const revealDuration = 800;
const mapGround = "#dce8c9";
const fullBuildingHeight: ExpressionSpecification = ["get", "height"];
const wallHeight: ExpressionSpecification = ["max", 0, ["-", fullBuildingHeight, 0.65]];
// Use an illustrated palette by height, with a separate roof color for each group.
const wallColor: ExpressionSpecification = [
  "step", fullBuildingHeight, "#ead3a6",
  9, "#f2dfb4", 15, "#e3aa86", 23, "#ead1aa", 30, "#a5c9bc", 43, "#bcb6d4", 56, "#a1bdd8",
];
const roofColor: ExpressionSpecification = [
  "case", ["has", "building"], "#9e485d",
  ["step", fullBuildingHeight, "#ba8c6b",
    9, "#d2ab70", 15, "#b67661", 23, "#c69b67", 30, "#719f91", 43, "#9387af", 56, "#6d90af"],
];
const overview = { bearing: 180, pitch: 47 };

const style: Omit<StyleSpecification, "sources"> = {
  version: 8,
  light: { anchor: "map", color: "#fff5e6", intensity: 0.40, position: [1.5, 220, 40] },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": mapGround } },
    {
      id: "roads",
      type: "fill",
      source: campusSource,
      filter: ["==", ["get", "kind"], "road"],
      paint: { "fill-color": "#f6f0df", "fill-outline-color": "#d7d4bc" },
    },
    {
      id: buildingLayer,
      type: "fill-extrusion",
      source: campusSource,
      filter: ["all", ["==", ["get", "kind"], "building"], ["!", ["has", "building"]]],
      paint: {
        "fill-extrusion-color": wallColor,
        "fill-extrusion-height": wallHeight,
      },
    },
    {
      id: libraryLayer,
      type: "fill-extrusion",
      source: campusSource,
      filter: ["==", ["get", "building"], centralLibrary.id],
      paint: { "fill-extrusion-color": "#d89098", "fill-extrusion-height": wallHeight },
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
  const boundsCamera = map.cameraForBounds(campusBounds, { padding: 54, bearing: overview.bearing });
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
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [openBuildingId, setOpenBuildingId] = useState<string | null>(null);

  const openBuilding = useCallback((id: string) => {
    setOpenBuildingId(id);
    requestAnimationFrame(() => libraryHeading.current?.focus());
  }, []);
  const openLibrary = useCallback(() => openBuilding(centralLibrary.id), [openBuilding]);

  useEffect(() => {
    const container = mapContainer.current;
    if (!container) return;

    const controller = new AbortController();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let map: CampusMapInstance | undefined;
    let hoverPopup: CampusPopup | undefined;
    let stopReveal: (() => void) | undefined;
    let loaded = false;

    async function initializeMap(container: HTMLDivElement) {
      try {
        const [{ Map, NavigationControl, Popup, setWorkerUrl }, response] = await Promise.all([
          import("maplibre-gl"),
          fetch("/maps/waseda-campus.geojson?v=numbered-buildings", {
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

        // Use the URL emitted by Next.js for the worker bundle.
        const worker = new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url);
        setWorkerUrl(new URL(worker.pathname, window.location.origin).href);

        const animateBuildings = !reducedMotion.matches;
        const layers = animateBuildings ? style.layers.map((layer) => layer.type === "fill-extrusion" ? {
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
          maxPitch: 65,
          scrollZoom: true,
          attributionControl: false,
          canvasContextAttributes: { antialias: true },
        });
        map = campusMap;
        mapRef.current = campusMap;
        campusMap.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
        resetCampusView(campusMap);

        campusMap.on("error", () => {
          if (!loaded) setMapStatus("unavailable");
        });
        campusMap.on("webglcontextlost", () => setMapStatus("unavailable"));
        campusMap.on("webglcontextrestored", () => setMapStatus(loaded ? "ready" : "loading"));
        campusMap.once("load", () => {
          loaded = true;
          hoverPopup = new Popup({ closeButton: false, closeOnClick: false, offset: 12 });
          campusMap.on("click", libraryLayer, openLibrary);
          // Other buildings with study-space data open their panel too (matched by footprint label).
          campusMap.on("click", roofLayer, (event) => {
            const label = event.features?.[0]?.properties?.label;
            const match = studyBuildings.find(({ mapLabel }) => mapLabel === label);
            if (match && match.id !== centralLibrary.id) openBuilding(match.id);
          });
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

      <aside aria-label="Study spaces" className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
        <StudySpacePanel
          ref={libraryHeading}
          openBuildingId={openBuildingId}
          onOpenBuilding={openBuilding}
          onClose={() => setOpenBuildingId(null)}
        />
      </aside>
    </div>
  );
}
