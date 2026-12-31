import {
  normalize,
  cleanText,
  cleanPrice,
  extractTag,
  updateTag,
  getActiveLanguage,
  BasePlugin,
  fetchWithTimeout,
  sleepWithSignal,
  isAbortError,
  isAppOnline,
  DEFAULT_FETCH_TIMEOUT_MS,
  REACHABILITY_TIMEOUT_MS,
  FIELD_PLACE,
  FIELD_PRICE,
  FIELD_RATING,
} from "@tropo/core"
import logo from "./assets/logo.svg"

// Marker function for i18n static extraction
const t = (s) => s

// Terminology markers for static i18n analysis
t("Director")
t("Casting")
t("movie")
t("movies")
t("Genre")
t("Genres")
t("TMDB rating")
t("movie, director, actor...")
t("View release on {{provider}}")

export class TMDBPlugin extends BasePlugin {
  #lastRequestTime = 0

  constructor(config = {}) {
    super()
    const env = config.env || {}
    this.listId = this.cleanListId(env.VITE_TMDB_LIST_ID || config.listId)
    this.devMode = config.devMode || false

    // Default to /api/tmdb for Vite dev proxy or custom endpoint
    this.apiBase = config.apiBase || "/api/tmdb"
  }

  // Clean list ID extracting numeric prefix from slugs like 8691537-liste-perso
  cleanListId(input) {
    if (!input) return null
    const str = String(input).trim()
    const match = str.match(/(\d+)/)
    return match ? match[1] : str
  }

  getProviderInfo() {
    return {
      name: "TMDB",
      url: "https://www.themoviedb.org",
      logo,
      multipleFormats: false,
    }
  }

  getSyncIdentifier() {
    return this.listId || null
  }

  getValidSortFields() {
    return ["added", "year", "title", "creator", "place", "rating"]
  }

  validateSettings(onConfigError) {
    const id = this.cleanListId(this.listId)
    if (!id) {
      if (onConfigError) {
        onConfigError(t("TMDB List ID is missing or invalid."))
      }
      return false
    }
    return true
  }

  // Rate-limited HTTP request client with backoff on 429
  async #request(service, queryParams = "", retryCount = 0, signal = null) {
    const effectiveLimit = this.getMaxRequestsPerMinute()
    const minDelayMs = Math.ceil(60000 / effectiveLimit)
    const now = Date.now()
    const elapsed = now - this.#lastRequestTime

    if (elapsed < minDelayMs) {
      await sleepWithSignal(minDelayMs - elapsed, signal)
    }
    this.#lastRequestTime = Date.now()

    let url = `${this.apiBase}/${service}`
    if (queryParams) {
      url += `?${queryParams}`
    }

    const options = {
      method: "GET",
      headers: {
        "content-type": "application/json;charset=utf-8",
      },
      signal,
    }

    const res = await fetchWithTimeout(url, options)

    // Handle 429 Too Many Requests with automatic backoff
    if (res.status === 429 && retryCount < 3) {
      const retryAfterHeader = res.headers.get("retry-after")
      const delay = retryAfterHeader
        ? parseInt(retryAfterHeader, 10) * 1000
        : 2000 * (retryCount + 1)
      await sleepWithSignal(delay, signal)
      return this.#request(service, queryParams, retryCount + 1, signal)
    }

    if (!res.ok) {
      const err = new Error(`TMDB API Error (${res.status}): ${res.statusText}`)
      err.status = res.status
      throw err
    }

    const text = await res.text()
    return text ? JSON.parse(text) : null
  }

  // Resolve TMDB API locale from the active application language
  #getTmdbLanguage() {
    const lang = getActiveLanguage("en")
    if (lang === "fr") return "fr-FR"
    if (lang === "en") return "en-US"
    return lang
  }

  // Fetch genres dictionary from TMDB
  async #fetchGenreMap(language = this.#getTmdbLanguage()) {
    const data = await this.#request(
      "3/genre/movie/list",
      `language=${language}`,
    )
    const map = {}
    if (data && data.genres) {
      for (const g of data.genres) {
        map[g.id] = g.name
      }
    }
    return map
  }

  // Fetch list contents, returning items array and comments map
  async #fetchListItems(cleanId, language = this.#getTmdbLanguage()) {
    const items = []
    const comments = {}
    let page = 1
    let totalPages = 1

    while (page <= totalPages) {
      // Bust CDN cache with unique timestamp
      const nocache = Date.now()
      const data = await this.#request(
        `4/list/${cleanId}`,
        `page=${page}&language=${language}&nocache=${nocache}`,
      )
      if (!data || !Array.isArray(data.results)) {
        throw new Error("Invalid TMDB list response.")
      }

      items.push(...data.results)
      // Merge comments from each page into a single map
      if (data.comments && typeof data.comments === "object") {
        Object.assign(comments, data.comments)
      }
      totalPages = data.total_pages || 1
      page++
    }

    return { items, comments }
  }

  // Fetch movie credits, director, cast, runtime, overview
  async #fetchMovieDetails(movieId, language = this.#getTmdbLanguage()) {
    try {
      const data = await this.#request(
        `3/movie/${movieId}`,
        `append_to_response=credits&language=${language}`,
      )
      if (!data) return null

      // Find director in crew
      const directorObj = data.credits?.crew?.find((c) => c.job === "Director")
      const director = directorObj ? directorObj.name : ""

      // Top 5 actors
      const cast = Array.isArray(data.credits?.cast)
        ? data.credits.cast.slice(0, 5).map((a) => a.name)
        : []

      return {
        director,
        cast,
        runtime: data.runtime || null,
        overview: data.overview || "",
        backdrop: data.backdrop_path,
      }
    } catch (err) {
      // Allow missing or non-movie items (404) without aborting the sync,
      // but propagate network or server errors to protect the local cache.
      if (err.message?.includes("(404)")) {
        return null
      }
      throw err
    }
  }

  async getCollection(
    onProgress,
    { forceRefresh = false, existingItems = {} } = {},
  ) {
    const cleanId = this.cleanListId(this.listId)
    if (!cleanId) {
      throw new Error("No valid TMDB list ID configured.")
    }

    if (onProgress) onProgress(5)

    const tmdbLang = this.#getTmdbLanguage()
    const genreMap = await this.#fetchGenreMap(tmdbLang)
    if (onProgress) onProgress(10)

    const { items: rawMovies, comments } = await this.#fetchListItems(
      cleanId,
      tmdbLang,
    )
    if (onProgress) onProgress(20)

    const total = rawMovies.length
    if (total === 0) {
      if (onProgress) onProgress(100)
      return {}
    }

    const collection = {}
    const progressStep = 80 / total
    let currentProgress = 20

    for (let i = 0; i < rawMovies.length; i++) {
      const movie = rawMovies[i]
      if (!movie || !movie.id) continue

      let details = null

      if (!forceRefresh && existingItems && existingItems[movie.id]) {
        const existing = existingItems[movie.id]
        details = {
          director: existing.creator || "",
          cast: existing.cast || [],
          runtime: existing.runtime || null,
          overview: existing.overview || "",
          backdrop: existing.backdrop
            ? existing.backdrop.replace(/.*\/t\/p\/w1280/, "")
            : null,
        }
      }

      if (!details) {
        details = await this.#fetchMovieDetails(movie.id, tmdbLang)
      }

      const director = details?.director || ""
      const cast = details?.cast || []
      const runtime = details?.runtime || null
      const overview = details?.overview || movie.overview || ""
      const backdropPath = details?.backdrop || movie.backdrop_path

      // Resolve genres
      let categories = []
      if (Array.isArray(movie.genre_ids)) {
        categories = movie.genre_ids.map((id) => genreMap[id]).filter(Boolean)
      } else if (Array.isArray(movie.genres)) {
        categories = movie.genres.map((g) => g.name).filter(Boolean)
      }
      categories.sort()

      const year = movie.release_date
        ? parseInt(movie.release_date.slice(0, 4), 10)
        : null

      const hasValidCover = !this.devMode && movie.poster_path
      const coverUrl = hasValidCover
        ? `/api/tmdb-image/t/p/w342${movie.poster_path}`
        : null

      const hasValidBackdrop = !this.devMode && backdropPath
      const backdropUrl = hasValidBackdrop
        ? `/api/tmdb-image/t/p/w1280${backdropPath}`
        : null

      const cleanTitle = cleanText(movie.title || "")
      const cleanDirector = cleanText(director)
      const castString = cast.join(" ")
      const searchIndex = `${cleanDirector.replace(/\s/g, "-")}_${cleanTitle.replace(/\s/g, "-")}_${normalize(cleanDirector)}_${normalize(cleanTitle)}_${normalize(castString)}`

      // Extract custom fields from the TMDB comment
      // (format: "place: 5, rating: 4")
      const mediaType = movie.media_type || "movie"
      const commentKey = `${mediaType}:${movie.id}`
      const commentText = comments[commentKey] || ""

      const placeVal = extractTag(commentText, FIELD_PLACE)
      const placeMatch = placeVal?.match(/(\d+)/)
      const place = placeMatch ? placeMatch[1] : undefined

      const priceVal = extractTag(commentText, FIELD_PRICE)
      const price = cleanPrice(priceVal) || undefined

      const ratingVal = extractTag(commentText, FIELD_RATING)
      const ratingMatch = ratingVal?.match(/(\d+)/)
      // User personal rating (1-5 stars) from comment tag, 0 if unrated
      const rating = ratingMatch
        ? Math.min(5, Math.max(0, parseInt(ratingMatch[1], 10)))
        : 0

      // TMDB community score (0-10)
      const voteAverage =
        typeof movie.vote_average === "number" && movie.vote_average > 0
          ? Math.round(movie.vote_average * 10) / 10
          : undefined

      collection[movie.id] = {
        id: movie.id,
        externalUrl: `https://www.themoviedb.org/movie/${movie.id}`,
        title: cleanTitle,
        creator: cleanDirector,
        year,
        cover: coverUrl,
        backdrop: backdropUrl,
        categories,
        rating,
        vote_average: voteAverage,
        format: "Film",
        runtime,
        overview,
        cast,
        searchIndex,
        added: i,
        // Custom fields from TMDB comment
        place,
        price,
        comment: commentText || undefined,
      }

      currentProgress += progressStep
      if (onProgress) onProgress(Math.min(99, Math.round(currentProgress)))
    }

    if (onProgress) onProgress(100)
    return collection
  }

  // Detailed movie info is already fully populated during getCollection
  async getItemDetails(item) {
    return item
  }

  async getItemImage(item, { signal } = {}) {
    if (this.devMode || !item?.id) return null
    try {
      const data = await this.#request(`3/movie/${item.id}`, "", 0, signal)
      if (data && data.poster_path) {
        return { cover: `/api/tmdb-image/t/p/w342${data.poster_path}` }
      }
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        throw err
      }
      return null
    }
    return { cover: item?.cover || null }
  }

  // Translate remote TMDB image URLs to local proxy endpoint to bypass CORS
  getImageProxyUrl(url) {
    if (url && url.startsWith("https://image.tmdb.org/")) {
      return `/api/tmdb-image/${url.replace("https://image.tmdb.org/", "")}`
    }
    return url
  }

  getCreators(items = {}) {
    const set = new Set()
    for (const item of Object.values(items)) {
      if (item.creator) set.add(item.creator)
      if (Array.isArray(item.cast)) {
        for (const person of item.cast) {
          if (person) set.add(person)
        }
      }
    }
    return Array.from(set).sort()
  }

  getMaxRequestsPerMinute() {
    return 1200
  }

  getDefaultSort() {
    return "added_desc"
  }

  getPreservedKeys() {
    return ["syncedListId", "customFieldsInfo"]
  }

  // Return movie poster aspect ratio multiplier (2:3 portrait format)
  getCoverAspectRatio() {
    return 1.5
  }

  // TMDB returns titles, genres, and overviews localized by language
  supportsLocalizedContent() {
    return true
  }

  // TMDB provides public community ratings for movies
  supportsPublicRating() {
    return true
  }

  // Return TMDB public community rating (scale of 10)
  getPublicRating(item) {
    if (item?.vote_average > 0) {
      return {
        score: item.vote_average,
        max: 10,
        label: t("TMDB rating"),
      }
    }
    return null
  }

  // Terminology mappings for films
  getTerminology() {
    return {
      creator: t("Director"),
      creators: t("Casting"),
      item: t("movie"),
      items: t("movies"),
      category: t("Genre"),
      categories: t("Genres"),
      communityRating: t("TMDB rating"),
      searchPlaceholder: t("movie, director, actor..."),
      viewOnProvider: t("View release on {{provider}}"),
    }
  }

  // Return external URL for TMDB movie page
  getItemExternalUrl(item) {
    if (!item) return null
    if (item.externalUrl) return item.externalUrl
    return item.id ? `https://www.themoviedb.org/movie/${item.id}` : null
  }

  // Film items are already enriched during collection fetch
  isItemDetailed() {
    return true
  }

  async getCustomFieldsInfo() {
    return {
      supportsPlace: true,
      supportsPrice: true,
      supportsRating: true,
      // Categories are not editable via TMDB comment in this version
      supportsCategories: false,
    }
  }

  // Write custom fields back to TMDB by updating the item comment
  async updateItem(item, changes) {
    const cleanId = this.cleanListId(this.listId)
    if (!cleanId) {
      throw new Error("No valid TMDB list ID configured.")
    }

    const { rating, place, price } = changes
    let commentText = item.comment || ""

    if (isAppOnline()) {
      try {
        const mediaType = item.media_type || "movie"
        const commentKey = `${mediaType}:${item.id}`
        const { comments } = await this.#fetchListItems(cleanId)
        if (comments && comments[commentKey] !== undefined) {
          commentText = comments[commentKey]
        }
      } catch {
        // Non-critical: fallback to local cached comment
      }
    }

    if (place !== undefined) {
      commentText = updateTag(commentText, FIELD_PLACE, place)
    }
    if (price !== undefined) {
      commentText = updateTag(commentText, FIELD_PRICE, cleanPrice(price))
    }
    if (rating !== undefined) {
      commentText = updateTag(
        commentText,
        FIELD_RATING,
        rating > 0 ? rating : "",
      )
    }

    const mediaType = item.media_type || "movie"
    const url = `${this.apiBase}/4/list/${cleanId}/items`
    const timeoutMs = isAppOnline()
      ? DEFAULT_FETCH_TIMEOUT_MS
      : REACHABILITY_TIMEOUT_MS
    const res = await fetchWithTimeout(
      url,
      {
        method: "PUT",
        headers: { "content-type": "application/json;charset=utf-8" },
        body: JSON.stringify({
          items: [
            { media_type: mediaType, media_id: item.id, comment: commentText },
          ],
        }),
      },
      timeoutMs,
    )

    if (!res.ok) {
      let statusCode = null
      let statusMessage = ""
      try {
        const errorData = await res.json()
        statusCode = errorData?.status_code
        statusMessage = errorData?.status_message || errorData?.statusMessage
      } catch {
        // Ignore non-JSON error response
      }

      // Handle missing write permissions on TMDB token (status_code 36)
      if (
        statusCode === 36 ||
        (statusMessage &&
          statusMessage.toLowerCase().includes("write permission"))
      ) {
        const err = new Error(
          t(
            "Write permission required: your TMDB token does not have write access. Please generate a user access token with write permission in your TMDB account.",
          ),
        )
        err.status = res.status
        throw err
      }

      if (statusMessage) {
        const err = new Error(
          `TMDB API error (${res.status}): ${statusMessage}`,
        )
        err.status = res.status
        throw err
      }

      const err = new Error(
        t("TMDB API error ({{status}}): could not save item.", {
          status: res.status,
        }),
      )
      err.status = res.status
      throw err
    }

    // Return the updated item fields so the store can be patched locally
    return {
      comment: commentText || undefined,
      ...(place !== undefined && { place }),
      ...(price !== undefined && { price }),
      ...(rating !== undefined && { rating }),
    }
  }
}
