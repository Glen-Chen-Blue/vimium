const $ = selector => document.querySelector(selector)
const zh = chrome.i18n.getMessage('lang1') === 'zh_TW'
const text = (en, tw) => zh ? tw : en
document.documentElement.lang = text('en', 'zh-Hant')
const container = $('#container'), status = $('#status'), form = $('form'), query = $('#query')
const labels = {
  page: text('Page', '頁碼'), out: text('Zoom out', '縮小'), in: text('Zoom in', '放大'),
  scale: text('Actual size', '原始大小'), fit: text('Fit width / page', '符合寬度／整頁'),
  dark: text('Dark mode', '深色模式'), find: text('Find', '搜尋'), query: text('Find in PDF', '搜尋文件'),
  next: text('Next', '下一筆'), prev: text('Previous', '上一筆'), close: text('Close', '關閉'),
  download: text('Download', '下載'), print: text('Print', '列印'), native: text('Open in Chrome', '用 Chrome 開啟')
}
for (const [id, label] of Object.entries(labels)) {
  const el = $('#' + id)
  el.title = label
  el.setAttribute('aria-label', label)
}
$('#print').textContent = labels.print

async function openNative(url) {
  const tab = await chrome.tabs.getCurrent()
  await chrome.storage.session.set({ ['vc_native_pdf:' + tab.id]: { url, until: Date.now() + 60000 } })
  location.replace(url)
}

// Store only PDF fingerprints and viewport coordinates, never signed URLs or document contents.
function remember(viewer, bus, pdf, links, hash) {
  const key = 'vc_pdf_history', id = pdf.fingerprints[0]
  const history = () => JSON.parse(localStorage.getItem(key) || '[]')
  const previous = history().find(item => item.id === id)
  let timer, position
  function save() {
    clearTimeout(timer)
    if (!position || !id || chrome.extension.inIncognitoContext) { return }
    localStorage.setItem(key, JSON.stringify([position, ...history().filter(item => item.id !== id)].slice(0, 100)))
  }
  bus.on('pagesinit', () => {
    viewer.currentScaleValue = previous?.scale || 'page-width'
    if (hash) { links.setHash(hash) }
    else if (previous) {
      viewer.scrollPageIntoView({ pageNumber: previous.page, destArray: [null, { name: 'XYZ' }, previous.x, previous.y, null] })
    }
    bus.on('updateviewarea', ({ location }) => {
      position = { id, page: location.pageNumber, x: location.left, y: location.top, scale: viewer.currentScaleValue }
      clearTimeout(timer)
      timer = setTimeout(save, 500)
    })
    window.addEventListener('pagehide', save)
  })
}

async function printDocument(pdf) {
  const sheets = $('#sheets'), button = $('#print')
  if (button.disabled) { return }
  button.disabled = true
  const canvas = document.createElement('canvas')
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      status.textContent = `${labels.print} ${i} / ${pdf.numPages}`
      const page = await pdf.getPage(i), { width, height } = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(2, 4096 / Math.max(width, height)) })
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvas, viewport, intent: 'print' }).promise
      const img = new Image()
      img.src = URL.createObjectURL(await new Promise(resolve => canvas.toBlob(resolve)))
      sheets.append(img)
      await img.decode()
    }
    window.print()
    status.textContent = ''
  } catch {
    status.textContent = text('Print failed. Try Chrome.', '列印失敗，請改用 Chrome。')
  } finally {
    for (const img of sheets.children) { URL.revokeObjectURL(img.src) }
    sheets.replaceChildren()
    button.disabled = false
  }
}

async function read(source) {
  const filename = source.pathname.split('/').pop() || 'document.pdf'
  let name = filename
  try { name = decodeURIComponent(filename) } catch { /* malformed percent escape */ }
  document.title = $('#name').textContent = name
  $('#native').onclick = () => openNative(source.href)
  const lib = await import('./pdfjs/pdf.min.mjs')
  const { PDFViewer, EventBus, PDFLinkService, PDFFindController, LinkTarget } = await import('./pdfjs/pdf_viewer.mjs')
  lib.GlobalWorkerOptions.workerSrc = './pdfjs/pdf.worker.min.mjs'
  const resource = dir => chrome.runtime.getURL('pages/pdfjs/' + dir + '/')
  const task = lib.getDocument({ url: source.href, docBaseUrl: source.protocol === 'file:' ? null : source.href, withCredentials: true,
    cMapUrl: resource('cmaps'), cMapPacked: true, standardFontDataUrl: resource('standard_fonts'),
    wasmUrl: resource('wasm'), iccUrl: resource('iccs'), useWasm: false, useWorkerFetch: true,
    isEvalSupported: false, enableXfa: false, verbosity: lib.VerbosityLevel.ERRORS })
  const pdf = await task.promise
  const eventBus = new EventBus()
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK })
  const findController = new PDFFindController({ eventBus, linkService })
  const viewer = new PDFViewer({ container, eventBus, linkService, findController,
    imageResourcesPath: resource('images'), maxCanvasPixels: 8192 * 1024, maxCanvasDim: 8192 })
  linkService.setViewer(viewer)
  linkService.setDocument(pdf, source.href.split('#')[0])
  remember(viewer, eventBus, pdf, linkService, source.hash.slice(1))
  $('#total').textContent = $('#page').max = pdf.numPages
  eventBus.on('pagechanging', ({ pageNumber }) => { $('#page').value = pageNumber })
  eventBus.on('scalechanging', ({ scale }) => { $('#scale').textContent = Math.round(scale * 100) + '%' })
  eventBus.on('pagesinit', () => { status.textContent = ''; container.focus() })
  viewer.setDocument(pdf)
  viewer.pagesPromise.catch(() => openNative(source.href))
  new ResizeObserver(() => {
    if (viewer.currentScaleValue?.startsWith('page-')) { viewer.currentScaleValue = viewer.currentScaleValue }
    viewer.update()
  }).observe(container)

  function go(number) {
    viewer.scrollPageIntoView({ pageNumber: Math.max(1, Math.min(pdf.numPages, Math.trunc(number))) })
  }
  const zoomSteps = [10, 25, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500]
  function zoom(increase) {
    const percent = Math.round(viewer.currentScale * 100)
    const next = increase ? zoomSteps.find(step => step > percent) ?? 500
      : zoomSteps.findLast(step => step < percent) ?? 10
    viewer.currentScale = next / 100
  }
  function find(previous = false, type = 'again') {
    eventBus.dispatch('find', { source: form, type, query: query.value, findPrevious: previous,
      highlightAll: true, caseSensitive: false, entireWord: false, matchDiacritics: false })
  }
  function closeFind() {
    form.hidden = true
    eventBus.dispatch('findbarclose', { source: form })
    container.focus()
  }
  for (const type of ['updatefindmatchescount', 'updatefindcontrolstate']) {
    eventBus.on(type, ({ matchesCount }) => { $('output').value = `${matchesCount.current}/${matchesCount.total}` })
  }
  form.onsubmit = e => { e.preventDefault(); find(); container.focus() }
  query.oninput = () => find(false, '')
  $('#prev').onclick = () => find(true)
  $('#close').onclick = closeFind
  $('#page').onchange = e => { go(+e.target.value); e.target.value = viewer.currentPageNumber }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !form.hidden) { closeFind() }
    else if (e.target === query && e.key === 'Enter' && e.shiftKey) { find(true) }
    else if (e.target === $('#page') && ['Enter', 'Escape'].includes(e.key)) {
      if (e.key === 'Escape') { e.target.value = viewer.currentPageNumber }
      container.focus()
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { printDocument(pdf) }
    else { return }
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)
  const keys = new Map([
    ['+', () => zoom(true)], ['-', () => zoom(false)], ['=', () => { viewer.currentScale = 1 }],
    ['zw', () => { viewer.currentScaleValue = 'page-width' }], ['zp', () => { viewer.currentScaleValue = 'page-fit' }],
    ['zd', () => $('#dark').setAttribute('aria-pressed', container.classList.toggle('dark'))],
    ['/', () => { form.hidden = false; query.focus(); query.select() }], ['n', () => find()], ['N', () => find(true)],
    ['yy', () => navigator.clipboard.writeText(source.href)], ['gg', count => go(count || 1)],
    ['G', count => go(count || pdf.numPages)]
  ])
  document.addEventListener('vimium-pdf-key', e => {
    const [, count, key] = /^(\d*)(.*)$/.exec(e.detail)
    const action = keys.get(key)
    if (action) { e.preventDefault(); action(+count) }
  })
  for (const [id, key] of Object.entries({ out: '-', in: '+', scale: '=', dark: 'zd', find: '/' })) {
    $('#' + id).onclick = () => keys.get(key)()
  }
  $('#fit').onclick = () => keys.get(viewer.currentScaleValue === 'page-width' ? 'zp' : 'zw')()
  $('#print').onclick = () => printDocument(pdf)
  $('#download').onclick = async () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([await pdf.getData()], { type: 'application/pdf' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
}

let url
try { url = new URL(location.hash.slice(1)) } catch { /* invalid or missing document */ }
if (url && ['https:', 'http:', 'file:'].includes(url.protocol) && !url.username && !url.password) {
  window.addEventListener('hashchange', () => location.reload())
  status.textContent = text('Loading PDF…', '正在載入 PDF…')
  read(url).catch(error => { console.warn('PDF reader:', error.name); return openNative(url.href) })
} else { status.textContent = text('Invalid document URL', '文件網址無效') }
