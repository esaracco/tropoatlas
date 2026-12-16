import React from "react"
import { useTranslation } from "react-i18next"
import { Tabs, Tab, Spinner, Button } from "react-bootstrap"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faInfoCircle,
  faExclamationTriangle,
} from "@fortawesome/free-solid-svg-icons"
import { useCollectionStore } from "@tropo/core"

// Placeholder widths mimicking paragraph lines while loading
const SKELETON_LINE_WIDTHS = ["100%", "96%", "92%", "98%", "65%"]

export const ExtraTabs = ({ instanceId, detailsState }) => {
  const { t } = useTranslation()
  const work = useCollectionStore((s) => s.items[instanceId])
  if (!work) return null

  const detailsStatus = detailsState?.status || "idle"
  const loadingDetails = detailsStatus === "loading"
  const detailsOffline = detailsStatus === "offline"
  const detailsError = detailsStatus === "error"

  // Determine external enrichment source if available
  const sourceInfo = (() => {
    if (work.wikipediaUrl) {
      return { label: t("Wikipedia"), url: work.wikipediaUrl }
    }
    if (work.bnfUrl) {
      return { label: t("BnF"), url: work.bnfUrl }
    }
    if (work.openLibraryUrl) {
      return { label: t("Open Library"), url: work.openLibraryUrl }
    }
    return null
  })()

  return (
    <Tabs defaultActiveKey="work-description">
      <Tab
        eventKey="work-description"
        title={t("Description")}
        className="work-description"
      >
        {loadingDetails && !work.description && (
          <div
            className="work-skeleton-lines"
            role="status"
            aria-label={t("Loading details...")}
          >
            {SKELETON_LINE_WIDTHS.map((width, idx) => (
              <span
                key={idx}
                className="work-skeleton work-skeleton-line"
                style={{ width }}
                aria-hidden="true"
              />
            ))}
          </div>
        )}
        {detailsOffline && !work.description && (
          <div className="description-notice">
            <FontAwesomeIcon icon={faInfoCircle} className="notice-icon" />
            <span className="flex-grow-1">
              {t("Details are unavailable offline.")}
            </span>
            {detailsState?.retry && (
              <Button
                variant="outline-secondary"
                size="sm"
                className="details-retry-btn"
                onClick={detailsState.retry}
              >
                {t("Retry")}
              </Button>
            )}
          </div>
        )}
        {detailsError && !work.description && (
          <div className="description-error">
            <FontAwesomeIcon
              icon={faExclamationTriangle}
              className="error-icon"
            />
            <span className="flex-grow-1">{t("Could not load details.")}</span>
            {detailsState?.retry && (
              <Button
                variant="outline-secondary"
                size="sm"
                className="details-retry-btn"
                onClick={detailsState.retry}
              >
                {t("Retry")}
              </Button>
            )}
          </div>
        )}
        {work.wikipediaUrl && work.wikipediaExact === false && (
          <div className="description-notice">
            <FontAwesomeIcon icon={faInfoCircle} className="notice-icon" />
            <span>
              {t(
                'This description is from the related article "{{title}}" and may not directly summarize the work.',
                {
                  title: work.wikipediaTitle || t("related topic"),
                },
              )}
            </span>
          </div>
        )}
        {work.description && (
          <div style={{ whiteSpace: "pre-wrap", fontSize: "0.9rem" }}>
            {work.description}
          </div>
        )}
        {work.description && loadingDetails && (
          <div
            className="description-source description-enriching"
            role="status"
          >
            <Spinner animation="border" size="sm" />
            <span>{t("Loading details...")}</span>
          </div>
        )}
        {work.description && !loadingDetails && sourceInfo && (
          <div className="description-source">
            <a
              href={sourceInfo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="description-source-link"
            >
              <span>
                {t("Source: {{source}}", { source: sourceInfo.label })}
              </span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        )}
        {!loadingDetails &&
          !detailsOffline &&
          !detailsError &&
          !work.description && (
            <div className="description-empty">
              <FontAwesomeIcon icon={faInfoCircle} />
              <span>{t("No description available.")}</span>
            </div>
          )}
      </Tab>
    </Tabs>
  )
}

export default ExtraTabs
