import { fetchFile_ } from "./utils"
import { browser_ } from "./browser"
import type * as i18n_map from "../_locales/en/messages.json"
import type * as i18n_dyn from "../i18n/zh_TW/background.json"

type ValidI18nFiles = "background" | "help_dialog"
export type ExtNames = keyof typeof i18n_map
export const extTrans_ = (key: ExtNames, ...args: (string | number)[]): string =>
    args.length ? browser_.i18n.getMessage(key, args.map(String)) : browser_.i18n.getMessage(key)
export type I18nNames = keyof typeof i18n_dyn

let i18nPayload_: Map<string, string>
let ready_: Promise<void> | BOOL = 0

export const contentI18n_: string[] = []

export const trans_ = (name: I18nNames, args?: (string | number)[]): string | Promise<string> => {
  if (ready_ === 1) {
    const val = i18nPayload_.get(name)
    return args != null && val
        ? val.replace(<RegExpG & RegExpSearchable<0>> /\$\d/g, (i): string => args[+i[1] - 1] as string)
        : val || ""
  } else {
    ready_ || (ready_ = getI18nJson("background").then((obj): void => { i18nPayload_ = obj, ready_ = 1 }))
    return ready_.then(trans_.bind(null, name, args))
  }
}

export const transEx_ = (name: I18nNames, args: (string | [I18nNames] | number | Promise<string | number>)[]
    ): string | Promise<string> => {
  args.forEach((i, ind, arr) => { if (i instanceof Array) {
    const name = i[0]
    arr[ind] = ready_ === 1 ? i18nPayload_.get(name) || name : (trans_(name) as Promise<string>).then(j => j || name)
  } })
  if (!args.some(i => i instanceof Promise)) {
    return trans_(name, args as (string | number)[])
  } else {
    const p = Promise.all(args as (string | number | Promise<string | number>)[])
    const p2 = ready_ === 1 ? p : (ready_ || trans_("NS") as Promise<string>).then(() => p)
    return p2.then((newArgs) => trans_(name, newArgs) as string)
  }
}

export const transPart_ = (msg: "t(i18n)" | "t(sugs)", child: string | null): string => {
  return msg && msg.split(" ").reduce((old, i) => old ? old : !i.includes("=") ? i
      : child && i.startsWith(child) ? i.slice(child.length + 1) : old, "")
}

export const i18nLang_ = (id?: ValidI18nFiles): string => {
  let msg2 = extTrans_("i18n") as "t(i18n)"
  return transPart_(msg2, id || "background") || extTrans_("lang1") as string || "en"
}

export const getI18nJson = (file_name: ValidI18nFiles): Promise<Map<string, string>> => {
  return fetchFile_(`/i18n/${i18nLang_(file_name)}/${file_name}.json`)
}

export let loadContentI18n_: (() => void) | null = (): void => {
  const arr: string[] = contentI18n_, args = ["$1", "$2", "$3", "$4"]
  for (let i = 0; i < kTip.INJECTED_CONTENT_END; i++) {
    arr.push(browser_.i18n.getMessage(("" + i) as "0", args))
  }
  loadContentI18n_ = null
}
