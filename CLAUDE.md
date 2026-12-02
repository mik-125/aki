# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Aki (空き) is a web app for finding free study rooms at Waseda University. The npm package is named `waseda-study-room-finder`.

**Stack:** Next.js 16 (App Router), React 19, TypeScript in strict mode, Tailwind CSS 4, and MapLibre GL for the 3D campus map.

**Current state:**
- **No backend yet.** There are no API routes or database.
- **Two pages are placeholders:** Room Vacancy (`/vacancy`) and Connector (`/connector`).
- **The 3D Map (`/map-3d`) is the only real feature.**

## Commands

```bash
npm run dev     # dev server (Turbopack) at http://127.0.0.1:3000
npm run build   # production build; forces webpack (--webpack), unlike dev
npm run start   # serve the production build
npm run lint    # ESLint (Next core-web-vitals + TypeScript); any warning fails
npx tsc         # type-check only (tsconfig sets noEmit)
```

- **No test suite.** Verify changes with `npm run lint`, `npx tsc` and `npm run build`.
- **Check map changes with `npm run build` as well as `dev`.** Dev and build use different bundlers, and the map's worker setup depends on the bundler.
- **`dev` and `start` bind to `127.0.0.1` only.** Other devices on the network can't reach the app unless `--hostname` changes.

## Architecture

### `lib/nav.ts` drives navigation

`lib/nav.ts` is the single list of feature pages (label, `href`, description). Three places read it:
- **`components/NavDropdown.tsx`:** the header menu.
- **`app/page.tsx`:** the home page cards. Its `shortcutIcons` map is typed `satisfies Record<href, string>`, so a new nav item without an icon there is a type error.
- **`components/PlaceholderPage.tsx`:** looks up the page's label and description by `href` for "Coming soon" pages.

### Styling

- **Tailwind 4 is configured in CSS,** with no `tailwind.config` file. Design tokens (`maroon`, `maroon-dark`, `maroon-soft`, `paper`, `ink`, `muted`, `line`) live in the `@theme` block of `app/globals.css`, next to the `.aki-hero` and `.aki-door-art` classes. Use the tokens rather than new hex colours in UI chrome.
- **Imports are relative.** There's no `@/` path alias.
- **Interactive elements use `min-h-11`** (44 px touch targets).

### 3D campus map (`app/map-3d/`)

**Files:**
- **`page.tsx`** is a server component. It imports MapLibre's CSS and renders `CampusMap.tsx`.
- **`CampusMap.tsx`** is a client component. It loads `maplibre-gl` with a dynamic import and points MapLibre's worker at the bundled `maplibre-gl-worker.mjs` via `setWorkerUrl`. It fetches `public/maps/waseda-campus.geojson` at runtime with a `?v=` query, so change that value when the GeoJSON changes.
- **`campus-data.ts`** holds the indoor data: Central Library and Building 7, each with floors and study spaces. Every space has a stable `id` (`<building>/<floor>/<slug>`, never rename it), a `kind` (`room` = small, presence only; `area` = large, needs a crowd level) and a `capacity` (`null` until confirmed).
- **`StudySpacePanel.tsx`** is the building list, schematic floor plan and space list. It doesn't depend on MapLibre, so it can move to another map viewer unchanged.
- **`lib/room-status.ts`** turns a room status into one of the five occupancy levels: **Empty, Quiet, Moderate, Busy, Full**, or **No data**. These five names are fixed. Status currently comes from `sampleRoomStatuses` (labelled as sample data in the UI) until `GET /api/rooms` exists.

**The map style is defined inline.** There's no basemap or tile server; everything comes from the one GeoJSON file. Layers filter on these feature properties, so keep the GeoJSON and the layer definitions in sync:

| Property | Meaning |
|---|---|
| `kind` | `"building"` or `"road"` |
| `height` | Building height in metres. Drives extrusion height and the colour steps. |
| `label` | Hover popup text |
| `building` | Only on Central Library's footprint, equal to `centralLibrary.id`. It makes that building highlighted and clickable. |

**The GeoJSON is derived from Project PLATEAU** (Shinjuku, 2025). Keep its attribution, which is in the file and shown under the map.

**The map degrades gracefully.** It respects `prefers-reduced-motion` by skipping the building-rise animation, and shows a text status if WebGL or the data fails to load.

## Planned: room occupancy (designed, not built)

`docs/` holds the design for live room occupancy:
- **`docs/ARCHITECTURE.md`:** the end-to-end design, data contracts and the planned file changes in this repo.
- **`docs/ruview-esp32-findings.md`:** research on RuView and the hardware.
- **`docs/install-ruview-atoms3.md`:** setting up a sensor board.
- **`docs/backend.md`:** a plain-language walk-through of the backend, from the box to the `/vacancy` page.
- **`docs/network-options.md`:** the five options for the sensors' WiFi network, which decide how many boxes are needed.
- **`docs/box-hardware.md`:** hardware options and prices for the on-site box.

**Data path:** M5Stack AtomS3 sensors running RuView → an on-site box per campus network, running RuView and our "room bridge" → HTTPS POST to this app (`POST /api/occupancy`) → database → `GET /api/rooms` → `/vacancy`.

Read `docs/ARCHITECTURE.md` before working on `/vacancy`, `/connector`, API routes or `campus-data.ts`. Key points:
- **Room status is `empty`, `occupied` or `unknown`.** Never show `empty` when data is missing or stale.
- **`count` stays `null`.** RuView's head counts are unreliable; it reliably detects presence only.
- **Each study space will need a stable `id` and a `capacity`** in `campus-data.ts`.
- **Connector becomes a sensor status page.** Browsers don't connect to the boards, so the page's disabled "Connect device" button and its description in `lib/nav.ts` reflect an older plan.
