const media = matchMedia('(prefers-color-scheme: dark)')
const root = document.documentElement
const selector = document.querySelector('#deviceTheme')
let mode = 'auto'

function apply(value) {
  mode = value === 'dark' || value === 'light' ? value : 'auto'
  const dark = mode === 'auto' ? media.matches : mode === 'dark'
  root.classList.toggle('dark', dark)
  document.querySelector('meta[name=color-scheme]').content = dark ? 'dark' : 'light'
  if (selector) {
    selector.value = mode
    document.dispatchEvent(new Event('vimium-theme'))
  }
}

media.onchange = () => apply(mode)
chrome.storage.local.onChanged.addListener(changes => {
  if (changes.vc_theme) { apply(changes.vc_theme.newValue) }
})
if (selector) {
  selector.onchange = () => selector.value === 'auto' ? chrome.storage.local.remove('vc_theme')
    : chrome.storage.local.set({ vc_theme: selector.value })
}
apply((await chrome.storage.local.get('vc_theme')).vc_theme)
