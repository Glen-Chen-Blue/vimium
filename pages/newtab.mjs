const zh = chrome.i18n.getUILanguage().toLowerCase().startsWith('zh')
document.documentElement.lang = zh ? 'zh-Hant' : 'en'
document.title = zh ? '新分頁' : 'New Tab'
const clock = document.querySelector('time'), date = document.querySelector('#date')
const locale = zh ? 'zh-TW' : 'en-US'
const calendar = new Intl.DateTimeFormat(locale, {
  month: 'long', day: 'numeric', weekday: 'long'
})
const month = document.querySelector('#month'), days = document.querySelector('tbody')
const monthFormat = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' })
const weekdays = zh ? [...'日一二三四五六'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
for (const name of weekdays) {
  const th = document.createElement('th')
  th.scope = 'col'
  th.textContent = name
  document.querySelector('thead tr').append(th)
}
let today, shown, timer
function showMonth(first) {
  shown = first
  month.textContent = monthFormat.format(first)
  const year = first.getFullYear(), index = first.getMonth()
  const length = new Date(year, index + 1, 0).getDate()
  const current = year === today.getFullYear() && index === today.getMonth()
  days.replaceChildren()
  for (let day = 1 - first.getDay(); day <= length;) {
    const row = days.insertRow()
    for (let column = 0; column < 7; column++, day++) {
      const cell = row.insertCell()
      if (day < 1 || day > length) { continue }
      if (current && day === today.getDate()) {
        const marker = document.createElement('span')
        marker.setAttribute('aria-current', 'date')
        marker.textContent = day
        cell.append(marker)
      } else { cell.textContent = day }
    }
  }
}
for (const [id, delta, label] of [['prev', -1, zh ? '上個月' : 'Previous month'],
  ['month', 0, zh ? '回到本月' : 'Back to this month'], ['next', 1, zh ? '下個月' : 'Next month']]) {
  const button = document.getElementById(id)
  button.title = label
  if (delta) { button.setAttribute('aria-label', label) }
  button.onclick = () => {
    const base = delta ? shown : today
    showMonth(new Date(base.getFullYear(), base.getMonth() + delta, 1))
  }
}
function refresh() {
  clearTimeout(timer)
  if (document.hidden) { return }
  const now = new Date()
  clock.textContent = now.toTimeString().slice(0, 5)
  if (today?.toDateString() !== now.toDateString()) {
    today = now
    date.textContent = calendar.format(now)
    showMonth(new Date(now.getFullYear(), now.getMonth(), 1))
  }
  timer = setTimeout(refresh, 60000 - now.getTime() % 60000)
}
document.addEventListener('visibilitychange', refresh)
refresh()
