# TropoAtlas LED Controller

Firmware for the **ESP32-S3 Mini** used by **TropoAtlas** to control addressable LED strips.

Once flashed, the board connects to your Wi-Fi network and exposes a simple HTTP API on port **80**. TropoAtlas web applications (TropoAudio, TropoCine, TropoBiblio) use this API to illuminate the LEDs corresponding to the physical location of an item in your collection.

---

## Features

- ESP32-S3 Mini compatible
- HTTP REST API (`POST /leds`, `GET /ping`)
- Multi-strip support with configurable orientation (`LED_STRIP_REVERSED`)
- RGB color, brightness scaling, blinking animation, and incremental layer updates (`noreset`)
- Built-in safety watchdogs: automatic LED shutoff on inactivity (5 min) or missed client heartbeat (15 s), Wi-Fi reconnection watchdog, and FastLED power limiting
- Rainbow comet animation on Wi-Fi connection
- Designed for TropoAtlas, but can be used independently

---

## Requirements

### Hardware

- **ESP32-S3 Mini** microcontroller board (3.3V logic)
- **WS2812B** (or compatible) 5V addressable RGB LED strips
- **5V DC power supply** and distribution components sized to your shelf layout (see the two reference builds below)

---

## Hardware & Wiring Guide

Two reference wiring schematics are provided depending on the size of your collection:

| Build | Target Setup | Capacity | Power Supply | Key Highlights |
| :--- | :--- | :--- | :--- | :--- |
| **[Standard](#standard-build-2-strips)** | Compact shelves (1–2 rows) | Up to ~400 LEDs (2 GPIOs) | 5V 2A–10A barrel-jack PSU | Minimal BOM, perfboard, 1000 µF cap, 2× JST-SM |
| **[Extended](#extended-build-4-shelves--1152-leds)** | Large bookcases / media walls (4 rows) | 1,152 LEDs (4 × 288 LEDs, 4 GPIOs) | Mean Well LRS-100-5 (5V 18A) | ABS enclosure, 6-way ATO fuse block + GND busbar, 330 Ω data resistors, far-end power injection |

### Standard Build (2 Strips)

The standard controller drives **two independent LED strips** (one per shelf row) powered by a shared **5V DC** supply (2A–10A barrel jack to screw terminal) with a **1000 µF (10V–25V) electrolytic capacitor** across the DC input, a small **perfboard**, and **2× 3-pin JST-SM** quick-disconnect connectors.

[![TropoAtlas LED Controller Standard Wiring Diagram](./wiring-diagram.svg)](./wiring-diagram.svg)

> 🔌 _Click the diagram above to open or download the [full-resolution standard schematic (SVG)](./wiring-diagram.svg)._

#### Pinout & Wire Color Coding

| Component | Pin / Signal | Connected To | Wire Color | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **5V DC In** | `+5V` | ESP32 `5V/VBUS`, Strip 1 `+5V`, Strip 2 `+5V` | **Red** | Common 5V VCC power rail |
| **5V DC In** | `GND` | ESP32 `GND`, Strip 1 `GND`, Strip 2 `GND` | **Black / White** | Mandatory shared ground |
| **Capacitor** | `+ / -` | Screw terminal `+5V` & `GND` | Soldered leads | 1000 µF (10V–25V) buffer |
| **ESP32** | `GPIO 2` | Strip 1 `DIN` (JST-SM 1) | **Green** | Direct 3.3V data drive (`LED_PIN1`) |
| **ESP32** | `GPIO 3` | Strip 2 `DIN` (JST-SM 2) | **Green** | Direct 3.3V data drive (`LED_PIN2`) |
| **Strip 1** | `1 .. NUM_LEDS` | Upper shelf row | JST-SM (3-pin) | Configurable via `NUM_LEDS` macro |
| **Strip 2** | `NUM_LEDS+1 .. 2×NUM_LEDS` | Lower shelf row | JST-SM (3-pin) | Configurable via `NUM_LEDS` macro |

### Extended Build (4 Shelves · 1,152 LEDs)

For high-density multi-shelf installations, this extended layout houses a **Mean Well LRS-100-5 (5V 18A)** supply (switched IEC C14 inlet with PE earth), a **6-way ATO fuse block with integrated GND busbar**, and the **ESP32-S3 Mini** logic perfboard (**4× 330 Ω** series data resistors on `GPIO 2`–`GPIO 5`) inside an insulated **ABS enclosure**. Four **3G1.5** sheathed cables run through a vertical raceway to four shelves, each made of **2× 1 m (144 LEDs/m)** strips flush-soldered together with parallel **+5V / GND far-end injection** via hidden **Wago 221-413** splices.

[![TropoAtlas LED Controller Extended Wiring Diagram](./wiring-diagram-extended.svg)](./wiring-diagram-extended.svg)

> ⚡ _Click the diagram above to open or download the [full-resolution extended schematic (SVG)](./wiring-diagram-extended.svg)._

#### Fuse Allocation, GPIOs & 3G1.5 Color Mapping

| Fuse / Way | Protection | Signal / GPIO | Destination | Cable / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Way 1 (`F0`)** | `2 A` ATO | `+5V` / `GND` | ESP32-S3 Mini logic perfboard | Dedicated MCU supply (no LED current) |
| **Way 2 (`F1`)** | `5 A` ATO | `GPIO 2` + `330 Ω` | Shelf 1 (`1 .. 288`) | 3G1.5: Brown `+5V`, Blue `GND`, Y/G `Data` |
| **Way 3 (`F2`)** | `5 A` ATO | `GPIO 3` + `330 Ω` | Shelf 2 (`289 .. 576`) | 3G1.5: Brown `+5V`, Blue `GND`, Y/G `Data` |
| **Way 4 (`F3`)** | `5 A` ATO | `GPIO 4` + `330 Ω` | Shelf 3 (`577 .. 864`) | 3G1.5: Brown `+5V`, Blue `GND`, Y/G `Data` |
| **Way 5 (`F4`)** | `5 A` ATO | `GPIO 5` + `330 Ω` | Shelf 4 (`865 .. 1,152`) | 3G1.5: Brown `+5V`, Blue `GND`, Y/G `Data` |
| **Way 6 (`F5`)** | `5 A` ATO | Bus decoupling | `1000 µF 16V` electrolytic capacitor | Wired across Way 6 `+5V` and GND busbar |

> ⚠️ **USB-C flashing safety:** Always turn off the IEC AC switch or remove fuse `F0` (`2 A`) before connecting the ESP32-S3 Mini to a computer via USB-C.

### Arduino IDE

Install the following packages before compiling:

#### Boards

- ESP32 by Espressif

#### Libraries

- FastLED
- ArduinoJson
- WiFi
- WebServer

---

## Configuration

Before uploading the firmware, configure the hardware macros and Wi-Fi credentials in `led-controller.ino`:

```cpp
#define LED_PIN1 2
#define LED_PIN2 3

// Number of LEDs per strip (adjust to shelf width)
#define NUM_LEDS 200
// Number of independent strips
#define NUM_STRIPS 2
// Set to true if strips are connected on the right (right-to-left)
#define LED_STRIP_REVERSED false

// Power limit (keeps 2A headroom on a 5V 10A PSU)
#define LED_MAX_VOLTS 5
#define LED_MAX_MILLIAMPS 8000

#define WIFI_SSID "********"
#define WIFI_PASSWORD "********"
```

> 💡 **Right-side wiring:** By default (`LED_STRIP_REVERSED false`), strips are assumed to be wired on the left (LED `1` on the left, LED `NUM_LEDS` on the right). Set `LED_STRIP_REVERSED` to `true` if your strips are connected on the right so TropoAtlas logical indexing stays left-to-right on every shelf.

### Scaling to 4 Shelves (Extended Build)

For the 4-shelf / 1,152-LED layout shown in the [extended schematic](./wiring-diagram-extended.svg), add `LED_PIN3` and `LED_PIN4`, update the strip counts and power limit, and register the two extra strips in `setup()`:

```cpp
#define LED_PIN1 2
#define LED_PIN2 3
#define LED_PIN3 4
#define LED_PIN4 5

#define NUM_LEDS 288
#define NUM_STRIPS 4

#define LED_MAX_VOLTS 5
#define LED_MAX_MILLIAMPS 14000
```

```cpp
// In setup(), alongside LED_PIN1 and LED_PIN2:
FastLED.addLeds<LED_TYPE, LED_PIN3, COLOR_ORDER>(leds[2], NUM_LEDS);
FastLED.addLeds<LED_TYPE, LED_PIN4, COLOR_ORDER>(leds[3], NUM_LEDS);
```

Compile and upload the project to your ESP32.

Once started, the board will listen for HTTP requests on port **80**.

---

# HTTP API

## Turn on LEDs

```
POST /leds
```

### Payload

The endpoint expects a form parameter named `data` containing a **JSON array** of LED command objects. If the array is empty (`[]`), all LEDs are turned off.

#### JSON Object Properties

| Property    | Required | Description                                                    |
| ----------- | -------- | -------------------------------------------------------------- |
| `leds`      | ✅       | Comma-separated list of LED indices (e.g., `"1,30,500"`).      |
| `color`     | ✅       | RGB color as `"R,G,B"` (0–255).                                |
| `intensity` | No       | Float (0.0 to 1.0) to dynamically scale the brightness.        |
| `blink`     | No       | `true` to apply a blinking animation (toggles every 500ms).    |
| `noreset`   | No       | `true` to preserve the current LEDs before applying the new ones. |

### Example

Send a `POST` request (e.g., `application/x-www-form-urlencoded`) with the `data` parameter:

```
data=[{"leds":"1,30,500","color":"50,25,200","intensity":0.4,"blink":true}]
```

Turns on LEDs **1**, **30** and **500** using the RGB color `(50,25,200)` scaled down to 40% brightness, and applies a blinking animation.

To clear all LEDs, send an empty array:

```
data=[]
```

## Heartbeat / Keep-Alive

```
GET /ping
```

Resets the 15-second client heartbeat watchdog and returns `{"status":"ok"}`. While LEDs are illuminated, TropoAtlas clients periodically call `/ping` so LEDs turn off automatically if the browser tab is closed or disconnected.

---

## Example workflow

```
TropoAudio
      │
      │ HTTP
      ▼
ESP32-S3 Mini
      │
      ▼
WS2812 LED strips
      │
      ▼
Highlighted album location
```

---

## License

This firmware is part of the **TropoAtlas** project and is distributed under the GNU GPL v3 License.
