# On-site box hardware

*Draft, 28 November 2026. Prices are from Japanese shops in November 2026 and change often. Nothing has been bought or tested yet. Where the box fits in the system is in [ARCHITECTURE.md](ARCHITECTURE.md). How many boxes we need depends on the [network option](network-options.md).*

## What the box does

The box is a small computer that stays on all day, in the building or on campus. It runs two programs:
- **RuView's server,** which turns the sensors' WiFi measurements into "someone here" or "nobody here".
- **Our room bridge,** which turns that into per-room updates and sends them to our website.

## What it needs

- **Probably not much power.** RuView's server is a download of only about 43 MB. RuView's own design notes plan for it to run on $15–35 TV boxes, which are weaker than every option below. Nobody has measured it with many sensors yet, so we measure that during the trial (see [What to measure in the trial](#what-to-measure-in-the-trial)).
- **Linux and Docker.** RuView publishes its server for normal PCs (x86) and for Arm boards like the Pi, so either kind works.
- **Reliability, more than speed.** The box must:
  - run all day, every day, for years;
  - start again by itself after a power cut;
  - use storage that doesn't wear out quickly: an SSD or built-in storage, not an SD card;
  - be easy to look after for whoever takes over next.
- **A network socket, in most network options.** The box usually plugs into the university's wired network for its internet connection.

## The options

| Option | Rough price in Japan | Good | Watch out |
|---|---|---|---|
| **IT virtual machine** | Free | Nothing to buy or look after | Only works with [network options](network-options.md) 1 and 3, and IT must agree |
| **Spare lab PC** | Free | Free | Old machines can be noisy, big or unreliable |
| **Arduino UNO Q** | ¥9,900 (2 GB), ¥13,200 (4 GB) | Cheapest new option; storage built in; very low power | Slowest here; no network socket; least proven |
| **Used business mini PC** (Lenovo ThinkCentre Tiny, Dell OptiPlex Micro, HP EliteDesk Mini, Fujitsu ESPRIMO) | About ¥15,000–30,000 with 8–16 GB memory and an SSD | Complete machine; built for offices running all day; network socket; a normal Intel PC, so everything works | Used: buy from a shop that gives a warranty |
| **New N100/N150 mini PC** (for example GMKtec, MINISFORUM, Beelink) | About ¥23,000–32,000 with 16 GB and a 512 GB SSD | Complete; new with a warranty; low power | Wipe it and install Linux fresh, since you can't know what software it shipped with |
| **Raspberry Pi 5** | ¥22,330–22,990 for the 4 GB board alone (8 GB: ¥35,200–36,300) | Biggest community | Needs a power supply, cooler, case and SSD on top, so a working Pi now costs the most here |
| Orange Pi 5, Radxa Rock 5 | Varies | Plenty of power | Often out of stock, smaller community, and far more power than this job needs |
| Cheap Android TV box | $15–35 | RuView's own idea | **Avoid.** The FBI warned in 2025 that cheap Android TV boxes can come with malware already installed (BADBOX 2.0). Don't put one on the university network. |

**Electricity barely matters.** At ¥31 per kWh, the standard estimate in Japan:
- a 5 W board (Pi or UNO Q) costs about ¥1,400 a year;
- a 15 W mini PC costs about ¥4,000 a year.

That difference is small next to the purchase price.

## Recommendation

1. **An IT virtual machine,** if the network option allows it. It's free, and someone else looks after the hardware.
2. **Otherwise, a mini PC, used or new.** It costs the same as a fully kitted Pi 5 or less. It comes complete with storage and a network socket. Used business models are made to run for years.
3. **The UNO Q,** if budget is tightest and the trial shows it's fast enough.

The Pi 5 is no longer the obvious choice now that its price has roughly doubled.

## Things to check, by option

- **Used mini PC:**
  - Buy from a used-PC shop with a warranty rather than an auction.
  - Check it comes with an SSD.
  - In its BIOS settings, set it to power on after a power cut. The setting is usually called "AC power recovery" or "After power loss".
- **New N100/N150 mini PC:** install Linux fresh, and set the same BIOS option.
- **Arduino UNO Q:** it has one USB-C port for both power and data. Where the box needs a wired connection, add a USB-C hub that has a network socket and passes power through.
- **Raspberry Pi 5:** budget for the official 27 W power supply, the active cooler, a case and an SSD. Boot from the SSD, not an SD card.
- **Network option 4 (the box is also the router):** the box's WiFi must work as a hotspot under Linux.
  - **The Pi** does this well.
  - **Mini PCs vary,** and may need a USB WiFi adapter.
  - **The UNO Q** hasn't been checked.

## What to measure in the trial

- **Load:** run RuView's server on the candidate box with the trial sensors, and watch its memory and processor use with `docker stats`.
- **Many sensors:** a small script that sends pretend sensor data can test 20–50 sensors without buying them. That shows how many rooms one box can handle.
- **Restarts:** leave it running for a week. Unplug it once and check everything comes back by itself.

## Sources

- [RuView ADR-046: TV box deployment idea](https://github.com/ruvnet/RuView/blob/v0.8.18-esp32/docs/adr/ADR-046-android-tv-box-armbian-deployment.md)
- [Docker Hub: ruvnet/wifi-densepose image sizes](https://hub.docker.com/r/ruvnet/wifi-densepose/tags)
- [Yahoo! Auctions: sold prices for small used PCs](https://auctions.yahoo.co.jp/closedsearch/closedsearch/%E8%B6%85%E5%B0%8F%E5%9E%8B%20pc/0)
- [Mercari: used mini PC listings](https://jp.mercari.com/search?keyword=%E4%B8%AD%E5%8F%A4%EF%BE%90%EF%BE%86PC)
- [PC Watch: budget mini PCs (N100/N150 prices)](https://pc.watch.impress.co.jp/docs/topic/feature/2029462.html)
- [note: N150 mini PC comparison](https://note.com/mocchan/n/n6200608e7a52)
- [StarryHope: N100 vs N150 mini PCs](https://www.starryhope.com/minipcs/intel-n100-vs-n150/)
- [raspberry.tips: Raspberry Pi alternatives 2026](https://raspberry.tips/en/raspberrypi-tutorials/raspberry-pi-alternatives-2026-orange-pi-5-rock-5b-odroid-n2-compared)
- [Raspberry Pi alternatives after four price rises](https://www.kunalganglani.com/blog/raspberry-pi-price-hike-2026-alternatives)
- [FBI public service announcement on BADBOX 2.0 (June 2025)](https://www.ic3.gov/PSA/2025/PSA250605)
- [Switch Science: Raspberry Pi 5](https://www.switch-science.com/collections/raspberry-pi-5)
- [Switch Science: Arduino UNO Q 4GB](https://www.switch-science.com/products/10800)
