"use strict"
;(function (): void {
  const win = globalThis as any
  const doc = win.document
  const params = new win.URLSearchParams(location.search)
  const msg = win.chrome.i18n.getMessage
  const name: string = params.get("name") || msg("timerName")
  const dur: string = params.get("dur") || ""
  const noteId: string = params.get("note") || ""

  doc.documentElement.lang = msg("lang1") ? "zh-TW" : "en"
  doc.title = "\u23f0 " + name + " \u2014 " + msg("timerDone")
  doc.getElementById("done").textContent = msg("timerDone")
  doc.getElementById("restart").firstChild.data = msg("timerRestart")
  doc.getElementById("dismiss").firstChild.data = msg("timerDismiss")
  const nameEl = doc.getElementById("name")
  const metaEl = doc.getElementById("meta")
  if (nameEl) { nameEl.textContent = name; nameEl.title = name }
  if (metaEl) {
    metaEl.textContent = dur ? msg("timerFinished", dur) : msg("timerDone")
  }

  let audioCtx: any = null
  let chimeTimer = 0
  let rounds = 0

  const playRound = (): void => {
    try {
      const AudioCtx = win.AudioContext || win.webkitAudioContext
      if (AudioCtx) {
        if (!audioCtx) { audioCtx = new AudioCtx() }
        if (audioCtx.state === "suspended") { void audioCtx.resume() }
        const now: number = audioCtx.currentTime
        const notes = [880, 1108.73, 1318.51, 1760]
        for (let i = 0; i < notes.length; i++) {
          const osc = audioCtx.createOscillator()
          const gain = audioCtx.createGain()
          osc.type = "triangle"
          osc.frequency.setValueAtTime(notes[i], now + i * 0.12)
          gain.gain.setValueAtTime(0.001, now + i * 0.12)
          gain.gain.exponentialRampToValueAtTime(0.32, now + i * 0.12 + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.48)
          osc.connect(gain)
          gain.connect(audioCtx.destination)
          osc.start(now + i * 0.12)
          osc.stop(now + i * 0.12 + 0.5)
        }
      }
    } catch { /* ignore */ }
    rounds++
    if (rounds < 3) {
      chimeTimer = setTimeout(playRound, 1800)
    }
  }

  const stopAudio = (): void => {
    if (chimeTimer) { clearTimeout(chimeTimer); chimeTimer = 0 }
    if (audioCtx) { try { void audioCtx.close() } catch { /* ignore */ } audioCtx = null }
  }

  const closeWith = (action: "restart" | "dismiss"): void => {
    stopAudio()
    try {
      chrome.runtime.sendMessage({
        vcTimerAction: action,
        noteId
      }, (): void => {
        void chrome.runtime.lastError
        win.close()
      })
    } catch {
      win.close()
    }
  }

  const restartBtn = doc.getElementById("restart")
  const dismissBtn = doc.getElementById("dismiss")
  if (restartBtn) { restartBtn.addEventListener("click", (): void => { closeWith("restart") }) }
  if (dismissBtn) { dismissBtn.addEventListener("click", (): void => { closeWith("dismiss") }) }

  win.addEventListener("keydown", (ev: any): void => {
    if (ev.key === "Enter") {
      ev.preventDefault()
      closeWith("restart")
    } else if (ev.key === "Escape" || ev.key === " ") {
      ev.preventDefault()
      closeWith("dismiss")
    }
  })

  win.addEventListener("beforeunload", stopAudio)
  playRound()
})()
