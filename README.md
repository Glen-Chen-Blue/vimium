# Vimium C Custom

個人使用的 Chrome 121+（Manifest V3）鍵盤擴充功能，支援 macOS、Windows、繁體中文與英文。

**[下載最新版 ZIP](https://github.com/Glen-Chen-Blue/vimium/releases/download/latest/vimium-c-chrome-dist.zip)** · [版本資訊](https://github.com/Glen-Chen-Blue/vimium/releases/tag/latest) · [隱私說明](PRIVACY-POLICY.md)

## 安裝與更新

1. 將 ZIP 解壓縮至固定資料夾，確認根目錄有 `manifest.json`。
2. 開啟 `chrome://extensions`，啟用開發人員模式，選「載入未封裝項目」並指定該資料夾。
3. 更新時用新版內容替換同一路徑的舊檔，按「重新載入」，再重新整理已開啟的網頁。設定頁底部可核對版本及 commit。

## 外觀

「進階設定 → 外觀」預設跟隨 Chrome 提供給網頁的深淺色偏好。若 Chrome 工具列是深色但網頁偏好仍為淺色，可在該裝置選「深色」。立即生效，不隨設定備份或 Chrome 同步移到其他裝置。PDF 紙張顏色仍用 `zd` 切換。

## 備份與還原設定

先儲存變更，再按「匯出設定」。備份包含可移轉設定的有效值（含預設值），以及其他已自訂的設定。匯入舊版備份時，未記錄的選項會使用匯入端的預設值。Chrome 管理的選用權限與本機檔案存取權須在各裝置分別授予。

## 新分頁與 PDF

- 一般視窗的 `Ctrl+T` / `Cmd+T`、`+` 與預設的 `t` 會開啟山景新分頁，顯示本機時間、日期與月曆，跟隨系統深淺色。點月曆左右箭頭切換月份，點年月回到本月。Chrome 若先聚焦網址列，點一下頁面即可使用快捷鍵。若偏好純空白頁，可將「新分頁網址」設為 `pages/blank.html`，適用於 `t`。
- 一般視窗直接開啟路徑以 `.pdf` 結尾的 HTTP(S) 或本機檔案時，預設使用隨附的 PDF.js。讀取本機檔案須先在 `chrome://extensions` 的擴充功能詳細資料啟用「允許存取檔案網址」。內嵌文件、表單提交及 `blob:` 仍由瀏覽器處理。
- 點工具列的 **Chrome** 切回原生閱讀器。文件載入失敗會回到原網址；需登入或一次性連結可能無法重複讀取，可先在設定頁關閉 PDF 自動開啟。
- `gg` / `G` 到第一／最後一頁，`25gg` 跳到第 25 頁。`+`（美式鍵盤 `Shift+=`）/ `-` 分段縮放 10%～500%，`=` 回到 100%，`zw` 符合寬度，`zp` 符合整頁，`zd` 切換深色模式。`/` 搜尋，`n` / `N` 切換結果，`yy` 複製原始網址。工具列可下載原檔或列印。
- 初次開啟符合寬度；保留最近 100 份文件的位置與縮放。網址中的 `#page=25` 優先於上次位置。

## 預設快捷鍵

大寫需按 Shift；`gR` 表示先按 `g` 再按 `Shift+R`。部分指令可加次數，如 `5j`、`3K`、`3>>`。預設操作不需要功能鍵。

| 按鍵 | 操作 |
| --- | --- |
| `?`、`Esc` | 查看快捷鍵（可展開進階操作）、退出目前模式 |
| `h` `j` `k` `l`、`u` / `d`、`gg` / `G` | 左下上右捲動、上下半頁、到頁首／尾 |
| `gs` / `gS` | 按提示字母選擇捲動區域（`Esc` 取消）／循環切換至下一區 |
| `H` / `L`、`gu` / `gU`、`gf` / `gF` | 上一頁／下一頁、網址上一層／網站根目錄、下一個／主框架 |
| `gi`、`i`、`v` / `V` | 聚焦輸入框（Tab 切換）、插入模式、自由／整行選取 |
| `m`、`` ` `` | 建立與跳回標記，例如 `ma` 和 `` `a `` |
| `f` / `F` / `q` | 在目前／新分頁開啟連結、連續多開 |
| `yf` / `yi` / `yv` | 複製連結網址／圖片、選取文字 |
| `yy`、`p` / `P` | 複製目前網址、在目前／新分頁開啟剪貼簿網址 |
| `o` / `O`、`b` / `B`、`ge` / `gE` | 搜尋歷史或開啟網址、搜尋書籤、編輯目前網址（大寫在新分頁開啟） |
| `/`、`n` / `N` | 頁內搜尋、下一筆／上一筆 |
| `J` / `K`、`g0` / `g$`、`^` | 切換至左／右、第一／最後、上次瀏覽的分頁 |
| `t` / `yt`、`x` / `X` | 新增／複製分頁、關閉／復原分頁 |
| `gp` / `gm`、`W` | 切換釘選／靜音、移至下一個視窗 |
| `T`、`gD` | 搜尋分頁、清理本視窗重複的 HTTP(S) 網址（保留使用中、固定、有聲、切換網址中的分頁） |
| `r`、`R`、`gR` | 重新載入本頁、同 host 且相同無痕狀態的跨視窗分頁、目前群組 |
| `Ctrl+G` | 選群組按 Enter 加入，輸入新名稱建立，或選移出。Ctrl+Enter 改名（Enter 儲存、Esc 取消）、Shift+Enter 跨視窗跳轉、Shift+Delete 解散並保留分頁 |
| `<<` / `>>` | 左右移動分頁，可加次數並進出群組 |
| `gC` / `gO` | 收合目前群組／專注目前群組，再按恢復 |
| `gX` / `gW` | 關閉整個群組及其所有分頁／將群組移到新視窗 |
| `[` / `]`、`a` | 全域影音倍速 ±0.5×（0.5–16×）、還原 1× |
| `gt` | 輸入 `25m 專注`、`90s` 或 `1h30m`，Enter 啟動並記住；Shift+Enter 刪除選取的預設 |
| `gT` | Enter 暫停／繼續，Shift+Enter 取消計時器 |
| `zt` / `zT` | 翻譯選取文字（支援 Visual 模式）／手動輸入，按 `Ctrl+Enter` 送出 |

### Google 翻譯

在網頁或 PDF 閱讀器選取文字，再點「文A」圖示。也可以使用快捷鍵或網頁的右鍵選單。在右上角面板點原文直接編輯，或按 `e` 到原文末尾、`i` 全選取代。按 `Ctrl+Enter`（Mac 也可用 `⌘+Enter`）重新翻譯。編輯時按 `Esc` 保留草稿並離開輸入框，再按一次關閉面板。

查看結果時，`y` 複製譯文、`s` / `S` 以裝置可用語音朗讀原文／譯文、`Enter` 開啟 Google 翻譯。

進階設定可選擇點擊、選取後自動翻譯、僅快捷鍵與右鍵選單、關閉。預設翻成繁體中文，繁中反向翻成英文；短句及繁簡共用字可能誤判。若同時安裝 Google 官方套件，可關閉其中一邊的選取圖示。

翻譯會將所選或輸入的文字（上限 5,000 字元）傳給 Google，預設點擊才連線；自動模式在滑鼠選取後送出。使用無須 API 金鑰的非官方線上介面，可能限流或變更，失敗時可點選官方網頁。一般分頁的原文與譯文在 Chrome 工作階段記憶體中快取，最多 256 筆，有效期 30 分鐘，背景程序休眠後仍可使用。關閉翻譯會清空快取，無痕分頁不使用快取。

### 進階操作

- 多欄頁面按 `gs`，輸入藍框內的提示字母，或用 `gS` 循環切換。`j` / `k`、`h` / `l`、`u` / `d`、`gg` / `G` 和次數前綴都作用於選定區域，捲到底不會跳到外層。點擊其他區域可重新指定。支援開放的 Shadow DOM 和可存取的同來源 iframe；跨來源框架可先用 `gf` 切換焦點。
- 搜尋列、群組改名及翻譯原文輸入框：`Ctrl+H` / `Ctrl+L` 將游標向左／右移動一個字元。
- 搜尋列：`↑` / `↓`、`Shift+Tab` / `Tab`、`Ctrl+K` / `Ctrl+J` 或 `Ctrl+P` / `Ctrl+N` 選取，`Ctrl+U` / `Ctrl+D`、`PageUp` / `PageDown` 或 `Shift+↑` / `Shift+↓` 翻頁，`Enter` 確認，`Esc` 取消。
- `o` / `O` 依最後瀏覽時間由新到舊列出歷史，同一網址只顯示一次。輸入多個關鍵字可同時比對標題與網址，例如 `github vimium`。第一頁頂端保留網址直達或搜尋引擎選項；輸入 `:h github` 只看歷史。`Ctrl+D` 查看更早紀錄，`Ctrl+U` 回到較新紀錄。
- `T` 可組合關鍵字與 `@群組名稱`、`:audio` 有聲、`:mute` 靜音、`:pin` 釘選、`:dup` 重複網址、`:sleep` 休眠、`:window` 目前視窗、`:ungrouped` 未分組。例如 `:window @work github`。`Shift+Delete` 關閉選取的分頁。
- `R` 比對主機名稱和連接埠；`gD` 只處理完整網址相同的分頁，查詢參數或 `#` 片段不同就保留。
- `gt` / `gT` 也可按 `Shift+Delete` 刪除預設／取消計時器。完成視窗按 `Enter` 重新開始、`Esc` 關閉。
- 選取模式：`h j k l` 移動，`w b e` 按單字移動，`0` / `$` 行首／尾，`gg` / `G` 文件首尾，`aw` / `as` / `ap` 選取單字／句子／段落，`o` 反轉方向，`y` / `Y` 複製選取內容／整行，`v` / `V` / `c` 切換自由選取／整行／游標。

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
