# TropoAudio

[![GPL License](https://img.shields.io/badge/license-GPLv3-blue.svg)](../../LICENSE) [![Discogs API](https://img.shields.io/badge/Powered%20by-Discogs-orange.svg)](https://www.discogs.com/developers/) [![Made with React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://reactjs.org/) [![Vite](https://img.shields.io/badge/Vite-B73BFE.svg)](https://vitejs.dev/)

**TropoAudio is a free software album collection manager, part of the [TropoAtlas](../../README.md) suite. Synchronize your albums (Discogs), customize your metadata, and instantly locate your vinyl records and CDs on your shelves via connected LED strips or a built-in virtual simulator.**

_TropoAudio is the direct successor to the original [TropoDisc repository](https://github.com/esaracco/tropodisc), which has been archived and remains available for historical reference._

<div align="center"><img src="public/icon-180.png" alt="TropoAudio logo" /></div>

---

## Features

- 🔎 **Instant Search, Filtering & Sorting**: Search in real time, filter by artist, style, and media format, sort by date added, artist, year, personal rating, or shelf location, and adjust the cover grid density.
- 🏷️ **Custom Metadata & Discogs Sync**: Smart incremental synchronization with Discogs (including multi-disc quantities and community ratings), plus custom fields for shelf location, purchase price, personal rating, and custom styles.
- 💡 **Physical LED Shelf Locator & Virtual Simulator**: Highlight a selected album, styles, or artists on your shelves via connected LED strips (with a quick session mute toggle) or in the built-in interactive virtual shelf simulator (detachable window, works offline and without ESP32 hardware).
- 📦 **Backup & Complete Collection Export**:
  - **Quick Export**: Exports all cached metadata and album covers into a portable ZIP archive.
  - **Full Extraction & Enrichment**: Proactively fetches missing album details and high-resolution cover artwork.
- 📥 **Offline Import & Restore**: Restore or migrate your collection on another device by importing the ZIP backup without needing an internet connection.
- 📱 **Offline-First PWA**: Browse and edit your collection offline with automatic background synchronization once back online, on desktop, tablet, and mobile.
- 🎨 **Multi-Theme & Bilingual (EN/FR)**: Dark, Light, Orange (default), Blue, Purple, and Green themes with instant zero-flicker hydration, plus English and French interface support.

---

## Screenshots

<img width="500" alt="Collection Grid" src="../../docs/audio/img/1.png" />
<img width="500" alt="Album Details" src="../../docs/audio/img/2.png" />
<img width="500" alt="Multi-criteria Filter" src="../../docs/audio/img/3.png" />
<img width="500" alt="About and System Information" src="../../docs/audio/img/4.png" />
<img width="500" alt="Virtual Shelves Simulator" src="../../docs/audio/img/5.png" />
<img width="500" alt="Album Location on Virtual Shelves" src="../../docs/audio/img/6.png" />

---

## Requirements

- A Discogs account (or compatible future data provider)
- Node.js 22+
- NPM (Workspaces supported)

---

## Configuration

Copy the sample environment file into your application directory:

```bash
cp .env.sample .env
```

### Core Environment Variables

| Variable                       | Description                                                                       | Default      |
| :----------------------------- | :-------------------------------------------------------------------------------- | :----------- |
| `VITE_DATA_PROVIDER`           | Active data provider plugin (determines required provider variables below)        | `"discogs"`  |
| `VITE_CURRENCY`                | Currency symbol displayed for prices                                              | `€`          |
| `VITE_DISCOGS_USER`            | Your Discogs username                                                             | _(Required)_ |
| `DISCOGS_TOKEN`                | Your Discogs personal API token _(No `VITE_` prefix to prevent browser exposure)_ | _(Required)_ |
| `VITE_DISCOGS_FORMATS`         | Media formats to include (e.g. `vinyl`, `cd`, `all`)                              | `all`        |
| `VITE_DISCOGS_FIELDS_REQUIRED` | Only show items that have at least one custom field (`yes`/`no`)                  | `no`         |
| `VITE_DEV_MODE`                | Disable remote cover artwork fetching during local development (`yes`/`no`)       | `no`         |

### Custom Fields (Discogs)

TropoAudio automatically reads and maps the following optional custom fields created in your Discogs collection:

- **`place`**: Physical shelf location (numeric value if LEDs are enabled).
- **`price`**: Purchase price.
- **`categories`**: Custom album style tags (comma-separated).

### LED Strips Configuration

- **`VITE_SET_LEDS`**: Set to `"yes"` to enable IoT LED communication.
- **`VITE_LED_TARGET`**: HTTP URL of your microcontroller LED server (e.g., `http://192.168.1.1`).
- **`VITE_LEDS_CREATORS_COLOR`**: RGB color for artists filter layer (default: `0,0,130`).
- **`VITE_LEDS_CATEGORIES_COLOR`**: RGB color for styles filter layer (default: `0,150,0`).
- **`VITE_LEDS_WORK_COLOR`**: RGB color for focused album modal (default: `255,0,0`).
- **`VITE_LEDS_SHELVES`**: Number of shelf tiers for the interactive virtual shelf simulator (optional positive integer).
- **`VITE_LEDS_PER_SHELF`**: Number of LEDs per shelf tier for the virtual shelf simulator (optional positive integer). Setting both `VITE_LEDS_SHELVES` and `VITE_LEDS_PER_SHELF` enables the virtual simulator even when `VITE_SET_LEDS="no"` or offline.
- **`VITE_LEDS_SHELF_COMPARTMENTS`**: Number of compartments per shelf tier for the virtual shelf simulator (optional positive integer, default `1`).
- **`VITE_LEDS_PER_METER`**: Physical LED strip density in LEDs per meter for the virtual shelf simulator (optional positive integer, default `144`).

> 💡 **Hardware Setup & Wiring**:
> To assemble, flash, and connect your physical shelf LED controller, see the [ESP32 LED Controller Firmware Guide](../../firmware/led-controller/README.md) and the wiring diagrams: [Standard 2-Strip (SVG)](../../firmware/led-controller/wiring-diagram.svg) · [Extended 4-Shelf / 1,152 LEDs (SVG)](../../firmware/led-controller/wiring-diagram-extended.svg).

---

## Development

From the repository root:

```bash
# Start TropoAudio development server
npm run dev -w apps/tropoaudio

# Or start directly with the root shortcut:
npm run dev:audio
```

Open `http://localhost:3000` in your browser.

---

## Production Deployment

TropoAudio is purely static in production: API requests are securely proxied through your web server (Apache or Nginx) to inject your secret Discogs token on the fly without exposing it to the browser.

### Option 1: Docker (Recommended)

Build and run using Docker Compose or standalone Docker from the repository root:

```bash
# Using Docker Compose (automatically builds and starts on port 3000)
# Tip: Use --build on first run or after git updates
docker compose up --build tropoaudio

# Or using standalone Docker (configure apps/tropoaudio/.env before build;
# pass -e VITE_LED_TARGET="http://192.168.1.1" if physical LEDs are enabled)
docker build --build-arg APP_NAME=tropoaudio --build-arg PORT=3000 -t tropoaudio:prod .
docker run --rm -it -p 3000:3000 -e DISCOGS_TOKEN="your_personal_token" tropoaudio:prod
```

### Option 2: Apache Reverse Proxy

1. Enable required modules:

```bash
sudo a2enmod headers rewrite proxy proxy_http ssl
sudo systemctl restart apache2
```

2. Build the production bundle from the repository root:

```bash
npm run build:audio
```

_(Generates static assets in `apps/tropoaudio/build`, along with `.htaccess` and `headers.conf`)._

3. Configure Apache VirtualHost:

```apache
<VirtualHost *:443>
    ServerName disques.yourdomain.com
    DocumentRoot /var/www/tropoatlas/apps/tropoaudio/build

    SSLProxyEngine On
    ProxyPreserveHost Off

    # Static files and .htaccess support
    <Directory /var/www/tropoatlas/apps/tropoaudio/build>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>

    # Secure Discogs API Proxy (Token Injection)
    ProxyPass /api/discogs/ https://api.discogs.com/ keepalive=On retry=0
    ProxyPassReverse /api/discogs/ https://api.discogs.com/
    <Location /api/discogs/>
        RequestHeader set Authorization "Discogs token=YOUR_SECRET_TOKEN"
        IncludeOptional /var/www/tropoatlas/apps/tropoaudio/build/headers.conf
    </Location>

    # Discogs Artwork Image Proxy (CORS bypass for client-side ZIP export)
    ProxyPass /api/discogs-image/ https://i.discogs.com/ keepalive=On retry=0
    ProxyPassReverse /api/discogs-image/ https://i.discogs.com/
    <Location /api/discogs-image/>
        IncludeOptional /var/www/tropoatlas/apps/tropoaudio/build/headers.conf
        Header set Access-Control-Allow-Origin "*"
        Header set Cache-Control "public, max-age=2592000, immutable"
    </Location>

    # (Optional) LED Server Proxy
    <LocationMatch "^/api/(leds|ping)">
        ProxyPassMatch http://192.168.1.1/$1
        ProxyPassReverse http://192.168.1.1/
    </LocationMatch>
</VirtualHost>
```

4. Reload Apache:

```bash
sudo systemctl reload apache2
```

---

## Static Presentation Site

The static presentation site for TropoAudio is located in `docs/audio/` and available online at [https://www.tropoatlas.fr/audio](https://www.tropoatlas.fr/audio).

---

## License

TropoAudio is part of the [TropoAtlas](../../README.md) project and is released under the GNU GPL v3 License. See [LICENSE](../../LICENSE) for details.
