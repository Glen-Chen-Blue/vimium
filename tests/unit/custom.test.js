const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const ts = require('typescript')

// Run the actual background modules with a new global scope for each worker wake-up.
function load(name, dependencies, globals = {}) {
  const source = readFileSync(`background/${name}.ts`, 'utf8')
  const js = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 })
  const exports = {}
  const messages = require('../../_locales/en/messages.json')
  dependencies.extTrans_ = (key, ...args) => messages[key].message.replace(/\$(\d)/g, (_, i) => args[i - 1])
  runInNewContext(js, { exports, require: () => dependencies, Build: { MV3: true }, ...globals })
  return exports
}

const tick = () => new Promise(resolve => setImmediate(resolve))

test('translation preserves segments, isolates private tabs and handles reverse direction and disabled mode', async () => {
  const event = { addListener() {} }, calls = []
  const settingsCache_ = { translationMode: 'click', translationTarget: 'zh-TW', translationReverse: 'en' }
  let stored = {}
  const session = { get: async () => structuredClone(stored), set: async data => { stored = structuredClone(data) } }
  const browser_ = { storage: { session }, alarms: { onAlarm: event, create() {}, clear() {} },
    runtime: { onMessage: event, onInstalled: event }, contextMenus: { onClicked: event } }
  const worker = () => load('translate', { browser_, settingsCache_, updateHooks_: {} }, {
    AbortSignal, AbortController, fetch: async (url, init) => {
      assert.equal(init.credentials, 'omit')
      const params = new URL(url).searchParams
      assert.equal(init.method, 'POST')
      assert.equal(params.has('q'), false)
      const text = new URLSearchParams(init.body).get('q')
      calls.push([text, params.get('sl'), params.get('tl')])
      if (text === 'fail') return { ok: false, status: 429 }
      const parts = text === 'a&b' ? [['甲'], ['乙']] : [[params.get('tl') === 'en' ? 'Hello' : text]]
      return { ok: true, json: async () => [parts, null, 'en'] }
    }
  })
  const { translateText_ } = worker()
  for (const privateTab of [false, false, true, true]) assert.equal((await translateText_('a&b', privateTab)).text, '甲乙')
  assert.equal(calls.length, 3)
  const reverse = await translateText_('你好', false)
  assert.equal(reverse.source, 'zh-TW')
  assert.equal(reverse.text, 'Hello')
  assert.deepEqual(calls.at(-1), ['你好', 'zh-TW', 'en'])
  await assert.rejects(translateText_('fail', false), /HTTP 429/)
  assert.equal(await translateText_('x'.repeat(5001), false), null)
  settingsCache_.translationMode = 'off'
  assert.equal(await translateText_('a&b', false), null)
  assert.equal(calls.length, 6)
  settingsCache_.translationMode = 'click'
  await Promise.all([translateText_('請確認', false, '1'), translateText_('請確認', false, '2')])
  assert.equal(calls.length, 7)
  assert.deepEqual(calls.at(-1), ['請確認', 'zh-TW', 'en'])
  await tick()
  assert.equal((await worker().translateText_('請確認', false)).text, 'Hello')
  assert.equal(calls.length, 7)
  stored.vc_translation_cache.at(-1).expires = 0
  await worker().translateText_('請確認', false)
  assert.equal(calls.length, 8)
})

test('replacing a translation aborts only work with no remaining listeners', async () => {
  const event = { addListener() {} }, requests = []
  const browser_ = { storage: { session: { get: async () => ({}), set: async () => {} } }, alarms: { onAlarm: event, create() {} },
    runtime: { onMessage: event, onInstalled: event }, contextMenus: { onClicked: event } }
  const { translateText_ } = load('translate', { browser_, settingsCache_: { translationMode: 'click' }, updateHooks_: {} }, {
    AbortSignal, AbortController, fetch: (_, { signal }) => new Promise((resolve, reject) => {
      requests.push({ signal, resolve })
      signal.addEventListener('abort', () => reject(signal.reason))
    })
  })
  const first = translateText_('shared', false, 'a'), second = translateText_('shared', false, 'b')
  await tick()
  const next = translateText_('new', false, 'a')
  assert.equal(requests[0].signal.aborted, false)
  const last = translateText_('new', false, 'b')
  assert.equal(requests[0].signal.aborted, true)
  await Promise.all([assert.rejects(first, /abort/i), assert.rejects(second, /abort/i)])
  assert.equal(requests.length, 2)
  requests[1].resolve({ ok: true, json: async () => [[['新']], null, 'en'] })
  assert.equal((await next).text, '新')
  assert.equal((await last).text, '新')
})

test('settings export captures live values and visible defaults without losing masked or multiline text', async () => {
  const source = readFileSync('pages/options_ext.ts', 'utf8')
  const js = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 })
  const elements = {}, exportBtn_ = {}
  const defaults_ = { pdfReader: true, searchUrl: 'https://example.test/?q=$s', omniBlockList: '', userDefinedCss: '',
    vimSync: null, hiddenSetting: false }
  const live = { pdfReader: false, omniBlockList: '隱藏', userDefinedCss: '$base64:YWJj\n隱藏\nline  \n\n' }
  const deps = { exportBtn_, $: id => elements[id] ||= {}, ExclusionRulesOption_: class {}, manifest_: { version: '1' },
    bgSettings_: { defaults_, platform_: 'win' }, kPgReq: { settingsCache: 1 }, post_: async () => live, escapeAllForRe_: s => s,
    Option_: { all_: { pdfReader: {}, searchUrl: {}, vimSync: {}, optionalPermissions: {} } }, simulateClick_() {} }
  let blob
  const context = { exports: {}, require: () => deps, Blob, btoa, atob, console: { info() {} },
    document: { createElement: () => ({}) }, URL: { createObjectURL: b => { blob = b; return 'blob:test' } } }
  runInNewContext(js + '\nexports.decode = value => decodeStrOption(JSON.parse(value))', context)
  await exportBtn_.onclick(null)
  const backup = JSON.parse(await blob.text())
  assert.equal(backup.pdfReader, false)
  assert.equal(backup.searchUrl, defaults_.searchUrl)
  assert.equal(backup.vimSync, null)
  assert.ok(!('hiddenSetting' in backup) && !('optionalPermissions' in backup))
  assert.ok(!JSON.stringify(backup).includes('隱藏'))
  for (const key of ['omniBlockList', 'userDefinedCss']) {
    assert.equal(context.exports.decode(JSON.stringify(backup[key])), live[key])
  }
})

test('PDF navigation respects scope, native fallback, settings and newer navigations', async () => {
  const updates = [], session = {}, settingsCache_ = { pdfReader: true }
  const url = 'https://example.test/report.PDF?download=0#page=3'
  const tab = { url, incognito: false }
  let navigate, fileAccess = false
  load('others', {
    Origin2_: 'chrome-extension://test/', ready_: Promise.resolve(), settingsCache_, updateHooks_: {}, set_setIcon_() {},
    browserWebNav_: () => ({ onCommitted: { addListener: fn => { navigate = fn } } }),
    browser_: { storage: { session: { get: () => session, remove: key => { delete session[key] } } },
      extension: { isAllowedFileSchemeAccess: cb => cb(fileAccess) } },
    Tabs_: { get: (_, cb) => cb(tab), update: (id, props) => updates.push([id, props.url]) }, runtimeError_() {}
  }, { URL, CompletersNS: {}, setTimeout() {} })
  const visit = (overrides = {}) => navigate({ tabId: 7, frameId: 0, url: tab.url, transitionQualifiers: [], ...overrides })
  await visit({ frameId: 1 })
  await visit({ transitionType: 'form_submit' })
  await visit({ transitionQualifiers: ['forward_back'] })
  tab.incognito = true
  await visit()
  tab.incognito = false
  settingsCache_.pdfReader = false
  await visit()
  settingsCache_.pdfReader = true
  tab.pendingUrl = 'https://example.test/other'
  await visit()
  delete tab.pendingUrl
  session['vc_native_pdf:7'] = { url, until: Date.now() + 60000 }
  await visit()
  assert.deepEqual(updates, [])
  await visit()
  assert.deepEqual(updates, [[7, 'chrome-extension://test/pages/pdf.html#' + url]])
  for (tab.url of ['https://example.test/?url=x.pdf', 'blob:https://example.test/file.pdf', 'file:///test.pdf']) {
    await visit()
  }
  assert.equal(updates.length, 1)
  fileAccess = true
  await visit()
  assert.equal(updates[1][1], 'chrome-extension://test/pages/pdf.html#file:///test.pdf')
})

test('history pages use last visit, keep all keywords and count the search action only once', () => {
  const history = Array.from({ length: 113 }, (_, i) => ({ u: `https://github.test/${i}`,
    t: `github.test/${i}`, title_: 'vimium', time_: i + 1, visible_: i !== 110 }))
  history.push({ u: 'https://other.test', t: 'other.test', title_: 'vimium', time_: 200, visible_: true })
  const Completion_ = {}, noop = () => {}
  let terms
  load('completion', { Completion_, historyCache_: { history_: history }, omniBlockList_: 'hidden',
    BlockListFilter_: { IsExpectingHidden_: () => false }, spacesRe_: /\s+/g,
    MatchCacheManager_: { update_: noop }, RegExpCache_: { buildParts_: noop },
    setupQueryTerms: q => { terms = q }, match2_: (url, title) => terms.every(t => (url + ' ' + title).includes(t)),
    searchEngines_: { map: new Map([['github', { name_: 'GitHub', url_: 'https://github.com' }]]) },
    createSearch_: q => ({ url_: 'https://github.com/' + q.join('+'), indexes_: [] }),
    convertToUrl_: s => s, DecodeURLPart_: s => s, IsURLHttp_: () => 8, highlight: s => s,
    escapeText_: s => s, shortenUrl: s => s, cutTitle: s => s,
    get2ndArg: (_, score) => score, prepareHTML_: noop, clearTabsInNormal_: noop,
    sync_timeAgo_: noop, sync_maxScoreP_: noop, TimeEnums: {}, RankingEnums: {} }, {
    CompletersNS: { MatchType: { plain: 0, reset: -1 }, QComponent: { offset: 4 }, QueryFlags: {},
      SugType: { kHistory: 2, search: 8, Full: 255, Empty: 0 } },
    kBOS: {}, kCharCode: { space: 32 }, Urls: { WorkType: {}, Type: {} }, Consts: { MaxCharsInQuery: 200 } })
  function page(q) {
    let result
    Completion_.filter_(q, { o: 'omni', r: 10, f: 0 }, (rows, _, m, s, count) => {
      result = { urls: Array.from(rows, row => row.u), count }
    })
    return result
  }
  assert.equal(page('').urls[0], 'https://other.test')
  const expected = history.slice(0, -1).filter(i => i.visible_).reverse().map(i => i.u)
  assert.deepEqual(page(':h github vimium').urls, expected.slice(0, 10))
  const urls = []
  for (let i = 0; i <= 110; i += 10) {
    const result = page('github vimium' + (i ? ` +${i}` : ''))
    assert.equal(result.count, expected.length + 1)
    urls.push(...result.urls)
  }
  assert.deepEqual(urls, ['https://github.com/vimium', ...expected])
})

function defaultBindings() {
  const source = readFileSync('background/key_mappings.ts', 'utf8')
  const file = ts.createSourceFile('keys.ts', source, ts.ScriptTarget.Latest, true)
  const declarations = file.statements.filter(ts.isVariableStatement).flatMap(s => s.declarationList.declarations)
  const init = name => declarations.find(d => d.name.getText() === name).initializer
  const keys = runInNewContext(ts.transpile(init('defaultKeyMappings_').getText()), { AsC_: s => s }).split(' ')
  assert.equal(keys.length % 2, 0)
  const bindings = new Map()
  const commands = new Set(ts.skipOuterExpressions(init('availableCommands_')).properties.map(p => p.name.text))
  for (const p of init('visualKeys_').properties) { assert.doesNotMatch(p.name.text, /(?:^|-)f\d+$/i) }
  for (let i = 0; i < keys.length; i += 2) {
    const key = keys[i], command_ = keys[i + 1]
    assert.ok(commands.has(command_), `${key}: unknown command ${command_}`)
    for (const other of bindings.keys()) {
      assert.ok(!key.startsWith(other) && !other.startsWith(key), `conflicting keys: ${key}, ${other}`)
    }
    bindings.set(key, { command_ })
  }
  return bindings
}

test('default bindings are unique, prefix-free and avoid retired and function keys', () => {
  const bindings = defaultBindings()
  for (const key of ['<c-e>', '<c-y>', 'gn', '<a-n>', '<a-s-c>', '<a-v>', '<a-c>', '<a-t>', '<a-r>',
    'zH', 'zL', '[[', ']]', '<a-f>', '<a-p>', '<a-m>']) { assert.ok(!bindings.has(key), key) }
  for (const key of bindings.keys()) { assert.doesNotMatch(key, /[<-]f\d+>/i) }
  for (const [key, cmd] of Object.entries({ q: 'LinkHints.activateWithQueue', gp: 'togglePinTab', gm: 'toggleMuteTab',
    gs: 'selectScrollArea', gS: 'nextScrollArea',
    zt: 'translateSelection', zT: 'translateInput', R: 'reloadSameDomainTabs', gt: 'Vomnibar.activateTimers', gT: 'Vomnibar.activateActiveTimers' })) {
    assert.equal(bindings.get(key)?.command_, cmd)
  }
})

test('both help dialogs render every default key once with localized descriptions', () => {
  const bindings = defaultBindings()
  const template = readFileSync('front/help_dialog.html', 'utf8')
  const expected = [...bindings.keys()].map(k => k === '<c-g>' ? 'Ctrl+G' : k).sort()
  for (const lang of ['en', 'zh_TW']) {
    const dict = new Map(Object.entries(require(`../../i18n/${lang}/help_dialog.json`)))
    dict.get = key => {
      const value = Map.prototype.get.call(dict, key)
      assert.ok(value, `${lang}: ${key}`)
      return value
    }
    const help = load('help_dialog', {
      helpDialogData_: [template, dict], keyToCommandMap_: bindings, safer_: obj => obj,
      CONST_: { HomePage_: 'https://example.test/', VerName_: 'test' },
      convertToUrl_: s => s, escapeText_: s => s.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    }, { GlobalConsts: { ChromeHelp: 'chrome://extensions/shortcuts' }, kBgCmd: { runKey: 1 },
      kShortcutAliases: { nextTab1: 'quickNext' } })
    for (const { command_ } of bindings.values()) {
      dict.get(help.normalizeCmdName_(command_))
    }
    const html = help.render_(false, false)
    const keys = [...html.matchAll(/class="HelpKey">([^<]+)<\/span>/g)]
        .map(m => m[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>'))
    assert.deepEqual(keys.sort(), expected, lang)
    assert.doesNotMatch(html, /\bF\d+\b|undefined|\{\{\w+}}/)
    for (const action of ['Ctrl+Enter', 'Shift+Enter', 'Shift+Delete', ':ungrouped', '1h30m', '25gg', 'zw', 'zp', 'zd']) {
      assert.ok(html.includes(action), `${lang}: ${action}`)
    }
  }
})

function timers() {
  let now = 100000
  const storage = {}, alarms = new Map(), notifications = [], handlers = {}
  const event = name => ({ addListener(fn) { handlers[name] = fn } })
  let badgeSchedules = 0
  const browser_ = {
    storage: { local: {
      get: (_, cb) => cb(structuredClone(storage)),
      set(data, cb) { Object.assign(storage, structuredClone(data)); cb() }
    } },
    runtime: { onMessage: event('message') },
    alarms: {
      onAlarm: event('alarm'),
      create(name, options) {
        if (options.periodInMinutes) { badgeSchedules++ }
        alarms.set(name, { name, scheduledTime: options.when })
      },
      getAll: cb => cb([...alarms.values()]),
      clear: name => alarms.delete(name)
    },
    notifications: {
      onButtonClicked: event('button'), onClicked: event('click'), onClosed: event('closed'),
      create: id => notifications.push(id), clear() {}
    }
  }
  function boot() {
    const api = load('timers', {
      browser_, framesForTab_: new Map(), runtimeError_() {}, showHUD() {}, openTimerDonePopup() {}
    }, { Date: { now: () => now } })
    api.initTimers_()
    return api
  }
  return { boot, handlers, notifications, storage, alarms, advance(ms) { now += ms }, schedules: () => badgeSchedules }
}

test('late alarms, list refresh and duplicate wake-ups deliver each completion once', async () => {
  const env = timers(), api = env.boot()
  const a = await api.startTimer_('A', 10), b = await api.startTimer_('B', 10)
  env.advance(16000)
  await api.getTimersState_()
  for (const t of [a, b]) { env.handlers.alarm({ name: `vc_timer:${t.id}` }) }
  env.boot().restoreTimers_()
  await tick()
  assert.deepEqual(env.notifications, [a, b].map(t => 'vc_timer_done:' + t.id))
  assert.equal(env.storage.vc_timers.active.length, 0)
})

test('notification and popup cannot restart the same timer twice after worker restart', async () => {
  const env = timers(), api = env.boot()
  await api.startTimer_('Break', 60)
  env.advance(60000)
  env.boot().restoreTimers_()
  await tick()
  const noteId = env.notifications[0]
  assert.ok(noteId)
  env.boot()
  env.handlers.button(noteId, 0)
  env.handlers.message({ vcTimerAction: 'restart', noteId }, {}, () => {})
  await tick()
  const { active, finished } = env.storage.vc_timers
  assert.equal(active.length, 1)
  assert.equal(active[0].name, 'Break')
  assert.equal(active[0].durationSec, 60)
  assert.equal(finished.length, 0)
})

test('badge is not rescheduled every tick; paused timers ignore stale alarms', async () => {
  const env = timers(), api = env.boot()
  const timer = await api.startTimer_('Focus', 120)
  env.handlers.alarm({ name: 'vc_timer_badge' })
  env.boot().restoreTimers_()
  await tick()
  assert.equal(env.schedules(), 1)
  const restored = env.boot()
  await restored.toggleActiveTimer_(timer.id)
  env.advance(130000)
  env.handlers.alarm({ name: 'vc_timer:' + timer.id })
  await tick()
  assert.equal(env.notifications.length, 0)
  assert.equal(env.storage.vc_timers.active[0].paused, true)
  assert.equal(env.alarms.has('vc_timer_badge'), false)
})

function windowFixture(tabs, groups = []) {
  const session = {}, removed = [], reloaded = []
  const browser_ = {
    storage: { session: {
      get: async () => structuredClone(session), set: async data => Object.assign(session, structuredClone(data)),
      remove: async key => delete session[key]
    } },
    tabGroups: {
      query: async () => structuredClone(groups),
      update: async (id, patch) => Object.assign(groups.find(g => g.id === id), patch)
    }
  }
  const deps = {
    browser_, OnChrome: true, Windows_: { onRemoved: { addListener() {} } },
    Tabs_: {
      query: ({ windowId }) => tabs.filter(t => t.windowId === windowId),
      remove(ids) { removed.push(...ids); return null },
      reload(id, _, cb) { reloaded.push(id); cb() }
    },
    getGroupId: t => t.groupId ?? null, Q_: async (fn, arg) => fn(arg), runtimeError_() {},
    selectTab(id, cb) { tabs.forEach(t => { t.active = t.id === id }); cb(tabs.find(t => t.active)) }
  }
  return { removed, reloaded, run: action => load('tab_groups', deps).tabGroupAction_(tabs.find(t => t.active), action) }
}

test('duplicate cleanup respects active, pinned, audible, navigating and other-window tabs', async () => {
  const tabs = [{}, { active: true }, { pinned: true }, { audible: true }, { pendingUrl: 'https://new/' },
    { windowId: 2 }, {}, { url: 'https://a/#different' }].map((t, id) => ({ id, windowId: 1, url: 'https://a/', ...t }))
  const fixture = windowFixture(tabs)
  await fixture.run('deduplicate')
  assert.deepEqual(fixture.removed, [0, 6])
})

test('focus and collapse restore across workers; group reload stays in scope', async () => {
  const tabs = [1, 1, 2, 3].map((groupId, id) => ({ groupId, id, index: id, active: id === 0, windowId: 1 }))
  const groups = [1, 2, 3].map(id => ({ id, collapsed: id === 2 }))
  const fixture = windowFixture(tabs, groups)
  await fixture.run('focus')
  assert.deepEqual(groups.map(g => g.collapsed), [false, true, true])
  await fixture.run('focus')
  assert.deepEqual(groups.map(g => g.collapsed), [false, true, false])
  await fixture.run('toggleCollapse')
  assert.ok(tabs[3].active)
  await fixture.run('toggleCollapse')
  assert.ok(tabs[0].active)
  await fixture.run('reload')
  assert.deepEqual(fixture.reloaded, [0, 1])
})
