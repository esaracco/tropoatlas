// Marker function for i18n static extraction
const t = (s) => s

export class LedsClient {
  static INVALID_COLOR_MSG = t(
    "Must be a valid RGB format (e.g. 255,0,0) and not 0,0,0",
  )

  static DEFAULT_LEDS_PER_METER = 144

  static parsePositiveInt(val) {
    if (val === undefined || val === null) return null
    const str = String(val).trim()
    if (!/^[1-9]\d*$/.test(str)) return null
    return Number.parseInt(str, 10)
  }

  static parseShelfConfig(
    shelvesVal,
    ledsPerShelfVal,
    compartmentsVal,
    ledsPerMeterVal,
  ) {
    const shelves = LedsClient.parsePositiveInt(shelvesVal)
    const ledsPerShelf = LedsClient.parsePositiveInt(ledsPerShelfVal)
    if (!shelves || !ledsPerShelf) return null
    const compartments = LedsClient.parsePositiveInt(compartmentsVal) || 1
    const ledsPerMeter =
      LedsClient.parsePositiveInt(ledsPerMeterVal) ||
      LedsClient.DEFAULT_LEDS_PER_METER
    return { shelves, ledsPerShelf, compartments, ledsPerMeter }
  }

  static parseColor(val) {
    if (!val) return null
    const str = String(val).replace(/\s/g, "")
    if (str === "0,0,0") return null
    const match = str.match(/^(\d{1,3}),(\d{1,3}),(\d{1,3})$/)
    if (!match) return null
    const r = Number(match[1])
    const g = Number(match[2])
    const b = Number(match[3])
    if (r > 255 || g > 255 || b > 255) return null
    return { r, g, b }
  }

  static isValidColor(val) {
    return LedsClient.parseColor(val) !== null
  }

  // Replicate ESP32 firmware buffer mapping for the virtual shelf simulator
  static computeLedState({ commands = [], shelves, ledsPerShelf }) {
    const validShelves = LedsClient.parsePositiveInt(shelves)
    const validPerShelf = LedsClient.parsePositiveInt(ledsPerShelf)
    if (!validShelves || !validPerShelf) {
      return {
        shelves: 0,
        ledsPerShelf: 0,
        totalLeds: 0,
        activeLeds: [],
        outOfBoundsCount: 0,
      }
    }

    const totalLeds = validShelves * validPerShelf
    const ledMap = new Map()
    const outOfBounds = new Set()

    for (const cmd of commands) {
      if (!cmd) continue

      const rgb = LedsClient.parseColor(cmd.color)
      if (!rgb) {
        ledMap.clear()
        continue
      }

      if (!cmd.noreset) {
        ledMap.clear()
      }

      const rawIntensity = cmd.intensity !== undefined ? cmd.intensity : 1
      const intensity = Math.min(1, Math.max(0, Number(rawIntensity)))
      const rawPlaces = Array.isArray(cmd.place)
        ? cmd.place
        : String(cmd.place ?? "").split(",")

      for (const raw of rawPlaces) {
        const pos = LedsClient.parsePositiveInt(raw)
        if (!pos) continue

        if (pos > totalLeds) {
          outOfBounds.add(pos)
          continue
        }

        const prev = ledMap.get(pos)
        // Preserve existing blink state when omitted by another layer
        const blink =
          cmd.blink !== undefined ? Boolean(cmd.blink) : Boolean(prev?.blink)

        ledMap.set(pos, {
          place: pos,
          shelfIndex: Math.floor((pos - 1) / validPerShelf),
          ledIndex: (pos - 1) % validPerShelf,
          r: rgb.r,
          g: rgb.g,
          b: rgb.b,
          intensity,
          blink,
          layer: cmd.layer || null,
        })
      }
    }

    const activeLeds = Array.from(ledMap.values()).sort(
      (a, b) => a.place - b.place,
    )

    return {
      shelves: validShelves,
      ledsPerShelf: validPerShelf,
      totalLeds,
      activeLeds,
      outOfBoundsCount: outOfBounds.size,
    }
  }

  constructor(options = {}) {
    this.apiBase = options.apiBase || "/api"
    this.timeoutMs = options.timeoutMs || 5000
    this.pingIntervalMs = options.pingIntervalMs || 5000
    this.heartbeatTimer = null
    this.onError =
      options.onError ||
      ((err) => {
        console.error("LedsClient error:", err)
      })
  }

  validateSettings(onConfigError, options = {}) {
    if (!onConfigError) return

    const { requireHardware = true, env = import.meta.env } = options

    if (requireHardware && !env.VITE_LED_TARGET) {
      onConfigError(t("The {{field}} environment variable is required!"), {
        field: "VITE_LED_TARGET",
      })
    }

    const shelvesVal = env.VITE_LEDS_SHELVES
    const ledsPerShelfVal = env.VITE_LEDS_PER_SHELF
    const compartmentsVal = env.VITE_LEDS_SHELF_COMPARTMENTS
    const ledsPerMeterVal = env.VITE_LEDS_PER_METER
    const hasShelves =
      shelvesVal !== undefined && String(shelvesVal).trim() !== ""
    const hasLedsPerShelf =
      ledsPerShelfVal !== undefined && String(ledsPerShelfVal).trim() !== ""
    const hasCompartments =
      compartmentsVal !== undefined && String(compartmentsVal).trim() !== ""
    const hasLedsPerMeter =
      ledsPerMeterVal !== undefined && String(ledsPerMeterVal).trim() !== ""

    if (hasShelves && !hasLedsPerShelf) {
      onConfigError(t("The {{field}} environment variable is required!"), {
        field: "VITE_LEDS_PER_SHELF",
      })
    }

    if (hasLedsPerShelf && !hasShelves) {
      onConfigError(t("The {{field}} environment variable is required!"), {
        field: "VITE_LEDS_SHELVES",
      })
    }

    if (hasShelves && !LedsClient.parsePositiveInt(shelvesVal)) {
      onConfigError(t("The {{field}} environment variable is invalid!"), {
        field: "VITE_LEDS_SHELVES",
      })
    }

    if (hasLedsPerShelf && !LedsClient.parsePositiveInt(ledsPerShelfVal)) {
      onConfigError(t("The {{field}} environment variable is invalid!"), {
        field: "VITE_LEDS_PER_SHELF",
      })
    }

    if (hasCompartments && !LedsClient.parsePositiveInt(compartmentsVal)) {
      onConfigError(t("The {{field}} environment variable is invalid!"), {
        field: "VITE_LEDS_SHELF_COMPARTMENTS",
      })
    }

    if (hasLedsPerMeter && !LedsClient.parsePositiveInt(ledsPerMeterVal)) {
      onConfigError(t("The {{field}} environment variable is invalid!"), {
        field: "VITE_LEDS_PER_METER",
      })
    }

    if (!requireHardware && !hasShelves && !hasLedsPerShelf) return

    const envKeys = [
      "VITE_LEDS_CREATORS_COLOR",
      "VITE_LEDS_CATEGORIES_COLOR",
      "VITE_LEDS_WORK_COLOR",
    ]

    envKeys.forEach((envKey) => {
      const envVal = env[envKey]

      // Check if the environment variable itself is present but invalid
      const isEnvInvalid =
        envVal !== undefined &&
        envVal !== "" &&
        !LedsClient.isValidColor(envVal)

      if (isEnvInvalid) {
        onConfigError(t("The {{field}} environment variable is invalid!"), {
          field: envKey,
        })
      }
    })
  }

  async #request(url, options = {}) {
    try {
      // AbortSignal.timeout automatically handles cancellation if the
      // server does not respond
      const fetchOptions = {
        signal: AbortSignal.timeout(this.timeoutMs),
        ...options,
      }
      const response = await fetch(url, fetchOptions)

      if (!response.ok) {
        // Try to retrieve error details returned by the server
        const errorDetails = await response.text().catch(() => "")
        throw new Error(
          `LED API Error ${response.status} (${response.statusText}) - ${errorDetails}`,
        )
      }

      // Proper verification of the returned content type
      const contentType = response.headers.get("content-type")
      if (contentType && contentType.includes("application/json")) {
        return await response.json()
      }

      // Fallback for endpoints that do not return JSON
      return {}
    } catch (err) {
      this.onError(err)
      throw err
    }
  }

  async setLeds(props, fetchOptions = {}) {
    const isReset = !props || Object.keys(props).length === 0

    let payload = []
    if (!isReset) {
      const items = Array.isArray(props) ? props : [props]
      payload = items.map((item) => {
        const data = {}
        if (item.place !== undefined) {
          data.leds = Array.isArray(item.place)
            ? item.place.join(",")
            : String(item.place)
        }
        if (item.color !== undefined) {
          data.color = String(item.color)
        }
        if (item.intensity !== undefined) {
          data.intensity = item.intensity
        }
        if (item.blink !== undefined) {
          data.blink = Boolean(item.blink)
        }
        if (item.place !== undefined || item.color !== undefined) {
          data.noreset = Boolean(item.noreset || false)
        }
        return data
      })
    }

    const hasCommands = !isReset && payload.length > 0
    if (!hasCommands) {
      // Stop heartbeat immediately so reset failures do not leave it running
      this.stopHeartbeat()
    }

    const body = new URLSearchParams()
    body.append("data", JSON.stringify(payload))

    const response = await this.#request(this.apiBase + "/leds", {
      method: "POST",
      body,
      ...fetchOptions,
    })

    if (hasCommands) {
      this.startHeartbeat()
    }

    return response
  }

  async ping() {
    try {
      const response = await fetch(`${this.apiBase}/ping`, {
        method: "GET",
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      return response.ok
    } catch (err) {
      console.warn("LEDs ping failed:", err.message)
      return false
    }
  }

  startHeartbeat() {
    if (this.heartbeatTimer) return
    this.heartbeatTimer = setInterval(() => this.ping(), this.pingIntervalMs)
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }
}
