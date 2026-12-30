# TropoBiblio

[![GPL License](https://img.shields.io/badge/license-GPLv3-blue.svg)](../../LICENSE) [![Inventaire API](https://img.shields.io/badge/Powered%20by-Inventaire-2e7d32.svg)](https://inventaire.io/) [![Made with React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://reactjs.org/) [![Vite](https://img.shields.io/badge/Vite-B73BFE.svg)](https://vitejs.dev/)

**TropoBiblio is a free software book collection manager, part of the [TropoAtlas](../../README.md) suite. Synchronize your books from [Inventaire.io](https://inventaire.io/), customize your metadata, enrich entries with open knowledge (Wikipedia, BnF, Open Library, Wikidata), and instantly locate your books on your shelves via connected LED strips or a built-in virtual simulator.**

<div align="center"><img src="public/icon-180.png" alt="TropoBiblio logo" /></div>

---

## Features

- 🔎 **Instant Search, Filtering & Sorting**: Search in real time, filter by author and genre, sort by date added, author, publication year, personal rating, or shelf location, and adjust the cover grid density.
- 🏷️ **Custom Metadata & Private Notes**: Read and save custom fields directly in your Inventaire.io private notes: exact shelf location (`place`), purchase price (`price`), personal rating (`rating`), and custom genres (`categories`).
- 📚 **Automatic Enrichment & Open Knowledge**: Enriches book descriptions and synopses with summaries from Wikipedia, BnF (Bibliothèque nationale de France), Open Library, and Wikidata with smart disambiguation.
- 💡 **Physical LED Shelf Locator & Virtual Simulator**: Highlight a selected book, genres, or authors on your shelves via connected LED strips (with a quick session mute toggle) or in the built-in interactive virtual bookshelf simulator (detachable window, works offline and without ESP32 hardware).
- 📦 **Backup & Complete Collection Export**:
  - **Quick Export**: Exports all cached metadata and book covers into a portable ZIP archive.
  - **Full Extraction & Enrichment**: Proactively fetches missing book details and high-resolution cover artwork.
- 📥 **Offline Import & Restore**: Restore or migrate your collection on another device by importing the ZIP backup without needing an internet connection.
- 📱 **Offline-First PWA**: Browse and edit your collection offline with automatic background synchronization once back online, plus smart incremental sync.
- 🎨 **Multi-Theme & Bilingual (EN/FR)**: Dark, Light, Orange, Blue, Purple, and Green (default) themes with instant zero-flicker hydration, plus English and French interface support with localized re-sync on language switch.

---

## Screenshots

<img width="500" alt="Collection Grid" src="../../docs/biblio/img/1.png" />
<img width="500" alt="Book Details" src="../../docs/biblio/img/2.png" />
<img width="500" alt="Multi-criteria Filter" src="../../docs/biblio/img/3.png" />
<img width="500" alt="About and System Information" src="../../docs/biblio/img/4.png" />
<img width="500" alt="Virtual Shelves Simulator" src="../../docs/biblio/img/5.png" />
<img width="500" alt="Book Location on Virtual Shelves" src="../../docs/biblio/img/6.png" />

---

## Requirements

- An [Inventaire.io](https://inventaire.io/) account
- Node.js 22+
- NPM (Workspaces supported)

---

## Configuration

Copy the sample environment file into your application directory:

```bash
cp .env.sample .env
```

### Core Environment Variables

| Variable                   | Description                                                                 | Default        |
| :------------------------- | :-------------------------------------------------------------------------- | :------------- |
| `VITE_DATA_PROVIDER`       | Active data provider plugin (determines required provider variables below)  | `"inventaire"` |
| `VITE_CURRENCY`            | Currency symbol displayed for prices                                        | `€`            |
| `VITE_INVENTAIRE_USER`     | Your Inventaire.io username or email                                        | _(Required)_   |
| `VITE_INVENTAIRE_PASSWORD` | Your Inventaire.io password (required to access private notes)              | _(Required)_   |
| `VITE_DEV_MODE`            | Disable remote cover artwork fetching during local development (`yes`/`no`) | `no`           |

### Private Notes Custom Fields (Inventaire)

TropoBiblio reads and writes custom metadata tags in your Inventaire private notes using the `tag: value` format (e.g. `place: 12, price: 15, rating: 4, categories: Essay, Philosophy`; common aliases such as `genre:` or `prix:` are also recognized):

- **`place`**: Physical shelf location (numeric value for LEDs).
- **`price`**: Purchase price.
- **`rating`**: Personal rating (1 to 5).
- **`categories`**: Custom genre tags (comma or slash separated).

### LED Strips Configuration

- **`VITE_SET_LEDS`**: Set to `"yes"` to enable IoT LED communication.
- **`VITE_LED_TARGET`**: HTTP URL of your microcontroller LED server (e.g., `http://192.168.1.1`).
- **`VITE_LEDS_CREATORS_COLOR`**: RGB color for authors filter layer (default: `0,0,130`).
- **`VITE_LEDS_CATEGORIES_COLOR`**: RGB color for genres filter layer (default: `0,150,0`).
- **`VITE_LEDS_WORK_COLOR`**: RGB color for focused book modal (default: `255,0,0`).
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
# Start TropoBiblio development server
npm run dev -w apps/tropobiblio

# Or start directly with the root shortcut:
npm run dev:biblio
```

Open `http://localhost:3002` in your browser.

---

## Production Deployment

TropoBiblio builds as a static Single Page Application in production. API calls to Inventaire.io, cover artwork, and BnF catalog lookups are proxied through your web server (Apache or Nginx).

### Option 1: Docker (Recommended)

Build and run using Docker Compose or standalone Docker from the repository root:

```bash
# Using Docker Compose (automatically builds and starts on port 3002)
# Tip: Use --build on first run or after git updates
docker compose up --build tropobiblio

# Or using standalone Docker (configure apps/tropobiblio/.env before build;
# pass -e VITE_LED_TARGET="http://192.168.1.1" if physical LEDs are enabled)
docker build --build-arg APP_NAME=tropobiblio --build-arg PORT=3002 -t tropobiblio:prod .
docker run --rm -it -p 3002:3002 tropobiblio:prod
```

> **Configuration Note**: Unlike Discogs or TMDB where secret API tokens (`DISCOGS_TOKEN`, `TMDB_TOKEN`) are injected at runtime via reverse proxy headers, Inventaire authentication is handled directly by the frontend application. Therefore, `VITE_INVENTAIRE_USER` and `VITE_INVENTAIRE_PASSWORD` are compiled into the static bundle and must be configured in `apps/tropobiblio/.env` before building the Docker image.

### Option 2: Apache Reverse Proxy

1. Enable required modules:

```bash
sudo a2enmod headers rewrite proxy proxy_http ssl
sudo systemctl restart apache2
```

2. Build the production bundle from the repository root:

```bash
npm run build:biblio
```

_(Generates static assets in `apps/tropobiblio/build`, along with `.htaccess` and `headers.conf`)._

3. Configure Apache VirtualHost:

```apache
<VirtualHost *:443>
    ServerName livres.yourdomain.com
    DocumentRoot /var/www/tropoatlas/apps/tropobiblio/build

    SSLProxyEngine On
    ProxyPreserveHost Off

    # Static files and .htaccess support
    <Directory /var/www/tropoatlas/apps/tropobiblio/build>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>

    # Inventaire.io API Proxy
    ProxyPass /api/inventaire/ https://inventaire.io/ keepalive=On retry=0
    ProxyPassReverse /api/inventaire/ https://inventaire.io/
    <Location /api/inventaire/>
        IncludeOptional /var/www/tropoatlas/apps/tropobiblio/build/headers.conf
    </Location>

    # BnF (Bibliothèque nationale de France) SRU API Proxy
    ProxyPass /api/bnf/ https://catalogue.bnf.fr/ keepalive=On retry=0
    ProxyPassReverse /api/bnf/ https://catalogue.bnf.fr/
    <Location /api/bnf/>
        IncludeOptional /var/www/tropoatlas/apps/tropobiblio/build/headers.conf
        Header set Access-Control-Allow-Origin "*"
        Header set Access-Control-Allow-Methods "GET, OPTIONS"
    </Location>

    # Inventaire.io Artwork Image Proxy (CORS bypass for client-side ZIP export)
    ProxyPassMatch "^/api/inventaire-image/img/entities/(?:300x300/)?(.*)$" "https://inventaire.io/img/entities/300x300/$1" keepalive=On retry=0
    ProxyPass /api/inventaire-image/ https://inventaire.io/ keepalive=On retry=0
    ProxyPassReverse /api/inventaire-image/ https://inventaire.io/
    <Location /api/inventaire-image/>
        IncludeOptional /var/www/tropoatlas/apps/tropobiblio/build/headers.conf
        Header set Access-Control-Allow-Origin "*"
        Header set Cache-Control "public, max-age=2592000, immutable"
        Header unset Set-Cookie
        Header always unset Set-Cookie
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

The static presentation site for TropoBiblio is located in `docs/biblio/` and available online at [https://www.tropoatlas.fr/biblio](https://www.tropoatlas.fr/biblio).

---

## License

TropoBiblio is part of the [TropoAtlas](../../README.md) project and is released under the GNU GPL v3 License. See [LICENSE](../../LICENSE) for details.
