import {
  hasLatinLetter,
  hasNonLatinLetter,
  cleanText,
  cleanPrice,
  normalize,
  BasePlugin,
  getItem,
  setItem,
  fetchWithTimeout,
  sleepWithSignal,
  isAbortError,
  isAppOnline,
  isNetworkOrAccessError,
  DEFAULT_FETCH_TIMEOUT_MS,
  REACHABILITY_TIMEOUT_MS,
  FIELD_PLACE,
  FIELD_PRICE,
  FIELD_CATEGORIES,
} from "@tropo/core"
import logo from "./assets/logo.svg"

const API_ITEMS_PER_REQUEST = 250

// Marker function for i18n static extraction
const t = (s) => s

// Terminology markers for static i18n analysis
t("Artist")
t("Artists")
t("album")
t("albums")
t("Style")
t("Styles")
t("Discogs rating")
t("artist, album...")
t("New style...")
t("View release on {{provider}}")

// Parse positive integer quantity from a Discogs format entry
const parseFormatQty = (formatEntry) => {
  const parsed = parseInt(formatEntry?.qty, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

export const getArtistName = ({ name, anv } = {}) => {
  if (!name) return anv || ""
  if (!anv) return name

  if (
    hasNonLatinLetter(name) &&
    hasLatinLetter(anv) &&
    !hasNonLatinLetter(anv)
  ) {
    return anv
  }

  return name
}

export class DiscogsPlugin extends BasePlugin {
  #lastRequestTime = 0

  constructor(config = {}) {
    super()
    const env = config.env || {}
    this.user = env.VITE_DISCOGS_USER || config.user
    this.devMode = config.devMode || false

    this.itemsPerRequest = API_ITEMS_PER_REQUEST
    this.formats = env.VITE_DISCOGS_FORMATS || config.formats || "all"
    this.fieldsRequired =
      env.VITE_DISCOGS_FIELDS_REQUIRED || config.fieldsRequired || "no"

    this.fieldsId = {}
    this.apiBase = config.apiBase || "https://api.discogs.com"
  }

  getProviderInfo() {
    return {
      name: "Discogs",
      url: "https://www.discogs.com",
      logo,
      multipleFormats:
        !this.formats ||
        this.formats === "all" ||
        this.formats.indexOf(",") > -1,
    }
  }

  getSyncIdentifier() {
    return this.user || null
  }

  getValidSortFields() {
    return ["added", "year", "title", "creator", "place", "price", "rating"]
  }

  getPreservedKeys() {
    return ["customFieldsInfo", "discogsFieldsId"]
  }

  validateSettings(onConfigError) {
    if (!this.user && onConfigError) {
      onConfigError("The {{field}} environment variable is required!", {
        field: "VITE_DISCOGS_USER",
      })
    }
  }

  async #request(method, service, args, retryCount = 0, signal = null) {
    // Respect rate limit: minimum delay between consecutive calls
    // (default 55 requests/minute).
    const effectiveLimit = Math.max(
      1,
      Math.min(this.getMaxRequestsPerMinute() || 60, 60) - 5,
    )
    const minDelayMs = Math.ceil(60000 / effectiveLimit)
    const now = Date.now()
    const elapsed = now - this.#lastRequestTime
    if (elapsed < minDelayMs) {
      await sleepWithSignal(minDelayMs - elapsed, signal)
    }
    this.#lastRequestTime = Date.now()

    // The Authorization header (Discogs token) is injected upstream by
    // the reverse proxy (e.g., Nginx, Apache, or Vite dev server).
    const options = {
      method,
      headers: {
        "content-type": "application/json;charset=utf-8",
      },
      signal,
    }

    let url = `${this.apiBase}/${service}`
    if (method === "GET" && args) url += `?${args}`
    if (method === "POST" && args) options.body = JSON.stringify(args)

    const timeoutMs =
      method === "POST" && !isAppOnline()
        ? REACHABILITY_TIMEOUT_MS
        : DEFAULT_FETCH_TIMEOUT_MS
    const r = await fetchWithTimeout(url, options, timeoutMs)

    // Handle 429 Too Many Requests with automatic backoff and retry
    if (r.status === 429 && retryCount < 3) {
      console.warn(
        `Discogs API rate limit reached (429). Retrying after backoff (attempt ${retryCount + 1}/3)...`,
      )
      await sleepWithSignal(8000 * (retryCount + 1), signal)
      return this.#request(method, service, args, retryCount + 1, signal)
    }

    if (r.ok) {
      // Check remaining quota header and delay if quota is exhausted
      const remainingHeader = r.headers.get("X-Discogs-Ratelimit-Remaining")
      if (remainingHeader !== null) {
        const remaining = parseInt(remainingHeader, 10)
        if (!isNaN(remaining) && remaining <= 1) {
          await sleepWithSignal(2000, signal)
        }
      }

      const text = await r.text()
      return text ? JSON.parse(text) : null
    }

    const err = new Error(`Discogs API Error (${r.status}): ${r.statusText}`)
    err.status = r.status
    throw err
  }

  async getFieldsId() {
    if (Object.keys(this.fieldsId).length > 0) return this.fieldsId

    const cached = getItem("discogsFieldsId")
    if (
      cached &&
      typeof cached === "object" &&
      Object.keys(cached).length > 0
    ) {
      this.fieldsId = cached
      return this.fieldsId
    }

    if (!isAppOnline()) {
      return this.fieldsId
    }

    const conf = Object.entries({
      placeId: FIELD_PLACE,
      priceId: FIELD_PRICE,
      categoriesId: FIELD_CATEGORIES,
    })

    const r = await this.#request("GET", `users/${this.user}/collection/fields`)
    for (const field of r.fields) {
      for (const [k, v] of conf) {
        if (field.name === v) this.fieldsId[k] = field.id
      }
    }
    setItem("discogsFieldsId", this.fieldsId)
    return this.fieldsId
  }

  async getCustomFieldsInfo() {
    await this.getFieldsId()
    return {
      supportsPlace: !!this.fieldsId.placeId,
      supportsPrice: !!this.fieldsId.priceId,
      supportsCategories: !!this.fieldsId.categoriesId,
    }
  }

  #getFieldsValue(data) {
    const fields = {}
    if (data && Object.keys(this.fieldsId).length) {
      const { placeId, priceId, categoriesId } = this.fieldsId
      for (const item of data) {
        if (item.field_id === placeId) {
          fields.place = item.value
        } else if (item.field_id === priceId) {
          fields.price = cleanPrice(item.value) || undefined
        } else if (item.field_id === categoriesId) {
          fields.categories = item.value
        }
      }
    }
    return fields
  }

  async getCollection(
    onProgress,
    { forceRefresh = false, existingItems = {} } = {},
  ) {
    await this.getFieldsId()
    const releases = {}
    const _formats =
      this.formats && this.formats !== "all"
        ? new Set(
            this.formats
              .trim()
              .split(/\s*,\s*/)
              .map((f) => f.toLowerCase()),
          )
        : null

    if (onProgress) onProgress(5)

    const stats = await this.#request(
      "GET",
      `users/${this.user}/collection/folders/0/releases`,
      "page=1&per_page=1",
    )
    const pages = Math.ceil(stats.pagination.items / this.itemsPerRequest)
    if (pages === 0) {
      if (onProgress) onProgress(100)
      return releases
    }

    if (onProgress) onProgress(10)
    const inc = (100 - 10) / pages
    let currentProgress = 10

    for (let i = 1; i <= pages; i++) {
      const r = await this.#request(
        "GET",
        `users/${this.user}/collection/folders/0/releases`,
        `page=${i}&per_page=${this.itemsPerRequest}`,
      )

      for (const release of r.releases) {
        const info = release.basic_information
        const primaryFormat = info.formats?.[0]
        const format = primaryFormat?.name || ""
        const formatQty = parseFormatQty(primaryFormat)

        if (!_formats || _formats.has(format.toLowerCase())) {
          const instanceId = release.instance_id

          const existing =
            !forceRefresh && existingItems ? existingItems[instanceId] : null

          let { place, price, categories } = this.#getFieldsValue(release.notes)
          const haveFields = !!(place || price || categories)

          if (this.fieldsRequired === "yes" && !haveFields) continue

          if (categories) {
            categories = categories.trim().split(/\s*,\s*/)
          } else if (existing?.categories?.length) {
            categories = existing.categories
          } else {
            //FIXME really?
            categories = info.styles?.length
              ? info.styles
              : info.genres?.length
                ? info.genres
                : []
          }

          // Sort categories to match legacy behavior
          categories.sort()

          const rawArtist = getArtistName(info.artists?.[0]).replace(/\(.*/, "")
          const artist = cleanText(rawArtist)
          const title = cleanText(info.title || "")
          const searchIndex = `${artist.replace(/\s/g, "-")}_${title.replace(/\s/g, "-")}_${normalize(artist)}_${normalize(title)}`

          const hasValidCover =
            !this.devMode &&
            info.cover_image &&
            !info.cover_image.includes("spacer.gif")

          const coverUrl = hasValidCover
            ? info.cover_image?.replace(
                "https://i.discogs.com/",
                "/api/discogs-image/",
              )
            : null

          releases[release.instance_id] = {
            ...(existing || {}),
            format,
            formatQty,
            searchIndex,
            id: release.instance_id,
            folderid: release.folder_id,
            masterid: info.master_id,
            releaseid: info.id,
            externalUrl: `https://www.discogs.com/release/${info.id}`,
            added: release.date_added,
            creator: artist,
            year: info.year || existing?.year,
            title,
            cover: coverUrl || existing?.cover,
            place,
            price,
            categories,
            rating:
              release.rating !== undefined
                ? release.rating
                : existing?.rating || 0,
          }
        }
      }
      currentProgress += inc
      if (onProgress) onProgress(currentProgress)
    }
    return releases
  }

  #extractYear(notes) {
    if (notes) {
      const m = notes.match(/Ⓟ\s*(1\d\d\d)|[^\d](1\d\d\d)[^\d]/s)
      if (m) {
        return Number(m[1] || m[2])
      }
    }
    return null
  }

  #formatNotesToMarkdown(notes) {
    if (!notes) return ""
    let formatted = notes.replace(
      /\[(a|l|m|r)=?([^\]]+)\]/g,
      (match, p1, p2) => {
        const type =
          p1 === "a"
            ? "artist"
            : p1 === "l"
              ? "label"
              : p1 === "m"
                ? "master"
                : "release"
        return `[${p2}](https://www.discogs.com/${type}/${p2})`
      },
    )
    formatted = formatted.replace(
      /\[url=([^\]]+)]([^\]]+)\[\/url]/g,
      "[$2]($1)",
    )
    return formatted
  }

  async getItemDetails(item, { signal } = {}) {
    let master = null
    if (item.masterid) {
      try {
        master = await this.getMaster({ id: item.masterid, signal })
      } catch (err) {
        if (
          isAbortError(err) ||
          signal?.aborted ||
          isNetworkOrAccessError(err)
        ) {
          throw err
        }
        console.warn(
          `Could not fetch master ${item.masterid} for release ${item.releaseid}:`,
          err,
        )
      }
    }
    const release = await this.getRelease({
      id: item.releaseid,
      signal,
    })

    let year = item.year
    if (!year) {
      year = this.#extractYear(release.notes)
      if (!year && master) year = this.#extractYear(master.notes)
      if (!year && master && master.year) year = master.year
    }

    if (master && master.tracklist) {
      master.tracklist.forEach((t) => delete t.extraartists)
    }
    const tracklist = release.tracklist || []
    if (tracklist) {
      tracklist.forEach((t) => delete t.extraartists)
    }

    const rNotes = release.notes
      ? this.#formatNotesToMarkdown(release.notes.trim())
      : null
    const mNotes =
      master && master.notes
        ? this.#formatNotesToMarkdown(master.notes.trim())
        : null

    const finalTracklist = tracklist.length
      ? tracklist
      : master && master.tracklist && master.tracklist.length
        ? master.tracklist
        : []

    // Extract cover artwork if available from release images
    let cover = item.cover
    if (
      !this.devMode &&
      !cover &&
      release.images &&
      release.images.length > 0
    ) {
      cover = release.images[0].uri?.replace(
        "https://i.discogs.com/",
        "/api/discogs-image/",
      )
    }

    const communityAvg =
      release?.community?.rating?.average || master?.community?.rating?.average
    const communityRating =
      typeof communityAvg === "number" && communityAvg > 0
        ? Math.round(communityAvg * 100) / 100
        : undefined

    const primaryFormat = release.formats?.[0]
    const formatQty = primaryFormat
      ? parseFormatQty(primaryFormat)
      : item.formatQty

    return {
      ...item,
      ...(formatQty !== undefined && { formatQty }),
      cover,
      year,
      country: release.country,
      community_rating: communityRating,
      notes: rNotes,
      globalNotes: mNotes,
      tracklist: finalTracklist,
      externalUrl: `https://www.discogs.com/release/${item.releaseid}`,
      hasDetails: true,
    }
  }

  async getItemImage(item, { signal } = {}) {
    if (this.devMode || !item.releaseid) return null
    const r = await this.getRelease({ id: item.releaseid, signal })
    if (r && r.images && r.images.length > 0) {
      const cover = r.images[0].uri?.replace(
        "https://i.discogs.com/",
        "/api/discogs-image/",
      )
      return { cover }
    }
    return null
  }

  getMaster({ id, signal }) {
    return this.#request("GET", `masters/${id}`, undefined, 0, signal)
  }

  getRelease({ id, signal }) {
    return this.#request("GET", `releases/${id}`, undefined, 0, signal)
  }

  async updateItem({ folderid, releaseid, id, instanceid }, changes) {
    const { rating, place, price, categories } = changes
    const actualInstanceId = id || instanceid
    const base = `users/${this.user}/collection/folders/${folderid}/releases/${releaseid}/instances/${actualInstanceId}`

    await this.getFieldsId()
    const { placeId, priceId, categoriesId } = this.fieldsId

    const requests = []

    if (rating !== undefined) {
      requests.push(this.#request("POST", base, { rating }))
    }
    if (place !== undefined && placeId) {
      requests.push(
        this.#request("POST", `${base}/fields/${placeId}`, {
          value: place,
        }),
      )
    }
    if (price !== undefined && priceId) {
      requests.push(
        this.#request("POST", `${base}/fields/${priceId}`, {
          value: cleanPrice(price),
        }),
      )
    }
    if (categories !== undefined && categoriesId) {
      requests.push(
        this.#request("POST", `${base}/fields/${categoriesId}`, {
          value: categories.join(","),
        }),
      )
    }

    await Promise.all(requests)
  }

  // Discogs API rate limit is 60 requests per minute
  getMaxRequestsPerMinute() {
    return 60
  }

  getDefaultSort() {
    return "added_desc"
  }

  // Discogs API does not support resetting ratings to 0 or unrated
  canResetRating() {
    return false
  }

  // Discogs provides community ratings via release and master details
  supportsPublicRating() {
    return true
  }

  // Return Discogs public community rating (scale of 5)
  getPublicRating(item) {
    if (item?.community_rating > 0) {
      return {
        score: item.community_rating,
        max: 5,
        label: t("Discogs rating"),
      }
    }
    return null
  }

  // Terminology mappings for audio releases
  getTerminology() {
    return {
      creator: t("Artist"),
      creators: t("Artists"),
      item: t("album"),
      items: t("albums"),
      category: t("Style"),
      categories: t("Styles"),
      communityRating: t("Discogs rating"),
      searchPlaceholder: t("artist, album..."),
      newCategoryPlaceholder: t("New style..."),
      viewOnProvider: t("View release on {{provider}}"),
    }
  }

  // Return external URL for Discogs release page
  getItemExternalUrl(item) {
    if (!item) return null
    if (item.externalUrl) return item.externalUrl
    const id = item.releaseid || item.id
    return id ? `https://www.discogs.com/release/${id}` : null
  }

  // Check if tracklist or enriched details are already present
  isItemDetailed(item) {
    if (!item) return false
    return Boolean(item.hasDetails || item.tracklist !== undefined)
  }
}
