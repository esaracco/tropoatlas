import React, { useEffect, useRef, useMemo, useState } from "react"
import {
  useCollectionStore,
  normalize,
  buildCanonicalCategoryMap,
  normalizeCategoryKey,
} from "@tropo/core"
import { LedsClient } from "@tropo/leds"
import { ProgressBar, Button } from "react-bootstrap"
import { VirtuosoGrid } from "react-virtuoso"

import { WorkCard } from "./WorkCard"
import { GenericWorkModal } from "./GenericWorkModal"
import { useScrollbarWidth } from "../../hooks/useScrollbarWidth.js"
import { useWindowWidth } from "../../hooks/useWindowWidth.js"
import ScrollButton from "../../ScrollButton/index.jsx"
import { useAppStore } from "@tropo/core"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faSync,
  faSearch,
  faRotateLeft,
} from "@fortawesome/free-solid-svg-icons"

import "./Result.css"

const GridList = React.forwardRef(({ style, ...props }, ref) => (
  <div
    {...props}
    ref={ref}
    style={{
      ...style,
      display: "flex",
      flexWrap: "wrap",
    }}
  />
))
GridList.displayName = "GridList"

const GRID_DENSITY_PRESETS = {
  compact: { min: 92, max: 128 },
  normal: { min: 120, max: 170 },
  large: { min: 165, max: 240 },
}
const MIN_VIEWPORT_WIDTH = 360
const MAX_VIEWPORT_WIDTH = 1400

const GRID_COMPONENTS = {
  Header: () => <div style={{ height: "4px", width: "100%" }} />,
  Footer: () => <div style={{ height: "4px", width: "100%" }} />,
  List: GridList,
}

// COMPONENT Result
export const Result = ({
  plugin,
  setLeds,
  ledsClient,
  ledsColors,
  shelfConfig,
  placeholder,
  currency,
  renderExtraTabs,
  renderHeaderDetails,
  renderExtraRows,
  getFormatBadge,
}) => {
  const { t } = useTranslation()
  const isOnline = useAppStore((s) => s.isOnline)
  const ledsMuted = useAppStore((s) => s.ledsMuted)
  const setLedCommands = useAppStore((s) => s.setLedCommands)
  const activeInstanceId = useAppStore((s) => s.activeWorkId)
  const setActiveInstanceId = useAppStore((s) => s.setActiveWorkId)
  const searchStr = useAppStore((s) => s.searchStr)
  const setSearchStr = useAppStore((s) => s.setSearchStr)
  const isSyncing = useAppStore((s) => s.isSyncing)
  const progress = useAppStore((s) => s.progress)
  const setDisplayCount = useAppStore((s) => s.setDisplayCount)
  const scrollbarWidth = useScrollbarWidth()
  const virtuosoRef = useRef(null)
  const scrollerRef = useRef(null)

  const setCategories = useCollectionStore((s) => s.setCategories)
  const setCreators = useCollectionStore((s) => s.setCreators)
  const setFormats = useCollectionStore((s) => s.setFormats)
  const clearFilters = useCollectionStore((s) => s.clearFilters)

  const selected = useCollectionStore((s) => s.selected)
  const releases = useCollectionStore((s) => s.items)
  const sort = useCollectionStore((s) => s.sort)
  const gridDensity = useCollectionStore((s) => s.gridDensity)
  const isHardwareLitRef = useRef(false)
  const [ledRefreshCount, setLedRefreshCount] = useState(0)
  const winWidth = useWindowWidth(0)
  const ledsEnabled = setLeds || Boolean(shelfConfig)
  const hardwareActive = Boolean(setLeds && isOnline && !ledsMuted)

  // MEMOIZED FILTERING
  const canonicalCategoryMap = useMemo(
    () => buildCanonicalCategoryMap(releases),
    [releases],
  )

  const {
    result,
    placesCategories,
    placesCreators,
    availableCategories,
    availableCreators,
    availableFormats,
  } = useMemo(() => {
    const keys = Object.keys(releases)
    const result = []
    const search = normalize(searchStr)

    const sCategoriesLen = selected.categories.length
    const sCreatorsLen = selected.creators.length
    const sFormatsLen = selected.formats.length
    const selectedCategoryKeys = new Set(
      selected.categories.map(normalizeCategoryKey),
    )

    const fCategories = new Set()
    const fCreators = new Set()
    const fFormats = new Set()
    const placesCategories = new Set()
    const placesCreators = new Set()

    // sort
    const [sortField, sortDir] = sort.split("_")
    const mul = sortDir === "desc" ? -1 : 1

    switch (sortField) {
      case "added":
        keys.sort(
          (a, b) =>
            (releases[a].added < releases[b].added
              ? -1
              : releases[a].added > releases[b].added
                ? 1
                : 0) * mul,
        )
        break
      case "rating":
        keys.sort((a, b) => {
          const rA = releases[a].rating || 0
          const rB = releases[b].rating || 0
          const diff = (rA - rB) * mul
          if (diff !== 0) return diff
          const titleDiff =
            (releases[a].title || "").localeCompare(releases[b].title || "") *
            mul
          if (titleDiff !== 0) return titleDiff
          return (
            (releases[a].creator || "").localeCompare(
              releases[b].creator || "",
            ) * mul
          )
        })
        break
      case "creator":
        keys.sort(
          (a, b) =>
            (releases[a].creator || "").localeCompare(
              releases[b].creator || "",
            ) * mul,
        )
        break
      case "year":
        keys.sort((a, b) => {
          const yA = releases[a].year ? parseInt(releases[a].year, 10) : 0
          const yB = releases[b].year ? parseInt(releases[b].year, 10) : 0
          if (!yA && !yB) return 0
          if (!yA) return 1
          if (!yB) return -1
          const diff = (yA - yB) * mul
          if (diff !== 0) return diff
          return (
            (releases[a].title || "").localeCompare(releases[b].title || "") *
            mul
          )
        })
        break
      case "place":
        keys.sort((a, b) => {
          const pA = releases[a].place
          const pB = releases[b].place
          if (!pA && !pB) return 0
          if (!pA) return 1
          if (!pB) return -1
          return (parseInt(pA) - parseInt(pB)) * mul
        })
        break
      default:
    }

    for (let i = 0; i < keys.length; i++) {
      const r = releases[keys[i]]

      const rCategories = Array.isArray(r.categories) ? r.categories : []
      const matchCategory =
        sCategoriesLen === 0 ||
        rCategories.some((c) =>
          selectedCategoryKeys.has(normalizeCategoryKey(c)),
        )
      const itemCreators =
        Array.isArray(r.creators) && r.creators.length > 0
          ? r.creators
          : [r.creator, ...(Array.isArray(r.cast) ? r.cast : [])].filter(
              Boolean,
            )
      const matchCreator =
        sCreatorsLen === 0 ||
        itemCreators.some((c) => selected.creators.includes(c))

      // LEDs depend solely on Categories and Creators filters, never on
      // text search or secondary filters (e.g. formats).
      const placeNum = ledsEnabled ? LedsClient.parsePositiveInt(r.place) : null
      if (placeNum !== null) {
        const placeStr = String(placeNum)
        if (sCategoriesLen > 0 && matchCategory) {
          placesCategories.add(placeStr)
        }
        if (sCreatorsLen > 0 && matchCreator) {
          placesCreators.add(placeStr)
        }
      }

      const matchSearch =
        search === "" ||
        (typeof r.searchIndex === "string" &&
          r.searchIndex.indexOf(search) > -1)
      if (!matchSearch) continue

      const matchFormat =
        sFormatsLen === 0 || selected.formats.includes(r.format)

      // Collect available options (an option is available if the release
      // matches ALL OTHER filters)
      if (matchCreator && matchFormat) {
        rCategories.forEach((c) => {
          const canonical = canonicalCategoryMap.get(normalizeCategoryKey(c))
          if (canonical) fCategories.add(canonical)
        })
      }

      if (matchCategory && matchFormat) {
        itemCreators.forEach((c) => fCreators.add(c))
      }

      if (matchCategory && matchCreator) {
        fFormats.add(r.format)
      }

      if (matchCategory && matchCreator && matchFormat) {
        result.push(r)
      }
    }

    return {
      result,
      placesCategories: Array.from(placesCategories),
      placesCreators: Array.from(placesCreators),
      availableCategories: Array.from(fCategories).sort((a, b) =>
        a.localeCompare(b),
      ),
      availableCreators: Array.from(fCreators).sort(),
      availableFormats: Array.from(fFormats).sort(),
    }
  }, [searchStr, releases, selected, sort, ledsEnabled, canonicalCategoryMap])

  const placesCategoriesStr = placesCategories.join(",")
  const placesCreatorsStr = placesCreators.join(",")

  // EFFECT: Update store state
  useEffect(() => {
    setCategories(availableCategories)
    setFormats(availableFormats)
    setCreators(availableCreators)
    setDisplayCount(result.length)
  }, [
    result.length,
    availableCategories,
    availableFormats,
    availableCreators,
    setDisplayCount,
    setCategories,
    setFormats,
    setCreators,
  ])

  // EFFECT: Handle LEDs (hardware and virtual shelf simulator)
  useEffect(() => {
    if (!ledsEnabled) {
      setLedCommands([])
      return
    }

    const manageLeds = async () => {
      const hasCategories = placesCategories.length > 0
      const hasCreators = placesCreators.length > 0
      const activeWork = activeInstanceId ? releases[activeInstanceId] : null
      const hasModal = Boolean(
        activeInstanceId && activeWork && activeWork.place,
      )

      const ledCommands = []
      if (hasCategories || hasCreators || hasModal) {
        let hasLit = false

        // 1. Categories (Background / Lowest intensity)
        if (hasCategories) {
          ledCommands.push({
            place: placesCategories,
            color: ledsColors.categories,
            intensity: 0.05,
            noreset: hasLit,
            layer: "categories",
          })
          hasLit = true
        }

        // 2. Creators (Middle layer / Medium intensity)
        if (hasCreators) {
          ledCommands.push({
            place: placesCreators,
            color: ledsColors.creators,
            intensity: 0.5,
            noreset: hasLit,
            layer: "creators",
          })
          hasLit = true
        }

        // 3. Modal (Focus layer / Highest priority / Full intensity)
        if (hasModal) {
          ledCommands.push({
            place: activeWork.place,
            color: ledsColors.work,
            intensity: 1.0,
            blink: true,
            noreset: hasLit,
            layer: "work",
          })
          hasLit = true
        }
      }

      setLedCommands(ledCommands)

      if (hardwareActive && ledCommands.length > 0) {
        isHardwareLitRef.current = true
        try {
          await ledsClient.setLeds(ledCommands)
        } catch {
          // Handled by ledsClient.onError
        }
      } else if (isHardwareLitRef.current) {
        isHardwareLitRef.current = false
        if (setLeds && isOnline) {
          try {
            await ledsClient.setLeds()
          } catch {
            // Handled by ledsClient.onError
          }
        } else {
          ledsClient.stopHeartbeat()
        }
      }
    }

    manageLeds()
  }, [
    ledsEnabled,
    hardwareActive,
    setLeds,
    isOnline,
    ledsClient,
    ledsColors.categories,
    ledsColors.creators,
    ledsColors.work,
    placesCategoriesStr,
    placesCreatorsStr,
    setLedCommands,
    activeInstanceId,
    releases,
    ledRefreshCount,
  ])

  // Interpolate target card width between narrow and wide viewports
  const densityPreset =
    GRID_DENSITY_PRESETS[gridDensity] || GRID_DENSITY_PRESETS.normal
  const availableWidth = Math.max(0, winWidth - scrollbarWidth - 1)
  const ratio = Math.min(
    1,
    Math.max(
      0,
      (availableWidth - MIN_VIEWPORT_WIDTH) /
        (MAX_VIEWPORT_WIDTH - MIN_VIEWPORT_WIDTH),
    ),
  )
  const targetCardWidth =
    densityPreset.min + ratio * (densityPreset.max - densityPreset.min)
  const itemsPerRow = Math.max(2, Math.round(availableWidth / targetCardWidth))
  const cellWidth = availableWidth / itemsPerRow
  const cardGap = winWidth < 576 ? 4 : 6
  const cardWidth = Math.max(0, cellWidth - cardGap * 2)

  const showEmptyState =
    !isSyncing && result.length === 0 && Object.keys(releases).length > 0

  const onClearAllFilters = () => {
    clearFilters()
    setSearchStr("")
  }

  const activeIndex = activeInstanceId
    ? result.findIndex((r) => String(r.id) === String(activeInstanceId))
    : -1
  const prevWorkId = activeIndex > 0 ? result[activeIndex - 1].id : null
  const nextWorkId =
    activeIndex !== -1 && activeIndex < result.length - 1
      ? result[activeIndex + 1].id
      : null
  const navPosition =
    activeIndex !== -1 && result.length > 1
      ? { current: activeIndex + 1, total: result.length }
      : null

  // RENDER
  return (
    <>
      {activeInstanceId && (
        <GenericWorkModal
          plugin={plugin}
          placeholder={placeholder}
          currency={currency}
          shelfConfig={shelfConfig}
          onRefreshLeds={
            setLeds && !ledsMuted
              ? () => setLedRefreshCount((c) => c + 1)
              : null
          }
          renderHeaderDetails={renderHeaderDetails}
          renderExtraRows={renderExtraRows}
          renderExtraTabs={renderExtraTabs}
          instanceId={activeInstanceId}
          onClose={() => setActiveInstanceId(null)}
          onNavigatePrev={
            prevWorkId ? () => setActiveInstanceId(prevWorkId) : null
          }
          onNavigateNext={
            nextWorkId ? () => setActiveInstanceId(nextWorkId) : null
          }
          navPosition={navPosition}
        />
      )}
      <div
        className={`Result${gridDensity === "compact" ? " Result--compact" : ""}`}
      >
        {isSyncing && (
          <div className="sync-overlay">
            <div className="sync-card">
              <div className="sync-icon-wrapper">
                <FontAwesomeIcon
                  icon={faSync}
                  spin
                  size="2x"
                  className="sync-icon"
                />
              </div>
              <h3 className="sync-title">
                {t("Synchronization in progress...")}
              </h3>
              <div className="sync-progress-wrapper">
                <ProgressBar animated variant="danger" now={progress} />
                <span className="sync-percentage">{Math.round(progress)}%</span>
              </div>
              <p className="sync-subtitle">
                {t(
                  "The synchronization of your collection can take several minutes.",
                )}
              </p>
            </div>
          </div>
        )}
        {showEmptyState ? (
          <div className="result-empty-state">
            <div className="result-empty-icon">
              <FontAwesomeIcon icon={faSearch} />
            </div>
            <h4 className="result-empty-title">{t("No result")}</h4>
            <p className="result-empty-subtitle">
              {t("Try adjusting or clearing your active filters.")}
            </p>
            <Button
              variant="primary"
              size="sm"
              className="result-empty-reset"
              onClick={onClearAllFilters}
            >
              <FontAwesomeIcon icon={faRotateLeft} />
              <span>{t("Clear all filters")}</span>
            </Button>
          </div>
        ) : (
          <>
            <VirtuosoGrid
              ref={virtuosoRef}
              scrollerRef={(el) => (scrollerRef.current = el)}
              style={{
                height: "100%",
                width: "100%",
                overflowAnchor: "none",
                overflowX: "hidden",
              }}
              totalCount={result.length}
              components={GRID_COMPONENTS}
              itemContent={(index) => {
                const item = result[index]
                return (
                  <div
                    className="work-grid-cell"
                    style={{ width: cellWidth, padding: cardGap }}
                  >
                    <WorkCard
                      plugin={plugin}
                      placeholder={placeholder}
                      key={item.id}
                      setActiveInstanceId={setActiveInstanceId}
                      instanceid={item.id}
                      img={item.cover || placeholder}
                      cardWidth={cardWidth}
                      creator={item.creator}
                      year={item.year}
                      title={item.title}
                      format={item.format}
                      formatBadge={
                        getFormatBadge ? getFormatBadge(item) : undefined
                      }
                    />
                  </div>
                )
              }}
            />
            <ScrollButton
              onScrollToTop={() =>
                virtuosoRef.current?.scrollToIndex({
                  index: 0,
                  behavior: "smooth",
                })
              }
              scrollerRef={scrollerRef}
            />
          </>
        )}
      </div>
    </>
  )
}
