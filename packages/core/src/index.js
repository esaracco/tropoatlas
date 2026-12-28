import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import { buildCacheKey, getLocalStorage } from "./storage"

// In-memory fallback for test or headless environments without Web Storage
const memoryStorage = new Map()

const safeStorage = {
  getItem: (key) => {
    const storage = getLocalStorage()
    return storage ? storage.getItem(key) : (memoryStorage.get(key) ?? null)
  },
  setItem: (key, value) => {
    const storage = getLocalStorage()
    if (storage) {
      storage.setItem(key, value)
    } else {
      memoryStorage.set(key, value)
    }
  },
  removeItem: (key) => {
    const storage = getLocalStorage()
    if (storage) {
      storage.removeItem(key)
    } else {
      memoryStorage.delete(key)
    }
  },
}

const LEDS_MUTED_KEY = buildCacheKey("leds-muted")

// Read tab-scoped LED mute state from sessionStorage safely
const readSessionLedsMuted = () => {
  try {
    return (
      typeof window !== "undefined" &&
      window.sessionStorage?.getItem(LEDS_MUTED_KEY) === "1"
    )
  } catch {
    return false
  }
}

// Persist tab-scoped LED mute state in sessionStorage safely
const writeSessionLedsMuted = (muted) => {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return
    if (muted) {
      window.sessionStorage.setItem(LEDS_MUTED_KEY, "1")
    } else {
      window.sessionStorage.removeItem(LEDS_MUTED_KEY)
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

// Generic App UI Store
export const useAppStore = create((set) => ({
  isOnline: typeof navigator === "undefined" || navigator.onLine !== false,
  loading: false,
  isSyncing: false,
  searchStr: "",
  progress: 0,
  displayCount: 0,
  showAbout: false,
  activeWorkId: null,
  ledCommands: [],
  ledsMuted: readSessionLedsMuted(),
  showShelfSimulator: false,
  showShelfModal: false,

  setIsOnline: (isOnline) => set({ isOnline }),
  setLoading: (loading) => set({ loading }),
  setIsSyncing: (isSyncing) => set({ isSyncing }),
  setSearchStr: (searchStr) => set({ searchStr }),
  setProgress: (progress) => set({ progress }),
  setDisplayCount: (displayCount) => set({ displayCount }),
  setShowAbout: (showAbout) => set({ showAbout }),
  setActiveWorkId: (activeWorkId) => set({ activeWorkId }),
  setLedCommands: (ledCommands) => set({ ledCommands }),
  setLedsMuted: (ledsMuted) => {
    const muted = Boolean(ledsMuted)
    writeSessionLedsMuted(muted)
    set({ ledsMuted: muted })
  },
  setShowShelfSimulator: (showShelfSimulator) => set({ showShelfSimulator }),
  setShowShelfModal: (showShelfModal) => set({ showShelfModal }),
}))

// Generic Collection Store
export const useCollectionStore = create(
  persist(
    (set) => ({
      // Data
      items: {},
      creators: [],
      categories: [],
      formats: [],

      // UI State
      selected: {
        creators: [],
        categories: [],
        formats: [],
      },
      // 'creator', 'title', 'added_desc', etc.
      sort: "added_desc",
      gridDensity: "normal",

      // Actions
      setItems: (items) => set({ items }),
      setCreators: (creators) => set({ creators }),
      setCategories: (categories) => set({ categories }),
      setFormats: (formats) => set({ formats }),

      setFilter: (type, values) =>
        set((state) => {
          const newSelected = { ...state.selected, [type]: values }
          return { selected: newSelected }
        }),
      clearFilters: () =>
        set(() => ({
          selected: { creators: [], categories: [], formats: [] },
        })),

      setSort: (sort) => set({ sort }),
      setGridDensity: (gridDensity) => set({ gridDensity }),
    }),
    {
      // unique name for localStorage
      name: buildCacheKey("ui-storage-v2"),
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        sort: state.sort,
        selected: state.selected,
        gridDensity: state.gridDensity,
      }),
    },
  ),
)

export * from "./storage.js"
export * from "./utils.js"
export * from "./network.js"
export * from "./plugin.js"
export * from "./backup.js"
export * from "./sync.js"

// Resolves terminology from a plugin instance or returns generic defaults
export const getPluginTerminology = (plugin) => {
  if (plugin && typeof plugin.getTerminology === "function") {
    return plugin.getTerminology()
  }
  return {
    creator: "Creator",
    creators: "Creators",
    item: "item",
    items: "items",
    category: "Category",
    categories: "Categories",
    communityRating: "Community rating",
    searchPlaceholder: "Search...",
    newCategoryPlaceholder: "New category...",
    viewOnProvider: "View on {{provider}}",
  }
}
