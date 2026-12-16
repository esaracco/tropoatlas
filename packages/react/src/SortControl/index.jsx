import React from "react"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faArrowUp, faArrowDown } from "@fortawesome/free-solid-svg-icons"

import "./SortControl.css"

// COMPONENT SortControl
const SortControl = ({ items = {}, sort, onSortChange }) => {
  const { t } = useTranslation()
  const lastIndex = sort ? sort.lastIndexOf("_") : -1
  const rawSortBy = lastIndex !== -1 ? sort.substring(0, lastIndex) : ""
  const validKeys = Object.keys(items)
  const sortBy = validKeys.includes(rawSortBy) ? rawSortBy : validKeys[0] || ""
  const sortDirection =
    lastIndex !== -1 ? sort.substring(lastIndex + 1) : "desc"

  // Select an inactive option, or flip direction on the active one
  const onOptionClick = (key) => {
    if (!onSortChange) return
    if (key === sortBy) {
      const nextDir = sortDirection === "asc" ? "desc" : "asc"
      onSortChange(`${key}_${nextDir}`)
    } else {
      onSortChange(`${key}_${sortDirection}`)
    }
  }

  return (
    <div className="SortControl" role="group" aria-label={t("Sort")}>
      {validKeys.map((key) => {
        const isActive = key === sortBy
        const dirLabel =
          sortDirection === "asc" ? t("Ascending") : t("Descending")

        return (
          <button
            key={key}
            type="button"
            className={`sort-option${isActive ? " is-active" : ""}`}
            onClick={() => onOptionClick(key)}
            aria-pressed={isActive}
            title={isActive ? t("Toggle sort direction") : items[key]}
          >
            <span className="sort-option-label">{items[key]}</span>
            {isActive && (
              <span className="sort-option-dir">
                <FontAwesomeIcon
                  icon={sortDirection === "asc" ? faArrowUp : faArrowDown}
                  className="sort-option-dir-icon"
                />
                <span>{dirLabel}</span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default SortControl
