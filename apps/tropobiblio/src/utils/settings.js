import i18n from "../i18n"
import { toast } from "react-toastify"
import { LedsClient } from "@tropo/leds"
import { ledsClient } from "./leds"

import { appMeta } from "./appMeta"

export const appName = appMeta.shortName
export const setLeds = import.meta.env.VITE_SET_LEDS === "yes"
export const currency = import.meta.env.VITE_CURRENCY || "€"

export const ledsCreatorsColor =
  import.meta.env.VITE_LEDS_CREATORS_COLOR || "0,0,130"

export const ledsCategoriesColor =
  import.meta.env.VITE_LEDS_CATEGORIES_COLOR || "0,150,0"

export const ledsWorkColor = import.meta.env.VITE_LEDS_WORK_COLOR || "255,0,0"

export const ledsShelfConfig = LedsClient.parseShelfConfig(
  import.meta.env.VITE_LEDS_SHELVES,
  import.meta.env.VITE_LEDS_PER_SHELF,
  import.meta.env.VITE_LEDS_SHELF_COMPARTMENTS,
  import.meta.env.VITE_LEDS_PER_METER,
)

export const validateSettings = () => {
  ledsClient.validateSettings(
    (msg, params) => toast.error(i18n.t(msg, params), { autoClose: false }),
    { requireHardware: setLeds },
  )
}
