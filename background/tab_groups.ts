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
  selectTab(id, tab => runtimeError_() || !tab ? reject(new Error("Cannot switch tabs")) : resolve())
})

export const tabGroupAction_ = async (tab: Tab, action: "focus" | "toggleCollapse" | "reload" | "close"
    | "moveToNewWindow" | "deduplicate"): Promise<string> => {
  const windowId = tab.windowId, tabs = await Q_(Tabs_.query, { windowId })
  if (!tabs) { throw new Error("Cannot access tabs") }
  const current = tabs.find(t => t.id === tab.id && t.active)
  if (!current) { throw new Error("Active tab changed") }
  tab = current
  if (action === "deduplicate") {
    const ids = duplicateIds(tabs)
    if (ids.length && await Q_(Tabs_.remove, ids) === undefined) { throw new Error("Failed to close duplicates") }
    return `Closed ${ids.length} duplicate tabs`
  }
  if (!OnChrome || !browser_.tabGroups) { throw new Error("Tab groups are not supported") }
  const groups = await browser_.tabGroups.query({ windowId })
  if (!groups.length) { throw new Error("No tab groups in this window") }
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
      return restore ? "Restored group layout" : group ? `Focused ${group.title || "group"}` : "Collapsed all groups"
    }
    const last = state.last
    if (last && (!group || last.outside === tab.id) && groups.some(g => g.id === last.id && g.collapsed)) {
      const target = tabs.find(t => t.id === last.tab && getGroupId(t) === last.id)
          || tabs.find(t => getGroupId(t) === last.id)
      await browser_.tabGroups.update(last.id, { collapsed: false })
      if (target) { await activate(target.id) }
      delete state.last
      await save()
      return "Expanded previous group"
    }
    if (!group) { throw new Error("No group to expand") }
    const hidden = new Set!(groups.filter(g => g.collapsed || g.id === group.id).map(g => g.id))
    const outside = tabs.filter(t => !hidden.has(getGroupId(t) as number))
    const target = outside.find(t => t.index > tab.index) || outside[outside.length - 1]
    if (!target) { throw new Error("No visible tab outside this group") }
    await activate(target.id)
    await browser_.tabGroups.update(group.id, { collapsed: true })
    state.last = { id: group.id, tab: tab.id, outside: target.id }
    await save()
    return `Collapsed ${group.title || "group"}`
  }
  if (!group) { throw new Error("Current tab is not in a group") }
  const ids = tabs.filter(t => getGroupId(t) === group.id).map(t => t.id)
  if (action === "reload") {
    const results = await Promise.all(ids.map(id => new Promise<boolean>(resolve => {
      Tabs_.reload(id, {}, () => resolve(!runtimeError_()))
    })))
    const count = results.filter(i => i).length
    if (count < ids.length) { throw new Error(`Reloaded ${count}/${ids.length} tabs`) }
    return `Reloaded ${count} tabs`
  }
  if (action === "close") {
    if (await Q_(Tabs_.remove, ids) === undefined) { throw new Error("Failed to close group") }
    return `Closed ${ids.length} tabs`
  }
  if (action !== "moveToNewWindow") { throw new Error("Unknown group action") }
  if (ids.length === tabs.length) { throw new Error("This group already has its own window") }
  const wnd = await Q_(Windows_.create, { incognito: tab.incognito, focused: true })
  if (!wnd) { throw new Error("Failed to create window") }
  const temp = wnd.tabs && wnd.tabs[0]
  const moved = await new Promise<boolean>(resolve => {
    browser_.tabGroups.move(group.id, { index: -1, windowId: wnd.id }, () => resolve(!runtimeError_()))
  })
  if (temp) { Tabs_.remove(temp.id, runtimeError_) }
  if (!moved) { throw new Error("Failed to move group") }
  await activate(tab.id)
  return `Moved ${group.title || "group"} to new window`
}
