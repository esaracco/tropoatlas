// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest"
import {
  fetchWithTimeout,
  checkServerAccess,
  probeServerAccess,
  getInFlightServerProbe,
  isAppOnline,
  sleepWithSignal,
  isAbortError,
  isNetworkError,
  isNetworkOrAccessError,
  isServerAccessErrorStatus,
} from "./network.js"
import { useAppStore } from "./index.js"

describe("network.js - fetchWithTimeout & sleepWithSignal", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("should resolve normally when fetch completes before timeout", async () => {
    const mockRes = new Response("ok", { status: 200 })
    vi.spyOn(globalThis, "fetch").mockResolvedValue(mockRes)

    const res = await fetchWithTimeout("/api/test", {}, 5000)
    expect(res).toBe(mockRes)
  })

  it("should throw TimeoutError when fetch exceeds timeout", async () => {
    vi.useFakeTimers()
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            const err = new Error("Aborted")
            err.name = "AbortError"
            reject(err)
          })
        }),
    )

    const promise = fetchWithTimeout("/api/slow", {}, 100)
    const expectation = expect(promise).rejects.toMatchObject({
      name: "TimeoutError",
    })
    await vi.advanceTimersByTimeAsync(150)
    await expectation
  })

  it("should throw AbortError immediately when caller signal aborts", async () => {
    const controller = new AbortController()
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            const err = new Error("Aborted")
            err.name = "AbortError"
            reject(err)
          })
        }),
    )

    const promise = fetchWithTimeout(
      "/api/slow",
      { signal: controller.signal },
      5000,
    )
    controller.abort()

    await expect(promise).rejects.toMatchObject({ name: "AbortError" })
  })

  it("should abort sleepWithSignal immediately on signal abort", async () => {
    const controller = new AbortController()
    const promise = sleepWithSignal(10000, controller.signal)
    controller.abort()

    await expect(promise).rejects.toMatchObject({ name: "AbortError" })
  })
})

describe("network.js - error classification", () => {
  it("should classify abort, network, timeout, and access errors", () => {
    const abortErr = Object.assign(new Error("aborted"), { name: "AbortError" })
    const timeoutErr = Object.assign(new Error("timed out"), {
      name: "TimeoutError",
    })
    const typeErr = new TypeError("Failed to fetch")
    const forbiddenErr = Object.assign(new Error("Forbidden"), { status: 403 })
    const notFoundErr = Object.assign(new Error("Not Found"), { status: 404 })

    expect(isServerAccessErrorStatus(403)).toBe(true)
    expect(isServerAccessErrorStatus(404)).toBe(false)

    expect(isAbortError(abortErr)).toBe(true)
    expect(isNetworkError(abortErr)).toBe(false)
    expect(isNetworkOrAccessError(abortErr)).toBe(false)

    expect(isNetworkError(timeoutErr)).toBe(true)
    expect(isNetworkError(typeErr)).toBe(true)
    expect(isNetworkError(forbiddenErr)).toBe(false)

    expect(isNetworkOrAccessError(timeoutErr)).toBe(true)
    expect(isNetworkOrAccessError(forbiddenErr)).toBe(true)
    expect(isNetworkOrAccessError(notFoundErr)).toBe(false)
  })
})

describe("network.js - checkServerAccess", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    })
  })

  it("should return offline immediately without calling fetch", async () => {
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    })
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    const result = await checkServerAccess()
    expect(result).toEqual({ reachable: false, reason: "offline" })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("should return reachable on 200 HEAD response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 200 }),
    )

    const result = await checkServerAccess()
    expect(result).toEqual({ reachable: true, reason: null })
  })

  it("should return forbidden on 403 or opaque redirect", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 403 }),
    )
    expect(await checkServerAccess()).toEqual({
      reachable: false,
      reason: "forbidden",
    })

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 0,
      type: "opaqueredirect",
    })
    expect(await checkServerAccess()).toEqual({
      reachable: false,
      reason: "forbidden",
    })
  })

  it("should return unreachable on network error", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("Failed to fetch"),
    )

    const result = await checkServerAccess()
    expect(result).toEqual({ reachable: false, reason: "unreachable" })
  })

  it("should return cancelled when caller signal is aborted", async () => {
    const controller = new AbortController()
    controller.abort()

    const result = await checkServerAccess({ signal: controller.signal })
    expect(result).toEqual({ reachable: false, reason: "cancelled" })
  })
})

describe("network.js - probeServerAccess & isAppOnline", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useAppStore.getState().setIsOnline(true)
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    })
  })

  it("should deduplicate concurrent probes and update store online state", async () => {
    let resolveFetch
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )

    const p1 = probeServerAccess()
    const p2 = probeServerAccess()
    expect(getInFlightServerProbe()).toBe(p1)
    expect(p2).toBe(p1)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    resolveFetch(new Response(null, { status: 503 }))
    const result = await p1

    expect(result).toEqual({ reachable: false, reason: "unreachable" })
    expect(getInFlightServerProbe()).toBeNull()
    expect(useAppStore.getState().isOnline).toBe(false)
    expect(isAppOnline()).toBe(false)
  })
})
