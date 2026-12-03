import L from "leaflet";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageOverlay, MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";
import { buildingLabel, campus, image, places, type Place } from "./data";

const bounds = L.latLngBounds([0, 0], [image.height, image.width]);
const center = bounds.getCenter();
const mapImage = `${import.meta.env.BASE_URL}campus.webp`;
const featured = new Map(["18", "21", "4", "5", "20", "1", "3", "14"].map((number, index) => [number, index]));
const point = ({ x, y }: Place) => L.latLng(image.height - y, x);
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type FocusRequest = { place: Place; request: number };

function MapControls({ onReset }: { onReset: () => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()), zoomlevelschange: () => setZoom(map.getZoom()) });
  return (
    <div className="map-controls" aria-label="Map controls">
      <div className="zoom-controls">
        <button type="button" aria-label="Zoom in" disabled={zoom >= map.getMaxZoom()} onClick={() => map.zoomIn(0.5, { animate: !reduceMotion() })}><Plus size={21} /></button>
        <button type="button" aria-label="Zoom out" disabled={zoom <= map.getMinZoom()} onClick={() => map.zoomOut(0.5, { animate: !reduceMotion() })}><Minus size={21} /></button>
      </div>
      <button type="button" className="recenter" aria-label="Recenter campus map" onClick={onReset}><LocateFixed size={21} /></button>
    </div>
  );
}

function Pin({ place, selected, onSelect }: { place: Place; selected: boolean; onSelect: (place: Place) => void }) {
  const icon = useMemo(() => {
    const holder = document.createElement("span");
    const badge = document.createElement("span");
    badge.className = "pin-badge";
    badge.textContent = place.number;
    const caption = document.createElement("span");
    caption.className = "pin-caption";
    caption.textContent = buildingLabel(place);
    caption.lang = "ja";
    holder.append(badge, caption);
    return L.divIcon({ className: `map-pin${selected ? " is-selected" : ""}`, html: holder, iconSize: [62, 57], iconAnchor: [31, 38] });
  }, [place, selected]);
  return <Marker
    keyboard
    title={`${place.name} · ${buildingLabel(place)}`}
    position={point(place)}
    icon={icon}
    zIndexOffset={selected ? 5000 : 0}
    eventHandlers={{ click: () => onSelect(place) }}
  />;
}

function MapLayers({ category, selectedId, focus, onSelect }: {
  category: string | null;
  selectedId?: string;
  focus: FocusRequest | null;
  onSelect: (place: Place) => void;
}) {
  const map = useMap();
  const [visible, setVisible] = useState<Place[]>([]);
  const [imageError, setImageError] = useState(false);
  const initialized = useRef(false);
  const lastFocus = useRef(0);
  const candidates = useMemo(() => places.filter((place) =>
    !category || place.categories.includes(category),
  ).sort((a, b) =>
    Number(b.id === selectedId) - Number(a.id === selectedId)
    || (featured.get(a.number) ?? 99) - (featured.get(b.number) ?? 99),
  ), [category, selectedId]);

  const fitMap = useCallback((resetView: boolean) => {
    const { x, y } = map.getSize();
    if (!x || !y) return;
    const cover = Math.ceil(Math.log2(Math.max(x / image.width, y / image.height)) * 8) / 8;
    const nextZoom = Math.min(cover + 1.5, Math.max(cover, map.getZoom()));
    map.setMaxZoom(Math.max(cover + 1.5, map.getMinZoom()));
    map.setMinZoom(cover);
    map.setMaxZoom(cover + 1.5);
    map.setView(resetView ? center : map.getCenter(), resetView ? cover : nextZoom, { animate: false });
  }, [map]);

  const updatePins = useCallback(() => {
    const displayed: L.Point[] = [];
    const inView = candidates.filter((place) => {
      const position = map.latLngToContainerPoint(point(place));
      const x = position.x;
      const y = position.y;
      const { x: width, y: height } = map.getSize();
      if (x < -24 || x > width + 24 || y < -20 || y > height + 30) return false;
      if (displayed.some((other) => Math.abs(x - other.x) < 49 && Math.abs(y - other.y) < 42)) return false;
      displayed.push(position);
      return true;
    });
    setVisible((old) => old.length === inView.length && old.every((place, index) => place === inView[index]) ? old : inView);
  }, [candidates, map]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!initialized.current) {
        fitMap(true);
        initialized.current = true;
      }
      updatePins();
    });
    return () => cancelAnimationFrame(frame);
  }, [fitMap, updatePins]);

  useMapEvents({
    moveend: updatePins,
    zoomend: updatePins,
    resize: () => {
      fitMap(false);
      updatePins();
    },
  });

  useEffect(() => {
    if (!category || !candidates.length) return;
    const { x: width, y: height } = map.getSize();
    const visibleMatch = candidates.some((place) => {
      const { x, y } = map.latLngToContainerPoint(point(place));
      return x >= 25 && x <= width - 25 && y >= 48 && y <= height - 42;
    });
    if (!visibleMatch) map.panTo(point(candidates[0]), { animate: !reduceMotion(), duration: 0.35 });
  }, [candidates, category, map]);

  useEffect(() => {
    if (!focus || lastFocus.current === focus.request) return;
    lastFocus.current = focus.request;
    const zoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom(), map.getMinZoom() + 0.5));
    const offset = map.getSize().x < 640 ? map.getSize().y * 0.15 : 0;
    const destination = map.unproject(map.project(point(focus.place), zoom).add([0, offset]), zoom);
    if (reduceMotion()) {
      map.setView(destination, zoom, { animate: false });
    } else {
      map.flyTo(destination, zoom, { duration: 0.65 });
    }
  }, [focus, map]);

  return <>
    <ImageOverlay alt="Illustrated isometric map of Waseda Campus" url={mapImage} bounds={bounds} eventHandlers={{
      error: () => setImageError(true), load: () => setImageError(false),
    }} />
    {visible.map((place) => <Pin key={place.id} place={place} selected={place.id === selectedId} onSelect={onSelect} />)}
    {imageError && <p role="alert" className="map-error">The campus illustration could not load. You can still browse places in Search.</p>}
    <MapControls onReset={() => fitMap(true)} />
  </>;
}

export default function CampusMap(props: Parameters<typeof MapLayers>[0]) {
  return <div className="map-stage" role="region" aria-label="Illustrated campus map">
    <MapContainer
      crs={L.CRS.Simple}
      center={center}
      zoom={-2}
      minZoom={-5}
      maxZoom={3}
      maxBounds={bounds}
      maxBoundsViscosity={1}
      attributionControl={false}
      zoomControl={false}
      zoomSnap={0.125}
      zoomDelta={0.5}
      className="campus-map"
    >
      <MapLayers {...props} />
    </MapContainer>
    <a className="map-credit" href={campus.attributionUrl} target="_blank" rel="noreferrer">Map data © {campus.attribution}</a>
  </div>;
}
