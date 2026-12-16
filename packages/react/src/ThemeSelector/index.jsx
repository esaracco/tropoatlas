import React, { useState, useEffect } from "react"

import "./ThemeSelector.css"

// COMPONENT ThemeSelector
const ThemeSelector = ({
  themes = ["dark", "light", "orange", "blue", "purple", "green"],
  title = "Theme",
  ariaLabel = "Change theme",
}) => {
  const [theme, setTheme] = useState(() => {
    const saved =
      typeof window !== "undefined" && window.localStorage
        ? window.localStorage.getItem("theme")
        : null
    if (saved) return saved
    if (typeof document !== "undefined") {
      const docTheme = document.documentElement.getAttribute("data-theme")
      if (docTheme) return docTheme
    }
    return themes[0]
  })

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme)
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem("theme", theme)
    }
    const metaThemeColor = document.querySelector('meta[name="theme-color"]')
    if (metaThemeColor) {
      const surfaceColor = getComputedStyle(document.documentElement)
        .getPropertyValue("--tropo-surface")
        .trim()
      if (surfaceColor) {
        metaThemeColor.setAttribute("content", surfaceColor)
      }
    }
  }, [theme])

  const handleSelectTheme = (e, nextTheme) => {
    e.stopPropagation()
    setTheme(nextTheme)
  }

  return (
    <div className="ThemeSelector" role="group" aria-label={ariaLabel}>
      {themes.map((item) => {
        const isActive = item === theme
        return (
          <button
            key={item}
            type="button"
            className={`ThemeSelector-swatch ThemeSelector-swatch--${item}${
              isActive ? " is-active" : ""
            }`}
            onClick={(e) => handleSelectTheme(e, item)}
            title={`${title}: ${item}`}
            aria-label={`${title}: ${item}`}
            aria-pressed={isActive}
          />
        )
      })}
    </div>
  )
}

export default ThemeSelector
