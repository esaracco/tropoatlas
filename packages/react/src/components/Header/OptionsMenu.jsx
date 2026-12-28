import React, { useState } from "react"
import { Dropdown, Form } from "react-bootstrap"
import { useTranslation } from "react-i18next"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import {
  faCog,
  faSync,
  faLayerGroup,
  faLightbulb,
  faPalette,
  faInfoCircle,
  faLanguage,
  faDownload,
  faUpload,
} from "@fortawesome/free-solid-svg-icons"
import ConfirmModal from "../../ConfirmModal/index.jsx"
import ThemeSelector from "../../ThemeSelector/index.jsx"
import LanguageSelector from "../../LanguageSelector/index.jsx"
import {
  useAppStore,
  useCollectionStore,
  getItem,
  syncCollection,
  getPluginTerminology,
} from "@tropo/core"
import { toast } from "react-toastify"
import { ExportBackupModal } from "./ExportBackupModal"
import { ImportBackupModal } from "./ImportBackupModal"

export const OptionsMenu = ({
  plugin,
  shelfConfig,
  setLeds = false,
  appName,
}) => {
  const { t } = useTranslation()
  const terminology = getPluginTerminology(plugin)
  const isOnline = useAppStore((s) => s.isOnline)
  const isSyncing = useAppStore((s) => s.isSyncing)
  const setShowAbout = useAppStore((s) => s.setShowAbout)
  const ledsMuted = useAppStore((s) => s.ledsMuted)
  const setLedsMuted = useAppStore((s) => s.setLedsMuted)
  const showShelfSimulator = useAppStore((s) => s.showShelfSimulator)
  const setShowShelfSimulator = useAppStore((s) => s.setShowShelfSimulator)

  const [menuOpen, setMenuOpen] = useState(false)
  const [isBackupBusy, setIsBackupBusy] = useState(false)
  const [showSyncModal, setShowSyncModal] = useState(false)
  const [showLanguageSyncModal, setShowLanguageSyncModal] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [forceRefresh, setForceRefresh] = useState(false)

  // Sync handler
  const onConfirmSync = async () => {
    setShowSyncModal(false)
    await syncCollection({
      plugin,
      forceRefresh,
      onWarning: (msg, params) =>
        toast.warn(t(msg, params), { autoClose: false }),
      onError: (msg, params) =>
        toast.error(t(msg, params), { autoClose: false }),
    })
  }

  // Prompt to re-sync localized providers when switching to a different
  // language than the cached collection
  const handleLanguageChange = (newLang) => {
    if (!isOnline || isSyncing || !plugin?.supportsLocalizedContent?.()) {
      return
    }
    const items = useCollectionStore.getState().items
    if (!items || Object.keys(items).length === 0) return
    if (getItem("syncLanguage") === newLang) return
    setMenuOpen(false)
    setShowLanguageSyncModal(true)
  }

  const onConfirmLanguageSync = async () => {
    setShowLanguageSyncModal(false)
    await syncCollection({
      plugin,
      forceRefresh: true,
      onWarning: (msg, params) =>
        toast.warn(t(msg, params), { autoClose: false }),
      onError: (msg, params) =>
        toast.error(t(msg, params), { autoClose: false }),
    })
  }

  return (
    <>
      {isOnline && (
        <ConfirmModal
          action={onConfirmSync}
          show={showSyncModal}
          setShow={setShowSyncModal}
        >
          <p>
            {t(
              "The synchronization of your collection can take a few moments.",
            )}
          </p>
          <div
            className="mt-3 p-3 border rounded"
            style={{
              backgroundColor:
                "var(--tropo-surface, rgba(255, 255, 255, 0.05))",
            }}
          >
            <Form.Check
              type="checkbox"
              id="options-synchro-force-refresh"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              label={
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {t("Force full re-synchronization of all {{items}}", {
                      items: t(terminology.items),
                    })}
                  </div>
                  <div
                    style={{
                      color: "var(--tropo-text-muted)",
                      fontSize: "0.85rem",
                      marginTop: "2px",
                    }}
                  >
                    {t(
                      "Otherwise, only added or removed {{items}} will be processed",
                      {
                        items: t(terminology.items),
                      },
                    )}
                  </div>
                </div>
              }
            />
          </div>
        </ConfirmModal>
      )}

      {isOnline && (
        <ConfirmModal
          action={onConfirmLanguageSync}
          show={showLanguageSyncModal}
          setShow={setShowLanguageSyncModal}
        >
          <p>
            {t(
              "Some cached content (titles, genres, descriptions) is still in the previous language. Do you want to re-synchronize your collection?",
            )}
          </p>
          <p className="text-muted small mb-0">
            {t(
              "The synchronization of your collection can take a few moments.",
            )}
          </p>
        </ConfirmModal>
      )}

      <ExportBackupModal
        show={showExportModal}
        onHide={() => setShowExportModal(false)}
        isBusy={isBackupBusy}
        setIsBusy={setIsBackupBusy}
        plugin={plugin}
        appName={appName}
      />

      <ImportBackupModal
        show={showImportModal}
        onHide={() => setShowImportModal(false)}
        isBusy={isBackupBusy}
        setIsBusy={setIsBackupBusy}
      />

      <Dropdown
        align="end"
        show={menuOpen}
        onToggle={setMenuOpen}
        className="options-menu-dropdown me-1"
      >
        <Dropdown.Toggle
          variant="secondary"
          className="HeaderButton border-0 d-flex align-items-center justify-content-center"
          id="options-dropdown"
          aria-label={t("Options")}
        >
          <FontAwesomeIcon icon={faCog} size="lg" />
        </Dropdown.Toggle>

        <Dropdown.Menu className="shadow-lg border-secondary py-2 options-menu-popover">
          {isOnline && (
            <Dropdown.Item
              onClick={() => setShowSyncModal(true)}
              disabled={isSyncing}
              className="d-flex align-items-center gap-2 py-2"
            >
              <FontAwesomeIcon
                icon={faSync}
                className="options-menu-icon"
                spin={isSyncing}
              />
              <span>{t("Sync collection")}</span>
            </Dropdown.Item>
          )}

          {shelfConfig && (
            <Dropdown.Item
              onClick={() => setShowShelfSimulator(!showShelfSimulator)}
              active={showShelfSimulator}
              className="d-flex align-items-center gap-2 py-2"
            >
              <FontAwesomeIcon
                icon={faLayerGroup}
                className="options-menu-icon"
              />
              <span>{t("Virtual shelves")}</span>
            </Dropdown.Item>
          )}

          {setLeds && (
            <label
              htmlFor="options-physical-leds-switch"
              className={`options-menu-switch-row d-flex align-items-center justify-content-between gap-3 py-2${ledsMuted ? " is-muted" : ""}`}
            >
              <span className="d-flex align-items-center gap-2">
                <FontAwesomeIcon
                  icon={faLightbulb}
                  className="options-menu-icon"
                />
                <span>{t("Physical LEDs")}</span>
              </span>
              <span className="form-check form-switch options-menu-switch mb-0">
                <Form.Check.Input
                  type="checkbox"
                  role="switch"
                  id="options-physical-leds-switch"
                  checked={!ledsMuted}
                  onChange={(e) => setLedsMuted(!e.target.checked)}
                />
              </span>
            </label>
          )}

          <Dropdown.Item
            onClick={() => setShowAbout(true)}
            className="d-flex align-items-center gap-2 py-2"
          >
            <FontAwesomeIcon
              icon={faInfoCircle}
              className="options-menu-icon"
            />
            <span>{t("About")}</span>
          </Dropdown.Item>

          <Dropdown.Divider />

          <Dropdown.Item
            onClick={() => setShowExportModal(true)}
            disabled={isBackupBusy}
            className="d-flex align-items-center gap-2 py-2"
          >
            <FontAwesomeIcon icon={faDownload} className="options-menu-icon" />
            <span>{t("Export collection")}</span>
          </Dropdown.Item>

          <Dropdown.Item
            onClick={() => setShowImportModal(true)}
            disabled={isBackupBusy}
            className="d-flex align-items-center gap-2 py-2"
          >
            <FontAwesomeIcon icon={faUpload} className="options-menu-icon" />
            <span>{t("Import backup")}</span>
          </Dropdown.Item>

          <Dropdown.Divider />

          <div className="px-3 py-2 d-flex flex-column gap-2">
            <span className="options-menu-theme-label d-flex align-items-center gap-2">
              <FontAwesomeIcon icon={faPalette} className="options-menu-icon" />
              <span>{t("Theme")}</span>
            </span>
            <ThemeSelector title={t("Theme")} ariaLabel={t("Change theme")} />
          </div>

          <div className="px-3 py-2 d-flex align-items-center justify-content-between gap-3">
            <span className="options-menu-language-label d-flex align-items-center gap-2">
              <FontAwesomeIcon
                icon={faLanguage}
                className="options-menu-icon"
              />
              <span>{t("Language")}</span>
            </span>
            <LanguageSelector
              ariaLabel={t("Change language")}
              onLanguageChange={handleLanguageChange}
            />
          </div>
        </Dropdown.Menu>
      </Dropdown>
    </>
  )
}
