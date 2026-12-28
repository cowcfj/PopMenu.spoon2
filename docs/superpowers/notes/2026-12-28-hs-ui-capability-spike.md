# PopMenu 原生設定頁：Hammerspoon 2 能力驗證

**結論：目前不能只用 `hs.ui` 等價替換既有設定頁。** 在 Hammerspoon 2 `2.0.0-rc.4`（build 1509）以 `hs2 --no-prompt` 實測，`HSUIWindow` 的 45 個公開方法與 App 隨附的 `Contents/Resources/hammerspoon.d.ts`、`Contents/Resources/js/html/HSUIWindow.html` 一致。`hs.ui` 也沒有另外提供開關、滑桿、行內輸入框或捲動列表的 factory。這是此版本的結果，升級後應重新驗證。

## 驗證方法

2026-12-28，IPC 連線成功。此版本沒有全域 `help`，`hs.docs.get('hs.ui')` 回傳 `null`。改為列舉 `hs.ui` 和新建視窗實例及其 prototype 的公開成員，排除 `constructor`、`toString` 和非函式，另以 `typeof` 核對候選名稱。測試使用獨立小視窗和假資料；只對指定測試視窗內的元件觸發 `AXPress`，不操作正式設定頁或寫入 `hs.userdefaults`。

## 實測結果

| 項目 | 呼叫與結果 | 對 PopMenu 的影響 |
| --- | --- | --- |
| 視窗 | `hs.ui.window(rect)` 連續建立三次，分別 `show()`、`hide()`、`destroy()`，每次依序收到各一次 `onShow`、`onHide`、`onDestroy`。`setFrame` 後讀回 410 × 195。 | 可沿用視窗生命週期。另測系統關閉鈕：`AXPress` 返回時只收到 `show`，下一次 CLI 求值才觀察到 `hide` 及由 `onHide` 呼叫的 `destroy`。不要假設關閉事件同步完成。 |
| 排版與文字 | `vstack()`、`hstack()`、`end()`、`text(HSString)`、`font(HSFont.system(14))` 可組合。`hs.ui.string(...).set(...)` 後從 `AXStaticText` 讀回更新的中文。 | 可更新文字，不代表可以輸入或捲動。 |
| 按鈕與開關 | `button(label).onClick(fn)` 觸發一次，callback 收到 0 個參數。未提供 `toggle`、`checkbox` 或 `switch`。 | 用 `HSString` 把按鈕「關閉」改為「開啟」成功，但測試視窗的 `AXCheckBox` 為 0，狀態需自行維護。 |
| 數值 | 未提供 `slider` 或 `stepper`。按「減、加、減」依次得到 20、30、20 ms，確認下限與 10 ms 步進，`AXSlider` 為 0。 | 加減鍵可調數值，但不能拖動。原有字號 12–18、延遲 20–300 ms、隱藏 2–10 秒的範圍與步進仍要保留。 |
| 文字輸入 | 未提供行內 `textField`、`textInput` 或 `searchField`。`hs.ui.textPrompt(message).defaultText(text).buttons(labels).onButton(fn)` 可建立。 | 可用獨立對話框提交 Bundle ID。文件定義回傳 `(index, text)`，不是行內逐字搜尋。 |
| 搜尋與列表 | 未提供 `scrollView`、`list`、`table`。另測 `hs.chooser.create().setChoices(...)`，設定 `searchSubText`、`query`、`refreshChoices()` 並以 `select(0)` 選取。靜態 Bundle ID 搜尋和動態中文篩選都只剩預期一列，`onSelect` 收到正確 ID。 | `hs.chooser` 是獨立面板，不是 `hs.ui.window` 內的列表。若只用 `hs.ui`，可考慮以固定列、翻頁按鈕及 `textPrompt` 搜尋，操作會改變。 |
| 圖像 | `HSImage.fromAppBundle` 取得 Finder 圖示，`image(icon).resizable().aspectRatio('fit').frame(...)` 可加入視窗。 | 不必把圖像轉成 WebView 用的資料 URL。缺圖與重開仍需在正式介面驗證。 |
| 對話框、選檔 | `hs.ui.dialog(message).buttons(labels).onButton(fn)`、`hs.ui.filePicker().allowedFileTypes(['json']).onSelection(fn)` 可建立並註冊 handler。 | `filePicker` 是選取既有檔案或目錄的介面，不等於另存新檔。 |

**驗證界線：** 沒有開啟阻塞式輸入、確認或檔案對話框，未測其提交、取消與焦點復原；未驗證完整鍵盤導覽或 VoiceOver。上述 AX 結果是測試視窗的角色及事件，不是正式設定頁的無障礙驗收。

## 遷移決策

- 保持現有操作：保留 WebView，待框架提供必要元件再評估。
- 優先移除 WebView：須先同意把開關改為狀態按鈕、滑桿改為加減鍵、長列表改為分頁、搜尋移至獨立面板或對話框；保留設定格式和功能，重新驗證焦點及無障礙語意。

後續決定採用原生 `hs.ui` 與視窗重用，接受上述互動方式的差異。動作頁以調整行距及必要時切成雙欄取代捲動，不將 19 個動作分頁。

## 原生視窗實測：對齊與點擊（2026-12-28）

透過 `hs2 --no-prompt` 載入工作區的 `init.js` 和 `prefs.js`，使用獨立 `hs.ui.window`、記憶體內的設定與模擬螢幕可用範圍，不寫入個人 `hs.userdefaults`。以 AX 取得六個「設定…」按鈕及同列標題的中心座標，比較按鈕中心 x 的最大差值，以及每列按鈕與標題中心 y 的最大絕對差值。

| 可用範圍（pt） | 語言／字級／密度 | 水平差 | 垂直偏移 |
| --- | --- | ---: | ---: |
| 1280 × 800 | 繁中／14 pt／自動 | 0 pt | 0 pt |
| 1280 × 800 | 英文／18 pt／緊湊 | 0 pt | 0 pt |
| 900 × 568 | 繁中／14 pt／自動 | 0 pt | 0 pt |

確認測試視窗在前景、點擊座標也位於該視窗後，使用 `hs.eventtap.leftClick(x, y)`，不以 `AXPress` 代替滑鼠。每次送出事件後讓出事件迴圈，再檢查 callback 次數和目標狀態；同步讀值可能仍是點擊前的狀態。以 14 pt 單欄為例，從文字中心水平偏移 74 pt 測分頁、25 pt 測開關、14 pt 測箭頭、34 pt 測「設定…」。

- 23 次文字外留白與 10 次文字中心點擊，分別只觸發一次 callback。開關可切換，排序每次只移一格，六個「設定…」均進入對應子頁並可返回。
- 900 × 568 pt 下，雙欄動作頁與單欄一般設定可來回切換，返回後仍有 19 個動作。
- 本次不涵蓋完整鍵盤／VoiceOver 導覽、外部服務或檔案對話框。回歸測試請執行 `node --test tests`；現有 CI 只執行 `tests/popmenu.test.js`。
