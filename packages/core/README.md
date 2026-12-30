# @tropo/core

Core utilities, configuration constants, storage abstraction, collection backup/export, and global state management (Zustand) for the TropoAtlas project.

This package contains domain-agnostic logic shared across the React application and plugins:

- Storage abstraction (IndexedDB / LocalStorage) with schema versioning and segmented cache keys
- Non-destructive collection synchronization (`syncCollection`) and resilient network helpers with request timeouts
- Rate-limited collection backup export (ZIP archive generation with binary artwork proxying, strict MIME validation, and metadata enrichment) and offline import
- `BasePlugin` contract definition (creators extraction, canonical category deduplication, localized content, and image proxy routing)
- Phonetic search normalization and multilingual freeform tag utilities (`extractTag`, `updateTag`)
- Dynamic duration estimation and parallel request sequencing
- Collection and application UI stores (Zustand) and reactive state management
