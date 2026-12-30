# Inventaire Data Provider Plugin (`@tropo/inventaire`)

This plugin integrates **Inventaire.io** with **TropoBiblio**, enabling collection synchronization, private notes metadata parsing, and open knowledge enrichment (Wikipedia, BnF, Open Library, Wikidata).

## Features

- **Collection Synchronization**: Imports books and comics from personal Inventaire.io user accounts with localized metadata (EN/FR).
- **Private Notes Custom Metadata**: Reads and writes shelf locations (`place:`), purchase prices (`price:`), ratings (`rating:`), and genres (`categories:`) directly in user private notes (common multilingual aliases such as `genre:` or `prix:` are also recognized).
- **Multi-Source Enrichment**: Automatically enriches books with synopses and metadata from Wikipedia, BnF (Bibliothèque nationale de France), Open Library, and Wikidata.
- **Image Proxying**: Routes cover artwork through `/api/inventaire-image/` to prevent CORS issues, support offline PWA caching, and enable instant client-side ZIP exports.
- **Rate-Limiting Protection**: Safe paced queries with automatic backoff (60 requests/minute for Inventaire, 1 request/second for BnF and Open Library).

## Configuration

Environment variables for `apps/tropobiblio`:

```env
VITE_DATA_PROVIDER="inventaire"
VITE_INVENTAIRE_USER="<your_username_or_email>"
VITE_INVENTAIRE_PASSWORD="<your_password>"
```
