# Room occupancy: system architecture

*Draft, 27 November 2026. This is a proposal, and nothing here has been built or tested yet. The research behind it is in [ruview-esp32-findings.md](ruview-esp32-findings.md). A plain-language walk-through of the backend is in [backend.md](backend.md).*

## What we're building

The Room Vacancy page (`/vacancy`), and later the 3D map, will show whether each study space is free and how full it is. The data comes from M5Stack AtomS3 and AtomS3 Lite boards placed in the rooms, running RuView.

## The short version

- **Boards never talk to our app directly.** They send raw WiFi measurements to a small computer in the same building (the on-site box).
- **The on-site box runs two things:** RuView, which turns measurements into "someone here / nobody here", and a small program of ours, the room bridge.
- **The room bridge** works out which board belongs to which room and sends simple per-room updates to our Next.js backend over HTTPS. It only sends out, so nothing in the building is exposed to the internet.
- **Our backend** stores the latest state of each room. **The frontend** reads it from our own API.
- **The weak link is counting people.** RuView reliably answers "is anyone here?", but its head counts are rough estimates. See [The counting problem](#the-counting-problem).

---

## The big picture

```
 STUDY ROOM        AtomS3 board(s)
                   Measure how the WiFi signal changes as people move
                        │
                        │  raw measurements, 20+ per second per board
                        │  (local network only, never leaves the building)
                        ▼
 ON-SITE BOX       RuView server  (Docker, pinned version)
 (Pi 5 or           Turns measurements into: absent / present_still / present_moving
  mini PC)              │
                        │  live stream, about 10 updates per second (box-internal only)
                        ▼
                   Room bridge  (ours)
                    Maps boards to rooms, simplifies, sends only changes plus a heartbeat
                        │
                        │  HTTPS POST, outbound only, signed with a site key
                        ▼
 CLOUD             Our Next.js backend  (this repo)
                    POST /api/occupancy  →  database (latest state per room)
                        │
                        │  GET /api/rooms  (small JSON)
                        ▼
 BROWSER           /vacancy, /map-3d, /connector
```

---

## The parts

| Part | Where it runs | What it does | Who builds it | Size |
|---|---|---|---|---|
| **Sensor boards** (AtomS3) | In each room | Run RuView's firmware and send WiFi measurements | Configuration only | 2-line settings file |
| **Sensor network** | In the building | A password-protected 2.4 GHz WiFi network for the boards (see below) | University IT or us | No code |
| **RuView server** | On-site box | Works out presence and motion per board | RuView (pinned version) | One Docker command |
| **Room bridge** | On-site box, next to RuView | Maps boards to rooms, sends updates and heartbeats, flags offline boards | Us | About 100–150 lines (Node/TypeScript) |
| **Backend API + database** | Wherever we host this app | Receives updates, stores the latest state, serves the frontend | Us | About 100–200 lines + a database |
| **Frontend** | Students' browsers | Shows room status | Us (this repo) | The existing pages |

**Why the boards need their own network.** RuView's board setup only supports password-protected WiFi, not the personal-login WiFi (such as eduroam) that universities usually run. Campus networks also often block devices from talking to each other, which would stop boards reaching the on-site box. So we need one of these:
- **An IoT network from university IT:** 2.4 GHz, password-protected, and allowing boards to reach the box.
- **Our own WiFi access point in the area.** This also helps sensing, because RuView measures the signal between each board and the access point it's connected to, so we'd control where that access point sits.

The full list of five network options, with the equipment each needs and the questions for IT, is in [network-options.md](network-options.md).

---

## Following one update from start to finish

1. A student walks into Group Study Room 1.
2. The board in that room measures the change and sends it to the on-site box. This takes milliseconds.
3. RuView classifies that board as `present_moving`. It smooths its results, so this can take a few seconds.
4. The room bridge sees that board 3 (mapped to `central-library/2F/group-study-room-1`) changed from empty to occupied, and POSTs the change to our backend.
5. The backend stores the room's new state and the time.
6. The `/vacancy` page asks `GET /api/rooms` every 15–30 seconds and shows the room as **In use**.

From step 1 to step 6 should usually take under half a minute, mostly from the page's refresh interval. RuView's own delay hasn't been measured yet. We can switch to live push updates later if refreshing isn't fast enough.

---

## Data contracts

These are the agreements between the parts. Keeping them small and stable means any part can change without breaking the others.

**Room IDs.** Each study space in `app/map-3d/campus-data.ts` gets a stable `id`, for example `central-library/2F/group-study-room-1`. The same ID is used in the bridge config, the database and the frontend.

**Bridge config** (on the box), mapping each board to a room:

```json
{
  "siteId": "central-library",
  "boards": {
    "1": "central-library/2F/group-study-room-1",
    "2": "central-library/2F/group-study-room-2"
  }
}
```

The keys are the `--node-id` numbers given to each board during setup.

**Bridge → backend** (`POST /api/occupancy`, sent on every change and as a heartbeat every 30 seconds):

```json
{
  "siteId": "central-library",
  "sentAt": "2026-11-27T10:42:05Z",
  "rooms": [
    {
      "roomId": "central-library/2F/group-study-room-1",
      "status": "occupied",
      "activity": "moving",
      "count": null,
      "confidence": 0.81,
      "boardsOnline": 1,
      "boardsTotal": 1,
      "source": "ruview@v0.8.18-esp32"
    }
  ]
}
```

**Backend → frontend** (`GET /api/rooms`):

```json
[
  {
    "roomId": "central-library/2F/group-study-room-1",
    "status": "occupied",
    "count": null,
    "capacity": 6,
    "updatedAt": "2026-11-27T10:42:05Z"
  }
]
```

**Status values:**
- **`empty`** and **`occupied`** come from the sensors.
- **`unknown`** means there's no fresh data: a board is offline, the box is offline, or no heartbeat has arrived for 2 minutes.
- **Never show `empty` when the data is missing.** A room shown as free that isn't is the worst mistake this app can make.
- **`count` is `null`** until a reliable counting source exists (see below).

**How the bridge reads RuView** (from the live stream at `ws://localhost:3000/ws/sensing`):
- **Per board:** `nodes[i].node_id` and `nodes[i].node_inference`, which has `classification` (`absent`, `present_still`, `present_moving`), `confidence` and `age_ms`.
- **Whole server:** `room_inference` has `classification`, `confidence` and `contributing_nodes`. Its `classification` is `unavailable` when no board is fresh.
- **Live data only:** ignore any message whose `source` isn't `"esp32"`.

---

## Rooms and boards

**RuView treats every board connected to one server as a single room.** Its `room_inference` combines all of them. With several study rooms there are two ways to handle this:

- **A. One RuView server, with the bridge grouping by room.** The bridge reads each board's own result and combines them per room using the config above. It's the simplest setup and works best with one board per room. Start here.
- **B. One RuView server per room.** Run one Docker container per room, each listening on its own port, and set up each room's boards with that port (`--target-port`). RuView then combines its boards for that room only. Switch to this once rooms have several boards each.

**Boards can sense through walls.** RuView advertises this, so a board may pick up people in the next room. Board placement needs testing room by room, especially for small rooms side by side.

---

## The counting problem

We want to show how many people are in a room. RuView's own documentation is clear that its head counts are not reliable:
- **The board's own count** is described as a rough rule of thumb that reflects signal variety, not the number of people.
- **The server's estimate** is labelled a heuristic, and expects at most 1–3 people for a single board.
- **Only presence ("is anyone here?") has been properly tested.**

The study spaces in `campus-data.ts` come in two kinds, and they need different approaches:

| Space type | Examples | What students need | Can RuView provide it? |
|---|---|---|---|
| **Small, enclosed rooms** | Group Study Rooms 1–2 | Free or in use | **Yes, a good fit.** Presence is RuView's most tested feature. |
| **Large, open areas** | Commons 1–4, Silent Reading Rooms | How full it is | **No.** These areas almost always have someone in them, so "anyone here?" doesn't help. They need a real count. |

Ways to get real counts for large areas, which we haven't researched in depth yet:
- **Door counters** at the entrances, counting people in and out.
- **Device counts from the library's WiFi:** the number of phones and laptops connected to each access point in the area. This counts devices, not people, and needs university IT's cooperation.
- **Radar sensors that track several people at once.** These suit small areas only.

**This design doesn't depend on RuView.** Any of these sources can send the same bridge → backend message with `count` filled in. The frontend never knows which sensor a number came from.

**What the frontend should show until then:**
- **Small rooms:** "Free" or "In use".
- **Large areas:** "about N people" or "X% full", only once a real counting source is connected.
- **RuView's head-count estimates:** never shown as exact numbers.

---

## Security and privacy

- **Boards to box:** this traffic is unencrypted and has no password. Keep it on the separate sensor network, and set the box to accept data only from that network (`RUVIEW_UDP_ALLOW`).
- **RuView's API** is reachable only from the box itself. Its master password never leaves the box.
- **Bridge to backend:** HTTPS, started from the box, signed with a secret key per site. The backend rejects anything without a valid key.
- **Turn on RuView's privacy mode** (`RUVIEW_PRIVACY_MODE=true`). It stops RuView from producing heart rate, breathing and body pose, none of which we need.
- **Store and serve room-level states only**, never per-person data. Decide how long to keep history (for example, for a "usually busy at" chart).
- **Get permission before installing anything:** university IT (the network), the library (putting devices in rooms) and a privacy review. RuView's docs note that occupancy and movement data count as personal data under privacy regulations.

---

## When things go wrong

| Failure | What happens | What students see |
|---|---|---|
| A board goes offline | RuView marks it stale; the bridge reports `boardsOnline: 0` for that room | That room shows "No data" |
| The on-site box goes offline | Heartbeats stop, and after 2 minutes the backend marks that site's rooms `unknown` | Those rooms show "No data" |
| Our backend is down | The bridge keeps retrying and sends the latest state when it's back | Last known state, marked with its time |
| RuView sends something unexpected | The bridge skips it, and logs it if the format changed | No change; we fix the bridge |
| A board overheats | RuView's firmware reports its temperature status; the bridge can raise an alert | Nothing, if handled |

---

## Where this fits in the repo

| Location | Change |
|---|---|
| `app/map-3d/campus-data.ts` | Add a stable `id` (and `capacity`) to each study space. |
| `app/api/occupancy/route.ts` | **New.** `POST`: checks the site key, validates and stores updates. |
| `app/api/rooms/route.ts` | **New.** `GET`: latest state per room, with old data marked `unknown`. |
| `app/api/sensors/route.ts` | **New.** `GET`: board online/offline status for the Connector page. |
| `app/vacancy/page.tsx` | Replace the placeholder with the room list, refreshing every 15–30 seconds. |
| `app/connector/page.tsx` | Turn it into a **sensor status** page: each board's room, online/offline and last seen. Browsers can't connect to boards directly, so the "Connect device" button doesn't fit. Staff set up boards once over USB (see [install-ruview-atoms3.md](install-ruview-atoms3.md)). |
| `app/map-3d/CampusMap.tsx` | Later: colour spaces by status. |
| Room bridge | Lives outside the Next.js app because it runs on the on-site box. Use its own folder (for example `bridge/`) or its own repo. |

**Two notes on hosting:**
- **The database must survive restarts.** If the app runs on a serverless host, keeping data in memory won't work. Use a real database (for example Postgres or Redis); which one is still open.
- **The box must be able to reach `POST /api/occupancy`** over public HTTPS. Today `next dev` and `next start` only listen on `127.0.0.1`, which is fine for development.

---

## Build order

1. **Trial (1–2 weeks) and permissions, at the same time.** Run the side-by-side sensor test from the [findings doc](ruview-esp32-findings.md#10-recommendation-and-next-steps) in one small group study room. Start the conversations with the library, university IT and the privacy review now, because they take the longest.
2. **One room, end to end.** One board, the box, the bridge, the API and the `/vacancy` page showing Free / In use / No data.
3. **More rooms.** Add the Group Study Rooms, the sensor status page and map colouring.
4. **Counts for large areas.** Choose and connect a counting source for the Commons and reading rooms.

The parts after the bridge stay the same whichever sensing option wins the trial (RuView as-is, our own firmware, or radar). Only the parts on the on-site box change.

---

## Open questions and decisions

### Could change the plan

Answer these first.

- **Does RuView work well enough on the AtomS3 in real rooms?** The one-room trial answers this. The specific worries:
  - **Nobody has run it on this board.**
  - **Small boards can overheat.**
  - **Accuracy in rooms like ours hasn't been measured.**
  - **Sensors may pick up people in the next room** through the wall.
  - **Restarts are unknown territory.** Each sensor learns what the empty room looks like in its first minute after starting, and we don't know what happens if one restarts (for example after a power cut) while people are in the room.
- **How do we count people in large areas?** RuView only reliably answers "is anyone there?". That's enough for small group rooms, but the Commons and reading rooms need a real count, and no counting method has been chosen yet.
- **Will we get permission?** We need:
  - **the library,** for devices in its rooms,
  - **university IT,** for the network and wired connections,
  - **a privacy review,** because occupancy data counts as personal data.

  Any of these could say no or ask for changes.

### Decisions to make

- **Sensor network:** which of the five options in [network-options.md](network-options.md)? Ask IT first.
- **On-site box:** which hardware, and how many sensors can one box handle? Measure this during the trial. The options and prices are in [box-hardware.md](box-hardware.md).
- **Hosting:** where will this app be hosted? The bridge needs its public address.
- **Database:** which one? It has to keep data through server restarts.
- **First rooms:** which spaces get sensors first? We recommend the Group Study Rooms.
- **Rooms beyond Central Library:** every building and room we add needs its details in `campus-data.ts`. The 3D map currently only covers Waseda campus, not the other two campuses.
- **History and privacy:** how long do we keep history, and who signs off the privacy review?
- **Long-term ownership:** who replaces broken sensors, looks after the boxes and updates RuView once the current team moves on?
- **Sensing option:** once the trial is done, do we use RuView as-is, our own firmware, or another approach?

### Already settled

- **RuView's license is MIT,** so we can use and modify it freely.
- **Speed:** updates reach the page in under half a minute, which is enough for this app.
- **Security model:** boxes never accept connections from the internet. They only send updates out, signed with a per-box key.
