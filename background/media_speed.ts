import { framesForTab_ } from "./store"
import { browser_, runtimeError_ } from "./browser"

const MEDIA_SPEED_KEY = "vc_mediaSpeed"
let mediaSpeed_ = 1
let mediaSpeedLoaded_ = false
let changed_ = false

const getLocalStorage = (): chrome.storage.StorageArea | null =>
  browser_.storage && browser_.storage.local || null

export const getMediaSpeed_ = (): number => mediaSpeed_

export const broadcastMediaSpeed_ = (speed: number, reset = false): void => {
  framesForTab_.forEach((frames): void => {
    for (const port of frames.ports_) {
      try {
        port.postMessage({ N: kBgReq.mediaSpeed, s: speed, r: reset })
      } catch { /* ignore disconnected port */ }
    }
  })
}

export const initMediaSpeed_ = (): void => {
  if (mediaSpeedLoaded_) { return }
  mediaSpeedLoaded_ = true
  const local = getLocalStorage()
  if (!local) { return }
  local.get(MEDIA_SPEED_KEY, (items): void => {
    if (runtimeError_() || changed_ || !items) { return }
    const saved = items[MEDIA_SPEED_KEY]
    if (typeof saved === "number" && saved >= 0.0625 && saved <= 16) {
      mediaSpeed_ = saved
      broadcastMediaSpeed_(saved)
    }
  })
}

export const setMediaSpeed_ = (next: number): number => {
  const clamped = Math.round(Math.min(16, Math.max(0.0625, next)) * 100) / 100
  if (clamped === mediaSpeed_ && clamped !== 1) { return clamped }
  changed_ = true
  mediaSpeed_ = clamped
  const local = getLocalStorage()
  local && local.set({ [MEDIA_SPEED_KEY]: clamped }, runtimeError_)
  broadcastMediaSpeed_(clamped, clamped === 1)
  return clamped
}
