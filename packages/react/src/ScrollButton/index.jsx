import React, { useState, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faArrowUp } from "@fortawesome/free-solid-svg-icons"

import "./ScrollButton.css"

// COMPONENT ScrollButton
const ScrollButton = ({ scrollerRef, onScrollToTop }) => {
  const { t } = useTranslation()
  const [display, setDisplay] = useState(false)

  // METHOD scrollToTop()
  const scrollToTop = () => {
    if (onScrollToTop) {
      onScrollToTop()
    } else if (scrollerRef && scrollerRef.current) {
      scrollerRef.current.scrollTo({ top: 0, behavior: "smooth" })
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  // EFFECT
  useEffect(() => {
    const target = (scrollerRef && scrollerRef.current) || window

    const _onScroll = () => {
      const scrollPos = target === window ? window.scrollY : target.scrollTop
      setDisplay(scrollPos > 300)
    }

    target.addEventListener("scroll", _onScroll)

    return () => target.removeEventListener("scroll", _onScroll)
  }, [scrollerRef])

  // RENDER
  return (
    <div className={`ScrollButtonWrapper${display ? " visible" : ""}`}>
      <button
        type="button"
        className="ScrollButton"
        onClick={scrollToTop}
        title={t("Back to top")}
        aria-label={t("Back to top")}
        tabIndex={display ? 0 : -1}
      >
        <FontAwesomeIcon icon={faArrowUp} />
      </button>
    </div>
  )
}

export default ScrollButton
