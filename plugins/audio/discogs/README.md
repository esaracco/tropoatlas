# Discogs Data Provider Plugin (`@tropo/discogs`)

This plugin integrates the **Discogs API** with **TropoAudio**, extending `BasePlugin` from `@tropo/core`.

## Features

- **Collection Synchronization**: Paginated Discogs collection fetching with format filtering, multi-disc quantity detection, and community ratings.
- **Custom Fields & Ratings**: Reads and updates Discogs custom fields (`place`, `price`, `categories`) and personal ratings.
- **Image Proxying**: Routes cover artwork through `/api/discogs-image/` for offline PWA caching and CORS-safe ZIP exports.
- **Rate-Limiting Protection**: Respects Discogs API pacing (60 requests/minute) with automatic backoff on HTTP 429 responses.
- **Detail & Artwork Enrichment**: Fetches tracklists, release/master notes, and high-resolution covers on demand or during full backup exports.

## Configuration

Environment variables for `apps/tropoaudio`:

```env
VITE_DATA_PROVIDER="discogs"
VITE_DISCOGS_USER="<your_discogs_username>"
DISCOGS_TOKEN="<your_personal_access_token>"
# Optional:
# VITE_DISCOGS_FORMATS="all"
# VITE_DISCOGS_FIELDS_REQUIRED="no"
```
