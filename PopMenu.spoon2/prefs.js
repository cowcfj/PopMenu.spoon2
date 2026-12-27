// Preferences Window HTML generator for PopMenu (Hammerspoon 2 UIWebView)

function buildPreferencesHTML(initialPayload) {
    const safeJSON = JSON.stringify(initialPayload).replace(/<\/script>/gi, "<\\/script>");
    const rawFontSize = Math.round(Number(initialPayload && initialPayload.settings && initialPayload.settings.uiFontSize));
    const initialFontSize = Number.isFinite(rawFontSize) ? Math.min(18, Math.max(12, rawFontSize)) : 14;
    const initialLang = initialPayload && initialPayload.settings && initialPayload.settings.language === "zh-Hant"
        ? "zh-Hant"
        : "en";
    const initialTitle = initialLang === "zh-Hant" ? "PopMenu 偏好設定" : "PopMenu Preferences";
    return `<!DOCTYPE html>
<html lang="${initialLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${initialTitle}</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --card: #ffffff;
    --card-hover: #f0f0f5;
    --border: rgba(0, 0, 0, 0.09);
    --text: #1d1d1f;
    --muted: #6e6e73;
    --accent: #007aff;
    --accent-soft: rgba(0, 122, 255, 0.14);
    --switch-off: #d1d1d6;
    --switch-on: #34c759;
    --input-bg: #ffffff;
    --seg-bg: rgba(0, 0, 0, 0.06);
    --seg-active: #ffffff;
    --danger: #ff3b30;
    --ui-font-size: ${initialFontSize}px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e20;
      --card: #28282b;
      --card-hover: #323236;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f5f5f7;
      --muted: #98989d;
      --accent: #0a84ff;
      --accent-soft: rgba(10, 132, 255, 0.22);
      --switch-off: #48484a;
      --switch-on: #30d158;
      --input-bg: #1c1c1e;
      --seg-bg: rgba(255, 255, 255, 0.08);
      --seg-active: #3a3a3e;
      --danger: #ff453a;
    }
  }
  * { box-sizing: border-box; -webkit-user-select: none; user-select: none; }
  html, body {
    margin: 0; padding: 0; height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", sans-serif;
    font-size: var(--ui-font-size); color: var(--text); background: var(--bg);
    overflow: hidden;
  }
  .app { display: flex; flex-direction: column; height: 100%; }

  /* Header & Tabs */
  .header {
    padding: 12px 16px 10px;
    border-bottom: 1px solid var(--border);
    display: flex; flex-direction: column; gap: 10px;
    background: var(--bg);
  }
  .tabs {
    display: grid; grid-template-columns: 1fr 1fr;
    background: var(--seg-bg); border-radius: 8px; padding: 2px;
  }
  .tab-btn {
    border: none; background: transparent; color: var(--muted);
    font-size: var(--ui-font-size); font-weight: 500; padding: 6px 12px; border-radius: 6px;
    cursor: pointer; transition: all 0.15s ease;
  }
  .tab-btn.active {
    background: var(--seg-active); color: var(--text);
    box-shadow: 0 1px 3px rgba(0,0,0,0.16);
  }
  .search-wrap { position: relative; }
  .search-input {
    width: 100%; padding: 7px 10px 7px 30px;
    border-radius: 8px; border: 1px solid var(--border);
    background: var(--input-bg); color: var(--text);
    font-size: var(--ui-font-size); outline: none;
    -webkit-user-select: text; user-select: text;
  }
  .search-input:focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
  .search-icon {
    position: absolute; left: 9px; top: 50%; transform: translateY(-50%);
    color: var(--muted); font-size: var(--ui-font-size); pointer-events: none;
  }

  /* Scrollable Body */
  .content { flex: 1; overflow-y: auto; padding: 12px 16px 16px; }
  .pane { display: none; }
  .pane.active { display: block; }

  /* Action List */
  .action-list {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 10px; overflow: hidden;
  }
  .action-row {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 12px; border-bottom: 1px solid var(--border);
    transition: background 0.12s ease;
  }
  .action-row:last-child { border-bottom: none; }
  .action-row:hover { background: var(--card-hover); }
  .action-row.disabled-row .action-title { color: var(--muted); }
  .action-info { flex: 1; min-width: 0; }
  .action-title-line { display: flex; align-items: center; gap: 6px; }
  .action-title { font-weight: 500; font-size: var(--ui-font-size); }
  .badge-tag {
    font-size: calc(var(--ui-font-size) * 0.77); padding: 1px 5px; border-radius: 4px;
    background: var(--seg-bg); color: var(--muted); font-weight: 500;
  }
  .action-desc { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .order-btns { display: flex; gap: 3px; }
  .icon-btn {
    min-width: 1.9em; height: 1.8em; border-radius: 5px; border: 1px solid var(--border);
    background: transparent; color: var(--muted); cursor: pointer;
    display: flex; align-items: center; justify-content: center; font-size: calc(var(--ui-font-size) * 0.85);
  }
  .icon-btn:hover:not(:disabled) { background: var(--seg-bg); color: var(--text); }
  .icon-btn:disabled { opacity: 0.25; cursor: default; }

  /* Toggle Switch */
  .switch { position: relative; width: 36px; height: 21px; flex-shrink: 0; }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute; inset: 0; border-radius: 21px;
    background: var(--switch-off); cursor: pointer; transition: background 0.18s ease;
  }
  .slider:before {
    content: ""; position: absolute; width: 17px; height: 17px;
    left: 2px; top: 2px; border-radius: 50%; background: #ffffff;
    box-shadow: 0 1px 2px rgba(0,0,0,0.28); transition: transform 0.18s ease;
  }
  .switch input:checked + .slider { background: var(--switch-on); }
  .switch input:checked + .slider:before { transform: translateX(15px); }

  /* General Settings Cards */
  .section-title {
    font-size: calc(var(--ui-font-size) * 0.85); font-weight: 600; color: var(--muted);
    text-transform: uppercase; letter-spacing: 0.04em;
    margin: 14px 4px 6px;
  }
  .section-title:first-child { margin-top: 2px; }
  .card {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 10px; overflow: hidden;
  }
  .setting-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--border);
  }
  .setting-row:last-child { border-bottom: none; }
  .setting-label { font-weight: 500; }
  .setting-sub { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); margin-top: 2px; }

  /* Swatches & Pill Choices */
  .choice-group { display: flex; gap: 6px; flex-wrap: wrap; }
  .choice-pill {
    border: 1px solid var(--border); background: transparent; color: var(--text);
    padding: 5px 10px; border-radius: 7px; font-size: calc(var(--ui-font-size) * 0.92); cursor: pointer;
    display: flex; align-items: center; gap: 6px; transition: all 0.15s ease;
  }
  .choice-pill.active {
    border-color: var(--accent); background: var(--accent-soft); color: var(--accent); font-weight: 600;
  }
  .swatch { width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,0.85); box-shadow: 0 0 0 1px rgba(0,0,0,0.25); }
  .swatch-blue { background: linear-gradient(135deg, #2b95ff, #0066e6); }
  .swatch-amber { background: linear-gradient(135deg, #ffaa2b, #e86f00); }
  .swatch-noir { background: #18181c; }

  .range-wrap { display: flex; align-items: center; gap: 8px; }
  .range-wrap input[type="range"] { width: 110px; accent-color: var(--accent); }
  .range-val { min-width: 3.6em; text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); font-size: calc(var(--ui-font-size) * 0.92); }

  .text-input {
    padding: 5px 8px; border-radius: 6px; border: 1px solid var(--border);
    background: var(--input-bg); color: var(--text); font-size: calc(var(--ui-font-size) * 0.92); outline: none;
    -webkit-user-select: text; user-select: text;
  }
  .text-input:focus { border-color: var(--accent); }

  .excluded-list { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px; }
  #runningAppsDialog {
    width: min(460px, calc(100vw - 32px)); max-height: min(80vh, 520px); padding: 0;
    border: 1px solid var(--border); border-radius: 12px; color: var(--text); background: var(--card);
  }
  #runningAppsDialog::backdrop { background: rgba(0, 0, 0, 0.42); }
  .app-picker-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px; border-bottom: 1px solid var(--border); }
  .app-picker-search { padding: 12px 16px 0; }
  .app-picker-search .text-input { width: 100%; margin-top: 5px; }
  .app-picker-list { max-height: 340px; overflow-y: auto; padding: 8px; }
  .app-picker-row {
    display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px;
    border: 0; border-radius: 8px; color: var(--text); background: transparent; text-align: left; cursor: pointer;
  }
  .app-picker-row:hover:not(:disabled) { background: var(--card-hover); }
  .app-picker-row:focus-visible, .app-picker-close:focus-visible, #chooseRunningAppsBtn:focus-visible {
    outline: 2px solid var(--accent); outline-offset: 2px;
  }
  .app-picker-search .text-input:focus { box-shadow: 0 0 0 2px var(--accent-soft); }
  .app-picker-row:disabled { color: var(--muted); cursor: default; }
  .app-picker-icon, .app-picker-fallback { width: 32px; height: 32px; flex: 0 0 32px; object-fit: contain; }
  .app-picker-fallback { display: grid; place-items: center; border-radius: 7px; background: var(--seg-bg); font-size: 19px; }
  .app-picker-details { display: flex; flex: 1; flex-direction: column; min-width: 0; gap: 2px; }
  .app-picker-name, .app-picker-bundle { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .app-picker-bundle, .app-picker-added { color: var(--muted); font-size: calc(var(--ui-font-size) * 0.82); }
  .app-picker-added { flex: 0 0 auto; }
  .app-picker-close { min-width: 44px; min-height: 44px; }
  .chip {
    display: inline-flex; align-items: center; gap: 5px;
    background: var(--seg-bg); padding: 3px 8px; border-radius: 6px; font-size: calc(var(--ui-font-size) * 0.85);
  }
  .chip button {
    border: none; background: transparent; color: var(--muted);
    cursor: pointer; padding: 0; font-size: var(--ui-font-size); line-height: 1;
  }
  .chip button:hover { color: var(--danger); }

  /* Footer */
  .footer {
    padding: 10px 16px; border-top: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between;
    background: var(--bg);
  }
  .footer-status { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); }
  .footer-btns { display: flex; gap: 8px; }
  .btn {
    border: 1px solid var(--border); background: var(--card); color: var(--text);
    padding: 5px 11px; border-radius: 7px; font-size: calc(var(--ui-font-size) * 0.92); font-weight: 500; cursor: pointer;
  }
  .btn:hover { background: var(--card-hover); }
  .btn:disabled { opacity: 0.55; cursor: wait; }
  .btn-primary { background: var(--accent); border-color: transparent; color: #fff; }
  .btn-primary:hover { filter: brightness(1.08); background: var(--accent); }
  .btn-danger { background: var(--danger); border-color: transparent; color: #fff; }
  .btn-danger:hover { filter: brightness(1.08); background: var(--danger); }
  .empty { text-align: center; padding: 28px 12px; color: var(--muted); }
</style>
</head>
<body>
<div class="app">
  <div class="header">
    <div class="tabs">
      <button class="tab-btn active" data-tab="actions" data-i18n="tabActions">Actions &amp; Order</button>
      <button class="tab-btn" data-tab="general" data-i18n="tabGeneral">Appearance &amp; General</button>
    </div>
    <div class="search-wrap" id="searchWrap">
      <span class="search-icon">🔍</span>
      <input class="search-input" id="searchInput" type="search" data-i18n-placeholder="searchPlaceholder" placeholder="Search action name or description…" />
    </div>
  </div>

  <div class="content">
    <!-- Tab 1: Actions -->
    <div class="pane active" id="pane-actions">
      <div class="action-list" id="actionList"></div>
    </div>

    <!-- Tab 2: General -->
    <div class="pane" id="pane-general">
      <div class="section-title" data-i18n="secWindow">Window &amp; Language</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="languageLabel">Interface Language</div>
            <div class="setting-sub" data-i18n="languageSub">Applies to menus, notifications, and Preferences window</div>
          </div>
          <div class="choice-group" id="langChoices">
            <button class="choice-pill" data-lang="en">English</button>
            <button class="choice-pill" data-lang="zh-Hant">繁體中文</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="uiFontSizeLabel">Interface Text Size</div>
            <div class="setting-sub" data-i18n="uiFontSizeSub">Adjusts Preferences window font size (12–18 px); native popup menu follows system settings</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optUiFontSize" min="12" max="18" step="1" />
            <span class="range-val" id="optUiFontSizeVal"></span>
          </div>
        </div>
      </div>

      <div class="section-title" data-i18n="secBadge">Floating Badge</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="badgeThemeLabel">Badge Theme</div>
            <div class="setting-sub" data-i18n="badgeThemeSub">Dual-contrast rim stays visible over both light and dark text</div>
          </div>
          <div class="choice-group" id="themeChoices">
            <button class="choice-pill" data-theme="blue"><span class="swatch swatch-blue"></span><span data-i18n="themeBlue">Blue</span></button>
            <button class="choice-pill" data-theme="amber"><span class="swatch swatch-amber"></span><span data-i18n="themeAmber">Amber</span></button>
            <button class="choice-pill" data-theme="noir"><span class="swatch swatch-noir"></span><span data-i18n="themeNoir">Noir</span></button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="badgeIconLabel">Badge Icon</div>
            <div class="setting-sub" data-i18n="badgeIconSub">Replaces the hard-to-spot ellipsis icon</div>
          </div>
          <div class="choice-group" id="iconChoices">
            <button class="choice-pill" data-icon="menu" data-i18n="iconMenu">≡ Menu</button>
            <button class="choice-pill" data-icon="sparkle" data-i18n="iconSparkle">✦ Sparkle</button>
            <button class="choice-pill" data-icon="bolt" data-i18n="iconBolt">⚡ Bolt</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="showMenuBarLabel">Show Menu Bar Icon</div>
            <div class="setting-sub" data-i18n="showMenuBarSub">When hidden, you can still open Preferences from the bottom of the popup menu</div>
          </div>
          <label class="switch"><input type="checkbox" id="optShowMenuBarIcon" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="previewLabel">Preview Floating Badge</div>
            <div class="setting-sub" data-i18n="previewSub">Briefly shows the current badge style near your cursor</div>
          </div>
          <button class="btn btn-primary" id="previewBadgeBtn" data-i18n="previewBtn">Preview</button>
        </div>
      </div>

      <div class="section-title" data-i18n="secBehavior">Trigger &amp; Behavior</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="enabledLabel">Enable Auto Floating Badge</div>
            <div class="setting-sub" data-i18n="enabledSub">When paused, you can still open the menu with ⌥⇧P</div>
          </div>
          <label class="switch"><input type="checkbox" id="optEnabled" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="fallbackLabel">Clipboard Fallback</div>
            <div class="setting-sub" data-i18n="fallbackSub">For browsers / Electron apps without Accessibility selection (restores clipboard afterward)</div>
          </div>
          <label class="switch"><input type="checkbox" id="optFallback" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="hoverDelayLabel">Hover Open Delay</div>
            <div class="setting-sub" data-i18n="hoverDelaySub">How long to hover on the badge before opening the native menu</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optHoverDelay" min="0.02" max="0.30" step="0.01" />
            <span class="range-val" id="optHoverDelayVal"></span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="autoHideLabel">Auto-Hide Timeout</div>
            <div class="setting-sub" data-i18n="autoHideSub">Seconds before the badge hides when not hovered</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optAutoHide" min="2.0" max="10.0" step="0.5" />
            <span class="range-val" id="optAutoHideVal"></span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="zhEngineLabel">Chinese Converter Engine</div>
            <div class="setting-sub" id="zhEngineStatus"></div>
          </div>
          <div class="choice-group" id="zhEngineChoices">
            <button class="choice-pill" data-engine="auto" data-i18n="zhAuto">Auto</button>
            <button class="choice-pill" data-engine="opencc">OpenCC</button>
            <button class="choice-pill" data-engine="macos" data-i18n="zhMacOS">macOS Native</button>
          </div>
        </div>
      </div>

      <div class="section-title" data-i18n="secShortcuts">macOS Shortcuts (Auto-Scan)</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="shortcutsLabel">Shortcuts Accepting Input</div>
            <div class="setting-sub" id="shortcutsStatus"></div>
          </div>
          <button class="btn" id="rescanShortcutsBtn" data-i18n="rescanBtn">Rescan</button>
        </div>
        <div id="shortcutsList"></div>
      </div>

      <div class="section-title" data-i18n="secExcluded">Apps excluded from the automatic badge</div>
      <div class="setting-sub" data-i18n="excludedSub" style="margin: -4px 0 10px 2px;"></div>
      <div class="card">
        <div class="excluded-list" id="excludedList"></div>
        <div class="setting-row" style="border-top: 1px solid var(--border);">
          <button class="btn" id="chooseRunningAppsBtn" type="button" data-i18n="chooseRunningAppsBtn">Choose a running app…</button>
        </div>
        <div class="setting-row">
          <input class="text-input" id="newExcludedInput" type="text" data-i18n-placeholder="excludedPlaceholder" placeholder="Enter Bundle ID, e.g. com.apple.Terminal" style="flex:1;" />
          <button class="btn" id="addExcludedBtn" data-i18n="addBtn">Add</button>
        </div>
      </div>
      <dialog id="runningAppsDialog" aria-labelledby="runningAppsTitle">
        <div class="app-picker-header">
          <div>
            <div class="setting-label" id="runningAppsTitle" data-i18n="runningAppsTitle">Choose an app</div>
            <div class="setting-sub" data-i18n="runningAppsSub"></div>
          </div>
          <button class="btn app-picker-close" id="closeRunningAppsDialogBtn" type="button" data-i18n="runningAppsClose">Close</button>
        </div>
        <div class="app-picker-search">
          <label class="setting-label" for="runningAppsSearchInput" data-i18n="runningAppsSearchLabel">Search apps</label>
          <input class="text-input" id="runningAppsSearchInput" type="search" data-i18n-placeholder="runningAppsSearchPlaceholder" placeholder="Search by app name or Bundle ID" />
        </div>
        <div class="app-picker-list" id="runningAppsList" role="group" aria-labelledby="runningAppsTitle"></div>
        <div class="empty" id="runningAppsEmpty" role="status" hidden></div>
      </dialog>

      <div class="section-title" data-i18n="secBackup">Backup</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="backupLabel">Export / Import Settings</div>
            <div class="setting-sub" data-i18n="backupSub">Save as a JSON file or restore from disk with compatible merging</div>
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button class="btn" id="exportSettingsBtn" data-i18n="exportBtn">Export File…</button>
            <button class="btn" id="importSettingsBtn" data-i18n="importBtn">Import File…</button>
          </div>
        </div>
      </div>

      <div class="section-title" data-i18n="secUpdate">Updates</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="updateModeLabel">Update Check Mode</div>
            <div class="setting-sub" data-i18n="updateModeSub">Auto mode checks silently at most once a day and only notifies you</div>
          </div>
          <div class="choice-group" id="updateModeChoices">
            <button class="choice-pill" data-mode="manual" data-i18n="updateManual">Manual</button>
            <button class="choice-pill" data-mode="auto" data-i18n="updateAuto">Auto</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label" data-i18n="checkUpdateLabel">Check for Updates</div>
            <div class="setting-sub" id="currentVersionLabel"></div>
          </div>
          <button class="btn" id="checkUpdateBtn" data-i18n="checkUpdateBtn">Check…</button>
        </div>
      </div>
    </div>
  </div>

  <div class="footer">
    <div class="footer-status" id="footerStatus"></div>
    <div class="footer-btns">
      <button class="btn" id="enableAllBtn" data-i18n="enableAllBtn">Enable All</button>
      <button class="btn" id="resetBtn" data-i18n="resetBtn">Reset Defaults</button>
    </div>
  </div>
</div>

<script>
  const INITIAL = ${safeJSON};
  const I18N = {
    en: {
      pageTitle: "PopMenu Preferences",
      tabActions: "Actions & Order",
      tabGeneral: "Appearance & General",
      searchPlaceholder: "Search action name or description…",
      secWindow: "Window & Language",
      languageLabel: "Interface Language",
      languageSub: "Applies to menus, notifications, and Preferences window",
      uiFontSizeLabel: "Interface Text Size",
      uiFontSizeSub: "Adjusts Preferences window font size (12–18 px); native popup menu follows system settings",
      secBadge: "Floating Badge",
      badgeThemeLabel: "Badge Theme",
      badgeThemeSub: "Dual-contrast rim stays visible over both light and dark text",
      themeBlue: "Blue",
      themeAmber: "Amber",
      themeNoir: "Noir",
      badgeIconLabel: "Badge Icon",
      badgeIconSub: "Replaces the hard-to-spot ellipsis icon",
      iconMenu: "≡ Menu",
      iconSparkle: "✦ Sparkle",
      iconBolt: "⚡ Bolt",
      showMenuBarLabel: "Show Menu Bar Icon",
      showMenuBarSub: "When hidden, you can still open Preferences from the bottom of the popup menu",
      previewLabel: "Preview Floating Badge",
      previewSub: "Briefly shows the current badge style near your cursor",
      previewBtn: "Preview",
      secBehavior: "Trigger & Behavior",
      enabledLabel: "Enable Auto Floating Badge",
      enabledSub: "When paused, you can still open the menu with ⌥⇧P",
      fallbackLabel: "Clipboard Fallback",
      fallbackSub: "For browsers / Electron apps without Accessibility selection (restores clipboard afterward)",
      hoverDelayLabel: "Hover Open Delay",
      hoverDelaySub: "How long to hover on the badge before opening the native menu",
      autoHideLabel: "Auto-Hide Timeout",
      autoHideSub: "Seconds before the badge hides when not hovered",
      autoHideUnit: "s",
      zhEngineLabel: "Chinese Converter Engine",
      zhAuto: "Auto",
      zhMacOS: "macOS Native",
      zhDetected: "OpenCC detected: ",
      zhNotDetected: "OpenCC not detected (Auto uses macOS Native)",
      secShortcuts: "macOS Shortcuts (Auto-Scan)",
      shortcutsLabel: "Shortcuts Accepting Input",
      shortcutsHint: "Only shortcuts that accept input are listed. Selected items appear in the macOS Shortcuts submenu.",
      shortcutsLoading: "Scanning local Shortcuts that accept input…",
      shortcutsEmpty: "No input-accepting shortcuts found (click Rescan to try again)",
      shortcutsError: "Unable to scan Shortcuts. Please try again later.",
      shortcutsFound: (total, active) => \`Found \${total} input shortcut(s), \${active} enabled (text output is copied automatically)\`,
      rescanBtn: "Rescan",
      secExcluded: "Apps excluded from the automatic badge",
      excludedSub: "These apps will not show the badge automatically. You can still use the hotkey; clipboard fallback follows the global setting.",
      excludedPlaceholder: "Enter Bundle ID, e.g. com.apple.Terminal",
      chooseRunningAppsBtn: "Choose a running app…",
      runningAppsTitle: "Choose an app",
      runningAppsSub: "Select an app to stop showing its badge automatically.",
      runningAppsSearchLabel: "Search apps",
      runningAppsSearchPlaceholder: "Search by app name or Bundle ID",
      runningAppsEmpty: "No matching running apps.",
      runningAppsUnavailable: "Could not load running apps.",
      runningAppsAlreadyAdded: "Already excluded",
      runningAppsClose: "Close",
      addBtn: "Add",
      removeTitle: "Remove",
      secBackup: "Backup",
      backupLabel: "Export / Import Settings",
      backupSub: "Save as a JSON file or restore from disk with compatible merging",
      exportBtn: "Export File…",
      importBtn: "Import File…",
      secUpdate: "Updates",
      updateModeLabel: "Update Check Mode",
      updateModeSub: "Auto mode checks silently at most once a day and only notifies you",
      updateManual: "Manual",
      updateAuto: "Auto",
      checkUpdateLabel: "Check for Updates",
      currentVersion: (v) => \`Current version v\${v}\`,
      currentVersionFallback: "Check GitHub for the latest release",
      checkUpdateBtn: "Check…",
      enableAllBtn: "Enable All",
      resetBtn: "Reset Defaults",
      resetConfirmBtn: "Confirm Reset?",
      resetConfirmStatus: 'Click "Confirm Reset?" again to restore defaults',
      resetDoneStatus: "Reset to defaults",
      footerCount: (active, total) => \`\${active} / \${total} actions enabled (auto-saved)\`,
      emptyActions: "No matching actions",
      smartTag: "Auto",
      moveUpTitle: "Move up",
      moveDownTitle: "Move down",
      statusEnabledAction: "Enabled: ",
      statusDisabledAction: "Disabled: ",
      statusEnabledShortcut: "Enabled shortcut: ",
      statusDisabledShortcut: "Disabled shortcut: ",
      statusTheme: "Badge theme updated",
      statusIcon: "Badge icon updated",
      statusLanguage: "Language updated",
      statusZhEngine: "Converter engine: ",
      statusUpdateAuto: "Auto update check enabled (notify only)",
      statusUpdateManual: "Switched to manual update check",
      statusCheckingUpdate: "Checking for updates…",
      statusBadgeEnabled: "Auto floating badge enabled",
      statusBadgePaused: "Auto floating badge paused",
      statusFallback: "Clipboard fallback setting updated",
      statusMenuBarShown: "Menu bar icon shown",
      statusMenuBarHidden: "Menu bar icon hidden",
      statusAddedExcluded: "Added to excluded apps",
      statusExcludedExists: "App is already excluded",
      statusExcludedProtected: "This system app cannot be added",
      statusOpeningSave: "Opening save dialog…",
      statusExported: "Exported: ",
      statusExportFailed: "Export failed",
      statusOpeningOpen: "Opening file picker…",
      statusImported: "Imported: ",
      statusImportFailed: "Import failed",
      statusEnabledAll: "All actions enabled",
      settingsFileFallback: "settings file",
    },
    "zh-Hant": {
      pageTitle: "PopMenu 偏好設定",
      tabActions: "動作開關與排序",
      tabGeneral: "外觀與一般設定",
      searchPlaceholder: "搜尋動作名稱或說明…",
      secWindow: "語言與視窗外觀",
      languageLabel: "介面語言",
      languageSub: "套用於選單、通知與偏好設定視窗",
      uiFontSizeLabel: "介面文字大小",
      uiFontSizeSub: "調整偏好設定視窗字體大小（12–18 px）；劃詞原生選單跟隨系統設定",
      secBadge: "浮動按鈕外觀",
      badgeThemeLabel: "按鈕配色",
      badgeThemeSub: "雙層對比外框，白底／深色文字上方都清楚",
      themeBlue: "活力藍",
      themeAmber: "琥珀金",
      themeNoir: "墨黑框",
      badgeIconLabel: "按鈕圖示",
      badgeIconSub: "取代原本不易辨識的省略號",
      iconMenu: "≡ 選單",
      iconSparkle: "✦ 星芒",
      iconBolt: "⚡ 閃電",
      showMenuBarLabel: "在選單列顯示圖示",
      showMenuBarSub: "關閉後仍可從劃詞選單最底部的「偏好設定…」回來開啟",
      previewLabel: "即時預覽浮動按鈕",
      previewSub: "在游標旁短暫顯示目前樣式",
      previewBtn: "預覽按鈕",
      secBehavior: "觸發與行為",
      enabledLabel: "啟用劃詞自動浮動按鈕",
      enabledSub: "關閉時仍可用快捷鍵 ⌥⇧P 開啟選單",
      fallbackLabel: "剪貼簿備援讀取",
      fallbackSub: "適用未提供輔助選字資訊的瀏覽器／Electron App（讀取後自動還原剪貼簿）",
      hoverDelayLabel: "懸停展開延遲",
      hoverDelaySub: "游標停在按鈕上多久後展開原生選單",
      autoHideLabel: "自動隱藏時間",
      autoHideSub: "未移到按鈕上時幾秒後自動收起",
      autoHideUnit: " 秒",
      zhEngineLabel: "簡繁轉換引擎",
      zhAuto: "自動",
      zhMacOS: "macOS 原生",
      zhDetected: "已偵測到 OpenCC：",
      zhNotDetected: "未偵測到 OpenCC（自動模式將使用 macOS 原生）",
      secShortcuts: "macOS 捷徑（自動掃描）",
      shortcutsLabel: "支援輸入的捷徑",
      shortcutsHint: "僅列出可接收輸入的捷徑，勾選後收進「macOS 捷徑」子選單；有回傳文字時會自動複製並提示",
      shortcutsLoading: "正在掃描本機支援輸入的捷徑…",
      shortcutsEmpty: "找不到可接收輸入的捷徑（可點「重新掃描」再試一次）",
      shortcutsError: "無法掃描捷徑，請稍後再試",
      shortcutsFound: (total, active) => \`已找到 \${total} 個支援輸入的捷徑，已啟用 \${active} 個（有回傳文字時自動複製並提示）\`,
      rescanBtn: "重新掃描",
      secExcluded: "自動小按鈕排除 APP",
      excludedSub: "這些 App 不會因選字自動顯示小按鈕，但仍可使用快捷鍵開啟選單。剪貼簿備援依全域設定。",
      excludedPlaceholder: "輸入 Bundle ID，例如 com.apple.Terminal",
      chooseRunningAppsBtn: "選擇正在執行的 App…",
      runningAppsTitle: "選擇 App",
      runningAppsSub: "選取 App 後，該 App 不會再自動顯示小按鈕。",
      runningAppsSearchLabel: "搜尋 App",
      runningAppsSearchPlaceholder: "依 App 名稱或 Bundle ID 搜尋",
      runningAppsEmpty: "找不到符合的執行中 App。",
      runningAppsUnavailable: "無法載入執行中的 App。",
      runningAppsAlreadyAdded: "已排除",
      runningAppsClose: "關閉",
      addBtn: "加入",
      removeTitle: "移除",
      secBackup: "設定備份",
      backupLabel: "匯出／匯入設定檔",
      backupSub: "儲存為 JSON 檔案，或從本機設定檔還原（會保留相容合併）",
      exportBtn: "匯出檔案…",
      importBtn: "匯入檔案…",
      secUpdate: "更新",
      updateModeLabel: "檢查更新方式",
      updateModeSub: "自動模式每日最多靜默檢查一次，有新版僅通知、不自動覆蓋檔案",
      updateManual: "手動檢查",
      updateAuto: "自動檢查",
      checkUpdateLabel: "立即檢查更新",
      currentVersion: (v) => \`目前版本 v\${v}\`,
      currentVersionFallback: "檢查 GitHub 是否有最新版本",
      checkUpdateBtn: "檢查更新…",
      enableAllBtn: "全部開啟",
      resetBtn: "重設預設",
      resetConfirmBtn: "確定重設？",
      resetConfirmStatus: "再點一次「確定重設？」才會還原預設值",
      resetDoneStatus: "已重設為預設設定",
      footerCount: (active, total) => \`已啟用 \${active} / \${total} 項動作（即時儲存）\`,
      emptyActions: "找不到符合的動作",
      smartTag: "情境自動",
      moveUpTitle: "上移",
      moveDownTitle: "下移",
      statusEnabledAction: "已開啟：",
      statusDisabledAction: "已停用：",
      statusEnabledShortcut: "已啟用捷徑：",
      statusDisabledShortcut: "已停用捷徑：",
      statusTheme: "已切換按鈕配色",
      statusIcon: "已切換按鈕圖示",
      statusLanguage: "已切換介面語言",
      statusZhEngine: "已切換簡繁轉換引擎：",
      statusUpdateAuto: "已切換為自動檢查更新（僅通知）",
      statusUpdateManual: "已切換為手動檢查更新",
      statusCheckingUpdate: "已開始檢查更新…",
      statusBadgeEnabled: "已啟用自動浮動按鈕",
      statusBadgePaused: "已暫停自動浮動按鈕",
      statusFallback: "已更新剪貼簿備援設定",
      statusMenuBarShown: "已顯示選單列圖示",
      statusMenuBarHidden: "已隱藏選單列圖示",
      statusAddedExcluded: "已加入排除清單",
      statusExcludedExists: "此 App 已在排除清單中",
      statusExcludedProtected: "系統 App 無法加入此清單",
      statusOpeningSave: "正在開啟儲存對話框…",
      statusExported: "已匯出：",
      statusExportFailed: "匯出失敗",
      statusOpeningOpen: "正在開啟選檔對話框…",
      statusImported: "已匯入：",
      statusImportFailed: "匯入失敗",
      statusEnabledAll: "已開啟全部動作",
      settingsFileFallback: "設定檔",
    },
  };

  let defsById = {};
  INITIAL.actionDefs.forEach(d => { defsById[d.id] = d; });
  let settings = INITIAL.settings;
  let searchQuery = "";
  let runningApps = [];
  let runningAppIconObserver = null;
  const runningAppIconCache = new Map();
  const runningAppIconRequests = new Map();
  let runningAppIconQueue = Promise.resolve();
  let scannedShortcuts = null;
  let shortcutsError = "";
  let shortcutsLoading = false;
  let resetArmed = false;
  let resetArmTimer = null;

  function getLang() {
    return settings && settings.language === "zh-Hant" ? "zh-Hant" : "en";
  }

  function tr(key) {
    const lang = getLang();
    const table = I18N[lang] || I18N.en;
    return table[key] !== undefined ? table[key] : I18N.en[key];
  }

  function getActionLabel(d) {
    return getLang() === "zh-Hant" ? (d.labelZh || d.label) : d.label;
  }

  function getActionDesc(d) {
    return getLang() === "zh-Hant" ? (d.descZh || d.desc || "") : (d.desc || "");
  }

  function applyLanguage() {
    const lang = getLang();
    document.documentElement.lang = lang;
    document.title = tr("pageTitle");
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const val = tr(el.dataset.i18n);
      if (typeof val === "string") el.textContent = val;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const val = tr(el.dataset.i18nPlaceholder);
      if (typeof val === "string") el.placeholder = val;
    });
    const resetEl = document.getElementById("resetBtn");
    if (resetEl) {
      resetEl.textContent = resetArmed ? tr("resetConfirmBtn") : tr("resetBtn");
    }
  }

  async function send(type, payload) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.popmenu) {
        const reply = await window.webkit.messageHandlers.popmenu.postMessage({ type, payload });
        if (reply && reply.settings) {
          settings = reply.settings;
        }
        return reply;
      }
    } catch (e) {
      console.error(e);
    }
    return null;
  }

  function flashStatus(msg) {
    const el = document.getElementById("footerStatus");
    el.textContent = msg;
    clearTimeout(window.__statusTimer);
    window.__statusTimer = setTimeout(() => updateFooterCount(), 1800);
  }

  function updateFooterCount() {
    const total = settings.actionOrder.length;
    const active = settings.actionOrder.filter(id => settings.actionEnabled[id] !== false).length;
    document.getElementById("footerStatus").textContent = tr("footerCount")(active, total);
  }

  function renderActions() {
    const list = document.getElementById("actionList");
    const q = searchQuery.trim().toLowerCase();
    const order = settings.actionOrder.filter(id => defsById[id]);
    const filtered = order.filter(id => {
      if (!q) return true;
      const d = defsById[id];
      return (
        d.label.toLowerCase().includes(q) ||
        (d.labelZh && d.labelZh.toLowerCase().includes(q)) ||
        (d.desc && d.desc.toLowerCase().includes(q)) ||
        (d.descZh && d.descZh.toLowerCase().includes(q)) ||
        d.id.toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      list.innerHTML = \`<div class="empty">\${tr("emptyActions")}</div>\`;
      updateFooterCount();
      return;
    }

    list.innerHTML = "";
    filtered.forEach((id) => {
      const d = defsById[id];
      const label = getActionLabel(d);
      const desc = getActionDesc(d);
      const idxInOrder = order.indexOf(id);
      const isOn = settings.actionEnabled[id] !== false;

      const row = document.createElement("div");
      row.className = "action-row" + (isOn ? "" : " disabled-row");

      const tagHTML = d.smart
        ? \`<span class="badge-tag">\${tr("smartTag")}</span>\`
        : (d.shortcut ? \`<span class="badge-tag">\${d.shortcut}</span>\` : "");

      row.innerHTML = \`
        <div class="order-btns">
          <button class="icon-btn move-up" title="\${tr("moveUpTitle")}" \${idxInOrder === 0 || q ? "disabled" : ""}>↑</button>
          <button class="icon-btn move-down" title="\${tr("moveDownTitle")}" \${idxInOrder === order.length - 1 || q ? "disabled" : ""}>↓</button>
        </div>
        <div class="action-info">
          <div class="action-title-line">
            <span class="action-title">\${label}</span>
            \${tagHTML}
          </div>
          <div class="action-desc">\${desc}</div>
        </div>
        <label class="switch">
          <input type="checkbox" \${isOn ? "checked" : ""} />
          <span class="slider"></span>
        </label>
      \`;

      const checkbox = row.querySelector('input[type="checkbox"]');
      checkbox.addEventListener("change", async () => {
        await send("toggleAction", { id, enabled: checkbox.checked });
        renderActions();
        flashStatus((checkbox.checked ? tr("statusEnabledAction") : tr("statusDisabledAction")) + label);
      });

      row.querySelector(".move-up").addEventListener("click", async () => {
        await send("moveAction", { id, delta: -1 });
        renderActions();
      });
      row.querySelector(".move-down").addEventListener("click", async () => {
        await send("moveAction", { id, delta: 1 });
        renderActions();
      });

      list.appendChild(row);
    });
    updateFooterCount();
  }

  function applyUiFontSize(value) {
    const raw = Math.round(Number(value));
    const size = Number.isFinite(raw) ? Math.min(18, Math.max(12, raw)) : 14;
    document.documentElement.style.setProperty("--ui-font-size", size + "px");
    const slider = document.getElementById("optUiFontSize");
    const valEl = document.getElementById("optUiFontSizeVal");
    if (slider) slider.value = String(size);
    if (valEl) valEl.textContent = size + " px";
    return size;
  }

  function renderGeneral() {
    applyUiFontSize(settings.uiFontSize);
    const currentLang = getLang();
    document.querySelectorAll("#langChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.lang === currentLang);
    });
    document.querySelectorAll("#themeChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.theme === settings.badgeTheme);
    });
    document.querySelectorAll("#iconChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.icon === settings.badgeIcon);
    });
    const zhEngine = settings.zhConverterEngine || "auto";
    document.querySelectorAll("#zhEngineChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.engine === zhEngine);
    });
    const zhStatus = document.getElementById("zhEngineStatus");
    if (zhStatus) {
      zhStatus.textContent = INITIAL.openccPath
        ? tr("zhDetected") + INITIAL.openccPath
        : tr("zhNotDetected");
    }

    const updateMode = settings.updateCheckMode === "auto" ? "auto" : "manual";
    document.querySelectorAll("#updateModeChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.mode === updateMode);
    });
    const versionEl = document.getElementById("currentVersionLabel");
    if (versionEl) {
      versionEl.textContent = INITIAL.currentVersion
        ? tr("currentVersion")(INITIAL.currentVersion)
        : tr("currentVersionFallback");
    }

    document.getElementById("optEnabled").checked = !!settings.enabled;
    document.getElementById("optFallback").checked = !!settings.useClipboardFallback;
    document.getElementById("optShowMenuBarIcon").checked = settings.showMenuBarIcon !== false;

    const hd = Number(settings.hoverOpenDelay || 0.07);
    document.getElementById("optHoverDelay").value = hd.toFixed(2);
    document.getElementById("optHoverDelayVal").textContent = Math.round(hd * 1000) + " ms";

    const ah = Number(settings.badgeAutoHideSeconds || 4.5);
    document.getElementById("optAutoHide").value = ah.toFixed(1);
    document.getElementById("optAutoHideVal").textContent = ah.toFixed(1) + tr("autoHideUnit");

    const exWrap = document.getElementById("excludedList");
    exWrap.innerHTML = "";
    (settings.autoBadgeExcludedApps || []).forEach(bid => {
      const chip = document.createElement("span");
      chip.className = "chip";
      const label = document.createElement("span");
      label.textContent = bid;
      chip.appendChild(label);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.title = tr("removeTitle");
      remove.textContent = "×";
      remove.addEventListener("click", async () => {
        const next = settings.autoBadgeExcludedApps.filter(x => x !== bid);
        await send("updateSetting", { key: "autoBadgeExcludedApps", value: next });
        renderGeneral();
      });
      chip.appendChild(remove);
      exWrap.appendChild(chip);
    });
  }

  function loadRunningAppIcon(target, bundleID) {
    const showIcon = (dataURL) => {
      if (!dataURL || !target.isConnected) return;
      const icon = document.createElement("img");
      icon.className = "app-picker-icon";
      icon.alt = "";
      icon.src = dataURL;
      target.replaceWith(icon);
    };
    if (runningAppIconCache.has(bundleID)) {
      showIcon(runningAppIconCache.get(bundleID));
      return;
    }

    let request = runningAppIconRequests.get(bundleID);
    if (!request) {
      request = runningAppIconQueue.then(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!document.getElementById("runningAppsDialog").open) return null;
        const reply = await send("loadRunningAppIcon", { bundleID });
        return reply && reply.ok && typeof reply.iconDataURL === "string" ? reply.iconDataURL : "";
      }).catch(() => "");
      runningAppIconQueue = request;
      runningAppIconRequests.set(bundleID, request);
      request.then((dataURL) => {
        if (dataURL !== null) runningAppIconCache.set(bundleID, dataURL);
        runningAppIconRequests.delete(bundleID);
      });
    }
    request.then(showIcon);
  }

  function renderRunningApps() {
    const list = document.getElementById("runningAppsList");
    const empty = document.getElementById("runningAppsEmpty");
    const query = document.getElementById("runningAppsSearchInput").value.trim().toLowerCase();
    const excluded = new Set(settings.autoBadgeExcludedApps || []);
    const matching = runningApps.filter((app) =>
      app.name.toLowerCase().includes(query) || app.bundleID.toLowerCase().includes(query)
    );
    if (runningAppIconObserver) runningAppIconObserver.disconnect();
    runningAppIconObserver = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries, observer) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            observer.unobserve(entry.target);
            loadRunningAppIcon(entry.target, entry.target.dataset.bundleID);
          });
        }, { root: list, rootMargin: "80px" })
      : null;
    list.textContent = "";
    empty.hidden = matching.length > 0;
    if (!matching.length) empty.textContent = tr("runningAppsEmpty");

    matching.forEach((app) => {
      const alreadyExcluded = excluded.has(app.bundleID);
      const row = document.createElement("button");
      row.type = "button";
      row.className = "app-picker-row";
      row.disabled = alreadyExcluded;
      const fallback = document.createElement("span");
      fallback.className = "app-picker-fallback";
      fallback.setAttribute("aria-hidden", "true");
      fallback.dataset.bundleID = app.bundleID;
      fallback.textContent = "▣";
      row.appendChild(fallback);

      const details = document.createElement("span");
      details.className = "app-picker-details";
      const name = document.createElement("span");
      name.className = "app-picker-name";
      name.textContent = app.name;
      const bundleID = document.createElement("span");
      bundleID.className = "app-picker-bundle";
      bundleID.textContent = app.bundleID;
      details.appendChild(name);
      details.appendChild(bundleID);
      row.appendChild(details);
      if (alreadyExcluded) {
        const added = document.createElement("span");
        added.className = "app-picker-added";
        added.textContent = tr("runningAppsAlreadyAdded");
        row.appendChild(added);
      }

      row.addEventListener("click", async () => {
        if ((settings.autoBadgeExcludedApps || []).includes(app.bundleID)) return;
        const next = [...(settings.autoBadgeExcludedApps || []), app.bundleID];
        await send("updateSetting", { key: "autoBadgeExcludedApps", value: next });
        if (!(settings.autoBadgeExcludedApps || []).includes(app.bundleID)) {
          flashStatus(tr("statusExcludedProtected"));
          return;
        }
        document.getElementById("runningAppsDialog").close();
        renderGeneral();
        flashStatus(tr("statusAddedExcluded"));
      });
      list.appendChild(row);
      if (runningAppIconObserver) runningAppIconObserver.observe(fallback);
      else if (runningAppIconCache.has(app.bundleID)) {
        loadRunningAppIcon(fallback, app.bundleID);
      }
    });
  }

  function renderShortcuts() {
    const listEl = document.getElementById("shortcutsList");
    const statusEl = document.getElementById("shortcutsStatus");
    const rescanBtn = document.getElementById("rescanShortcutsBtn");
    if (!listEl || !statusEl || !rescanBtn) return;

    rescanBtn.disabled = shortcutsLoading;
    const enabledList = Array.isArray(settings.enabledShortcuts) ? settings.enabledShortcuts : [];
    const enabledIds = new Set(enabledList.map(item => item.id));

    if (shortcutsLoading) {
      statusEl.textContent = tr("shortcutsLoading");
      listEl.innerHTML = "";
      return;
    }

    if (shortcutsError) {
      statusEl.textContent = shortcutsError;
      listEl.innerHTML = "";
      return;
    }

    if (scannedShortcuts === null) {
      statusEl.textContent = tr("shortcutsHint");
      listEl.innerHTML = "";
      return;
    }

    if (scannedShortcuts.length === 0) {
      statusEl.textContent = tr("shortcutsEmpty");
      listEl.innerHTML = "";
      return;
    }

    const activeCount = scannedShortcuts.filter(sc => enabledIds.has(sc.id)).length;
    statusEl.textContent = tr("shortcutsFound")(scannedShortcuts.length, activeCount);

    listEl.innerHTML = "";
    scannedShortcuts.forEach((sc) => {
      const row = document.createElement("div");
      row.className = "setting-row";

      const left = document.createElement("div");
      const title = document.createElement("div");
      title.className = "setting-label";
      title.textContent = sc.name;
      left.appendChild(title);

      const label = document.createElement("label");
      label.className = "switch";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = enabledIds.has(sc.id);
      const slider = document.createElement("span");
      slider.className = "slider";
      label.appendChild(checkbox);
      label.appendChild(slider);

      checkbox.addEventListener("change", async () => {
        await send("toggleShortcut", { id: sc.id, name: sc.name, enabled: checkbox.checked });
        renderShortcuts();
        flashStatus((checkbox.checked ? tr("statusEnabledShortcut") : tr("statusDisabledShortcut")) + sc.name);
      });

      row.appendChild(left);
      row.appendChild(label);
      listEl.appendChild(row);
    });
  }

  async function scanShortcuts() {
    if (shortcutsLoading) return;
    shortcutsLoading = true;
    shortcutsError = "";
    renderShortcuts();
    const reply = await send("scanShortcuts", {});
    shortcutsLoading = false;
    if (reply && reply.ok && Array.isArray(reply.shortcuts)) {
      scannedShortcuts = reply.shortcuts;
      shortcutsError = "";
    } else {
      scannedShortcuts = null;
      shortcutsError = (reply && reply.error) || tr("shortcutsError");
    }
    renderShortcuts();
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));
      document.getElementById("pane-" + tab).classList.add("active");
      document.getElementById("searchWrap").style.display = tab === "actions" ? "block" : "none";
      document.getElementById("enableAllBtn").style.display = tab === "actions" ? "inline-block" : "none";
      if (tab === "general" && scannedShortcuts === null && !shortcutsLoading) {
        scanShortcuts();
      }
    });
  });

  document.getElementById("rescanShortcutsBtn").addEventListener("click", () => {
    scanShortcuts();
  });

  document.getElementById("searchInput").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderActions();
  });

  // Language, Theme & Icon buttons
  document.querySelectorAll("#langChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "language", value: btn.dataset.lang });
      applyLanguage();
      renderActions();
      renderGeneral();
      renderShortcuts();
      flashStatus(tr("statusLanguage"));
    });
  });
  document.querySelectorAll("#themeChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "badgeTheme", value: btn.dataset.theme });
      renderGeneral();
      flashStatus(tr("statusTheme"));
    });
  });
  document.querySelectorAll("#iconChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "badgeIcon", value: btn.dataset.icon });
      renderGeneral();
      flashStatus(tr("statusIcon"));
    });
  });
  document.querySelectorAll("#zhEngineChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "zhConverterEngine", value: btn.dataset.engine });
      renderGeneral();
      const labels = { auto: tr("zhAuto"), opencc: "OpenCC", macos: tr("zhMacOS") };
      flashStatus(tr("statusZhEngine") + (labels[btn.dataset.engine] || btn.dataset.engine));
    });
  });
  document.getElementById("previewBadgeBtn").addEventListener("click", () => {
    send("previewBadge", {});
  });
  document.querySelectorAll("#updateModeChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "updateCheckMode", value: btn.dataset.mode });
      renderGeneral();
      flashStatus(btn.dataset.mode === "auto" ? tr("statusUpdateAuto") : tr("statusUpdateManual"));
    });
  });
  document.getElementById("checkUpdateBtn").addEventListener("click", () => {
    send("checkUpdateNow", {});
    flashStatus(tr("statusCheckingUpdate"));
  });

  // General toggles & sliders
  document.getElementById("optEnabled").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "enabled", value: e.target.checked });
    flashStatus(e.target.checked ? tr("statusBadgeEnabled") : tr("statusBadgePaused"));
  });
  document.getElementById("optFallback").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "useClipboardFallback", value: e.target.checked });
    flashStatus(tr("statusFallback"));
  });
  document.getElementById("optShowMenuBarIcon").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "showMenuBarIcon", value: e.target.checked });
    flashStatus(e.target.checked ? tr("statusMenuBarShown") : tr("statusMenuBarHidden"));
  });
  document.getElementById("optUiFontSize").addEventListener("input", async (e) => {
    const v = applyUiFontSize(e.target.value);
    await send("updateSetting", { key: "uiFontSize", value: v });
  });
  document.getElementById("optHoverDelay").addEventListener("input", async (e) => {
    const v = parseFloat(e.target.value);
    document.getElementById("optHoverDelayVal").textContent = Math.round(v * 1000) + " ms";
    await send("updateSetting", { key: "hoverOpenDelay", value: v });
  });
  document.getElementById("optAutoHide").addEventListener("input", async (e) => {
    const v = parseFloat(e.target.value);
    document.getElementById("optAutoHideVal").textContent = v.toFixed(1) + tr("autoHideUnit");
    await send("updateSetting", { key: "badgeAutoHideSeconds", value: v });
  });
  document.getElementById("chooseRunningAppsBtn").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    const reply = await send("listRunningApps", {});
    button.disabled = false;
    if (!reply || !reply.ok || !Array.isArray(reply.apps)) {
      flashStatus((reply && reply.error) || tr("runningAppsUnavailable"));
      return;
    }
    runningApps = reply.apps.filter((app) =>
      app && typeof app.name === "string" && typeof app.bundleID === "string"
    );
    const dialog = document.getElementById("runningAppsDialog");
    const search = document.getElementById("runningAppsSearchInput");
    search.value = "";
    renderRunningApps();
    try {
      dialog.showModal();
      search.focus();
    } catch (err) {
      console.error(err);
      flashStatus(tr("runningAppsUnavailable"));
    }
  });
  document.getElementById("closeRunningAppsDialogBtn").addEventListener("click", () => {
    document.getElementById("runningAppsDialog").close();
  });
  document.getElementById("runningAppsDialog").addEventListener("close", () => {
    if (runningAppIconObserver) runningAppIconObserver.disconnect();
    runningAppIconObserver = null;
    document.getElementById("runningAppsSearchInput").value = "";
    document.getElementById("chooseRunningAppsBtn").focus();
  });
  document.getElementById("runningAppsSearchInput").addEventListener("input", renderRunningApps);

  document.getElementById("addExcludedBtn").addEventListener("click", async () => {
    const input = document.getElementById("newExcludedInput");
    const bid = input.value.trim();
    if (!bid) return;
    if ((settings.autoBadgeExcludedApps || []).includes(bid)) {
      flashStatus(tr("statusExcludedExists"));
      return;
    }
    const list = [...(settings.autoBadgeExcludedApps || []), bid];
    await send("updateSetting", { key: "autoBadgeExcludedApps", value: list });
    if (!(settings.autoBadgeExcludedApps || []).includes(bid)) {
      flashStatus(tr("statusExcludedProtected"));
      return;
    }
    input.value = "";
    renderGeneral();
    flashStatus(tr("statusAddedExcluded"));
  });

  // Backup & Restore
  const exportBtn = document.getElementById("exportSettingsBtn");
  const importBtn = document.getElementById("importSettingsBtn");
  function setBackupBusy(busy) {
    exportBtn.disabled = busy;
    importBtn.disabled = busy;
  }
  exportBtn.addEventListener("click", async () => {
    setBackupBusy(true);
    document.getElementById("footerStatus").textContent = tr("statusOpeningSave");
    try {
      const reply = await send("exportSettings", {});
      if (reply && reply.canceled) {
        updateFooterCount();
      } else if (reply && reply.ok) {
        flashStatus(tr("statusExported") + (reply.fileName || tr("settingsFileFallback")));
      } else {
        flashStatus((reply && reply.error) || tr("statusExportFailed"));
      }
    } finally {
      setBackupBusy(false);
    }
  });
  importBtn.addEventListener("click", async () => {
    setBackupBusy(true);
    document.getElementById("footerStatus").textContent = tr("statusOpeningOpen");
    try {
      const reply = await send("importSettings", {});
      if (reply && reply.canceled) {
        updateFooterCount();
      } else if (reply && reply.ok) {
        applyLanguage();
        renderActions();
        renderGeneral();
        renderShortcuts();
        flashStatus(tr("statusImported") + (reply.fileName || tr("settingsFileFallback")));
      } else {
        flashStatus((reply && reply.error) || tr("statusImportFailed"));
      }
    } finally {
      setBackupBusy(false);
    }
  });

  // Footer actions
  document.getElementById("enableAllBtn").addEventListener("click", async () => {
    await send("enableAll", {});
    renderActions();
    flashStatus(tr("statusEnabledAll"));
  });
  const resetBtn = document.getElementById("resetBtn");
  function disarmResetBtn() {
    resetArmed = false;
    clearTimeout(resetArmTimer);
    resetBtn.textContent = tr("resetBtn");
    resetBtn.classList.remove("btn-danger");
  }
  resetBtn.addEventListener("click", async () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = tr("resetConfirmBtn");
      resetBtn.classList.add("btn-danger");
      flashStatus(tr("resetConfirmStatus"));
      resetArmTimer = setTimeout(disarmResetBtn, 4000);
      return;
    }
    disarmResetBtn();
    await send("resetDefaults", {});
    applyLanguage();
    renderActions();
    renderGeneral();
    renderShortcuts();
    flashStatus(tr("resetDoneStatus"));
  });

  applyLanguage();
  renderActions();
  renderGeneral();
  renderShortcuts();
</script>
</body>
</html>`;
}

module.exports = { buildPreferencesHTML };
