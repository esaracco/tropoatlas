import React, { useState } from "react"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faChevronDown, faTimes } from "@fortawesome/free-solid-svg-icons"

import ButtonModal from "./index.jsx"

import "./HeaderButton.css"

// COMPONENT HeaderButton
const HeaderButton = (props) => {
  const {
    label,
    selected = {},
    stype,
    mark = true,
    icon = null,
    variant = "pill",
    onClick,
    onClear,
    ...modalProps
  } = props
  const { t } = useTranslation()
  const [modalShow, setModalShow] = useState(false)

  const activeCount = mark && stype ? selected?.[stype]?.length || 0 : 0
  const isFilter = variant === "pill"
  const showClear = isFilter && activeCount > 0 && Boolean(onClear)
  const triggerClick = onClick || (() => setModalShow(true))

  // RENDER
  return (
    <>
      <div
        className={`HeaderButton HeaderButton--${variant}${
          activeCount > 0 ? " is-active" : ""
        }${showClear ? " has-clear" : ""}`}
      >
        <button
          type="button"
          className="header-btn-main"
          onClick={triggerClick}
        >
          {icon && (
            <FontAwesomeIcon
              icon={icon}
              className={`header-btn-icon${isFilter ? " d-sm-none" : ""}`}
            />
          )}
          <span className="header-btn-label">{label}</span>
          {activeCount > 0 && (
            <span className="header-btn-count">{activeCount}</span>
          )}
          {isFilter && activeCount === 0 && (
            <FontAwesomeIcon
              icon={faChevronDown}
              className="header-btn-chevron"
            />
          )}
        </button>
        {showClear && (
          <button
            type="button"
            className="header-btn-clear"
            onClick={onClear}
            title={t("Remove filter")}
            aria-label={`${t("Remove filter")}: ${label}`}
          >
            <FontAwesomeIcon icon={faTimes} />
          </button>
        )}
      </div>
      {!onClick && (
        <ButtonModal
          {...modalProps}
          label={label}
          selected={selected}
          stype={stype}
          mark={mark}
          show={modalShow}
          onHide={() => setModalShow(false)}
        />
      )}
    </>
  )
}

export default HeaderButton
