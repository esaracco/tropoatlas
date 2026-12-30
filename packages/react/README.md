# @tropo/react

A collection of generic, reusable React components, design tokens, shared translations, and UI hooks used across TropoAtlas applications.

## Shared Features

- **Collection Shell**: Virtualized grid with adjustable density (`Result`, `WorkCard`), unified detail modal (`GenericWorkModal`), top navigation bar (`Header`), consolidated settings dropdown (`OptionsMenu`), and active filter/status bar (`InfoBar`).
- **Virtual Shelf Simulator**: Interactive SVG shelf cabinet (`ShelfSimulator`) supporting docked panel, fullscreen modal, and detachable popup window modes.
- **Backup & Restore**: Client-side ZIP export and offline restore dialogs (`ExportBackupModal`, `ImportBackupModal`).
- **Theme & i18n System**: Zero-FOUC multi-theme palette support (`themes.css`, `ThemeSelector`), language switcher (`LanguageSelector`), and shared translations (`commonFR`).
- **Controls, Modals & Hooks**: Search input with keyboard shortcuts (`Search`), sort selector (`SortControl`), filter checklist with sticky active chips (`Checkbox`), dialogs (`ButtonModal`, `ConfirmModal`, `InfoModal`, `About`), PWA update prompt (`PwaReloadPrompt`), scroll button (`ScrollButton`), and hooks (`useNetworkStatus`, `useWindowWidth`, `useScrollbarWidth`).
