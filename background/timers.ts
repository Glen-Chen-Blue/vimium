import {
  framesForTab_, curTabId_, OnChrome, Origin2_, runOnTee_, set_cPort
} from "./store"
import { browser_, runtimeError_ } from "./browser"
import { showHUD } from "./ports"

const getActionApi = (): typeof browser_.browserAction | null =>
  (Build.MV3 ? (browser_ as unknown as { action?: typeof browser_.browserAction }).action : browser_.browserAction) || null

export interface TimerPreset {
  id: string
  name: string
  durationSec: number
  lastUsed: number
}

export interface ActiveTimer {
  id: string
  name: string
  durationSec: number
  endTime: number
  remainingSec: number
  paused: boolean
}

interface StoredTimers {
  presets: TimerPreset[]
  active: ActiveTimer[]
}

const MEDIA_SPEED_KEY = "vc_mediaSpeed"
const TIMERS_KEY = "vc_timers"
const ALARM_PREFIX = "vc_timer:"
const BADGE_ALARM = "vc_timer_badge"
const NOTE_PREFIX = "vc_timer_done:"

let mediaSpeed_ = 1
let mediaSpeedLoaded_ = false

const getLocalStorage = (): chrome.storage.StorageArea | null =>
  browser_.storage && browser_.storage.local || null

export const getMediaSpeed_ = (): number => mediaSpeed_

export const broadcastMediaSpeed_ = (speed: number): void => {
  framesForTab_.forEach((frames): void => {
    for (const port of frames.ports_) {
      try {
        port.postMessage({ N: kBgReq.mediaSpeed, s: speed })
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
    if (runtimeError_() || !items) { return }
    const saved = items[MEDIA_SPEED_KEY]
    if (typeof saved === "number" && saved >= 0.0625 && saved <= 16) {
      mediaSpeed_ = saved
      if (saved !== 1) {
        broadcastMediaSpeed_(saved)
      }
    }
  })
}

export const setMediaSpeed_ = (next: number): number => {
  const clamped = Math.round(Math.min(16, Math.max(0.0625, next)) * 100) / 100
  mediaSpeed_ = clamped
  const local = getLocalStorage()
  local && local.set({ [MEDIA_SPEED_KEY]: clamped }, runtimeError_)
  broadcastMediaSpeed_(clamped)
  return clamped
}

// --- Countdown Timers ---

const finishedTimersForRestart_ = new Map<string, { name: string; durationSec: number }>()

export const formatDuration_ = (sec: number): string => {
  const total = Math.max(1, Math.round(sec))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  let out = ""
  if (h) { out += h + "h" }
  if (m) { out += m + "m" }
  if (s || !out) { out += s + "s" }
  return out
}

export const formatRemaining_ = (sec: number): string => {
  const total = Math.max(0, Math.ceil(sec))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => n < 10 ? "0" + n : "" + n
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

const parseDurationToken = (token: string): number => {
  const trimmed = token.trim().toLowerCase()
  if (!trimmed) { return 0 }
  // hh:mm:ss or mm:ss
  const colonMatch = (<RegExpOne> /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/).exec(trimmed)
  if (colonMatch) {
    const a = +colonMatch[1], b = +colonMatch[2], c = colonMatch[3] != null ? +colonMatch[3] : -1
    return c >= 0 ? a * 3600 + b * 60 + c : a * 60 + b
  }
  // e.g. 1h30m, 25m, 90s, 1.5h, 0.5m
  const unitRe = <RegExpOne> /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?$/
  const unitMatch = unitRe.exec(trimmed)
  if (unitMatch && (unitMatch[1] || unitMatch[2] || unitMatch[3])) {
    const h = unitMatch[1] ? parseFloat(unitMatch[1]) : 0
    const m = unitMatch[2] ? parseFloat(unitMatch[2]) : 0
    const s = unitMatch[3] ? parseFloat(unitMatch[3]) : 0
    return Math.round(h * 3600 + m * 60 + s)
  }
  // plain number -> minutes
  if ((<RegExpOne> /^\d+(?:\.\d+)?$/).test(trimmed)) {
    return Math.round(parseFloat(trimmed) * 60)
  }
  return 0
}

export const parseTimerInput_ = (raw: string): { durationSec: number; name: string } | null => {
  const trimmed = raw.trim()
  if (!trimmed) { return null }
  const parts = trimmed.split(/\s+/)
  let durationSec = parseDurationToken(parts[0])
  let nameParts: string[] = []
  if (durationSec > 0) {
    nameParts = parts.slice(1)
  } else if (parts.length > 1) {
    durationSec = parseDurationToken(parts[parts.length - 1])
    if (durationSec > 0) {
      nameParts = parts.slice(0, -1)
    }
  }
  if (durationSec <= 0 || durationSec > 86400 * 7) { return null }
  const name = nameParts.join(" ").trim() || `${formatDuration_(durationSec)} Timer`
  return { durationSec, name }
}

let timersCache_: StoredTimers | null = null
let timersLoadPromise_: Promise<StoredTimers> | null = null
let timersWriteChain_: Promise<void> = Promise.resolve()

const readStoredTimers = (): Promise<StoredTimers> => {
  if (timersCache_) {
    return Promise.resolve(timersCache_)
  }
  if (!timersLoadPromise_) {
    timersLoadPromise_ = new Promise((resolve): void => {
      const local = getLocalStorage()
      if (!local) {
        timersCache_ = { presets: [], active: [] }
        resolve(timersCache_)
        return
      }
      local.get(TIMERS_KEY, (items): void => {
        if (runtimeError_() || !items || !items[TIMERS_KEY]) {
          timersCache_ = { presets: [], active: [] }
          resolve(timersCache_)
          return
        }
        const raw = items[TIMERS_KEY] as Partial<StoredTimers>
        timersCache_ = {
          presets: Array.isArray(raw.presets) ? raw.presets : [],
          active: Array.isArray(raw.active) ? raw.active : []
        }
        resolve(timersCache_)
      })
    })
  }
  return timersLoadPromise_
}

const writeStoredTimers = (data: StoredTimers): Promise<void> => {
  timersCache_ = data
  const snapshot: StoredTimers = {
    presets: data.presets.slice(),
    active: data.active.slice()
  }
  timersWriteChain_ = timersWriteChain_.then((): Promise<void> => new Promise((resolve): void => {
    const local = getLocalStorage()
    if (!local) { resolve(); return }
    local.set({ [TIMERS_KEY]: snapshot }, (): void => {
      runtimeError_()
      resolve()
    })
  }))
  return timersWriteChain_
}

export const updateTimerBadge_ = (active?: ActiveTimer[]): void => {
  const apply = (list: ActiveTimer[]): void => {
    const action = getActionApi()
    const now = Date.now()
    const running = list.filter(t => !t.paused && t.endTime > now).sort((a, b) => a.endTime - b.endTime)
    if (running.length > 0) {
      const remSec = Math.max(1, Math.ceil((running[0].endTime - now) / 1000))
      const mins = Math.ceil(remSec / 60)
      const text = remSec < 60 ? "<1m" : mins >= 60 ? Math.floor(mins / 60) + "h" : mins + "m"
      action && action.setBadgeText({ text })
      action && action.setBadgeBackgroundColor({ color: "#1a73e8" })
      browser_.alarms && browser_.alarms.create(BADGE_ALARM, { periodInMinutes: 1 })
    } else if (list.some(t => t.paused)) {
      action && action.setBadgeText({ text: "||" })
      action && action.setBadgeBackgroundColor({ color: "#5f6368" })
      browser_.alarms && browser_.alarms.clear(BADGE_ALARM)
    } else {
      action && action.setBadgeText({ text: "" })
      browser_.alarms && browser_.alarms.clear(BADGE_ALARM)
    }
  }
  if (active) {
    apply(active)
  } else {
    void readStoredTimers().then(data => apply(data.active))
  }
}

export const getTimersState_ = async (): Promise<StoredTimers> => {
  const data = await readStoredTimers()
  const now = Date.now()
  // Clean up any stale running timers that already expired > 5s ago without firing
  const filtered = data.active.filter(t => t.paused || t.endTime > now - 5000)
  if (filtered.length !== data.active.length) {
    data.active = filtered
    await writeStoredTimers(data)
    updateTimerBadge_(data.active)
  }
  return data
}

export const startTimer_ = async (name: string, durationSec: number): Promise<ActiveTimer> => {
  const data = await readStoredTimers()
  const now = Date.now()
  const id = `${now}_${Math.random().toString(36).slice(2, 7)}`
  const timer: ActiveTimer = {
    id,
    name,
    durationSec,
    endTime: now + durationSec * 1000,
    remainingSec: durationSec,
    paused: false
  }
  data.active.push(timer)
  const presetId = `${durationSec}|${name.toLowerCase()}`
  const existingIdx = data.presets.findIndex(p => p.id === presetId)
  const preset: TimerPreset = { id: presetId, name, durationSec, lastUsed: now }
  if (existingIdx >= 0) {
    data.presets.splice(existingIdx, 1)
  }
  data.presets.unshift(preset)
  if (data.presets.length > 30) {
    data.presets.length = 30
  }
  await writeStoredTimers(data)
  browser_.alarms && browser_.alarms.create(ALARM_PREFIX + id, { when: timer.endTime })
  updateTimerBadge_(data.active)
  showHUD(`Timer started: "${name}" (${formatDuration_(durationSec)})`)
  return timer
}

export const toggleActiveTimer_ = async (id: string): Promise<boolean> => {
  const data = await readStoredTimers()
  const timer = data.active.find(t => t.id === id)
  if (!timer) { return false }
  const now = Date.now()
  if (timer.paused) {
    const rem = Math.max(1, timer.remainingSec)
    timer.paused = false
    timer.endTime = now + rem * 1000
    browser_.alarms && browser_.alarms.create(ALARM_PREFIX + timer.id, { when: timer.endTime })
    showHUD(`Resumed timer: "${timer.name}" (${formatRemaining_(rem)} left)`)
  } else {
    const rem = Math.max(1, Math.ceil((timer.endTime - now) / 1000))
    timer.paused = true
    timer.remainingSec = rem
    timer.endTime = 0
    browser_.alarms && browser_.alarms.clear(ALARM_PREFIX + timer.id)
    showHUD(`Paused timer: "${timer.name}" (${formatRemaining_(rem)} left)`)
  }
  await writeStoredTimers(data)
  updateTimerBadge_(data.active)
  return true
}

export const cancelActiveTimer_ = (id: string): Promise<boolean> => {
  const apply = (data: StoredTimers): Promise<boolean> => {
    const idx = data.active.findIndex(t => t.id === id)
    if (idx < 0) { return Promise.resolve(false) }
    const removed = data.active.splice(idx, 1)[0]
    browser_.alarms && browser_.alarms.clear(ALARM_PREFIX + id)
    updateTimerBadge_(data.active)
    showHUD(`Cancelled timer: "${removed.name}"`)
    return writeStoredTimers(data).then(() => true)
  }
  return timersCache_ ? apply(timersCache_) : readStoredTimers().then(apply)
}

export const deleteTimerPreset_ = (id: string): Promise<boolean> => {
  const apply = (data: StoredTimers): Promise<boolean> => {
    const idx = data.presets.findIndex(p => p.id === id)
    if (idx < 0) { return Promise.resolve(false) }
    const removed = data.presets.splice(idx, 1)[0]
    showHUD(`Deleted preset: "${removed.name}" (${formatDuration_(removed.durationSec)})`)
    return writeStoredTimers(data).then(() => true)
  }
  return timersCache_ ? apply(timersCache_) : readStoredTimers().then(apply)
}

export const clearTimerNotification_ = (noteId: string): void => {
  finishedTimersForRestart_.delete(noteId)
  browser_.notifications && browser_.notifications.clear(noteId)
}

const showInPageTimerDone = (timer: ActiveTimer, durText: string, noteId: string): boolean => {
  const ref = framesForTab_.get(curTabId_)
  const target = ref && (ref.top_ || ref.cur_)
  if (!target) { return false }
  try {
    target.postMessage({
      N: kBgReq.timerDone,
      n: timer.name,
      d: durText,
      s: timer.durationSec,
      i: noteId
    })
    return true
  } catch {
    return false
  }
}

const openTimerDonePopup = (timer: ActiveTimer, noteId: string): void => {
  const durText = formatDuration_(timer.durationSec)
  const url = Origin2_ + "pages/timer_done.html?name=" + encodeURIComponent(timer.name)
      + "&dur=" + encodeURIComponent(durText)
      + "&sec=" + encodeURIComponent(String(timer.durationSec))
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

const onTimerFinished = async (timerId: string): Promise<void> => {
  const data = await readStoredTimers()
  const idx = data.active.findIndex(t => t.id === timerId)
  if (idx < 0) { return }
  const timer = data.active.splice(idx, 1)[0]
  await writeStoredTimers(data)
  updateTimerBadge_(data.active)

  const noteId = NOTE_PREFIX + timer.id
  finishedTimersForRestart_.set(noteId, { name: timer.name, durationSec: timer.durationSec })

  // 1. Focused popup window with pulsing alarm UI + 3-round chime + Restart/Dismiss buttons
  openTimerDonePopup(timer, noteId)

  // 2. System notification with Restart button
  const browserNotifications = browser_.notifications
  if (browserNotifications) {
    const opts = {
      type: "basic",
      iconUrl: Origin2_ + "icons/icon128.png",
      title: `\u23f0 Timer Done: ${timer.name}`,
      message: `Finished ${formatDuration_(timer.durationSec)} countdown.`,
      buttons: [{ title: "Restart" }],
      priority: 2,
      requireInteraction: true
    } as chrome.notifications.NotificationOptions
    browserNotifications.create(noteId, opts, runtimeError_)
  }

  // 3. HUD on currently active tab
  const ref = framesForTab_.get(curTabId_)
  if (ref && ref.cur_) {
    set_cPort(ref.cur_)
    showHUD(`\u23f0 Timer done: "${timer.name}" (${formatDuration_(timer.durationSec)})`)
  }
}

let timersInited_ = false

export const initTimers_ = (): void => {
  if (timersInited_) { return }
  timersInited_ = true
  initMediaSpeed_()
  if (browser_.alarms) {
    browser_.alarms.onAlarm.addListener((alarm): void => {
      if (alarm.name === BADGE_ALARM) {
        updateTimerBadge_()
      } else if (alarm.name.startsWith(ALARM_PREFIX)) {
        void onTimerFinished(alarm.name.slice(ALARM_PREFIX.length))
      }
    })
  }
  const browserNotifications = browser_.notifications
  if (browserNotifications) {
    browserNotifications.onButtonClicked && browserNotifications.onButtonClicked.addListener((noteId, btnIdx): void => {
      if (!noteId.startsWith(NOTE_PREFIX)) { return }
      const info = finishedTimersForRestart_.get(noteId)
      finishedTimersForRestart_.delete(noteId)
      browserNotifications.clear(noteId)
      if (btnIdx === 0 && info) {
        const ref = framesForTab_.get(curTabId_)
        ref && ref.cur_ && set_cPort(ref.cur_)
        void startTimer_(info.name, info.durationSec)
      }
    })
    browserNotifications.onClicked && browserNotifications.onClicked.addListener((noteId): void => {
      if (!noteId.startsWith(NOTE_PREFIX)) { return }
      finishedTimersForRestart_.delete(noteId)
      browserNotifications.clear(noteId)
    })
  }
  const rtOnMsg = browser_.runtime && (browser_.runtime as unknown as {
    onMessage?: { addListener (cb: (msg: unknown, sender: unknown, sendResponse: (r?: unknown) => void) => void): void }
  }).onMessage
  if (rtOnMsg) {
    rtOnMsg.addListener((msg, _sender, sendResponse): void => {
      const m = msg as { vcTimerAction?: string; name?: string; durationSec?: number; noteId?: string } | null
      if (!m || !m.vcTimerAction) { return }
      if (m.noteId) {
        finishedTimersForRestart_.delete(m.noteId)
        browser_.notifications && browser_.notifications.clear(m.noteId)
      }
      if (m.vcTimerAction === "restart" && m.name && typeof m.durationSec === "number" && m.durationSec > 0) {
        const ref = framesForTab_.get(curTabId_)
        ref && ref.cur_ && set_cPort(ref.cur_)
        void startTimer_(m.name, m.durationSec)
      }
      sendResponse({ ok: true })
    })
  }
  // Restore badge & alarms on worker wake-up
  void readStoredTimers().then((data): void => {
    const now = Date.now()
    for (const t of data.active) {
      if (!t.paused) {
        if (t.endTime <= now) {
          void onTimerFinished(t.id)
        } else {
          browser_.alarms && browser_.alarms.create(ALARM_PREFIX + t.id, { when: t.endTime })
        }
      }
    }
    updateTimerBadge_(data.active)
  })
}
