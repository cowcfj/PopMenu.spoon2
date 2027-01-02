# PopMenu.spoon2

English | [繁體中文](README.zh-Hant.md)

A PopClip-style text selection floating menu plugin (`.spoon2`) for **Hammerspoon 2**: selecting text reveals a high-contrast mini floating badge next to your cursor; hover over (or click) it to expand a native macOS dropdown menu, complete with a visual Preferences window.

<p align="center">
  <img src="assets/popmenu-demo.gif" alt="PopMenu animated demo: select text, hover over the floating badge, and convert it to uppercase" width="760" />
</p>

*Simulated demo using the compact menu.*

## Key Features

- **Mini Floating Badge → Hover Native Menu**: Never steals focus, with a dual-contrast rim for light and dark backgrounds, three badge themes (Ocean Blue / Amber Gold / Obsidian), and three icons.
- **Six-section Native Preferences** (`hs.ui.window`): Manage action order and pins; interface language, size and density; the floating badge and excluded apps; custom actions and searches; and settings backups and update checks. Edit actions directly in the list; import and share action packs.
- **Menu Bar Quick Toggles**: Enable or disable individual actions from the PopMenu submenu, or hide the menu bar icon in Preferences.
- **Smart Selection Detection**: Detects mouse drags, double-click text selections and Shift-click. Press `⌥⇧P` to open the menu after a keyboard selection. When accessibility cannot read selected text, clipboard fallback can send `⌘C` and poll for copied text every 25 ms for up to 250 ms. Fallback is off by default for Figma, Sketch and Photoshop; PopMenu attempts to restore supported clipboard formats.
- **Context-Aware Smart Actions**: Automatically shows **Open Link** for URLs, **Send Email** for email addresses, and **Reveal in Finder** for local paths.
- **[Action Packs](examples/README.md#english)**: Import searches, text transforms and app actions without installing macOS shortcuts.
- **[macOS Shortcuts](examples/README.md#install-a-macos-shortcut)**: Add input shortcuts as individual actions with their own output, order, toggle and pin.

<p align="center">
  <img src="assets/preferences-en.png" alt="PopMenu Preferences — six-section sidebar and Actions &amp; Order" width="760" />
</p>

## Custom Searches and Pinned Actions

In the **Preferences** sidebar, open **Custom Actions & Search**. Under **Search**, choose **Manage → Add Search**. Enter the HTTPS template with `{text}` first, then optionally choose **Rename…**. For example:

| Name | URL template |
| --- | --- |
| GitHub Code | `https://github.com/search?q={text}&type=code` |
| Wikipedia | `https://en.wikipedia.org/wiki/{text}` |

Use HTTPS with a fixed domain and exactly one `{text}` in the path or a query parameter value. Credentials, `#` fragments, and `.` or `..` path segments are not allowed. Only when you run the action does PopMenu trim and encode the selection once: `C++ & JS` becomes `C%2B%2B%20%26%20JS`. Use trusted sites only. Queries may appear in browser history, and templates are stored in plain text in settings and backups. Do not include API keys or private tokens.

Each site starts enabled as a separate action. Google Search and its `S` shortcut stay unchanged. In **Actions & Order**, filter by name or domain, toggle individual actions, and clear the filter to reorder them. Scroll the single list with the mouse or trackpad. Drag a handle to the insertion line, hold near either edge to scroll, and release to move or press Esc to cancel. Use ↑/↓ to reorder without dragging. If gesture scrolling is unavailable, use the scroll buttons that appear below the list. Hover over a truncated action name to see its full name.

The six sidebar sections separate **Actions & Order**, **Interface & Language**, **Floating Badge**, **Custom Actions & Search**, **Excluded Apps**, and **Backup & Updates**. Configure badge colors, icons and preview in **Floating Badge**; change the interface language, text size, density and Chinese converter in **Interface & Language**.

In **Actions & Order**, each action appears once, under **Pinned Actions** or **Other Actions**. Other actions are not fixed at the top of the menu. Click **Pin** to add it to the end of the pinned section (up to 8), or **Unpin** to restore its original position. Drag or use ↑/↓ within a section. While filtering, you can still pin, unpin and toggle actions, but not reorder them. Disabled actions keep their slots; contextual actions still require a match. Pin each macOS shortcut separately. Without a selection, the usual paste menu is unchanged.

**Backup & Updates** exports custom actions and pins with your other settings. Import replaces all settings, so older backups without these fields clear searches and pins. Review the destination sites and back up your settings before importing.

## Compact Selection Menu

Choose **Compact** at the top of **Actions & Order**. **Full** is the default. Compact mode shows visible pins first, then matching smart actions. If no pins are visible, the first three available single actions in your normal order take their place. Other single actions move to **More Actions**; existing submenus stay at the top level.

This does not change your pins, normal order, interface density, quick toggles, or the paste menu without a selection. Open **More Actions** to use a shortcut for an item inside it.

## Available Actions

In **Actions & Order**, toggle or reorder each action; drag its handle or use the section’s arrow buttons.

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

- **Action pack**: Under **Preferences → Custom Actions & Search**, select either category, then choose **Action Packs → Import**. Review the receiving app and steps before clicking **Apply**. Both variants can coexist.
- **macOS shortcut**: Review and install the `.shortcut` in Shortcuts, then add it as a macOS Shortcut action in PopMenu. Choose **Ignore** for output because the translation app displays the result. See [setup and permissions](examples/README.md#install-a-macos-shortcut).

Only running an action sends your selection to the app, whose settings determine the translation service. Bob may request Automation access on first use.

## Custom actions: text transforms and macOS shortcuts

Open **Preferences → Custom Actions & Search** and choose **Actions → Manage → Add Action**. Select **Transform** or **Shortcut**, choose the operation or shortcut, then optionally click **Rename…**. Saved actions can be pinned and reordered in **Actions & Order** or toggled from the menu bar.

- **Text Transform**: Convert Chinese, change case, trim, normalize spaces within lines or remove PDF line breaks. **URL Encode** turns `香港 Travel` into `%E9%A6%99%E6%B8%AF%20Travel` for a URL parameter. **URL Decode** reverses it without opening a link.
- **macOS Shortcut**: Choose an input shortcut, check its ID for duplicate names, select the output and confirm. Editing scans again. Successful scans update system names by ID without changing aliases. Missing shortcuts cannot run; a failed scan keeps the last result. Only send selections to trusted shortcuts. Deleting the action does not delete the shortcut.
- **Output**: **Copy** preserves text spacing. **Preview** shows up to 240 characters or six lines; **Copy Full Text** copies it all. **Replace** requires a verifiable original field and selection. If the clipboard changed or safety is uncertain, PopMenu previews instead. Shortcuts also support **Ignore**. Disabling the action or starting another shortcut, transform or app action discards pending results, not the shortcut’s own side effects.
- **Upgrade**: Back up settings first. Existing shortcuts replace the old group in order, retaining its switch and their output modes (default **Copy**). The first valid entry inherits the group pin without displacing other pins.
- **Permission**: On first scan or run, allow Hammerspoon 2 to control **Shortcuts Events** in **System Settings → Privacy & Security → Automation**.

Click **Delete** beside an item, or use **Select** to export or delete several items. **Select All** covers every page of the current category only. Review the names and count before confirming. Deleting a PopMenu action removes its pin, not the shortcut in the Shortcuts app.

## Share and import actions

From **Actions** or **Search** in **Custom Actions & Search**, choose **Action Packs → Import** and select a `.popmenu.json` file. Review the destination app and steps before clicking **Apply**. Duplicates are skipped by default. To share one non-shortcut action, click **Share** beside it; use **Action Packs → Export** to select multiple actions. Packs exclude shortcuts, selection data, switches, order, pins and app exclusions. Review search templates for private parameters before sharing. Limits: 1–100 actions, 1 MiB of UTF-8 JSON. See [examples and authoring instructions](examples/README.md#create-an-app-action-pack).

In an import preview, select a row’s decision to skip, rename or explicitly update an existing custom action of the same type. Updates retain positions, pins and switches. The whole pack is validated before it is applied; a pack with a macOS shortcut is rejected in full.

To share a **macOS shortcut**, export the `.shortcut` file from the Shortcuts app and add it to PopMenu separately; shortcuts are not exported in action packs.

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
    ref: "v1.2.0",
    start: true,
});
```

### Updating

> `hs.spoons.use()` only downloads on first install and does **not** automatically update an installed Spoon.

- **From the Menu Bar or Preferences (Recommended)**: Click the PopMenu menu bar icon → **Check for Updates…**, or in Preferences open **Backup & Updates → Updates → Check for Updates…**. After a release finishes downloading, click **Reload Hammerspoon 2 Config**. The default **Manual** mode can be changed to **Auto** for a silent check at most once a day; an available release notifies you but is not installed automatically.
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
    ref: "v1.3.0",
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

- **Default Global Hotkey**: `⌥⇧P` (Option + Shift + P) opens the menu directly after keyboard text selection, or for Paste / Paste as Plain Text with no selection.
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
