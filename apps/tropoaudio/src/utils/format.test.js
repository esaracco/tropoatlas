import { describe, it, expect } from "vitest"
import { formatMediaLabel, formatCardBadge } from "./format.js"

const frMap = {
  Vinyl: "Vinyle",
  Vinyls: "Vinyles",
  CD: "CD",
  CDs: "CDs",
  Cassette: "Cassette",
  Cassettes: "Cassettes",
}
const enMap = {
  Vinyls: "Vinyl",
}
const tFr = (key) => frMap[key] || key
const tEn = (key) => enMap[key] || key

describe("formatMediaLabel", () => {
  it("should format single and multiple vinyls in French and English", () => {
    expect(formatMediaLabel({ format: "Vinyl", formatQty: 1 }, tFr)).toBe(
      "Vinyle",
    )
    expect(formatMediaLabel({ format: "Vinyl", formatQty: 2 }, tFr)).toBe(
      "2 × Vinyles",
    )
    expect(formatMediaLabel({ format: "Vinyl", formatQty: 1 }, tEn)).toBe(
      "Vinyl",
    )
    expect(formatMediaLabel({ format: "Vinyl", formatQty: 2 }, tEn)).toBe(
      "2 × Vinyl",
    )
  })

  it("should format CDs, cassettes, and unknown formats", () => {
    expect(formatMediaLabel({ format: "CD", formatQty: 1 }, tFr)).toBe("CD")
    expect(formatMediaLabel({ format: "CD", formatQty: 2 }, tFr)).toBe(
      "2 × CDs",
    )
    expect(formatMediaLabel({ format: "Cassette", formatQty: 3 }, tFr)).toBe(
      "3 × Cassettes",
    )
    expect(formatMediaLabel({ format: "SACD", formatQty: 2 }, tFr)).toBe(
      "2 × SACD",
    )
    expect(formatMediaLabel({ format: "SACD", formatQty: 1 }, tFr)).toBe("SACD")
  })

  it("should handle missing format or missing formatQty safely", () => {
    expect(formatMediaLabel({ format: "Vinyl" }, tFr)).toBe("Vinyle")
    expect(formatMediaLabel({ format: "" }, tFr)).toBe("")
    expect(formatMediaLabel(null, tFr)).toBe("")
  })
})

describe("formatCardBadge", () => {
  it("should format badges in multi-format mode", () => {
    expect(formatCardBadge({ format: "Vinyl", formatQty: 1 }, true, tFr)).toBe(
      "Vinyle",
    )
    expect(formatCardBadge({ format: "Vinyl", formatQty: 2 }, true, tFr)).toBe(
      "2× Vinyles",
    )
    expect(formatCardBadge({ format: "CD", formatQty: 2 }, true, tFr)).toBe(
      "2× CDs",
    )
    expect(formatCardBadge({ format: "Vinyl", formatQty: 2 }, true, tEn)).toBe(
      "2× Vinyl",
    )
    expect(formatCardBadge({ format: "" }, true, tFr)).toBeNull()
  })

  it("should show quantity-only badge in single-format mode when qty > 1", () => {
    expect(
      formatCardBadge({ format: "Vinyl", formatQty: 1 }, false, tFr),
    ).toBeNull()
    expect(formatCardBadge({ format: "Vinyl" }, false, tFr)).toBeNull()
    expect(formatCardBadge({ format: "Vinyl", formatQty: 2 }, false, tFr)).toBe(
      "2×",
    )
    expect(formatCardBadge({ format: "CD", formatQty: 3 }, false, tFr)).toBe(
      "3×",
    )
  })
})
