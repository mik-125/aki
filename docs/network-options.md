# Sensor network options

*Draft, 27 November 2026. A proposal: nothing here has been agreed with Waseda IT or tested yet. How the network fits into the whole system is in [ARCHITECTURE.md](ARCHITECTURE.md).*

## The problem in one paragraph

Every study room gets an AtomS3 sensor, and each sensor has to send its measurements to a box (a small always-on computer running RuView). The sensor must join a WiFi network, and that network must let its messages reach the box. The box also needs an internet connection to send room updates to our website. Which network we use decides how much equipment we buy, and especially how many boxes.

```
 sensor ──WiFi──▶ network ──▶ box ──internet──▶ our website
```

## Ruled out: "waseda" and "eduroam"

- **The sensors can't log in.** Both networks ask for a personal login: a Waseda email address and MyWaseda password. RuView's sensors only support home-style WiFi: one network name and one shared password.
- **A personal login on a sensor would be risky anyway.** If a sensor were taken from a room, the password on it would be exposed.
- **Devices on university WiFi can't reach each other.** University networks usually block this on purpose. Waseda also treats devices on eduroam as off-campus, even when they're on campus. The WiFi name being the same on every campus doesn't mean it's one shared network.

---

## The five options

### 1. IT provides a WiFi network for the sensors

Waseda IT sets up a simple password-protected WiFi network for devices like ours, covering the buildings we need on each campus.

```
 Building A sensors ┐
                    ├─ IT's WiFi network ─▶ 1 box per campus ─▶ internet
 Building B sensors ┘
```

- **You buy:** sensors and 1 box per campus (3 in total).
- **Needs from IT:** the network itself, and permission for sensors on it to send data to our box.
- **Good:**
  - Fewest devices to buy and look after.
  - IT maintains the WiFi.
- **Bad:**
  - Depends on IT agreeing, which may take time.
  - We can't choose where the access points sit, and their positions affect sensing quality.

### 2. Our own router in each building, each building separate

Each building gets its own WiFi router and its own box. The box connects to the internet through the university's wired network.

```
 Building A: sensors ─▶ router A ─▶ box A ─▶ internet
 Building B: sensors ─▶ router B ─▶ box B ─▶ internet
```

- **You buy:** sensors, plus 1 router and 1 box per building.
- **Needs from IT:** permission to install routers, and a wired connection for each box.
- **Good:**
  - We control the WiFi.
  - We choose where each router sits.
  - A problem in one building doesn't affect the others.
- **Bad:**
  - The most boxes.
  - The university may not allow personal routers on campus. We haven't been able to confirm this either way.

### 3. Our own routers, sharing one box per campus

Like option 2, but every building's router is plugged into the university's wired network, and sensors send their data across it to one box per campus.

```
 Building A: sensors ─▶ router A ┐
                                 ├─ university wired network ─▶ 1 box per campus ─▶ internet
 Building B: sensors ─▶ router B ┘
```

- **You buy:** sensors, 1 router per building and 1 box per campus.
- **Needs from IT:** permission for routers on the wired network, and for data to travel between buildings to our box.
- **Good:**
  - We control the WiFi.
  - Only 3 boxes.
- **Bad:**
  - Needs the most from IT, apart from option 1.
  - The most work to set up.
  - A box failure affects a whole campus.

### 4. The box is also the router

A Pi or Arduino UNO Q can create its own WiFi network for the sensors, while connecting to the internet through a wired connection. One device per building does both jobs.

```
 Building A: sensors ─WiFi─▶ box A (also the router) ─wired─▶ internet
 Building B: sensors ─WiFi─▶ box B (also the router) ─wired─▶ internet
```

- **You buy:** sensors and 1 box per building. No separate routers.
- **Needs from IT:** permission, and a wired connection for each box.
- **Good:**
  - One device per building instead of two.
- **Bad:**
  - A small board's built-in WiFi reaches much less far than a proper router, so it may not cover every room.
  - The box's position also becomes the WiFi position, which affects sensing.
  - Still one box per building.

### 5. A mobile WiFi router (SIM card) in each building

A pocket WiFi router with a mobile data plan provides WiFi for the sensors and internet for the box. Nothing touches the university network.

```
 Building A: sensors ─▶ mobile router A ◀─▶ box A        (internet via mobile data)
 Building B: sensors ─▶ mobile router B ◀─▶ box B
```

- **You buy:** sensors, plus 1 mobile router, 1 data plan and 1 box per building.
- **Needs from IT:** nothing on the network side. We still need permission to place devices.
- **Good:**
  - Independent of the university network.
  - The sensors' measurements stay inside the building, and only small room updates go over mobile data, so a small data plan is enough.
- **Bad:**
  - A monthly cost per building.
  - Mobile signal can be weak indoors.
  - Limited WiFi range.
  - Most pocket routers have no network socket, so the box connects to them by WiFi.

---

## Side by side

| Option | Extra equipment | Boxes | Needs from IT | Monthly cost |
|---|---|---|---|---|
| 1. IT network | None | 3 | Create the network | No |
| 2. Own router per building | 1 router per building | 1 per building | Permission and a wired connection | No |
| 3. Own routers, shared box | 1 router per building | 3 | Permission, wired connections, data between buildings | No |
| 4. Box is the router | None | 1 per building | Permission and a wired connection | No |
| 5. Mobile router | 1 mobile router per building | 1 per building | Permission only | Yes, per building |

"Per building" assumes one router covers every sensor room in that building. Large buildings may need more than one.

## How to decide

1. **Ask IT for option 1 first.** It's the cheapest and simplest if they agree.
2. **If IT can't provide a network,** ask whether we may install our own routers and use wired connections. If yes, choose between:
   - **Option 3** for the fewest boxes.
   - **Option 2** for the simplest setup.
   - **Option 4** for small buildings where one box's WiFi reaches every room.
3. **If routers on the university network aren't allowed,** option 5 avoids the university network completely.

### Questions for Waseda IT

Send these through the help form in MyWaseda's "ITサービス" tab:

1. Can you provide a 2.4 GHz WiFi network with one shared password (WPA2-Personal) for small sensor devices, in these buildings on each campus? *(option 1)*
2. Could devices on that network send data to one of our computers on the same campus? *(options 1 and 3)*
3. Can we register a computer on the wired network with a fixed IP address? Waseda's lab-equipment process (IPアドレス管理システム) seems to cover this. *(options 2, 3 and 4)*
4. May we install our own WiFi routers or mobile WiFi routers in these buildings? *(options 2–5)*

The technical details IT may ask for:
- The sensors send small UDP messages to port 5005 on the box, 20 or more times a second each.
- They only connect to 2.4 GHz WiFi.
- They don't support personal-login (enterprise) WiFi.

---

## Needed in every option

- **One AtomS3 or AtomS3 Lite sensor per room,** each with a USB-C cable, a power adapter and a power outlet nearby.
- **A fixed address for each box.** Sensors are given the box's address, not a name.
  - **Options 2, 4 and 5:** reserve an address for the box in the router's settings.
  - **Options 1 and 3:** IT assigns one.
- **An internet connection for each box,** to send room updates to our website.
- **Permission** from the library or building to place devices, and a privacy review.

## What the box can be

The options and prices are compared in [box-hardware.md](box-hardware.md). In short:
- **A virtual machine from IT,** in options 1 and 3 only, where the sensors' data already travels over the university network. In the other options the box has to sit in the building, next to the router.
- **A small PC,** used or new, or a spare one from a lab.
- **A small board,** such as the Arduino UNO Q or Raspberry Pi 5.

## Sources

- [Waseda IT Service Portal: eduroam is not treated as the campus network](https://support.waseda.jp/it/s/article/000007476?language=ja)
- [Waseda Science & Engineering Media Center: IT services (WiFi login, IPアドレス管理システム)](https://info.mse.waseda.ac.jp/blog/2024/03/19/9164/)
- [RuView provisioning script (v0.8.18-esp32)](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/firmware/esp32-csi-node/provision.py): network name and shared password only
