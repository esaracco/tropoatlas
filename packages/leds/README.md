# @tropo/leds

HTTP client and virtual LED shelf simulator engine for TropoAtlas.
It handles communication with physical ESP32 LED controllers (including heartbeat keep-alive and request timeouts) and replicates the firmware buffer mapping in JavaScript for the interactive virtual shelf simulator.

## Configuration & Environment Variables

Physical hardware (`VITE_SET_LEDS="yes"`) and the virtual shelf simulator can be used together or independently:

- `VITE_LED_TARGET`: Target URL of the ESP32 LED controller (e.g. `http://192.168.1.1`), required when `VITE_SET_LEDS="yes"`.
- `VITE_LEDS_CREATORS_COLOR`: RGB color for creators/artists filter layer (default: `0,0,130`).
- `VITE_LEDS_CATEGORIES_COLOR`: RGB color for categories/styles/genres filter layer (default: `0,150,0`).
- `VITE_LEDS_WORK_COLOR`: RGB color for the active item modal highlight (default: `255,0,0`).
- `VITE_LEDS_SHELVES`: Number of shelf tiers for the virtual shelf simulator (optional, positive integer).
- `VITE_LEDS_PER_SHELF`: Number of LEDs per shelf tier for the virtual shelf simulator (optional, positive integer). Setting both `VITE_LEDS_SHELVES` and `VITE_LEDS_PER_SHELF` enables the virtual simulator even when `VITE_SET_LEDS="no"`.
- `VITE_LEDS_SHELF_COMPARTMENTS`: Number of compartments per shelf tier for the virtual shelf simulator (optional, positive integer, default `1`).
- `VITE_LEDS_PER_METER`: Physical LED strip density in LEDs per meter for the virtual shelf simulator (optional, positive integer, default `144`).

## Usage

```javascript
import { LedsClient } from "@tropo/leds"

const client = new LedsClient({ apiBase: "/api" })

// Light up LEDs 1 and 30 in red, and LED 500 in blue
// (automatically starts the /ping heartbeat while LEDs are active)
await client.setLeds([
  {
    place: [1, 30],
    color: "255,0,0",
    intensity: 1.0,
  },
  {
    place: 500,
    color: "0,0,255",
    noreset: true,
  },
])

// Clear all LEDs and stop the heartbeat
await client.setLeds()

// Compute virtual shelf LED state without physical hardware
const state = LedsClient.computeLedState({
  commands: [{ place: [1, 30], color: "255,0,0", intensity: 1.0, blink: true }],
  shelves: 2,
  ledsPerShelf: 200,
})
```
