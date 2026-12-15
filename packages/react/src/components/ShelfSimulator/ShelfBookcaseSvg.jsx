import React, { useMemo, useId } from "react"
import { useTranslation } from "react-i18next"
import { generateShelfItems } from "./shelfMedia"

// Physical strip-first geometry (1 SVG unit = 1 mm)
// WS2812B 5050: 5x5mm housing, 3mm round diode, 10mm PCB strip
const DEFAULT_LEDS_PER_METER = 144
const LED_PACKAGE_MM = 5
const LED_PACKAGE_RX = 0.7
const LED_EMITTER_RATIO = 3 / 5
const STRIP_H = 10

// Cabinet structure derived around the LED strips (mm)
const CABINET_X = 56
const CABINET_RIGHT_PAD = 18
const SIDE_WALL = 18
const INNER_X = CABINET_X + SIDE_WALL
const TOP_BOARD_H = 18
const BOARD_H = 18
const DIVIDER_W = 15
const BOTTOM_PAD = 12

// Real-world shelf cavity heights per media type (mm)
const CAVITY_HEIGHT_MM = {
  vinyl: 335,
  dvd: 215,
  book: 250,
}

const getCavityHeight = (mediaType) =>
  CAVITY_HEIGHT_MM[mediaType] || CAVITY_HEIGHT_MM.vinyl

// Compute cabinet viewBox dimensions from strip counts, density, and media
const getCabinetGeometry = (
  shelves,
  ledsPerShelf,
  mediaType = "vinyl",
  ledsPerMeter = DEFAULT_LEDS_PER_METER,
) => {
  const ledPitch = 1000 / ledsPerMeter
  const cavityH = getCavityHeight(mediaType)
  const shelfStep = cavityH + BOARD_H
  const innerW = ledsPerShelf * ledPitch
  const cabinetW = innerW + SIDE_WALL * 2
  const viewWidth = CABINET_X + cabinetW + CABINET_RIGHT_PAD
  const totalHeight = TOP_BOARD_H + shelves * shelfStep + BOTTOM_PAD
  return {
    ledPitch,
    cavityH,
    shelfStep,
    innerW,
    cabinetW,
    viewWidth,
    totalHeight,
  }
}

// Compute natural aspect ratio (width / height) of the bookcase SVG
export const getBookcaseAspectRatio = (
  shelves,
  ledsPerShelf,
  mediaType = "vinyl",
  ledsPerMeter = DEFAULT_LEDS_PER_METER,
) => {
  const { viewWidth, totalHeight } = getCabinetGeometry(
    shelves,
    ledsPerShelf,
    mediaType,
    ledsPerMeter,
  )
  return viewWidth / totalHeight
}

// Compute percentage anchor coordinates for a LED inside the SVG viewBox
export const getLedAnchor = ({
  shelfIndex,
  ledIndex,
  shelves,
  ledsPerShelf,
  mediaType = "vinyl",
  ledsPerMeter = DEFAULT_LEDS_PER_METER,
}) => {
  const { ledPitch, cavityH, shelfStep, viewWidth, totalHeight } =
    getCabinetGeometry(shelves, ledsPerShelf, mediaType, ledsPerMeter)
  const x = INNER_X + (ledIndex + 0.5) * ledPitch
  const y = TOP_BOARD_H + shelfIndex * shelfStep + cavityH + BOARD_H / 2
  return {
    xPct: (x / viewWidth) * 100,
    yPct: (y / totalHeight) * 100,
  }
}

// Blend an RGB color toward white for a soft uniform LED core highlight
const getCoreHighlightRgb = (r, g, b, mix = 0.52) => {
  const mr = Math.round(r + (255 - r) * mix)
  const mg = Math.round(g + (255 - g) * mix)
  const mb = Math.round(b + (255 - b) * mix)
  return `rgb(${mr}, ${mg}, ${mb})`
}

// Normalize LED color for screen visibility while preserving hue
export const getScreenLedColors = (r, g, b) => {
  const maxChannel = Math.max(r, g, b, 1)
  const scale = 255 / maxChannel
  const nr = Math.min(255, Math.round(r * scale))
  const ng = Math.min(255, Math.round(g * scale))
  const nb = Math.min(255, Math.round(b * scale))

  // Lift low-luminance hues (especially blue) so they pop on dark shelves
  const lum = (0.2126 * nr + 0.7152 * ng + 0.0722 * nb) / 255
  const lift = Math.max(0, (0.32 - lum) / 0.32)
  const liftMix = lift * 0.34
  const isBlueDominant = nb > nr && nb > ng
  const sr = Math.round(
    nr + (255 - nr) * (isBlueDominant ? liftMix * 0.65 : liftMix),
  )
  const sg = Math.round(
    ng + (255 - ng) * (isBlueDominant ? liftMix * 1.25 : liftMix),
  )
  const sb = Math.round(nb + (255 - nb) * liftMix)

  return {
    rgb: `rgb(${sr}, ${sg}, ${sb})`,
    coreHighlightRgb: getCoreHighlightRgb(sr, sg, sb),
    lift,
  }
}

// Map physical LED intensity to screen-friendly brightness preserving hierarchy
const getScreenOpacity = (intensity) => {
  const clamped = Math.min(1, Math.max(0, Number(intensity ?? 1)))
  return 0.42 + 0.58 * Math.pow(clamped, 0.55)
}

// Group active LEDs by shelf, draw priority, and compositing batch
const buildShelfBatches = (leds) => {
  const batches = []
  const byKey = new Map()

  for (const led of leds) {
    const key = `${led.layer || ""}|${led.r},${led.g},${led.b}|${led.intensity}|${led.blink ? 1 : 0}`
    let batch = byKey.get(key)
    if (!batch) {
      const opacity = getScreenOpacity(led.intensity)
      const { rgb, coreHighlightRgb, lift } = getScreenLedColors(
        led.r,
        led.g,
        led.b,
      )
      batch = {
        key,
        rgb,
        coreHighlightRgb,
        opacity,
        washOpacity: Math.min(1, opacity * (0.2 + lift * 0.1)),
        haloOpacity: Math.min(1, opacity * (0.5 + lift * 0.28)),
        blink: Boolean(led.blink),
        leds: [],
      }
      byKey.set(key, batch)
      batches.push(batch)
    }
    batch.leds.push(led)
  }

  return batches
}

const renderMediaItem = (item, cavityBottom, idx) => {
  const y = cavityBottom - item.height
  const cx = item.x + item.width / 2

  if (item.kind === "vinyl") {
    return (
      <g key={idx}>
        <rect
          x={item.x}
          y={y}
          width={item.width}
          height={item.height}
          rx={0.5}
          fill={item.color}
        />
        <rect
          x={item.x}
          y={y}
          width={0.6}
          height={item.height}
          fill="rgba(255, 255, 255, 0.14)"
        />
        {item.isGatefold && (
          <line
            x1={cx}
            y1={y + 1}
            x2={cx}
            y2={cavityBottom - 1}
            stroke="rgba(0, 0, 0, 0.35)"
            strokeWidth={0.5}
          />
        )}
        {item.hasSpineMark && (
          <rect
            x={item.x + 0.8}
            y={y + item.height * 0.18}
            width={Math.max(1, item.width - 1.6)}
            height={6}
            fill="rgba(255, 255, 255, 0.22)"
          />
        )}
      </g>
    )
  }

  if (item.kind === "dvd") {
    const labelY = y + item.height * item.labelOffset
    const labelH = item.height * item.labelLength
    return (
      <g key={idx}>
        <rect
          x={item.x}
          y={y}
          width={item.width}
          height={item.height}
          rx={1.2}
          fill={item.color}
        />
        <rect
          x={item.x}
          y={y}
          width={item.width}
          height={12}
          rx={1}
          fill={item.topBandColor}
        />
        <rect
          x={item.x + 1}
          y={y + 12}
          width={1.2}
          height={item.height - 12}
          fill="rgba(255, 255, 255, 0.1)"
        />
        <rect
          x={cx - 1.4}
          y={labelY}
          width={2.8}
          height={labelH}
          rx={1}
          fill="rgba(255, 255, 255, 0.24)"
        />
        <rect
          x={item.x + 2.5}
          y={cavityBottom - 12}
          width={Math.max(3, item.width - 5)}
          height={4}
          rx={0.8}
          fill="rgba(255, 255, 255, 0.18)"
        />
      </g>
    )
  }

  // Book silhouette
  const transform = item.tiltDeg
    ? `rotate(${item.tiltDeg} ${item.x + item.width} ${cavityBottom})`
    : undefined

  return (
    <g key={idx} transform={transform}>
      <rect
        x={item.x}
        y={y}
        width={item.width}
        height={item.height}
        rx={1.8}
        fill={item.color}
      />
      <rect
        x={item.x}
        y={y}
        width={2}
        height={item.height}
        fill="rgba(255, 255, 255, 0.13)"
      />
      <rect
        x={item.x + item.width - 1.8}
        y={y}
        width={1.8}
        height={item.height}
        fill="rgba(0, 0, 0, 0.24)"
      />
      {item.hasBands && (
        <>
          <rect
            x={item.x + 1.5}
            y={y + 14}
            width={item.width - 3}
            height={3.2}
            fill="rgba(255, 236, 179, 0.32)"
          />
          <rect
            x={item.x + 1.5}
            y={cavityBottom - 18}
            width={item.width - 3}
            height={3.2}
            fill="rgba(255, 236, 179, 0.32)"
          />
        </>
      )}
      <rect
        x={item.x + item.width * 0.25}
        y={y + item.height * 0.28}
        width={Math.max(3, item.width * 0.5)}
        height={Math.min(34, item.height * 0.28)}
        rx={1.2}
        fill="rgba(255, 255, 255, 0.12)"
      />
    </g>
  )
}

export const ShelfBookcaseSvg = ({
  shelves,
  ledsPerShelf,
  compartments = 1,
  ledsPerMeter = DEFAULT_LEDS_PER_METER,
  mediaType = "vinyl",
  activeLeds = [],
  inspectedPlace = null,
  onHoverPlace,
  onSelectPlace,
}) => {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, "")

  const {
    ledPitch,
    cavityH,
    shelfStep,
    innerW,
    cabinetW,
    viewWidth,
    totalHeight,
  } = getCabinetGeometry(shelves, ledsPerShelf, mediaType, ledsPerMeter)

  const ledPackageSize = Math.min(LED_PACKAGE_MM, ledPitch * 0.85)
  const ledPackageHalf = ledPackageSize / 2
  const ledEmitterRadius = (ledPackageSize * LED_EMITTER_RATIO) / 2

  const safeDividers = Math.max(
    0,
    Math.min(compartments - 1, Math.floor(innerW / (DIVIDER_W + 24))),
  )
  const bayCount = safeDividers + 1
  const bayWidth = (innerW - safeDividers * DIVIDER_W) / bayCount

  // Precompute deterministic media silhouettes per shelf and bay
  const shelfMediaRows = useMemo(() => {
    return Array.from({ length: shelves }, (_, shelfIndex) => {
      const rowItems = []
      for (let bayIndex = 0; bayIndex < bayCount; bayIndex += 1) {
        const bayOffsetX = bayIndex * (bayWidth + DIVIDER_W)
        const bayItems = generateShelfItems({
          mediaType,
          shelfIndex: shelfIndex * bayCount + bayIndex,
          innerWidth: bayWidth,
          cavityHeight: cavityH,
        })
        for (const item of bayItems) {
          rowItems.push({ ...item, x: item.x + bayOffsetX })
        }
      }
      return rowItems
    })
  }, [shelves, mediaType, bayCount, bayWidth, cavityH])

  // Group active LEDs by shelf and draw priority
  // Order: categories -> creators -> work
  const activeLedsByShelf = useMemo(() => {
    const layerRank = { categories: 1, creators: 2, work: 3 }
    const groups = Array.from({ length: shelves }, () => [])

    for (const led of activeLeds) {
      if (led.shelfIndex >= 0 && led.shelfIndex < shelves) {
        groups[led.shelfIndex].push(led)
      }
    }

    for (const group of groups) {
      group.sort((a, b) => {
        const rankDiff = (layerRank[a.layer] || 0) - (layerRank[b.layer] || 0)
        if (rankDiff !== 0) return rankDiff
        return a.ledIndex - b.ledIndex
      })
    }

    return groups
  }, [activeLeds, shelves])

  // Batch LEDs per visual layer so adjacent glows never stack alpha
  const ledBatchesByShelf = useMemo(
    () => activeLedsByShelf.map((leds) => buildShelfBatches(leds)),
    [activeLedsByShelf],
  )

  const getLedX = (ledIndex) => INNER_X + (ledIndex + 0.5) * ledPitch

  return (
    <svg
      className="shelf-bookcase-svg"
      viewBox={`0 0 ${viewWidth} ${totalHeight}`}
      role="img"
      aria-label={t("Virtual shelves")}
    >
      <defs>
        <linearGradient id={`${uid}-frame`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--shelf-wood-top)" />
          <stop offset="100%" stopColor="var(--shelf-wood-bottom)" />
        </linearGradient>
        <linearGradient id={`${uid}-cavity`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--shelf-cavity-top)" />
          <stop offset="100%" stopColor="var(--shelf-cavity-bottom)" />
        </linearGradient>
        <filter
          id={`${uid}-glow`}
          filterUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={viewWidth}
          height={totalHeight}
        >
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter
          id={`${uid}-wash`}
          filterUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={viewWidth}
          height={totalHeight}
        >
          <feGaussianBlur stdDeviation="10" />
        </filter>
        {/* Repeating WS2812B 5050 unlit LED strip pattern (1 unit = 1 mm) */}
        <pattern
          id={`${uid}-led-strip`}
          patternUnits="userSpaceOnUse"
          x={0}
          y={-STRIP_H / 2}
          width={ledPitch}
          height={STRIP_H}
        >
          <rect
            x={0}
            y={0}
            width={ledPitch}
            height={STRIP_H}
            fill="var(--shelf-strip-pcb)"
          />
          <rect
            x={(ledPitch - ledPackageSize) / 2}
            y={(STRIP_H - ledPackageSize) / 2}
            width={ledPackageSize}
            height={ledPackageSize}
            rx={LED_PACKAGE_RX}
            fill="var(--shelf-led-package)"
            stroke="var(--shelf-led-package-stroke)"
            strokeWidth={0.5}
          />
          <circle
            cx={ledPitch / 2}
            cy={STRIP_H / 2}
            r={ledEmitterRadius}
            fill="var(--shelf-led-off)"
          />
        </pattern>
        {Array.from({ length: shelves }, (_, shelfIndex) => {
          const cavityTop = TOP_BOARD_H + shelfIndex * shelfStep
          return (
            <clipPath
              key={`clip-${shelfIndex}`}
              id={`${uid}-clip-${shelfIndex}`}
            >
              <rect x={INNER_X} y={cavityTop} width={innerW} height={cavityH} />
            </clipPath>
          )
        })}
      </defs>

      {/* Outer cabinet frame */}
      <rect
        x={CABINET_X}
        y={0}
        width={cabinetW}
        height={totalHeight - BOTTOM_PAD}
        rx={8}
        fill={`url(#${uid}-frame)`}
        stroke="var(--shelf-frame-stroke)"
        strokeWidth={2}
      />

      {Array.from({ length: shelves }, (_, shelfIndex) => {
        const cavityTop = TOP_BOARD_H + shelfIndex * shelfStep
        const cavityBottom = cavityTop + cavityH
        const boardTop = cavityBottom
        const stripMidY = boardTop + BOARD_H / 2
        const shelfLeds = activeLedsByShelf[shelfIndex]
        const shelfBatches = ledBatchesByShelf[shelfIndex]
        const clipId = `${uid}-clip-${shelfIndex}`
        const shelfNumber = shelfIndex + 1

        return (
          <g key={shelfIndex}>
            {/* Shelf number label on left exterior */}
            <text
              x={CABINET_X - 12}
              y={cavityTop + cavityH / 2 + 7}
              textAnchor="end"
              className="shelf-tier-label"
            >
              #{shelfNumber}
            </text>

            {/* Shelf recess back wall */}
            <rect
              x={INNER_X}
              y={cavityTop}
              width={innerW}
              height={cavityH}
              fill={`url(#${uid}-cavity)`}
            />

            {/* Media silhouettes (vinyls, DVDs, or books) */}
            <g clipPath={`url(#${clipId})`}>
              <g transform={`translate(${INNER_X}, 0)`}>
                {shelfMediaRows[shelfIndex].map((item, idx) =>
                  renderMediaItem(item, cavityBottom, idx),
                )}
              </g>
            </g>

            {/* Upward LED light wash batched per layer for uniform glow */}
            <g clipPath={`url(#${clipId})`} style={{ pointerEvents: "none" }}>
              {shelfBatches.map((batch) => {
                const washRx = batch.blink ? 15 : 11
                const washRy = batch.blink ? cavityH * 0.16 : cavityH * 0.11
                return (
                  <g
                    key={`wash-batch-${batch.key}`}
                    className={batch.blink ? "shelf-led-blink" : undefined}
                  >
                    <g opacity={batch.washOpacity} filter={`url(#${uid}-wash)`}>
                      {batch.leds.map((led) => (
                        <ellipse
                          key={`wash-${led.place}`}
                          cx={getLedX(led.ledIndex)}
                          cy={cavityBottom + 2}
                          rx={washRx}
                          ry={washRy}
                          fill={batch.rgb}
                        />
                      ))}
                    </g>
                  </g>
                )
              })}
            </g>

            {/* Vertical wood dividers separating shelf bays */}
            {safeDividers > 0 &&
              Array.from({ length: safeDividers }, (_, dividerIndex) => {
                const dividerX =
                  INNER_X +
                  (dividerIndex + 1) * bayWidth +
                  dividerIndex * DIVIDER_W
                return (
                  <g key={`divider-${dividerIndex}`}>
                    <rect
                      x={dividerX}
                      y={cavityTop}
                      width={DIVIDER_W}
                      height={cavityH}
                      fill={`url(#${uid}-frame)`}
                    />
                    <line
                      x1={dividerX + 0.5}
                      y1={cavityTop}
                      x2={dividerX + 0.5}
                      y2={cavityBottom}
                      stroke="rgba(255, 255, 255, 0.09)"
                      strokeWidth={1}
                    />
                    <line
                      x1={dividerX + DIVIDER_W - 0.5}
                      y1={cavityTop}
                      x2={dividerX + DIVIDER_W - 0.5}
                      y2={cavityBottom}
                      stroke="rgba(0, 0, 0, 0.28)"
                      strokeWidth={1}
                    />
                  </g>
                )
              })}

            {/* Shelf board directly below the objects */}
            <rect
              x={INNER_X}
              y={boardTop}
              width={innerW}
              height={BOARD_H}
              fill={`url(#${uid}-frame)`}
            />
            <line
              x1={INNER_X}
              y1={boardTop + 0.5}
              x2={INNER_X + innerW}
              y2={boardTop + 0.5}
              stroke="rgba(255, 255, 255, 0.1)"
              strokeWidth={1}
            />

            {/* Unlit WS2812B 5050 LED strip mounted along the shelf board */}
            <g transform={`translate(${INNER_X}, ${stripMidY})`}>
              <rect
                x={0}
                y={-STRIP_H / 2}
                width={innerW}
                height={STRIP_H}
                fill={`url(#${uid}-led-strip)`}
              />
            </g>

            {/* Visual LED halos and 5050 cores batched per layer */}
            <g style={{ pointerEvents: "none" }}>
              {shelfBatches.map((batch) => {
                const haloRadius = batch.blink ? 8 : 5.5

                return (
                  <g
                    key={`led-batch-${batch.key}`}
                    className={batch.blink ? "shelf-led-blink" : undefined}
                  >
                    <g opacity={batch.haloOpacity} filter={`url(#${uid}-glow)`}>
                      {batch.leds.map((led) => (
                        <circle
                          key={`halo-${led.place}`}
                          cx={getLedX(led.ledIndex)}
                          cy={stripMidY}
                          r={haloRadius}
                          fill={batch.rgb}
                        />
                      ))}
                    </g>
                    <g opacity={batch.opacity}>
                      {batch.leds.map((led) => (
                        <rect
                          key={`core-${led.place}`}
                          x={getLedX(led.ledIndex) - ledPackageHalf}
                          y={stripMidY - ledPackageHalf}
                          width={ledPackageSize}
                          height={ledPackageSize}
                          rx={LED_PACKAGE_RX}
                          fill={batch.rgb}
                        />
                      ))}
                      {batch.leds.map((led) => (
                        <circle
                          key={`spot-${led.place}`}
                          cx={getLedX(led.ledIndex)}
                          cy={stripMidY}
                          r={ledEmitterRadius}
                          fill={batch.coreHighlightRgb}
                        />
                      ))}
                    </g>
                  </g>
                )
              })}
            </g>

            {/* Interactive hit targets for lit LEDs */}
            {shelfLeds.map((led) => {
              const x = getLedX(led.ledIndex)
              const isInspected = inspectedPlace === led.place
              const ariaLabel = `${t("Shelf {{shelf}}", {
                shelf: shelfNumber,
              })} · ${t("LED {{led}}", { led: led.ledIndex + 1 })}`

              return (
                <g
                  key={`led-${led.place}`}
                  className="shelf-led-interactive"
                  role="button"
                  tabIndex={0}
                  aria-label={ariaLabel}
                  onMouseEnter={() => onHoverPlace?.(led.place)}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectPlace?.(led.place)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      onSelectPlace?.(led.place)
                    }
                  }}
                >
                  {/* Highlight ring when hovered, active, or focused */}
                  <circle
                    cx={x}
                    cy={stripMidY}
                    r={5.5}
                    fill="none"
                    stroke={isInspected ? "#ffffff" : "none"}
                    strokeWidth={1.8}
                  />

                  {/* Hit zone covering LED and objects above */}
                  <rect
                    x={x - 10}
                    y={cavityBottom - 70}
                    width={20}
                    height={70 + BOARD_H + 4}
                    fill="transparent"
                  />
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
