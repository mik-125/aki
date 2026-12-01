# Installing RuView on an M5Stack AtomS3 or AtomS3 Lite

*Draft, 27 November 2026. Written for RuView firmware **v0.8.18-esp32**, the newest version today. Nobody has run RuView on either board yet, including RuView's own team, so treat the first board of each kind as a test. Background is in [ruview-esp32-findings.md](ruview-esp32-findings.md), and how the boards fit into the rest of the system is in [ARCHITECTURE.md](ARCHITECTURE.md).*

## Overview

There are two parts:

1. **Build the firmware.** One person does this once per RuView version. It produces four files.
2. **Set up each board** (about 10 minutes per board): check it's the right board, install the firmware, give it its settings, check it starts, and label it.

This guide covers the **AtomS3** and the **AtomS3 Lite**. Both have the same ESP32-S3 chip, so they use the same four firmware files and the same steps. RuView doesn't support the ESP32-PICO.

---

## Before you start

**You need:**
- **The boards and a USB-C cable that carries data.** Some cables only charge, and then the computer won't see the board.
- **A computer with Docker, git and Python 3.10 or newer.** The commands are written for a Mac. Differences for Linux and Windows are noted where they matter.
- **The sensor WiFi network's name and password.** It has to be a 2.4 GHz network with one shared password. "waseda", "waseda-wpa2" and "eduroam" won't work, because they need a personal login.
- **The on-site box's IP address.** It has to be fixed. Boards are given the box's address, not a name, so if the address changes, the boards silently stop sending.
- **A board number for each board,** from 0 to 255. Each number can only be used once per box. Take them from the board inventory sheet.

**Install the Python tools (once per computer).** These are the versions RuView tested with. A virtual environment keeps them separate from everything else:

```bash
python3 -m venv ~/ruview-tools
source ~/ruview-tools/bin/activate
python -m pip install esptool==5.6.0 esp-idf-nvs-partition-gen==0.3.0
```

In every new terminal, run `source ~/ruview-tools/bin/activate` again before the commands below.

---

## Part 1: Build the firmware (once per RuView version)

One person builds, and everyone installs the same files. That way every board runs exactly the same thing.

### 1. Get RuView at the pinned version

Switch this to our own fork once we have one.

```bash
git clone --branch v0.8.18-esp32 --depth 1 https://github.com/ruvnet/RuView.git
cd RuView
```

Never build from `main`. It changes every day.

### 2. Add our AtomS3 settings file

Save this as `firmware/esp32-csi-node/sdkconfig.defaults.atoms3`:

```
# Turn off RuView's light feature. It drives a light on GPIO 48,
# where RuView's reference board has one; the AtomS3 has none there.
CONFIG_LED_GAMMA_VIZ=n
```

The build combines three settings files:

| File | From | What it does |
|---|---|---|
| `sdkconfig.defaults` | RuView | RuView's normal settings for boards with 8 MB of storage |
| `sdkconfig.defaults.devkitc` | RuView | Turns off screen support. RuView's screen check can mistake other boards for its own screen, and then sensing stops completely. The AtomS3's screen will stay blank. |
| `sdkconfig.defaults.atoms3` | Us | Turns off the light feature |

No setting is needed for logs. By default the board already sends a copy of its logs to the USB-C port.

### 3. Build

This runs Espressif's official build tools in Docker, so nothing else needs installing. It works on both Intel and Apple Silicon Macs.

```bash
docker run --rm -v "$(pwd)/firmware/esp32-csi-node:/project" -w /project espressif/idf:v5.4 bash -c \
  "rm -rf build sdkconfig && \
   idf.py -DSDKCONFIG_DEFAULTS='sdkconfig.defaults;sdkconfig.defaults.devkitc;sdkconfig.defaults.atoms3' set-target esp32s3 && \
   idf.py -DSDKCONFIG_DEFAULTS='sdkconfig.defaults;sdkconfig.defaults.devkitc;sdkconfig.defaults.atoms3' build"
```

The first run downloads the build tools, which takes a while. It should end with `Project build complete`.

### 4. Check that our settings were used

```bash
grep -E "CONFIG_LED_GAMMA_VIZ|CONFIG_DISPLAY_ENABLE|CONFIG_ESPTOOLPY_FLASHSIZE=" firmware/esp32-csi-node/sdkconfig
```

You should see:

```
# CONFIG_LED_GAMMA_VIZ is not set
# CONFIG_DISPLAY_ENABLE is not set
CONFIG_ESPTOOLPY_FLASHSIZE="8MB"
```

If either of the first two lines ends in `=y` instead, a settings file wasn't picked up. Check the file name and build again.

### 5. Share the four files

The files are in `firmware/esp32-csi-node/build/`:

| File | Installed at |
|---|---|
| `bootloader/bootloader.bin` | `0x0` |
| `partition_table/partition-table.bin` | `0x8000` |
| `ota_data_initial.bin` | `0xf000` |
| `esp32-csi-node.bin` | `0x20000` |

Copy the whole `build` folder to a shared place, named with the version (for example `ruview-atoms3-v0.8.18`). Then everyone sets up boards from the same build.

---

## Part 2: Set up each board

Work on **one board at a time**. First, in a new terminal:

```bash
source ~/ruview-tools/bin/activate
cd path/to/RuView                                  # needed for step 5
FW=path/to/ruview-atoms3-v0.8.18                   # the shared build folder from Part 1
```

### 1. Plug in the board and find its port

```bash
ls /dev/cu.usbmodem*
PORT=/dev/cu.usbmodem1101                          # use the name you see
```

On Linux the port is usually `/dev/ttyACM0`. On Windows it's `COM3` or similar, shown in Device Manager.

If nothing shows up, try another cable first. If it still doesn't show up, put the board into **download mode**: hold the reset button on the side for about 2 seconds, until a green light appears.

### 2. Check that it's an AtomS3

```bash
python -m esptool --port $PORT chip_id
python -m esptool --port $PORT flash_id
```

The output should include **ESP32-S3** and **8MB**. Note the **MAC address** it prints, because it goes in the inventory sheet.

If it says ESP32 without "-S3", it's the PICO or another board. Stop here.

### 3. First time only: erase the board

New boards come with M5Stack's demo program. Erasing makes sure nothing from it is left behind.

```bash
python -m esptool --chip esp32s3 --port $PORT erase_flash
```

**Don't erase a board that's already set up**, for example when updating it. Erasing also deletes its WiFi settings and board number.

### 4. Install the firmware

```bash
python -m esptool --chip esp32s3 --port $PORT --baud 460800 \
  write_flash --flash_mode dio --flash_size 8MB \
  0x0     $FW/bootloader/bootloader.bin \
  0x8000  $FW/partition_table/partition-table.bin \
  0xf000  $FW/ota_data_initial.bin \
  0x20000 $FW/esp32-csi-node.bin
```

This takes under a minute. Each file should finish with `Hash of data verified`. The addresses must be exactly as shown, because they're where each file goes in the board's storage.

### 5. Give the board its settings

This gives the board the WiFi network, the box's address and its board number. Leave out the password option: the script then asks for it, which keeps it out of your terminal history.

```bash
python firmware/esp32-csi-node/provision.py --port $PORT \
  --ssid "SENSOR-WIFI-NAME" --target-ip 192.168.10.2 --node-id 7
```

- **Replace the example values** with your network name, the box's address and the board's number.
- **Every board needs its own `--node-id`.** All boards default to 1, and two boards with the same number overwrite each other's data on the server.
- **The script rewrites all of the board's settings every time.** It remembers each board's settings on the computer that ran it. If you re-run it from a different computer, give all the settings again.

**Optional, but decide before setting up many boards: an update key.** A board set up with an update key can later have its settings changed (for example a new box address) and its firmware updated over the network, so nobody has to fetch it with a cable. Adding a key later means visiting every board. If you want one:
- **Create one key for the deployment** and keep it in the team's password manager. To create it: `(umask 077; set -C; openssl rand -hex 32 > ~/.ruview-ota-psk)`.
- **Give each person who sets up boards a copy** at `~/.ruview-ota-psk`. Only its owner may be able to read it (`chmod 600`).
- **Add `--ota-psk-file ~/.ruview-ota-psk`** to the command above, every time you run it.

### 6. Check that it starts

The board restarts on its own after step 5. Open its log:

```bash
python -m serial.tools.miniterm --dtr 0 --rts 0 $PORT 115200
```

At start-up you should see lines like these. Check that the board number and the box address are correct:

```
I (…) main: ESP32-S3 CSI Node (ADR-018 / ADR-110) — v0.8.18 — Node ID: 7
I (…) main: Connected to WiFi
I (…) main: CSI streaming active → 192.168.10.2:5005 (edge_tier=…)
```

If you open the log after start-up has finished, you'll miss these lines. Wait up to a minute instead: the board logs its chip temperature once a minute, so a line like this shows it's running:

```
I (…) thermal: die 48.2 C (peak 51.0 C) state=… tx=… heap … min …
```

Press **Ctrl+]** to close the log. If `Connected to WiFi` never appears, see [Troubleshooting](#troubleshooting).

### 7. Label it and record it

Put a label with the board number on the board. Add a row to the inventory sheet: board number, MAC address, campus, building, room, box address, firmware version and date. When several boards look identical, this sheet is the only way to tell them apart.

---

## Part 3: First run in the room

1. **Check that the server sees the board.** On the on-site box (server setup is in [section 4 of the findings doc](ruview-esp32-findings.md#4-setup-steps-ruview-as-is), steps 5–6):
   ```bash
   curl -s -H "Authorization: Bearer $RUVIEW_API_TOKEN" localhost:3000/api/v1/nodes
   ```
   The board's number should be in the list.
2. **Keep the room empty for the first 60 seconds** after the board starts. That's when it learns what the empty room looks like. If someone is in the room during that minute, restart the board by unplugging it and plugging it back in.
3. **Watch the heat. This is the main risk.** The radio runs at full power all the time. RuView's docs warn that very small boards can overheat, and in one report boards that ran hot never powered on again.
   - **For the first board:** place it in open air, not in a case or behind furniture. Touch it after 10–15 minutes. Warm is fine. If it's uncomfortably hot, unplug it.
   - **Check the log:** the once-a-minute temperature line has a `state=` value, which changes when the chip passes 65 °C. If boards regularly reach that, add `CONFIG_THERMAL_THROTTLE=y` to our settings file and rebuild. The board then lowers its transmit power when hot. That protects it, but weakens the signal used for sensing, so check presence still works afterwards.

---

## Troubleshooting

| Problem | Likely cause | What to do |
|---|---|---|
| No port appears | A charge-only cable, or the board isn't responding | Try another cable. Then use download mode: hold reset about 2 s until the green light appears. |
| esptool can't connect | The board isn't ready to receive firmware | Use download mode (above) and run the command again. |
| `chip_id` doesn't say ESP32-S3 | Wrong board | Stop. Only the AtomS3 is supported. |
| The log shows nothing | You opened it after start-up | Wait up to a minute for the temperature line. |
| `Connected to WiFi` never appears | Wrong network name or password, a 5 GHz-only network, or a personal-login network (waseda, eduroam) | Check the network, then repeat Part 2 step 5. |
| Connected, but the server doesn't list the board | Wrong box address, the box's firewall, or the server's `RUVIEW_UDP_ALLOW` doesn't cover the sensor network | Check `CSI streaming active →` shows the right address, then check the server settings. |
| Two boards show up as one | They have the same board number | Repeat step 5 on one of them with a new `--node-id`. |
| The board is very hot | See Part 3 | Unplug it, let it cool, and give it airflow. Don't enclose or stack boards. |

---

## Updating to a new RuView version later

1. **Try it on one board first.**
2. **Build the new version** (Part 1) with the new version label, and share it under a new folder name.
3. **On each board, repeat only Part 2 step 4.** Don't erase. The settings from step 5 are stored separately, so they normally survive an update. If a board doesn't reconnect afterwards, run step 5 again.
4. **Upgrade the server image on the box to the same version label.** The firmware and the server should always use the same version.

If the boards have an update key (Part 2 step 5), RuView also supports updating over the network. We haven't tested that yet.

## Sources

- [RuView firmware README (v0.8.18-esp32)](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/firmware/esp32-csi-node/README.md): flashing, settings and update key
- [RuView setup script (v0.8.18-esp32)](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/firmware/esp32-csi-node/provision.py)
- [RuView start-up messages (v0.8.18-esp32)](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/firmware/esp32-csi-node/main/main.c) and [temperature monitoring](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/firmware/esp32-csi-node/main/thermal.c)
- [ESP-IDF 5.4 console settings](https://github.com/espressif/esp-idf/blob/v5.4/components/esp_system/Kconfig): logs are copied to the USB port by default
