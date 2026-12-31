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
  isNetworkError,
  isNetworkOrAccessError,
  isServerAccessErrorStatus,
  DEFAULT_FETCH_TIMEOUT_MS,
  REACHABILITY_TIMEOUT_MS,
  FIELD_PLACE,
  FIELD_PRICE,
  FIELD_CATEGORIES,
  FIELD_RATING,
} from "@tropo/core"
import logo from "./assets/logo.svg"

// Minimum length for a description to be considered complete.
// Shorter descriptions (e.g. Wikidata one-line labels) are enriched with
// Wikipedia or Open Library summaries.
export const MIN_DESCRIPTION_LENGTH = 200

// Marker function for i18n static extraction
const t = (s) => s

// Terminology markers for static i18n analysis
t("Author")
t("Authors")
t("book")
t("books")
t("Genre")
t("Genres")
t("book, author...")
t("New genre...")
t("View book on {{provider}}")

// Capitalize the first letter of a genre or category
const capitalize = (str) =>
  str ? str.charAt(0).toUpperCase() + str.slice(1) : str

// Retain only Wikipedia sitelinks for active, fallback, or original languages
const filterSitelinks = (sitelinks, originalLang) => {
  if (!sitelinks) return null
  const keepKeys = new Set(["frwiki", "enwiki"])
  if (originalLang) {
    const origCode = originalLang.split(/[-_]/)[0].toLowerCase()
    keepKeys.add(`${origCode}wiki`)
  }
  const filtered = {}
  for (const key of keepKeys) {
    if (sitelinks[key]?.title) {
      filtered[key] = { title: sitelinks[key].title }
    }
  }
  return Object.keys(filtered).length > 0 ? filtered : null
}

// Roles typically associated with biographical Wikipedia articles
const PERSON_ROLES =
  /\b(philosophe|écrivain|auteur|professeur|universitaire|chercheur|scientifique|historien|sociologue|journaliste|poète|personnalité|militant|critique|traducteur|éditeur|dramaturge|scénariste|réalisateur|artiste|peintre|compositeur|mathématicien|économiste|avocat|psychiatre|psychanalyste|philosopher|writer|author|professor|academic|researcher|scientist|historian|sociologist|journalist|poet|politician|activist|critic|translator|editor|playwright|director|artist|painter|composer|mathematician|economist|lawyer|psychiatrist|psychoanalyst)\b/i

// Keywords identifying a creative work (book, novel, essay, etc.)
const WORK_TERMS =
  /\b(livre|essai|roman|ouvrage|traité|recueil|manuel|dialogue|poème|film|album|book|novel|essay|treatise|collection|play|text|publication)\b/i

// Detect if a Wikipedia summary represents a human biography
export const isBiography = (data) => {
  if (!data) return false
  const desc = data.description || ""
  if (WORK_TERMS.test(desc)) return false
  if (PERSON_ROLES.test(desc)) return true

  const firstSentence = (data.extract || "").split(".")[0] || ""
  if (WORK_TERMS.test(firstSentence)) return false

  return (
    PERSON_ROLES.test(firstSentence) &&
    /\b(est|était|fut|is|was)\b/i.test(firstSentence)
  )
}

// Check whether a Wikipedia article title corresponds to the book title
export const isTitleMatch = (articleTitle, bookTitle, subtitle) => {
  if (!articleTitle || !bookTitle) return false
  const cleanWikiTitle = articleTitle.replace(/\s*\([^)]*\)\s*$/, "").trim()
  const normWiki = normalize(cleanWikiTitle)
  const normBook = normalize(bookTitle)

  if (normWiki === normBook) return true

  // Match if article title matches subtitle or full title
  if (subtitle) {
    const normSub = normalize(subtitle)
    if (normWiki === normSub) return true
    const normFull = normalize(`${bookTitle} ${subtitle}`)
    if (normWiki === normFull) return true
  }

  // Match if one starts with the other followed by a separator
  // (e.g. "Pourparlers 1972-1990" vs "Pourparlers")
  if (
    normBook.startsWith(`${normWiki}_`) ||
    normWiki.startsWith(`${normBook}_`)
  ) {
    return true
  }

  return false
}

// Section headers representing plot, summary, or synopsis across languages
export const PLOT_SECTION_REGEX =
  /(?:^|\n)==\s*(?:résumé(?:\s+(?:de\s+l['’](?:œuvre|oeuvre|histoire)|du\s+livre))?|synopsis|intrigue|trame(?:\s+narrative)?|l['’]histoire|histoire|l['’]intrigue|argument|l['’]argument|plot(?:\s+summary)?|summary|premise|argumento|trama|handlung|zusammenfassung)\s*==[ \t]*\n([\s\S]*?)(?=\n== [^=]|$)/i

// Extract lead introduction and plot/synopsis summary from Wikipedia article
// text
export const extractWikiSummary = (fullExtract) => {
  if (!fullExtract || typeof fullExtract !== "string") return null
  const trimmed = fullExtract.trim()
  if (!trimmed) return null

  // Extract lead section preceding the first level-2 section heading
  const leadMatch = trimmed.match(/^([\s\S]*?)(?=(?:^|\n)== [^=]|$)/)
  const lead = (leadMatch ? leadMatch[1] : trimmed).trim()

  // Match dedicated plot, synopsis, or summary section
  const sectionMatch = PLOT_SECTION_REGEX.exec(trimmed)
  let plotText = null
  if (sectionMatch && sectionMatch[1]) {
    const rawPlot = sectionMatch[1].trim()
    if (rawPlot.length >= 30) {
      // Format nested subsections cleanly (e.g. "=== Part 1 ===" to "Part 1 :")
      plotText = rawPlot
        .replace(/\n*===+\s*(.*?)\s*===+\n*/g, "\n\n$1 :\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    }
  }

  if (plotText && lead) {
    return `${lead}\n\n${plotText}`
  }

  return plotText || lead || null
}

export class InventairePlugin extends BasePlugin {
  #lastRequestTime = 0
  #lastOpenLibraryRequestTime = 0
  #lastWikipediaRequestTime = 0
  #lastBnfRequestTime = 0
  #isLoggedIn = false
  #loginPromise = null
  #lastAuthUser = null
  #lastAuthPassword = null
  #loginRateLimited = false

  constructor(config = {}) {
    super()
    const env = config.env || {}
    this.user = env.VITE_INVENTAIRE_USER || config.user
    this.password = env.VITE_INVENTAIRE_PASSWORD || config.password
    this.devMode = config.devMode || false
    this.userAgent = config.userAgent || null
    this.minDescriptionLength =
      config.minDescriptionLength || MIN_DESCRIPTION_LENGTH

    // Default to /api/inventaire for Vite dev proxy
    this.apiBase = config.apiBase || "/api/inventaire"
    this.bnfApiBase = config.bnfApiBase || "/api/bnf"
  }

  getProviderInfo() {
    return {
      name: "Inventaire",
      url: "https://inventaire.io",
      logo,
      multipleFormats: false,
    }
  }

  getPreservedKeys() {
    return ["syncedInventory", "customFieldsInfo"]
  }

  async getCustomFieldsInfo() {
    return {
      supportsPlace: true,
      supportsPrice: true,
      supportsRating: true,
      supportsCategories: true,
    }
  }

  getSyncIdentifier() {
    return this.user || null
  }

  getValidSortFields() {
    return ["added", "year", "title", "creator", "place", "rating"]
  }

  validateSettings(onConfigError) {
    if (!this.user) {
      if (onConfigError) {
        onConfigError(t("Inventaire username or email is required."))
      }
      return false
    }
    if (!this.password) {
      if (onConfigError) {
        onConfigError(
          t("Inventaire password is required to access private notes."),
        )
      }
      return false
    }
    return true
  }

  // Rate-limited HTTP client respecting server pacing
  async #request(service, options = {}) {
    const signal = options.signal || null
    const effectiveLimit = this.getMaxRequestsPerMinute()
    const minDelayMs = Math.ceil(60000 / effectiveLimit)
    const now = Date.now()
    const elapsed = now - this.#lastRequestTime

    if (elapsed < minDelayMs) {
      await sleepWithSignal(minDelayMs - elapsed, signal)
    }
    this.#lastRequestTime = Date.now()

    const url = `${this.apiBase}/${service}`
    const fetchOptions = {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      credentials: "include",
    }

    const timeoutMs =
      options.method === "PUT" && !isAppOnline()
        ? REACHABILITY_TIMEOUT_MS
        : DEFAULT_FETCH_TIMEOUT_MS
    const response = await fetchWithTimeout(url, fetchOptions, timeoutMs)
    if (!response.ok) {
      const errorText = await response.text().catch(() => "")
      const err = new Error(
        `Inventaire API error (${response.status}): ${errorText}`,
      )
      err.status = response.status
      throw err
    }
    return response.json()
  }

  // Verify whether an active session cookie already exists on Inventaire
  async #checkSession() {
    try {
      const res = await this.#request("api/user")
      if (res?.user?.username === this.user) {
        this.#isLoggedIn = true
        return true
      }
    } catch (err) {
      // Propagate connectivity or proxy access errors instead of treating
      // them as an expired session.
      if (isNetworkOrAccessError(err) && err.status !== 401) {
        throw err
      }
    }
    return false
  }

  // Authenticate user to obtain active session
  async #login(force = false) {
    const user = this.user
    const pass = this.password
    if (!user || !pass) return false

    // Invalidate session if credentials changed
    if (
      this.#lastAuthUser &&
      (user !== this.#lastAuthUser || pass !== this.#lastAuthPassword)
    ) {
      this.#isLoggedIn = false
      this.#loginPromise = null
      this.#loginRateLimited = false
      if (typeof sessionStorage !== "undefined") {
        try {
          sessionStorage.removeItem("inventaire_session_user")
        } catch {
          // Non-critical
        }
      }
    }

    // Check if session is already active in current browser tab
    const hasActiveSession =
      typeof sessionStorage !== "undefined" &&
      sessionStorage.getItem("inventaire_session_user") === user

    // Skip login request if already authenticated in this session
    if ((this.#isLoggedIn || hasActiveSession) && !force) {
      this.#isLoggedIn = true
      return true
    }

    // Reuse concurrent in-flight login request
    if (this.#loginPromise) {
      return this.#loginPromise
    }

    this.#lastAuthUser = user
    this.#lastAuthPassword = pass

    this.#loginPromise = (async () => {
      try {
        // Check if existing session cookie is already valid on server
        if (!force && (await this.#checkSession())) {
          this.#isLoggedIn = true
          this.#loginRateLimited = false
          if (typeof sessionStorage !== "undefined") {
            try {
              sessionStorage.setItem("inventaire_session_user", user)
            } catch {
              // Non-critical
            }
          }
          return true
        }

        // If rate-limited on login, avoid hammering the endpoint
        if (this.#loginRateLimited && !force) {
          throw new Error(
            t(
              "Too many login attempts on {{provider}}. Please wait a few minutes before retrying.",
            ),
          )
        }

        await this.#request("api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            username: user,
            password: pass,
          }),
        })
        this.#isLoggedIn = true
        this.#loginRateLimited = false
        if (typeof sessionStorage !== "undefined") {
          try {
            sessionStorage.setItem("inventaire_session_user", user)
          } catch {
            // Non-critical if storage is disabled
          }
        }
        return true
      } catch (err) {
        console.warn("Inventaire login failed:", err.message || err)
        const errMsg = err.message || ""

        // Handle duplicated concurrent request by verifying session state
        if (errMsg.includes("duplicated request")) {
          const valid = await this.#checkSession()
          if (valid) {
            this.#isLoggedIn = true
            this.#loginRateLimited = false
            if (typeof sessionStorage !== "undefined") {
              try {
                sessionStorage.setItem("inventaire_session_user", user)
              } catch {
                // Non-critical
              }
            }
            return true
          }
        }

        if (errMsg.includes("429") && !errMsg.includes("duplicated request")) {
          this.#loginRateLimited = true
          throw new Error(
            t(
              "Too many login attempts on {{provider}}. Please wait a few minutes before retrying.",
            ),
          )
        }
        this.#isLoggedIn = false
        if (typeof sessionStorage !== "undefined") {
          try {
            sessionStorage.removeItem("inventaire_session_user")
          } catch {
            // Non-critical
          }
        }
        // Propagate connectivity, timeout, or proxy restriction errors
        // instead of reporting invalid credentials.
        if (isNetworkOrAccessError(err) && err.status !== 401) {
          throw err
        }
        return false
      } finally {
        this.#loginPromise = null
      }
    })()

    return this.#loginPromise
  }

  // Resolve normalized 2-letter active application language (e.g., 'fr', 'en')
  #getActiveLanguage() {
    return getActiveLanguage("fr")
  }

  // Fetch full inventory collection
  async getCollection(
    onProgress,
    { forceRefresh = false, existingItems = {} } = {},
  ) {
    if (onProgress) onProgress(5)

    // Authenticate session to access private item notes; abort if auth fails
    if (this.password) {
      const loggedIn = await this.#login()
      if (!loggedIn) {
        throw new Error(
          t(
            "Authentication failed on {{provider}}. Please check your username and password.",
          ),
        )
      }
    }
    if (onProgress) onProgress(15)

    // 1. Resolve user ID from username
    const usersRes = await this.#request(
      `api/users/by-usernames?usernames=${encodeURIComponent(this.user)}`,
    )
    const usersMap = usersRes?.users || {}
    const userObj =
      usersMap[this.user] ||
      usersMap[this.user.toLowerCase()] ||
      Object.values(usersMap)[0]
    const userId = userObj?._id || userObj?.id
    if (!userId) {
      throw new Error(`User not found on Inventaire: ${this.user}`)
    }

    if (onProgress) onProgress(25)

    // 2. Fetch inventory items belonging to user with pagination support
    const rawItems = []
    let offset = 0
    while (true) {
      const offsetParam = offset > 0 ? `&offset=${offset}` : ""
      const itemsRes = await this.#request(
        `api/items/by-users?users=${userId}&limit=1000${offsetParam}`,
      )
      const pageItems = itemsRes?.items || []
      rawItems.push(...pageItems)
      if (
        typeof itemsRes?.continue === "number" &&
        itemsRes.continue > offset &&
        pageItems.length > 0
      ) {
        offset = itemsRes.continue
      } else {
        break
      }
    }

    if (rawItems.length === 0) {
      if (onProgress) onProgress(100)
      return {}
    }

    if (onProgress) onProgress(35)

    const collection = {}
    let itemsToProcess = rawItems

    // In differential sync mode, identify which items are new vs already cached
    if (
      !forceRefresh &&
      existingItems &&
      Object.keys(existingItems).length > 0
    ) {
      const rawMap = new Map(rawItems.map((it) => [it._id || it.id, it]))

      // Keep existing items that are still present remotely, refreshing
      // custom tags
      for (const [id, item] of Object.entries(existingItems)) {
        const raw = rawMap.get(id)
        if (raw) {
          const noteText =
            raw.notes || raw.details || raw.comment || raw.description || ""
          const placeVal = extractTag(noteText, FIELD_PLACE)
          const priceVal = extractTag(noteText, FIELD_PRICE)
          const categoryVal = extractTag(noteText, FIELD_CATEGORIES)
          const ratingVal = extractTag(noteText, FIELD_RATING)

          const placeMatch = placeVal?.match(/(\d+)/)
          const place = placeMatch ? placeMatch[1] : undefined
          const price = cleanPrice(priceVal) || undefined
          const ratingMatch = ratingVal?.match(/(\d+)/)
          const rating = ratingMatch
            ? Math.min(5, Math.max(0, parseInt(ratingMatch[1], 10)))
            : raw.rating !== undefined
              ? raw.rating
              : 0

          let categories = item.categories
          if (categoryVal) {
            categories = categoryVal
              .split(/\s*[,/]\s*/)
              .map((g) => g.trim())
              .filter(Boolean)
              .map((g) => capitalize(g))
              .sort((a, b) => a.localeCompare(b))
          }

          collection[id] = {
            ...item,
            place,
            price,
            rating,
            notes: noteText,
            ...(categories ? { categories } : {}),
          }
        }
      }

      // Filter rawItems to only those not yet in existingItems
      itemsToProcess = rawItems.filter((it) => !existingItems[it._id || it.id])
    }

    // If no new items need resolution, return collection immediately
    if (itemsToProcess.length === 0) {
      if (onProgress) onProgress(100)
      return collection
    }

    // 3. Fetch user shelves for custom category mapping of new items
    const shelfMap = {}
    try {
      const shelvesRes = await this.#request(
        `api/shelves/by-owners?owners=${userId}`,
      )
      const shelvesMap = shelvesRes?.shelves || {}
      const shelvesList = Array.isArray(shelvesMap)
        ? shelvesMap
        : Object.values(shelvesMap)
      for (const shelf of shelvesList) {
        if (shelf._id && shelf.name) {
          shelfMap[shelf._id] = shelf.name
        }
      }
    } catch {
      // Non-critical: continue if shelves cannot be fetched
    }

    if (onProgress) onProgress(50)

    // 4. Batch resolve entity metadata (works, editions, authors, publishers)
    const entityUris = Array.from(
      new Set(itemsToProcess.map((it) => it.entity).filter(Boolean)),
    )

    const entitiesMap = {}
    const redirectsMap = {}
    // Batch size is 20 because the backend Express/qs query parser uses
    // arrayLimit: 20 by default; batches > 20 are parsed as objects and fail.
    const batchSize = 20
    for (let i = 0; i < entityUris.length; i += batchSize) {
      const batch = entityUris.slice(i, i + batchSize)
      const queryParams = batch
        .map((u) => `uris=${encodeURIComponent(u)}`)
        .join("&")
      // Relatives: wdt:P50 (author), wdt:P629 (work), wdt:P123 (publisher),
      // wdt:P655 (translator)
      const res = await this.#request(
        `api/entities/by-uris?${queryParams}&relatives=wdt:P50&relatives=wdt:P629&relatives=wdt:P123&relatives=wdt:P655`,
      )
      if (res?.entities) {
        Object.assign(entitiesMap, res.entities)
      }
      if (res?.redirects) {
        Object.assign(redirectsMap, res.redirects)
      }

      if (onProgress) {
        const progressPct =
          50 + Math.round(((i + batch.length) / entityUris.length) * 30)
        onProgress(Math.min(80, progressPct))
      }
    }

    // Map redirected URIs to resolved entities in entitiesMap
    for (const [fromUri, toUri] of Object.entries(redirectsMap)) {
      if (entitiesMap[toUri] && !entitiesMap[fromUri]) {
        entitiesMap[fromUri] = entitiesMap[toUri]
      }
    }

    // Resolve any genre URIs from work entities (wdt:P136)
    const categoryUris = new Set()
    for (const entity of Object.values(entitiesMap)) {
      const gUris = entity.claims?.["wdt:P136"] || []
      for (const gUri of gUris) {
        if (gUri && !entitiesMap[gUri]) {
          categoryUris.add(gUri)
        }
      }
    }

    if (categoryUris.size > 0) {
      const gList = Array.from(categoryUris)
      for (let i = 0; i < gList.length; i += batchSize) {
        const batch = gList.slice(i, i + batchSize)
        const queryParams = batch
          .map((u) => `uris=${encodeURIComponent(u)}`)
          .join("&")
        try {
          const res = await this.#request(`api/entities/by-uris?${queryParams}`)
          if (res?.entities) {
            Object.assign(entitiesMap, res.entities)
          }
        } catch (err) {
          console.warn("Inventaire genre batch error:", err)
        }
      }
    }

    if (onProgress) onProgress(85)

    // 5. Normalize items into canonical TropoAtlas book format
    for (const item of itemsToProcess) {
      const itemId = item._id || item.id
      const resolvedUri = redirectsMap[item.entity] || item.entity
      const entity = entitiesMap[resolvedUri] || entitiesMap[item.entity] || {}
      const rawWorkUri = entity.claims?.["wdt:P629"]?.[0]
      const workUri = rawWorkUri ? redirectsMap[rawWorkUri] || rawWorkUri : null
      const workEntity = workUri ? entitiesMap[workUri] : null

      // Resolve localized properties prioritizing active application language
      const activeLang = this.#getActiveLanguage()
      const fallbackLang = activeLang === "fr" ? "en" : "fr"

      // Resolve book title
      const rawTitle =
        item.snapshot?.["entity:title"] ||
        entity.labels?.[activeLang] ||
        workEntity?.labels?.[activeLang] ||
        entity.labels?.[fallbackLang] ||
        workEntity?.labels?.[fallbackLang] ||
        entity.labels?.mul ||
        workEntity?.labels?.mul ||
        entity.claims?.["wdt:P1476"]?.[0] ||
        workEntity?.claims?.["wdt:P1476"]?.[0] ||
        Object.values(entity.labels || {})[0] ||
        Object.values(workEntity?.labels || {})[0] ||
        t("Untitled Book")
      const title = cleanText(rawTitle)

      // Resolve subtitle (wdt:P1680)
      const rawSubtitle =
        entity.claims?.["wdt:P1680"]?.[0] ||
        workEntity?.claims?.["wdt:P1680"]?.[0] ||
        null
      const subtitle = rawSubtitle ? cleanText(rawSubtitle) : null

      // Collect known translator names (wdt:P655) to filter out of authors
      const translatorUris = [
        ...(entity.claims?.["wdt:P655"] || []),
        ...(workEntity?.claims?.["wdt:P655"] || []),
      ]
      const translatorNames = new Set()
      for (const tUri of translatorUris) {
        const tEntity = entitiesMap[tUri]
        if (tEntity?.labels) {
          for (const label of Object.values(tEntity.labels)) {
            if (typeof label === "string" && label.trim()) {
              translatorNames.add(label.trim().toLowerCase())
            }
          }
        }
        if (tEntity?.aliases) {
          for (const aliasList of Object.values(tEntity.aliases)) {
            if (Array.isArray(aliasList)) {
              for (const alias of aliasList) {
                if (typeof alias === "string" && alias.trim()) {
                  translatorNames.add(alias.trim().toLowerCase())
                }
              }
            }
          }
        }
      }

      // Filter out known translator names from candidate author list
      const filterTranslators = (nameList) => {
        const filtered = nameList.filter(
          (name) => !translatorNames.has(name.trim().toLowerCase()),
        )
        return filtered.length > 0 ? filtered : nameList
      }

      // Resolve author/creator: prioritize work/edition claims (wdt:P50),
      // falling back to snapshot with translator exclusion
      const rawAuthorUris =
        workEntity?.claims?.["wdt:P50"] || entity.claims?.["wdt:P50"] || []
      const authorUris = Array.isArray(rawAuthorUris)
        ? rawAuthorUris
        : [rawAuthorUris]

      const resolvedAuthors = authorUris
        .map((uri) => {
          const authorEntity = entitiesMap[uri]
          if (!authorEntity?.labels) return null
          return (
            authorEntity.labels[activeLang] ||
            authorEntity.labels[fallbackLang] ||
            authorEntity.labels.mul ||
            Object.values(authorEntity.labels)[0] ||
            null
          )
        })
        .filter(Boolean)

      let authors = []
      if (resolvedAuthors.length > 0) {
        authors = filterTranslators(resolvedAuthors)
          .map(cleanText)
          .filter(Boolean)
      } else if (item.snapshot?.["entity:authors"]) {
        const snapshotList = item.snapshot["entity:authors"]
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
        authors = filterTranslators(snapshotList).map(cleanText).filter(Boolean)
      }
      if (authors.length === 0) {
        authors = [cleanText(t("Unknown Author"))]
      }
      authors = Array.from(new Set(authors))
      const creator = authors.join(", ")

      // Extract raw private note string from item
      const noteText =
        item.notes || item.details || item.comment || item.description || ""

      // Extract custom tags from private notes
      const placeVal = extractTag(noteText, FIELD_PLACE)
      const priceVal = extractTag(noteText, FIELD_PRICE)
      const categoryVal = extractTag(noteText, FIELD_CATEGORIES)
      const ratingVal = extractTag(noteText, FIELD_RATING)

      // Only assign numeric place for LED alignment
      const placeMatch = placeVal?.match(/(\d+)/)
      const place = placeMatch ? placeMatch[1] : undefined

      const price = cleanPrice(priceVal) || undefined

      // Parse rating (1-5 stars)
      const ratingMatch = ratingVal?.match(/(\d+)/)
      const rating = ratingMatch
        ? Math.min(5, Math.max(0, parseInt(ratingMatch[1], 10)))
        : item.rating || 0

      // Categories resolution:
      // If user defined a genre tag in private notes, use ONLY user genres.
      // Otherwise, fall back to Inventaire.io shelves and Wikidata work genres.
      const itemCategories = new Set()

      if (categoryVal) {
        // User-defined genre(s) take absolute priority: split if multiple
        const userCategories = categoryVal
          .split(/\s*[,/]\s*/)
          .map((g) => g.trim())
          .filter(Boolean)
        for (const ug of userCategories) {
          itemCategories.add(capitalize(ug))
        }
      } else {
        // Fallback A: Shelves from Inventaire
        if (Array.isArray(item.shelves)) {
          for (const sId of item.shelves) {
            if (shelfMap[sId]) itemCategories.add(capitalize(shelfMap[sId]))
          }
        }

        // Fallback B: Work genres from Wikidata entity
        const gUris = workEntity?.claims?.["wdt:P136"] || []
        for (const gUri of gUris) {
          const gEntity = entitiesMap[gUri]
          const gLabel =
            gEntity?.labels?.[activeLang] ||
            gEntity?.labels?.[fallbackLang] ||
            gEntity?.labels?.mul ||
            Object.values(gEntity?.labels || {})[0]
          if (gLabel) itemCategories.add(capitalize(gLabel))
        }
      }

      // Default fallback if no categories found
      if (itemCategories.size === 0) {
        itemCategories.add(t("Uncategorized"))
      }

      // Extract cover image URL
      let cover = null
      if (!this.devMode) {
        const imgHash =
          entity.claims?.["invp:P2"]?.[0] ||
          workEntity?.claims?.["invp:P2"]?.[0] ||
          null
        const rawCover =
          entity.image?.url ||
          workEntity?.image?.url ||
          (typeof entity.image === "string" ? entity.image : null) ||
          (typeof workEntity?.image === "string" ? workEntity.image : null) ||
          (imgHash ? `/img/entities/${imgHash}` : null) ||
          item.snapshot?.["entity:image"] ||
          null

        if (rawCover) {
          cover = this.#formatCoverUrl(rawCover)
        }
      }

      // Extract publication year
      let year = null
      const dateVal =
        entity.claims?.["wdt:P577"]?.[0] ||
        workEntity?.claims?.["wdt:P577"]?.[0] ||
        null
      if (dateVal) {
        const match = String(dateVal).match(/(\d{4})/)
        if (match) year = match[1]
      }

      // Extract ISBN
      const isbn =
        item.snapshot?.["entity:isbn13"] ||
        item.snapshot?.["entity:isbn10"] ||
        entity.claims?.["wdt:P212"]?.[0] ||
        entity.claims?.["wdt:P957"]?.[0] ||
        (item.entity?.startsWith("isbn:") ? item.entity.slice(5) : null)

      // Extract publisher
      let publisher = null
      const pubUris = entity.claims?.["wdt:P123"] || []
      const pubUri = Array.isArray(pubUris) ? pubUris[0] : pubUris
      if (pubUri) {
        const pubEntity = entitiesMap[pubUri]
        publisher =
          pubEntity?.labels?.[activeLang] ||
          pubEntity?.labels?.[fallbackLang] ||
          pubEntity?.labels?.mul ||
          Object.values(pubEntity?.labels || {})[0] ||
          null
      }

      // Build search index across all resolved authors, title, and subtitle
      const authorsIndex = authors
        .map((a) => `${a.replace(/\s/g, "-")}_${normalize(a)}`)
        .join("_")
      const subtitleIndex = subtitle
        ? `_${subtitle.replace(/\s/g, "-")}_${normalize(subtitle)}`
        : ""
      const searchIndex =
        `${authorsIndex}_${title.replace(/\s/g, "-")}_${normalize(title)}` +
        subtitleIndex

      // Resolve description prioritizing active language, fallback, or original
      const origLang = (workEntity?.originalLang || entity.originalLang || "")
        .split(/[-_]/)[0]
        .toLowerCase()

      const description =
        workEntity?.descriptions?.[activeLang] ||
        entity.descriptions?.[activeLang] ||
        workEntity?.descriptions?.[fallbackLang] ||
        entity.descriptions?.[fallbackLang] ||
        (origLang ? workEntity?.descriptions?.[origLang] : null) ||
        (origLang ? entity.descriptions?.[origLang] : null) ||
        workEntity?.descriptions?.fromclaims ||
        entity.descriptions?.fromclaims ||
        Object.values(workEntity?.descriptions || {})[0] ||
        Object.values(entity.descriptions || {})[0] ||
        null

      // Extract OpenLibrary ID if present in claims (wdt:P648)
      const openLibraryId =
        entity.claims?.["wdt:P648"]?.[0] ||
        workEntity?.claims?.["wdt:P648"]?.[0] ||
        null

      collection[itemId] = {
        id: itemId,
        entity: item.entity,
        entityUri: item.entity,
        externalUrl: item.entity
          ? `https://inventaire.io/entity/${item.entity}`
          : "https://inventaire.io",
        title,
        subtitle,
        creator,
        creators: authors,
        categories: Array.from(itemCategories).sort((a, b) =>
          a.localeCompare(b),
        ),
        place,
        price,
        rating,
        cover,
        year,
        isbn,
        searchIndex,
        notes: noteText,
        pageCount: entity.claims?.["wdt:P1104"]?.[0] || null,
        publisher,
        sitelinks: filterSitelinks(
          workEntity?.sitelinks || entity.sitelinks,
          workEntity?.originalLang || entity.originalLang,
        ),
        originalLang: workEntity?.originalLang || entity.originalLang || null,
        openLibraryId,
        hasDetails: false,
        description,
        added: item.created ? new Date(item.created).getTime() || 0 : 0,
      }
    }

    if (onProgress) onProgress(100)
    return collection
  }

  // Fetch Wikipedia API with pacing and User-Agent headers
  async #fetchWiki(url, signal = null) {
    const minDelayMs = 300
    const now = Date.now()
    const elapsed = now - this.#lastWikipediaRequestTime
    if (elapsed < minDelayMs) {
      await sleepWithSignal(minDelayMs - elapsed, signal)
    }
    this.#lastWikipediaRequestTime = Date.now()

    const headers = {
      Accept: "application/json",
    }
    // Only send Api-User-Agent in Node to prevent CORS preflight rejection
    // by Wikimedia in browser environments
    if (typeof window === "undefined" && this.userAgent) {
      headers["Api-User-Agent"] = this.userAgent
    }

    try {
      const res = await fetchWithTimeout(url, { headers, signal })
      if (res.status === 429) {
        // Back off gracefully on rate limit
        await sleepWithSignal(1500, signal)
        return null
      }
      if (!res.ok) return null
      return await res.json()
    } catch (err) {
      if (isAbortError(err) || signal?.aborted || isNetworkOrAccessError(err)) {
        throw err
      }
      return null
    }
  }

  // Fetch full article extract (intro and plot summary) from MediaWiki API
  async #fetchWikiArticleExtract(targetLang, articleTitle, signal = null) {
    const cleanTitle = encodeURIComponent(articleTitle.replace(/\s/g, "_"))
    const url = `https://${targetLang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=true&redirects=true&titles=${cleanTitle}&format=json&origin=*`
    const data = await this.#fetchWiki(url, signal)
    const pages = data?.query?.pages
    if (!pages) return null
    const page = Object.values(pages)[0]
    return extractWikiSummary(page?.extract)
  }

  // Fetch and validate summary for a specific Wikipedia page title
  async #fetchWikiSummaryByTitle(
    targetLang,
    articleTitle,
    authorName,
    isExactSitelink = false,
    bookTitle = null,
    subtitle = null,
    signal = null,
  ) {
    if (!targetLang || !articleTitle) return null

    const cleanTitle = encodeURIComponent(articleTitle.replace(/\s/g, "_"))
    const wikiUrl = `https://${targetLang}.wikipedia.org/api/rest_v1/page/summary/${cleanTitle}?origin=*`
    const data = await this.#fetchWiki(wikiUrl, signal)
    if (!data || !data.extract) return null

    // Ignore disambiguation pages
    if (data.type === "disambiguation") return null

    // If author validation is requested, check relevance and reject biographies
    if (authorName) {
      if (isBiography(data)) return null

      const normalizedAuthor = normalize(authorName)
      const normalizedTitle = normalize(articleTitle)
      const normalizedExtract = normalize(data.extract)

      // Reject if article title is only the author's name
      if (normalizedTitle === normalizedAuthor) return null

      // Ensure author is mentioned in title or extract
      const titleMentionsAuthor = normalizedTitle.includes(normalizedAuthor)
      const extractMentionsAuthor = normalizedExtract.includes(normalizedAuthor)
      if (!titleMentionsAuthor && !extractMentionsAuthor) return null
    }

    const exact =
      isExactSitelink || isTitleMatch(articleTitle, bookTitle, subtitle)

    let extract = data.extract
    if (exact) {
      const fullArticle = await this.#fetchWikiArticleExtract(
        targetLang,
        data.title || articleTitle,
        signal,
      )
      if (fullArticle) {
        extract = fullArticle
      }
    }

    return {
      extract,
      url:
        data.content_urls?.desktop?.page ||
        data.content_urls?.mobile?.page ||
        `https://${targetLang}.wikipedia.org/wiki/${encodeURIComponent(
          articleTitle.replace(/\s/g, "_"),
        )}`,
      lang: targetLang,
      title: data.title || articleTitle,
      exact,
    }
  }

  // Fetch Wikipedia article extract using sitelinks or direct search
  async #fetchWikipediaSummary(item, signal = null) {
    let sitelinks = item.sitelinks
    let subtitle = item.subtitle || null

    // Fetch entity relatives if sitelinks or subtitle are not yet stored
    if ((!sitelinks || !subtitle) && item.entityUri) {
      try {
        const res = await this.#request(
          `api/entities/by-uris?uris=${encodeURIComponent(item.entityUri)}&relatives=wdt:P629`,
          { signal },
        )
        const entity = res?.entities?.[item.entityUri]
        const rawWorkUri = entity?.claims?.["wdt:P629"]?.[0]
        const workEntity = rawWorkUri ? res?.entities?.[rawWorkUri] : null
        if (!sitelinks) {
          const rawSitelinks =
            workEntity?.sitelinks || entity?.sitelinks || null
          sitelinks = filterSitelinks(rawSitelinks, item.originalLang)
        }
        if (!subtitle) {
          const rawSub =
            entity?.claims?.["wdt:P1680"]?.[0] ||
            workEntity?.claims?.["wdt:P1680"]?.[0] ||
            null
          if (rawSub) subtitle = cleanText(rawSub)
        }
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        console.warn(
          "Could not fetch entity details from Inventaire:",
          err.message,
        )
      }
    }

    const activeLang = this.#getActiveLanguage()
    const origLang = item.originalLang
      ? item.originalLang.split(/[-_]/)[0].toLowerCase()
      : null

    // Candidate language order: active app language, fallback, original
    const candidateLangs = Array.from(
      new Set(
        [activeLang, activeLang === "fr" ? "en" : "fr", origLang].filter(
          Boolean,
        ),
      ),
    )

    // 1. Try formal Wikidata sitelinks first
    if (sitelinks) {
      for (const lang of candidateLangs) {
        const wikiKey = `${lang}wiki`
        if (sitelinks[wikiKey]?.title) {
          const res = await this.#fetchWikiSummaryByTitle(
            lang,
            sitelinks[wikiKey].title,
            null,
            true,
            null,
            null,
            signal,
          )
          if (res) return res
        }
      }
      for (const [key, val] of Object.entries(sitelinks)) {
        if (key.endsWith("wiki") && val?.title) {
          const lang = key.replace("wiki", "")
          const res = await this.#fetchWikiSummaryByTitle(
            lang,
            val.title,
            null,
            true,
            null,
            null,
            signal,
          )
          if (res) return res
        }
      }
    }

    // 2. Search query on Wikipedia
    const primaryAuthor =
      Array.isArray(item.creators) && item.creators.length > 0
        ? item.creators[0]
        : item.creator
          ? item.creator.split(/[,;]+/)[0].trim()
          : null

    if (item.title && primaryAuthor) {
      for (const lang of candidateLangs) {
        const query = `"${item.title}" "${primaryAuthor}"`
        const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query,
        )}&srlimit=5&format=json&origin=*`
        const data = await this.#fetchWiki(searchUrl, signal)
        const results = data?.query?.search || []

        for (const result of results) {
          const res = await this.#fetchWikiSummaryByTitle(
            lang,
            result.title,
            primaryAuthor,
            false,
            item.title,
            subtitle,
            signal,
          )
          if (res) return res
        }
      }
    }

    return null
  }

  // Fetch book description from Open Library with pacing protection
  async #fetchOpenLibrarySummary(item, signal = null, skipLocalLookup = false) {
    let openLibraryId = item.openLibraryId

    // Fetch entity claims if openLibraryId is not yet cached on item
    if (!skipLocalLookup && !openLibraryId && item.entityUri) {
      try {
        const res = await this.#request(
          `api/entities/by-uris?uris=${encodeURIComponent(item.entityUri)}&relatives=wdt:P629`,
          { signal },
        )
        const entity = res?.entities?.[item.entityUri]
        const rawWorkUri = entity?.claims?.["wdt:P629"]?.[0]
        const workEntity = rawWorkUri ? res?.entities?.[rawWorkUri] : null
        openLibraryId =
          entity?.claims?.["wdt:P648"]?.[0] ||
          workEntity?.claims?.["wdt:P648"]?.[0] ||
          null
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        console.warn("Could not fetch openLibraryId:", err.message)
      }
    }

    const cleanIsbn = item.isbn
      ? String(item.isbn).replace(/[^0-9X]/gi, "")
      : null

    if (!openLibraryId && !cleanIsbn) return null

    // Helper enforcing at least 1000ms delay between Open Library calls
    const throttledOlFetch = async (url) => {
      const minDelayMs = 1000
      const now = Date.now()
      const elapsed = now - this.#lastOpenLibraryRequestTime
      if (elapsed < minDelayMs) {
        await sleepWithSignal(minDelayMs - elapsed, signal)
      }
      this.#lastOpenLibraryRequestTime = Date.now()
      return fetchWithTimeout(url, {
        headers: {
          Accept: "application/json",
        },
        signal,
      })
    }

    try {
      let description = null
      let workKey = null

      if (openLibraryId) {
        if (openLibraryId.endsWith("M")) {
          // Query Open Library Edition API
          const bookUrl = `https://openlibrary.org/books/${encodeURIComponent(openLibraryId)}.json`
          const bookRes = await throttledOlFetch(bookUrl)
          if (bookRes.ok) {
            const bookData = await bookRes.json()
            description =
              typeof bookData.description === "string"
                ? bookData.description
                : bookData.description?.value || null
            workKey = bookData.works?.[0]?.key || null
          }
        } else if (openLibraryId.endsWith("W")) {
          workKey = `/works/${openLibraryId}`
        }
      } else if (cleanIsbn) {
        // Query Open Library Edition API via ISBN
        const isbnUrl = `https://openlibrary.org/isbn/${encodeURIComponent(cleanIsbn)}.json`
        const isbnRes = await throttledOlFetch(isbnUrl)
        if (isbnRes.ok) {
          const bookData = await isbnRes.json()
          description =
            typeof bookData.description === "string"
              ? bookData.description
              : bookData.description?.value || null
          workKey = bookData.works?.[0]?.key || null
        }
      }

      // If edition has no description, query parent work
      if (!description && workKey) {
        const workUrl = `https://openlibrary.org${workKey}.json`
        const workRes = await throttledOlFetch(workUrl)
        if (workRes.ok) {
          const workData = await workRes.json()
          description =
            typeof workData.description === "string"
              ? workData.description
              : workData.description?.value || null
        }
      }

      if (description) {
        return {
          extract: description,
          url: workKey
            ? `https://openlibrary.org${workKey}`
            : openLibraryId
              ? `https://openlibrary.org/books/${openLibraryId}`
              : `https://openlibrary.org/isbn/${cleanIsbn}`,
        }
      }
      return null
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        throw err
      }
      console.warn("Open Library summary fetch error:", err.message)
      return null
    }
  }

  // Helper enforcing at least 1000ms delay between BnF SRU API calls
  async #throttledBnfFetch(url, signal = null) {
    const minDelayMs = 1000
    const now = Date.now()
    const elapsed = now - this.#lastBnfRequestTime
    if (elapsed < minDelayMs) {
      await sleepWithSignal(minDelayMs - elapsed, signal)
    }
    this.#lastBnfRequestTime = Date.now()
    const headers = {
      Accept: "application/xml, text/xml",
    }
    if (this.userAgent) {
      headers["User-Agent"] = this.userAgent
    }
    return fetchWithTimeout(url, { headers, signal })
  }

  // Fetch book description and catalog URL from BnF SRU service
  async #fetchBnfSummary(item, signal = null) {
    if (!isAppOnline()) {
      return null
    }

    const cleanIsbn = item.isbn
      ? String(item.isbn).replace(/[^0-9X]/gi, "")
      : null

    const primaryAuthor =
      Array.isArray(item.creators) && item.creators.length > 0
        ? item.creators[0]
        : item.creator
          ? item.creator.split(/[,;]+/)[0].trim()
          : null

    const queries = []
    if (cleanIsbn) {
      queries.push(`bib.isbn all "${cleanIsbn}"`)
    }
    if (item.title && primaryAuthor) {
      const cleanTitle = item.title.replace(/"/g, "").trim()
      const cleanAuthor = primaryAuthor.replace(/"/g, "").trim()
      if (cleanTitle && cleanAuthor) {
        queries.push(
          `(bib.author all "${cleanAuthor}") and (bib.title all "${cleanTitle}") and (bib.doctype all "a")`,
        )
      }
    }

    if (queries.length === 0) return null

    const parser = typeof DOMParser !== "undefined" ? new DOMParser() : null
    if (!parser) return null

    for (const query of queries) {
      try {
        const url = `${this.bnfApiBase}/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=unimarcxchange&maximumRecords=5&query=${encodeURIComponent(query)}`
        const res = await this.#throttledBnfFetch(url, signal)
        if (!res.ok) {
          if (isServerAccessErrorStatus(res.status)) {
            const err = new Error(`BnF API error (${res.status})`)
            err.status = res.status
            throw err
          }
          continue
        }

        const xmlText = await res.text()
        const xmlDoc = parser.parseFromString(xmlText, "text/xml")

        const numRecordsEl = xmlDoc.getElementsByTagNameNS(
          "*",
          "numberOfRecords",
        )[0]
        const count = parseInt(numRecordsEl?.textContent || "0", 10)
        if (count === 0) continue

        // Inspect each returned record until one provides a valid 330 summary
        const recordDataEls = Array.from(
          xmlDoc.getElementsByTagNameNS("*", "recordData"),
        )
        const recordNodes = recordDataEls.length > 0 ? recordDataEls : [xmlDoc]

        for (const recordNode of recordNodes) {
          const dataFields = recordNode.getElementsByTagNameNS("*", "datafield")

          // Extract description from UNIMARC field 330 (résumé ou extrait)
          const summaryParts = []
          for (const df of dataFields) {
            if (df.getAttribute("tag") === "330") {
              const subfields = df.getElementsByTagNameNS("*", "subfield")
              for (const sf of subfields) {
                if (sf.getAttribute("code") === "a") {
                  const text = cleanText(sf.textContent)
                  if (text) {
                    summaryParts.push(text)
                  }
                }
              }
            }
          }

          const summary = summaryParts.join("\n\n").trim()
          if (!summary || summary.length < 50) continue

          // Extract Ark identifier or permalink URL
          let bnfUrl = null
          const controlFields = recordNode.getElementsByTagNameNS(
            "*",
            "controlfield",
          )
          for (const cf of controlFields) {
            if (cf.getAttribute("tag") === "003") {
              const rawId = cf.textContent?.trim()
              if (rawId) {
                bnfUrl = rawId.startsWith("http:")
                  ? rawId.replace(/^http:/, "https:")
                  : rawId
              }
              break
            }
          }
          if (!bnfUrl) {
            const recordEl = recordNode.getElementsByTagNameNS("*", "record")[0]
            const recordId = recordEl?.getAttribute("id")
            if (recordId) {
              bnfUrl = `https://catalogue.bnf.fr/${recordId}`
            }
          }

          // Extract title for reference
          let recordTitle = null
          for (const df of dataFields) {
            if (df.getAttribute("tag") === "200") {
              const subfields = df.getElementsByTagNameNS("*", "subfield")
              for (const sf of subfields) {
                if (sf.getAttribute("code") === "a") {
                  recordTitle = cleanText(sf.textContent) || null
                  break
                }
              }
              break
            }
          }

          return {
            extract: summary,
            url: bnfUrl,
            title: recordTitle,
          }
        }
      } catch (err) {
        if (
          isAbortError(err) ||
          signal?.aborted ||
          isNetworkOrAccessError(err)
        ) {
          throw err
        }
        console.warn("BnF summary query failed:", err.message)
      }
    }

    return null
  }

  // Extended details for single book (including Wikipedia, BnF, and Open Library)
  async getItemDetails(item, { signal } = {}) {
    const detailed = { ...item }

    // Reset corrupted state where later sources overwrote a previous summary
    if (detailed.wikipediaUrl && (detailed.bnfUrl || detailed.openLibraryUrl)) {
      detailed.bnfUrl = null
      detailed.openLibraryUrl = null
      detailed.bnfChecked = false
    }

    if (detailed.bnfUrl && detailed.openLibraryUrl) {
      detailed.openLibraryUrl = null
    }

    // Clean up corrupted entity URI stored as ISBN
    if (
      detailed.isbn &&
      (detailed.isbn.startsWith("inv:") || detailed.isbn.startsWith("wd:"))
    ) {
      detailed.isbn = null
    }

    const isShort =
      !detailed.description ||
      detailed.description.length < this.minDescriptionLength

    // Complete if Wikipedia summary exists, BnF summary exists, or all checked
    if (
      detailed.hasDetails &&
      (detailed.wikipediaUrl ||
        detailed.bnfUrl ||
        (detailed.wikipediaChecked &&
          detailed.bnfChecked &&
          (!isShort || detailed.openLibraryUrl)))
    ) {
      return detailed
    }

    // Enrich cover image if missing
    if (!detailed.cover) {
      const imgRes = await this.getItemImage(detailed, { signal })
      if (imgRes?.cover) {
        detailed.cover = imgRes.cover
      }
    }

    let wikiNetworkError = null
    let bnfNetworkError = null

    // 1. Enrich description with Wikipedia summary
    if (!detailed.wikipediaUrl && !detailed.wikipediaChecked) {
      try {
        const wikiInfo = await this.#fetchWikipediaSummary(detailed, signal)
        if (wikiInfo) {
          if (wikiInfo.extract) {
            detailed.description = wikiInfo.extract
          }
          if (wikiInfo.url) {
            detailed.wikipediaUrl = wikiInfo.url
          }
          detailed.wikipediaTitle = wikiInfo.title || null
          detailed.wikipediaExact = wikiInfo.exact ?? true
          detailed.bnfUrl = null
          detailed.openLibraryUrl = null
        }
        detailed.wikipediaChecked = true
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        if (isNetworkOrAccessError(err)) {
          wikiNetworkError = err
        }
        console.warn("Failed to fetch Wikipedia summary:", err.message)
      }
    }

    // 2. Fall back to BnF if Wikipedia summary is absent, inexact, or short
    let isStillShort =
      !detailed.description ||
      detailed.description.length < this.minDescriptionLength
    if (
      (!detailed.wikipediaUrl || !detailed.wikipediaExact || isStillShort) &&
      !detailed.bnfUrl &&
      !detailed.bnfChecked
    ) {
      try {
        const bnfInfo = await this.#fetchBnfSummary(detailed, signal)
        if (bnfInfo) {
          if (bnfInfo.extract) {
            detailed.description = bnfInfo.extract
          }
          if (bnfInfo.url) {
            detailed.bnfUrl = bnfInfo.url
          }
          detailed.bnfTitle = bnfInfo.title || null
          detailed.wikipediaUrl = null
          detailed.openLibraryUrl = null
        }
        detailed.bnfChecked = true
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        if (isNetworkOrAccessError(err)) {
          bnfNetworkError = err
        }
        console.warn("Failed to fetch BnF summary:", err.message)
      }
    }

    // 3. Fall back to Open Library if Wikipedia and BnF summaries
    // were not found
    isStillShort =
      !detailed.description ||
      detailed.description.length < this.minDescriptionLength
    if (
      !detailed.wikipediaUrl &&
      !detailed.bnfUrl &&
      isStillShort &&
      !detailed.openLibraryUrl
    ) {
      try {
        const olInfo = await this.#fetchOpenLibrarySummary(
          detailed,
          signal,
          Boolean(bnfNetworkError),
        )
        if (olInfo) {
          if (olInfo.extract) {
            detailed.description = olInfo.extract
          }
          if (olInfo.url) {
            detailed.openLibraryUrl = olInfo.url
          }
        }
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        console.warn("Failed to fetch Open Library summary:", err.message)
      }
    }

    // Propagate server/network errors when enrichment could not complete so
    // callers do not cache incomplete items as permanently detailed.
    const networkFailure = bnfNetworkError || wikiNetworkError
    if (
      networkFailure &&
      !detailed.wikipediaUrl &&
      !detailed.bnfUrl &&
      !detailed.openLibraryUrl
    ) {
      throw networkFailure
    }

    // Fall back to subtitle if description remains empty
    if (!detailed.description && detailed.subtitle) {
      detailed.description = detailed.subtitle
    }

    detailed.hasDetails = true
    return detailed
  }

  // Cover image getter
  async getItemImage(item, { signal } = {}) {
    if (this.devMode) return null
    if (item.cover) return { cover: item.cover }
    const entityUri = item.entityUri || item.entity
    if (entityUri) {
      try {
        const res = await this.#request(
          `api/entities/by-uris?uris=${encodeURIComponent(entityUri)}&relatives=wdt:P629`,
          { signal },
        )
        const targetUri = res?.redirects?.[entityUri] || entityUri
        const entity =
          res?.entities?.[targetUri] || res?.entities?.[entityUri] || {}
        const rawWorkUri = entity.claims?.["wdt:P629"]?.[0]
        const workUri = rawWorkUri
          ? res?.redirects?.[rawWorkUri] || rawWorkUri
          : null
        const workEntity = workUri ? res?.entities?.[workUri] : null
        const imgHash =
          entity.claims?.["invp:P2"]?.[0] ||
          workEntity?.claims?.["invp:P2"]?.[0] ||
          null
        const rawCover =
          entity.image?.url ||
          workEntity?.image?.url ||
          (typeof entity.image === "string" ? entity.image : null) ||
          (typeof workEntity?.image === "string" ? workEntity.image : null) ||
          (imgHash ? `/img/entities/${imgHash}` : null) ||
          item.snapshot?.["entity:image"] ||
          null
        if (rawCover) {
          const cover = this.#formatCoverUrl(rawCover)
          return cover ? { cover } : null
        }
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          throw err
        }
        return null
      }
    }
    return null
  }

  // Sorted list of unique authors/creators
  getCreators(items = {}) {
    const set = new Set()
    for (const item of Object.values(items)) {
      if (Array.isArray(item.creators) && item.creators.length > 0) {
        for (const author of item.creators) {
          if (author) set.add(author)
        }
      } else if (item.creator) {
        item.creator
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((author) => set.add(author))
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }

  // Update item custom fields by updating private note in Inventaire
  async updateItem(item, changes) {
    const itemId = item.id || item._id
    const entityUri = item.entity || item.entityUri

    if (!itemId || !entityUri) {
      throw new Error(
        "Missing item ID or entity URI to update item on Inventaire",
      )
    }

    // Check or establish session before saving when online
    let skipRemotePrefetch = false
    if (isAppOnline()) {
      try {
        const loggedIn = await this.#login()

        if (!loggedIn) {
          throw new Error(
            t(
              "Authentication failed on {{provider}}. Please check your username and password.",
              {
                provider: this.getProviderInfo().name,
              },
            ),
          )
        }
      } catch (err) {
        const hasSwController =
          typeof navigator !== "undefined" &&
          Boolean(navigator.serviceWorker?.controller)
        if (isNetworkError(err) && hasSwController) {
          // Proceed to PUT so Workbox BackgroundSync can queue the mutation
          skipRemotePrefetch = true
        } else {
          throw err
        }
      }
    }

    let noteText = item.notes || ""
    if (!skipRemotePrefetch && isAppOnline()) {
      try {
        const res = await this.#request(
          `api/items/by-ids?ids=${encodeURIComponent(itemId)}`,
        )
        const remoteItems = res?.items
        const remoteItem = Array.isArray(remoteItems)
          ? remoteItems.find((it) => (it._id || it.id) === itemId) ||
            remoteItems[0]
          : remoteItems?.[itemId] || res?.item
        const remoteNotes =
          remoteItem?.notes ??
          remoteItem?.details ??
          remoteItem?.comment ??
          remoteItem?.description
        if (remoteNotes !== undefined && remoteNotes !== null) {
          noteText = remoteNotes || ""
        }
      } catch {
        // Non-critical: fallback to local cached notes
      }
    }

    const { rating, place, price, categories } = changes

    if (rating !== undefined) {
      noteText = updateTag(noteText, FIELD_RATING, rating > 0 ? rating : "")
    }
    if (place !== undefined) {
      noteText = updateTag(noteText, FIELD_PLACE, place)
    }
    if (price !== undefined) {
      noteText = updateTag(noteText, FIELD_PRICE, cleanPrice(price))
    }
    if (categories !== undefined) {
      const categoriesStr = Array.isArray(categories)
        ? categories.join(", ")
        : categories
      noteText = updateTag(noteText, FIELD_CATEGORIES, categoriesStr)
    }

    const payload = {
      id: itemId,
      entity: entityUri,
      notes: noteText,
    }

    try {
      await this.#request("api/items", {
        method: "PUT",
        body: JSON.stringify(payload),
      })
      this.#isLoggedIn = true
    } catch (err) {
      // If session expired (401/403), invalidate and re-authenticate once
      if (
        err.message &&
        (err.message.includes("401") || err.message.includes("403"))
      ) {
        this.#isLoggedIn = false
        if (typeof sessionStorage !== "undefined") {
          try {
            sessionStorage.removeItem("inventaire_session_user")
          } catch {
            // Non-critical
          }
        }
        if (this.#loginRateLimited) {
          throw new Error(
            t(
              "Too many login attempts on {{provider}}. Please wait a few minutes before retrying.",
              {
                provider: this.getProviderInfo().name,
              },
            ),
          )
        }
        const relogged = await this.#login(true)
        if (relogged) {
          await this.#request("api/items", {
            method: "PUT",
            body: JSON.stringify(payload),
          })
          this.#isLoggedIn = true
        } else {
          throw err
        }
      } else {
        throw err
      }
    }

    item.notes = noteText
    if (rating !== undefined) item.rating = rating
    if (place !== undefined) item.place = place
    if (price !== undefined) item.price = price
    if (categories !== undefined) {
      item.categories = Array.isArray(categories)
        ? categories.slice().sort((a, b) => a.localeCompare(b))
        : categories
    }

    return { notes: noteText }
  }

  // Normalize entity cover URL to use 300x300 thumbnail and local proxy
  #formatCoverUrl(rawCover) {
    if (!rawCover) return null
    // Inventaire entity images use 300x300 resized thumbnails
    const normalized = rawCover.replace(
      /\/img\/entities\/(?:300x300\/)?([^/?#]+)/i,
      "/img/entities/300x300/$1",
    )
    if (normalized.startsWith("/api/inventaire-image/")) {
      return normalized
    }
    if (normalized.startsWith("/")) {
      return `/api/inventaire-image${normalized}`
    }
    if (
      normalized.startsWith("https://inventaire.io/") ||
      normalized.startsWith("http://inventaire.io/")
    ) {
      return `/api/inventaire-image/${normalized.replace(/^https?:\/\/inventaire\.io\//, "")}`
    }
    return normalized
  }

  // Translate remote Inventaire image URLs to local proxy endpoint
  getImageProxyUrl(url) {
    return this.#formatCoverUrl(url) || url
  }

  getMaxRequestsPerMinute() {
    return 60
  }

  getDefaultSort() {
    return "added_desc"
  }

  // Return book cover aspect ratio multiplier (2:3 portrait format)
  getCoverAspectRatio() {
    return 1.5
  }

  // Inventaire and Wikidata provide localized titles, genres, and summaries
  supportsLocalizedContent() {
    return true
  }

  // Inventaire does not provide public community ratings
  getPublicRating() {
    return null
  }

  // Terminology mappings for books
  getTerminology() {
    return {
      creator: t("Author"),
      creators: t("Authors"),
      item: t("book"),
      items: t("books"),
      category: t("Genre"),
      categories: t("Genres"),
      searchPlaceholder: t("book, author..."),
      newCategoryPlaceholder: t("New genre..."),
      viewOnProvider: t("View book on {{provider}}"),
    }
  }

  // Return external URL for Inventaire entity page
  getItemExternalUrl(item) {
    if (!item) return null
    if (item.externalUrl) return item.externalUrl
    const entity = item.entity || item.entityUri
    return entity
      ? `https://inventaire.io/entity/${entity}`
      : "https://inventaire.io"
  }

  // Check if book description or metadata is already enriched
  isItemDetailed(item) {
    if (!item) return false
    const isShort =
      !item.description || item.description.length < this.minDescriptionLength
    return Boolean(
      item.hasDetails &&
      (item.wikipediaUrl ||
        item.bnfUrl ||
        (item.wikipediaChecked &&
          item.bnfChecked &&
          (!isShort || item.openLibraryUrl))),
    )
  }
}

export default InventairePlugin
