# TropoCine

[![GPL License](https://img.shields.io/badge/license-GPLv3-blue.svg)](../../LICENSE) [![TMDB API](https://img.shields.io/badge/Powered%20by-TMDB-01b4e4.svg)](https://developer.themoviedb.org/) [![Made with React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://reactjs.org/) [![Vite](https://img.shields.io/badge/Vite-B73BFE.svg)](https://vitejs.dev/)

**TropoCine is a free software film collection manager, part of the [TropoAtlas](../../README.md) suite. Synchronize your movie lists from The Movie Database (TMDB), explore directors and cast members, customize your metadata, and instantly locate your DVDs and Blu-rays on your shelves via connected LED strips or a built-in virtual simulator.**

<div align="center"><img src="public/icon-180.png" alt="TropoCine logo" /></div>

---

## Features

- 🔎 **Instant Search, Filtering & Sorting**: Search in real time, filter by directors, cast, and genres, sort by date added, director, release year, personal rating, or shelf location, and adjust the cover grid density.
- 🏷️ **Custom Metadata**: Enrich movie entries with custom fields saved directly into your TMDB list item comments: exact shelf location (`place`), purchase price (`price`), and personal rating (`rating`).
- 💡 **Physical LED Shelf Locator & Virtual Simulator**: Highlight a selected movie, genres, directors, or cast members on your shelves via connected LED strips (with a quick session mute toggle) or in the built-in interactive virtual DVD/Blu-ray shelf simulator (detachable window, works offline and without ESP32 hardware).
- 🎬 **TMDB Synchronization & Rich Metadata**:
  - Connects to personal or public lists from The Movie Database using list ID or URL slugs.
  - Automatically fetches localized titles, posters, backdrops, runtime, synopsis, community rating, director, and leading cast.
  - **Smart Incremental Sync**: Instantly updates changes, with an optional checkbox to force a full re-enrichment of all movies.
- 👥 **Unified People Discovery**:
  - Unified exploration covering both film directors and leading cast members.
  - Interactive cast tags inside movie detail modals allowing instant one-click collection filtering.
  - Dynamic cross-filtering recalculating available genres and people in real time.
- 📦 **Backup & Complete Collection Export**:
  - **Quick Export**: Exports all cached metadata and poster artwork into a portable ZIP archive.
  - **Full Extraction & Enrichment**: Proactively fetches missing details and high-resolution posters for offline safekeeping.
- 📥 **Offline Import & Restore**: Restore or migrate your film collection on another device by importing the ZIP backup without needing an internet connection.
- 📱 **Offline-First PWA**: Browse and edit your collection offline with automatic background synchronization once back online, on desktop, tablet, and mobile.
- 🎨 **Multi-Theme & Bilingual (EN/FR)**: Dark, Light, Orange, Blue (default), Purple, and Green themes with instant zero-flicker hydration, plus English and French interface support with localized TMDB re-sync on language switch.

---

## Screenshots

<img width="500" alt="Collection Grid" src="../../docs/cine/img/1.png" />
<img width="500" alt="Film Details" src="../../docs/cine/img/2.png" />
<img width="500" alt="Multi-criteria Filter" src="../../docs/cine/img/3.png" />
<img width="500" alt="About and System Information" src="../../docs/cine/img/4.png" />
<img width="500" alt="Virtual Shelves Simulator" src="../../docs/cine/img/5.png" />
<img width="500" alt="Film Location on Virtual Shelves" src="../../docs/cine/img/6.png" />

---

## Requirements

- A [TMDB (The Movie Database)](https://www.themoviedb.org/) account
- A TMDB API Read Access Token (v4 auth Bearer token)
- A TMDB List ID (e.g. `8691537` or slug `8691537-ma-liste`)
- Node.js 22+
- NPM (Workspaces supported)

---

## Configuration

Copy the sample environment file into your application directory:

```bash
cp .env.sample .env
```

### Core Environment Variables

| Variable             | Description                                                                                                       | Default      |
| :------------------- | :---------------------------------------------------------------------------------------------------------------- | :----------- |
| `VITE_DATA_PROVIDER` | Active data provider plugin (determines required provider variables below)                                        | `"tmdb"`     |
| `VITE_CURRENCY`      | Currency symbol displayed for prices                                                                              | `€`          |
| `VITE_TMDB_LIST_ID`  | Your TMDB list ID or URL slug (e.g. `8691537` or `8691537-ma-liste`)                                              | _(Required)_ |
| `TMDB_TOKEN`         | Your TMDB Bearer Token with write access generated via `npm run auth:cine` _(No `VITE_` prefix to prevent leaks)_ | _(Required)_ |
| `VITE_DEV_MODE`      | Disable remote poster artwork fetching during local development (`yes`/`no`)                                      | `no`         |

> **Security Note**: `TMDB_TOKEN` does not have a `VITE_` prefix. During local development, the Vite dev server securely proxies requests to `/api/tmdb/` and injects this token. In production, your web server (Apache or Nginx) injects the Bearer token so your secret key is never exposed to client browsers.

### TMDB Authorization & Write Permissions (Ratings, Prices & Shelf Locations)

By default, TMDB developer API tokens provide read-only access. To allow TropoCine to save your personal ratings, purchasing prices, and physical shelf locations directly into your TMDB list item comments (format: `place: 12, rating: 5, price: 14.99`), your token must be authorized with user write access.

TropoCine includes an automated one-step authorization helper:

1. Copy your initial **API Read Access Token (v4 auth)** from [TMDB Settings > API](https://www.themoviedb.org/settings/api) into your `.env` file (`TMDB_TOKEN="ey..."`).
2. Run the interactive authorization script from the repository root:
   ```bash
   npm run auth:cine
   ```
   _(Or `npm run auth` directly from `apps/tropocine`)._
3. The script automatically opens your browser to the TMDB approval page. Click **Approve**, then press **[Enter]** in your terminal.

The script automatically exchanges the temporary request token for a permanent **User Access Token with write permissions** and saves it to your `.env` file as `TMDB_TOKEN`.

> ⚠️ **Applying the Authorized Token to Production**:
>
> - **Development mode (`npm run dev`)**: The Vite dev proxy automatically loads the authorized `TMDB_TOKEN` from `.env`.
> - **Apache VirtualHost**: Copy the generated `TMDB_TOKEN` from `.env` into your VirtualHost configuration (`RequestHeader set Authorization "Bearer <YOUR_TMDB_TOKEN>"`), then reload Apache (`sudo systemctl reload apache2`).
> - **Docker / Docker Compose**: Pass the generated `TMDB_TOKEN` via the environment variable (`-e TMDB_TOKEN="<YOUR_TMDB_TOKEN>"`), then restart your container.

### LED Strips Configuration

- **`VITE_SET_LEDS`**: Set to `"yes"` to enable IoT LED communication.
- **`VITE_LED_TARGET`**: HTTP URL of your microcontroller LED server (e.g., `http://192.168.1.1`).
- **`VITE_LEDS_CREATORS_COLOR`**: RGB color for directors/actors filter layer (default: `0,0,130`).
- **`VITE_LEDS_CATEGORIES_COLOR`**: RGB color for genres filter layer (default: `0,150,0`).
- **`VITE_LEDS_WORK_COLOR`**: RGB color for focused movie modal (default: `255,0,0`).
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
# Start TropoCine development server
npm run dev -w apps/tropocine

# Or start directly with the root shortcut:
npm run dev:cine
```

Open `http://localhost:3001` in your browser.

---

## Production Deployment

TropoCine builds as a static Single Page Application in production. API calls to `/api/tmdb/` are proxied through your web server to inject your private TMDB Bearer token on the fly.

### Option 1: Docker (Recommended)

Build and run using Docker Compose or standalone Docker from the repository root:

```bash
# Using Docker Compose (automatically builds and starts on port 3001)
# Tip: Use --build on first run or after git updates
docker compose up --build tropocine

# Or using standalone Docker (configure apps/tropocine/.env before build;
# pass -e VITE_LED_TARGET="http://192.168.1.1" if physical LEDs are enabled)
docker build --build-arg APP_NAME=tropocine --build-arg PORT=3001 -t tropocine:prod .
docker run --rm -it -p 3001:3001 -e TMDB_TOKEN="<YOUR_AUTHORIZED_TMDB_TOKEN>" tropocine:prod
```

### Option 2: Apache Reverse Proxy

1. Enable the required Apache modules:

```bash
sudo a2enmod headers rewrite proxy proxy_http ssl
sudo systemctl restart apache2
```

2. Build the production bundle from the repository root:

```bash
npm run build:cine
```

_(This generates optimized static files in `apps/tropocine/build/`, along with `.htaccess` and `headers.conf`)._

3. Configure your Apache VirtualHost:

```apache
<VirtualHost *:443>
    ServerName cine.yourdomain.com
    DocumentRoot /var/www/tropoatlas/apps/tropocine/build

    SSLProxyEngine On
    ProxyPreserveHost Off

    # Static files and .htaccess support
    <Directory /var/www/tropoatlas/apps/tropocine/build>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>

    # Secure TMDB API Proxy (Injects TMDB_TOKEN with write permission from .env)
    ProxyPass /api/tmdb/ https://api.themoviedb.org/ keepalive=On retry=0
    ProxyPassReverse /api/tmdb/ https://api.themoviedb.org/
    <Location /api/tmdb/>
        RequestHeader set Authorization "Bearer YOUR_AUTHORIZED_TMDB_TOKEN"
        IncludeOptional /var/www/tropoatlas/apps/tropocine/build/headers.conf
    </Location>

    # TMDB Artwork Image Proxy (CORS bypass for client-side ZIP export)
    ProxyPass /api/tmdb-image/ https://image.tmdb.org/ keepalive=On retry=0
    ProxyPassReverse /api/tmdb-image/ https://image.tmdb.org/
    <Location /api/tmdb-image/>
        IncludeOptional /var/www/tropoatlas/apps/tropocine/build/headers.conf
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

The static presentation site for TropoCine is located in `docs/cine/` and available online at [https://www.tropoatlas.fr/cine](https://www.tropoatlas.fr/cine).

---

## License

TropoCine is part of the [TropoAtlas](../../README.md) project and is released under the GNU GPL v3 License. See [LICENSE](../../LICENSE) for details.
