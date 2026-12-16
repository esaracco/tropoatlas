import React from "react"
import { useTranslation } from "react-i18next"
import { Tabs, Tab, Button } from "react-bootstrap"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faInfoCircle,
  faExclamationTriangle,
} from "@fortawesome/free-solid-svg-icons"
import { useCollectionStore } from "@tropo/core"
import processString from "react-process-string"

// Placeholder widths mimicking varied track title lengths while loading
const SKELETON_TRACK_WIDTHS = ["58%", "72%", "46%", "65%", "52%", "60%"]

const getTracks = (tracklist, prefix = "track") => {
  if (!tracklist || !Array.isArray(tracklist) || tracklist.length === 0) {
    return null
  }

  const elements = tracklist.flatMap((item, index) => {
    const key = `${prefix}-${index}-${item.position || ""}`

    switch (item.type_) {
      case "heading":
        return (
          <li key={key} className="heading">
            <b>{item.title}</b>
          </li>
        )
      case "index":
        return getTracks(item.sub_tracks, `${key}-sub`) || []
      case "track":
        return (
          <li
            key={key}
            className="track-item d-flex align-items-baseline gap-2"
          >
            <div className="position text-secondary" style={{ width: "2rem" }}>
              {item.position}
            </div>
            <div className="title text-truncate flex-grow-1">{item.title}</div>
            {item.duration && (
              <div
                className="duration text-secondary"
                style={{ width: "3.5rem" }}
              >
                <small>{item.duration}</small>
              </div>
            )}
          </li>
        )
      default:
        return []
    }
  })
  return elements.length > 0 ? elements : null
}

export const ExtraTabs = ({ instanceId, detailsState }) => {
  const { t } = useTranslation()
  const release = useCollectionStore((s) => s.items[instanceId])
  if (!release) return null

  const renderNotes = () => {
    if (!release.notes && !release.globalNotes) return null
    const config = [
      {
        regex: /\[([^\]]+)\]\(([^)]+)\)/g,
        fn: (k, r) => (
          <a key={k} href={r[2]} rel="noopener noreferrer" target="_blank">
            {r[1]}
          </a>
        ),
      },
      {
        regex: /\r\n\r\n|\n\n/g,
        fn: (k) => <p key={k} />,
      },
      {
        regex: /\r\n|\n/g,
        fn: (k) => <br key={k} />,
      },
      {
        regex: /\[(.+):\]/g,
        fn: (k, r) => <b key={k}>{r[1]}:</b>,
      },
    ]

    if (release.notes && release.globalNotes) {
      return (
        <>
          <div>
            {t("This copy")} ({release.country}
            {release.year ? " " + release.year : ""}) :
          </div>
          <div className="release" style={{ whiteSpace: "pre-wrap" }}>
            {processString(config)(release.notes)}
          </div>
          <br />
          <div>{t("General informations")} :</div>
          <div className="master" style={{ whiteSpace: "pre-wrap" }}>
            {processString(config)(release.globalNotes)}
          </div>
        </>
      )
    }

    return (
      <div style={{ whiteSpace: "pre-wrap" }}>
        {processString(config)(
          release.notes ? release.notes : release.globalNotes,
        )}
      </div>
    )
  }

  const renderedTracks = getTracks(release.tracklist)
  const renderedNotes = renderNotes()
  const detailsStatus = detailsState?.status || "idle"
  const loadingDetails = detailsStatus === "loading" && !renderedTracks
  const detailsOffline = detailsStatus === "offline" && !renderedTracks
  const detailsError = detailsStatus === "error" && !renderedTracks

  return (
    <Tabs
      defaultActiveKey={
        renderedTracks ||
        loadingDetails ||
        detailsOffline ||
        detailsError ||
        !renderedNotes
          ? "work-tracks"
          : "work-infos"
      }
    >
      <Tab eventKey="work-tracks" title={t("Tracks")} className="work-tracks">
        {loadingDetails && (
          <ul
            className="work-skeleton-tracks"
            role="status"
            aria-label={t("Loading details...")}
          >
            {SKELETON_TRACK_WIDTHS.map((width, idx) => (
              <li key={idx} className="work-skeleton-track" aria-hidden="true">
                <span className="work-skeleton work-skeleton-track-pos" />
                <span
                  className="work-skeleton work-skeleton-track-title"
                  style={{ width }}
                />
                <span className="work-skeleton work-skeleton-track-dur" />
              </li>
            ))}
          </ul>
        )}
        {detailsOffline && (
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
        {detailsError && (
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
        {!loadingDetails &&
          !detailsOffline &&
          !detailsError &&
          !renderedTracks && (
            <div className="description-empty">
              <FontAwesomeIcon icon={faInfoCircle} />
              <span>{t("No tracks available.")}</span>
            </div>
          )}
        {renderedTracks && <ul>{renderedTracks}</ul>}
      </Tab>
      {renderedNotes && (
        <Tab eventKey="work-infos" title={t("Info")} className="work-infos">
          {renderedNotes}
        </Tab>
      )}
    </Tabs>
  )
}

export default ExtraTabs
