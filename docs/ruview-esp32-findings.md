# RuView + ESP32: research findings

*Last updated 27 November 2026. This is desk research from RuView's code and docs. Nothing has been tested on our boards yet. RuView changes several times a day, so recheck anything here before acting on it.*

## Summary

- **RuView is not a code library.** It has three parts: firmware (the program that runs on each board), a server that runs on a computer on site, and an API our app reads from.
- **Our M5Stack AtomS3 and AtomS3 Lite boards can run it**, because they have the right chip. They need a custom build and an eye on heat. **The ESP32-PICO can't run RuView.**
- **Using RuView as-is needs about 50–100 lines of our own code.** Most of the effort goes into setup, board placement and testing, not programming.
- **The server should run on a small always-on computer on site**, not on a laptop and not in the cloud.
- **Lock to one RuView version** (`v0.8.18-esp32` as of today) and keep our own copy of it.
- **Our frontend shouldn't talk to RuView directly.** A small backend of ours should sit in between.
- **Writing our own firmware is a real alternative.** Before choosing, run a 1–2 week side-by-side test in one room.

---

## 1. How RuView works

WiFi signals bounce off walls, furniture and people. When someone enters a room or moves, the signal changes slightly. An ESP32 can measure those changes many times a second; the measurements are called CSI, or channel state information. RuView turns them into a simple answer: is someone here, and are they moving?

```
ESP32 boards ──measurements──▶ RuView server (on site) ──"empty / someone still / someone moving"──▶ our app
```

- **The boards** listen to WiFi and send measurements. No cameras or microphones are involved.
- **The server** turns the measurements into results.
- **Our app** reads the results from the server's API.

**"Installing RuView on a board"** means flashing RuView's firmware onto it. That replaces whatever program the board runs today. From then on the board does only RuView's job and can't run our code alongside it.

---

## 2. Our hardware

### M5Stack AtomS3 and AtomS3 Lite: right chip, but untested boards

The AtomS3 Lite is the AtomS3 without the screen and motion sensor. It has the same chip and storage, so everything in this document applies to both, and both use the same firmware files.

| | AtomS3 | AtomS3 Lite | What it means for RuView |
|---|---|---|---|
| Chip | ESP32-S3 (ESP32-S3FN8) | Same | RuView's main supported chip. |
| Storage (flash) | 8 MB | Same | Enough. |
| Extra memory (PSRAM) | None | None | RuView's default build doesn't use it. It's only needed for optional add-on modules. |
| USB | One USB-C port, wired to the chip's built-in USB | Same | Flashing, setup and logs all work over USB-C. |
| Screen | Small built-in screen | None | RuView doesn't support the AtomS3's screen, so it stays blank. |
| Light | None | One colour LED | RuView never turns the Lite's LED on. |
| Size | 24 × 24 × 12.9 mm, in a plastic case | 24 × 24 × 9.5 mm | Heat risk (below). |
| Price (Switch Science) | ¥3,014, being discontinued | ¥1,793 | Buy Lites for new rooms. |

RuView's docs never mention M5Stack, so no one has confirmed it works on these boards. Three adjustments, the same for both:

1. **Build the firmware ourselves; don't use the downloads.** RuView's ready-made 8 MB firmware looks for one specific screen. On other boards it can wrongly detect that screen, and sensing then stops completely. RuView's "no screen" setting fixes this. The ready-made 4 MB firmware avoids the screen problem, but it's built without some network settings RuView's main build uses to avoid dropping data.
2. **Turn off RuView's light feature.** It flickers a light on a pin (GPIO 48) where RuView's reference boards have one. Neither board has a light there.
3. **Watch the heat. This is the main risk.** RuView keeps WiFi running at full power all the time. Its docs warn that very small boards can overheat, and in one report boards that ran hot never powered on again. Test one board of each kind first, in open air, and feel it during the first 10–15 minutes. The firmware also reports its own temperature status.

### ESP32-PICO: not supported by RuView

The ESP32-PICO is the original ESP32 chip in a smaller package. RuView only makes firmware for the newer S3, C6 and C5 chips. (RuView's README says the original ESP32 is "single-core", which is wrong: it has two cores. Either way, RuView's firmware isn't built for it.) The PICO can still do WiFi sensing with other software, such as ESPectre or Espressif's esp-radar library (see section 9).

---

## 3. What RuView can and can't do

This is what RuView's own documentation says:

- **Presence and motion** is the most mature feature. The output is one of three values: `absent`, `present_still` or `present_moving`. It's a rule of thumb, not a trained model, so interference from fans, microwaves and similar can trigger it. Each board learns what the empty room looks like during its first 60 seconds after starting.
- **One board** detects presence and motion along one signal path. Locating people in a room needs 3–6 boards plus calibration.
- **Person count** is a rough estimate that doesn't reflect how many people are actually there.
- **Breathing and heart rate** are experimental and not medical-grade.
- **Body pose** is below RuView's own accuracy target.

**How mature the project is:**
- **Very popular:** about 105k GitHub stars, with changes every day.
- **Still beta:** it calls itself beta, every recent ESP32 firmware release is marked "prerelease", and there are about 650 open issues.
- **Docs lag the code.** The firmware README still calls v0.8.16 the newest firmware, but v0.8.18 is out. A code comment says the live data stream needs no password, but the code requires one.

---

## 4. Setup steps (RuView as-is)

*The full step-by-step guide for the boards is [install-ruview-atoms3.md](install-ruview-atoms3.md). This section is the short version, including the server.*

You'll need Docker, Python and esptool (`python -m pip install esptool==5.6.0 esp-idf-nvs-partition-gen==0.3.0`).

**1. Get RuView at the pinned version**, ideally from our own fork:

```bash
git clone --branch v0.8.18-esp32 https://github.com/ruvnet/RuView.git
cd RuView
```

**2. Add the AtomS3 settings file and build.** Save this as `firmware/esp32-csi-node/sdkconfig.defaults.atoms3`:

```
# Turn off RuView's flashing-light feature (the AtomS3 has no light on the pin RuView uses)
CONFIG_LED_GAMMA_VIZ=n
```

Then build once. This combines RuView's defaults, its "no screen" setting and our file:

```bash
docker run --rm -v "$(pwd)/firmware/esp32-csi-node:/project" -w /project espressif/idf:v5.4 bash -c \
  "rm -rf build sdkconfig && \
   idf.py -DSDKCONFIG_DEFAULTS='sdkconfig.defaults;sdkconfig.defaults.devkitc;sdkconfig.defaults.atoms3' set-target esp32s3 && \
   idf.py -DSDKCONFIG_DEFAULTS='sdkconfig.defaults;sdkconfig.defaults.devkitc;sdkconfig.defaults.atoms3' build"
```

**3. Check each board, then flash it.** On a Mac the board shows up as `/dev/cu.usbmodem…`:

```bash
python -m esptool --port /dev/cu.usbmodemXXXX chip-id    # should say ESP32-S3
python -m esptool --port /dev/cu.usbmodemXXXX flash-id   # should show 8 MB

python -m esptool --chip esp32s3 --port /dev/cu.usbmodemXXXX --baud 460800 \
  write_flash --flash_mode dio --flash_size 8MB \
  0x0     firmware/esp32-csi-node/build/bootloader/bootloader.bin \
  0x8000  firmware/esp32-csi-node/build/partition_table/partition-table.bin \
  0xf000  firmware/esp32-csi-node/build/ota_data_initial.bin \
  0x20000 firmware/esp32-csi-node/build/esp32-csi-node.bin
```

If the Mac can't connect, M5Stack's instructions are to hold the reset button on the side for about 2 seconds until a green light shows, then try again.

**4. Give each board its WiFi details, the server's address and its own number.** Every board defaults to number 1, so set `--node-id` or the boards overwrite each other. Leave out the password option and the script asks for it, which keeps it out of shell history. The AtomS3 only joins 2.4 GHz WiFi.

```bash
python firmware/esp32-csi-node/provision.py --port /dev/cu.usbmodemXXXX \
  --ssid "OurWiFi" --target-ip <server box IP> --node-id 1    # 2, 3, … for the next boards
```

**5. Start the server on the on-site box** (see section 5). Replace `192.168.1.0/24` with the network's address range:

```bash
export RUVIEW_API_TOKEN=$(openssl rand -hex 32)   # keep this in a password manager
docker run -d --name ruview --restart unless-stopped \
  -p 127.0.0.1:3000:3000 -p 5005:5005/udp \
  -e RUVIEW_API_TOKEN -e CSI_SOURCE=esp32 -e RUVIEW_UDP_ALLOW=192.168.1.0/24 \
  ruvnet/wifi-densepose:v0.8.18-esp32
```

- **`CSI_SOURCE=esp32` must be set explicitly.** Otherwise the server shows simulated data until a board connects.
- **The command differs on a Mac.** It is written for a Linux box. Docker on a Mac hides the boards' real addresses, so the allowlist has to name Docker's gateway instead.
- **Only the box itself can reach the API.** The `127.0.0.1:3000` setting means that. To reach the API from another machine on the network, publish port 3000 more widely and set `SENSING_ALLOWED_HOSTS`.

**6. Check that data is arriving.**

```bash
curl -s -H "Authorization: Bearer $RUVIEW_API_TOKEN" localhost:3000/api/v1/status  # want "source_state":"live_unverified"
curl -s -H "Authorization: Bearer $RUVIEW_API_TOKEN" localhost:3000/api/v1/nodes   # one entry per board
```

If a board sends too few measurements, run `python scripts/csi-udp-poke.py <board IP> --hz 50 --seconds 60` from a computer on the network. It creates the WiFi traffic the measurements depend on.

**7. On first start:** keep the room empty for 60 seconds and check the board's temperature.

---

## 5. Hosting the server

**Not on a laptop.** Laptops sleep, move and restart for updates, and sensing stops every time.

**Not in the cloud.** Boards send their measurements without encryption or a password. A cloud server would have to accept that traffic from the open internet, where anyone could send it fake data.

**Use a small always-on computer on the same network as the boards:**
- **Hardware:** a Raspberry Pi 5, a mini PC, or any always-on Linux machine already on site. RuView's server image is published for both ARM (Raspberry Pi) and Intel/AMD computers. One box handles a few boards easily.
- **Fixed address:** give the box a fixed address in the router settings, so the boards can always find it.
- **Restarts:** the `--restart unless-stopped` option brings RuView back after a power cut. If the box goes down, sensing pauses; the boards keep sending and the box picks up again when it's back.

**Getting results to our app.** If the app runs in the cloud, have the box send results out rather than letting the app connect in. Then nothing on site is exposed to the internet.

| Option | Code on the box | How it works |
|---|---|---|
| **A. RuView's built-in MQTT output** | None | MQTT is a standard messaging system for devices. RuView sends results, encrypted, to a hosted MQTT service (for example HiveMQ Cloud, EMQX Cloud or AWS IoT Core), and our app subscribes. Add `--mqtt --mqtt-host <service> --mqtt-tls --mqtt-username <user> --mqtt-password-env MQTT_PASSWORD` to the end of the `docker run` command, plus `-e MQTT_PASSWORD`. Messages use Home Assistant's layout, which is a bit wordy. |
| **B. A small forwarder** | ~30–50 lines | The client in section 6 runs on the box and sends each change to our backend over HTTPS. We get full control over the format. |
| **C. A private tunnel** (Tailscale or WireGuard) | None | Our backend reaches the box as if it were on the same network. It's also handy for remote maintenance, but it's more to manage. |
| **D. App on the same network** | None | The app's backend connects to the box directly. |

---

## 6. Using the data in our app

**RuView's server is an API.** It has two parts:
- **A live stream (WebSocket)** at `/ws/sensing`, which pushes about 10 updates a second.
- **Request/response endpoints** under `/api/v1/…`, such as status and nodes.

**Signing in:**
- **Server-side code** sends the token as an `Authorization: Bearer …` header.
- **Browsers** can't attach that header to a WebSocket. They need a single-use ticket, which our backend gets with `POST /api/v1/ws-ticket` (valid for 30 seconds); the browser then connects to `/ws/sensing?ticket=…`. The live stream has required this since July 2026.

**The fields we care about in each update** (checked against v0.8.18):

| Field | Meaning |
|---|---|
| `type` | `"sensing_update"` |
| `source` | `"esp32"` while live. `"esp32:offline"` after 5 seconds without data. `"simulated"` for test data. Ignore anything except `"esp32"`. |
| `classification.motion_level` | `"absent"`, `"present_still"` or `"present_moving"` |
| `classification.presence` / `.confidence` | true/false, and a 0–1 score |
| `nodes[].node_inference` | Each board's own result |
| `room_inference` | All boards combined; use this once there are several boards. Its exact fields aren't checked yet. |

**Our frontend shouldn't call RuView directly:**
1. **The password.** RuView has one master password that also controls settings, recordings and models. Anything in frontend code is visible to every visitor.
2. **Location.** The server sits on the site's local network. Opening it to the internet carries the same risk as hosting it in the cloud.
3. **Browser rules.** RuView's code doesn't appear to send the CORS headers that let a page on our site read another site's responses. It also rejects requests addressed to host names it doesn't recognise.
4. **Volume and format.** About 10 updates a second, each carrying raw signal numbers for every board, is far more than a frontend needs. The format can also change between versions.

**Recommended shape:**

```
RuView server ──▶ our small backend ──▶ our frontend
(on site)        (holds the password,     (gets only what it needs, e.g.
                  simplifies the data)     "Room 1: occupied, moving, since 10:42")
```

If RuView changes its format, we fix a few lines in the backend and the frontend doesn't notice.

**Starting point for the backend client** (Node/TypeScript, `npm install ws`):

```ts
import WebSocket from "ws";

function connect() {
  const ws = new WebSocket("ws://localhost:3000/ws/sensing", {
    headers: { Authorization: `Bearer ${process.env.RUVIEW_API_TOKEN}` },
  });
  let last: string | undefined;

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type !== "sensing_update" || msg.source !== "esp32") return; // skip simulated/offline
    const { motion_level, confidence } = msg.classification; // "absent" | "present_still" | "present_moving"
    if (motion_level !== last) {
      last = motion_level;
      // Replace with: save it, push it to our frontend, or send it to our cloud backend
      console.log(new Date().toISOString(), motion_level, confidence);
    }
  });
  ws.on("close", () => setTimeout(connect, 2000)); // reconnect
  ws.on("error", (e) => console.error(e.message));
}
connect();
```

For internal testing on site, RuView's built-in dashboard at `http://<box>:3000/ui/` can stand in for all of this.

---

## 7. Versions

- **Use one version label for both halves.** Each RuView release label (for example `v0.8.18-esp32`) exists both as source code, which we build the firmware from, and as a server image (`ruvnet/wifi-densepose:v0.8.18-esp32`). Never use `latest`, because it changes daily.
- **Start with the newest label when the trial begins** (v0.8.18 today). None of the recent releases has been tested for sensing accuracy on real boards. The last one RuView ran on real boards (v0.8.8) is missing a fix that matters for S3 chips, so newest is the better choice.
- **Keep our own copy.** Fork the repo to our GitHub organisation and save the server image to our own registry, so a change or removal upstream can't break us.
- **Upgrade deliberately.** Try a new version on one board and the test box first, then roll it out.

---

## 8. How much code (RuView as-is)

| Part | Our code | Notes |
|---|---|---|
| Boards | 2 lines | The AtomS3 settings file. Building, flashing and setup are commands. |
| Server box | 0 lines | One `docker run` command, or a ~25-line Docker Compose file. |
| Results to our app | 20–50 lines | The client above, an MQTT subscriber, or a forwarder. |
| Optional setup script | ~20 lines | Flashes and sets up a board in one command. |
| **Total** | **about 50–100 lines** | Plus whatever our app does with the results, which is the same for every option. |

Most of the work is setup, board placement, checking results against reality, and keeping up with RuView updates.

---

## 9. Alternatives: writing our own firmware

| Option | Runs on the board | We write | On-site server box? | ESP32-PICO usable? |
|---|---|---|---|---|
| **1. RuView as-is** | RuView's firmware | Only the app connection | Yes | No |
| **2. Our firmware + RuView server** | Our firmware, sending raw measurements in RuView's format | Firmware + app connection | Yes | Maybe (untested) |
| **3. Our firmware, detection on the board** | Our firmware, which decides "movement / no movement" itself | Firmware, room tuning + app connection | No, boards report straight to our app | Yes |
| **4. Add a radar sensor** | Any of the above, plus a small mmWave radar on the Grove port | Sensor code | Depends on 1–3 | Yes |

**Option 2: our firmware, RuView's analysis.** We keep control of the board, so we can use its screen and button. RuView's server can work out presence from raw measurements alone; I checked this in its code.
- **The firmware has to:** connect to WiFi, switch on the chip's signal measurements, wrap each measurement in RuView's 20-byte format (documented in RuView's `docs/adr/ADR-018-esp32-dev-implementation.md`), send it to the server, keep WiFi traffic flowing, and handle updates.
- **Downsides:** we still need the server box. RuView's analysis was tuned on its own firmware, so results may differ.

**Option 3: detection on the board.** Each board sends just its result to our app, encrypted, which is safe over the internet. There's no server box. It would build on one of these:
- **[esp-radar](https://components.espressif.com/components/espressif/esp-radar):** Espressif's own library (Espressif makes the ESP32 chips). Its Apache-2.0 license allows free commercial use, and it supports every ESP32, including the PICO. Espressif's newer `esp_wifi_sensing` component has a custom license, so check that before using it.
- **[ESPectre](https://github.com/francescopace/espectre):** an active open-source WiFi motion sensor (about 10k stars) that can be used as a library. It's GPLv3, so we'd have to publish our firmware's source code unless we buy their commercial license.
- **Downside:** we own the per-room tuning.

**All WiFi sensing is best at movement.** A person sitting still is harder for every option here, RuView included. If that matters (people at desks, for example), a small mmWave radar module is generally more reliable (option 4).

---

## 10. Recommendation and next steps

**Run a 1–2 week side-by-side test in one room:**
- **AtomS3 #1:** RuView (option 1), to test RuView's analysis.
- **AtomS3 #2:** ESPectre's ready-made firmware, which installs from a web page, to test detection on the board.
- **ESP32-PICO:** ESPectre too, so it isn't wasted.
- **Ground truth:** keep a simple log of when the room was actually empty, occupied-still or occupied-moving, and compare it with what each board reported.

**Then decide:**
- **If RuView detects clearly better:** choose option 2 (or option 1 if we don't need the boards for anything else).
- **If detection on the board is good enough:** choose option 3, built on esp-radar. It has the simplest setup and the cleanest license for a company.

**Open questions:**
- Will our app run in the cloud or on site? This decides between MQTT, a forwarder, or a direct connection.
- What language is our app's backend written in?
- Who looks after the on-site box?
- Which option, once the trial is done?

---

## Sources

- RuView repository: https://github.com/ruvnet/RuView (checked at tag `v0.8.18-esp32` and `main`)
  - Firmware guide: `firmware/esp32-csi-node/README.md`
  - User guide (server, API, Docker): `docs/user-guide.md`
  - Board packet format: `docs/adr/ADR-018-esp32-dev-implementation.md`
  - API sign-in rules: `v2/crates/wifi-densepose-sensing-server/src/bearer_auth.rs`, `ws_ticket.rs`
  - Server startup and Docker setup: `docker/docker-entrypoint.sh`, `docker/docker-compose.yml`
  - Firmware releases: https://github.com/ruvnet/RuView/releases
- Espressif ESP-CSI (all ESP32 chips): https://github.com/espressif/esp-csi
- ESPectre: https://github.com/francescopace/espectre
- M5Stack AtomS3 Lite specifications: https://docs.m5stack.com/en/core/AtomS3-Lite
- M5Stack AtomS3 specifications: https://docs.m5stack.com/en/core/AtomS3
- Switch Science prices: AtomS3 Lite https://www.switch-science.com/products/8778, AtomS3 https://www.switch-science.com/products/8670
