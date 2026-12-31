import { framesForTab_, curTabId_, OnChrome, Origin2_, runOnTee_ } from "./store"
import { browser_, runtimeError_ } from "./browser"
import type { ActiveTimer } from "./timers"

const showInPageTimerDone = (timer: ActiveTimer, durText: string, noteId: string): boolean => {
  const ref = framesForTab_.get(curTabId_)
  const target = ref && (ref.top_ || ref.cur_)
  if (!target) { return false }
  try {
    target.postMessage({
      N: kBgReq.timerDone,
      n: timer.name,
      d: durText,
      i: noteId
    })
    return true
  } catch {
    return false
  }
}

export const openTimerDonePopup = (timer: ActiveTimer, noteId: string, durText: string): void => {
  const url = Origin2_ + "pages/timer_done.html?name=" + encodeURIComponent(timer.name)
      + "&dur=" + encodeURIComponent(durText)
      + "&note=" + encodeURIComponent(noteId)
  const wndApi = browser_.windows
  if (!wndApi || !wndApi.create) {
    showInPageTimerDone(timer, durText, noteId)
    if (OnChrome && runOnTee_) { void runOnTee_(kTeeTask.Beep, 0, null) }
    return
  }
  const width = 420, height = 270
  const openAt = (left?: number, top?: number): void => {
    const createData = {
      url,
      type: "popup",
      state: "normal",
      focused: true,
      width,
      height
    } as chrome.windows.CreateData
    if (typeof left === "number" && typeof top === "number") {
      createData.left = Math.max(0, Math.round(left))
      createData.top = Math.max(0, Math.round(top))
    }
    wndApi.create(createData, (wnd): void => {
      const err = runtimeError_()
      if (err || !wnd) {
        showInPageTimerDone(timer, durText, noteId)
        if (OnChrome && runOnTee_) { void runOnTee_(kTeeTask.Beep, 0, null) }
        return
      }
      if (wndApi.update && (wnd.state !== "normal" || (wnd.width && wnd.width > width + 60))) {
        const upd: chrome.windows.UpdateInfo = { state: "normal", width, height }
        if (typeof left === "number" && typeof top === "number") {
          upd.left = Math.max(0, Math.round(left))
          upd.top = Math.max(0, Math.round(top))
        }
        wndApi.update(wnd.id, upd, runtimeError_)
      }
    })
  }
  if (wndApi.getLastFocused) {
    wndApi.getLastFocused((curWnd): void => {
      runtimeError_()
      // On macOS Full Screen, chrome.windows.create forces new popups to fullscreen;
      // show a small centered in-page modal + offscreen chime instead.
      if (curWnd && curWnd.state === "fullscreen") {
        showInPageTimerDone(timer, durText, noteId)
        if (OnChrome && runOnTee_) { void runOnTee_(kTeeTask.Beep, 0, null) }
        return
      }
      if (curWnd && typeof curWnd.left === "number" && typeof curWnd.top === "number"
          && typeof curWnd.width === "number" && typeof curWnd.height === "number") {
        openAt(curWnd.left + (curWnd.width - width) / 2, curWnd.top + (curWnd.height - height) / 2)
      } else {
        openAt()
      }
    })
  } else {
    openAt()
  }
}
