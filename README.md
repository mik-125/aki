# Aki / 空き

Find a free study room at Waseda University.

Aki is a Next.js web app. Today it has a 3D map of Waseda Campus that lists Central Library's study spaces floor by floor. Live room occupancy, using WiFi sensors in the rooms, has been designed but not built yet.

## Status

| Page | Path | State |
|---|---|---|
| 3D Map | `/map-3d` | **Working.** 3D campus buildings from Project PLATEAU, with Central Library highlighted and its study spaces listed by floor. Every space shows "Availability unknown". |
| Room Vacancy | `/vacancy` | Placeholder. Will show each room as Free, In use or No data. |
| Connector | `/connector` | Placeholder. Will become a status page for the room sensors. |

There's no backend yet: no API routes and no database.

## Getting started

You need Node.js 20.9 or newer (the minimum for Next.js 16) and npm.

```bash
npm install
npm run dev
```

Then open <http://127.0.0.1:3000>.

The dev and production servers only listen on `127.0.0.1`, so other devices can't reach them. To try the app on a phone on the same network, run `npx next dev --hostname 0.0.0.0` instead.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server (Turbopack). |
| `npm run build` | Makes a production build. This uses webpack (`--webpack`), not Turbopack. |
| `npm run start` | Serves the production build. |
| `npm run lint` | Runs ESLint. Any warning fails. |
| `npx tsc` | Type-checks without building. |

There's no test suite. Before you push, run `npm run lint`, `npx tsc` and `npm run build`.

If you change the map, check it in the dev server and in a production build (`npm run build && npm run start`). The two use different bundlers, and the map's web worker setup depends on the bundler.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 and MapLibre GL.

## Project layout

```
app/
  page.tsx            Home page
  globals.css         Tailwind theme: colour tokens and shared classes
  map-3d/             3D campus map
    CampusMap.tsx     The map itself (client component)
    campus-data.ts    Central Library's floors and study spaces
  vacancy/            Room Vacancy (placeholder)
  connector/          Connector (placeholder)
components/           Header menu and the "Coming soon" page layout
lib/nav.ts            The list of feature pages, used by the menu, home page and placeholders
public/maps/          Campus GeoJSON loaded by the map
docs/                 Design docs for room occupancy
```

To add a page, add it to `lib/nav.ts` and give it an icon in `shortcutIcons` in `app/page.tsx`. Type-checking fails until both are done.

[CLAUDE.md](CLAUDE.md) has more conventions: colour tokens, touch-target sizes, and the GeoJSON properties the map's layers depend on.

## Room occupancy (planned)

Small M5Stack AtomS3 boards in each room will run [RuView](https://github.com/ruvnet/RuView), which detects whether anyone is in a room from changes in WiFi signals. A small computer on site collects the boards' readings and sends per-room updates to this app over HTTPS. The `/vacancy` page then shows each room as Free, In use or No data. None of this has been built or tested yet.

The design is in `docs/`. Read them in this order:

| Doc | What's in it |
|---|---|
| [backend.md](docs/backend.md) | Plain-language walk-through, from the on-site box to the `/vacancy` page. Start here. |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | The full design: data formats, security, what happens when parts fail, planned changes to this repo, build order and open decisions. |
| [network-options.md](docs/network-options.md) | Five ways to give the sensors a WiFi network, and the questions to ask Waseda IT. |
| [box-hardware.md](docs/box-hardware.md) | Hardware options and prices for the on-site box. |
| [install-ruview-atoms3.md](docs/install-ruview-atoms3.md) | Step by step: building RuView's firmware and setting up each sensor board. |
| [ruview-esp32-findings.md](docs/ruview-esp32-findings.md) | The research behind the design: what RuView can and can't do, and the alternatives. |

## Map data

The campus buildings and roads are derived from the 2025 Shinjuku 3D City Model ([Project PLATEAU](https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025)) by Japan's Ministry of Land, Infrastructure, Transport and Tourism, under the [PLATEAU site policy](https://www.mlit.go.jp/plateau/site-policy/). This attribution is stored in `public/maps/waseda-campus.geojson` and shown under the map. Keep it in both places.
