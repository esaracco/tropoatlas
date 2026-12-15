import React, { useMemo, useState, useEffect, useRef, useCallback } from "react"
import { createPortal } from "react-dom"
import { Modal, Button } from "react-bootstrap"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faLayerGroup,
  faExpand,
  faTimes,
} from "@fortawesome/free-solid-svg-icons"
import {
  useAppStore,
  useCollectionStore,
  getPluginTerminology,
} from "@tropo/core"
import { LedsClient } from "@tropo/leds"
import {
  ShelfCabinetSvg,
  getLedAnchor,
  getCabinetAspectRatio,
  getScreenLedColors,
} from "./ShelfCabinetSvg"

import "./ShelfSimulator.css"

const MIN_PANEL_HEIGHT = 150
const MAX_PANEL_VIEWPORT_RATIO = 0.8
const KEYBOARD_RESIZE_STEP = 32
const MIN_CABINET_WIDTH = 520

const rgbToCss = (rgbStr, fallback = "255,255,255") => {
  const parsed =
    LedsClient.parseColor(rgbStr) || LedsClient.parseColor(fallback)
  if (!parsed) return "rgb(255, 255, 255)"
  return getScreenLedColors(parsed.r, parsed.g, parsed.b).rgb
}

// Reusable shelf simulator body shared by docked panel and expanded modal
const ShelfSimulatorBody = ({
  plugin,
  shelfConfig,
  mediaType,
  ledsColors,
  placeholder,
  pickerPlace,
  setPickerPlace,
  lastOpenedPlace,
  setLastOpenedPlace,
  panelRef = null,
  hasCustomHeight = false,
  resizeHandlers = null,
  isModal = false,
  onCloseModal,
}) => {
  const { t } = useTranslation()
  const terminology = getPluginTerminology(plugin)
  const ledCommands = useAppStore((s) => s.ledCommands)
  const activeWorkId = useAppStore((s) => s.activeWorkId)
  const setActiveWorkId = useAppStore((s) => s.setActiveWorkId)
  const setShowShelfSimulator = useAppStore((s) => s.setShowShelfSimulator)
  const setShowShelfModal = useAppStore((s) => s.setShowShelfModal)
  const items = useCollectionStore((s) => s.items)

  const [hoveredPlace, setHoveredPlace] = useState(null)
  const [popoverCoords, setPopoverCoords] = useState(null)
  const [cabinetWidth, setCabinetWidth] = useState(null)
  const stageRef = useRef(null)
  const wrapperRef = useRef(null)

  const aspectRatio = getCabinetAspectRatio(
    shelfConfig.shelves,
    shelfConfig.ledsPerShelf,
    mediaType,
    shelfConfig.ledsPerMeter,
  )

  // Scale cabinet proportionally to fill available stage width and height
  useEffect(() => {
    if (isModal) return

    const updateCabinetWidth = () => {
      const stageEl = stageRef.current
      const panelEl = panelRef?.current
      if (!stageEl || !panelEl) return

      const stageStyle = window.getComputedStyle(stageEl)
      const padX =
        parseFloat(stageStyle.paddingLeft) + parseFloat(stageStyle.paddingRight)
      const padY =
        parseFloat(stageStyle.paddingTop) + parseFloat(stageStyle.paddingBottom)

      // Measure panelEl width to avoid scrollbar-induced ResizeObserver loops
      const innerWidth = panelEl.clientWidth - padX
      let stageHeight = stageEl.clientHeight

      // In auto-height mode, use the CSS max-height budget so growth works
      if (!hasCustomHeight) {
        const maxPanelHeight = parseFloat(
          window.getComputedStyle(panelEl).maxHeight,
        )
        if (Number.isFinite(maxPanelHeight)) {
          const panelRect = panelEl.getBoundingClientRect()
          const stageRect = stageEl.getBoundingClientRect()
          const chromeHeight = Math.ceil(panelRect.height - stageRect.height)
          stageHeight = Math.max(0, Math.floor(maxPanelHeight) - chromeHeight)
        }
      }

      const innerHeight = Math.max(0, stageHeight - Math.ceil(padY) - 1)
      const fitWidth = Math.min(innerWidth, innerHeight * aspectRatio)
      const nextWidth = Math.max(MIN_CABINET_WIDTH, Math.floor(fitWidth))
      setCabinetWidth((prev) => (prev === nextWidth ? prev : nextWidth))
    }

    updateCabinetWidth()

    const stageEl = stageRef.current
    const observer =
      typeof ResizeObserver !== "undefined" && stageEl
        ? new ResizeObserver(updateCabinetWidth)
        : null
    if (observer && stageEl) {
      observer.observe(stageEl)
    }
    window.addEventListener("resize", updateCabinetWidth)

    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", updateCabinetWidth)
    }
  }, [isModal, panelRef, hasCustomHeight, aspectRatio])

  const ledState = useMemo(
    () =>
      LedsClient.computeLedState({
        commands: ledCommands,
        shelves: shelfConfig.shelves,
        ledsPerShelf: shelfConfig.ledsPerShelf,
      }),
    [ledCommands, shelfConfig.shelves, shelfConfig.ledsPerShelf],
  )

  const activeLedMap = useMemo(() => {
    const map = new Map()
    for (const led of ledState.activeLeds) {
      map.set(led.place, led)
    }
    return map
  }, [ledState.activeLeds])

  // Index collection items by numeric place for interactive LED inspection
  const itemsByPlace = useMemo(() => {
    const map = new Map()
    for (const key in items) {
      const item = items[key]
      const pos = LedsClient.parsePositiveInt(item?.place)
      if (!pos) continue
      if (!map.has(pos)) {
        map.set(pos, [])
      }
      map.get(pos).push(item)
    }
    return map
  }, [items])

  // Clear inspected places if those LEDs are no longer lit
  useEffect(() => {
    if (pickerPlace !== null && !activeLedMap.has(pickerPlace)) {
      setPickerPlace(null)
    }
    if (hoveredPlace !== null && !activeLedMap.has(hoveredPlace)) {
      setHoveredPlace(null)
    }
    if (lastOpenedPlace !== null && !activeLedMap.has(lastOpenedPlace)) {
      setLastOpenedPlace(null)
    }
  }, [
    pickerPlace,
    hoveredPlace,
    lastOpenedPlace,
    activeLedMap,
    setPickerPlace,
    setLastOpenedPlace,
  ])

  // Keep the active modal work visible in the inspector bar
  const activeWorkPlace = useMemo(() => {
    if (!activeWorkId) return null
    const pos = LedsClient.parsePositiveInt(items[activeWorkId]?.place)
    return pos && activeLedMap.has(pos) ? pos : null
  }, [activeWorkId, items, activeLedMap])

  const activeWorkLed =
    activeWorkPlace !== null ? activeLedMap.get(activeWorkPlace) : null
  const activeWorkShelfIndex = activeWorkLed?.shelfIndex ?? null
  const activeWorkLedIndex = activeWorkLed?.ledIndex ?? null

  // Scroll stage directly to the active work shelf when opened or changed
  useEffect(() => {
    if (activeWorkShelfIndex === null || activeWorkLedIndex === null) return

    const frameId = window.requestAnimationFrame(() => {
      const stageEl = stageRef.current
      const wrapperEl = wrapperRef.current
      if (!stageEl || !wrapperEl) return

      const wrapperRect = wrapperEl.getBoundingClientRect()
      if (wrapperRect.height <= 0 || wrapperRect.width <= 0) return

      const stageRect = stageEl.getBoundingClientRect()
      const anchor = getLedAnchor({
        shelfIndex: activeWorkShelfIndex,
        ledIndex: activeWorkLedIndex,
        shelves: shelfConfig.shelves,
        ledsPerShelf: shelfConfig.ledsPerShelf,
        mediaType,
        ledsPerMeter: shelfConfig.ledsPerMeter,
      })

      const targetY =
        wrapperRect.top -
        stageRect.top +
        stageEl.scrollTop +
        (anchor.yPct / 100) * wrapperRect.height
      const targetX =
        wrapperRect.left -
        stageRect.left +
        stageEl.scrollLeft +
        (anchor.xPct / 100) * wrapperRect.width

      stageEl.scrollTop = Math.max(0, targetY - stageEl.clientHeight / 2)
      stageEl.scrollLeft = Math.max(0, targetX - stageEl.clientWidth / 2)
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [
    activeWorkShelfIndex,
    activeWorkLedIndex,
    shelfConfig.shelves,
    shelfConfig.ledsPerShelf,
    shelfConfig.ledsPerMeter,
    mediaType,
  ])

  // Hover always stays responsive; fall back to open or last opened work
  const inspectedPlace = hoveredPlace ?? activeWorkPlace ?? lastOpenedPlace
  const inspectedLed =
    inspectedPlace !== null ? activeLedMap.get(inspectedPlace) : null
  const inspectedItems = inspectedLed
    ? itemsByPlace.get(inspectedLed.place) || []
    : []

  const activeKey = activeWorkId != null ? String(activeWorkId) : null
  const previewItem =
    (activeKey &&
      inspectedItems.find((item) => String(item.id) === activeKey)) ||
    inspectedItems[0]
  const hiddenCount = Math.max(0, inspectedItems.length - 1)

  const pickerLed = pickerPlace !== null ? activeLedMap.get(pickerPlace) : null
  const pickerItems = pickerLed ? itemsByPlace.get(pickerLed.place) || [] : []
  const pickerAnchor = useMemo(
    () =>
      pickerLed
        ? getLedAnchor({
            shelfIndex: pickerLed.shelfIndex,
            ledIndex: pickerLed.ledIndex,
            shelves: shelfConfig.shelves,
            ledsPerShelf: shelfConfig.ledsPerShelf,
            mediaType,
            ledsPerMeter: shelfConfig.ledsPerMeter,
          })
        : null,
    [
      pickerLed,
      shelfConfig.shelves,
      shelfConfig.ledsPerShelf,
      shelfConfig.ledsPerMeter,
      mediaType,
    ],
  )

  // Compute viewport-fixed coordinates so stage overflow never clips popover
  const updatePopoverPosition = useCallback(() => {
    if (!pickerAnchor || !wrapperRef.current || !stageRef.current) {
      setPopoverCoords(null)
      return
    }

    const wrapperRect = wrapperRef.current.getBoundingClientRect()
    const stageRect = stageRef.current.getBoundingClientRect()
    const x = wrapperRect.left + (pickerAnchor.xPct / 100) * wrapperRect.width
    const y = wrapperRect.top + (pickerAnchor.yPct / 100) * wrapperRect.height

    // Close popover if its anchored LED scrolls outside the visible stage
    if (
      y < stageRect.top ||
      y > stageRect.bottom ||
      x < stageRect.left ||
      x > stageRect.right
    ) {
      setPickerPlace(null)
      return
    }

    const popoverWidth = Math.min(290, window.innerWidth - 24)
    const left = Math.max(
      12,
      Math.min(x - popoverWidth / 2, window.innerWidth - popoverWidth - 12),
    )
    const openBelow = window.innerHeight - y >= 210

    setPopoverCoords({
      width: popoverWidth,
      left,
      ...(openBelow
        ? { top: y + 12 }
        : { bottom: window.innerHeight - y + 12 }),
    })
  }, [pickerAnchor, setPickerPlace])

  useEffect(() => {
    if (!pickerAnchor || pickerItems.length <= 1) {
      setPopoverCoords(null)
      return
    }

    updatePopoverPosition()
    const stageEl = stageRef.current
    stageEl?.addEventListener("scroll", updatePopoverPosition, {
      passive: true,
    })
    window.addEventListener("resize", updatePopoverPosition)

    return () => {
      stageEl?.removeEventListener("scroll", updatePopoverPosition)
      window.removeEventListener("resize", updatePopoverPosition)
    }
  }, [pickerAnchor, pickerItems.length, updatePopoverPosition])

  const handleOpenItem = (itemId, place = null) => {
    const resolvedPlace =
      place ?? LedsClient.parsePositiveInt(items[itemId]?.place)
    if (resolvedPlace) {
      setLastOpenedPlace(resolvedPlace)
    }
    setActiveWorkId(itemId)
    if (isModal && onCloseModal) {
      onCloseModal()
    }
  }

  const handleSelectPlace = (place) => {
    const placeItems = itemsByPlace.get(place) || []
    if (placeItems.length === 1) {
      setPickerPlace(null)
      handleOpenItem(placeItems[0].id, place)
      return
    }
    if (placeItems.length > 1) {
      setLastOpenedPlace(place)
      setPickerPlace((prev) => (prev === place ? null : place))
    }
  }

  const activeCount = ledState.activeLeds.length
  const activeCountLabel =
    activeCount === 1
      ? t("{{count}} active LED", { count: activeCount })
      : t("{{count}} active LEDs", { count: activeCount })

  const outOfBoundsLabel =
    ledState.outOfBoundsCount === 1
      ? t("{{count}} position exceeds the configured LED count ({{total}})", {
          count: ledState.outOfBoundsCount,
          total: ledState.totalLeds,
        })
      : t("{{count}} positions exceed the configured LED count ({{total}})", {
          count: ledState.outOfBoundsCount,
          total: ledState.totalLeds,
        })

  const categoryColor = rgbToCss(ledsColors?.categories, "0,150,0")
  const creatorColor = rgbToCss(ledsColors?.creators, "0,0,130")
  const workColor = rgbToCss(ledsColors?.work, "255,0,0")

  return (
    <>
      <div className="shelf-simulator-toolbar">
        <div className="shelf-simulator-title-group">
          {!isModal && (
            <>
              <FontAwesomeIcon
                icon={faLayerGroup}
                className="text-muted"
                aria-hidden="true"
              />
              <span className="shelf-simulator-title">
                {t("Virtual shelves")}
              </span>
            </>
          )}
          <span className="shelf-simulator-badge">
            {shelfConfig.shelves} × {shelfConfig.ledsPerShelf}
          </span>
          {activeCount > 0 && (
            <span className="shelf-simulator-badge shelf-simulator-badge-active">
              {activeCountLabel}
            </span>
          )}
        </div>

        <div className="shelf-simulator-legend" aria-hidden="true">
          <span className="shelf-legend-item">
            <span
              className="shelf-legend-dot"
              style={{ backgroundColor: categoryColor }}
            />
            <span>{t(terminology.categories)}</span>
          </span>
          <span className="shelf-legend-item">
            <span
              className="shelf-legend-dot"
              style={{ backgroundColor: creatorColor }}
            />
            <span>{t(terminology.creators || terminology.creator)}</span>
          </span>
          <span className="shelf-legend-item">
            <span
              className="shelf-legend-dot"
              style={{ backgroundColor: workColor }}
            />
            <span>{t("Selection")}</span>
          </span>
        </div>

        {!isModal && (
          <div className="shelf-simulator-actions">
            <button
              type="button"
              className="shelf-action-btn"
              onClick={() => setShowShelfModal(true)}
              title={t("Expand view")}
              aria-label={t("Expand view")}
            >
              <FontAwesomeIcon icon={faExpand} />
            </button>
            <button
              type="button"
              className="shelf-action-btn"
              onClick={() => setShowShelfSimulator(false)}
              title={t("Close")}
              aria-label={t("Close")}
            >
              <FontAwesomeIcon icon={faTimes} />
            </button>
          </div>
        )}
      </div>

      <div
        className="shelf-simulator-workspace"
        onMouseLeave={() => setHoveredPlace(null)}
      >
        <div
          ref={stageRef}
          className="shelf-simulator-stage"
          onClick={() => {
            if (pickerPlace !== null) {
              setPickerPlace(null)
            }
          }}
        >
          <div
            ref={wrapperRef}
            className="shelf-cabinet-wrapper"
            style={
              !isModal && cabinetWidth !== null
                ? { width: `${cabinetWidth}px` }
                : undefined
            }
          >
            <ShelfCabinetSvg
              shelves={shelfConfig.shelves}
              ledsPerShelf={shelfConfig.ledsPerShelf}
              compartments={shelfConfig.compartments}
              ledsPerMeter={shelfConfig.ledsPerMeter}
              mediaType={mediaType}
              activeLeds={ledState.activeLeds}
              inspectedPlace={pickerPlace ?? inspectedPlace}
              onHoverPlace={setHoveredPlace}
              onSelectPlace={handleSelectPlace}
            />
          </div>
        </div>

        {pickerLed &&
          pickerItems.length > 1 &&
          popoverCoords &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className={`shelf-led-popover${isModal ? " in-modal" : ""}`}
              style={popoverCoords}
              onClick={(e) => e.stopPropagation()}
              onMouseEnter={() => setHoveredPlace(pickerLed.place)}
            >
              <div className="shelf-led-popover-header">
                <span className="shelf-inspector-location">
                  <span
                    className="shelf-legend-dot"
                    style={{
                      backgroundColor: getScreenLedColors(
                        pickerLed.r,
                        pickerLed.g,
                        pickerLed.b,
                      ).rgb,
                    }}
                  />
                  <span>
                    {t("Shelf {{shelf}}", {
                      shelf: pickerLed.shelfIndex + 1,
                    })}{" "}
                    · {t("LED {{led}}", { led: pickerLed.ledIndex + 1 })}
                  </span>
                </span>
                <button
                  type="button"
                  className="shelf-popover-close-btn"
                  onClick={() => setPickerPlace(null)}
                  aria-label={t("Close")}
                >
                  <FontAwesomeIcon icon={faTimes} />
                </button>
              </div>
              <div className="shelf-led-popover-list">
                {pickerItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="shelf-led-popover-item"
                    onClick={() => handleOpenItem(item.id, pickerLed.place)}
                  >
                    <img
                      src={item.cover || placeholder}
                      alt=""
                      className="shelf-inspector-thumb"
                    />
                    <span className="shelf-inspector-item-text">
                      <strong>{item.title}</strong>
                      {item.creator && (
                        <span className="shelf-inspector-item-creator">
                          – {item.creator}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>,
            document.body,
          )}

        <div
          className={`shelf-inspector-bar${resizeHandlers ? " is-resizable" : ""}`}
          title={
            resizeHandlers
              ? t("Drag to resize, double-click to reset")
              : undefined
          }
          onPointerDown={resizeHandlers?.onPointerDown}
          onPointerMove={resizeHandlers?.onPointerMove}
          onPointerUp={resizeHandlers?.onPointerUp}
          onPointerCancel={resizeHandlers?.onPointerCancel}
          onLostPointerCapture={resizeHandlers?.onLostPointerCapture}
          onDoubleClick={resizeHandlers?.onDoubleClick}
        >
          {inspectedLed ? (
            <div className="shelf-inspector-content">
              <span className="shelf-inspector-location">
                <span
                  className="shelf-legend-dot"
                  style={{
                    backgroundColor: getScreenLedColors(
                      inspectedLed.r,
                      inspectedLed.g,
                      inspectedLed.b,
                    ).rgb,
                  }}
                />
                <span>
                  {t("Shelf {{shelf}}", { shelf: inspectedLed.shelfIndex + 1 })}{" "}
                  · {t("LED {{led}}", { led: inspectedLed.ledIndex + 1 })}
                </span>
                {inspectedLed.shelfIndex > 0 && (
                  <span className="shelf-inspector-global-pos">
                    (#{inspectedLed.place})
                  </span>
                )}
              </span>

              {previewItem ? (
                <div className="shelf-inspector-items">
                  <button
                    type="button"
                    className="shelf-inspector-item-btn"
                    onClick={() =>
                      handleOpenItem(previewItem.id, inspectedLed.place)
                    }
                  >
                    <img
                      src={previewItem.cover || placeholder}
                      alt=""
                      className="shelf-inspector-thumb"
                    />
                    <span className="shelf-inspector-item-text">
                      <strong>{previewItem.title}</strong>
                      {previewItem.creator && (
                        <span className="shelf-inspector-item-creator">
                          – {previewItem.creator}
                        </span>
                      )}
                    </span>
                  </button>
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      className="shelf-inspector-more"
                      onClick={() => setPickerPlace(inspectedLed.place)}
                    >
                      +{hiddenCount}
                    </button>
                  )}
                </div>
              ) : (
                <span className="shelf-inspector-hint">
                  {t("No item assigned to this LED")}
                </span>
              )}
            </div>
          ) : (
            <span className="shelf-inspector-hint">
              {activeCount > 0
                ? t("Hover a lit LED to preview, click to open")
                : t(
                    "Select a filter or open an item to illuminate the shelves",
                  )}
            </span>
          )}

          {ledState.outOfBoundsCount > 0 && (
            <span className="shelf-inspector-warning ms-auto">
              {outOfBoundsLabel}
            </span>
          )}

          {resizeHandlers && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label={t("Drag to resize, double-click to reset")}
              tabIndex={0}
              className="shelf-simulator-resize-handle"
              onKeyDown={resizeHandlers.onKeyDown}
            />
          )}
        </div>
      </div>
    </>
  )
}

export const ShelfSimulator = ({
  plugin,
  shelfConfig,
  mediaType = "vinyl",
  ledsColors,
  placeholder,
}) => {
  const { t } = useTranslation()
  const showShelfSimulator = useAppStore((s) => s.showShelfSimulator)
  const showShelfModal = useAppStore((s) => s.showShelfModal)
  const setShowShelfModal = useAppStore((s) => s.setShowShelfModal)
  const activeWorkId = useAppStore((s) => s.activeWorkId)
  const [pickerPlace, setPickerPlace] = useState(null)
  const [lastOpenedPlace, setLastOpenedPlace] = useState(null)
  const [panelHeight, setPanelHeight] = useState(null)
  const [isResizing, setIsResizing] = useState(false)
  const panelRef = useRef(null)
  const dragStateRef = useRef(null)

  const clampPanelHeight = (height) => {
    const maxHeight = Math.max(
      MIN_PANEL_HEIGHT,
      Math.round(window.innerHeight * MAX_PANEL_VIEWPORT_RATIO),
    )
    return Math.min(maxHeight, Math.max(MIN_PANEL_HEIGHT, Math.round(height)))
  }

  const handleResizePointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    if (e.target.closest("button")) return
    if (!panelRef.current) return
    e.preventDefault()
    setPickerPlace(null)
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStateRef.current = {
      startY: e.clientY,
      startHeight: panelRef.current.getBoundingClientRect().height,
    }
    setIsResizing(true)
  }

  const handleResizePointerMove = (e) => {
    if (!dragStateRef.current) return
    const deltaY = e.clientY - dragStateRef.current.startY
    setPanelHeight(clampPanelHeight(dragStateRef.current.startHeight + deltaY))
  }

  const handleResizePointerEnd = () => {
    if (!dragStateRef.current) return
    dragStateRef.current = null
    setIsResizing(false)
  }

  const handleResizeKeyDown = (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return
    if (!panelRef.current) return
    e.preventDefault()
    setPickerPlace(null)
    const currentHeight = panelRef.current.getBoundingClientRect().height
    const delta =
      e.key === "ArrowDown" ? KEYBOARD_RESIZE_STEP : -KEYBOARD_RESIZE_STEP
    setPanelHeight(clampPanelHeight(currentHeight + delta))
  }

  const handleResizeDoubleClick = (e) => {
    if (e.target.closest("button")) return
    setPickerPlace(null)
    setPanelHeight(null)
  }

  const resizeHandlers = {
    onPointerDown: handleResizePointerDown,
    onPointerMove: handleResizePointerMove,
    onPointerUp: handleResizePointerEnd,
    onPointerCancel: handleResizePointerEnd,
    onLostPointerCapture: handleResizePointerEnd,
    onDoubleClick: handleResizeDoubleClick,
    onKeyDown: handleResizeKeyDown,
  }

  // Dismiss any stale multi-item popover when locating an open work
  useEffect(() => {
    if (showShelfModal && activeWorkId != null) {
      setPickerPlace(null)
    }
  }, [showShelfModal, activeWorkId])

  if (!shelfConfig) return null

  const panelStyle =
    panelHeight !== null
      ? {
          height: `${panelHeight}px`,
          maxHeight: `${MAX_PANEL_VIEWPORT_RATIO * 100}vh`,
        }
      : undefined

  return (
    <>
      {showShelfSimulator && !showShelfModal && (
        <section
          ref={panelRef}
          className={`shelf-simulator-panel${isResizing ? " is-resizing" : ""}`}
          style={panelStyle}
          aria-label={t("Virtual shelves")}
        >
          <ShelfSimulatorBody
            plugin={plugin}
            shelfConfig={shelfConfig}
            mediaType={mediaType}
            ledsColors={ledsColors}
            placeholder={placeholder}
            pickerPlace={pickerPlace}
            setPickerPlace={setPickerPlace}
            lastOpenedPlace={lastOpenedPlace}
            setLastOpenedPlace={setLastOpenedPlace}
            panelRef={panelRef}
            hasCustomHeight={panelHeight !== null}
            resizeHandlers={resizeHandlers}
          />
        </section>
      )}

      {showShelfModal && (
        <Modal
          show={true}
          onHide={() => setShowShelfModal(false)}
          className="shelf-simulator-modal"
          backdropClassName="shelf-simulator-modal-backdrop"
          scrollable
          fullscreen="sm-down"
          centered
        >
          <Modal.Header closeButton>
            <Modal.Title className="d-flex align-items-center gap-2 fs-6">
              <FontAwesomeIcon icon={faLayerGroup} />
              <span>{t("Virtual shelves")}</span>
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <ShelfSimulatorBody
              plugin={plugin}
              shelfConfig={shelfConfig}
              mediaType={mediaType}
              ledsColors={ledsColors}
              placeholder={placeholder}
              pickerPlace={pickerPlace}
              setPickerPlace={setPickerPlace}
              lastOpenedPlace={lastOpenedPlace}
              setLastOpenedPlace={setLastOpenedPlace}
              isModal={true}
              onCloseModal={() => setShowShelfModal(false)}
            />
          </Modal.Body>
          <Modal.Footer>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowShelfModal(false)}
            >
              {t("Close")}
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </>
  )
}
