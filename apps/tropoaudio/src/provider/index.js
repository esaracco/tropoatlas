import { DiscogsPlugin } from "@tropo/discogs"
import * as Settings from "../utils/settings"
import i18n from "../i18n"
import { toast } from "react-toastify"
import { getItem } from "@tropo/core"

const providerName = import.meta.env.VITE_DATA_PROVIDER || "discogs"

let PluginClass
if (providerName === "discogs") {
  PluginClass = DiscogsPlugin
} else {
  throw new Error(`Unknown data provider: ${providerName}`)
}

export const plugin = new PluginClass({
  env: import.meta.env,
  apiBase: `/api/${providerName}`,
  devMode: import.meta.env.VITE_DEV_MODE === "yes",
})

// i18n static analyzer hints for dynamically translated plugin messages
// Added to DYNAMIC_KEYS in scripts/check_i18n.mjs
export const validateProviderSettings = () => {
  plugin.validateSettings((msg, params) => {
    toast.error(i18n.t(msg, params), { autoClose: false })
  })

  const customFields = getItem("customFieldsInfo")
  if (
    (Settings.setLeds || Settings.ledsShelfConfig) &&
    customFields &&
    !customFields.supportsPlace
  ) {
    toast.error(
      i18n.t(
        "LEDs are enabled but your data provider is not configured to support the physical location field (place).",
      ),
      { autoClose: false },
    )
  }
}
