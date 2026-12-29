// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  InventairePlugin,
  isBiography,
  isTitleMatch,
  extractWikiSummary,
} from "./index.js"

describe("InventairePlugin - metadata and default sorting", () => {
  const plugin = new InventairePlugin()

  it("should return correct provider info", () => {
    const info = plugin.getProviderInfo()
    expect(info.name).toBe("Inventaire")
    expect(info.url).toBe("https://inventaire.io")
    expect(info.multipleFormats).toBe(false)
  })

  it("should return default sort order added_desc", () => {
    expect(plugin.getDefaultSort()).toBe("added_desc")
  })

  it("should return preserved storage keys", () => {
    expect(plugin.getPreservedKeys()).toEqual([
      "syncedInventory",
      "customFieldsInfo",
    ])
  })

  it("should return max 60 requests per minute", () => {
    expect(plugin.getMaxRequestsPerMinute()).toBe(60)
  })

  it("should configure userAgent from options", () => {
    expect(plugin.userAgent).toBeNull()
    const custom = new InventairePlugin({ userAgent: "MyApp/1.0.0" })
    expect(custom.userAgent).toBe("MyApp/1.0.0")
  })
})

describe("InventairePlugin - categories and creators extraction", () => {
  const plugin = new InventairePlugin()

  it("should extract unique sorted categories from items map", () => {
    const items = {
      1: { categories: ["Essai", "Philosophie"] },
      2: { categories: ["Histoire", "Essai"] },
      3: { categories: ["Roman"] },
    }
    expect(plugin.getCategories(items)).toEqual([
      "Essai",
      "Histoire",
      "Philosophie",
      "Roman",
    ])
  })

  it("should extract unique sorted creators from items map", () => {
    const items = {
      1: { creator: "Pierre Kropotkine" },
      2: { creator: "Jean-Paul Sartre" },
      3: { creator: "Pierre Kropotkine" },
    }
    expect(plugin.getCreators(items)).toEqual([
      "Jean-Paul Sartre",
      "Pierre Kropotkine",
    ])
  })

  it("should split multiple creators into unique individual authors", () => {
    const items = {
      1: {
        creator: "Félix Guattari, Gilles Deleuze",
        creators: ["Félix Guattari", "Gilles Deleuze"],
      },
      2: {
        creator: "Gilles Deleuze, Félix Guattari",
        creators: ["Gilles Deleuze", "Félix Guattari"],
      },
      3: {
        creator: "Pierre Kropotkine",
      },
      4: {
        creator: "Alan Sokal, Jean Bricmont",
      },
    }
    expect(plugin.getCreators(items)).toEqual([
      "Alan Sokal",
      "Félix Guattari",
      "Gilles Deleuze",
      "Jean Bricmont",
      "Pierre Kropotkine",
    ])
  })
})

describe("InventairePlugin - image proxying", () => {
  const plugin = new InventairePlugin()

  it("should rewrite remote Inventaire image URLs to local proxy endpoint with 300x300 thumbnail", () => {
    expect(
      plugin.getImageProxyUrl("https://inventaire.io/img/entities/hash123"),
    ).toBe("/api/inventaire-image/img/entities/300x300/hash123")
    expect(
      plugin.getImageProxyUrl(
        "https://inventaire.io/img/entities/300x300/hash123",
      ),
    ).toBe("/api/inventaire-image/img/entities/300x300/hash123")
  })

  it("should return already proxied or external URLs unchanged", () => {
    expect(
      plugin.getImageProxyUrl(
        "/api/inventaire-image/img/entities/300x300/hash123",
      ),
    ).toBe("/api/inventaire-image/img/entities/300x300/hash123")
    expect(plugin.getImageProxyUrl("https://example.com/cover.jpg")).toBe(
      "https://example.com/cover.jpg",
    )
  })
})

describe("InventairePlugin - Wikipedia validation helpers", () => {
  it("should identify biographical Wikipedia summaries", () => {
    // Biographical description
    expect(
      isBiography({
        description: "philosophe canadien",
        extract: "Peter Hallward est un philosophe politique socialiste...",
      }),
    ).toBe(true)

    // Biographical opening sentence without explicit description
    expect(
      isBiography({
        description: "",
        extract:
          "Peter Hallward est un philosophe politique socialiste canadien...",
      }),
    ).toBe(true)

    // English biography
    expect(
      isBiography({
        description: "Canadian philosopher",
        extract: "Peter Hallward is a Canadian political philosopher...",
      }),
    ).toBe(true)
  })

  it("should distinguish creative works from biographies", () => {
    // Book with description
    expect(
      isBiography({
        description: "livre d'Alain Badiou",
        extract: "L'Être et l'Événement est un livre du philosophe français...",
      }),
    ).toBe(false)

    // Philosophical essay
    expect(
      isBiography({
        description: "essai philosophique",
        extract: "Deleuze est un essai...",
      }),
    ).toBe(false)

    // English novel
    expect(
      isBiography({
        description: "novel by George Orwell",
        extract: "Nineteen Eighty-Four is a dystopian novel...",
      }),
    ).toBe(false)

    // Unrelated concept (not a person, not a work)
    expect(
      isBiography({
        description: "concept philosophique",
        extract: "L'univocité de l'être est un concept philosophique...",
      }),
    ).toBe(false)

    // Null or empty payload
    expect(isBiography(null)).toBe(false)
    expect(isBiography({})).toBe(false)
  })

  it("should match exact titles, subtitles, and prefixes", () => {
    // Exact identical title
    expect(
      isTitleMatch("Différence et répétition", "Différence et répétition"),
    ).toBe(true)

    // Disambiguation suffix on Wikipedia
    expect(
      isTitleMatch(
        "Différence et répétition (livre)",
        "Différence et répétition",
      ),
    ).toBe(true)

    // Book title prefix (e.g. edition catalog includes years)
    expect(isTitleMatch("Pourparlers", "Pourparlers 1972-1990")).toBe(true)

    // Wikipedia title prefix
    expect(isTitleMatch("Pourparlers 1972-1990", "Pourparlers")).toBe(true)

    // Subtitle match
    expect(
      isTitleMatch("La clameur de l'Être", "Deleuze", "La clameur de l'Être"),
    ).toBe(true)

    // Combined title and subtitle match
    expect(
      isTitleMatch(
        "Deleuze : La clameur de l'Être",
        "Deleuze",
        "La clameur de l'Être",
      ),
    ).toBe(true)
  })

  it("should reject unrelated article titles as exact matches", () => {
    // Related concept article instead of book summary
    expect(isTitleMatch("Société de contrôle", "Pourparlers 1972-1990")).toBe(
      false,
    )

    // Biographer name
    expect(isTitleMatch("Peter Hallward", "Deleuze")).toBe(false)

    // Missing inputs
    expect(isTitleMatch(null, "Pourparlers")).toBe(false)
    expect(isTitleMatch("Pourparlers", null)).toBe(false)
  })
})

describe("InventairePlugin - Wikipedia article plot extraction", () => {
  it("should extract both lead and plot summary when both exist", () => {
    const raw = `Dune est un roman de science-fiction de Frank Herbert.

== Résumé ==
L'histoire débute sur la planète Caladan avec Paul Atréides.

=== Première partie ===
Paul part pour Arrakis.

== Personnages ==
Paul Atréides est l'héritier du duc.`

    const result = extractWikiSummary(raw)
    expect(result).toBe(
      "Dune est un roman de science-fiction de Frank Herbert.\n\n" +
        "L'histoire débute sur la planète Caladan avec Paul Atréides.\n\n" +
        "Première partie :\n" +
        "Paul part pour Arrakis.",
    )
  })

  it("should handle English plot summary headers", () => {
    const raw = `1984 is a dystopian novel by George Orwell.

== Plot summary ==
Winston Smith is a member of the Outer Party in Oceania.

== Themes ==
Totalitarianism and surveillance.`

    const result = extractWikiSummary(raw)
    expect(result).toBe(
      "1984 is a dystopian novel by George Orwell.\n\n" +
        "Winston Smith is a member of the Outer Party in Oceania.",
    )
  })

  it("should fall back to lead section when no plot section is found", () => {
    const raw = `Différence et répétition est la thèse principale de Gilles Deleuze.

== Structure de l'ouvrage ==
L'ouvrage se compose d'une introduction et de cinq chapitres.

== Bibliographie ==
Sources diverses.`

    const result = extractWikiSummary(raw)
    expect(result).toBe(
      "Différence et répétition est la thèse principale de Gilles Deleuze.",
    )
  })

  it("should return full text when no section headings are present", () => {
    const raw = "Court extrait décrivant le livre sans aucune section."
    expect(extractWikiSummary(raw)).toBe(raw)
  })

  it("should return null for empty or null inputs", () => {
    expect(extractWikiSummary(null)).toBeNull()
    expect(extractWikiSummary("")).toBeNull()
    expect(extractWikiSummary("   ")).toBeNull()
  })
})

describe("InventairePlugin - item details sanitization", () => {
  const plugin = new InventairePlugin()

  it("should sanitize corrupted entity URIs in item.isbn", async () => {
    const item = {
      id: "1",
      hasDetails: true,
      wikipediaUrl: "https://fr.wikipedia.org/wiki/Test",
      isbn: "inv:6e59f968a1cd00dbedeb1964de9511d4",
    }
    const result = await plugin.getItemDetails(item)
    expect(result.isbn).toBe(null)
  })

  it("should preserve valid ISBNs in item.isbn", async () => {
    const item = {
      id: "1",
      hasDetails: true,
      wikipediaUrl: "https://fr.wikipedia.org/wiki/Test",
      isbn: "978-2-08-070090-2",
    }
    const result = await plugin.getItemDetails(item)
    expect(result.isbn).toBe("978-2-08-070090-2")
  })

  it("should recognize enrichment from source URLs without legacy boolean flags", () => {
    expect(
      plugin.isItemDetailed({
        hasDetails: true,
        wikipediaUrl: "https://fr.wikipedia.org/wiki/Test",
      }),
    ).toBe(true)

    expect(
      plugin.isItemDetailed({
        hasDetails: true,
        bnfUrl: "https://catalogue.bnf.fr/ark:/12148/cb12345678",
      }),
    ).toBe(true)

    expect(
      plugin.isItemDetailed({
        hasDetails: true,
        wikipediaChecked: true,
        bnfChecked: true,
        openLibraryUrl: "https://openlibrary.org/works/OL123W",
      }),
    ).toBe(true)
  })
})

describe("InventairePlugin - BnF multi-record summary lookup", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("should scan up to 5 BnF records and pick the first one with field 330", async () => {
    const plugin = new InventairePlugin()
    const summaryText =
      "Un essai détaillé explorant les coulisses de la création mathématique et son apprentissage."
    const bnfXml = `<?xml version="1.0" encoding="UTF-8"?>
<srw:searchRetrieveResponse xmlns:srw="http://www.loc.gov/zing/srw/" xmlns:mxc="info:lc/xmlns/marcxchange-v2">
  <srw:numberOfRecords>2</srw:numberOfRecords>
  <srw:records>
    <srw:record>
      <srw:recordData>
        <mxc:record id="ark:/12148/cb40000001a">
          <mxc:controlfield tag="003">http://catalogue.bnf.fr/ark:/12148/cb40000001a</mxc:controlfield>
          <mxc:datafield tag="200"><mxc:subfield code="a">Première édition sans résumé</mxc:subfield></mxc:datafield>
        </mxc:record>
      </srw:recordData>
    </srw:record>
    <srw:record>
      <srw:recordData>
        <mxc:record id="ark:/12148/cb44496975d">
          <mxc:controlfield tag="003">http://catalogue.bnf.fr/ark:/12148/cb44496975d</mxc:controlfield>
          <mxc:datafield tag="200"><mxc:subfield code="a">De l'autre côté du tableau noir</mxc:subfield></mxc:datafield>
          <mxc:datafield tag="330"><mxc:subfield code="a">${summaryText}</mxc:subfield></mxc:datafield>
        </mxc:record>
      </srw:recordData>
    </srw:record>
  </srw:records>
</srw:searchRetrieveResponse>`

    const fetchedUrls = []
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlStr = String(url)
      fetchedUrls.push(urlStr)
      if (urlStr.includes("/api/bnf/api/SRU")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: () => Promise.resolve(bnfXml),
        })
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        json: () => Promise.resolve({}),
      })
    })

    const result = await plugin.getItemDetails({
      id: "1",
      title: "De l'autre côté du tableau noir",
      creator: "Hugo Duminil-Copin",
      creators: ["Hugo Duminil-Copin"],
      cover: "/api/inventaire-image/img/entities/300x300/abc",
      wikipediaChecked: true,
    })

    expect(result.description).toBe(summaryText)
    expect(result.bnfUrl).toBe(
      "https://catalogue.bnf.fr/ark:/12148/cb44496975d",
    )
    expect(result.bnfTitle).toBe("De l'autre côté du tableau noir")
    expect(fetchedUrls.some((u) => u.includes("maximumRecords=5"))).toBe(true)
  })
})

describe("InventairePlugin - differential synchronization", () => {
  let plugin

  beforeEach(() => {
    plugin = new InventairePlugin({
      user: "testuser",
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("should preserve existing cached items and remove deleted items", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlStr = String(url)
      if (urlStr.includes("api/users/by-usernames")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ users: { testuser: { _id: "u1" } } }),
        })
      }
      if (urlStr.includes("api/items/by-users")) {
        // Remote inventory contains item1 and item3 (item2 was deleted)
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [
                { _id: "item1", entity: "inv:e1" },
                { _id: "item3", entity: "inv:e3" },
              ],
            }),
        })
      }
      if (urlStr.includes("api/shelves/by-owners")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ shelves: [] }),
        })
      }
      if (urlStr.includes("api/entities/by-uris")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              entities: {
                "inv:e3": {
                  labels: { en: "Book 3" },
                  claims: {},
                },
              },
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const existingItems = {
      item1: {
        id: "item1",
        title: "Book 1 (Enriched)",
        description: "Enriched Wikipedia description",
        hasDetails: true,
        wikipediaUrl: "https://fr.wikipedia.org/wiki/Book_1",
      },
      item2: {
        id: "item2",
        title: "Deleted Book",
      },
    }

    const collection = await plugin.getCollection(null, {
      forceRefresh: false,
      existingItems,
    })

    // item1 must be preserved with its enriched details
    expect(collection.item1).toEqual(
      expect.objectContaining(existingItems.item1),
    )
    expect(collection.item1.description).toBe("Enriched Wikipedia description")
    expect(collection.item1.hasDetails).toBe(true)

    // item2 was removed remotely and must not be in collection
    expect(collection.item2).toBeUndefined()

    // item3 was newly added and resolved
    expect(collection.item3).toBeDefined()
    expect(collection.item3.title).toBe("Book 3")
  })

  it("should return early when all items are already cached", async () => {
    let entitiesCalled = false
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlStr = String(url)
      if (urlStr.includes("api/users/by-usernames")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ users: { testuser: { _id: "u1" } } }),
        })
      }
      if (urlStr.includes("api/items/by-users")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [{ _id: "item1", entity: "inv:e1" }],
            }),
        })
      }
      if (urlStr.includes("api/entities/by-uris")) {
        entitiesCalled = true
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const existingItems = {
      item1: {
        id: "item1",
        title: "Book 1",
        description: "Cached Description",
        hasDetails: true,
      },
    }

    const collection = await plugin.getCollection(null, {
      forceRefresh: false,
      existingItems,
    })

    expect(collection.item1).toEqual(
      expect.objectContaining(existingItems.item1),
    )
    expect(entitiesCalled).toBe(false)
  })
})

describe("InventairePlugin - custom tags and price sanitization", () => {
  it("should extract and sanitize numeric price from private notes", async () => {
    const plugin = new InventairePlugin({ user: "testuser" })

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlStr = String(url)
      if (urlStr.includes("api/users/by-usernames")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ users: { testuser: { _id: "u1" } } }),
        })
      }
      if (urlStr.includes("api/items/by-users")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [
                {
                  _id: "item1",
                  entity: "inv:e1",
                  notes:
                    "place: 12, price: 14,50 €, rating: 4, categories: Roman",
                },
              ],
            }),
        })
      }
      if (urlStr.includes("api/entities/by-uris")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              entities: {
                "inv:e1": {
                  labels: { en: "Test Book" },
                  claims: {},
                },
              },
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const collection = await plugin.getCollection()
    expect(collection.item1.externalUrl).toBe(
      "https://inventaire.io/entity/inv:e1",
    )
    expect(collection.item1.price).toBe("14.50")
    expect(collection.item1.place).toBe("12")
    expect(collection.item1.rating).toBe(4)
    expect(collection.item1.categories).toEqual(["Roman"])
  })

  it("should return external URL for inventaire entities", () => {
    const plugin = new InventairePlugin()
    expect(plugin.getItemExternalUrl({ entity: "wd:Q12345" })).toBe(
      "https://inventaire.io/entity/wd:Q12345",
    )
    expect(plugin.getItemExternalUrl({ entityUri: "isbn:9780140449136" })).toBe(
      "https://inventaire.io/entity/isbn:9780140449136",
    )
    expect(
      plugin.getItemExternalUrl({
        externalUrl: "https://inventaire.io/entity/custom",
      }),
    ).toBe("https://inventaire.io/entity/custom")
    expect(plugin.getItemExternalUrl({})).toBe("https://inventaire.io")
    expect(plugin.getItemExternalUrl(null)).toBeNull()
  })
})

describe("InventairePlugin - updateItem", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear()
    }
  })

  it("should merge changes with fresh remote notes on PUT payload", async () => {
    const plugin = new InventairePlugin({
      user: "testuser",
      password: "password123",
    })
    let capturedBody = null

    vi.spyOn(globalThis, "fetch").mockImplementation((url, options) => {
      const urlStr = String(url)
      if (options?.method === "PUT" && urlStr.includes("api/items")) {
        capturedBody = JSON.parse(options.body)
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true }),
        })
      }
      if (urlStr.includes("api/auth/login") || urlStr.includes("api/user")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ user: { username: "testuser" } }),
        })
      }
      if (urlStr.includes("api/items/by-ids")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [
                {
                  _id: "item1",
                  notes: "customTag: value, place: 5",
                },
              ],
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const item = {
      id: "item1",
      entity: "inv:e1",
      notes: "",
    }
    await plugin.updateItem(item, {
      rating: 5,
      place: "42",
      price: "19.99",
      categories: ["Philosophie", "Histoire"],
    })

    expect(capturedBody).toEqual({
      id: "item1",
      entity: "inv:e1",
      notes:
        "customTag: value, place: 42, rating: 5, price: 19.99, categories: Philosophie, Histoire",
    })
  })

  it("should fall back to local cached notes when remote fetch fails", async () => {
    const plugin = new InventairePlugin({
      user: "testuser",
      password: "password123",
    })
    let capturedBody = null

    vi.spyOn(globalThis, "fetch").mockImplementation((url, options) => {
      const urlStr = String(url)
      if (options?.method === "PUT" && urlStr.includes("api/items")) {
        capturedBody = JSON.parse(options.body)
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true }),
        })
      }
      if (urlStr.includes("api/auth/login") || urlStr.includes("api/user")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ user: { username: "testuser" } }),
        })
      }
      if (urlStr.includes("api/items/by-ids")) {
        return Promise.resolve({
          ok: false,
          status: 500,
          text: () => Promise.resolve("Server error"),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    const item = {
      id: "item1",
      entity: "inv:e1",
      notes: "place: 10, price: 5",
    }
    await plugin.updateItem(item, { rating: 4, place: "15" })

    expect(capturedBody).toEqual({
      id: "item1",
      entity: "inv:e1",
      notes: "place: 15, price: 5, rating: 4",
    })
  })
})
