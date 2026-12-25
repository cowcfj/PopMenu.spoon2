# PopMenu.spoon2

仿 PopClip 的 **Hammerspoon 2** 劃詞浮動選單插件（`.spoon2`）：選取文字後在游標旁出現高辨識度的迷你浮動按鈕，滑鼠移上去（或點擊）立即展開 macOS 原生下拉選單，並內建圖形化偏好設定視窗。

<p align="center">
  <img src="assets/preferences.png" alt="PopMenu 偏好設定視窗" width="460" />
</p>

## 主要功能

- **迷你浮動按鈕 → 懸停展開原生選單**：不擋視線、不搶焦點，雙層對比外框設計在深色／淺色文字背景上都清楚可見（支援活力藍／琥珀金／墨黑框三種配色與三款圖示）。
- **圖形化偏好設定視窗（`UIWebView`）**：支援搜尋過濾、逐項開關、上下排序、懸停延遲、自動隱藏時間、排除 App 管理與即時預覽按鈕，設定會透過 `hs.userdefaults` 持久化保存。
- **選單列快速開關**：不開視窗也能直接從選單列子選單勾選／取消勾選個別動作，也可設定隱藏選單列圖示。
- **智慧選取偵測**：優先讀取 macOS Accessibility `AXSelectedText`，若 App 不支援則自動啟用短時剪貼簿備援輪詢（每 25 ms，最多 250 ms，讀取後自動還原原剪貼簿）。
- **情境智慧動作**：選到網址自動顯示「開啟連結」、選到 Email 自動顯示「寄送郵件」、選到本機路徑自動顯示「在 Finder 中顯示」。
- **內建動作清單**：
  - 搜尋與剪貼簿：Google 搜尋、複製、剪下、複製為 Markdown（HTML → Markdown）、貼上、純文字貼上
  - 翻譯與查詞：Bob、Pot（本機 HTTP，預設埠號 `60828`）、Easydict、系統辭典、豆瓣搜尋／電影／讀書
  - 文字處理：簡繁轉換器（可於偏好設定選擇「自動」／`OpenCC`／macOS 原生 ICU 轉換，預設優先使用 `opencc`）、大小寫轉換、即時字數統計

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

- **選單展開時的單鍵快選**：`S` 搜尋、`C` 複製、`X` 剪下、`M` 複製為 Markdown、`V` 貼上、`P` 純文字貼上、`B` Bob、`T` Pot、`E` Easydict、`D` 字典、`O` 開啟連結、`F` 在 Finder 中顯示。

## 專案結構

```text
PopMenu.spoon2/
├── spoon.json   # Spoon2 中繼資料
├── init.js      # 主程式與事件監聽、動作實作、浮動按鈕
└── prefs.js     # 圖形化偏好設定視窗 HTML/CSS/JS
```

## 授權

本專案採用 [MIT License](LICENSE)。
