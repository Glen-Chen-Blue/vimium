import { extTrans_ } from "./i18n"
import { browser_, getGroupId, Q_, Tabs_, Windows_, selectTab, runtimeError_ } from "./browser"
import { OnChrome } from "./store"

interface GroupState {
  focus?: { id: number | null; collapsed: [number, boolean][] }
  last?: { id: number; tab: number; outside: number }
}

if (OnChrome && browser_.storage.session) {
  Windows_.onRemoved.addListener(id => { browser_.storage.session.remove("vc_groups:" + id) })
}

const duplicateIds = (tabs: Tab[]): number[] => {
  const keep = new Map<string, Tab>(), remove: number[] = []
  const protectedTab = (t: Tab): boolean => !!(t.active || t.pinned || t.audible)
  for (const t of tabs) {
    if (t.pendingUrl || !t.url || !(<RegExpOne> /^https?:\/\//).test(t.url)) { continue }
    const first = keep.get(t.url)
    if (!first) { keep.set(t.url, t) }
    else if (!protectedTab(t)) { remove.push(t.id) }
    else if (!protectedTab(first)) { remove.push(first.id); keep.set(t.url, t) }
  }
  return remove
}

const activate = (id: number): Promise<void> => new Promise((resolve, reject) => {
  selectTab(id, tab => runtimeError_() || !tab ? reject(new Error(extTrans_("switchTabsError"))) : resolve())
})

export const tabGroupAction_ = async (tab: Tab, action: "focus" | "toggleCollapse" | "reload" | "close"
    | "moveToNewWindow" | "deduplicate"): Promise<string> => {
  const windowId = tab.windowId, tabs = await Q_(Tabs_.query, { windowId })
  if (!tabs) { throw new Error(extTrans_("accessTabsError")) }
  const current = tabs.find(t => t.id === tab.id && t.active)
  if (!current) { throw new Error(extTrans_("activeChanged")) }
  tab = current
  if (action === "deduplicate") {
    const ids = duplicateIds(tabs)
    if (ids.length && await Q_(Tabs_.remove, ids) === undefined) { throw new Error(extTrans_("duplicateError")) }
    return extTrans_("duplicatesClosed", ids.length)
  }
  if (!OnChrome || !browser_.tabGroups) { throw new Error(extTrans_("unsupportedGroups")) }
  const groups = await browser_.tabGroups.query({ windowId })
  if (!groups.length) { throw new Error(extTrans_("noGroups")) }
  const group = groups.find(g => g.id === getGroupId(tab))
  const storage = browser_.storage.session, key = "vc_groups:" + windowId
  if (action === "focus" || action === "toggleCollapse") {
    const state: GroupState = (await storage.get(key))[key] as GroupState || {}
    const save = async (): Promise<void> => {
      if (state.last || state.focus) { await storage.set({ [key]: state }) }
      else { await storage.remove(key) }
    }
    if (action === "focus") {
      const id = group ? group.id : null
      const restore = state.focus && state.focus.id === id
      if (!state.focus) {
        state.focus = { id, collapsed: groups.map(g => [g.id, g.collapsed]) }
      } else { state.focus.id = id }
      const previous = new Map(state.focus.collapsed)
      if (!restore) { await save() }
      for (const g of groups) {
        const collapsed = restore ? previous.get(g.id) : g.id !== id
        if (collapsed != null && collapsed !== g.collapsed) {
          await browser_.tabGroups.update(g.id, { collapsed })
        }
      }
      if (restore) { delete state.focus; await save() }
      return restore ? extTrans_("groupRestored") : group ? extTrans_("groupFocused", group.title || extTrans_("groupName")) : extTrans_("allCollapsed")
    }
    const last = state.last
    if (last && (!group || last.outside === tab.id) && groups.some(g => g.id === last.id && g.collapsed)) {
      const target = tabs.find(t => t.id === last.tab && getGroupId(t) === last.id)
          || tabs.find(t => getGroupId(t) === last.id)
      await browser_.tabGroups.update(last.id, { collapsed: false })
      if (target) { await activate(target.id) }
      delete state.last
      await save()
      return extTrans_("groupExpanded")
    }
    if (!group) { throw new Error(extTrans_("noGroupExpand")) }
    const hidden = new Set!(groups.filter(g => g.collapsed || g.id === group.id).map(g => g.id))
    const outside = tabs.filter(t => !hidden.has(getGroupId(t) as number))
    const target = outside.find(t => t.index > tab.index) || outside[outside.length - 1]
    if (!target) { throw new Error(extTrans_("noOutside")) }
    await activate(target.id)
    await browser_.tabGroups.update(group.id, { collapsed: true })
    state.last = { id: group.id, tab: tab.id, outside: target.id }
    await save()
    return extTrans_("groupCollapsed", group.title || extTrans_("groupName"))
  }
  if (!group) { throw new Error(extTrans_("notGrouped")) }
  const ids = tabs.filter(t => getGroupId(t) === group.id).map(t => t.id)
  if (action === "reload") {
    const results = await Promise.all(ids.map(id => new Promise<boolean>(resolve => {
      Tabs_.reload(id, {}, () => resolve(!runtimeError_()))
    })))
    const count = results.filter(i => i).length
    if (count < ids.length) { throw new Error(extTrans_("tabsReloaded", `${count}/${ids.length}`)) }
    return extTrans_("tabsReloaded", count)
  }
  if (action === "close") {
    if (await Q_(Tabs_.remove, ids) === undefined) { throw new Error(extTrans_("closeGroupError")) }
    return extTrans_("tabsClosed", ids.length)
  }
  if (action !== "moveToNewWindow") { throw new Error(extTrans_("unknownGroupAction")) }
  if (ids.length === tabs.length) { throw new Error(extTrans_("ownWindow")) }
  const wnd = await Q_(Windows_.create, { incognito: tab.incognito, focused: true })
  if (!wnd) { throw new Error(extTrans_("windowError")) }
  const temp = wnd.tabs && wnd.tabs[0]
  const moved = await new Promise<boolean>(resolve => {
    browser_.tabGroups.move(group.id, { index: -1, windowId: wnd.id }, () => resolve(!runtimeError_()))
  })
  if (temp) { Tabs_.remove(temp.id, runtimeError_) }
  if (!moved) { throw new Error(extTrans_("moveGroupError")) }
  await activate(tab.id)
  return extTrans_("groupMoved", group.title || extTrans_("groupName"))
}
