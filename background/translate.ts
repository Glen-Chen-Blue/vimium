import { browser_, runtimeError_ } from "./browser"
import { settingsCache_, updateHooks_ } from "./store"
import { ready_ } from "./settings"

interface Translation { source: string; target: string; text: string }
declare const AbortSignal: { timeout (ms: number): object; any (signals: object[]): object }
declare const AbortController: new () => { signal: { aborted: boolean }; abort (): void }
interface Entry { key: string; expires: number; result: Translation }
interface Job { promise: Promise<Translation>; clients: Set<string>; controller: InstanceType<typeof AbortController> }
const jobs = new Map<string, Job>()
const clients = new Map<string, Job>()
const cacheKey = "vc_translation_cache", lifetime = 30 * 60000
let recent: Entry[] = [], loaded: Promise<void> | undefined
let writes = Promise.resolve()

function saveRecent (): void {
  const session = browser_.storage.session
  writes = writes.then(async () => {
    if (recent.length) {
      browser_.alarms.create(cacheKey, { when: recent[0].expires })
      await session.set({ [cacheKey]: recent })
    } else {
      browser_.alarms.clear(cacheKey)
      await session.remove(cacheKey)
    }
  })
      .catch(() => { /* Storage quota must not prevent translation. */ })
}

async function restoreRecent (expiring = false): Promise<void> {
  try {
    const saved = (await browser_.storage.session.get(cacheKey))[cacheKey] as Entry[]
    if (Array.isArray(saved) && settingsCache_.translationMode !== "off") {
      recent = saved.filter(item => item.expires > Date.now()).slice(-256)
      if (!expiring && recent.length !== saved.length) { saveRecent() }
    }
  } catch { /* Use memory only when session storage is unavailable. */ }
}

browser_.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== cacheKey) { return }
  void ready_.then(async () => {
    await (loaded ||= restoreRecent(true))
    recent = recent.filter(item => item.expires > Date.now())
    saveRecent()
  })
})

function cancel (client: string): void {
  const job = clients.get(client)
  if (!job) { return }
  clients.delete(client)
  job.clients.delete(client)
  if (!job.clients.size) { job.controller.abort() }
}
const menuId = "vc-translate"
const menus = (browser_ as typeof chrome & { contextMenus: {
  create (item: { id: string; title: string; contexts: string[]; visible: boolean }, cb: () => void): void
  update (id: string, item: { visible: boolean }, cb: () => void): void
  onClicked: { addListener (fn: (info: { menuItemId: string; frameId?: number; selectionText?: string },
      tab?: chrome.tabs.Tab) => void): void }
} }).contextMenus

browser_.runtime.onInstalled.addListener(() => {
  void ready_.then(() => menus.create({ id: menuId, title: browser_.i18n.getMessage("translateSelection"),
    contexts: ["selection"], visible: settingsCache_.translationMode !== "off" }, runtimeError_))
})
updateHooks_.translationMode = mode => {
  menus.update(menuId, { visible: mode !== "off" }, runtimeError_)
  if (mode === "off") {
    jobs.forEach(job => job.controller.abort())
    recent = []
    saveRecent()
  }
}
menus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === menuId && tab && info.selectionText) {
    browser_.tabs.sendMessage(tab.id, { vcTranslateSelection: info.selectionText }, { frameId: info.frameId || 0 }, runtimeError_)
  }
})

async function request (text: string, target: string, signal: object, source = "auto"): Promise<Translation> {
  const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + source + "&dt=t&tl=" + target
  const init = { credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]), method: "POST" as const,
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "q=" + encodeURIComponent(text) }
  const response = await (fetch as GlobalFetch)(url, init)
  if (!response.ok) { throw new Error("HTTP " + response.status) }
  const data = await response.json() as unknown[]
  const translated = Array.isArray(data?.[0]) && data[0].map((part: unknown[]) =>
    Array.isArray(part) && typeof part[0] === "string" ? part[0] : "").join("")
  if (!translated) { throw new Error("format") }
  return { source: source === "auto" && typeof data[2] === "string" ? data[2] : source, target, text: translated }
}

async function translate (text: string, target: string, reverse: string, signal: { aborted: boolean }): Promise<Translation> {
  const canReverse = reverse !== target && ["en", "ja", "ko"].includes(reverse)
  // Only skip detection for strong Traditional Chinese cues. Leave ambiguous Han and Japanese to Google.
  const chinese = !(/[ぁ-ヿ가-힣]/ as RegExpOne).test(text) && (/[一-鿿]/ as RegExpOne).test(text)
  if (canReverse && chinese && (/[這個們會請說應該還讓裡現與為對將經過時後開關發無從嗎麼樣點擊輸譯網頁檔體設謝]/ as RegExpOne).test(text)) {
    return request(text, reverse, signal, "zh-TW")
  }
  const result = await request(text, target, signal)
  if (canReverse && !signal.aborted && (result.source === "zh-TW" || target === "zh-TW" && chinese
      && result.text.trim() === text.trim() && result.source !== "ja")) {
    return request(text, reverse, signal, "zh-TW")
  }
  return result
}

export async function translateText_ (text: string, privateTab: boolean, client = ""): Promise<Translation | null> {
  const { translationMode: mode, translationTarget, translationReverse: reverse } = settingsCache_
  if (mode === "off" || !text.trim() || text.length > 5000) { return null }
  const target = ["zh-TW", "en", "ja", "ko"].includes(translationTarget) ? translationTarget : "zh-TW"
  const key = target + ":" + reverse + ":" + text
  const id = privateTab ? "private:" + client + ":" + key : key
  let job = jobs.get(id)
  if (clients.get(client) !== job) { cancel(client) }
  if (!job || job.controller.signal.aborted) {
    const controller = new AbortController(), signal = controller.signal
    const run = async (): Promise<Translation> => {
      if (!privateTab) {
        await (loaded ||= restoreRecent())
        const hit = recent.find(item => item.key === key && item.expires > Date.now())
        if (hit) { return hit.result }
      }
      if (signal.aborted) { throw new Error("cancelled") }
      const result = await translate(text, target, reverse, signal)
      if (!privateTab && !signal.aborted && settingsCache_.translationMode !== "off") {
        const now = Date.now()
        recent = recent.filter(item => item.expires > now && item.key !== key)
        recent.push({ key, expires: now + lifetime, result })
        // Bound long paragraphs as well as entry count; other features share the session quota.
        let size = 0
        for (let i = recent.length - 1; i >= 0; i--) {
          size += recent[i].key.length + recent[i].result.text.length
          if (recent.length - i > 256 || size > 512000) { recent.splice(0, i + 1); break }
        }
        saveRecent()
      }
      return result
    }
    job = { controller, clients: new Set!<string>(), promise: run() }
    jobs.set(id, job)
  }
  job.clients.add(client)
  clients.set(client, job)
  try { return await job.promise } finally {
    if (jobs.get(id) === job) { jobs.delete(id) }
    if (clients.get(client) === job) { clients.delete(client) }
  }
}

browser_.runtime.onMessage.addListener((message, sender, respond) => {
  const msg = message as { vcTranslate?: unknown; vcCancel?: boolean } | null
  if (!msg || sender.id !== browser_.runtime.id || !msg.vcCancel && typeof msg.vcTranslate !== "string") { return false }
  const client = sender.tab?.id + ":" + sender.frameId + ":" + (sender as { documentId?: string }).documentId
  if (msg.vcCancel) { void ready_.then(() => cancel(client)); return false }
  void ready_.then(() => translateText_(msg.vcTranslate as string, !!sender.tab?.incognito, client)).then(respond, (error: Error) => {
    const reason = error.name === "TimeoutError" || error.name === "AbortError" ? "timeout"
        : error.name === "SyntaxError" || error.message === "format" ? "format"
        : error.message.startsWith("HTTP ") ? error.message : "network"
    respond({ target: settingsCache_.translationTarget, reason })
  })
  return true
})
