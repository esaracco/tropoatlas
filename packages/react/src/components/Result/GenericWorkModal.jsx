import React, { useEffect, useState, useRef, useMemo } from "react"
import {
  useAppStore,
  useCollectionStore,
  getItem,
  setLargeItem,
  setItem,
  formatRating,
  cleanPrice,
  getPluginTerminology,
  normalizeCategoryKey,
  buildCanonicalCategoryMap,
  alignCategories,
  isNetworkError,
  isNetworkOrAccessError,
  isServerAccessErrorStatus,
  getInFlightServerProbe,
  probeServerAccess,
} from "@tropo/core"
import { LedsClient } from "@tropo/leds"
import { useTranslation } from "react-i18next"
import { Modal, Button, Table, Form, InputGroup } from "react-bootstrap"
import { toast } from "react-toastify"

import ImageGallery from "react-image-gallery"
import "react-image-gallery/styles/image-gallery.css"
import { Rating } from "react-simple-star-rating"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faPen,
  faUser,
  faTimes,
  faLightbulb,
  faChevronLeft,
  faChevronRight,
  faCheck,
  faExpand,
  faCompress,
} from "@fortawesome/free-solid-svg-icons"

import ConfirmModal from "../../ConfirmModal/index.jsx"
import WorkCategoryButtons from "./WorkCategoryButtons"

import "./styles/WorkModal.css"

const SWIPE_MIN_DISTANCE = 60
const SWIPE_EDGE_MARGIN = 25
const SWIPE_EXCLUDED_SELECTOR =
  "input, textarea, select, [contenteditable='true'], .rating-container, .image-gallery"

const inFlightDetails = new Map()

// Fetch and cache item details once, persisting even if modal switches items
const fetchAndCacheItemDetails = (plugin, instanceId, release) => {
  const existing = inFlightDetails.get(instanceId)
  if (existing) return existing

  const request = plugin
    .getItemDetails(release)
    .then((updatedRelease) => {
      if (!updatedRelease) return
      const currentItems = useCollectionStore.getState().items
      const latestItem = currentItems?.[instanceId]
      if (!latestItem) return

      // Apply only fields changed by getItemDetails to preserve local edits
      const mergedItem = { ...latestItem }
      for (const [key, value] of Object.entries(updatedRelease)) {
        if (value !== release[key]) {
          mergedItem[key] = value
        }
      }

      const newItems = {
        ...currentItems,
        [instanceId]: mergedItem,
      }
      useCollectionStore.getState().setItems(newItems)
      setLargeItem("items", newItems)
    })
    .catch((err) => {
      console.warn("Could not enrich release details:", err)
      throw err
    })
    .finally(() => {
      inFlightDetails.delete(instanceId)
    })

  inFlightDetails.set(instanceId, request)
  return request
}

const WorkModalContent = ({
  instanceId,
  onClose,
  onNavigatePrev,
  onNavigateNext,
  navPosition,
  plugin,
  renderExtraTabs,
  placeholder,
  currency,
  shelfConfig,
  onRefreshLeds,
  renderHeaderDetails,
  renderExtraRows,
  isFullscreen,
  onToggleFullscreen,
  modalHandlersRef,
}) => {
  const terminology = getPluginTerminology(plugin)
  const canResetRating = plugin?.canResetRating ? plugin.canResetRating() : true
  const isOnline = useAppStore((s) => s.isOnline)
  const setShowShelfModal = useAppStore((s) => s.setShowShelfModal)
  const setItems = useCollectionStore((s) => s.setItems)
  const setCategories = useCollectionStore((s) => s.setCategories)
  const setFilter = useCollectionStore((s) => s.setFilter)
  const selectedCategories = useCollectionStore((s) => s.selected.categories)
  const releases = useCollectionStore((s) => s.items)
  const [count, setCount] = useState(0)

  const release = releases ? releases[instanceId] : null
  const publicRating = plugin?.getPublicRating
    ? plugin.getPublicRating(release)
    : null
  const formattedPublicRating =
    publicRating && publicRating.score > 0
      ? `${formatRating(
          publicRating.score,
          publicRating.max === 10 ? 1 : 2,
        )} / ${publicRating.max}`
      : null
  const supportsPublicRating = Boolean(plugin?.supportsPublicRating?.())
  const showPublicRatingRow =
    supportsPublicRating || Boolean(formattedPublicRating)
  const coverAspectRatio = plugin?.getCoverAspectRatio
    ? plugin.getCoverAspectRatio()
    : 1

  const [showConfirm, setShowConfirm] = useState(false)
  const pendingActionRef = useRef(null)
  const touchStartRef = useRef(null)
  const [formState, setFormState] = useState({
    rating: release?.rating ?? 0,
    place: release?.place ?? "",
    price: release?.price ?? "",
  })
  const canonicalCategoryMap = useMemo(
    () => buildCanonicalCategoryMap(releases),
    [releases],
  )
  const canonicalCategories = useMemo(
    () => alignCategories(release?.categories, canonicalCategoryMap),
    [release?.categories, canonicalCategoryMap],
  )
  const [formCategories, setFormCategories] = useState(
    () => canonicalCategories,
  )

  const isDetailed = plugin?.isItemDetailed
    ? plugin.isItemDetailed(release)
    : Boolean(release?.hasDetails)

  const [detailsStatus, setDetailsStatus] = useState(() => {
    if (!release || isDetailed) return "idle"
    return !isOnline ? "offline" : "loading"
  })
  const [detailsRetryCount, setDetailsRetryCount] = useState(0)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Enrich item details in background when modal opens
  useEffect(() => {
    if (!release || isDetailed) {
      setDetailsStatus("idle")
      return
    }

    if (!isOnline) {
      setDetailsStatus("offline")
      return
    }

    let isActive = true
    setDetailsStatus("loading")

    const loadDetails = async () => {
      // Wait for any in-flight reachability probe before issuing API calls
      const pendingProbe = getInFlightServerProbe()
      if (pendingProbe) {
        const access = await pendingProbe
        if (!access.reachable) {
          if (isActive) setDetailsStatus("offline")
          return
        }
      }

      try {
        await fetchAndCacheItemDetails(plugin, instanceId, release)
        if (isActive) {
          setDetailsStatus("idle")
        }
      } catch (err) {
        if (isNetworkOrAccessError(err)) {
          const access = await probeServerAccess()
          if (isActive) {
            setDetailsStatus(access.reachable ? "error" : "offline")
          }
          return
        }
        if (isActive) {
          setDetailsStatus("error")
        }
      }
    }

    loadDetails()

    return () => {
      isActive = false
    }
  }, [instanceId, isDetailed, isOnline, detailsRetryCount])

  // Re-check server reachability when retrying details from offline state
  const handleRetryDetails = async () => {
    if (!isOnline) {
      setDetailsStatus("loading")
      const access = await probeServerAccess()
      if (!access.reachable && isMountedRef.current) {
        setDetailsStatus("offline")
      }
      return
    }
    setDetailsRetryCount((c) => c + 1)
  }

  const { t } = useTranslation()
  const refIG = useRef(null)
  const customFields = getItem("customFieldsInfo") || {}
  let haveCustomFields =
    customFields.supportsPlace ||
    customFields.supportsPrice ||
    customFields.supportsCategories

  const targetCreators =
    Array.isArray(release?.creators) && release.creators.length > 0
      ? release.creators
      : [release?.creator].filter(Boolean)

  useEffect(() => {
    if (!release || targetCreators.length === 0 || !releases) {
      setCount(0)
      return
    }

    const creatorSet = new Set(targetCreators)
    let c = 0
    for (const key in releases) {
      const r = releases[key]
      const itemCreators =
        Array.isArray(r.creators) && r.creators.length > 0
          ? r.creators
          : [r.creator].filter(Boolean)

      if (itemCreators.some((creator) => creatorSet.has(creator))) {
        c++
      }
    }
    setCount(c)
  }, [release, releases])

  // METHOD handleIGClick()
  const handleIGClick = () => {
    if (refIG.current && refIG.current.toggleFullScreen) {
      refIG.current.toggleFullScreen()
    }
  }

  // METHOD getSaveActionInfo()
  const getSaveActionInfo = () => {
    const categories = Array.from(
      document.querySelectorAll(".WorkCategoryButtons tag .tagify__tag-text"),
      (t) => t.textContent.trim(),
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
    const releasesClone = { ...releases }
    const releaseClone = { ...releasesClone[instanceId] }
    const changes = {}

    const currentRating = formState.rating ?? 0
    const originalRating = releaseClone.rating ?? 0
    if (currentRating !== originalRating) {
      changes.rating = formState.rating
    }

    const currentPlace = String(formState.place ?? "").trim()
    const originalPlace = String(releaseClone.place ?? "").trim()
    if (currentPlace !== originalPlace) {
      changes.place = currentPlace
    }

    const currentPrice = cleanPrice(formState.price)
    const originalPrice = cleanPrice(releaseClone.price)
    if (currentPrice !== originalPrice) {
      changes.price = currentPrice
    }

    if (customFields.supportsCategories) {
      const currentCategories = categories.join(",")
      const originalCategories = canonicalCategories.join(",")
      if (currentCategories !== originalCategories) {
        changes.categories = categories
      }
    }

    return { releasesClone, release: releaseClone, changes }
  }

  // METHOD onSave()
  const onSave = async (keepOpen = false) => {
    const {
      releasesClone,
      release: releaseToUpdate,
      changes,
    } = getSaveActionInfo()

    if (!keepOpen) {
      onHideConfirm()
    }

    if (!Object.keys(changes).length) return

    // Optimistic UI update
    if (changes.categories) {
      releaseToUpdate.categories = changes.categories
    }
    const trimmedPlace = String(formState.place ?? "").trim()
    releasesClone[instanceId] = {
      ...releaseToUpdate,
      place: trimmedPlace,
      price: cleanPrice(formState.price),
      rating: formState.rating,
    }
    setItems(releasesClone)
    setLargeItem("items", releasesClone)

    if (changes.categories) {
      // Rebuild global categories list
      const allCategories = plugin.getCategories(releasesClone)
      setCategories(allCategories)
      setItem("categories", allCategories)
      // Keep matching selected categories aligned with canonical labels
      const canonicalByKey = new Map(
        allCategories.map((c) => [normalizeCategoryKey(c), c]),
      )
      const validCategories = Array.from(
        new Set(
          selectedCategories
            .map((s) => canonicalByKey.get(normalizeCategoryKey(s)))
            .filter(Boolean),
        ),
      )
      setFilter("categories", validCategories)
    }

    try {
      const updatedFields = await plugin.updateItem(releaseToUpdate, changes)
      // Persist any provider-returned metadata fields locally
      if (updatedFields && typeof updatedFields === "object") {
        const latestItems = useCollectionStore.getState().items
        const latestItem = latestItems?.[instanceId]
        if (latestItem) {
          const patchedItem = { ...latestItem }
          let hasPatch = false
          for (const [key, value] of Object.entries(updatedFields)) {
            if (patchedItem[key] !== value) {
              patchedItem[key] = value
              hasPatch = true
            }
          }
          if (hasPatch) {
            const patchedItems = {
              ...latestItems,
              [instanceId]: patchedItem,
            }
            useCollectionStore.getState().setItems(patchedItems)
            setLargeItem("items", patchedItems)
          }
        }
      }
      if (keepOpen) {
        toast.success(t("Changes saved"), { autoClose: 2000 })
      }
    } catch (e) {
      const hasSwController =
        typeof navigator !== "undefined" &&
        Boolean(navigator.serviceWorker?.controller)
      if (navigator.onLine === false) {
        toast.info(
          t(
            "You are offline. Your changes have been saved locally and will be synchronized when the connection is restored.",
          ),
          { autoClose: false },
        )
      } else if (isNetworkError(e) && hasSwController) {
        useAppStore.getState().setIsOnline(false)
        toast.info(
          t(
            "Server is unreachable. Your changes have been saved locally and will be synchronized when the connection is restored.",
          ),
          { autoClose: false },
        )
      } else if (
        isNetworkError(e) ||
        (isServerAccessErrorStatus(e?.status) && e.status !== 401)
      ) {
        useAppStore.getState().setIsOnline(false)
        console.error(e.message)
        toast.error(t("Server is unreachable or access is restricted."), {
          autoClose: false,
        })
      } else {
        console.error(e.message)
        toast.error(
          t(e.message) ||
            t("An error occurred while using the {{provider}} API!", {
              provider: plugin.getProviderInfo().name,
            }),
          { autoClose: false },
        )
      }
    }
  }

  // METHOD onHideConfirm()
  const onHideConfirm = () => {
    const nextAction = pendingActionRef.current || onClose
    pendingActionRef.current = null
    setShowConfirm(false)
    nextAction()
  }

  // Prompt before discarding unsaved edits on close or item navigation
  const requestAction = (actionFn) => {
    const { changes } = getSaveActionInfo()

    if (!Object.keys(changes).length) {
      actionFn()
      return
    }

    pendingActionRef.current = actionFn
    setShowConfirm(true)
  }

  // METHOD onHide()
  const onHide = () => requestAction(onClose)

  const requestActionRef = useRef(requestAction)
  requestActionRef.current = requestAction

  // Support Left/Right arrow keys to navigate between filtered items
  useEffect(() => {
    if (!onNavigatePrev && !onNavigateNext) return

    const handleKeyDown = (e) => {
      if (showConfirm || document.fullscreenElement) return
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return

      const activeTag = document.activeElement?.tagName
      const isEditable =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT" ||
        document.activeElement?.isContentEditable
      if (isEditable) return

      if (e.key === "ArrowLeft" && onNavigatePrev) {
        e.preventDefault()
        requestActionRef.current(onNavigatePrev)
      } else if (e.key === "ArrowRight" && onNavigateNext) {
        e.preventDefault()
        requestActionRef.current(onNavigateNext)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onNavigatePrev, onNavigateNext, showConfirm])

  // Record swipe origin unless started on screen edges or excluded controls
  const onTouchStart = (e) => {
    if (showConfirm || document.fullscreenElement) return
    if (!onNavigatePrev && !onNavigateNext) return
    if (e.touches.length !== 1) return

    const touch = e.touches[0]
    if (
      touch.clientX < SWIPE_EDGE_MARGIN ||
      touch.clientX > window.innerWidth - SWIPE_EDGE_MARGIN
    ) {
      touchStartRef.current = null
      return
    }

    if (e.target.closest(SWIPE_EXCLUDED_SELECTOR)) {
      touchStartRef.current = null
      return
    }

    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  // Navigate to previous or next item on a clear horizontal swipe
  const onTouchEnd = (e) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || e.changedTouches.length !== 1) return

    const touch = e.changedTouches[0]
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y

    if (
      Math.abs(deltaX) < SWIPE_MIN_DISTANCE ||
      Math.abs(deltaX) <= Math.abs(deltaY) * 1.5
    ) {
      return
    }

    if (deltaX < 0 && onNavigateNext) {
      requestAction(onNavigateNext)
    } else if (deltaX > 0 && onNavigatePrev) {
      requestAction(onNavigatePrev)
    }
  }

  const hasUnsavedChanges = (() => {
    if (!release) return false
    if ((formState.rating ?? 0) !== (release.rating ?? 0)) return true
    if (
      String(formState.place ?? "").trim() !==
      String(release.place ?? "").trim()
    ) {
      return true
    }
    if (cleanPrice(formState.price) !== cleanPrice(release.price)) return true
    if (customFields.supportsCategories) {
      const origCats = canonicalCategories.join(",")
      if (formCategories.join(",") !== origCats) return true
    }
    return false
  })()

  // METHOD onResetRating()
  const onResetRating = (e) => {
    e.stopPropagation()
    setFormState((prev) => ({ ...prev, rating: 0 }))
  }

  // METHOD onRatingClick()
  const onRatingClick = (value) =>
    setFormState((prev) => ({ ...prev, rating: value }))

  // METHOD onChange()
  const onChange = (e) => {
    const el = e.target
    setFormState((prev) => ({ ...prev, [el.dataset.field]: el.value }))
  }

  const savedPlaceNum = LedsClient.parsePositiveInt(release?.place)
  const canLocateOnShelf = Boolean(
    shelfConfig &&
    savedPlaceNum &&
    savedPlaceNum <= shelfConfig.shelves * shelfConfig.ledsPerShelf,
  )
  const canLocateHardware = Boolean(onRefreshLeds && isOnline && savedPlaceNum)
  const canLocate = canLocateOnShelf || canLocateHardware
  const locateLabel = canLocateOnShelf
    ? canLocateHardware
      ? t("Locate on shelves")
      : t("Locate on virtual shelves")
    : t("Locate with LED")
  const onLocate = () => {
    if (canLocateHardware) {
      onRefreshLeds()
    }
    if (canLocateOnShelf) {
      setShowShelfModal(true)
    }
  }

  const providerUrl =
    release?.externalUrl ||
    (plugin?.getItemExternalUrl ? plugin.getItemExternalUrl(release) : null)

  const fullscreenLabel = isFullscreen ? t("Exit fullscreen") : t("Fullscreen")

  modalHandlersRef.current = {
    onHide,
    onTouchStart,
    onTouchEnd,
    onTouchCancel: () => {
      touchStartRef.current = null
    },
  }

  // RENDER
  return (
    <>
      <ConfirmModal
        action={() => onSave(false)}
        show={showConfirm}
        setShow={onHideConfirm}
      >
        {t("Save changes?")}
      </ConfirmModal>
      <Modal.Header closeButton>
        <Modal.Title>
          <div className="modal-header-content">
            <div
              className="modal-icon"
              style={{ "--cover-aspect-ratio": coverAspectRatio }}
            >
              <ImageGallery
                ref={refIG}
                onClick={handleIGClick}
                showPlayButton={false}
                showThumbnails={false}
                items={[{ original: release.cover || placeholder }]}
              />
            </div>
            <div className="modal-header-info">
              <div className="work-title">{release.title}</div>
              {release.subtitle && (
                <div className="work-subtitle">{release.subtitle}</div>
              )}
              <div className="work-details">
                <div className="work-creator">
                  {[release.year, release.creator].filter(Boolean).join(" – ")}
                </div>
                {renderHeaderDetails ? renderHeaderDetails(release) : null}
                {count > 1 && (
                  <div>
                    <a
                      href="#"
                      onClick={() => {
                        setFilter("creators", targetCreators)
                        onHide()
                      }}
                      title={t("Show all {{count}} {{items}} by {{creator}}", {
                        count,
                        creator: release.creator,
                        items: t(terminology.items),
                      })}
                    >
                      <FontAwesomeIcon icon={faUser} /> <b>{count}</b>{" "}
                      <span>{t(terminology.items)}</span>
                    </a>
                  </div>
                )}
                <div className="rating-container">
                  <Rating
                    key={formState.rating}
                    size="20"
                    onClick={onRatingClick}
                    initialValue={formState.rating}
                  />
                  {canResetRating && formState.rating > 0 && (
                    <FontAwesomeIcon
                      icon={faTimes}
                      className="reset rating-reset"
                      onClick={onResetRating}
                      title={t("Reset rating")}
                      aria-label={t("Reset rating")}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </Modal.Title>
        <button
          type="button"
          className="work-modal-fullscreen-btn d-none d-sm-inline-flex"
          onClick={onToggleFullscreen}
          title={fullscreenLabel}
          aria-label={fullscreenLabel}
          aria-pressed={isFullscreen}
        >
          <FontAwesomeIcon icon={isFullscreen ? faCompress : faExpand} />
        </button>
      </Modal.Header>
      <Modal.Body>
        <Table borderless size="sm" className="work-meta-table">
          <tbody>
            {showPublicRatingRow && (
              <tr>
                <th>
                  {t(
                    publicRating?.label ||
                      terminology.communityRating ||
                      "Community rating",
                  )}
                </th>
                <td className="work-public-rating">
                  {formattedPublicRating ? (
                    <span
                      className="work-public-rating-value"
                      title={formattedPublicRating}
                    >
                      <span
                        className="work-public-rating-stars"
                        aria-hidden="true"
                      >
                        <Rating
                          readonly
                          allowFraction
                          allowTitleTag={false}
                          size={16}
                          initialValue={
                            (publicRating.score / publicRating.max) * 5
                          }
                        />
                      </span>
                      <span className="work-public-rating-score">
                        {formattedPublicRating}
                      </span>
                    </span>
                  ) : detailsStatus === "loading" ? (
                    <span
                      className="work-skeleton work-skeleton-rating"
                      role="status"
                      aria-label={t("Loading details...")}
                    />
                  ) : (
                    <span className="work-rating-empty">—</span>
                  )}
                </td>
              </tr>
            )}
            {customFields.supportsPlace && (
              <tr>
                <th>{t("Location")}</th>
                <td>
                  <InputGroup size="sm" className="place-input-group">
                    <InputGroup.Text className="place-icon-addon">
                      <FontAwesomeIcon icon={faPen} />
                    </InputGroup.Text>
                    <Form.Control
                      type="text"
                      className="place-control"
                      value={formState.place ?? ""}
                      placeholder={t("storage place")}
                      data-field="place"
                      onChange={onChange}
                    />
                    {canLocate && (
                      <Button
                        variant="secondary"
                        className="place-locate-btn"
                        onClick={onLocate}
                        title={locateLabel}
                        aria-label={locateLabel}
                      >
                        <FontAwesomeIcon icon={faLightbulb} />
                      </Button>
                    )}
                  </InputGroup>
                </td>
              </tr>
            )}
            {customFields.supportsPrice && (
              <tr>
                <th>{t("Purchasing price")}</th>
                <td>
                  <InputGroup size="sm" className="price-input-group">
                    <InputGroup.Text className="price-icon-addon">
                      <FontAwesomeIcon icon={faPen} />
                    </InputGroup.Text>
                    <Form.Control
                      type="text"
                      className="price-control"
                      value={formState.price ?? ""}
                      placeholder="0.00"
                      data-field="price"
                      onChange={onChange}
                    />
                    <InputGroup.Text className="price-currency-addon">
                      {currency || "$"}
                    </InputGroup.Text>
                  </InputGroup>
                </td>
              </tr>
            )}
            {customFields.supportsCategories && (
              <tr>
                <th>{t(terminology.categories)}</th>
                <td>
                  <WorkCategoryButtons
                    plugin={plugin}
                    closeModal={onHide}
                    categories={canonicalCategories}
                    onCategoriesChange={setFormCategories}
                  />
                </td>
              </tr>
            )}
            {renderExtraRows
              ? renderExtraRows(release, { onHide, setFilter })
              : null}
          </tbody>
        </Table>
        {haveCustomFields && <hr />}
        {renderExtraTabs
          ? renderExtraTabs(instanceId, release, {
              status: detailsStatus,
              retry: handleRetryDetails,
            })
          : null}
      </Modal.Body>
      <Modal.Footer className="work-modal-footer">
        <div className="work-modal-footer-left">
          {providerUrl && (
            <Button
              variant="outline-secondary"
              size="sm"
              href={providerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="provider-link-btn d-inline-flex align-items-center"
              title={t(terminology.viewOnProvider || "View on {{provider}}", {
                provider: plugin.getProviderInfo().name,
              })}
              aria-label={t(
                terminology.viewOnProvider || "View on {{provider}}",
                {
                  provider: plugin.getProviderInfo().name,
                },
              )}
            >
              <span className="provider-logo-wrapper">
                <img
                  alt={plugin.getProviderInfo().name}
                  className="provider-logo"
                  src={plugin.getProviderInfo().logo}
                />
              </span>
              <span className="provider-link-icon">↗</span>
            </Button>
          )}
        </div>

        {navPosition && (
          <div className="work-modal-nav">
            <Button
              variant="outline-secondary"
              size="sm"
              className="work-modal-nav-btn"
              disabled={!onNavigatePrev}
              onClick={() => onNavigatePrev && requestAction(onNavigatePrev)}
              title={t("Previous item")}
              aria-label={t("Previous item")}
            >
              <FontAwesomeIcon icon={faChevronLeft} />
            </Button>
            <span className="work-modal-nav-count">
              {navPosition.current} / {navPosition.total}
            </span>
            <Button
              variant="outline-secondary"
              size="sm"
              className="work-modal-nav-btn"
              disabled={!onNavigateNext}
              onClick={() => onNavigateNext && requestAction(onNavigateNext)}
              title={t("Next item")}
              aria-label={t("Next item")}
            >
              <FontAwesomeIcon icon={faChevronRight} />
            </Button>
          </div>
        )}

        <div className="work-modal-footer-actions">
          {hasUnsavedChanges ? (
            <Button
              variant="primary"
              size="sm"
              className="work-modal-save-btn"
              onClick={() => onSave(true)}
            >
              <FontAwesomeIcon icon={faCheck} />
              <span>{t("Save")}</span>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={onHide}>
              {t("Close")}
            </Button>
          )}
        </div>
      </Modal.Footer>
    </>
  )
}

// Keep the Modal shell mounted across item navigation to avoid flicker
export const GenericWorkModal = (props) => {
  const modalHandlersRef = useRef({})
  const [isFullscreen, setIsFullscreen] = useState(false)

  return (
    <Modal
      show={true}
      onHide={() => modalHandlersRef.current.onHide?.()}
      className="WorkModal"
      scrollable
      fullscreen={isFullscreen ? true : "sm-down"}
      onTouchStart={(e) => modalHandlersRef.current.onTouchStart?.(e)}
      onTouchEnd={(e) => modalHandlersRef.current.onTouchEnd?.(e)}
      onTouchCancel={() => modalHandlersRef.current.onTouchCancel?.()}
    >
      <WorkModalContent
        key={props.instanceId}
        {...props}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
        modalHandlersRef={modalHandlersRef}
      />
    </Modal>
  )
}
