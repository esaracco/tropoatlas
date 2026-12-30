# TropoAtlas Data Providers

This folder contains the plugins that act as data providers for TropoAtlas applications.
TropoAtlas is decoupled from any specific media database (like Discogs or TMDB). Applications interact with the user's collection through a unified interface.

Plugins are categorized by media domain:
- `plugins/audio/*`: Audio providers (e.g. `plugins/audio/discogs`)
- `plugins/cine/*`: Film and TV providers (e.g. `plugins/cine/tmdb`)
- `plugins/biblio/*`: Book and comic providers (e.g. `plugins/biblio/inventaire`)

## Creating a new Provider Plugin

To create a new provider (e.g., `musicbrainz`), you must create a new package inside the corresponding domain directory (`plugins/<domain>/<provider>`) that exports a class extending `BasePlugin` (from `@tropo/core`).

### Implementing the BasePlugin Interface

#### Required Methods

Your plugin class must implement these abstract methods:

- **`getProviderInfo()`**: Returns `{ name, url, logo, multipleFormats }`.
- **`validateSettings(onConfigError)`**: Validates that required environment variables are set.
- **`getCustomFieldsInfo()`**: Returns `{ supportsPlace, supportsPrice, supportsRating, supportsCategories }`.
- **`getValidSortFields()`**: Returns the list of supported sort keys (e.g. `["added", "year", "title", "creator", "place", "rating"]`).
- **`getSyncIdentifier()`**: Returns a unique identifier for the active user or list (changing it triggers a fresh cache sync).
- **`getCollection(onProgress, options)`**: Fetches the collection items (`options` may include `{ forceRefresh, existingItems }`) and maps them to the internal `Item` format.
- **`getItemDetails(item, options)`**: Fetches detailed data (tracklist, synopsis, notes, etc.) for a specific item (`options` may include `{ signal }`).
- **`getItemImage(item, options)`**: Fetches the cover artwork `{ cover }` for an item (`options` may include `{ signal }`).
- **`updateItem(item, changes)`**: Updates user-specific data on the remote service (e.g. `rating`, `place`, `price`, `categories`).

#### Optional Overrides

`BasePlugin` provides sensible defaults for these methods, which plugins can override as needed:

- **`getPreservedKeys()`**: Returns provider-specific storage keys to preserve across cache clears (default `[]`).
- **`getCategories(items)`**: Extracts and deduplicates canonical categories from the collection.
- **`getCreators(items)`**: Extracts and sorts unique creators (artists, directors, cast members, authors).
- **`getImageProxyUrl(url)`**: Translates external image URLs into local proxy endpoints for CORS-safe ZIP exports (defaults to identity).
- **`getMaxRequestsPerMinute()`**: Returns the maximum allowed API requests per minute (default `60`).
- **`getDefaultSort()`**: Returns the default sort order (default `"added_desc"`).
- **`canResetRating()`**: Whether ratings can be cleared back to unrated (default `true`).
- **`getCoverAspectRatio()`**: Cover height/width ratio multiplier (default `1.0`; e.g. `1.5` for posters and books).
- **`getTerminology()`**: Domain-specific UI labels (`creator`, `creators`, `item`, `items`, `category`, `categories`, etc.).
- **`isItemDetailed(item)`**: Whether detailed metadata is already loaded for an item.
- **`supportsLocalizedContent()`**: Whether switching UI language can re-fetch localized content (default `false`).
- **`supportsPublicRating()` / `getPublicRating(item)`**: Exposes community ratings (e.g. Discogs or TMDB scores) when available.
- **`getItemExternalUrl(item)`**: Returns the external provider page URL for an item.

### Example Plugin Skeleton

```javascript
import { BasePlugin } from "@tropo/core"

export class DummyPlugin extends BasePlugin {
  constructor(config = {}) {
    super()
    const env = config.env || {}
    this.user = env.VITE_DUMMY_USER || config.user
    this.devMode = config.devMode || false
    this.apiBase = config.apiBase || "https://api.dummy.com"
  }

  getProviderInfo() {
    return {
      name: "Dummy",
      url: "https://www.dummy.com",
      logo: null,
      multipleFormats: true,
    }
  }

  // ... implement all other abstract methods ...
}
```

### Integration

Once your plugin is ready, it is dynamically instantiated in `apps/<app>/src/provider/index.js` (e.g. in `apps/tropoaudio`, `apps/tropocine`, or `apps/tropobiblio`) based on the `VITE_DATA_PROVIDER` environment variable.
