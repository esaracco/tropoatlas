#include <WiFi.h>
#include <WebServer.h>
#include <FastLED.h>
#include <ArduinoJson.h>

/* ===================== CONFIG ===================== */

#define LED_TYPE WS2812B
#define COLOR_ORDER GRB

#define LED_PIN1 2
#define LED_PIN2 3

#define NUM_LEDS 200
#define NUM_STRIPS 2

// Set to true if strips are connected on the right (right-to-left).
#define LED_STRIP_REVERSED false

// Keep 2A headroom on the 5V 10A PSU for the ESP32 and thermal margin.
#define LED_MAX_VOLTS 5
#define LED_MAX_MILLIAMPS 8000

#define WIFI_SSID "********"
#define WIFI_PASSWORD "********"

#define LED_WATCHDOG_TIMEOUT_MS (5 * 60 * 1000UL)
#define LED_PING_WATCHDOG_TIMEOUT_MS (15 * 1000UL)

#define WIFI_CONNECT_TIMEOUT_MS (15 * 1000UL)
#define WIFI_RECONNECT_INTERVAL_MS (15 * 1000UL)
#define WIFI_RESTART_TIMEOUT_MS (5 * 60 * 1000UL)

/* ===================== LEDS ===================== */

CRGB leds[NUM_STRIPS][NUM_LEDS];
CRGB targetLeds[NUM_STRIPS][NUM_LEDS];
bool blinkMask[NUM_STRIPS][NUM_LEDS];

void clearAllLeds(bool show = false) {
  memset(blinkMask, 0, sizeof(blinkMask));
  memset((void*)targetLeds, 0, sizeof(targetLeds));
  FastLED.clear(show);
}

/* ===================== LED WATCHDOG ===================== */

uint32_t ledWatchdogLastKick = 0;
uint32_t ledPingWatchdogLastKick = 0;

void ledWatchdogKick() {
  ledWatchdogLastKick = millis();
}

void ledWatchdogClear() {
  ledWatchdogLastKick = 0;
}

void ledWatchdogCheck() {
  if (!ledWatchdogLastKick) return;

  if ((uint32_t)(millis() - ledWatchdogLastKick) >= LED_WATCHDOG_TIMEOUT_MS) {
    clearAllLeds(true);
    ledWatchdogClear();
    ledPingWatchdogClear();
  }
}

void ledPingWatchdogKick() {
  ledPingWatchdogLastKick = millis();
}

void ledPingWatchdogClear() {
  ledPingWatchdogLastKick = 0;
}

void ledPingWatchdogCheck() {
  if (!ledPingWatchdogLastKick) return;

  if ((uint32_t)(millis() - ledPingWatchdogLastKick) >=
      LED_PING_WATCHDOG_TIMEOUT_MS) {
    clearAllLeds(true);
    ledWatchdogClear();
    ledPingWatchdogClear();
  }
}

/* ===================== WEB SERVER ===================== */

WebServer server(80);

/* ===================== UTILS ===================== */

bool parseColor(const String& s, uint8_t& r, uint8_t& g, uint8_t& b) {
  int ri, gi, bi;
  if (sscanf(s.c_str(), "%d,%d,%d", &ri, &gi, &bi) != 3) return false;
  r = constrain(ri, 0, 255);
  g = constrain(gi, 0, 255);
  b = constrain(bi, 0, 255);
  return true;
}

/* ===================== LED LOGIC ===================== */

int mapLedIndex(int ledIdx) {
  return LED_STRIP_REVERSED ? (NUM_LEDS - 1 - ledIdx) : ledIdx;
}

void runAnimation() {
  const int totalLeds = NUM_STRIPS * NUM_LEDS;
  const uint8_t fadeAmount = 28;
  const int tailFrames = 35;

  clearAllLeds(false);

  for (int i = 0; i < totalLeds + tailFrames; i++) {
    for (int s = 0; s < NUM_STRIPS; s++) {
      fadeToBlackBy(leds[s], NUM_LEDS, fadeAmount);
    }

    if (i < totalLeds) {
      int stripIdx = i / NUM_LEDS;
      int ledIdx = mapLedIndex(i % NUM_LEDS);
      uint8_t hue = (uint8_t)((i * 255UL) / totalLeds);
      leds[stripIdx][ledIdx] = CHSV(hue, 255, 255);
    }

    FastLED.show();
    yield();
  }

  clearAllLeds(true);
  ledWatchdogClear();
  ledPingWatchdogClear();
}

void applyLeds(const char* ledsArg, const char* colorArg, bool noreset,
               bool hasBlink, bool blink, float intensity) {
  uint8_t r, g, b;

  if (!parseColor(String(colorArg), r, g, b) || (r == 0 && g == 0 && b == 0)) {
    clearAllLeds(true);
    return;
  }

  intensity = constrain(intensity, 0.0f, 1.0f);
  r = (uint8_t)(r * intensity);
  g = (uint8_t)(g * intensity);
  b = (uint8_t)(b * intensity);

  if (!noreset) {
    clearAllLeds(false);
  }

  // Parse comma-separated indices in place to avoid stack VLA allocation.
  const char* ptr = ledsArg;
  while (*ptr) {
    char* endPtr;
    long pos = strtol(ptr, &endPtr, 10);
    if (endPtr == ptr) {
      ptr++;
      continue;
    }

    if (pos >= 1 && pos <= NUM_STRIPS * NUM_LEDS) {
      pos--;

      int stripIdx = pos / NUM_LEDS;
      int ledIdx = mapLedIndex(pos % NUM_LEDS);

      targetLeds[stripIdx][ledIdx].setRGB(r, g, b);
      if (hasBlink) {
        blinkMask[stripIdx][ledIdx] = blink;
      }
      leds[stripIdx][ledIdx].setRGB(r, g, b);
    }

    ptr = endPtr;
    if (*ptr == ',') {
      ptr++;
    }
  }
}

/* ===================== HTTP HANDLERS ===================== */

void onServerEventLeds() {
  JsonDocument doc;

  DeserializationError error = deserializeJson(doc, server.arg("data"));

  if (error || !doc.is<JsonArray>()) {
    server.send(400, "application/json", "{\"error\":\"Invalid JSON array\"}");
    return;
  }

  JsonArray arr = doc.as<JsonArray>();

  if (arr.size() == 0) {
    clearAllLeds(true);
    ledWatchdogClear();
    ledPingWatchdogClear();
  } else {
    for (JsonObject item : arr) {
      const char* ledsArg = item["leds"];
      const char* colorArg = item["color"];

      if (!ledsArg || !colorArg) {
        server.send(400, "application/json", "{\"error\":\"leds and color are required\"}");
        return;
      }

      bool noreset = item["noreset"] | false;
      bool hasBlink = !item["blink"].isNull();
      bool blink = hasBlink ? item["blink"].as<bool>() : false;
      float intensity = item["intensity"] | 1.0f;

      applyLeds(ledsArg, colorArg, noreset, hasBlink, blink, intensity);
    }

    FastLED.show();
    ledWatchdogKick();
    ledPingWatchdogKick();
  }

  server.send(200, "application/json", "{\"status\":\"ok\"}");
}

void onServerEventPing() {
  ledPingWatchdogKick();
  server.send(200, "application/json", "{\"status\":\"ok\"}");
}

/* ===================== WIFI WATCHDOG ===================== */

bool wifiConnected = false;
bool wifiReconnectPending = false;
uint32_t wifiDisconnectedSince = 0;
uint32_t wifiLastReconnectAttempt = 0;

bool isWifiConnected() {
  return WiFi.status() == WL_CONNECTED &&
         WiFi.localIP() != IPAddress(0, 0, 0, 0);
}

void wifiConnect() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void wifiWatchdogCheck() {
  if (isWifiConnected()) {
    if (!wifiConnected) {
      wifiConnected = true;
      wifiReconnectPending = false;
      runAnimation();
    }
    return;
  }

  wifiConnected = false;
  uint32_t now = millis();

  if (!wifiReconnectPending) {
    wifiReconnectPending = true;
    wifiDisconnectedSince = now;
    wifiLastReconnectAttempt = now;
    return;
  }

  // Reboot as a last resort if Wi-Fi stays down to reset the radio and LwIP.
  if ((uint32_t)(now - wifiDisconnectedSince) >= WIFI_RESTART_TIMEOUT_MS) {
    clearAllLeds(true);
    ESP.restart();
  }

  if ((uint32_t)(now - wifiLastReconnectAttempt) >=
      WIFI_RECONNECT_INTERVAL_MS) {
    wifiLastReconnectAttempt = now;
    WiFi.disconnect(false);
    wifiConnect();
  }
}

/* ===================== SETUP / LOOP ===================== */

void setup() {
  FastLED.addLeds<LED_TYPE, LED_PIN1, COLOR_ORDER>(leds[0], NUM_LEDS);
  FastLED.addLeds<LED_TYPE, LED_PIN2, COLOR_ORDER>(leds[1], NUM_LEDS);
  FastLED.setBrightness(50);
  FastLED.setMaxPowerInVoltsAndMilliamps(LED_MAX_VOLTS, LED_MAX_MILLIAMPS);
  clearAllLeds(true);

  wifiConnect();

  uint32_t startAttempt = millis();
  while (!isWifiConnected() &&
         (uint32_t)(millis() - startAttempt) < WIFI_CONNECT_TIMEOUT_MS) {
    delay(200);
  }

  server.on("/ping", HTTP_GET, onServerEventPing);
  server.on("/leds", HTTP_POST, onServerEventLeds);
  server.begin();
}

void loop() {
  wifiWatchdogCheck();
  if (isWifiConnected()) {
    server.handleClient();
  }
  ledWatchdogCheck();
  ledPingWatchdogCheck();

  static uint32_t lastBlinkTime = 0;
  static bool blinkIsOn = true;

  if (millis() - lastBlinkTime > 500) {
    lastBlinkTime = millis();
    blinkIsOn = !blinkIsOn;

    bool needsUpdate = false;
    for (int s = 0; s < NUM_STRIPS; s++) {
      for (int i = 0; i < NUM_LEDS; i++) {
        if (blinkMask[s][i]) {
          needsUpdate = true;
          if (blinkIsOn) {
            leds[s][i] = targetLeds[s][i];
          } else {
            leds[s][i] = CRGB::Black;
          }
        }
      }
    }
    if (needsUpdate) FastLED.show();
  }
}
