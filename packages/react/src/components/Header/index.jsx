import React, { useState, useEffect, useRef } from "react"
import { useCollectionStore } from "@tropo/core"
import { useTranslation } from "react-i18next"
import { ButtonModal, HeaderButton, Search } from "../../index.js"
import { normalize, getItem, normalizeCategoryKey } from "@tropo/core"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faClose,
  faSearch,
  faTags,
  faUser,
  faList,
  faArrowDown,
  faArrowUp,
} from "@fortawesome/free-solid-svg-icons"

import { Button, Container, Nav, Navbar, Offcanvas } from "react-bootstrap"

import { ClearFiltersButton } from "./ClearFiltersButton"
import { OptionsMenu } from "./OptionsMenu"

import { useAppStore } from "@tropo/core"
import "./styles/Header.css"

import { getPluginTerminology } from "@tropo/core"

// COMPONENT Header
export const Header = ({
  plugin,
  shelfConfig,
  setLeds = false,
  showFormats = false,
  appName,
}) => {
  const terminology = getPluginTerminology(plugin)
  const setShowAbout = useAppStore((s) => s.setShowAbout)
  const searchStr = useAppStore((s) => s.searchStr)
  const setSearchStr = useAppStore((s) => s.setSearchStr)
  const categories = useCollectionStore((s) => s.categories)
  const creators = useCollectionStore((s) => s.creators)
  const formats = useCollectionStore((s) => s.formats)
  const selected = useCollectionStore((s) => s.selected)
  const setFilter = useCollectionStore((s) => s.setFilter)
  const sort = useCollectionStore((s) => s.sort)
  const setSort = useCollectionStore((s) => s.setSort)
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [activeModal, setActiveModal] = useState(null)
  const [showSearch, setShowSearch] = useState(false)
  const searchInputRef = useRef(null)

  // Manage search input focus and blur with in-place search visibility
  useEffect(() => {
    if (showSearch) {
      searchInputRef.current?.focus({ preventScroll: true })
    } else {
      searchInputRef.current?.blur()
    }
  }, [showSearch])

  const toggleSearch = () => {
    if (showSearch) {
      searchInputRef.current?.blur()
      setSearchStr("")
      setShowSearch(false)
    } else {
      setShowSearch(true)
    }
  }

  // Handle global keyboard shortcuts:
  // Escape closes search; "/" or Cmd/Ctrl+K opens it
  useEffect(() => {
    const handleKeyDown = (e) => {
      const hasOpenOverlay = Boolean(
        document.querySelector(
          ".modal, [role='dialog'], .modal-backdrop, .offcanvas.show, .offcanvas-backdrop",
        ),
      )

      if (showSearch) {
        if (e.key !== "Escape") return
        if (hasOpenOverlay) return

        // Skip if search input is focused (handled by Search component)
        if (document.activeElement === searchInputRef.current) return

        e.preventDefault()
        e.stopPropagation()
        toggleSearch()
        return
      }

      if (hasOpenOverlay) return

      const activeTag = document.activeElement?.tagName
      const isEditable =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT" ||
        document.activeElement?.isContentEditable
      if (isEditable) return

      const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey
      const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k"
      if (isSlash || isCmdK) {
        e.preventDefault()
        setShowSearch(true)
      }
    }

    window.addEventListener("keydown", handleKeyDown, true)
    return () => window.removeEventListener("keydown", handleKeyDown, true)
  }, [showSearch])

  const customFields = getItem("customFieldsInfo") || {}

  const categoryByKey = new Map(
    categories.map((c) => [normalizeCategoryKey(c), c]),
  )
  for (const c of selected.categories) {
    const key = normalizeCategoryKey(c)
    if (key && !categoryByKey.has(key)) {
      categoryByKey.set(key, c)
    }
  }
  const allCategories = Array.from(categoryByKey.values()).sort((a, b) =>
    a.localeCompare(b),
  )
  const allCreators = Array.from(
    new Set([...creators, ...selected.creators]),
  ).sort()
  const allFormats = Array.from(
    new Set([...formats, ...selected.formats]),
  ).sort()
  const expandBreakpoint = "sm"

  useEffect(() => {
    const handleResize = () => {
      // Header.css:@media (min-width: 576px)
      const breakpointWidth = 576
      if (window.innerWidth >= breakpointWidth && expanded) {
        setExpanded(false)
      }
    }
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [expanded])

  useEffect(() => {
    if (sort.startsWith("place_") && !customFields.supportsPlace) {
      setSort("added_desc")
    }
  }, [sort, customFields.supportsPlace, setSort])

  const activeFilters = [
    selected.formats?.length > 0 && {
      id: "formats",
      label: t("Formats"),
      onReset: () => setFilter("formats", []),
    },
    selected.creators?.length > 0 && {
      id: "creators",
      label: t(terminology.creators),
      onReset: () => setFilter("creators", []),
    },
    selected.categories?.length > 0 && {
      id: "categories",
      label: t(terminology.categories),
      onReset: () => setFilter("categories", []),
    },
  ].filter(Boolean)

  const getOnChangeSelection = (stype) => (value, isChecked) => {
    if (isChecked) {
      setFilter(stype, [...selected[stype], value])
    } else {
      setFilter(
        stype,
        selected[stype].filter((v) => v !== value),
      )
    }
  }

  const totalActiveFilters =
    selected.categories.length +
    selected.creators.length +
    selected.formats.length
  const isSortDesc = sort.endsWith("_desc")

  return (
    <div className="Header">
      <Navbar
        expand={expandBreakpoint}
        expanded={expanded}
        onToggle={setExpanded}
        className="shadow-sm bg-dark"
        data-bs-theme="dark"
      >
        {showSearch ? (
          <Container
            fluid
            className="d-flex align-items-center flex-nowrap gap-2"
          >
            <div className="flex-grow-1 header-search-container">
              <Search
                inputRef={searchInputRef}
                searchStr={searchStr}
                setSearchStr={setSearchStr}
                onEscape={toggleSearch}
                placeholder={t(terminology.searchPlaceholder || "Search")}
              />
            </div>
            <Button
              variant="secondary"
              className="HeaderButton search-close-btn flex-shrink-0"
              onClick={toggleSearch}
              aria-label={t("Close")}
            >
              <FontAwesomeIcon icon={faClose} />
            </Button>
          </Container>
        ) : (
          <Container fluid className="d-flex align-items-center flex-nowrap">
            <Navbar.Brand
              className="p-0 m-0 me-2 flex-shrink-0"
              style={{ cursor: "pointer" }}
              onClick={() => setShowAbout(true)}
            >
              <img src="/icon-180.png" height="36" width="36" alt="Logo" />
            </Navbar.Brand>
            <Navbar.Toggle
              className="flex-shrink-0 me-2"
              aria-controls={`offcanvasNavbar-expand-${expandBreakpoint}`}
            >
              <span className="navbar-toggler-icon"></span>
              {totalActiveFilters > 0 && (
                <span className="toggler-filter-count">
                  {totalActiveFilters}
                </span>
              )}
            </Navbar.Toggle>
            <div className="d-flex justify-content-center align-items-center flex-grow-1 flex-nowrap">
              <Navbar.Offcanvas
                id={`offcanvasNavbar-expand-${expandBreakpoint}`}
                aria-labelledby={`offcanvasNavbarLabel-expand-${expandBreakpoint}`}
                placement="end"
                data-bs-theme="dark"
                className={`header-offcanvas header-offcanvas-${expandBreakpoint}`}
              >
                <Offcanvas.Header closeButton>
                  <Offcanvas.Title
                    id={`offcanvasNavbarLabel-expand-${expandBreakpoint}`}
                    className="header-offcanvas-title"
                  >
                    {t("Filters & Sort")}
                  </Offcanvas.Title>
                </Offcanvas.Header>
                <Offcanvas.Body>
                  <Nav
                    className={`justify-content-center align-items-stretch align-items-${expandBreakpoint}-center mb-0 flex-column flex-${expandBreakpoint}-row flex-nowrap gap-2`}
                  >
                    <HeaderButton
                      label={t(terminology.category)}
                      stype="categories"
                      icon={faTags}
                      selected={selected}
                      onClick={() => setActiveModal("categories")}
                      onClear={() => setFilter("categories", [])}
                    />
                    <HeaderButton
                      label={t(terminology.creators || terminology.creator)}
                      stype="creators"
                      icon={faUser}
                      selected={selected}
                      onClick={() => setActiveModal("creators")}
                      onClear={() => setFilter("creators", [])}
                    />
                    {showFormats && (
                      <HeaderButton
                        label={t("Formats")}
                        stype="formats"
                        icon={faList}
                        selected={selected}
                        onClick={() => setActiveModal("formats")}
                        onClear={() => setFilter("formats", [])}
                      />
                    )}
                    <ClearFiltersButton />
                    <span
                      className="header-nav-divider d-none d-sm-block"
                      aria-hidden="true"
                    />
                    <HeaderButton
                      label={t("Sort")}
                      variant="ghost"
                      mark={false}
                      icon={isSortDesc ? faArrowDown : faArrowUp}
                      onClick={() => setActiveModal("sort")}
                    />
                  </Nav>
                </Offcanvas.Body>
              </Navbar.Offcanvas>
            </div>
            <div className="d-flex align-items-center ms-auto flex-shrink-0 gap-2">
              <button
                type="button"
                className="search-trigger-btn flex-shrink-0"
                onClick={toggleSearch}
                title={`${t("Search")} (/)`}
                aria-label={t("Search")}
              >
                <FontAwesomeIcon
                  icon={faSearch}
                  className="search-trigger-icon"
                />
                <span className="search-trigger-label d-none d-md-inline">
                  {t("Search")}
                </span>
                <kbd className="search-trigger-kbd d-none d-md-inline-flex">
                  /
                </kbd>
              </button>
              <OptionsMenu
                plugin={plugin}
                shelfConfig={shelfConfig}
                setLeds={setLeds}
                appName={appName}
              />
            </div>
          </Container>
        )}
      </Navbar>
      <ButtonModal
        show={activeModal === "categories"}
        label={t(terminology.category)}
        type="checkbox"
        stype="categories"
        selected={selected}
        content={allCategories}
        activeFilters={activeFilters}
        closeLabel={t("Close")}
        onChangeSelection={getOnChangeSelection("categories")}
        normalizeFn={normalize}
        onHide={() => setActiveModal(null)}
      />
      <ButtonModal
        show={activeModal === "creators"}
        label={t(terminology.creators || terminology.creator)}
        type="checkbox"
        stype="creators"
        selected={selected}
        content={allCreators}
        activeFilters={activeFilters}
        closeLabel={t("Close")}
        onChangeSelection={getOnChangeSelection("creators")}
        normalizeFn={normalize}
        onHide={() => setActiveModal(null)}
      />
      {showFormats && (
        <ButtonModal
          show={activeModal === "formats"}
          label={t("Formats")}
          type="checkbox"
          stype="formats"
          selected={selected}
          content={allFormats}
          activeFilters={activeFilters}
          closeLabel={t("Close")}
          onChangeSelection={getOnChangeSelection("formats")}
          normalizeFn={normalize}
          onHide={() => setActiveModal(null)}
        />
      )}
      <ButtonModal
        show={activeModal === "sort"}
        label={t("Sort")}
        type="radio"
        content={{
          added: t("Date added"),
          creator: t(terminology.creator),
          rating: t("My rating"),
          year: t("Year"),
          ...(customFields.supportsPlace && {
            place: t("Location"),
          }),
        }}
        sort={sort}
        onSortChange={setSort}
        closeLabel={t("Close")}
        onHide={() => setActiveModal(null)}
      />
    </div>
  )
}
