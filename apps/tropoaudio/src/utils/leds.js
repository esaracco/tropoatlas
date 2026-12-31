import i18n from "../i18n"
import { toast } from "react-toastify"
import { LedsClient } from "@tropo/leds"
import { isAppOnline } from "@tropo/core"

export const ledsClient = new LedsClient({
  onError: (e) => {
    if (!isAppOnline()) return
    console.error(e.message)
    toast.warning(i18n.t("Unable to reach the audio library web server!"), {
      toastId: "audioServerConnectionError",
    })
  },
})
