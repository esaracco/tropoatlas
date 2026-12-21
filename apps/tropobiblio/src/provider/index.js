import { InventairePlugin } from "@tropo/inventaire"
import i18n from "../i18n"
import { toast } from "react-toastify"

const providerName = import.meta.env.VITE_DATA_PROVIDER || "inventaire"

let PluginClass
if (providerName === "inventaire") {
  PluginClass = InventairePlugin
} else {
  throw new Error(`Unknown data provider: ${providerName}`)
}

export const plugin = new PluginClass({
  env: import.meta.env,
  apiBase: `/api/${providerName}`,
  bnfApiBase: "/api/bnf",
  devMode: import.meta.env.VITE_DEV_MODE === "yes",
  userAgent: __APP_USER_AGENT__,
})

export const validateProviderSettings = () => {
  plugin.validateSettings((msg, params) => {
    toast.error(i18n.t(msg, params), { autoClose: false })
  })
}
