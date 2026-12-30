# PopMenu 動作範例 · Action packs

[English instructions](#english) · [繁體中文說明](../README.zh-Hant.md)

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

**macOS 捷徑是獨立途徑。** 若收到 `.shortcut`，在 macOS「捷徑」App 檢查後加入，再到 PopMenu「自訂動作與搜尋 → 自訂動作 → 新增動作 → macOS 捷徑」選取本機捷徑，不用再匯入 JSON。含捷徑的 JSON 動作包會整包拒絕，請將其他項目另行匯出。

## English

Choose a file from the tables above and use **Download raw file** on GitHub. In PopMenu, open **Preferences → Custom Actions & Search → Action Packs → Import**, check the recipient and steps under **Details**, then click **Apply**. Do not use the backup importer: it replaces your settings. Importing a pack does not run it or install an app.

Install the matching translation app. **Original** preserves spacing and line breaks. **Clean first** joins lines, collapses repeated spaces and tabs, then trims the edges. Both variants can coexist. The receiving app determines which services process your selection. Bob may request macOS Automation access.

### Create an App action pack

Save the JSON example above as UTF-8 in `my-action.popmenu.json`. Pick a unique `name` (1–40 characters) and set `operation` to `bob.translate` or `easydict.query`. The operation, not the name, determines the recipient. Omit `prepare` or use `[]` for unchanged text. Otherwise list `removeLineBreaks`, `normalizeWhitespace` and/or `trim` in the desired order, each at most once. Try the action with non-sensitive text before sharing it.

Use schema v2 for App actions. You can mix them with `search` and `transform`; those two types also work in v1. Packs accept 1–100 actions up to 1 MiB. App actions cannot specify executable code, launch URLs, bundle IDs, quick keys or output modes. Review search URLs for private parameters before exporting.

**Shortcuts are separate.** Review and install a `.shortcut` in the macOS Shortcuts app, then choose **Custom Actions & Search → Actions → Add Action → macOS Shortcut** in PopMenu. No JSON is needed. A JSON pack containing a shortcut is rejected in full; export the other actions separately.
