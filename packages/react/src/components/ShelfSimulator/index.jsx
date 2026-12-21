import React, { useMemo, useState, useEffect, useRef, useCallback } from "react"
import { createPortal } from "react-dom"
import { Modal, Button } from "react-bootstrap"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faLayerGroup,
  faExpand,
  faUpRightFromSquare,
  faWindowRestore,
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
const POPUP_WINDOW_NAME = "tropo-shelf-simulator"
const POPUP_MAX_WIDTH = 1100
const POPUP_MAX_HEIGHT = 720

// Copy stylesheets, inline styles, and favicons into a detached popup window
const copyHeadStyles = (sourceDoc, targetDoc) => {
  targetDoc.head
    .querySelectorAll('link[rel="stylesheet"], link[rel*="icon"], style')
    .forEach((node) => node.remove())

  sourceDoc.head
    .querySelectorAll('link[rel="stylesheet"], link[rel*="icon"], style')
    .forEach((node) => {
      if (node.tagName === "LINK") {
        const link = targetDoc.createElement("link")
        link.rel = node.rel
        link.href = node.href
        if (node.media) link.media = node.media
        if (node.type) link.type = node.type
        targetDoc.head.appendChild(link)
      } else {
        const style = targetDoc.createElement("style")
        if (node.textContent) {
          style.textContent = node.textContent
        } else if (node.sheet) {
          try {
            style.textContent = Array.from(node.sheet.cssRules)
              .map((rule) => rule.cssText)
              .join("\n")
          } catch {
            // Ignore cross-origin stylesheet access errors
          }
        }
        targetDoc.head.appendChild(style)
      }
    })
}

const syncThemeAttribute = (sourceDoc, targetDoc) => {
  const theme = sourceDoc.documentElement.getAttribute("data-theme")
  if (theme) {
    targetDoc.documentElement.setAttribute("data-theme", theme)
  } else {
    targetDoc.documentElement.removeAttribute("data-theme")
  }
}

const rgbToCss = (rgbStr, fallback = "255,255,255") => {
  const parsed =
    LedsClient.parseColor(rgbStr) || LedsClient.parseColor(fallback)
  if (!parsed) return "rgb(255, 255, 255)"
  return getScreenLedColors(parsed.r, parsed.g, parsed.b).rgb
}

// Reusable shelf simulator body shared by panel, modal, and detached popup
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
  isDetached = false,
  onCloseModal,
  onDetach,
  onDock,
  onCloseDetached,
  locateRequestCount = 0,
  targetDocument = null,
}) => {
  const { t } = useTranslation()
  const terminology = getPluginTerminology(plugin)
  const ledCommands = useAppStore((s) => s.ledCommands)
  const activeWorkId = useAppStore((s) => s.activeWorkId)
  const setActiveWorkId = useAppStore((s) => s.setActiveWorkId)
  const setShowShelfSimulator = useAppStore((s) => s.setShowShelfSimulator)
  const setShowShelfModal = useAppStore((s) => s.setShowShelfModal)
  const items = useCollectionStore((s) => s.items)

  const ownerDocument =
    targetDocument || (typeof document !== "undefined" ? document : null)
  const ownerWindow =
    ownerDocument?.defaultView ||
    (typeof window !== "undefined" ? window : null)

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
    if (isModal || !ownerWindow) return

    const updateCabinetWidth = () => {
      const stageEl = stageRef.current
      const panelEl = panelRef?.current
      if (!stageEl || !panelEl) return

      const stageStyle = ownerWindow.getComputedStyle(stageEl)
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
          ownerWindow.getComputedStyle(panelEl).maxHeight,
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
    const ResizeObserverCtor =
      ownerWindow.ResizeObserver ||
      (typeof ResizeObserver !== "undefined" ? ResizeObserver : null)
    const observer =
      ResizeObserverCtor && stageEl
        ? new ResizeObserverCtor(updateCabinetWidth)
        : null
    if (observer && stageEl) {
      observer.observe(stageEl)
    }
    ownerWindow.addEventListener("resize", updateCabinetWidth)

    return () => {
      observer?.disconnect()
      ownerWindow.removeEventListener("resize", updateCabinetWidth)
    }
  }, [isModal, panelRef, hasCustomHeight, aspectRatio, ownerWindow])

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

  // Scroll stage directly to the active work shelf when opened or located
  useEffect(() => {
    if (
      activeWorkShelfIndex === null ||
      activeWorkLedIndex === null ||
      !ownerWindow
    ) {
      return
    }

    const frameId = ownerWindow.requestAnimationFrame(() => {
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

    return () => ownerWindow.cancelAnimationFrame(frameId)
  }, [
    activeWorkShelfIndex,
    activeWorkLedIndex,
    shelfConfig.shelves,
    shelfConfig.ledsPerShelf,
    shelfConfig.ledsPerMeter,
    mediaType,
    ownerWindow,
    locateRequestCount,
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
    if (
      !pickerAnchor ||
      !wrapperRef.current ||
      !stageRef.current ||
      !ownerWindow
    ) {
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

    const popoverWidth = Math.min(290, ownerWindow.innerWidth - 24)
    const left = Math.max(
      12,
      Math.min(
        x - popoverWidth / 2,
        ownerWindow.innerWidth - popoverWidth - 12,
      ),
    )
    const openBelow = ownerWindow.innerHeight - y >= 210

    setPopoverCoords({
      width: popoverWidth,
      left,
      ...(openBelow
        ? { top: y + 12 }
        : { bottom: ownerWindow.innerHeight - y + 12 }),
    })
  }, [pickerAnchor, setPickerPlace, ownerWindow])

  useEffect(() => {
    if (!pickerAnchor || pickerItems.length <= 1 || !ownerWindow) {
      setPopoverCoords(null)
      return
    }

    updatePopoverPosition()
    const stageEl = stageRef.current
    stageEl?.addEventListener("scroll", updatePopoverPosition, {
      passive: true,
    })
    ownerWindow.addEventListener("resize", updatePopoverPosition)

    return () => {
      stageEl?.removeEventListener("scroll", updatePopoverPosition)
      ownerWindow.removeEventListener("resize", updatePopoverPosition)
    }
  }, [pickerAnchor, pickerItems.length, updatePopoverPosition, ownerWindow])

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
    if (isDetached) {
      window.focus()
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
          <FontAwesomeIcon
            icon={faLayerGroup}
            className="text-muted"
            aria-hidden="true"
          />
          <span className="shelf-simulator-title">{t("Virtual shelves")}</span>
          <span className="shelf-simulator-badge">
            {shelfConfig.shelves} × {shelfConfig.ledsPerShelf}
          </span>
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

        <div className="shelf-simulator-actions">
          {!isDetached && onDetach && (
            <button
              type="button"
              className="shelf-action-btn shelf-action-detach"
              onClick={onDetach}
              title={t("Open in popup window")}
              aria-label={t("Open in popup window")}
            >
              <FontAwesomeIcon icon={faUpRightFromSquare} />
            </button>
          )}
          {!isModal && !isDetached && (
            <button
              type="button"
              className="shelf-action-btn"
              onClick={() => setShowShelfModal(true)}
              title={t("Expand view")}
              aria-label={t("Expand view")}
            >
              <FontAwesomeIcon icon={faExpand} />
            </button>
          )}
          {isDetached && onDock && (
            <button
              type="button"
              className="shelf-action-btn"
              onClick={onDock}
              title={t("Dock panel")}
              aria-label={t("Dock panel")}
            >
              <FontAwesomeIcon icon={faWindowRestore} />
            </button>
          )}
          <button
            type="button"
            className="shelf-action-btn"
            onClick={() => {
              if (isDetached) {
                onCloseDetached?.()
              } else if (isModal) {
                onCloseModal?.()
              } else {
                setShowShelfSimulator(false)
              }
            }}
            title={t("Close")}
            aria-label={t("Close")}
          >
            <FontAwesomeIcon icon={faTimes} />
          </button>
        </div>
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
          ownerDocument?.body &&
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
            ownerDocument.body,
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
                  · {t("LED {{led}}", { led: inspectedLed.place })}
                </span>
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

          {isModal && onCloseModal && (
            <Button
              variant="secondary"
              size="sm"
              className="shelf-inspector-close-btn"
              onClick={onCloseModal}
            >
              {t("Close")}
            </Button>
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
  const setShowShelfSimulator = useAppStore((s) => s.setShowShelfSimulator)
  const showShelfModal = useAppStore((s) => s.showShelfModal)
  const setShowShelfModal = useAppStore((s) => s.setShowShelfModal)
  const activeWorkId = useAppStore((s) => s.activeWorkId)
  const [pickerPlace, setPickerPlace] = useState(null)
  const [lastOpenedPlace, setLastOpenedPlace] = useState(null)
  const [panelHeight, setPanelHeight] = useState(null)
  const [isResizing, setIsResizing] = useState(false)
  const [detachedWindow, setDetachedWindow] = useState(null)
  const [locateRequestCount, setLocateRequestCount] = useState(0)
  const panelRef = useRef(null)
  const detachedPanelRef = useRef(null)
  const detachedWinRef = useRef(null)
  const dragStateRef = useRef(null)

  const closePopupWindow = useCallback(() => {
    const popup = detachedWinRef.current
    detachedWinRef.current = null
    setDetachedWindow(null)
    if (popup && !popup.closed) {
      popup.close()
    }
  }, [])

  const handleDetach = () => {
    const existing = detachedWinRef.current
    if (existing && !existing.closed) {
      existing.focus()
      return
    }

    const width = Math.min(
      POPUP_MAX_WIDTH,
      Math.round(window.screen.availWidth * 0.72),
    )
    const height = Math.min(
      POPUP_MAX_HEIGHT,
      Math.round(window.screen.availHeight * 0.65),
    )
    const left = Math.round(
      window.screenX + Math.max(0, (window.outerWidth - width) / 2),
    )
    const top = Math.round(
      window.screenY + Math.max(0, (window.outerHeight - height) / 2),
    )
    const features = [
      "popup=yes",
      `width=${width}`,
      `height=${height}`,
      `left=${left}`,
      `top=${top}`,
      "resizable=yes",
      "scrollbars=no",
    ].join(",")

    const popup = window.open("", POPUP_WINDOW_NAME, features)
    if (!popup) return

    const popupDoc = popup.document
    popupDoc.documentElement.lang = document.documentElement.lang || "en"
    syncThemeAttribute(document, popupDoc)
    popupDoc.title = document.title
      ? `${t("Virtual shelves")} – ${document.title}`
      : t("Virtual shelves")
    copyHeadStyles(document, popupDoc)

    popupDoc.body.innerHTML = ""
    popupDoc.body.className = "shelf-simulator-detached-body"
    const container = popupDoc.createElement("div")
    popupDoc.body.appendChild(container)

    detachedWinRef.current = popup
    setPickerPlace(null)
    setShowShelfModal(false)
    setShowShelfSimulator(true)
    setDetachedWindow({ win: popup, container })
    popup.focus()
  }

  // Re-dock when the detached popup is closed
  const handleDock = () => {
    setPickerPlace(null)
    closePopupWindow()
  }

  // Close both the detached popup and the simulator completely
  const handleCloseDetached = () => {
    setPickerPlace(null)
    setShowShelfSimulator(false)
    closePopupWindow()
  }

  // Synchronize theme, title, and close lifecycle of the detached popup
  useEffect(() => {
    if (!detachedWindow) return

    const { win: popup } = detachedWindow
    const popupDoc = popup.document

    popupDoc.title = document.title
      ? `${t("Virtual shelves")} – ${document.title}`
      : t("Virtual shelves")
    syncThemeAttribute(document, popupDoc)

    const themeObserver = new MutationObserver(() => {
      if (!popup.closed) {
        syncThemeAttribute(document, popupDoc)
      }
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    })

    // Re-dock automatically when the user closes the popup window
    const handlePopupClosed = () => {
      if (detachedWinRef.current !== popup) return
      detachedWinRef.current = null
      setPickerPlace(null)
      setDetachedWindow(null)
    }

    const handleParentUnload = () => {
      if (!popup.closed) {
        popup.close()
      }
    }

    popup.addEventListener("pagehide", handlePopupClosed)
    popup.addEventListener("beforeunload", handlePopupClosed)
    window.addEventListener("beforeunload", handleParentUnload)

    return () => {
      themeObserver.disconnect()
      popup.removeEventListener("pagehide", handlePopupClosed)
      popup.removeEventListener("beforeunload", handlePopupClosed)
      window.removeEventListener("beforeunload", handleParentUnload)
    }
  }, [detachedWindow, t])

  // Close detached popup if simulator is toggled off from the main app
  useEffect(() => {
    if (!showShelfSimulator && detachedWinRef.current) {
      closePopupWindow()
    }
  }, [showShelfSimulator, closePopupWindow])

  // Focus and recenter detached popup instead of opening a redundant modal
  useEffect(() => {
    if (showShelfModal && detachedWindow && !detachedWindow.win.closed) {
      detachedWindow.win.focus()
      setLocateRequestCount((count) => count + 1)
      setShowShelfModal(false)
    }
  }, [showShelfModal, detachedWindow, setShowShelfModal])

  // Ensure popup is closed if the simulator component unmounts
  useEffect(() => () => closePopupWindow(), [closePopupWindow])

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

  const isDetachedActive = Boolean(detachedWindow && !detachedWindow.win.closed)

  return (
    <>
      {showShelfSimulator && !showShelfModal && !isDetachedActive && (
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
            onDetach={handleDetach}
          />
        </section>
      )}

      {showShelfModal && !isDetachedActive && (
        <Modal
          show={true}
          onHide={() => setShowShelfModal(false)}
          className="shelf-simulator-modal"
          backdropClassName="shelf-simulator-modal-backdrop"
          aria-label={t("Virtual shelves")}
          scrollable
          fullscreen="sm-down"
          centered
        >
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
              onDetach={handleDetach}
            />
          </Modal.Body>
        </Modal>
      )}

      {isDetachedActive &&
        createPortal(
          <section
            ref={detachedPanelRef}
            className="shelf-simulator-detached"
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
              panelRef={detachedPanelRef}
              hasCustomHeight={true}
              isDetached={true}
              onDock={handleDock}
              onCloseDetached={handleCloseDetached}
              locateRequestCount={locateRequestCount}
              targetDocument={detachedWindow.win.document}
            />
          </section>,
          detachedWindow.container,
        )}
    </>
  )
}
