// Deterministic PRNG for stable shelf item silhouettes across renders
const createSeededRandom = (seed) => {
  let state = (seed * 2654435761) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VINYL_PALETTE = [
  "#2a2d34",
  "#3d3a36",
  "#5c4a3e",
  "#7b3b3b",
  "#34495e",
  "#8c6d46",
  "#475b4d",
  "#6e5568",
  "#96897b",
  "#263238",
  "#a39582",
  "#4e3830",
]

const DVD_PALETTE = [
  "#1e2430",
  "#1c3f73",
  "#2a313d",
  "#1f4d8f",
  "#492a32",
  "#383f4c",
  "#222831",
  "#636d7c",
  "#2e3b4e",
  "#8a8f98",
  "#1b3358",
  "#3a2f3d",
]

const BOOK_PALETTE = [
  "#5d3a2e",
  "#2f4f4f",
  "#7a4b2a",
  "#3c4f65",
  "#6b2d3c",
  "#5a6646",
  "#8c6a3e",
  "#4b3b5a",
  "#9c8b70",
  "#35524a",
  "#78533b",
  "#474e5d",
]

// Generate deterministic silhouettes for one shelf tier by media type
export const generateShelfItems = ({
  mediaType = "vinyl",
  shelfIndex = 0,
  innerWidth,
  cavityHeight,
}) => {
  const rand = createSeededRandom((shelfIndex + 1) * 97 + mediaType.length * 13)
  const items = []
  let cursor = 3
  const maxX = innerWidth - 3

  if (mediaType === "vinyl") {
    while (cursor < maxX - 3) {
      const isGatefold = rand() > 0.87
      const width = isGatefold ? 5.2 + rand() * 1.4 : 2.7 + rand() * 1.3
      if (cursor + width > maxX) break

      const heightRatio = 0.88 + rand() * 0.05
      const height = cavityHeight * heightRatio
      const color = VINYL_PALETTE[Math.floor(rand() * VINYL_PALETTE.length)]

      items.push({
        kind: "vinyl",
        x: cursor,
        width,
        height,
        color,
        isGatefold,
        hasSpineMark: rand() > 0.45,
      })

      cursor += width + 0.55
    }
    return items
  }

  if (mediaType === "dvd") {
    while (cursor < maxX - 6) {
      const isBoxSet = rand() > 0.92
      const isBluray = !isBoxSet && rand() > 0.62
      const width = isBoxSet
        ? 12 + rand() * 3.5
        : isBluray
          ? 6.2 + rand() * 1.2
          : 7.4 + rand() * 1.6
      if (cursor + width > maxX) break

      const heightRatio = isBluray ? 0.72 + rand() * 0.03 : 0.79 + rand() * 0.03
      const height = cavityHeight * heightRatio
      const color = isBluray
        ? rand() > 0.35
          ? "#1d4e89"
          : "#235aa6"
        : DVD_PALETTE[Math.floor(rand() * DVD_PALETTE.length)]

      items.push({
        kind: "dvd",
        x: cursor,
        width,
        height,
        color,
        isBluray,
        isBoxSet,
        topBandColor: isBluray ? "#3b82f6" : "rgba(255, 255, 255, 0.22)",
        labelOffset: 0.26 + rand() * 0.22,
        labelLength: 0.26 + rand() * 0.24,
      })

      cursor += width + 0.85
    }
    return items
  }

  // Book silhouettes with varied heights, widths and occasional leaning book
  let leanedCount = 0
  while (cursor < maxX - 8) {
    const isHardcover = rand() > 0.55
    const width = isHardcover ? 10 + rand() * 8 : 6.8 + rand() * 5.2
    const heightRatio = isHardcover ? 0.74 + rand() * 0.18 : 0.58 + rand() * 0.2
    const height = cavityHeight * heightRatio
    const color = BOOK_PALETTE[Math.floor(rand() * BOOK_PALETTE.length)]

    // Add a subtle leaning book near a small gap once per shelf
    const shouldLean =
      leanedCount < 1 &&
      cursor > innerWidth * 0.35 &&
      cursor < innerWidth * 0.82 &&
      rand() > 0.9 &&
      cursor + width + 18 < maxX

    if (shouldLean) {
      leanedCount += 1
      items.push({
        kind: "book",
        x: cursor + 5,
        width,
        height,
        color,
        isHardcover,
        hasBands: isHardcover && rand() > 0.4,
        tiltDeg: -10,
      })
      cursor += width + 16
      continue
    }

    if (cursor + width > maxX) break

    items.push({
      kind: "book",
      x: cursor,
      width,
      height,
      color,
      isHardcover,
      hasBands: isHardcover && rand() > 0.35,
      tiltDeg: 0,
    })

    cursor += width + 0.75
  }

  return items
}
