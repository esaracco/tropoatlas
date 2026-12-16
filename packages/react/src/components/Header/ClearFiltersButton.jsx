import React from "react"
import { useCollectionStore, useAppStore } from "@tropo/core"
import { useTranslation } from "react-i18next"

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons"

export const ClearFiltersButton = () => {
  const { t } = useTranslation()
  const clearFilters = useCollectionStore((s) => s.clearFilters)
  const selected = useCollectionStore((s) => s.selected)
  const searchStr = useAppStore((s) => s.searchStr)
  const setSearchStr = useAppStore((s) => s.setSearchStr)

  const hasActiveFilters =
    Object.values(selected).some((arr) => arr && arr.length > 0) ||
    searchStr !== ""

  if (!hasActiveFilters) return null

  // METHOD onClick()
  const onClick = () => {
    clearFilters()
    setSearchStr("")
  }

  // RENDER
  return (
    <button
      type="button"
      className="HeaderButton HeaderButton--ghost clear-filters-btn"
      onClick={onClick}
      title={t("Clear all filters")}
      aria-label={t("Clear all filters")}
    >
      <FontAwesomeIcon icon={faRotateLeft} className="header-btn-icon" />
      <span className="clear-filters-label d-sm-none">
        {t("Clear all filters")}
      </span>
    </button>
  )
}
