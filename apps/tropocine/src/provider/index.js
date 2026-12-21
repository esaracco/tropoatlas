import { TMDBPlugin } from "@tropo/tmdb"
import i18n from "../i18n"
import { toast } from "react-toastify"

const providerName = import.meta.env.VITE_DATA_PROVIDER || "tmdb"

let PluginClass
if (providerName === "tmdb") {
  PluginClass = TMDBPlugin
} else {
  throw new Error(`Unknown data provider: ${providerName}`)
}

export const plugin = new PluginClass({
  env: import.meta.env,
  apiBase: `/api/${providerName}`,
  devMode: import.meta.env.VITE_DEV_MODE === "yes",
})

export const validateProviderSettings = () => {
  plugin.validateSettings((msg, params) => {
    toast.error(i18n.t(msg, params), { autoClose: false })
  })
}
