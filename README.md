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
- **[Action Packs](examples/README.md#english)**: Import searches, text transforms and app actions without installing macOS shortcuts.
- **[macOS Shortcuts](examples/README.md#install-a-macos-shortcut)**: Add input shortcuts as individual actions with their own output, order, toggle and pin.

## Custom Searches and Pinned Actions

In the **Preferences** sidebar, open **Custom Actions & Search** and choose **Search → Add Search**. Enter a unique name (1–40 characters), then a URL template. For example:

| Name | URL template |
| --- | --- |
| GitHub Code | `https://github.com/search?q={text}&type=code` |
| Wikipedia | `https://en.wikipedia.org/wiki/{text}` |

Use HTTPS with a fixed domain and exactly one `{text}` in the path or a query parameter value. Credentials, `#` fragments, and `.` or `..` path segments are not allowed. Only when you run the action does PopMenu trim and encode the selection once: `C++ & JS` becomes `C%2B%2B%20%26%20JS`. Use trusted sites only. Queries may appear in browser history, and templates are stored in plain text in settings and backups. Do not include API keys or private tokens.

Each site starts enabled as a separate action. Google Search and its `S` shortcut stay unchanged. In **Actions & Order**, filter by name or domain, toggle individual actions, and clear the filter to reorder them. Scroll the single list with the mouse or trackpad. Drag a handle to the insertion line, hold near either edge to scroll, and release to move or press Esc to cancel. Use ↑/↓ to reorder without dragging. If gesture scrolling is unavailable, use the scroll buttons that appear below the list. Hover over a truncated action name to see its full name.

In the sidebar, **Floating Badge** groups automatic display, clipboard fallback, appearance, preview and timing. Use **Excluded Apps** to keep the badge out of specific apps. **Interface & Language** contains the language, text size, density, menu bar icon and Chinese converter settings.

In **Actions & Order**, each action appears once, under **Pinned Actions** or **Other Actions**. Other actions are not fixed at the top of the menu. Click **Pin** to add it to the end of the pinned section (up to 8), or **Unpin** to restore its original position. Drag or use ↑/↓ within a section. While filtering, you can still pin, unpin and toggle actions, but not reorder them. Disabled actions keep their slots; contextual actions still require a match. Pin each macOS shortcut separately. Without a selection, the usual paste menu is unchanged.

**Backup & Updates** exports custom actions and pins with your other settings. Import replaces all settings, so older backups without these fields clear searches and pins. Review the destination sites and back up your settings before importing.

## Compact Selection Menu

Choose **Compact** at the top of **Actions & Order**. **Full** is the default. Compact mode shows visible pins first, then matching smart actions. If no pins are visible, the first three available single actions in your normal order take their place. Other single actions move to **More Actions**; existing submenus stay at the top level.

This does not change your pins, normal order, interface density, quick toggles, or the paste menu without a selection. Open **More Actions** to use a shortcut for an item inside it.

## Available Actions

All actions can be toggled and reordered individually in the Preferences window (items marked "Off" are disabled by default).

### Context-Aware Smart Actions (shown automatically based on selection)

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Open Link | Auto-shows when a URL is selected and opens it in your browser | `O` | On |
| Send Email | Auto-shows when an email address is selected and opens Mail | — | On |
| Reveal in Finder | Auto-shows when a local file or folder path is selected | `F` | On |

The built-in **Copy RGB** action has been removed. To retain its switch and position for a rollback, export your settings with the old version before upgrading.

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

### Dictionary

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Dictionary | Look up selected text in the built-in macOS Dictionary app | `D` | On |

Douban is optional on new installations and after a reset. Existing Douban searches (general, movies and books) become editable actions with their switches, order and pins preserved. Download the [Douban](examples/actions/douban.popmenu.json), [developer](examples/actions/developer-tools.popmenu.json) or [text](examples/actions/text-tools.popmenu.json) pack and [import it](#share-and-import-actions).

### Text Processing & Integrations

| Action | Description | Shortcut | Default |
| --- | --- | :---: | :---: |
| Chinese Converter | Convert between Simplified and Traditional Chinese (replace selection or copy; Auto / `OpenCC` / macOS native ICU selectable in Preferences) | — | On |
| Change Case | UPPERCASE / lowercase / Capitalize Words | — | On |
| Word Count | Display CJK characters, words, character count, and line count (and copy the summary) | — | On |

## Optional translation actions

**Upgrading?** Bob and Easydict are no longer built in. The `B` and `E` quick keys have been removed. Upgrades and restores discard the old built-in switches, positions and pins rather than creating custom actions. Upgrading leaves previously imported actions and local shortcuts intact. New installations and resets start without translation actions.

Install the matching app, then choose one route. Use an action pack for direct translation or a macOS shortcut to edit the workflow in Shortcuts and connect other apps. Neither requires the other.

| App | Pack: original text | Pack: join lines and clean up spacing | macOS shortcut |
| --- | --- | --- | --- |
| [Bob](https://bobtranslate.com) | [Bob Translate](examples/actions/bob-plain.popmenu.json) | [Clean and translate with Bob](examples/actions/bob-clean.popmenu.json) | [Bob Translate.shortcut](examples/shortcuts/Bob%20Translate.shortcut) |
| [Easydict](https://github.com/tisfeng/Easydict) | [Easydict Translate](examples/actions/easydict-plain.popmenu.json) | [Clean and translate with Easydict](examples/actions/easydict-clean.popmenu.json) | [Easydict Translate.shortcut](examples/shortcuts/Easydict%20Translate.shortcut) |

Click **Download raw file** on GitHub, then follow the instructions for your file:

- **Action pack**: Select the JSON file in **Preferences → Custom Actions & Search → Action Packs → Import**, check **Details** for the recipient and steps, then click **Apply**. Both variants can coexist.
- **macOS shortcut**: Review and install the `.shortcut` in Shortcuts, then add it as a macOS Shortcut action in PopMenu. Choose **Ignore** for output because the translation app displays the result. See [setup and permissions](examples/README.md#install-a-macos-shortcut).

Only running an action sends your selection to the app, whose settings determine the translation service. Bob may request Automation access on first use.

## Custom actions: text transforms and macOS shortcuts

Choose **Preferences → Custom Actions & Search → Actions → Add Action**, select **Text Transform** or **macOS Shortcut** and enter a display name. Toggle and drag each saved action in **Actions & Order** or use the menu bar quick toggles.

- **Text Transform**: Convert Chinese, change case, trim, normalize spaces within lines or remove PDF line breaks. **URL Encode** turns `香港 Travel` into `%E9%A6%99%E6%B8%AF%20Travel` for a URL parameter. **URL Decode** reverses it without opening a link.
- **macOS Shortcut**: Choose an input shortcut, check its ID for duplicate names, select the output and confirm. Editing scans again. Successful scans update system names by ID without changing aliases. Missing shortcuts cannot run; a failed scan keeps the last result. Only send selections to trusted shortcuts. Deleting the action does not delete the shortcut.
- **Output**: **Copy** preserves text spacing. **Preview** shows up to 240 characters or six lines; **Copy Full Text** copies it all. **Replace** requires a verifiable original field and selection. If the clipboard changed or safety is uncertain, PopMenu previews instead. Shortcuts also support **Ignore**. Disabling the action or starting another shortcut, transform or app action discards pending results, not the shortcut’s own side effects.
- **Upgrade**: Back up settings first. Existing shortcuts replace the old group in order, retaining its switch and their output modes (default **Copy**). The first valid entry inherits the group pin without displacing other pins.
- **Permission**: On first scan or run, allow Hammerspoon 2 to control **Shortcuts Events** in **System Settings → Privacy & Security → Automation**.

Click **Delete** beside an item, or use **Select** to export or delete several items. **Select All** covers every page of the current category only. Review the names and count before confirming. Deleting a PopMenu action removes its pin, not the shortcut in the Shortcuts app.

## Share and import actions

**Action packs** can combine searches, text transforms and app actions. In **Custom Actions & Search**, click **Share** beside one action or **Export** to select across pages and save a `.popmenu.json` file. Packs exclude shortcuts, selection data, switches, order, pins and app exclusions. Check search templates for private parameters before sharing. Limits: 1–100 actions, 1 MiB of UTF-8 JSON. See [examples and authoring instructions](examples/README.md#create-an-app-action-pack).

Use **Action Packs → Import** from either category. Review each destination, operation and output. Click the decision on a row to skip, rename or explicitly update a custom action of the same type, then **Apply**. Duplicates are skipped by default. Updates keep positions, pins and switches.

**macOS shortcuts** are shared and installed in the Shortcuts app. Add the local shortcut in PopMenu without importing JSON. A selection containing shortcuts cannot be exported. A pack containing a shortcut is rejected in full; export the other actions separately.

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

- **Single-Key Quick Actions While Menu Is Open**: `S` Search, `C` Copy, `X` Cut, `M` Copy as Markdown, `V` Paste, `P` Paste as Plain Text, `D` Dictionary, `O` Open Link, `F` Reveal in Finder.

## Project Structure

```text
PopMenu.spoon2/
├── spoon.json   # Spoon2 metadata
├── init.js      # Core logic, event listeners, actions, and floating badge
└── prefs.js     # Native Preferences window and layout (hs.ui.window)
```

## License

Licensed under the [MIT License](LICENSE).
