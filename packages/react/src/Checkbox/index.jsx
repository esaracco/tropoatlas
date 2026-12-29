import React, { useState, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faTimes } from "@fortawesome/free-solid-svg-icons"
import Search from "../Search"

import "./Checkbox.css"

// COMPONENT Checkbox
const Checkbox = ({ items, selected, onChangeSelection, normalizeFn }) => {
  const { t } = useTranslation()
  const [searchStr, setSearchStr] = useState("")

  const onChange = (e) => {
    onChangeSelection(e.target.value, e.target.checked)
  }

  const selectedSet = useMemo(() => new Set(selected || []), [selected])

  const sortedSelected = useMemo(
    () => [...selectedSet].sort((a, b) => a.localeCompare(b)),
    [selectedSet],
  )

  const filteredItems = useMemo(() => {
    const normalizedQuery = searchStr
      ? normalizeFn
        ? normalizeFn(searchStr)
        : searchStr.toLowerCase()
      : ""

    return items
      .filter((item) => {
        if (!normalizedQuery) return true
        const target = normalizeFn ? normalizeFn(item) : item.toLowerCase()
        return target.includes(normalizedQuery)
      })
      .sort((a, b) => a.localeCompare(b))
  }, [items, searchStr, normalizeFn])

  return (
    <div className="Checkbox">
      <div className="checkbox-search-bar">
        <Search
          searchStr={searchStr}
          setSearchStr={setSearchStr}
          placeholder={t("Filter...")}
        />
        {sortedSelected.length > 0 && (
          <div className="checkbox-selected-list">
            {sortedSelected.map((item) => (
              <button
                key={item}
                type="button"
                className="checkbox-selected-chip"
                onClick={() => onChangeSelection(item, false)}
                title={item}
                aria-label={`${t("Remove filter")}: ${item}`}
              >
                <span className="checkbox-selected-chip-label">{item}</span>
                <FontAwesomeIcon
                  icon={faTimes}
                  className="checkbox-selected-chip-icon"
                />
              </button>
            ))}
          </div>
        )}
        {searchStr && (
          <div className="checkbox-count">
            {filteredItems.length} / {items.length}
          </div>
        )}
      </div>

      {filteredItems.length === 0 ? (
        <div className="checkbox-empty">{t("No matching items")}</div>
      ) : (
        <div className="checkbox-list">
          {filteredItems.map((item) => {
            const isChecked = selectedSet.has(item)
            return (
              <label
                key={item}
                className={`checkbox-row${isChecked ? " is-selected" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  value={item}
                  onChange={onChange}
                />
                <span className="checkbox-row-label">{item}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default Checkbox
