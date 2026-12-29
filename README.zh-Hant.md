# PopMenu.spoon2

[English](README.md) | 繁體中文

仿 PopClip 的 **Hammerspoon 2** 劃詞浮動選單插件（`.spoon2`）：選取文字後在游標旁出現高辨識度的迷你浮動按鈕，滑鼠移上去（或點擊）立即展開 macOS 原生下拉選單，並內建圖形化偏好設定視窗。

<p align="center">
  <img src="assets/preferences.png" alt="PopMenu 偏好設定視窗" width="460" />
</p>

## 主要功能

- **迷你浮動按鈕 → 懸停展開原生選單**：不擋視線、不搶焦點，雙層對比外框設計在深色／淺色文字背景上都清楚可見（支援活力藍／琥珀金／墨黑框三種配色與三款圖示）。
- **原生偏好設定視窗（`hs.ui.window`）**：支援搜尋過濾、逐項開關、上下排序、懸停延遲、自動隱藏時間；可按名稱或圖示選擇執行中的 App（或手動輸入 Bundle ID）加入「自動小按鈕排除 APP」，排除後仍可用快捷鍵開啟選單、剪貼簿備援沿用全域設定。設定會透過 `hs.userdefaults` 持久化保存；系統 App 仍會受到保護。
- **選單列快速開關**：不開視窗也能直接從選單列子選單勾選／取消勾選個別動作，也可設定隱藏選單列圖示。
- **智慧選取偵測**：優先讀取 macOS Accessibility `AXSelectedText`，若 App 不支援則自動啟用短時剪貼簿備援輪詢（每 25 ms，最多 250 ms，讀取後自動還原原剪貼簿）。
- **情境智慧動作**：選到網址自動顯示「開啟連結」、選到 Email 自動顯示「寄送郵件」、選到本機路徑自動顯示「在 Finder 中顯示」。
- **macOS 捷徑支援**：自動掃描接受輸入的系統捷徑，於偏好設定勾選後收進浮動選單的「macOS 捷徑」子選單。

## 自訂搜尋與動作釘選

在「偏好設定 → 外觀與一般設定 → 自訂搜尋」按「新增」，先輸入不重複的名稱（1–40 個字），再輸入 URL Template。例如：

| 名稱 | URL Template |
| --- | --- |
| GitHub Code | `https://github.com/search?q={text}&type=code` |
| 維基百科 | `https://zh.wikipedia.org/wiki/{text}` |

使用固定網域的 HTTPS 網址，將一個 `{text}` 放在路徑或查詢參數的值中。網址不可含帳密、`#` 片段或 `.`、`..` 路徑區段。選字只會在執行該動作時去除前後空白並編碼一次，例如 `C++ & JS` 會變成 `C%2B%2B%20%26%20JS`。請只使用信任的網站：瀏覽器歷史紀錄可能保留查詢內容，設定和匯出檔也會以明文保存模板，請勿填入 API Key 或私人權杖。

每個網站都是獨立動作，新增後預設開啟，不會取代 Google 搜尋或 `S` 快選鍵。在「動作與排序」可按名稱或網域篩選、開關動作，用滑鼠或觸控板捲動同一份清單。清除搜尋後，拖曳左側把手至插入線，停在上下邊緣可連續捲動；放開套用，Esc 取消。也能用「往上／往下」捲動、↑／↓ 排序。游標停在 ⓘ 即顯示說明，點擊可固定或取消。

「外觀與一般設定 → 浮動按鈕與觸發」集中設定自動顯示、剪貼簿備援、配色、圖示及時間，也可預覽按鈕。簡繁轉換引擎和選單列圖示則在「語言與視窗」。

在「外觀與一般設定 → 選單與釘選」按「釘選」，最多可將 6 個動作放到選單頂端。用 ↑／↓ 獨立調序，取消釘選就會回到一般排序的位置。停用仍保留名額；情境不符時不顯示。可釘選整個「macOS 捷徑」子選單，未選字時則保留原本的貼上選單。

「備份與更新」會一併匯出自訂搜尋與釘選。匯入會取代整份設定，舊備份未包含的搜尋與釘選將清空。匯入前請先檢查目的網站並備份現有設定。

## 精簡選單

在「外觀與一般設定 → 選單與釘選 → 選取選單」選擇「精簡」。預設為「完整」。精簡模式會先顯示可見的釘選動作，再列出符合選字的智慧動作。若沒有可見的釘選，則依一般排序顯示前三個可用的非智慧單項。其他單項收進「更多動作」，原有子選單仍留在第一層。

切換模式不會改變釘選、一般排序、介面密度、選單列快速開關或無選字時的貼上選單。若要使用收納項目的單鍵快選，請先展開「更多動作」。

## 可用動作列表

所有動作皆可在偏好設定視窗中逐項開關與上下排序（標註「預設關閉」者需手動開啟）。

### 情境智慧動作（依選取內容自動顯示）

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| 開啟連結 | 選到網址時自動顯示並以瀏覽器開啟 | `O` | 開啟 |
| 寄送郵件 | 選到 Email 時自動顯示並開啟郵件 | — | 開啟 |
| 在 Finder 中顯示 | 選到本機檔案或資料夾路徑時自動顯示 | `F` | 開啟 |
| 時間戳轉本地時間 | 將 Unix 秒數或毫秒數轉成本地日期、時間與 UTC 時差 | — | 開啟 |

新安裝或重設後，時間戳排在第 4 項。升級或匯入會保留原有排序與開關；舊清單若缺少這項動作，會補在最後。找不到時，可在「動作與排序」搜尋「複製本地時間」或 `Unix`。選單會先顯示結果，點選才複製，不替換原文。原選字最多 64 個 UTF-16 code units，去除前後空白後須整段符合格式。

已移除內建「複製 RGB」。若要保留它的開關和位置，請在升級前用舊版匯出設定。

時間戳須為 10 位秒數或 13 位毫秒數，不能以零開頭，換算為秒後須大於等於 `1000000000` 且小於 `4102444800`。例如 `1700000000123` 在台北會顯示 `2023-11-15 06:13:20.123 +08:00`。部分電話或編號也符合格式，複製前請先核對日期。

舊自訂搜尋若與新動作同名，會保留設定並加上「搜尋：」前綴。若仍重名，會一併顯示目的網站的網域。可保留原名修改網址；新增搜尋則須使用其他名稱。

### 搜尋與剪貼簿

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| Google 搜尋 | 使用 Google 搜尋選取文字 | `S` | 開啟 |
| 複製 | 複製選取內容到剪貼簿 | `C` | 開啟 |
| 剪下 | 剪下選取內容 | `X` | 開啟 |
| 複製為 Markdown | 將選取的富文字／網頁內容轉為 Markdown 並複製 | `M` | 開啟 |
| 貼上 | 貼上目前剪貼簿內容 | `V` | 開啟 |
| 純文字貼上 | 清除格式並以純文字貼上 | `P` | 開啟 |

### 翻譯與查詞

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| [Bob](https://bobtranslate.com) 翻譯 | 呼叫 Bob 翻譯選取文字 | `B` | 開啟 |
| [Easydict](https://github.com/tisfeng/Easydict) 翻譯 | 透過 `easydict://` 查詢翻譯 | `E` | 開啟 |
| 字典查詢 | 開啟 macOS 內建「辭典」查詢 | `D` | 開啟 |
| 豆瓣搜尋 | 在豆瓣綜合搜尋選取文字 | — | 開啟 |
| 豆瓣電影搜尋 | 直接搜尋豆瓣電影 | — | 關閉 |
| 豆瓣讀書搜尋 | 直接搜尋豆瓣讀書 | — | 關閉 |

### 文字處理與整合

| 動作 | 說明 | 快選鍵 | 預設狀態 |
| --- | --- | :---: | :---: |
| 簡繁轉換器 | 簡體／繁體互轉（替換選字或複製；可於偏好設定選擇自動／`OpenCC`／macOS 原生 ICU） | — | 開啟 |
| 大小寫轉換 | 大寫 / 小寫 / 首字母大寫 | — | 開啟 |
| 字數統計 | 即時顯示中文字數、英文詞數、字元數與行數（並複製統計結果） | — | 開啟 |
| macOS 捷徑 | 自動掃描支援輸入的系統捷徑（勾選後收進子選單） | — | 開啟（需手動勾選個別捷徑） |

## macOS 捷徑支援

PopMenu 支援將選取文字直接傳遞給 macOS「捷徑（Shortcuts）」執行：

- **自動掃描**：透過 `Shortcuts Events` 自動掃描所有「接受輸入（Accepts Input）」的捷徑。
- **分開掃描與結果**：捷徑頁固定保留掃描／狀態表頭，結果清單可獨立翻頁。可按「掃描」或「重新掃描」；掃描失敗會保留上次成功清單並顯示權限錯誤，不會把所有項目標成未找到。從未成功掃描時只列已啟用捷徑。
- **逐一設定輸出**：開啟「外觀與一般設定 → macOS 捷徑」，點捷徑旁的目前模式；固定的「輸出結果方式」表頭會說明選項。「複製」（舊設定預設值）會保留非空白結果的縮排與換行，無法確認剪貼簿安全時改用預覽。「預覽」讓你決定是否複製。「忽略」仍會執行捷徑但不處理輸出。「關閉」才會從子選單移除。
- **保留較新的複製內容**：若正在透過剪貼簿讀取新選字，或捷徑執行期間剪貼簿已變更或無法確認，PopMenu 會改為預覽，不直接覆寫。啟動另一個捷徑或停用「macOS 捷徑」動作會捨棄尚未返回的結果。關閉預覽即丟棄結果。這不會取消已啟動的捷徑，也不限制捷徑本身操作剪貼簿。
- **改名與備份**：已啟用項目不用重掃也能管理。只有成功掃描才會依 UUID 同步名稱並標示「未找到」；之後失敗會保留上次成功的名稱與模式。設定備份包含模式，不包含掃描結果。請只將選字傳給信任的捷徑。
- **權限需求**：首次掃描或執行時，請在 macOS「系統設定 → 隱私權與安全性 → 自動化」允許 Hammerspoon 2 控制 **Shortcuts Events**。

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
    ref: "v1.0.0",
    start: true,
});
```

### 更新方式

> `hs.spoons.use()` 只會在首次安裝時下載，**不會**自動更新已安裝的 Spoon。

- **從選單列或偏好設定更新（推薦）**：點選選單列的 PopMenu 圖示 → **檢查更新…**，或在偏好設定的「更新」區塊點選 **檢查更新…**；若有新版下載完成，再點選 **重新載入 Hammerspoon 2 設定** 套用。偏好設定也提供「手動檢查／自動檢查」選項（預設手動；自動模式每日最多靜默查詢一次 GitHub Release，有新版僅通知、不會自動覆蓋檔案）。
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
    ref: "v1.1.0",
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

- **預設全域快捷鍵**：`⌥⇧P`（Option + Shift + P）直接開啟選單（未選字時仍可用於貼上／純文字貼上）。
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

- **選單展開時的單鍵快選**：`S` 搜尋、`C` 複製、`X` 剪下、`M` 複製為 Markdown、`V` 貼上、`P` 純文字貼上、`B` Bob、`E` Easydict、`D` 字典、`O` 開啟連結、`F` 在 Finder 中顯示。

## 專案結構

```text
PopMenu.spoon2/
├── spoon.json   # Spoon2 中繼資料
├── init.js      # 主程式與事件監聽、動作實作、浮動按鈕
└── prefs.js     # 原生偏好設定視窗與版面配置（hs.ui.window）
```

## 授權

本專案採用 [MIT License](LICENSE)。
