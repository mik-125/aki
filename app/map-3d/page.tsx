import type { Metadata } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import CampusMap from "./CampusMap";

export const metadata: Metadata = { title: "3D Map" };

export default function MapPage() {
  return (
    <section aria-labelledby="campus-map-title" className="space-y-5">
      <div>
        <h1 id="campus-map-title" className="text-3xl font-bold tracking-tight sm:text-4xl">3D Campus Map</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-600 sm:text-base">
          Explore Waseda Campus and find study spaces by floor.
        </p>
      </div>
      <CampusMap />
    </section>
  );
}
