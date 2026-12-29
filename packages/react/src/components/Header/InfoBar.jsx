import React from "react"
import {
  useCollectionStore,
  useAppStore,
  getPluginTerminology,
} from "@tropo/core"
import { useTranslation } from "react-i18next"

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faChevronDown,
  faChevronUp,
  faLightbulb,
  faTimes,
  faSearch,
  faRotateLeft,
} from "@fortawesome/free-solid-svg-icons"

import "./styles/InfoBar.css"

// Render a minimal grid icon representing density level (3x3, 2x2, or 1x1)
const DensityGridIcon = ({ count }) => {
  const gap = count === 3 ? 1.5 : 2
  const size = (12 - gap * (count - 1)) / count
  const radius = count === 3 ? 0.6 : count === 2 ? 1 : 2
  const cells = []

  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      cells.push(
        <rect
          key={`${row}-${col}`}
          x={1 + col * (size + gap)}
          y={1 + row * (size + gap)}
          width={size}
          height={size}
          rx={radius}
        />,
      )
    }
  }

  return (
    <svg
      className="infobar-density-icon"
      viewBox="0 0 14 14"
      width="13"
      height="13"
      fill="currentColor"
      aria-hidden="true"
    >
      {cells}
    </svg>
  )
}

const DENSITY_OPTIONS = [
  { id: "compact", count: 3 },
  { id: "normal", count: 2 },
  { id: "large", count: 1 },
]

// Return a locale-sorted copy of filter values without mutating store state
const sortLabels = (values) =>
  [...(values || [])].sort((a, b) => a.localeCompare(b))

export const InfoBar = ({ plugin, setLeds = false }) => {
  const loading = useAppStore((s) => s.loading)
  const displayCount = useAppStore((s) => s.displayCount)
  const isOnline = useAppStore((s) => s.isOnline)
  const ledsMuted = useAppStore((s) => s.ledsMuted)
  const setLedsMuted = useAppStore((s) => s.setLedsMuted)
  const searchStr = useAppStore((s) => s.searchStr)
  const setSearchStr = useAppStore((s) => s.setSearchStr)
  const sort = useCollectionStore((s) => s.sort)
  const setSort = useCollectionStore((s) => s.setSort)
  const gridDensity = useCollectionStore((s) => s.gridDensity)
  const setGridDensity = useCollectionStore((s) => s.setGridDensity)
  const selected = useCollectionStore((s) => s.selected)
  const setFilter = useCollectionStore((s) => s.setFilter)
  const clearFilters = useCollectionStore((s) => s.clearFilters)
  const items = useCollectionStore((s) => s.items)
  const { t } = useTranslation()
  const terminology = getPluginTerminology(plugin)

  if (loading) return null

  const hasItems = Object.keys(items).length > 0
  const noResult = displayCount === 0 && hasItems
  const syncFailed = displayCount === 0 && !hasItems

  // Build sort label with direction icon
  const renderSortLabel = (s) => {
    const [field, dir] = s.split("_")
    let label = ""
    switch (field) {
      case "added":
        label = t("Date added")
        break
      case "creator":
        label = t(terminology.creator)
        break
      case "rating":
        label = t("My rating")
        break
      case "year":
        label = t("Year")
        break
      case "place":
        label = t("Location")
        break
      default:
    }
    return (
      <>
        {label}
        <FontAwesomeIcon
          icon={dir === "desc" ? faChevronDown : faChevronUp}
          className="infobar-sort-icon"
        />
      </>
    )
  }

  // Build removable filter chips for active search and selections
  const chips = [
    ...(searchStr
      ? [
          {
            key: "search",
            label: searchStr,
            isSearch: true,
            onRemove: () => setSearchStr(""),
          },
        ]
      : []),
    ...sortLabels(selected.categories).map((cat) => ({
      key: `cat-${cat}`,
      label: cat,
      onRemove: () =>
        setFilter(
          "categories",
          selected.categories.filter((c) => c !== cat),
        ),
    })),
    ...sortLabels(selected.creators).map((cr) => ({
      key: `creator-${cr}`,
      label: cr,
      onRemove: () =>
        setFilter(
          "creators",
          selected.creators.filter((c) => c !== cr),
        ),
    })),
    ...sortLabels(selected.formats).map((fmt) => ({
      key: `format-${fmt}`,
      label: fmt,
      onRemove: () =>
        setFilter(
          "formats",
          selected.formats.filter((f) => f !== fmt),
        ),
    })),
  ]

  const onClearAll = () => {
    clearFilters()
    setSearchStr("")
  }

  // Toggle ascending/descending direction for the current sort field
  const toggleSortDirection = () => {
    const lastIndex = sort.lastIndexOf("_")
    if (lastIndex === -1) return
    const field = sort.substring(0, lastIndex)
    const dir = sort.substring(lastIndex + 1)
    setSort(`${field}_${dir === "desc" ? "asc" : "desc"}`)
  }

  const densityLabels = {
    compact: t("Compact"),
    normal: t("Normal"),
    large: t("Large"),
  }
  const activeDensity = densityLabels[gridDensity] ? gridDensity : "normal"

  return (
    <div className={`InfoBar${noResult ? " noresult" : ""}`}>
      {!isOnline && <span className="offline-badge">{t("Offline mode")}</span>}
      {setLeds && ledsMuted && (
        <button
          type="button"
          className="leds-paused-badge"
          onClick={() => setLedsMuted(false)}
          title={t("Resume physical LEDs")}
          aria-label={t("Resume physical LEDs")}
        >
          <FontAwesomeIcon
            icon={faLightbulb}
            className="leds-paused-badge-icon"
          />
          <span>{t("LEDs paused")}</span>
        </button>
      )}

      <span className="infobar-summary">
        {syncFailed ? (
          t("Synchronization failed!")
        ) : noResult ? (
          t("No result")
        ) : (
          <>
            <b>{displayCount}</b>{" "}
            {displayCount > 1 ? t(terminology.items) : t(terminology.item)}
          </>
        )}
      </span>

      {chips.length > 0 && (
        <div
          className="infobar-chips"
          role="group"
          aria-label={t("Active filters")}
        >
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="infobar-chip"
              onClick={chip.onRemove}
              title={t("Remove filter")}
              aria-label={`${t("Remove filter")}: ${chip.label}`}
            >
              {chip.isSearch && (
                <FontAwesomeIcon
                  icon={faSearch}
                  className="infobar-chip-icon"
                />
              )}
              <span className="infobar-chip-label">{chip.label}</span>
              <FontAwesomeIcon icon={faTimes} className="infobar-chip-remove" />
            </button>
          ))}
          {chips.length > 1 && (
            <button
              type="button"
              className="infobar-chip infobar-chip-clear"
              onClick={onClearAll}
              title={t("Clear all filters")}
              aria-label={t("Clear all filters")}
            >
              <FontAwesomeIcon icon={faRotateLeft} />
            </button>
          )}
        </div>
      )}

      {displayCount > 0 && (
        <>
          <span className="infobar-sort">
            <span>{t("by")}</span>
            <button
              type="button"
              className="infobar-sort-btn"
              onClick={toggleSortDirection}
              title={t("Toggle sort direction")}
              aria-label={t("Toggle sort direction")}
            >
              {renderSortLabel(sort)}
            </button>
          </span>
          <div
            className="infobar-density"
            role="group"
            aria-label={t("Grid density")}
          >
            {DENSITY_OPTIONS.map((option) => {
              const isActive = activeDensity === option.id
              const label = densityLabels[option.id]
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`infobar-density-btn${isActive ? " is-active" : ""}`}
                  onClick={() => setGridDensity(option.id)}
                  title={`${t("Grid density")}: ${label}`}
                  aria-label={`${t("Grid density")}: ${label}`}
                  aria-pressed={isActive}
                >
                  <DensityGridIcon count={option.count} />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
