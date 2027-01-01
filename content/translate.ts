import { doc, fgCache, injector, isEnabled_ } from "../lib/utils"
import { deepActiveEl_unsafe_, getSelection_ } from "../lib/dom_utils"
import { wndSize_ } from "../lib/rect"
import { post_ } from "./port"

interface Speech { lang: string; onend: () => void; onerror: () => void }
declare const SpeechSynthesisUtterance: new (text: string) => Speech
declare const speechSynthesis: { cancel (): void; speak (item: Speech): void }

interface Result { text: string; target: string; source: string }
let host: HTMLDivElement | null = null
let handleKey: ((e: KeyboardEvent) => void) | null = null
let speaking = false
let pending = false
const reader = injector === null && location.pathname === "/pages/pdf.html"

function cancelTranslation (): void {
  if (pending && chrome.runtime.id) { chrome.runtime.sendMessage({ vcCancel: true }) }
  pending = false
}

function closeTranslation (): void {
  cancelTranslation()
  host?.remove()
  host = handleKey = null
  if (speaking) { speechSynthesis.cancel(); speaking = false }
}

function selectedText (): string {
  const active = deepActiveEl_unsafe_() as HTMLInputElement | null
  if (active?.type === "password") { return "" }
  const text = active && active.selectionStart != null && active.selectionEnd != null
      ? active.value.slice(active.selectionStart, active.selectionEnd) : getSelection_().toString()
  return reader ? text.replace(/([a-z])-\n(?=[a-z])/g as RegExpG, "$1").replace(/([^\n])\n(?=[^\n])/g as RegExpG, "$1 ").trim()
      : text.trim()
}

function show (text: string, manual: boolean, icon: boolean, x?: number, y?: number): void {
  closeTranslation()
  if (!isEnabled_ || fgCache.x === "off" || !doc.documentElement || !manual && !text) { return }
  const zh = chrome.i18n.getMessage("lang1") === "zh_TW"
  const box = host = doc.createElement("div")
  box.id = "vc-translate"
  box.style.cssText = "all:initial;position:fixed;z-index:2147483647;width:max-content;"
      + (icon ? "left:0;top:0" : "top:clamp(8px,2vh,20px);right:clamp(8px,2vw,20px)")
  const root = box.attachShadow!({ mode: "closed" })
  const style = doc.createElement("style")
  style.textContent = `.panel{font:14px/1.65 system-ui,sans-serif;color-scheme:${fgCache.d ? "dark" : "light"};
    color:${fgCache.d ? "#f1f5fb" : "#162338"};background:${fgCache.d ? "#1c212b" : "#fff"};
    border:1px solid #8794a855;border-radius:16px;box-shadow:0 8px 36px #0003,0 2px 6px #0002;
    padding:${icon ? "2px" : "clamp(12px,3vw,16px)"};box-sizing:border-box;width:${icon ? "auto" : "min(400px,96vw,100vw - 16px)"};
    max-height:min(96vh,100vh - 16px);overflow:auto;overscroll-behavior:contain}
    header,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between}
    strong{flex:1;overflow-wrap:anywhere;font-size:13px;color:${fgCache.d ? "#a8caff" : "#174fa6"}}
    button{font:500 13px/1.4 system-ui;border:0;cursor:pointer;border-radius:9px;padding:6px 10px;background:#8794a820;color:inherit}
    footer button.web{margin-left:auto;background:transparent;color:${fgCache.d ? "#a8caff" : "#174fa6"}}.web:hover{text-decoration:underline}
    header button{font-size:22px;line-height:1;padding:4px 8px;background:transparent}
    button:hover{background:#8794a842}button.primary{background:#185abc;color:white}button.primary:hover{background:#14499a}
    button:disabled{opacity:.55;cursor:default}button:focus-visible,textarea:focus-visible{outline:2px solid #548df0;outline-offset:2px}
    .result{white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;margin:10px 0;user-select:text;
    max-height:40vh;padding:10px 12px;border-radius:10px;font-size:16px;line-height:1.65;color:inherit;
    background:${fgCache.d ? "#283649" : "#edf4ff"}}.result:empty{display:none}
    .loading:before{content:'';display:inline-block;width:12px;height:12px;margin-right:8px;border:2px solid #8885;
    border-top-color:currentColor;border-radius:50%;animation:spin .8s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.loading:before{animation:none}}
    textarea{width:100%;box-sizing:border-box;display:block;color:${fgCache.d ? "#cbd5e4" : "#425269"};background:transparent;
    font:inherit;resize:none;min-height:36px;max-height:28vh;border:1px solid transparent;border-radius:8px;padding:5px 7px;margin:8px 0}
    textarea:hover,textarea:focus{border-color:#8794a899}`
  const panel = doc.createElement("div")
  panel.className = "panel"
  root.append!(style, panel)
  doc.documentElement.appendChild(box)
  function button (parent: HTMLElement, label: string, action: () => void): HTMLButtonElement {
    const b = doc.createElement("button")
    b.textContent = label
    b.onclick = e => { if (e.isTrusted) { action() } }
    parent.appendChild(b)
    return b
  }
  if (icon) {
    const trigger = button(panel, "文A", () => show(text, false, false))
    trigger.title = chrome.i18n.getMessage("translateSelection")
    trigger.className = "primary"
    trigger.onmousedown = e => e.preventDefault()
    const w = box.offsetWidth, h = box.offsetHeight, height = wndSize_()
    box.style.left = Math.max(8, Math.min(innerWidth - w - 8, x! + 8)) + "px"
    box.style.top = Math.max(8, y! + h + 12 > height ? y! - h - 10 : y! + 10) + "px"
    return
  }
  panel.setAttribute("role", "dialog")
  const header = doc.createElement("header"), title = doc.createElement("strong"), footer = doc.createElement("footer")
  title.textContent = zh ? "Google 翻譯" : "Google Translate"
  panel.setAttribute("aria-label", title.textContent)
  header.appendChild(title)
  const close = button(header, "×", closeTranslation)
  close.title = zh ? "關閉 (Esc)" : "Close (Esc)"
  close.setAttribute("aria-label", close.title)
  const input = doc.createElement("textarea"), output = doc.createElement("p")
  output.className = "result"
  input.dir = output.dir = "auto"
  output.setAttribute("aria-live", "polite")
  panel.append!(header, input, output, footer)
  input.value = text
  input.rows = 1
  input.title = zh ? "編輯原文 (e) · 全選取代 (i)" : "Edit source (e) · Replace all (i)"
  input.setAttribute("aria-label", input.title)
  function resizeInput (): void {
    input.style.height = "auto"
    input.style.height = (input.value ? input.scrollHeight + 2 : 80) + "px"
  }
  resizeInput()
  input.maxLength = 5000
  input.placeholder = zh ? "輸入要翻譯的文字" : "Enter text to translate"
  let result: Result | null = null, version = 0, fallbackTarget = "zh-TW"
  function openGoogle (): void {
    window.open("https://translate.google.com/?sl=auto&tl=" + encodeURIComponent(result?.target || fallbackTarget)
        + "&text=" + encodeURIComponent(text) + "&op=translate", "_blank", "noopener,noreferrer")
  }
  function speak (translated: boolean): void {
    if (!result || typeof speechSynthesis === "undefined") { return }
    const utterance = new SpeechSynthesisUtterance(translated ? result.text : text)
    utterance.lang = translated ? result.target : result.source
    speechSynthesis.cancel()
    speaking = true
    utterance.onend = utterance.onerror = () => { speaking = false }
    speechSynthesis.speak(utterance)
  }
  function copy (): void {
    if (!result) { return }
    post_({ H: kFgReq.copy, s: result.text })
  }
  function unavailable (reason: string): void {
    const message = reason === "connection" ? zh ? "擴充功能連線中斷，請重新整理頁面。" : "Extension disconnected. Reload this page."
        : reason === "timeout" ? zh ? "Google 翻譯連線逾時。" : "Google Translate timed out."
        : reason === "format" ? zh ? "Google 未回傳可用的譯文。" : "Google returned an unreadable translation."
        : reason === "HTTP 429" ? zh ? "Google 暫時限制請求，請稍後再試 (HTTP 429)。" : "Google rate limit reached (HTTP 429). Try again later."
        : reason.startsWith("HTTP ") ? (zh ? "Google 翻譯請求失敗：" : "Google Translate request failed: ") + reason
        : zh ? "無法連線至 Google 翻譯，請檢查網路。" : "Cannot reach Google Translate. Check your connection."
    output.textContent = message
    retry.hidden = reason === "connection"
  }
  function submit (): void {
    if (pending) { return }
    text = input.value.trim()
    if (!text || fgCache.x === "off") { return }
    input.blur()
    const id = ++version
    result = null
    retry.hidden = true
    translateBtn.hidden = copyBtn.disabled = true
    web.disabled = false
    if (text.length > 5000) {
      output.textContent = zh ? "請選取 5,000 字以內。" : "Select up to 5,000 characters."
      return
    }
    output.textContent = zh ? "翻譯中…" : "Translating…"
    if (!chrome.runtime.id) { unavailable("connection"); return }
    pending = true
    output.classList.add("loading")
    chrome.runtime.sendMessage({ vcTranslate: text }, (data: Result & { reason?: string } | null) => {
      const failed = !!(chrome.runtime.lastError as unknown)
      if (host !== box || version !== id) { return }
      pending = false
      output.classList.remove("loading")
      if (!data?.text || failed) {
        fallbackTarget = data?.target || "zh-TW"
        unavailable(data?.reason || "connection")
        return
      } else {
        result = data
        const names: Record<string, string> = zh
            ? { en: "英文", "zh-TW": "繁體中文", "zh-CN": "簡體中文", ja: "日文", ko: "韓文", auto: "自動偵測" }
            : { en: "English", "zh-TW": "Traditional Chinese", "zh-CN": "Simplified Chinese", ja: "Japanese", ko: "Korean", auto: "Auto" }
        title.textContent = (names[data.source] || data.source) + " → " + (names[data.target] || data.target)
        output.textContent = data.text
        copyBtn.hidden = copyBtn.disabled = false
      }
    })
  }
  const translateBtn = button(footer, zh ? "翻譯 (Ctrl+Enter)" : "Translate (Ctrl+Enter)", submit)
  const copyBtn = button(footer, zh ? "複製" : "Copy", copy)
  translateBtn.className = copyBtn.className = "primary"
  copyBtn.hidden = true
  const web = button(footer, zh ? "開啟 Google 翻譯 ↗" : "Open Google Translate ↗", openGoogle)
  web.className = "web"
  const retry = button(footer, zh ? "重試" : "Retry", submit)
  retry.hidden = true
  handleKey = e => {
    if (e.isComposing) { return }
    if (e.key === "Escape") {
      if (root.activeElement === input) { input.blur() }
      else { closeTranslation() }
    }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { submit() }
    else if (root.activeElement === input && e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
        && (e.key === "h" || e.key === "l")) {
      getSelection_().modify("move", e.key === "h" ? "backward" : "forward", "character")
    }
    else if (root.activeElement === input || e.ctrlKey || e.metaKey || e.altKey) { return }
    else if (e.key === "e" || e.key === "i") {
      input.focus()
      input.setSelectionRange(e.key === "i" ? 0 : input.value.length, input.value.length)
    }
    else if (e.key === "y") { copy() }
    else if (e.key === "s" || e.key === "S") { speak(e.key === "S") }
    else if (e.key === "Enter" && text && !root.activeElement) { openGoogle() }
    else { return }
    ; (e as KeyboardEventToPrevent).preventDefault()
  }
  input.oninput = () => {
    cancelTranslation()
    version++
    result = null
    text = ""
    title.textContent = zh ? "Google 翻譯" : "Google Translate"
    output.classList.remove("loading")
    output.textContent = ""
    retry.hidden = copyBtn.hidden = web.disabled = true
    translateBtn.hidden = false
    translateBtn.disabled = !input.value.trim()
    resizeInput()
  }
  if (manual) { translateBtn.disabled = web.disabled = true; input.focus() }
  else { submit() }
}

export function translate_ (manual = false): void {
  const text = manual ? "" : selectedText()
  show(text, manual || !text, false)
}

if (!injector && chrome.runtime && chrome.runtime.id) {
  window.addEventListener("pagehide", closeTranslation)
  chrome.runtime.onMessage.addListener((msg, sender) => {
    const text = (msg as { vcTranslateSelection?: string } | null)?.vcTranslateSelection
    if (sender.id === chrome.runtime.id && typeof text === "string" && (deepActiveEl_unsafe_() as HTMLInputElement | null)?.type !== "password") {
      show(text, false, false)
    }
    return false
  })
  window.addEventListener("keydown", e => {
    if (!host || !e.isTrusted) { return }
    if (handleKey) {
      handleKey(e)
      if (e.defaultPrevented || e.target === host) { e.stopImmediatePropagation() }
    } else if (e.key === "Escape") { closeTranslation() }
  }, true)
  window.addEventListener("pointerdown", e => {
    if (host && e.target !== host) { closeTranslation() }
  }, true)
  window.addEventListener("mouseup", e => {
    if (!e.isTrusted || !isEnabled_ || e.button !== 0 || host || fgCache.x !== "click" && fgCache.x !== "auto"
        || getSelection_().isCollapsed && !(deepActiveEl_unsafe_() as HTMLInputElement | null)?.selectionEnd) { return }
    const text = selectedText()
    if (text) { show(text, false, fgCache.x === "click", e.clientX, e.clientY) }
  }, true)
}
