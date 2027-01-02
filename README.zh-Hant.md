# PopMenu.spoon2

[English](README.md) | 繁體中文

仿 PopClip 的 **Hammerspoon 2** 劃詞浮動選單插件（`.spoon2`）：選取文字後在游標旁出現高辨識度的迷你浮動按鈕，滑鼠移上去（或點擊）立即展開 macOS 原生下拉選單，並內建圖形化偏好設定視窗。

<p align="center">
  <img src="assets/popmenu-demo.gif" alt="PopMenu 操作動畫：選取文字、懸停浮動按鈕，再將選字轉為大寫" width="760" />
</p>

*使用精簡選單的模擬操作示範。*

## 主要功能

- **迷你浮動按鈕 → 懸停展開原生選單**：不搶焦點，雙層對比外框適用深淺背景，並有海洋藍／琥珀金／曜石黑三種配色和三款圖示。
- **六區原生偏好設定（`hs.ui.window`）**：管理動作排序與釘選、介面語言／字級／密度、浮動按鈕與排除 App、自訂動作與搜尋、設定備份及更新；可直接在動作清單編輯，分享或匯入動作包。設定儲存在 `hs.userdefaults`；Hammerspoon 2 等部分系統 App 仍受保護。
- **選單列快速開關**：直接從 PopMenu 子選單開關個別動作，或在偏好設定隱藏選單列圖示。
- **智慧選取偵測**：自動浮動按鈕支援滑鼠拖選、雙擊／多擊與 Shift 點選；鍵盤選字則可按 `⌥⇧P` 開啟選單。無法透過 Accessibility 讀取選字時，可短暫用 `⌘C` 剪貼簿備援（每 25 ms 輪詢，最長 250 ms）。Figma、Sketch 和 Photoshop 預設不使用備援；僅嘗試還原支援的剪貼簿格式。
- **情境智慧動作**：選到網址自動顯示「開啟連結」、選到 Email 自動顯示「寄送郵件」、選到本機路徑自動顯示「在 Finder 中顯示」。
- **[動作包](examples/README.md)**：按需匯入搜尋、文字轉換或 App 動作，不依賴 macOS 捷徑。
- **[macOS 捷徑](examples/README.md#加入-macos-捷徑)**：掃描可接收輸入的系統捷徑，逐項設定輸出、排序、開關和釘選。

<p align="center">
  <img src="assets/preferences.png" alt="PopMenu 偏好設定：包含六個設定入口和動作與排序頁面" width="760" />
</p>

## 自訂搜尋與動作釘選

在偏好設定側邊欄開啟「自訂動作與搜尋」，在「自訂搜尋」分類按「管理 → 新增搜尋」，先輸入含 `{text}` 的 HTTPS 範本，再選擇「改名…」設定名稱。例如：

| 名稱 | URL Template |
| --- | --- |
| GitHub Code | `https://github.com/search?q={text}&type=code` |
| 維基百科 | `https://zh.wikipedia.org/wiki/{text}` |

使用固定網域的 HTTPS 網址，將一個 `{text}` 放在路徑或查詢參數的值中。網址不可含帳密、`#` 片段或 `.`、`..` 路徑區段。選字只會在執行該動作時去除前後空白並編碼一次，例如 `C++ & JS` 會變成 `C%2B%2B%20%26%20JS`。請只使用信任的網站：瀏覽器歷史紀錄可能保留查詢內容，設定和匯出檔也會以明文保存模板，請勿填入 API Key 或私人權杖。

每個網站都是獨立動作，新增後預設開啟，不會取代 Google 搜尋或 `S` 快選鍵。在「動作與排序」可按名稱或網域篩選、開關動作，用滑鼠或觸控板捲動同一份清單。清除搜尋後，拖曳左側把手至插入線，停在上下邊緣可連續捲動；放開套用，Esc 取消。也可用 ↑／↓ 排序。若無法使用手勢捲動，清單底部會顯示「往上」或「往下」備用按鈕。將游標停在被截斷的動作名稱上，即可查看完整名稱。

偏好設定側邊欄分為「動作與排序」、「介面與語言」、「浮動按鈕」、「自訂動作與搜尋」、「排除 App」及「備份與更新」六區。「浮動按鈕」可設定顯示、剪貼簿備援、配色、圖示與時間並預覽；「介面與語言」可設定語言、字級、密度及簡繁轉換引擎。

「動作與排序」分為「已釘選動作」和「其他動作」，每個動作只出現一次。「其他動作」不會固定在選單前段。按「釘選」會加到已釘選區末端，最多 8 項；按「取消釘選」會回到原本的位置。拖曳和 ↑／↓ 只能在同一區內排序。搜尋時仍可釘選、取消釘選及開關動作，但不能排序。停用仍保留名額；情境不符時不顯示。每個捷徑可單獨釘選，未選字時則保留原本的貼上選單。

「備份與更新」會一併匯出自訂動作與釘選。匯入會取代整份設定，舊備份未包含的搜尋與釘選將清空。匯入前請先檢查目的網站並備份現有設定。

## 精簡選單

在「動作與排序」上方選擇「精簡」。預設為「完整」。精簡模式會先顯示可見的釘選動作，再列出符合選字的智慧動作。若沒有可見的釘選，則依一般排序顯示前三個可用的非智慧單項。其他單項收進「更多動作」，原有子選單仍留在第一層。

切換模式不會改變釘選、一般排序、介面密度、選單列快速開關或無選字時的貼上選單。若要使用收納項目的單鍵快選，請先展開「更多動作」。

## 可用動作列表

在「動作與排序」可逐項開關動作，並拖曳左側把手或使用區段內的上下箭頭排序。

### 情境智慧動作（依選取內容自動顯示）

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| 開啟連結 | 選到網址時自動顯示並以瀏覽器開啟 | `O` | 開啟 |
| 寄送郵件 | 選到 Email 時自動顯示並開啟郵件 | — | 開啟 |
| 在 Finder 中顯示 | 選到本機檔案或資料夾路徑時自動顯示 | `F` | 開啟 |

已移除內建「複製 RGB」。若要保留它的開關和位置，請在升級前用舊版匯出設定。

舊自訂搜尋若與「複製 RGB」同名，會保留設定並加上「搜尋：」前綴。若仍重名，會一併顯示目的網站的網域。可保留原名修改網址；新增搜尋則須使用其他名稱。

### 搜尋與剪貼簿

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| Google 搜尋 | 使用 Google 搜尋選取文字 | `S` | 開啟 |
| 複製 | 複製選取內容到剪貼簿 | `C` | 開啟 |
| 剪下 | 剪下選取內容 | `X` | 開啟 |
| 複製為 Markdown | 將選取的富文字／網頁內容轉為 Markdown 並複製 | `M` | 開啟 |
| 貼上 | 貼上目前剪貼簿內容 | `V` | 開啟 |
| 純文字貼上 | 清除格式並以純文字貼上 | `P` | 開啟 |

### 字典查詢

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| 字典查詢 | 開啟 macOS 內建「辭典」查詢 | `D` | 開啟 |

新安裝或重設後不含豆瓣。舊設定中的豆瓣搜尋、電影和讀書會轉為可編輯的搜尋動作，保留開關、位置和釘選。可從[動作範例](examples/README.md)匯入豆瓣、開發工具或文字整理動作包。

### 文字處理與整合

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| 簡繁轉換器 | 簡體／繁體互轉（替換選字或複製；可於偏好設定選擇自動／`OpenCC`／macOS 原生 ICU） | — | 開啟 |
| 大小寫轉換 | 大寫 / 小寫 / 首字母大寫 | — | 開啟 |
| 字數統計 | 即時顯示中文字數、英文詞數、字元數與行數（並複製統計結果） | — | 開啟 |

## 選配翻譯動作

**升級提示：** 已移除內建 Bob、Easydict 和 `B`／`E` 快選鍵。升級或還原舊備份時，這兩個內建項目的開關、位置及釘選不會轉為自訂動作。已匯入的翻譯動作和本機捷徑不受升級影響。新安裝或重設後，按需匯入即可。

先安裝對應 App，再選一種方式即可。想直接翻譯可用動作包；想在「捷徑」App 編輯流程或串接其他 App，可用 macOS 捷徑。兩者互不依賴。

| App | 動作包：保留原文 | 動作包：整理斷行與空白 | macOS 捷徑 |
| --- | --- | --- | --- |
| [Bob](https://bobtranslate.com) | [Bob 翻譯](examples/actions/bob-plain.popmenu.json) | [整理後用 Bob 翻譯](examples/actions/bob-clean.popmenu.json) | [Bob Translate.shortcut](examples/shortcuts/Bob%20Translate.shortcut) |
| [Easydict](https://github.com/tisfeng/Easydict) | [Easydict 翻譯](examples/actions/easydict-plain.popmenu.json) | [整理後用 Easydict 翻譯](examples/actions/easydict-clean.popmenu.json) | [Easydict Translate.shortcut](examples/shortcuts/Easydict%20Translate.shortcut) |

在 GitHub 按 **Download raw file** 下載所選檔案，然後依格式操作：

- **動作包**：在「自訂動作與搜尋」選擇任一分類，再按「動作包 → 匯入」選取 JSON。按「詳情」核對接收 App 和步驟，再按「套用」。原文版和整理版可並存。
- **macOS 捷徑**：在「捷徑」App 檢查並加入 `.shortcut`，再到 PopMenu 新增 macOS 捷徑動作。這兩個範例由翻譯 App 顯示結果，輸出選「忽略」。參閱[安裝與權限說明](examples/README.md#加入-macos-捷徑)。

只有執行動作才會送出選字，翻譯服務依 App 設定而定。首次使用 Bob 可能需要 macOS 自動化權限。

## 自訂動作：文字轉換與 macOS 捷徑

開啟「自訂動作與搜尋」，在「自訂動作」分類按「管理 → 新增動作」。選擇「文字轉換」或「捷徑」，再選轉換方式或本機捷徑，必要時按「改名…」。新增後可在「動作與排序」釘選或排序，也可從選單列快速開關。

- **文字轉換**：可轉簡繁、大小寫、去除首尾空白、合併行內空白或移除 PDF 斷行。「網址文字編碼」將 `香港 Travel` 轉成 `%E9%A6%99%E6%B8%AF%20Travel`，方便放進網址參數；「還原網址文字」反向解碼，不會開啟連結。
- **macOS 捷徑**：選擇可接收輸入的本機捷徑，同名時核對 ID，選輸出方式並確認。編輯時會重新掃描；只按 ID 更新實際名稱，不改顯示名稱。掃描失敗保留先前結果；「未找到」的捷徑不會執行。請只將選字傳給信任的捷徑，刪除動作不會刪除系統捷徑。
- **輸出**：「複製」保留原文格式與換行；「預覽」最多顯示 240 個字元或六行，可按「複製全文」；「替換選字」只在可確認原視窗、欄位和選區時貼上。剪貼簿被更新或無法確認安全時改用預覽。捷徑也可選「忽略」。停用該動作或啟動下一次捷徑、文字轉換或 App 動作會捨棄舊結果，不能取消捷徑本身的操作。
- **升級**：舊捷徑依原順序取代群組，繼承總開關與各自輸出，原本沒設定輸出的預設為「複製」。若已釘選群組，由第一筆有效捷徑承接，不多佔名額。升級前請先備份舊設定。
- **權限需求**：首次掃描或執行時，請在 macOS「系統設定 → 隱私權與安全性 → 自動化」允許 Hammerspoon 2 控制 **Shortcuts Events**。

每列可直接按「刪除」，也可按「選取」跨頁勾選，匯出或刪除所選項目。「全選」只涵蓋目前分類的所有頁。刪除前請核對名稱及數量；刪除會一併移除釘選，不會刪除 macOS「捷徑」App 中的捷徑。

## 分享與匯入動作

在「自訂動作與搜尋」的「自訂動作」或「自訂搜尋」分類，按「動作包 → 匯入」選取 `.popmenu.json`。檢查接收 App 與步驟後按「套用」；重複項目預設略過。分享單筆非捷徑動作時，按項目旁的「分享」；分享多筆則按「動作包 → 匯出」選取。動作包不含捷徑、選字、開關、排序、釘選或排除 App。搜尋範本會完整匯出，分享前請檢查私人參數。每包限 1–100 筆、UTF-8 1 MiB。參閱[範例及製作教學](examples/README.md)。

在匯入預覽中，逐列選擇略過、改名新增，或明確更新同類型的既有自訂動作；更新保留原有順序、釘選與開關。系統會先驗證整包再套用；含 macOS 捷徑的動作包會整包拒絕。

分享 **macOS 捷徑**時，請從「捷徑」App 匯出 `.shortcut`，再在 PopMenu 個別新增。捷徑不會隨動作包匯出。

## 環境需求

- **Hammerspoon 2**
- macOS **輔助使用（Accessibility）** 權限
- macOS **事件輸入（Event Posting）** 權限（供瀏覽器／Electron App 的 `Cmd+C` 備援與替換選字使用）

## 安裝方式

在 `~/.config/Hammerspoon2/init.js` 中加入：

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    start: true,
});
```

存檔後點選 Hammerspoon 2 選單列的 **Reload Config**，並依提示授權「輔助使用」與「事件輸入」權限即可使用。

### 終端機安裝

可以，終端機可完成以下安裝步驟：

1. **安裝 Hammerspoon 2（若尚未安裝，內含 `hs2` CLI）**：

```bash
brew install --cask hammerspoon/tap/hammerspoon2
```

2. **將 `PopMenu.spoon2` 寫入設定檔（推薦，支援後續 `hs.spoons.update()`）**：

```bash
mkdir -p ~/.config/Hammerspoon2
cat <<'EOF' >> ~/.config/Hammerspoon2/init.js

hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    start: true,
});
EOF
```

存檔後在 Hammerspoon 2 選單列點選 **Reload Config** 即可自動下載並啟用（若已在 `init.js` 啟用 `hs.ipc.start()`，也可搭配 `hs2` CLI 直接操作）。

3. **或手動複製 `.spoon2` bundle 到 `Spoons/` 目錄**（不支援 `hs.spoons.update()`，需重新執行指令更新）：

```bash
git clone https://github.com/cowcfj/PopMenu.spoon2.git /tmp/PopMenu-repo
mkdir -p ~/.config/Hammerspoon2/Spoons
rm -rf ~/.config/Hammerspoon2/Spoons/PopMenu.spoon2
cp -R /tmp/PopMenu-repo/PopMenu.spoon2 ~/.config/Hammerspoon2/Spoons/
rm -rf /tmp/PopMenu-repo
```

接著在 `~/.config/Hammerspoon2/init.js` 載入並啟動：

```js
hs.spoons.load("PopMenu").start();
```

### 鎖定特定版本（選配）

若希望固定使用某個 Release 版本（避免自動跳版），可加上 `ref`：

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    ref: "v1.2.0",
    start: true,
});
```

### 更新方式

> `hs.spoons.use()` 只會在首次安裝時下載，**不會**自動更新已安裝的 Spoon。

- **從選單列或偏好設定更新（推薦）**：點選 PopMenu 選單列圖示 →「檢查更新…」，或在偏好設定開啟「備份與更新 → 更新 → 檢查更新…」。新版下載完成後，點選 **重新載入 Hammerspoon 2 設定** 套用。預設為「手動」，也可改為「自動」，每天最多靜默檢查一次；有新版只會通知，不會自動安裝。
- **從 Console / 腳本更新**：

```js
// 更新 PopMenu
hs.spoons.update("PopMenu").then(updated => {
    console.log(updated ? "已更新，請 Reload Config" : "已是最新版本");
});

// 或一次更新所有已安裝的 Spoon
hs.spoons.updateAll();
```

- **升級已鎖定版本（`ref`）的安裝**：`update()` 不會覆蓋 pinned tag，需改用 `force: true`：

```js
hs.spoons.install("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    ref: "v1.3.0",
    force: true,
});
```

- 若使用下方的 `path` 本機開發模式載入，請直接用 `git pull` 更新，`hs.spoons.update()` 不適用。

### 本機開發載入

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    path: "/path/to/Hammerspoon-popmenu/PopMenu.spoon2",
    start: true,
});
```

## 快捷鍵

- **預設全域快捷鍵**：`⌥⇧P`（Option + Shift + P）可在鍵盤選字後開啟選單；未選字時亦可執行貼上／純文字貼上。
- **自訂綁定**：支援 `hs.spoons` 的 `bindings`（`openMenu`、`openPreferences`、`toggleEnabled`）。

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    hotkeys: {
        openPreferences: [["alt", "shift"], ","],
        toggleEnabled: [["alt", "shift"], "e"],
    },
    start: true,
});
```

- **選單展開時的單鍵快選**：`S` 搜尋、`C` 複製、`X` 剪下、`M` 複製為 Markdown、`V` 貼上、`P` 純文字貼上、`D` 字典、`O` 開啟連結、`F` 在 Finder 中顯示。

## 專案結構

```text
PopMenu.spoon2/
├── spoon.json   # Spoon2 中繼資料
├── init.js      # 主程式與事件監聽、動作實作、浮動按鈕
└── prefs.js     # 原生偏好設定視窗與版面配置（hs.ui.window）
```

## 授權

本專案採用 [MIT License](LICENSE)。
