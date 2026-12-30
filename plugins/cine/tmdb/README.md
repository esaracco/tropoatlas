# TMDB Data Provider Plugin (`@tropo/tmdb`)

This plugin integrates **The Movie Database (TMDB)** API with **TropoCine**, allowing collection synchronization from custom TMDB lists.

## Features

- **List Synchronization**: Imports custom lists using either list ID (e.g. `8691537`) or formatted slugs (e.g. `8691537-liste-perso`) with localized titles, genres, and synopses (EN/FR).
- **Enriched Metadata**: Automatically extracts directors, main cast members, runtime, synopsis, community rating, posters, backdrops, and genres.
- **Custom Metadata in List Comments**: Reads and saves shelf locations (`place:`), purchase prices (`price:`), and personal ratings (`rating:`) directly in TMDB list item comments.
- **Unified Creators**: Extracts all unique directors and cast members (`getCreators`) for interactive people discovery and multi-criteria filtering.
- **Smart Incremental Refresh**: Skips already cached movies in IndexedDB for fast syncs, with full re-synchronization on demand.
- **Image Proxying**: Routes all poster and backdrop artwork through `/api/tmdb-image/` to prevent CORS issues, support offline PWA caching, and enable instant client-side ZIP exports.
- **Rate-Limiting Protection**: Safe paced queries (1200 requests/minute) with automatic backoff on HTTP 429 status.

## Configuration

Required environment variables for `apps/tropocine`:

```env
VITE_DATA_PROVIDER="tmdb"
VITE_TMDB_LIST_ID="8691537"
# Start with your v4 Read Access Token, then run `npm run auth:cine` to upgrade it for write access
TMDB_TOKEN="<your_authorized_tmdb_token>"
```
