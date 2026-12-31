import { useEffect } from "react"
import { useAppStore, probeServerAccess } from "@tropo/core"

// Minimum interval (ms) between visibility-triggered reachability probes
const VISIBILITY_PROBE_COOLDOWN_MS = 10000

const triggerReplayQueues = () => {
  if (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    navigator.serviceWorker.controller
  ) {
    navigator.serviceWorker.controller.postMessage({
      type: "REPLAY_QUEUES",
    })
  }
}

// Manages browser connectivity and same-origin server reachability, notifying
// the Service Worker to replay background sync queues when access returns.
export const useNetworkStatus = () => {
  const setIsOnline = useAppStore((s) => s.setIsOnline)

  useEffect(() => {
    let lastProbeAt = 0

    const runProbe = async ({
      force = false,
      replayOnSuccess = false,
    } = {}) => {
      if (!force && Date.now() - lastProbeAt < VISIBILITY_PROBE_COOLDOWN_MS) {
        return
      }
      const wasOnline = useAppStore.getState().isOnline
      const access = await probeServerAccess()
      lastProbeAt = Date.now()

      if (access.reachable && (replayOnSuccess || !wasOnline)) {
        triggerReplayQueues()
      }
    }

    const handleOffline = () => {
      setIsOnline(false)
    }

    const handleOnline = () => {
      runProbe({ force: true, replayOnSuccess: true })
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        runProbe()
      }
    }

    // Non-blocking startup reachability check (no-op when browser is offline)
    runProbe({ force: true })

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("offline", handleOffline)
      window.removeEventListener("online", handleOnline)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [setIsOnline])
}

export default useNetworkStatus
