# How the backend works

*Draft, 27 November 2026. A plain-language walk-through of what happens to the data after it reaches the box. Nothing here is built yet. The exact message formats and file changes are in [ARCHITECTURE.md](ARCHITECTURE.md).*

## The big picture

Once the data reaches the box (for example a Raspberry Pi), it goes through four stops before a student sees it:

```
 ON THE BOX (e.g. the Pi)            OUR WEBSITE (this repo)                 STUDENT'S PHONE

 RuView ──▶ Room bridge ──internet──▶ Backend ──▶ Database                   /vacancy page
                                         ▲                                        │
                                         └────── "what's the latest?" ◀───────────┘
                                                      every 15–30 s
```

There is one box per campus (or per building, depending on the [network option](network-options.md)), and all boxes send to the same website.

---

## Step by step

### 1. RuView works out what each sensor sees

About 10 times a second, RuView turns the raw WiFi measurements into a simple answer for each sensor:
- *nobody here*
- *someone here and still*
- *someone here and moving*

RuView does this part already. We don't write it.

### 2. Our room bridge turns sensors into rooms

The room bridge is a small program of ours that runs on the box next to RuView. It:
- **Looks up which room each sensor is in,** using a list we write, for example "sensor 7 = Central Library, 2F, Group Study Room 1".
- **Simplifies the answer** to *empty* or *occupied*.
- **Only speaks when something changes,** for example "Group Study Room 1 is now occupied", instead of repeating itself 10 times a second.
- **Sends an "I'm still here" message every 30 seconds,** even when nothing changes. That's how the website can tell whether the box is still working.

### 3. The bridge sends updates to our website

Updates go over the normal internet using HTTPS, the same secure connection a browser uses.
- **Every message carries a secret key.** Each box has its own key, which proves the message came from our box, so nobody can send fake "room is empty" messages.
- **If the website is down,** the bridge keeps trying and sends the latest state once it's back.

### 4. The backend saves it in a database

The backend is the part of our website that runs on the server, not in the student's browser. When an update arrives, it:
1. checks the secret key,
2. checks the message looks right, and
3. stores each room's latest state and the time.

Think of the database as a whiteboard with one line per room:

| Room | Status | Last updated |
|---|---|---|
| Group Study Room 1 | occupied | 10:42:05 |
| Group Study Room 2 | empty | 10:41:30 |

We need a real database rather than keeping this in the server's memory. Website servers restart, and the whiteboard would be wiped each time.

### 5. The page reads the whiteboard

Every 15–30 seconds, the `/vacancy` page asks the backend "what's the latest?". The backend reads the database and returns a short list. The page then shows each room as **Free**, **In use** or **No data**.

From a student walking into a room to the page changing should usually take under half a minute, mostly because of how often the page asks.

---

## "No data" is a feature, not a bug

If a room hasn't been updated for **2 minutes**, the backend marks it unknown instead of trusting old data. The page then shows **No data**. This happens when:
- a sensor has died,
- a box has lost power or internet, or
- the box's "I'm still here" messages have stopped.

**Never show a room as free when nobody knows.** Sending a student to a room that turns out to be full is the worst mistake this app can make.

## Why students don't connect to the box directly

- **Safety.** The box stays hidden from the internet. It only sends messages out, so nothing can connect into it from outside.
- **Load.** A small Pi couldn't serve hundreds of students' phones. A website can.
- **One place for every campus.** Students see all three campuses on one page, even though the data comes from several boxes.

---

## What we need to build

| Part | Where it runs | What it does | Rough size |
|---|---|---|---|
| Room bridge | Each box, next to RuView | Maps sensors to rooms; sends changes and "I'm still here" messages | About 100–150 lines |
| Receive endpoint (`POST /api/occupancy`) | Our website | Checks the key and message, and saves to the database | Part of about 100–200 lines for the whole backend |
| Rooms endpoint (`GET /api/rooms`) | Our website | Returns each room's latest state, marking stale rooms unknown | (included above) |
| Sensors endpoint (`GET /api/sensors`) | Our website | Online/offline status of each sensor, for the Connector page | (included above) |
| Database | Wherever we host the website | Remembers each room's latest state | Setup, not code |
| `/vacancy` page | Students' browsers | Shows Free / In use / No data | Replaces the current placeholder |

## Still to decide

- **Hosting:** where will the website run? The boxes need its public address to send updates.
- **Database:** which one, for example Postgres or Redis? It has to keep data through server restarts.
- **History:** do we keep past data, for example for a "usually busy at 3 pm" chart? If so, how long? This also affects the privacy review.
- **Live updates:** checking every 15–30 seconds is the simple start. Instant updates are possible later if that isn't fast enough.
