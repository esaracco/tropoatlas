import React, { useEffect } from "react"
import { useTranslation } from "react-i18next"
import i18n from "i18next"
import { ToastContainer, cssTransition } from "react-toastify"

import * as Settings from "./utils/settings"
import { ExtraTabs } from "./ExtraTabs"
import { HeaderDetails } from "./HeaderDetails"
import workPlaceholder from "./assets/album.svg"

import {
  PwaReloadPrompt,
  Header,
  InfoBar,
  Result,
  About,
  ShelfSimulator,
  useNetworkStatus,
} from "@tropo/react"
import { useAppStore, initCollectionStorage } from "@tropo/core"
import { toast } from "react-toastify"
import { plugin, validateProviderSettings } from "./provider"
import { STORAGE_SCHEMA_VERSION } from "./utils/storage"
import { formatCardBadge } from "./utils/format"
import { ledsClient } from "./utils/leds"

import "react-toastify/dist/ReactToastify.css"
import "@tropo/react/src/global.css"

// Smooth fade-slide transition matching the PwaReloadPrompt animation
const ToastTransition = cssTransition({
  enter: "toast-fade-slide-enter",
  exit: "toast-fade-slide-exit",
  appendPosition: false,
})

const App = () => {
  const { t } = useTranslation()
  const setLoading = useAppStore((s) => s.setLoading)
  const multipleFormats = plugin.getProviderInfo().multipleFormats

  useNetworkStatus()

  // Page title & description
  useEffect(() => {
    document.documentElement.lang = (
      i18n.resolvedLanguage ||
      i18n.language ||
      "en"
    )
      .slice(0, 2)
      .toLowerCase()
    const meta = document.querySelector('meta[name="description"]')
    if (meta) {
      meta.setAttribute(
        "content",
        t(
          "Organize your collection, enrich it with your own metadata, and locate albums instantly using LED strips",
        ),
      )
    }
    document.title = `TropoAudio – ${t("An album collection manager")}`
  }, [t])

  // Initial data loading & validation
  useEffect(() => {
    Settings.validateSettings()
    validateProviderSettings()

    setLoading(true)

    initCollectionStorage({
      plugin,
      schemaVersion: STORAGE_SCHEMA_VERSION,
      onWarning: (msg, params) =>
        toast.warn(t(msg, params), { autoClose: false }),
      onError: (msg, params) =>
        toast.error(t(msg, params), { autoClose: false }),
    })
  }, [])

  return (
    <div className="app-shell">
      <ToastContainer
        position="bottom-right"
        transition={ToastTransition}
        hideProgressBar={true}
      />
      <Header
        plugin={plugin}
        appName={Settings.appName}
        shelfConfig={Settings.ledsShelfConfig}
        setLeds={Settings.setLeds}
        showFormats={multipleFormats}
      />
      <ShelfSimulator
        plugin={plugin}
        shelfConfig={Settings.ledsShelfConfig}
        mediaType="vinyl"
        placeholder={workPlaceholder}
        ledsColors={{
          categories: Settings.ledsCategoriesColor,
          creators: Settings.ledsCreatorsColor,
          work: Settings.ledsWorkColor,
        }}
      />
      <About plugin={plugin} appName={Settings.appName} />
      <Result
        plugin={plugin}
        placeholder={workPlaceholder}
        currency={Settings.currency}
        ledsColors={{
          categories: Settings.ledsCategoriesColor,
          creators: Settings.ledsCreatorsColor,
          work: Settings.ledsWorkColor,
        }}
        setLeds={Settings.setLeds}
        ledsClient={ledsClient}
        shelfConfig={Settings.ledsShelfConfig}
        renderExtraTabs={(instanceId, _release, detailsState) => (
          <ExtraTabs instanceId={instanceId} detailsState={detailsState} />
        )}
        renderHeaderDetails={(item) => <HeaderDetails item={item} />}
        getFormatBadge={(item) => formatCardBadge(item, multipleFormats, t)}
      />
      <InfoBar plugin={plugin} setLeds={Settings.setLeds} />
      <PwaReloadPrompt
        message={t("Update available! The app will be reloaded.")}
        buttonReload={t("Reload")}
        buttonClose={t("Close")}
      />
    </div>
  )
}

export default App
