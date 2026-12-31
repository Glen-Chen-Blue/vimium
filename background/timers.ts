import { extTrans_ } from "./i18n"
import {
  framesForTab_, curTabId_, Origin2_, set_cPort
} from "./store"
import { browser_, runtimeError_ } from "./browser"
import { openTimerDonePopup } from "./timer_alerts"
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
  finished: ActiveTimer[]
}

const TIMERS_KEY = "vc_timers"
const ALARM_PREFIX = "vc_timer:"
const BADGE_ALARM = "vc_timer_badge"
const NOTE_PREFIX = "vc_timer_done:"

// --- Countdown Timers ---

let badgeRunning_: boolean | undefined
let badgeText_: string | undefined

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
  const name = nameParts.join(" ").trim() || extTrans_("defaultTimer", formatDuration_(durationSec))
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
      const local = browser_.storage.local
      if (!local) {
        timersCache_ = { presets: [], active: [], finished: [] }
        resolve(timersCache_)
        return
      }
      local.get(TIMERS_KEY, (items): void => {
        if (runtimeError_() || !items || !items[TIMERS_KEY]) {
          timersCache_ = { presets: [], active: [], finished: [] }
          resolve(timersCache_)
          return
        }
        const raw = items[TIMERS_KEY] as Partial<StoredTimers>
        timersCache_ = {
          presets: Array.isArray(raw.presets) ? raw.presets : [],
          active: Array.isArray(raw.active) ? raw.active : [],
          finished: Array.isArray(raw.finished) ? raw.finished : []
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
    active: data.active.map(t => ({ ...t })),
    finished: data.finished.slice()
  }
  timersWriteChain_ = timersWriteChain_.then((): Promise<void> => new Promise((resolve): void => {
    const local = browser_.storage.local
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
    let end = Infinity, paused = false
    for (const timer of list) {
      if (timer.paused) { paused = true }
      else if (timer.endTime > now) { end = Math.min(end, timer.endTime) }
    }
    const running = end < Infinity
    const remSec = Math.ceil((end - now) / 1000), mins = Math.ceil(remSec / 60)
    const text = !running ? paused ? "||" : "" : remSec < 60 ? "<1m"
        : mins >= 60 ? Math.floor(mins / 60) + "h" : mins + "m"
    if (text !== badgeText_) {
      badgeText_ = text
      action && action.setBadgeText({ text })
      action && text && action.setBadgeBackgroundColor({ color: running ? "#1a73e8" : "#5f6368" })
    }
    if (browser_.alarms && badgeRunning_ !== running) {
      badgeRunning_ = running
      if (running) { browser_.alarms.create(BADGE_ALARM, { periodInMinutes: 1 }) }
      else { browser_.alarms.clear(BADGE_ALARM) }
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
  const expired = data.active.filter(t => !t.paused && t.endTime <= now)
  for (const t of expired) { await onTimerFinished(t.id) }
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
  showHUD(extTrans_("timerStarted", name, formatDuration_(durationSec)))
  return timer
}

export const toggleActiveTimer_ = async (id: string): Promise<boolean> => {
  const data = await readStoredTimers()
  const timer = data.active.find(t => t.id === id)
  if (!timer) { return false }
  if (!timer.paused && timer.endTime <= Date.now()) { await onTimerFinished(id); return false }
  const now = Date.now()
  if (timer.paused) {
    const rem = Math.max(1, timer.remainingSec)
    timer.paused = false
    timer.endTime = now + rem * 1000
    browser_.alarms && browser_.alarms.create(ALARM_PREFIX + timer.id, { when: timer.endTime })
    showHUD(extTrans_("timerResumed", timer.name, formatRemaining_(rem)))
  } else {
    const rem = Math.max(1, Math.ceil((timer.endTime - now) / 1000))
    timer.paused = true
    timer.remainingSec = rem
    timer.endTime = 0
    browser_.alarms && browser_.alarms.clear(ALARM_PREFIX + timer.id)
    showHUD(extTrans_("timerPaused", timer.name, formatRemaining_(rem)))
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
    showHUD(extTrans_("timerCancelled", removed.name))
    return writeStoredTimers(data).then(() => true)
  }
  return timersCache_ ? apply(timersCache_) : readStoredTimers().then(apply)
}

export const deleteTimerPreset_ = (id: string): Promise<boolean> => {
  const apply = (data: StoredTimers): Promise<boolean> => {
    const idx = data.presets.findIndex(p => p.id === id)
    if (idx < 0) { return Promise.resolve(false) }
    const removed = data.presets.splice(idx, 1)[0]
    showHUD(extTrans_("presetRemoved", removed.name, formatDuration_(removed.durationSec)))
    return writeStoredTimers(data).then(() => true)
  }
  return timersCache_ ? apply(timersCache_) : readStoredTimers().then(apply)
}

// All alert surfaces consume the same persisted record, at most once, even after worker suspension.
export const consumeTimerAlert_ = async (noteId: string, restart: boolean): Promise<void> => {
  if (!noteId.startsWith(NOTE_PREFIX)) { return }
  const data = await readStoredTimers()
  const index = data.finished.findIndex(t => NOTE_PREFIX + t.id === noteId)
  if (index < 0) { return }
  const timer = data.finished.splice(index, 1)[0]
  browser_.notifications && browser_.notifications.clear(noteId)
  if (restart) { await startTimer_(timer.name, timer.durationSec) }
  else { await writeStoredTimers(data) }
}

const onTimerFinished = async (timerId: string): Promise<void> => {
  const data = await readStoredTimers()
  const idx = data.active.findIndex(t => t.id === timerId)
  if (idx < 0) { return }
  const timer = data.active[idx]
  if (timer.paused || timer.endTime > Date.now()) { return }
  data.active.splice(idx, 1)
  data.finished = data.finished.filter(t => t.endTime > Date.now() - 7 * 86400000)
  data.finished.push(timer)
  await writeStoredTimers(data)
  updateTimerBadge_(data.active)

  const noteId = NOTE_PREFIX + timer.id

  // 1. Focused popup window with pulsing alarm UI + 3-round chime + Restart/Dismiss buttons
  openTimerDonePopup(timer, noteId, formatDuration_(timer.durationSec))

  // 2. System notification with Restart button
  const browserNotifications = browser_.notifications
  if (browserNotifications) {
    const opts = {
      type: "basic",
      iconUrl: Origin2_ + "icons/icon128.png",
      title: `⏰ ${extTrans_("timerDone")} ${timer.name}`,
      message: extTrans_("timerFinished", formatDuration_(timer.durationSec)),
      buttons: [{ title: extTrans_("timerRestart") }],
      priority: 2,
      requireInteraction: true
    } as chrome.notifications.NotificationOptions
    browserNotifications.create(noteId, opts, runtimeError_)
  }

  // 3. HUD on currently active tab
  const ref = framesForTab_.get(curTabId_)
  if (ref && ref.cur_) {
    set_cPort(ref.cur_)
    showHUD(`⏰ ${extTrans_("timerDone")} ${timer.name} (${formatDuration_(timer.durationSec)})`)
  }
}

let timersInited_ = false

export const initTimers_ = (): void => {
  if (timersInited_) { return }
  timersInited_ = true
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
    browserNotifications.onButtonClicked.addListener((id, button): void => {
      void consumeTimerAlert_(id, button === 0)
    })
    // Closing only the system notification must leave the popup's Restart usable.
    browserNotifications.onClicked.addListener((id): void => {
      if (id.startsWith(NOTE_PREFIX)) { browserNotifications.clear(id) }
    })
  }
  browser_.runtime.onMessage.addListener((msg, _sender, respond) => {
    const m = msg as { vcTimerAction?: string; noteId?: string } | null
    if (!m || !m.noteId || (m.vcTimerAction !== "restart" && m.vcTimerAction !== "dismiss")) { return false }
    void consumeTimerAlert_(m.noteId, m.vcTimerAction === "restart").then(() => respond({ ok: true }))
    return true
  })
}

export const restoreTimers_ = (): void => {
  if (!browser_.alarms) { return }
  browser_.alarms.getAll((alarms): void => {
    const scheduled = new Set!((alarms || []).map(a => a.name))
    void getTimersState_().then((data): void => {
      if (badgeRunning_ == null) { badgeRunning_ = scheduled.has(BADGE_ALARM) }
      for (const t of data.active) {
        if (!t.paused && !scheduled.has(ALARM_PREFIX + t.id)) {
          browser_.alarms.create(ALARM_PREFIX + t.id, { when: t.endTime })
        }
      }
      updateTimerBadge_(data.active)
    })
  })
}
