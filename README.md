# PopMenu.spoon2

English | [繁體中文](README.zh-Hant.md)

A PopClip-style text selection floating menu plugin (`.spoon2`) for **Hammerspoon 2**: selecting text reveals a high-contrast mini floating badge next to your cursor; hover over (or click) it to expand a native macOS dropdown menu, complete with a visual Preferences window.

<p align="center">
  <img src="assets/preferences-en.png" alt="PopMenu Preferences Window" width="460" />
</p>

## Key Features

- **Mini Floating Badge → Hover Native Menu**: Non-intrusive and never steals focus, with a dual-contrast rim that stays legible on both light and dark backgrounds (3 color themes: Blue / Amber / Noir, plus 3 icon options).
- **Native Preferences Window (`hs.ui.window`)**: Search/filter actions, toggle and reorder items, tune hover delay and auto-hide timeout, manage **apps excluded from the automatic badge** by choosing a running app by name or icon (or entering a Bundle ID manually; the hotkey still works; clipboard fallback uses the global setting), and preview the badge live. System apps remain protected. Settings persist via `hs.userdefaults`.
- **Menu Bar Quick Toggles**: Enable or disable individual actions directly from the menu bar submenu without opening Preferences, or hide the menu bar icon entirely.
- **Smart Selection Detection**: Reads macOS Accessibility `AXSelectedText` first, and falls back to a brief clipboard polling loop for apps without AX support (every 25 ms, up to 250 ms, restoring the previous clipboard afterward).
- **Context-Aware Smart Actions**: Automatically shows **Open Link** for URLs, **Send Email** for email addresses, and **Reveal in Finder** for local paths.
- **macOS Shortcuts Support**: Auto-scans system Shortcuts that accept input; selected shortcuts appear inside a dedicated **macOS Shortcuts** submenu.

## Custom Searches and Pinned Actions

In **Preferences → Appearance & General → Custom Searches**, click **Add**. Enter a unique name (1–40 characters), then a URL template. For example:

| Name | URL template |
| --- | --- |
| GitHub Code | `https://github.com/search?q={text}&type=code` |
| Wikipedia | `https://en.wikipedia.org/wiki/{text}` |

Use HTTPS with a fixed domain and exactly one `{text}` in the path or a query parameter value. Credentials, `#` fragments, and `.` or `..` path segments are not allowed. Only when you run the action does PopMenu trim and encode the selection once: `C++ & JS` becomes `C%2B%2B%20%26%20JS`. Use trusted sites only. Queries may appear in browser history, and templates are stored in plain text in settings and backups. Do not include API keys or private tokens.

Each site starts enabled as a separate action. Google Search and its `S` shortcut stay unchanged. In **Actions & Order**, filter by name or domain, toggle individual actions, and clear the filter to reorder them. Scroll the single list with the mouse or trackpad. Drag a handle to the insertion line, hold near either edge to scroll, and release to move or press Esc to cancel. **Scroll Up / Down** and ↑/↓ work without dragging. Hover over ⓘ for help; click to pin or dismiss it.

**Appearance & General → Badge & Trigger** groups automatic display, clipboard fallback, theme, icon and timing with the badge preview. The converter engine and menu bar icon are in **Window & Language**.

In **Appearance & General → Menu & Pins**, click **Pin** to put up to six actions at the top of the menu. Reorder them independently with ↑/↓. Unpinning restores the normal position. Disabled actions keep their slots; contextual actions still require a match. You can pin the entire **macOS Shortcuts** submenu. Without a selection, the usual paste menu is unchanged.

**Backup & Updates** exports searches and pins with your other settings. Import replaces all settings, so older backups without these fields clear searches and pins. Review the destination sites and back up your settings before importing.

## Compact Selection Menu

Choose **Appearance & General → Menu & Pins → Selection Menu → Compact**. **Full** is the default. Compact mode shows visible pins first, then matching smart actions. If no pins are visible, the first three available single actions in your normal order take their place. Other single actions move to **More Actions**; existing submenus stay at the top level.

This does not change your pins, normal order, interface density, quick toggles, or the paste menu without a selection. Open **More Actions** to use a shortcut for an item inside it.

## Available Actions

All actions can be toggled and reordered individually in the Preferences window (items marked "Off" are disabled by default).

### Context-Aware Smart Actions (shown automatically based on selection)

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Open Link | Auto-shows when a URL is selected and opens it in your browser | `O` | On |
| Send Email | Auto-shows when an email address is selected and opens Mail | — | On |
| Reveal in Finder | Auto-shows when a local file or folder path is selected | `F` | On |
| Timestamp to Local Time | Unix seconds or milliseconds → local date, time and UTC offset | — | On |

On a fresh install or reset, the timestamp action is fourth. Upgrades and imports keep your saved order and switches. If the action is missing from an existing list, it goes at the end. Search **Actions & Order** for `Copy Local Time` or `Unix` to find it. The menu previews the result; click to copy it without replacing the selection. The entire selection must match after trimming, with at most 64 UTF-16 code units before trimming.

The built-in **Copy RGB** action has been removed. To retain its switch and position for a rollback, export your settings with the old version before upgrading.

Timestamps must have 10 digits (seconds) or 13 digits (milliseconds), no leading zero, and fall between `1000000000` seconds inclusive and `4102444800` exclusive. For example, `1700000000123` in Taipei gives `2023-11-15 06:13:20.123 +08:00`. Some phone numbers and IDs also match, so check the date first.

An older custom search with the same name keeps its settings and appears with a **Search:** prefix. If that label is already taken, the destination domain is shown too. You can edit its URL without renaming it. New searches must use a different name.

### Search & Clipboard

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Google Search | Search selected text on Google | `S` | On |
| Copy | Copy selected content to the clipboard | `C` | On |
| Cut | Cut selected content | `X` | On |
| Copy as Markdown | Convert selected rich text / HTML to Markdown and copy | `M` | On |
| Paste | Paste current clipboard content | `V` | On |
| Paste as Plain Text | Strip formatting and paste as plain text | `P` | On |

### Translation & Reference

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| [Bob](https://bobtranslate.com) Translate | Translate selected text with Bob | `B` | On |
| [Easydict](https://github.com/tisfeng/Easydict) Translate | Translate via `easydict://` URL scheme | `E` | On |
| Dictionary | Look up selected text in the built-in macOS Dictionary app | `D` | On |
| Douban Search | Search selected text on Douban | — | On |
| Douban Movie | Search directly on Douban Movie | — | Off |
| Douban Book | Search directly on Douban Book | — | Off |

### Text Processing & Integrations

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Chinese Converter | Convert between Simplified and Traditional Chinese (replace selection or copy; Auto / `OpenCC` / macOS native ICU selectable in Preferences) | — | On |
| Change Case | UPPERCASE / lowercase / Capitalize Words | — | On |
| Word Count | Display CJK characters, words, character count, and line count (and copy the summary) | — | On |
| macOS Shortcuts | Auto-scan system Shortcuts accepting input (grouped in a submenu once enabled) | — | On (select shortcuts manually) |

## macOS Shortcuts Support

PopMenu can pass your selected text directly into macOS **Shortcuts**:

- **Auto-Scan**: Uses `Shortcuts Events` to scan all Shortcuts configured to **Accepts Input**.
- **Separate scanning from results**: The Shortcuts page keeps a fixed scan/status header and a pageable result list. Use **Scan** or **Rescan**; a failed scan keeps the last successful list and shows the permission error without marking every item missing. If no scan has succeeded, only already-enabled shortcuts are listed.
- **Choose an output per shortcut**: Open **Appearance & General → macOS Shortcuts**. Click the current mode next to a shortcut; the fixed **Output result mode** header explains the choices. **Copy** (the default for older settings) copies nonblank text with its original spacing and falls back to preview when clipboard safety cannot be confirmed. **Preview** lets you decide whether to copy. **Ignore** runs the shortcut but discards its output. **Off** removes it from the submenu.
- **Keep your latest copy**: If PopMenu is reading a new selection via the clipboard, the clipboard has changed since the shortcut started, or its state cannot be verified, PopMenu previews the result instead of overwriting the clipboard. Starting another shortcut or disabling the macOS Shortcuts action discards pending results. Closing the preview discards the result. This does not cancel a running shortcut or prevent the shortcut itself from changing the clipboard.
- **Name changes and backups**: You can edit enabled shortcuts without scanning again. Only a successful scan updates names by UUID and marks missing shortcuts as **Not found**; a later failure keeps the last successful names and modes. Settings backups include modes, not scan results. Only run shortcuts you trust with the selected text.
- **Permission**: On first scan or run, allow Hammerspoon 2 to control **Shortcuts Events** in **System Settings → Privacy & Security → Automation**.

## Requirements

- **Hammerspoon 2**
- macOS **Accessibility** permission
- macOS **Event Posting** permission (required for the `Cmd+C` fallback in browsers/Electron apps and replacing selected text)

## Installation

Add the following to `~/.config/Hammerspoon2/init.js`:

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    start: true,
});
```

Save the file, choose **Reload Config** from the Hammerspoon 2 menu bar icon, and grant **Accessibility** and **Event Posting** permissions when prompted.

### Terminal Installation

1. **Install Hammerspoon 2 (if not already installed; includes the `hs2` CLI)**:

```bash
brew install --cask hammerspoon/tap/hammerspoon2
```

2. **Add `PopMenu.spoon2` to your config (recommended; supports `hs.spoons.update()`)**:

```bash
mkdir -p ~/.config/Hammerspoon2
cat <<'EOF' >> ~/.config/Hammerspoon2/init.js

hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    start: true,
});
EOF
```

Save and click **Reload Config** in the Hammerspoon 2 menu bar to download and activate automatically (if `hs.ipc.start()` is enabled in `init.js`, you can also manage it via the `hs2` CLI).

3. **Or manually copy the `.spoon2` bundle into `Spoons/`** (does not support `hs.spoons.update()`; re-run to update):

```bash
git clone https://github.com/cowcfj/PopMenu.spoon2.git /tmp/PopMenu-repo
mkdir -p ~/.config/Hammerspoon2/Spoons
rm -rf ~/.config/Hammerspoon2/Spoons/PopMenu.spoon2
cp -R /tmp/PopMenu-repo/PopMenu.spoon2 ~/.config/Hammerspoon2/Spoons/
rm -rf /tmp/PopMenu-repo
```

Then load and start it in `~/.config/Hammerspoon2/init.js`:

```js
hs.spoons.load("PopMenu").start();
```

### Pin a Specific Version (Optional)

To pin a specific release tag and avoid automatic version jumps, specify `ref`:

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    ref: "v1.0.0",
    start: true,
});
```

### Updating

> `hs.spoons.use()` only downloads on first install and does **not** automatically update an installed Spoon.

- **From the Menu Bar or Preferences (Recommended)**: Click the PopMenu menu bar icon → **Check for Updates…**, or go to Preferences → **Updates** → **Check…**. After a new release finishes downloading, click **Reload Hammerspoon 2 Config** to apply it. Preferences also lets you switch between **Manual** and **Auto** mode (Manual by default; Auto silently checks GitHub Releases at most once a day and only notifies you without overwriting files).
- **From Console / Script**:

```js
// Update PopMenu
hs.spoons.update("PopMenu").then(updated => {
    console.log(updated ? "Updated — please Reload Config" : "Already up to date");
});

// Or update all installed Spoons
hs.spoons.updateAll();
```

- **Upgrading a pinned (`ref`) installation**: `update()` will not override a pinned tag; use `force: true` instead:

```js
hs.spoons.install("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    ref: "v1.1.0",
    force: true,
});
```

- If you load PopMenu from a local clone via `path` below, update with `git pull` instead of `hs.spoons.update()`.

### Local Development

```js
hs.spoons.use("PopMenu", {
    source: "cowcfj/PopMenu.spoon2",
    path: "/path/to/Hammerspoon-popmenu/PopMenu.spoon2",
    start: true,
});
```

## Shortcuts

- **Default Global Hotkey**: `⌥⇧P` (Option + Shift + P) opens the menu directly (works even with no text selected for Paste / Paste as Plain Text).
- **Custom Bindings**: Supports `openMenu`, `openPreferences`, and `toggleEnabled`.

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

- **Single-Key Quick Actions While Menu Is Open**: `S` Search, `C` Copy, `X` Cut, `M` Copy as Markdown, `V` Paste, `P` Paste as Plain Text, `B` Bob, `E` Easydict, `D` Dictionary, `O` Open Link, `F` Reveal in Finder.

## Project Structure

```text
PopMenu.spoon2/
├── spoon.json   # Spoon2 metadata
├── init.js      # Core logic, event listeners, actions, and floating badge
└── prefs.js     # Native Preferences window and layout (hs.ui.window)
```

## License

Licensed under the [MIT License](LICENSE).
