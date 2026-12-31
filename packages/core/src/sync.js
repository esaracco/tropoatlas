import { useAppStore, useCollectionStore } from "./index.js"
import { getActiveLanguage, normalizeCategoryKey } from "./utils.js"
import { checkServerAccess, isNetworkError } from "./network.js"
import {
  setLargeItem,
  getLargeItem,
  setItem,
  getItem,
  clearAllCaches,
} from "./storage.js"

// Marker function for i18n static extraction
const _ = (s) => s

export const syncCollection = async ({
  plugin,
  forceRefresh = false,
  onProgress,
  onWarning,
  onError,
} = {}) => {
  if (useAppStore.getState().isSyncing) return false

  const setIsSyncing = useAppStore.getState().setIsSyncing
  const setProgress = useAppStore.getState().setProgress
  const setItems = useCollectionStore.getState().setItems
  const setCategories = useCollectionStore.getState().setCategories
  const setCreators = useCollectionStore.getState().setCreators
  const setDisplayCount = useAppStore.getState().setDisplayCount

  setIsSyncing(true)
  setProgress(0)
  if (onProgress) onProgress(0)

  try {
    const access = await checkServerAccess()
    useAppStore.getState().setIsOnline(access.reachable)
    if (!access.reachable) {
      if (access.reason !== "offline" && onError) {
        onError(_("Server is unreachable or access is restricted."))
      }
      return false
    }

    const currentSyncId = plugin.getSyncIdentifier()
    const previousSyncId = getItem("syncIdentifier")
    const isTargetChanged = Boolean(
      previousSyncId && currentSyncId && previousSyncId !== currentSyncId,
    )
    const isFullSync = forceRefresh || isTargetChanged

    const existingItems = isFullSync
      ? {}
      : useCollectionStore.getState().items ||
        (await getLargeItem("items")) ||
        {}

    // Fetch remote data before clearing local caches so a failed sync never
    // destroys existing offline data.
    const items = await plugin.getCollection(
      (prog) => {
        setProgress(prog)
        if (onProgress) onProgress(prog)
      },
      {
        forceRefresh: isFullSync,
        existingItems,
        onWarning,
      },
    )

    if (isFullSync) {
      await clearAllCaches(plugin.getPreservedKeys())
      useCollectionStore.getState().clearFilters()
      useAppStore.getState().setSearchStr("")
    }

    setItems(items)
    setDisplayCount(Object.keys(items).length)

    const categories = plugin.getCategories(items)
    setCategories(categories)

    const creators = plugin.getCreators ? plugin.getCreators(items) : []
    setCreators(creators)

    // Prune stale filter selections and align with canonical category labels
    const selected = useCollectionStore.getState().selected
    if (selected?.categories?.length) {
      const canonicalByKey = new Map(
        categories.map((c) => [normalizeCategoryKey(c), c]),
      )
      const validCategories = Array.from(
        new Set(
          selected.categories
            .map((c) => canonicalByKey.get(normalizeCategoryKey(c)))
            .filter(Boolean),
        ),
      )
      const hasChanged =
        validCategories.length !== selected.categories.length ||
        validCategories.some((c, i) => c !== selected.categories[i])
      if (hasChanged) {
        useCollectionStore.getState().setFilter("categories", validCategories)
      }
    }
    if (selected?.creators?.length) {
      const validCreators = selected.creators.filter((c) =>
        creators.includes(c),
      )
      if (validCreators.length !== selected.creators.length) {
        useCollectionStore.getState().setFilter("creators", validCreators)
      }
    }

    await setLargeItem("items", items)
    await setItem("categories", categories)
    await setItem("creators", creators)

    if (plugin.getCustomFieldsInfo) {
      try {
        const customFieldsInfo = await plugin.getCustomFieldsInfo()
        await setItem("customFieldsInfo", customFieldsInfo)
      } catch (err) {
        console.warn("Could not refresh custom fields info:", err)
      }
    }

    if (currentSyncId) {
      setItem("syncIdentifier", currentSyncId)
    }
    if (plugin.supportsLocalizedContent?.()) {
      setItem("syncLanguage", getActiveLanguage())
    }

    return true
  } catch (e) {
    console.error("Sync error:", e)
    if (isNetworkError(e)) {
      useAppStore.getState().setIsOnline(false)
    }
    const isOnline =
      typeof navigator === "undefined" || navigator.onLine !== false
    if (isOnline && onError) {
      const providerName = plugin.getProviderInfo().name
      const msg = isNetworkError(e)
        ? _("Server is unreachable or access is restricted.")
        : e.message
          ? e.message
          : _("An error occurred while using the {{provider}} API!")
      onError(msg, { provider: providerName })
    }
    return false
  } finally {
    setIsSyncing(false)
  }
}

export const initCollectionStorage = async ({
  plugin,
  schemaVersion,
  onProgress,
  onWarning,
  onError,
} = {}) => {
  const setLoading = useAppStore.getState().setLoading
  setLoading(true)

  const schemaVersionKey = "schemaVersion"
  const cachedSchemaVersion = getItem(schemaVersionKey)
  const currentSchemaVersion = String(schemaVersion)
  const isSchemaChanged = cachedSchemaVersion !== currentSchemaVersion

  const defaultSort = plugin.getDefaultSort?.() || "added_desc"
  const validSortFields = plugin.getValidSortFields?.() || ["added"]

  const currentSort = useCollectionStore.getState().sort
  const [sortField] = (currentSort || "").split("_")
  if (!validSortFields.includes(sortField)) {
    useCollectionStore.getState().setSort(defaultSort)
  }

  const setItems = useCollectionStore.getState().setItems
  const setCategories = useCollectionStore.getState().setCategories
  const setCreators = useCollectionStore.getState().setCreators
  const setDisplayCount = useAppStore.getState().setDisplayCount

  try {
    const currentSyncId = plugin.getSyncIdentifier()
    const previousSyncId = getItem("syncIdentifier")
    const isTargetChanged = Boolean(
      previousSyncId && currentSyncId && previousSyncId !== currentSyncId,
    )
    const needsFullSync = isTargetChanged || isSchemaChanged

    const [cachedItems, cachedCategories, cachedCreators] = needsFullSync
      ? [null, null, null]
      : await Promise.all([
          getLargeItem("items"),
          Promise.resolve(getItem("categories")),
          Promise.resolve(getItem("creators")),
        ])

    const hasCachedItems =
      cachedItems &&
      typeof cachedItems === "object" &&
      Object.keys(cachedItems).length > 0

    if (!needsFullSync && hasCachedItems) {
      if (!previousSyncId && currentSyncId) {
        setItem("syncIdentifier", currentSyncId)
      }
      if (plugin.supportsLocalizedContent?.() && !getItem("syncLanguage")) {
        setItem("syncLanguage", getActiveLanguage())
      }
      setItems(cachedItems)
      const categoriesList = plugin.getCategories
        ? plugin.getCategories(cachedItems)
        : cachedCategories || []
      setCategories(categoriesList)
      setItem("categories", categoriesList)

      const creatorsList = plugin.getCreators
        ? plugin.getCreators(cachedItems)
        : cachedCreators && cachedCreators.length
          ? cachedCreators
          : []
      if (creatorsList.length) {
        setCreators(creatorsList)
      }

      setDisplayCount(Object.keys(cachedItems).length)
      setLoading(false)
    } else {
      const synced = await syncCollection({
        plugin,
        forceRefresh: needsFullSync,
        onProgress,
        onWarning,
        onError,
      })
      if (synced && isSchemaChanged) {
        useCollectionStore.getState().setSort(defaultSort)
        setItem(schemaVersionKey, currentSchemaVersion)
      }
      setLoading(false)
    }
  } catch (e) {
    console.error("Error loading cache:", e)
    setLoading(false)
  }
}
