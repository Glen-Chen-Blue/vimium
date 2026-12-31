# Vimium C Custom

個人使用的 Chrome 121+（Manifest V3）鍵盤擴充功能，支援 macOS、Windows、繁體中文與英文。

**[下載最新版 ZIP](https://github.com/Glen-Chen-Blue/vimium/releases/download/latest/vimium-c-chrome-dist.zip)** · [版本資訊](https://github.com/Glen-Chen-Blue/vimium/releases/tag/latest) · [隱私說明](PRIVACY-POLICY.md)

## 安裝與更新

1. 將 ZIP 解壓縮至固定資料夾，確認根目錄有 `manifest.json`。
2. 開啟 `chrome://extensions`，啟用開發人員模式，選「載入未封裝項目」並指定該資料夾。
3. 更新時用新版內容替換同一路徑的舊檔，按「重新載入」，再重新整理已開啟的網頁。設定頁底部可核對版本及 commit。

## 常用快捷鍵

| 按鍵 | 操作 |
| --- | --- |
| `?`、`Esc` | 查看快捷鍵、退出目前模式 |
| `j` / `k`、`gg` / `G` | 往下／上捲動、到頁首／尾 |
| `f` / `F` | 在目前／新分頁開啟連結 |
| `T`、`gD` | 搜尋分頁、清理本視窗重複的 HTTP(S) 網址（保留使用中、固定、有聲、切換網址中的分頁） |
| `r`、`R`、`gR` | 重新載入本頁、同 host 且相同無痕狀態的跨視窗分頁、目前群組 |
| `Ctrl+G` | 選群組按 Enter 加入，輸入新名稱建立，或選移出。F2 改名、Shift+Enter 跳轉、Shift+Delete 解散並保留分頁 |
| `<<` / `>>` | 左右移動分頁，可加次數並進出群組 |
| `gC` / `gO` | 收合目前群組／專注目前群組，再按恢復 |
| `gX` / `gW` | 關閉整個群組／移到新視窗 |
| `[` / `]`、`a` | 全域影音倍速 ±0.5×（0.5–16×）、還原 1× |
| `gt` | 輸入 `25m 專注`、`90s` 或 `1h30m`，Enter 啟動並記住；Shift+Enter 刪除選取的預設 |
| `gT` | Enter 暫停／繼續，Shift+Enter 取消計時器 |

`T` 可組合關鍵字與 `@群組名稱`、`:audio`、`:mute`、`:pin`、`:dup`、`:sleep`、`:window`、`:ungrouped`。例如 `:window @work github` 只搜尋目前視窗 Work 群組的 GitHub 分頁。

## 本機編譯

使用 Node.js 24，在專案根目錄執行：

```sh
npm ci
npm test
npm run build
npm run package
```

`build` 檢查型別並產生 `dist/`；`package` 會先執行 build，再驗證並輸出 `vimium-c-chrome-dist.zip`。推送至 `main` 時 GitHub Actions 會測試並更新 `latest`。

本版本修改自 [Vimium C](https://github.com/gdh1995/vimium-c)，自訂分頁群組、搜尋、影音倍速、計時器、設定與發布流程。

# Thanks & Licenses

Vimium C: Copyright (c) Gong Dahan. See the [Apache-2.0 license](LICENSE.txt) for details.

The translation files in [_locales/](https://github.com/gdh1995/vimium-c/tree/master/_locales) belong to
  [CC-BY-SA-4.0](https://creativecommons.org/licenses/by-sa/4.0/),
except some of those English sentences which are the same as [philc/vimium](https://github.com/philc/vimium)'s
  are under Vimium's MIT license.

* [Vimium](https://github.com/philc/vimium):
  Copyright (c) 2010 Phil Crosby, Ilya Sukhar.
  Licensed under the [MIT license](https://github.com/philc/vimium/blob/master/MIT-LICENSE.txt).
* [TypeScript](https://github.com/Microsoft/TypeScript):
    and modified `es.d.ts`, `es/*`, `dom.d.ts` and `chrome.d.ts` in `types/`:
  Copyright (c) Microsoft Corporation (All rights reserved).
  Licensed under the [Apache License 2.0](https://github.com/microsoft/TypeScript/blob/master/LICENSE.txt).
  See more on [www.typescriptlang.org](http://www.typescriptlang.org/).
* [Viewer.js](https://github.com/fengyuanchen/viewerjs)
  ([Modified](https://github.com/gdh1995/viewerjs)):
  Copyright (c) 2015-present Chen Fengyuan.
  Licensed under the [MIT license](https://github.com/fengyuanchen/viewerjs/blob/master/LICENSE).
* [JavaScript Expression Evaluator](https://github.com/silentmatt/expr-eval)
  ([Modified](https://github.com/gdh1995/js-expression-eval)):
  Copyright (c) 2015 Matthew Crumley.
  Licensed under the [MIT license](
    https://github.com/silentmatt/expr-eval/blob/4327f05412a3046a9b527b6ec3b50843cb0428e8/LICENSE.txt).
* The orange picture in the icon is from https://pixabay.com/vectors/orange-fruit-mandarin-citrus-fruit-158258/
* [微度新标签页](http://www.weidunewtab.com/):
  Copyright (c) 2012 杭州佐拉网络有限公司 保留所有权利.
* [PDF.js](https://github.com/mozilla/pdf.js/):
  Copyright (c) Mozilla and individual contributors.
  Licensed under the [Apache License 2.0](https://github.com/mozilla/pdf.js/blob/master/LICENSE).
