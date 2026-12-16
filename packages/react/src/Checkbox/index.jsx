import React, { useState, useMemo } from "react"
import { useTranslation } from "react-i18next"
import Search from "../Search"

import "./Checkbox.css"

// COMPONENT Checkbox
const Checkbox = ({ items, selected, onChangeSelection, normalizeFn }) => {
  const { t } = useTranslation()
  const [searchStr, setSearchStr] = useState("")

  const onChange = (e) => {
    onChangeSelection(e.target.value, e.target.checked)
  }

  const { selectedItems, unselectedItems, totalFiltered } = useMemo(() => {
    const selectedSet = new Set(selected || [])
    const normalizedQuery = searchStr
      ? normalizeFn
        ? normalizeFn(searchStr)
        : searchStr.toLowerCase()
      : ""

    const filtered = items.filter((item) => {
      if (!normalizedQuery) return true
      const target = normalizeFn ? normalizeFn(item) : item.toLowerCase()
      return target.includes(normalizedQuery)
    })

    const sel = []
    const unsel = []
    for (const item of filtered) {
      if (selectedSet.has(item)) {
        sel.push(item)
      } else {
        unsel.push(item)
      }
    }

    sel.sort((a, b) => a.localeCompare(b))
    unsel.sort((a, b) => a.localeCompare(b))

    return {
      selectedItems: sel,
      unselectedItems: unsel,
      totalFiltered: filtered.length,
    }
  }, [items, selected, searchStr, normalizeFn])

  const renderRow = (item, isChecked) => (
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

  return (
    <div className="Checkbox">
      <div className="checkbox-search-bar">
        <Search
          searchStr={searchStr}
          setSearchStr={setSearchStr}
          placeholder={t("Filter...")}
        />
        {searchStr && (
          <div className="checkbox-count">
            {totalFiltered} / {items.length}
          </div>
        )}
      </div>

      {totalFiltered === 0 ? (
        <div className="checkbox-empty">{t("No matching items")}</div>
      ) : (
        <div className="checkbox-list">
          {selectedItems.map((item) => renderRow(item, true))}
          {selectedItems.length > 0 && unselectedItems.length > 0 && (
            <div className="checkbox-divider" />
          )}
          {unselectedItems.map((item) => renderRow(item, false))}
        </div>
      )}
    </div>
  )
}

export default Checkbox
