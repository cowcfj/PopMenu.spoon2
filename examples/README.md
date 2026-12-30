# PopMenu 動作包與捷徑 · Action packs and shortcuts

[English instructions](#english) · [繁體中文說明](../README.zh-Hant.md)

想直接使用現成動作，可[匯入動作包](#匯入動作包)。想在「捷徑」App 編輯流程或串接其他 App，可[加入 macOS 捷徑](#加入-macos-捷徑)。兩種方式互不依賴。

## 匯入動作包

1. 在下表選擇需要的動作包。在 GitHub 按 **Download raw file** 下載 `.popmenu.json`，不要另存網頁。
2. 開啟 PopMenu「偏好設定 → 自訂動作與搜尋 → 動作包 → 匯入」。不要用「備份與更新」，那裡會取代整份設定。
3. 核對預覽。App 動作可按「詳情」查看整理順序和接收者。重複項目預設略過，按「套用」才儲存。匯入不會執行動作或安裝 App。
4. 選取文字後點選新動作。新項目在清單末端，可到「動作與排序」釘選、開關或排序，也可在「自訂動作與搜尋」改名、分享或刪除。

### 翻譯 · Translation

先安裝對應 App。原文版保留換行和空白；整理版會移除斷行、合併多餘空白、移除首尾空白，再送出文字。每個檔案只有一個動作，兩版可並存。已匯入整理版的用戶不必再匯入同一份。

| 接收 App · Recipient | 保留原文 · Original | 整理後翻譯 · Clean first |
| --- | --- | --- |
| [Bob](https://bobtranslate.com) | [Bob 翻譯](actions/bob-plain.popmenu.json) | [整理後用 Bob 翻譯](actions/bob-clean.popmenu.json) |
| [Easydict](https://github.com/tisfeng/Easydict) | [Easydict 翻譯](actions/easydict-plain.popmenu.json) | [整理後用 Easydict 翻譯](actions/easydict-clean.popmenu.json) |

例如，選取以下兩行後，整理版會送出 `香港 Travel "C++" & 100% #?=`，不會改寫原文或把整理結果寫入剪貼簿。

```text
香港
Travel    "C++" & 100% #?=
```

首次呼叫 Bob 時，macOS 可能要求自動化權限。翻譯服務由接收 App 的設定決定，請勿傳送敏感內容。

### 其他範例 · Other packs

| 動作包 · Pack | 用途與資料去向 · Destination |
| --- | --- |
| [豆瓣 · Douban](actions/douban.popmenu.json) | 綜合、電影及讀書搜尋，可在匯入時略過不需要的項目。／Search Douban, Movies or Books. |
| [開發工具 · Developer tools](actions/developer-tools.popmenu.json) | 到 GitHub 搜尋程式碼或到 MDN 搜尋文件。／Search GitHub or MDN. |
| [文字整理 · Text tools](actions/text-tools.popmenu.json) | 本機預覽移除斷行、複製網址編碼或預覽解碼結果。／Local line-break removal and URL encoding or decoding. |

## 加入 macOS 捷徑

先安裝對應的翻譯 App，選一個已簽署的範例，在 GitHub 按 **Download raw file**：

- [Bob Translate.shortcut](shortcuts/Bob%20Translate.shortcut)：透過 AppleScript 把選字交給 Bob 翻譯。
- [Easydict Translate.shortcut](shortcuts/Easydict%20Translate.shortcut)：若 Easydict 尚未執行，先以 AppleScript 啟動並等待 0.8 秒，再將選字編碼後透過 `easydict://query` 查詢。

1. 用 macOS「捷徑」App 開啟檔案，檢查腳本及其他步驟後加入。不用匯入 JSON。
2. 在 PopMenu「偏好設定 → 自訂動作與搜尋 → 自訂動作 → 新增動作 → macOS 捷徑」選取剛加入的捷徑。輸出選「忽略」並儲存，因為翻譯結果會在對應 App 顯示。
3. 選取一段非敏感文字，從 PopMenu 執行動作。首次掃描或執行時，macOS 可能要求允許 Hammerspoon 2 控制 **Shortcuts Events**。兩個範例都使用 AppleScript；若系統阻擋腳本，請先確認信任其內容，再到「捷徑 → 設定 → 進階」檢查腳本執行權限。依提示確認控制 Bob 或開啟 Easydict 的權限。

要分享修改版，請在「捷徑」App 匯出 `.shortcut`，公開分享時選擇「任何人」。PopMenu 不會將捷徑匯出至 JSON，也會拒絕整個含捷徑的動作包。

## 製作 App 動作包

複製下例，以 UTF-8 儲存為 `my-action.popmenu.json`。這個版本只移除首尾空白，保留段落和內部空格。

```json
{
  "format": "popmenu-actions",
  "schemaVersion": 2,
  "actions": [
    {
      "type": "app",
      "name": "修剪首尾空白後用 Bob 翻譯",
      "operation": "bob.translate",
      "prepare": ["trim"]
    }
  ]
}
```

- `name`：1–40 個字，請取一個能說明用途的名稱。改成 Easydict 時，請一併修改名稱及 `operation` 為 `easydict.query`。名稱不會改變接收者。
- `prepare`：省略或填 `[]` 即傳送原文。可依序組合 `removeLineBreaks`（移除換行）、`normalizeWhitespace`（合併連續空格及 Tab）、`trim`（移除首尾空白），每步最多一次。整理後無內容便不送出。
- 含 App 動作須用 v2，可混合 `search` 及 `transform`。只有搜尋與文字轉換可用 v1。每包 1–100 項、最多 1 MiB。App 動作只能用上面兩個操作，不接受自訂程式碼、啟動網址、Bundle ID、快選鍵或輸出欄位。
- 匯入前核對「詳情」，再用非敏感文字試跑。可用單列「分享」或「動作包 → 匯出」取得可分享的 JSON。搜尋網址會完整匯出，請先移除私人參數。

## English

[Import an action pack](#import-an-action-pack) for ready-made actions or [install a macOS shortcut](#install-a-macos-shortcut) to edit the workflow and connect other apps. Neither requires the other.

### Import an action pack

Choose a `.popmenu.json` file from the tables above and use **Download raw file** on GitHub. In PopMenu, open **Preferences → Custom Actions & Search → Action Packs → Import**, check the recipient and steps under **Details**, then click **Apply**. Do not use the backup importer: it replaces your settings. Importing a pack does not run it or install an app.

Install the matching translation app. **Original** preserves spacing and line breaks. **Clean first** joins lines, collapses repeated spaces and tabs, then trims the edges. Both variants can coexist. The receiving app determines which services process your selection. Bob may request macOS Automation access.

### Install a macOS shortcut

Install the matching translation app, then click **Download raw file** on GitHub for one of these signed examples:

- [Bob Translate.shortcut](shortcuts/Bob%20Translate.shortcut) sends your selection to Bob via AppleScript.
- [Easydict Translate.shortcut](shortcuts/Easydict%20Translate.shortcut) uses AppleScript to launch Easydict and wait 0.8 seconds if it isn’t already running. It then URL-encodes your selection and opens `easydict://query`.

1. Open the file in Shortcuts on macOS. Review the script and other steps before adding it. No JSON is needed.
2. In PopMenu, choose **Preferences → Custom Actions & Search → Actions → Add Action → macOS Shortcut** and select the installed shortcut. Set output to **Ignore** and save. The translation app displays the result.
3. Select some non-sensitive text and run the action from PopMenu. On first scan or run, macOS may ask to let Hammerspoon 2 control **Shortcuts Events**. Both examples use AppleScript. If scripts are blocked, review the code before allowing scripts under **Shortcuts → Settings → Advanced**. Check any prompts to control Bob or open Easydict.

To share an edited shortcut, export a `.shortcut` from Shortcuts and choose **Anyone** for public sharing. PopMenu cannot export shortcuts to JSON and rejects an entire pack if it contains a shortcut.

### Create an App action pack

Save the JSON example above as UTF-8 in `my-action.popmenu.json`. Pick a unique `name` (1–40 characters) and set `operation` to `bob.translate` or `easydict.query`. The operation, not the name, determines the recipient. Omit `prepare` or use `[]` for unchanged text. Otherwise list `removeLineBreaks`, `normalizeWhitespace` and/or `trim` in the desired order, each at most once. Try the action with non-sensitive text before sharing it.

Use schema v2 for App actions. You can mix them with `search` and `transform`; those two types also work in v1. Packs accept 1–100 actions up to 1 MiB. App actions cannot specify executable code, launch URLs, bundle IDs, quick keys or output modes. Review search URLs for private parameters before exporting.
