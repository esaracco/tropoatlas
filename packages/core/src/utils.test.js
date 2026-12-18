import {
  cleanText,
  normalize,
  formatRating,
  cleanPrice,
  extractTag,
  updateTag,
  FIELD_PLACE,
  FIELD_PRICE,
  FIELD_RATING,
  FIELD_CATEGORIES,
  normalizeCategoryKey,
  buildCanonicalCategoryMap,
  alignCategories,
} from "./utils"
import { it, expect } from "vitest"

it("Strings normalization", () => {
  expect(normalize("Hubert Félix Thiéfaine")).toBe("ubert_felik_thiefene")
  expect(normalize("DIDIER")).toBe("didie")
  expect(normalize("Maddie Ashman")).toBe("madie_ashman")
  expect(normalize("Symphony No. 5")).toBe("simfoni_no_5")
  expect(normalize("Björk Guðmundsdóttir")).toBe("bjork_gumundsdotir")
  expect(normalize("L' entraide")).toBe("lentrede")
  expect(normalize("L’ entraide")).toBe("lentrede")
  expect(normalize("L'entraide")).toBe("lentrede")
  expect(normalize("L' Être et le Néant")).toBe("letre_et_le_nint")
  expect(normalize("L'Être et le Néant")).toBe("letre_et_le_nint")
})

it("cleanText cleans typographical glitches and spaces", () => {
  expect(cleanText("L' entraide")).toBe("L'entraide")
  expect(cleanText("L’ entraide")).toBe("L'entraide")
  expect(cleanText("L’entraide")).toBe("L'entraide")
  expect(cleanText("  Pierre   Kropotkine  ")).toBe("Pierre Kropotkine")
  expect(cleanText("D'   Alembert")).toBe("D'Alembert")
  expect(cleanText("O'   Connor")).toBe("O'Connor")
  expect(cleanText(null)).toBe(null)
  expect(cleanText(undefined)).toBe(undefined)
})

it("formatRating formats ratings without trailing zero decimals for whole numbers", () => {
  expect(formatRating(4)).toBe("4")
  expect(formatRating(4.0)).toBe("4")
  expect(formatRating(4.5)).toBe("4.5")
  expect(formatRating(4.56)).toBe("4.56")
  expect(formatRating(4.567)).toBe("4.57")
  expect(formatRating(8, 1)).toBe("8")
  expect(formatRating(8.0, 1)).toBe("8")
  expect(formatRating(8.4, 1)).toBe("8.4")
  expect(formatRating(null)).toBe("")
  expect(formatRating(undefined)).toBe("")
  expect(formatRating(NaN)).toBe("")
})

it("cleanPrice sanitizes prices with dots, commas, currency symbols, or raw numbers", () => {
  expect(cleanPrice("14,99")).toBe("14.99")
  expect(cleanPrice("14.99")).toBe("14.99")
  expect(cleanPrice("14,99 €")).toBe("14.99")
  expect(cleanPrice("€ 14.99")).toBe("14.99")
  expect(cleanPrice("  19,50  ")).toBe("19.50")
  expect(cleanPrice(15)).toBe("15")
  expect(cleanPrice("15")).toBe("15")
  expect(cleanPrice(15.99)).toBe("15.99")
  expect(cleanPrice(null)).toBe("")
  expect(cleanPrice(undefined)).toBe("")
  expect(cleanPrice("")).toBe("")
  expect(cleanPrice("invalid")).toBe("")
})

it("extractTag extracts tagged values from freeform text", () => {
  const text = "place: 42, price: 19.99 €, rating: 5, categories: Sci-Fi"
  expect(extractTag(text, "place")).toBe("42")
  expect(extractTag(text, "price")).toBe("19.99 €")
  expect(extractTag(text, "rating")).toBe("5")
  expect(extractTag(text, "categories")).toBe("Sci-Fi")
  expect(extractTag(text, "nonexistent")).toBeUndefined()
  expect(extractTag("", "place")).toBeUndefined()
  expect(extractTag(null, "place")).toBeUndefined()
  expect(extractTag(undefined, "place")).toBeUndefined()

  // Newline and semicolon delimited tags
  const multiline = "place: 10\nrating: 4; categories: Roman"
  expect(extractTag(multiline, "place")).toBe("10")
  expect(extractTag(multiline, "rating")).toBe("4")
  expect(extractTag(multiline, "categories")).toBe("Roman")
})

it("extractTag extracts values using multilingual and semantic aliases", () => {
  expect(extractTag("genre: Sci-Fi", FIELD_CATEGORIES)).toBe("Sci-Fi")
  expect(extractTag("genres: Roman, Essai", FIELD_CATEGORIES)).toBe(
    "Roman, Essai",
  )
  expect(extractTag("style: Rock", FIELD_CATEGORIES)).toBe("Rock")
  expect(extractTag("styles: Ambient", FIELD_CATEGORIES)).toBe("Ambient")
  expect(extractTag("cat: Jazz", FIELD_CATEGORIES)).toBe("Jazz")
  expect(extractTag("category: Electro", FIELD_CATEGORIES)).toBe("Electro")

  expect(extractTag("note: 4", FIELD_RATING)).toBe("4")
  expect(extractTag("notes: 5", FIELD_RATING)).toBe("5")
  expect(extractTag("rate: 3", FIELD_RATING)).toBe("3")
  expect(extractTag("rates: 2", FIELD_RATING)).toBe("2")

  expect(extractTag("emplacement: 42", FIELD_PLACE)).toBe("42")
  expect(extractTag("places: 15", FIELD_PLACE)).toBe("15")

  expect(extractTag("prix: 19.99 €", FIELD_PRICE)).toBe("19.99 €")
  expect(extractTag("prices: 12.50", FIELD_PRICE)).toBe("12.50")
})

it("updateTag updates, appends, and removes tagged values", () => {
  // Append to empty text
  expect(updateTag("", "place", "12")).toBe("place: 12")

  // Append to existing text without trailing comma
  expect(updateTag("Existing note", "place", "12")).toBe(
    "Existing note, place: 12",
  )

  // Append to existing text with trailing comma
  expect(updateTag("Existing note,", "place", "12")).toBe(
    "Existing note, place: 12",
  )

  // Update existing tag in place
  const text = "place: 10, price: 15 €, rating: 3"
  expect(updateTag(text, "place", "20")).toBe(
    "place: 20, price: 15 €, rating: 3",
  )
  expect(updateTag(text, "rating", "5")).toBe(
    "place: 10, price: 15 €, rating: 5",
  )

  // Remove existing tag when value is empty or null
  expect(updateTag(text, "rating", "")).toBe("place: 10, price: 15 €")
  expect(updateTag(text, "place", null)).toBe("price: 15 €, rating: 3")
  expect(updateTag(text, "price", undefined)).toBe("place: 10, rating: 3")
})

it("updateTag replaces existing aliases with canonical tag name", () => {
  const text = "genre: Roman, note: 3, emplacement: 10, prix: 15 €"

  expect(updateTag(text, FIELD_CATEGORIES, "Essai")).toBe(
    "categories: Essai, note: 3, emplacement: 10, prix: 15 €",
  )
  expect(updateTag(text, FIELD_RATING, "5")).toBe(
    "genre: Roman, rating: 5, emplacement: 10, prix: 15 €",
  )
  expect(updateTag(text, FIELD_PLACE, "25")).toBe(
    "genre: Roman, note: 3, place: 25, prix: 15 €",
  )
  expect(updateTag(text, FIELD_PRICE, "20 €")).toBe(
    "genre: Roman, note: 3, emplacement: 10, price: 20 €",
  )

  // Remove tag when it was written with an alias
  expect(updateTag(text, FIELD_RATING, "")).toBe(
    "genre: Roman, emplacement: 10, prix: 15 €",
  )
})

it("normalizeCategoryKey ignores case, diacritics, and extra spaces", () => {
  expect(normalizeCategoryKey("Variété française")).toBe("variete francaise")
  expect(normalizeCategoryKey("Variété Française")).toBe("variete francaise")
  expect(normalizeCategoryKey("  variete  francaise ")).toBe(
    "variete francaise",
  )
  expect(normalizeCategoryKey("R&B")).toBe("r&b")
  expect(normalizeCategoryKey("Chœur")).toBe("choeur")
  expect(normalizeCategoryKey("")).toBe("")
  expect(normalizeCategoryKey(null)).toBe("")
})

it("buildCanonicalCategoryMap picks majority label and smart tie-breakers", () => {
  const items = {
    1: { categories: ["Variété française", "R&B", "Sci-Fi"] },
    2: { categories: ["Variété française", "Variete francaise"] },
    3: { categories: ["Variété Française", "Électro"] },
    4: { categories: ["Electro", "Post-Punk"] },
    5: { categories: ["Post-punk", "bande dessinée"] },
    6: { categories: ["Bande dessinée"] },
  }

  const map = buildCanonicalCategoryMap(items)

  // Majority wins (2 vs 1 vs 1)
  expect(map.get("variete francaise")).toBe("Variété française")
  // Accented variant wins on tie (1 vs 1)
  expect(map.get("electro")).toBe("Électro")
  // Fewer uppercase wins on tie when both start with uppercase (1 vs 1)
  expect(map.get("post-punk")).toBe("Post-punk")
  // Capitalized variant wins over all-lowercase on tie (1 vs 1)
  expect(map.get("bande dessinee")).toBe("Bande dessinée")
  // Acronyms and single-variant labels keep their exact casing
  expect(map.get("r&b")).toBe("R&B")
  expect(map.get("sci-fi")).toBe("Sci-Fi")
})

it("alignCategories maps raw categories to canonical labels and deduplicates", () => {
  const canonicalMap = new Map([
    ["variete francaise", "Variété française"],
    ["electro", "Électro"],
  ])

  expect(
    alignCategories(
      ["Variété Française", "Variete francaise", "Electro", "R&B"],
      canonicalMap,
    ),
  ).toEqual(["Électro", "R&B", "Variété française"])
  expect(alignCategories([], canonicalMap)).toEqual([])
  expect(alignCategories(null, canonicalMap)).toEqual([])
})
