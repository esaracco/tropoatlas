import React, { useMemo, useId } from "react"
import { useTranslation } from "react-i18next"
import { generateShelfItems } from "./shelfMedia"

const VIEW_WIDTH = 960
const CABINET_X = 34
const CABINET_RIGHT_PAD = 14
const CABINET_W = VIEW_WIDTH - CABINET_X - CABINET_RIGHT_PAD
const SIDE_WALL = 10
const INNER_X = CABINET_X + SIDE_WALL
const INNER_W = CABINET_W - SIDE_WALL * 2
const TOP_BOARD_H = 10
const CAVITY_H = 66
const LED_STRIP_H = 10
const BOARD_H = 12
const SHELF_STEP = CAVITY_H + LED_STRIP_H + BOARD_H
const BOTTOM_PAD = 8

// Compute percentage anchor coordinates for a LED inside the SVG viewBox
export function getLedAnchor({ shelfIndex, ledIndex, shelves, ledsPerShelf }) {
  const totalHeight = TOP_BOARD_H + shelves * SHELF_STEP + BOTTOM_PAD
  const x = INNER_X + ((ledIndex + 0.5) / ledsPerShelf) * INNER_W
  const y = TOP_BOARD_H + shelfIndex * SHELF_STEP + CAVITY_H + LED_STRIP_H / 2
  return {
    xPct: (x / VIEW_WIDTH) * 100,
    yPct: (y / totalHeight) * 100,
  }
}

// Blend an RGB color toward white for a soft uniform LED core highlight
function getCoreHighlightRgb(r, g, b, mix = 0.38) {
  const mr = Math.round(r + (255 - r) * mix)
  const mg = Math.round(g + (255 - g) * mix)
  const mb = Math.round(b + (255 - b) * mix)
  return `rgb(${mr}, ${mg}, ${mb})`
}

// Group active LEDs by shelf, draw priority, and compositing batch
function buildShelfBatches(leds) {
  const batches = []
  const byKey = new Map()

  for (const led of leds) {
    const key = `${led.layer || ""}|${led.r},${led.g},${led.b}|${led.intensity}|${led.blink ? 1 : 0}`
    let batch = byKey.get(key)
    if (!batch) {
      const opacity = getScreenOpacity(led.intensity)
      batch = {
        key,
        rgb: `rgb(${led.r}, ${led.g}, ${led.b})`,
        coreHighlightRgb: getCoreHighlightRgb(led.r, led.g, led.b),
        opacity,
        washOpacity: opacity * 0.42,
        haloOpacity: opacity * 0.45,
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

// Map physical LED intensity to screen-friendly brightness preserving hierarchy
function getScreenOpacity(intensity) {
  const clamped = Math.min(1, Math.max(0, Number(intensity ?? 1)))
  return 0.42 + 0.58 * Math.pow(clamped, 0.55)
}

function getRulerLabelStep(ledsPerShelf) {
  if (ledsPerShelf <= 60) return 10
  if (ledsPerShelf <= 220) return 20
  return 50
}

function renderMediaItem(item, cavityBottom, idx) {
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
            x={item.x + 0.9}
            y={y + item.height * 0.18}
            width={Math.max(1, item.width - 1.8)}
            height={2.2}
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
          rx={0.8}
          fill={item.color}
        />
        <rect
          x={item.x}
          y={y}
          width={item.width}
          height={4.2}
          rx={0.6}
          fill={item.topBandColor}
        />
        <rect
          x={item.x + 0.6}
          y={y + 4.2}
          width={0.7}
          height={item.height - 4.2}
          fill="rgba(255, 255, 255, 0.1)"
        />
        <rect
          x={cx - 0.8}
          y={labelY}
          width={1.6}
          height={labelH}
          rx={0.6}
          fill="rgba(255, 255, 255, 0.24)"
        />
        <rect
          x={item.x + 1.5}
          y={cavityBottom - 5}
          width={Math.max(2, item.width - 3)}
          height={2}
          rx={0.5}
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
        rx={1.1}
        fill={item.color}
      />
      <rect
        x={item.x}
        y={y}
        width={1.2}
        height={item.height}
        fill="rgba(255, 255, 255, 0.13)"
      />
      <rect
        x={item.x + item.width - 1}
        y={y}
        width={1}
        height={item.height}
        fill="rgba(0, 0, 0, 0.24)"
      />
      {item.hasBands && (
        <>
          <rect
            x={item.x + 1}
            y={y + 6}
            width={item.width - 2}
            height={1.6}
            fill="rgba(255, 236, 179, 0.32)"
          />
          <rect
            x={item.x + 1}
            y={cavityBottom - 8}
            width={item.width - 2}
            height={1.6}
            fill="rgba(255, 236, 179, 0.32)"
          />
        </>
      )}
      <rect
        x={item.x + item.width * 0.25}
        y={y + item.height * 0.28}
        width={Math.max(2, item.width * 0.5)}
        height={Math.min(12, item.height * 0.28)}
        rx={0.8}
        fill="rgba(255, 255, 255, 0.12)"
      />
    </g>
  )
}

export const ShelfBookcaseSvg = ({
  shelves,
  ledsPerShelf,
  mediaType = "vinyl",
  activeLeds = [],
  rulerActive = false,
  inspectedPlace = null,
  onHoverPlace,
  onSelectPlace,
}) => {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, "")

  const totalHeight = TOP_BOARD_H + shelves * SHELF_STEP + BOTTOM_PAD

  // Precompute deterministic media silhouettes per shelf
  const shelfMediaRows = useMemo(() => {
    return Array.from({ length: shelves }, (_, shelfIndex) =>
      generateShelfItems({
        mediaType,
        shelfIndex,
        innerWidth: INNER_W,
        cavityHeight: CAVITY_H,
      }),
    )
  }, [shelves, mediaType])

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

  // Compute ruler marks matching ESP32 firmware (every 5 white, every 10 blue)
  const rulerMarks = useMemo(() => {
    if (!rulerActive) return []
    const labelStep = getRulerLabelStep(ledsPerShelf)
    const marks = []
    for (let i = 1; i <= ledsPerShelf; i++) {
      if (i % 10 === 0) {
        marks.push({
          index: i - 1,
          pos: i,
          isMajor: true,
          showLabel: i % labelStep === 0,
        })
      } else if (i % 5 === 0) {
        marks.push({
          index: i - 1,
          pos: i,
          isMajor: false,
          showLabel: false,
        })
      }
    }
    return marks
  }, [rulerActive, ledsPerShelf])

  const getLedX = (ledIndex) =>
    INNER_X + ((ledIndex + 0.5) / ledsPerShelf) * INNER_W

  const ledDotRadius = Math.max(
    2.6,
    Math.min(4.2, (INNER_W / ledsPerShelf) * 0.7),
  )

  return (
    <svg
      className="shelf-bookcase-svg"
      viewBox={`0 0 ${VIEW_WIDTH} ${totalHeight}`}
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
          width={VIEW_WIDTH}
          height={totalHeight}
        >
          <feGaussianBlur stdDeviation="3.2" result="blur" />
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
          width={VIEW_WIDTH}
          height={totalHeight}
        >
          <feGaussianBlur stdDeviation="7" />
        </filter>
        {Array.from({ length: shelves }, (_, shelfIndex) => {
          const cavityTop = TOP_BOARD_H + shelfIndex * SHELF_STEP
          return (
            <clipPath
              key={`clip-${shelfIndex}`}
              id={`${uid}-clip-${shelfIndex}`}
            >
              <rect
                x={INNER_X}
                y={cavityTop}
                width={INNER_W}
                height={CAVITY_H}
              />
            </clipPath>
          )
        })}
      </defs>

      {/* Outer cabinet frame */}
      <rect
        x={CABINET_X}
        y={0}
        width={CABINET_W}
        height={totalHeight - BOTTOM_PAD}
        rx={6}
        fill={`url(#${uid}-frame)`}
        stroke="var(--shelf-frame-stroke)"
        strokeWidth={1.5}
      />

      {Array.from({ length: shelves }, (_, shelfIndex) => {
        const cavityTop = TOP_BOARD_H + shelfIndex * SHELF_STEP
        const cavityBottom = cavityTop + CAVITY_H
        const stripTop = cavityBottom
        const stripMidY = stripTop + LED_STRIP_H / 2
        const boardTop = stripTop + LED_STRIP_H
        const shelfLeds = activeLedsByShelf[shelfIndex]
        const shelfBatches = ledBatchesByShelf[shelfIndex]
        const clipId = `${uid}-clip-${shelfIndex}`
        const shelfNumber = shelfIndex + 1

        return (
          <g key={shelfIndex}>
            {/* Shelf number label on left exterior */}
            <text
              x={CABINET_X - 8}
              y={cavityTop + CAVITY_H / 2 + 4}
              textAnchor="end"
              className="shelf-tier-label"
            >
              #{shelfNumber}
            </text>

            {/* Shelf recess back wall */}
            <rect
              x={INNER_X}
              y={cavityTop}
              width={INNER_W}
              height={CAVITY_H}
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
                const washRx = batch.blink ? 18 : 13
                const washRy = batch.blink ? 38 : 26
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

            {/* LED strip diffuser channel directly under the objects */}
            <rect
              x={INNER_X}
              y={stripTop}
              width={INNER_W}
              height={LED_STRIP_H}
              fill="var(--shelf-strip-bg)"
            />
            <line
              x1={INNER_X}
              y1={stripTop + 0.5}
              x2={INNER_X + INNER_W}
              y2={stripTop + 0.5}
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth={1}
            />

            {/* Ruler LED markers (every 5 white, every 10 blue) */}
            {rulerMarks.map((mark) => {
              const x = getLedX(mark.index)
              return (
                <circle
                  key={`ruler-${mark.pos}`}
                  cx={x}
                  cy={stripMidY}
                  r={mark.isMajor ? 2.1 : 1.4}
                  fill={mark.isMajor ? "#3b82f6" : "#e2e8f0"}
                  fillOpacity={mark.isMajor ? 0.9 : 0.65}
                  style={{ pointerEvents: "none" }}
                />
              )
            })}

            {/* Shelf board below LED strip */}
            <rect
              x={INNER_X}
              y={boardTop}
              width={INNER_W}
              height={BOARD_H}
              fill={`url(#${uid}-frame)`}
            />
            <line
              x1={INNER_X}
              y1={boardTop + 0.5}
              x2={INNER_X + INNER_W}
              y2={boardTop + 0.5}
              stroke="rgba(255, 255, 255, 0.1)"
              strokeWidth={1}
            />

            {/* Position scale labels on shelf plank */}
            <g className="shelf-scale-labels" style={{ pointerEvents: "none" }}>
              <text x={INNER_X + 4} y={boardTop + 9} textAnchor="start">
                1
              </text>
              {rulerActive ? (
                rulerMarks
                  .filter((m) => m.showLabel && m.pos < ledsPerShelf - 4)
                  .map((m) => (
                    <text
                      key={`lbl-${m.pos}`}
                      x={getLedX(m.index)}
                      y={boardTop + 9}
                      textAnchor="middle"
                    >
                      {m.pos}
                    </text>
                  ))
              ) : (
                <text
                  x={INNER_X + INNER_W / 2}
                  y={boardTop + 9}
                  textAnchor="middle"
                >
                  {Math.ceil(ledsPerShelf / 2)}
                </text>
              )}
              <text x={INNER_X + INNER_W - 4} y={boardTop + 9} textAnchor="end">
                {ledsPerShelf}
              </text>
            </g>

            {/* Visual LED halos and cores batched per layer */}
            <g style={{ pointerEvents: "none" }}>
              {shelfBatches.map((batch) => {
                const haloRadius = batch.blink
                  ? ledDotRadius * 2.4
                  : ledDotRadius * 1.75
                const innerRadius = Math.max(1.5, ledDotRadius * 0.52)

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
                        <circle
                          key={`core-${led.place}`}
                          cx={getLedX(led.ledIndex)}
                          cy={stripMidY}
                          r={ledDotRadius}
                          fill={batch.rgb}
                        />
                      ))}
                      {batch.leds.map((led) => (
                        <circle
                          key={`spot-${led.place}`}
                          cx={getLedX(led.ledIndex)}
                          cy={stripMidY}
                          r={innerRadius}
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
                    r={ledDotRadius + 3.2}
                    fill="none"
                    stroke={isInspected ? "#ffffff" : "none"}
                    strokeWidth={1.5}
                  />

                  {/* Hit zone covering LED and objects above */}
                  <rect
                    x={x - 9}
                    y={cavityBottom - 26}
                    width={18}
                    height={26 + LED_STRIP_H + 6}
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
