import { useAppStore } from "./index.js"

// Default timeout (ms) for standard API and image proxy requests
export const DEFAULT_FETCH_TIMEOUT_MS = 15000

// Short timeout (ms) for on-demand server reachability pre-flight probes
export const REACHABILITY_TIMEOUT_MS = 4000

const SERVER_ACCESS_ERROR_STATUSES = new Set([401, 403, 502, 503, 504])

let inFlightServerProbe = null

const createAbortError = () => {
  const err = new Error("Request aborted")
  err.name = "AbortError"
  return err
}

const createTimeoutError = () => {
  const err = new Error("Request timed out")
  err.name = "TimeoutError"
  return err
}

// Return whether both browser connectivity and host reachability are active
export const isAppOnline = () => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false
  }
  return useAppStore.getState().isOnline !== false
}

// Return whether an HTTP status indicates server unreachability or restriction
export const isServerAccessErrorStatus = (status) =>
  SERVER_ACCESS_ERROR_STATUSES.has(status)

// Return whether an error represents an explicit caller cancellation
export const isAbortError = (err) => Boolean(err && err.name === "AbortError")

// Return whether an error represents a network failure or request timeout
export const isNetworkError = (err) => {
  if (!err || isAbortError(err)) return false
  return err.name === "TimeoutError" || err.name === "TypeError"
}

// Return whether an error indicates server unreachability or access denial
export const isNetworkOrAccessError = (err) => {
  if (!err || isAbortError(err)) return false
  return isNetworkError(err) || isServerAccessErrorStatus(err.status)
}

// Delay execution while aborting immediately if the provided signal fires
export const sleepWithSignal = (ms, signal = null) => {
  if (signal?.aborted) {
    return Promise.reject(createAbortError())
  }
  if (ms <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timerId)
      reject(createAbortError())
    }
    const timerId = setTimeout(() => {
      if (signal) {
        signal.removeEventListener("abort", onAbort)
      }
      resolve()
    }, ms)
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true })
    }
  })
}

// Execute fetch with a bounded timeout and optional caller AbortSignal
export const fetchWithTimeout = async (
  url,
  options = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
) => {
  const { signal: callerSignal, ...restOptions } = options || {}

  if (callerSignal?.aborted) {
    throw createAbortError()
  }

  const controller = new AbortController()
  let timedOut = false
  let timeoutId = null
  let onCallerAbort = null

  if (timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
  }

  if (callerSignal) {
    onCallerAbort = () => controller.abort()
    callerSignal.addEventListener("abort", onCallerAbort, { once: true })
  }

  try {
    return await fetch(url, { ...restOptions, signal: controller.signal })
  } catch (err) {
    if (callerSignal?.aborted) {
      throw createAbortError()
    }
    if (timedOut) {
      throw createTimeoutError()
    }
    throw err
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
    }
    if (callerSignal && onCallerAbort) {
      callerSignal.removeEventListener("abort", onCallerAbort)
    }
  }
}

// Probe same-origin server reachability on demand (bypassing SW precache)
export const checkServerAccess = async ({
  timeoutMs = REACHABILITY_TIMEOUT_MS,
  signal = null,
} = {}) => {
  if (signal?.aborted) {
    return { reachable: false, reason: "cancelled" }
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { reachable: false, reason: "offline" }
  }

  if (
    typeof window === "undefined" ||
    typeof fetch !== "function" ||
    !/^https?:$/.test(window.location?.protocol || "")
  ) {
    return { reachable: true, reason: null }
  }

  const basePath = window.location.pathname || "/"
  const probeUrl = `${basePath}?_=${Date.now()}`

  try {
    const response = await fetchWithTimeout(
      probeUrl,
      {
        method: "HEAD",
        cache: "no-store",
        redirect: "manual",
        signal,
      },
      timeoutMs,
    )

    if (
      response.type === "opaqueredirect" ||
      response.status === 401 ||
      response.status === 403
    ) {
      return { reachable: false, reason: "forbidden" }
    }

    if (response.ok) {
      return { reachable: true, reason: null }
    }

    return { reachable: false, reason: "unreachable" }
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) {
      return { reachable: false, reason: "cancelled" }
    }
    return { reachable: false, reason: "unreachable" }
  }
}

// Return the currently running shared server reachability probe, if any
export const getInFlightServerProbe = () => inFlightServerProbe

// Run a deduplicated server reachability probe and sync store online state
export const probeServerAccess = ({
  timeoutMs = REACHABILITY_TIMEOUT_MS,
} = {}) => {
  if (inFlightServerProbe) {
    return inFlightServerProbe
  }

  inFlightServerProbe = checkServerAccess({ timeoutMs })
    .then((access) => {
      if (access.reason !== "cancelled") {
        useAppStore.getState().setIsOnline(access.reachable)
      }
      return access
    })
    .finally(() => {
      inFlightServerProbe = null
    })

  return inFlightServerProbe
}
