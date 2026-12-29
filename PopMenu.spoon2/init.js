// PopClip-style Selection Menu for Hammerspoon 2
// Scheme B: High-contrast mini floating badge on text selection -> hover (or click) to open native macOS dropdown menu.
// Includes UI Preferences Window + Menu Bar Quick Toggles persisted via hs.userdefaults.
// Fallback hotkey: Option + Shift + P (⌥⇧P)

const { createPreferencesView, preferencesLayout } = require("./prefs");

const STORAGE_KEY = "popmenu.settings.v1";
const UPDATE_CHECK_STORAGE_KEY = "popmenu.lastUpdateCheckAt";
const UPDATE_CHECK_INTERVAL_SEC = 24 * 60 * 60;
const UPDATE_CHECK_DELAY_SEC = 10;
const SYSTEM_EXCLUDED_APPS = new Set([
    "net.tenshu.Hammerspoon-2",
    "com.apple.ScreenContinuity",
    "com.apple.loginwindow",
]);

let SPOON_META = {
    version: "1.0.0",
    homepage: "https://github.com/cowcfj/PopMenu.spoon2",
};
try {
    const loadedMeta = require("./spoon.json");
    if (loadedMeta && typeof loadedMeta === "object") {
        SPOON_META = { ...SPOON_META, ...loadedMeta };
    }
} catch (_) {}

// Master action registry (all toggleable & reorderable from the Preferences UI)
const ACTION_DEFS = [
    // Context-aware smart actions (only shown when selection matches)
    { id: "openlink", icon: () => makeSymbolIcon("link"), label: "Open Link", desc: "Auto-shows when a URL is selected and opens it in browser", labelZh: "開啟連結", descZh: "選到網址時自動顯示並以瀏覽器開啟", group: "smart", smart: true, shortcut: "O", defaultEnabled: true },
    { id: "openmail", icon: () => makeSymbolIcon("envelope"), label: "Send Email", desc: "Auto-shows when an email address is selected", labelZh: "寄送郵件", descZh: "選到 Email 時自動顯示並開啟郵件", group: "smart", smart: true, defaultEnabled: true },
    { id: "revealfile", icon: () => makeSymbolIcon("folder"), label: "Reveal in Finder", desc: "Auto-shows when a local file or folder path is selected", labelZh: "在 Finder 中顯示", descZh: "選到本機檔案或資料夾路徑時自動顯示", group: "smart", smart: true, shortcut: "F", defaultEnabled: true },

    // Core Search & Clipboard
    { id: "search", icon: () => makeSymbolIcon("magnifyingglass"), label: "Google Search", desc: "Search selected text on Google", labelZh: "Google 搜尋", descZh: "使用 Google 搜尋選取文字", group: "core", shortcut: "S", defaultEnabled: true },
    { id: "copy", icon: () => makeSymbolIcon("doc.on.doc"), label: "Copy", desc: "Copy selected content to clipboard", labelZh: "複製", descZh: "複製選取內容到剪貼簿", group: "core", shortcut: "C", defaultEnabled: true },
    { id: "cut", icon: () => makeSymbolIcon("scissors"), label: "Cut", desc: "Cut selected content", labelZh: "剪下", descZh: "剪下選取內容", group: "core", shortcut: "X", defaultEnabled: true },
    { id: "copy_markdown", icon: () => makeSymbolIcon("doc.richtext"), label: "Copy as Markdown", desc: "Convert selected rich text / HTML to Markdown and copy", labelZh: "複製為 Markdown", descZh: "將選取的富文字／網頁內容轉為 Markdown 並複製", group: "core", shortcut: "M", defaultEnabled: true },
    { id: "paste", icon: () => makeSymbolIcon("doc.on.clipboard"), label: "Paste", desc: "Paste current clipboard content", labelZh: "貼上", descZh: "貼上目前剪貼簿內容", group: "core", shortcut: "V", defaultEnabled: true },
    { id: "paste_plain", icon: () => makeSymbolIcon("doc.plaintext"), label: "Paste as Plain Text", desc: "Strip formatting and paste as plain text", labelZh: "純文字貼上", descZh: "清除格式並以純文字貼上", group: "core", shortcut: "P", defaultEnabled: true },

    // Translation & Reference
    { id: "bob", icon: () => makeAppIcon("com.hezongyidev.Bob", "character.bubble"), label: "Bob Translate", desc: "Translate selected text with Bob", labelZh: "Bob 翻譯", descZh: "呼叫 Bob 翻譯選取文字", group: "lookup", shortcut: "B", defaultEnabled: true },
    { id: "easydict", icon: () => makeAppIcon("com.izual.Easydict", "character.book.closed"), label: "Easydict Translate", desc: "Translate via easydict:// URL scheme", labelZh: "Easydict 翻譯", descZh: "透過 easydict:// 查詢翻譯", group: "lookup", shortcut: "E", defaultEnabled: true },
    { id: "dictionary", icon: () => makeSymbolIcon("book"), label: "Dictionary", desc: "Look up selected text in macOS Dictionary", labelZh: "字典查詢", descZh: "開啟 macOS 內建「辭典」查詢", group: "lookup", shortcut: "D", defaultEnabled: true },
    { id: "douban", icon: () => makeSymbolIcon("magnifyingglass.circle"), label: "Douban Search", desc: "Search selected text on Douban", labelZh: "豆瓣搜尋", descZh: "在豆瓣綜合搜尋選取文字", group: "lookup", defaultEnabled: true },
    { id: "douban_movie", icon: () => makeSymbolIcon("film"), label: "Douban Movie", desc: "Search directly on Douban Movie", labelZh: "豆瓣電影搜尋", descZh: "直接搜尋豆瓣電影", group: "lookup", defaultEnabled: false },
    { id: "douban_book", icon: () => makeSymbolIcon("book.closed"), label: "Douban Book", desc: "Search directly on Douban Book", labelZh: "豆瓣讀書搜尋", descZh: "直接搜尋豆瓣讀書", group: "lookup", defaultEnabled: false },

    // Text Transformations & Stats
    { id: "zh_convert", icon: () => makeSymbolIcon("arrow.left.arrow.right"), label: "Chinese Converter", desc: "Convert Simplified / Traditional Chinese (replace or copy)", labelZh: "簡繁轉換器", descZh: "簡體／繁體互轉（替換選字或複製）", group: "text", defaultEnabled: true },
    { id: "case_convert", icon: () => makeSymbolIcon("textformat"), label: "Change Case", desc: "UPPERCASE / lowercase / Capitalize Words", labelZh: "大小寫轉換", descZh: "大寫 / 小寫 / 首字母大寫", group: "text", defaultEnabled: true },
    { id: "word_count", icon: () => makeSymbolIcon("number"), label: "Word Count", desc: "Show CJK characters, words, and character counts", labelZh: "字數統計", descZh: "即時顯示中文字數、英文詞數與字元數", group: "text", defaultEnabled: true },
    { id: "shortcuts", icon: () => makeSymbolIcon("square.stack.3d.up"), label: "macOS Shortcuts", desc: "Auto-scan Shortcuts accepting input (shown in a submenu)", labelZh: "macOS 捷徑", descZh: "自動掃描支援輸入的系統捷徑（啟用後收進子選單）", group: "text", defaultEnabled: true },

    // Append opt-in conversions without moving any existing action.
    { id: "hex_rgb", icon: () => makeSymbolIcon("paintpalette"), label: "Copy RGB", desc: "Convert a #RGB or #RRGGBB hex color to RGB", labelZh: "複製 RGB", descZh: "將 #RGB 或 #RRGGBB 色碼轉成 RGB", group: "smart", smart: true, defaultEnabled: false },
    { id: "unix_local", icon: () => makeSymbolIcon("clock"), label: "Copy Local Time", desc: "Convert a Unix timestamp to local time", labelZh: "複製本地時間", descZh: "將 Unix 時間戳轉成本地時間", group: "smart", smart: true, defaultEnabled: false },
];

const ACTION_DEF_MAP = {};
ACTION_DEFS.forEach((d) => {
    ACTION_DEF_MAP[d.id] = d;
});

// These names were valid custom searches before the conversions were added.
const LEGACY_SEARCH_NAMES = new Set([ACTION_DEF_MAP.hex_rgb, ACTION_DEF_MAP.unix_local]
    .flatMap(def => [def.label.toLowerCase(), def.labelZh.toLowerCase()]));
const MAX_PINS = 6;
const PREFERENCES_LABEL = ["Preferences…", "偏好設定…"];
const ENABLE_ALL_LABEL = ["Enable All Actions", "開啟全部動作"];

// A browser would silently normalize these path segments, including encoded dots.
function hasDotSegment(url) {
    return /\/(?:\.|%2e){1,2}(?:\/|$)/i.test(url.split("?", 1)[0]);
}

// Hammerspoon's JS runtime need not provide the browser URL API. Accept a fixed DNS authority only.
function validateSearchTemplate(template) {
    const invalid = { ok: false, error: "template" };
    if (typeof template !== "string" || /[\s\x00-\x1f\x7f-\x9f\\#<>"`]|%(?![\da-f]{2})/i.test(template)) return invalid;
    const match = /^https:\/\/([a-z0-9.-]+)(?::(\d+))?([/?].*)$/i.exec(template);
    if (!match) return invalid;
    const [, host, port, tail] = match;
    const labels = host.split(".");
    if (host.length > 253 || labels.length < 2 || !/^[a-z]/i.test(labels[labels.length - 1]) ||
        labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
        (port && (+port < 1 || +port > 65535))) return invalid;
    if (hasDotSegment(tail)) return { ok: false, error: "path" };
    const token = tail.indexOf("{text}");
    if (token < 0 || /[{}]/.test(tail.replace("{text}", ""))) return { ok: false, error: "placeholder" };
    const query = tail.indexOf("?");
    if (query >= 0 && token > query) {
        const start = Math.max(query, tail.lastIndexOf("&", token)) + 1;
        if (tail.slice(start, token).indexOf("=") <= 0) return { ok: false, error: "placeholder" };
    }
    return { ok: true, host };
}

function buildSearchURL(template, text) {
    if (!validateSearchTemplate(template).ok || typeof text !== "string" || !text.trim()) return null;
    try {
        const url = template.replace("{text}", encodeURIComponent(text.trim()));
        return hasDotSegment(url) ? null : url;
    } catch (_) {
        return null;
    }
}

function searchNameError(name, names) {
    if (!name || name === "-" || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(name) || [...name].length > 40) return "name";
    return names.has(name.toLowerCase()) ? "duplicate" : null;
}

function builtInNames(builtIns) {
    const labels = builtIns.flatMap(d => [d.label, d.labelZh]).filter(Boolean);
    labels.push(...PREFERENCES_LABEL, ...PREFERENCES_LABEL.map(label => label.replace("…", "...")), ...ENABLE_ALL_LABEL);
    return new Set(labels.map(label => label.toLowerCase()));
}

function normalizeCustomSearches(value, builtIns = ACTION_DEFS) {
    const items = [], invalidIndexes = [];
    const ids = new Set(builtIns.map(d => d.id));
    const names = builtInNames(builtIns);
    for (const name of LEGACY_SEARCH_NAMES) names.delete(name);
    if (Array.isArray(value)) value.forEach((item, index) => {
        const id = item?.id;
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        if (typeof id !== "string" || !/^custom:[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id.slice(7))) ||
            ids.has(id) || searchNameError(name, names) || !validateSearchTemplate(item.urlTemplate).ok) {
            invalidIndexes.push(index);
            return;
        }
        ids.add(id);
        names.add(name.toLowerCase());
        items.push({ id, name, urlTemplate: item.urlTemplate });
    });
    return { items, invalidIndexes };
}

function getActionDefs(settings, builtIns = ACTION_DEFS) {
    const searches = settings.customSearches || [];
    const names = new Set(searches.map(item => item.name.toLowerCase()));
    return builtIns.concat(searches.map(({ id, name, urlTemplate }) => {
        const host = validateSearchTemplate(urlTemplate).host;
        const legacy = LEGACY_SEARCH_NAMES.has(name.toLowerCase());
        // Even a generated prefix or host suffix can already be a saved search name.
        function displayName(prefix) {
            if (!legacy) return name;
            let title = prefix + name;
            if (names.has(title.toLowerCase())) title += ` · ${host}`;
            while (names.has(title.toLowerCase())) title += ` · ${id}`;
            return title;
        }
        return {
            id, label: displayName("Search: "), labelZh: displayName("搜尋："),
            desc: host, group: "custom", urlTemplate,
            icon: () => makeSymbolIcon("magnifyingglass"), defaultEnabled: true,
        };
    }));
}

const SHORTCUT_OUTPUTS = ["copy", "preview", "ignore"];
const MENU_MODES = ["full", "compact"];
const DENSITIES = ["auto", "standard", "compact"];
const BADGE_ICONS = ["menu", "sparkle", "bolt"];

function createDefaultSettings() {
    const actionEnabled = {};
    const actionOrder = [];
    ACTION_DEFS.forEach((d) => {
        actionEnabled[d.id] = d.defaultEnabled;
        actionOrder.push(d.id);
    });
    return {
        enabled: true,
        useClipboardFallback: true,
        hoverOpenDelay: 0.07,
        badgeAutoHideSeconds: 4.5,
        badgeTheme: "blue",       // "blue" | "amber" | "noir"
        badgeIcon: "menu",        // "menu" | "sparkle" | "bolt"
        showMenuBarIcon: true,    // Whether to show PopMenu icon in the macOS menu bar
        language: "en",           // "en" | "zh-Hant"
        uiFontSize: 14,           // Preferences window base font size (12-18 pt)
        uiDensity: "auto",
        menuMode: "full",
        zhConverterEngine: "auto", // "auto" | "opencc" | "macos"
        updateCheckMode: "manual", // "manual" | "auto" (auto only notifies, never overwrites)
        dragThresholdPx: 4,
        hotkeyMods: ["alt", "shift"],
        hotkeyKey: "p",
        searchEngineURL: "https://www.google.com/search?q=",
        autoBadgeExcludedApps: [],
        noClipboardFallbackApps: [
            "com.figma.Desktop",
            "com.bohemiancoding.sketch3",
            "com.adobe.Photoshop",
        ],
        actionOrder,
        actionEnabled,
        customSearches: [],
        pinnedActionIds: [],
        enabledShortcuts: [], // [{ id, name, output? }]; omitted output means copy
    };
}

function normalizeAutoBadgeExcludedApps(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value
        .filter((id) => typeof id === "string")
        .map((id) => id.trim())
        .filter((id) => id && !SYSTEM_EXCLUDED_APPS.has(id) && !seen.has(id) && seen.add(id));
}

function isSystemExcludedApp(bundleID) {
    return SYSTEM_EXCLUDED_APPS.has(bundleID);
}

function shortcutSetting(id, name, output = "copy") {
    if (output === "copy") return { id, name };
    return { id, name, output: SHORTCUT_OUTPUTS.includes(output) ? output : "ignore" };
}

function mergeSettings(saved) {
    const defaults = createDefaultSettings();
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
        return defaults;
    }

    const merged = { ...defaults, ...saved };

    // Basic type guards for imported JSON
    if (typeof merged.enabled !== "boolean") merged.enabled = defaults.enabled;
    if (typeof merged.useClipboardFallback !== "boolean") {
        merged.useClipboardFallback = defaults.useClipboardFallback;
    }
    if (typeof merged.showMenuBarIcon !== "boolean") {
        merged.showMenuBarIcon = defaults.showMenuBarIcon;
    }
    if (!["en", "zh-Hant"].includes(merged.language)) {
        merged.language = defaults.language;
    }
    const uiFontSize = Math.round(Number(merged.uiFontSize));
    merged.uiFontSize = Number.isFinite(uiFontSize)
        ? Math.min(18, Math.max(12, uiFontSize))
        : defaults.uiFontSize;
    if (!DENSITIES.includes(merged.uiDensity)) merged.uiDensity = defaults.uiDensity;
    if (!MENU_MODES.includes(merged.menuMode)) merged.menuMode = defaults.menuMode;
    if (typeof merged.badgeTheme !== "string" || !Object.prototype.hasOwnProperty.call(BADGE_THEMES, merged.badgeTheme)) {
        merged.badgeTheme = defaults.badgeTheme;
    }
    if (!BADGE_ICONS.includes(merged.badgeIcon)) {
        merged.badgeIcon = defaults.badgeIcon;
    }
    const hoverDelay = Number(merged.hoverOpenDelay);
    merged.hoverOpenDelay = Number.isFinite(hoverDelay) && hoverDelay >= 0
        ? hoverDelay
        : defaults.hoverOpenDelay;
    const autoHide = Number(merged.badgeAutoHideSeconds);
    merged.badgeAutoHideSeconds = Number.isFinite(autoHide) && autoHide > 0
        ? autoHide
        : defaults.badgeAutoHideSeconds;
    delete merged.potPort;

    merged.customSearches = normalizeCustomSearches(saved.customSearches).items;
    const nextEnabled = { ...defaults.actionEnabled };
    for (const { id } of merged.customSearches) nextEnabled[id] = true;
    if (saved.actionEnabled && typeof saved.actionEnabled === "object") {
        Object.keys(nextEnabled).forEach((id) => {
            if (typeof saved.actionEnabled[id] === "boolean") {
                nextEnabled[id] = saved.actionEnabled[id];
            }
        });
    }
    merged.actionEnabled = nextEnabled;

    // Each known ID can be claimed once; append missing actions in default order.
    const remaining = new Set(Object.keys(nextEnabled));
    const pins = Array.isArray(saved.pinnedActionIds) ? saved.pinnedActionIds : [];
    merged.pinnedActionIds = [...new Set(pins.filter(id => remaining.has(id)))].slice(0, MAX_PINS);
    const savedOrder = Array.isArray(saved.actionOrder)
        ? saved.actionOrder.filter((id) => remaining.delete(id))
        : [];
    merged.actionOrder = [...savedOrder, ...remaining];

    merged.autoBadgeExcludedApps = normalizeAutoBadgeExcludedApps(
        Array.isArray(saved.autoBadgeExcludedApps) ? saved.autoBadgeExcludedApps : saved.excludedApps
    );
    delete merged.excludedApps;

    if (!["auto", "opencc", "macos"].includes(merged.zhConverterEngine)) {
        merged.zhConverterEngine = "auto";
    }

    if (!["manual", "auto"].includes(merged.updateCheckMode)) {
        merged.updateCheckMode = "manual";
    }

    if (!Array.isArray(merged.enabledShortcuts)) {
        merged.enabledShortcuts = [];
    } else {
        const seenSc = new Set();
        merged.enabledShortcuts = merged.enabledShortcuts
            .filter((item) => item && typeof item.id === "string" && item.id.trim() && typeof item.name === "string" && item.name.trim())
            .map((item) => shortcutSetting(item.id.trim(), item.name.trim(), item.output))
            .filter((item) => {
                if (seenSc.has(item.id)) return false;
                seenSc.add(item.id);
                return true;
            });
    }

    return merged;
}

function loadSettings() {
    let saved = null;
    try {
        saved = hs.userdefaults.get(STORAGE_KEY);
    } catch (_) {}

    return mergeSettings(saved);
}

function saveSettings() {
    try {
        hs.userdefaults.set(STORAGE_KEY, state.settings);
    } catch (err) {
        console.log("[PopMenu] Failed to save settings: " + err);
    }
}

// Safe pasteboard UTIs to snapshot/restore without triggering lazy expensive conversions
const RESTORE_UTIS = [
    "public.utf8-plain-text",
    "public.html",
    "public.rtf",
    "public.url",
    "public.file-url",
    "public.png",
    "public.tiff",
];

// UI roles that indicate window chrome rather than selectable text
const NON_TEXT_AX_ROLES = new Set([
    "AXTitleBar",
    "AXWindow",
    "AXToolbar",
    "AXScrollBar",
    "AXSlider",
    "AXMenuBar",
    "AXMenuBarItem",
    "AXMenu",
    "AXMenuItem",
    "AXSplitter",
    "AXGrowArea",
    "AXDockItem",
    "AXCloseButton",
    "AXMinimizeButton",
    "AXZoomButton",
    "AXFullScreenButton",
]);

const BADGE_WIDTH = 36;
const BADGE_HEIGHT = 30;

const BADGE_THEMES = {
    blue: {
        normal: [
            { red: 0.16, green: 0.58, blue: 1.0, alpha: 0.98 },
            { red: 0.0, green: 0.39, blue: 0.9, alpha: 0.98 },
        ],
        hover: [
            { red: 0.28, green: 0.67, blue: 1.0, alpha: 1.0 },
            { red: 0.06, green: 0.48, blue: 0.98, alpha: 1.0 },
        ],
        stroke: { white: 1, alpha: 0.95 },
        strokeWidth: 1.5,
    },
    amber: {
        normal: [
            { red: 1.0, green: 0.68, blue: 0.16, alpha: 0.98 },
            { red: 0.9, green: 0.42, blue: 0.0, alpha: 0.98 },
        ],
        hover: [
            { red: 1.0, green: 0.76, blue: 0.28, alpha: 1.0 },
            { red: 0.96, green: 0.5, blue: 0.05, alpha: 1.0 },
        ],
        stroke: { white: 1, alpha: 0.95 },
        strokeWidth: 1.5,
    },
    noir: {
        normal: [
            { red: 0.11, green: 0.11, blue: 0.13, alpha: 0.98 },
            { red: 0.06, green: 0.06, blue: 0.08, alpha: 0.98 },
        ],
        hover: [
            { red: 0.2, green: 0.21, blue: 0.25, alpha: 1.0 },
            { red: 0.13, green: 0.14, blue: 0.17, alpha: 1.0 },
        ],
        stroke: { white: 1, alpha: 0.98 },
        strokeWidth: 1.8,
    },
};

const state = {
    settings: createDefaultSettings(),
    session: null,           // { text, html, targetApp, pos }
    badgeCanvas: null,
    badgeShowing: false,
    badgeFrame: null,
    menuOpen: false,
    autoHideTimer: null,
    hoverTimer: null,
    captureTimer: null,
    capturePID: null,
    fallbackPollTimer: null,
    fallbackPID: null,
    updateCheckTimer: null,
    popupMenuBar: null,
    statusMenuBar: null,
    prefsWindow: null,
    prefsView: null,
    shortcutRun: 0,
    shortcutPreview: null,
    eventTap: null,
    hotkey: null,
    appListener: null,
    // Mouse tracking
    downPos: null,
    didDrag: false,
    lastClickTime: 0,
    lastClickPos: null,
    clickCount: 0,
    cachedOpenCCPath: undefined,
};

// ---------------------------------------------------------------------------
// Helpers: Icons, Toast, Timers, Coordinates, Localization
// ---------------------------------------------------------------------------

function getLang() {
    return state.settings && state.settings.language === "zh-Hant" ? "zh-Hant" : "en";
}

function t(en, zh) {
    return getLang() === "zh-Hant" ? zh : en;
}

function actionLabel(def) {
    if (!def) return "";
    return getLang() === "zh-Hant" ? (def.labelZh || def.label) : def.label;
}

function actionIcon(id) {
    return ACTION_DEF_MAP[id]?.icon();
}

function makeSymbolIcon(symbolName, maxSize = 15) {
    try {
        const img = HSImage.fromSymbol(symbolName);
        if (!img) return undefined;
        const orig = img.size;
        if (orig && orig.w > 0 && orig.h > 0) {
            const scale = maxSize / Math.max(orig.w, orig.h);
            img.size = new HSSize(orig.w * scale, orig.h * scale);
        } else {
            img.size = new HSSize(maxSize, maxSize);
        }
        img.template = true;
        return img;
    } catch (_) {
        return undefined;
    }
}

function makeAppIcon(bundleID, fallbackSymbol, size = 16) {
    try {
        const img = HSImage.fromAppBundle(bundleID, fallbackSymbol || "app");
        if (!img) return makeSymbolIcon(fallbackSymbol || "app", size);
        img.size = new HSSize(size, size);
        img.template = false;
        return img;
    } catch (_) {
        return makeSymbolIcon(fallbackSymbol || "app", size);
    }
}

function showToast(message, seconds = 1.6) {
    try {
        hs.ui.alert(message).duration(seconds).padding(14).show();
    } catch (_) {
        hs.notify.show("PopMenu", message);
    }
}

function stopTimer(timerRefName) {
    if (state[timerRefName]) {
        try {
            state[timerRefName].stop();
        } catch (_) {}
        state[timerRefName] = null;
    }
}

function dist(a, b) {
    if (!a || !b) return 0;
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
}

function isPointInRect(pt, rect, margin = 2) {
    if (!pt || !rect) return false;
    return (
        pt.x >= rect.x - margin &&
        pt.x <= rect.x + rect.w + margin &&
        pt.y >= rect.y - margin &&
        pt.y <= rect.y + rect.h + margin
    );
}

function escapeAppleScriptString(str) {
    return str
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n")
        .replace(/\t/g, "\\t");
}

function truncateLabel(str, maxLen = 28) {
    const oneLine = str.replace(/\s+/g, " ").trim();
    if (oneLine.length <= maxLen) return oneLine;
    return oneLine.slice(0, maxLen - 1) + "…";
}

function encodeQuery(str) {
    try {
        return hs.http.encodeForQuery(str);
    } catch (_) {
        return encodeURIComponent(str);
    }
}

// ---------------------------------------------------------------------------
// Pasteboard Snapshot / Restore & Selection Replacement
// ---------------------------------------------------------------------------

function snapshotPasteboard() {
    try {
        const items = hs.pasteboard.readItems({ types: RESTORE_UTIS });
        return Array.isArray(items) ? items : [];
    } catch (_) {
        const fallbackText = hs.pasteboard.readString();
        if (fallbackText !== null && fallbackText !== undefined) {
            return [{ "public.utf8-plain-text": fallbackText }];
        }
        return [];
    }
}

function restorePasteboard(items) {
    try {
        if (items && items.length > 0) {
            hs.pasteboard.writeItems(items);
        } else {
            hs.pasteboard.clear();
        }
    } catch (_) {}
}

function pasteboardChangeCount() {
    try {
        return hs.pasteboard.changeCount;
    } catch (_) {
        return null;
    }
}

function writeTemporaryText(text) {
    const saved = snapshotPasteboard();
    if (hs.pasteboard.writeString(text) === false) return null;
    const writtenCount = pasteboardChangeCount();

    // A later copy wins, even when its plain text is identical.
    return () => {
        if (Number.isFinite(writtenCount) && pasteboardChangeCount() === writtenCount) {
            restorePasteboard(saved);
        }
    };
}

function sendKeyToApp(mods, key, targetApp, delaySec = 0.05) {
    const run = () => {
        try {
            if (targetApp && targetApp.isRunning) {
                if (!targetApp.isActive) {
                    targetApp.activate();
                }
                hs.timer.doAfter(0.03, () => {
                    hs.eventtap.keyStroke(mods, key, targetApp);
                });
            } else {
                hs.eventtap.keyStroke(mods, key);
            }
        } catch (err) {
            console.log("[PopMenu] keyStroke error: " + err);
        }
    };
    if (delaySec > 0) {
        hs.timer.doAfter(delaySec, run);
    } else {
        run();
    }
}

function replaceSelection(newText, targetApp) {
    if (typeof newText !== "string") return;
    const restoreIfUnchanged = writeTemporaryText(newText);
    if (!restoreIfUnchanged) return;

    const doPaste = () => {
        try {
            if (targetApp && targetApp.isRunning && !targetApp.isActive) {
                targetApp.activate();
            }
        } catch (_) {}
        hs.timer.doAfter(0.04, () => {
            hs.eventtap.keyStroke(["cmd"], "v", targetApp || null);
            hs.timer.doAfter(0.24, restoreIfUnchanged);
        });
    };

    hs.timer.doAfter(0.05, doPaste);
}

// ---------------------------------------------------------------------------
// Text Detection & Parsers (URL, Email, File Path, Word Count, HTML->MD)
// ---------------------------------------------------------------------------

function hexToRGB(text) {
    if (typeof text !== "string" || text.length > 64) return null;
    const hex = text.trim();
    if (!/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(hex)) return null;
    const digits = hex.length === 4 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1);
    const channels = digits.match(/../g).map(pair => parseInt(pair, 16));
    return `rgb(${channels.join(", ")})`;
}

function unixToLocalTime(text) {
    if (typeof text !== "string" || text.length > 64) return null;
    const value = text.trim();
    if (!/^[1-9]\d{9}(?:\d{3})?$/.test(value)) return null;
    const milliseconds = value.length === 13;
    const epoch = Number(value) * (milliseconds ? 1 : 1000);
    if (epoch >= 4102444800000) return null; // 2100-01-01 UTC, exclusive
    const date = new Date(epoch);
    const pad = n => String(n).padStart(2, "0");
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(":");
    const fraction = milliseconds ? `.${value.slice(-3)}` : "";
    const offset = -date.getTimezoneOffset();
    const minutes = Math.abs(offset);
    const zone = `${offset < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    return `${day} ${time}${fraction} ${zone}`;
}

function detectURL(text) {
    const trimmed = text.trim();
    if (!trimmed || /\n/.test(trimmed)) return null;

    const explicit = trimmed.match(/^(https?:\/\/[^\s<>"{}|\\^`[\]]+)$/i);
    if (explicit) return explicit[1];

    const wwwMatch = trimmed.match(/^(www\.[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:\/[^\s]*)?)$/i);
    if (wwwMatch) return "https://" + wwwMatch[1];

    const bareMatch = trimmed.match(
        /^([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.(?:com|org|net|io|dev|app|ai|edu|gov|cn|tw|hk|jp|uk|co|me|cc|xyz|info|so|gg|tv)(?:[:/][^\s]*)?)$/i
    );
    if (bareMatch) return "https://" + bareMatch[1];

    const embedded = trimmed.match(/(https?:\/\/[^\s<>"{}|\\^`[\]]+)/i);
    if (embedded) return embedded[1];

    return null;
}

function detectEmail(text) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 200) return null;
    const match = trimmed.match(/^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/);
    return match ? match[1] : null;
}

function normalizeCandidatePath(text) {
    let p = text.trim();
    if (!p || /\n/.test(p) || p.length > 1024) return null;

    if (
        (p.startsWith('"') && p.endsWith('"')) ||
        (p.startsWith("'") && p.endsWith("'")) ||
        (p.startsWith("`") && p.endsWith("`"))
    ) {
        p = p.slice(1, -1).trim();
    }

    if (p.startsWith("file://")) {
        try {
            p = decodeURIComponent(p.replace(/^file:\/\//, ""));
        } catch (_) {
            p = p.replace(/^file:\/\//, "");
        }
    }

    const strippedLineCol = p.replace(/:\d+(?::\d+)?$/, "");

    if (
        strippedLineCol.startsWith("/") ||
        strippedLineCol.startsWith("~/") ||
        strippedLineCol === "~"
    ) {
        return strippedLineCol;
    }
    return null;
}

function expandTilde(p) {
    if (p === "~") return hs.fs.homeDirectory();
    if (p.startsWith("~/")) return hs.fs.homeDirectory() + p.slice(1);
    return p;
}

function detectExistingFilePath(text) {
    const candidate = normalizeCandidatePath(text);
    if (!candidate) return null;
    try {
        if (hs.fs.exists(candidate)) {
            return expandTilde(candidate);
        }
    } catch (_) {}
    return null;
}

function computeWordStats(text) {
    const charsAll = text.length;
    const charsNoSpace = text.replace(/\s/g, "").length;
    const cjkMatches = text.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g);
    const cjkCount = cjkMatches ? cjkMatches.length : 0;
    const latinWords = text
        .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, " ")
        .match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
    const latinCount = latinWords ? latinWords.length : 0;
    const totalWords = cjkCount + latinCount;
    const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;

    return { charsAll, charsNoSpace, cjkCount, latinCount, totalWords, lines };
}

function toCapitalizeWords(text) {
    return text.replace(
        /(^|[\s(\[{"'/-])([a-zA-Z])([a-zA-Z']*)/g,
        (_, prefix, first, rest) => prefix + first.toUpperCase() + rest.toLowerCase()
    );
}

function decodeHtmlEntities(str) {
    try {
        return hs.http.convertHtmlEntities(str);
    } catch (_) {
        return str
            .replace(/&nbsp;/gi, " ")
            .replace(/&amp;/gi, "&")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'");
    }
}

function htmlToMarkdown(html) {
    if (!html) return "";
    let s = html;

    s = s.replace(/<!--[\s\S]*?-->/g, "");
    s = s.replace(/<(head|style|script|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "");

    const codeBlocks = [];
    s = s.replace(/<pre[^>]*>\s*(?:<code[^>]*>)?([\s\S]*?)(?:<\/code>)?\s*<\/pre>/gi, (_, code) => {
        const cleanCode = decodeHtmlEntities(code.replace(/<[^>]+>/g, "")).replace(/^\n+|\n+$/g, "");
        const token = `@@CODEBLOCK_${codeBlocks.length}@@`;
        codeBlocks.push("\n\n```\n" + cleanCode + "\n```\n\n");
        return token;
    });

    s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, code) => {
        const clean = decodeHtmlEntities(code.replace(/<[^>]+>/g, ""));
        return "`" + clean + "`";
    });

    for (let level = 1; level <= 6; level++) {
        const re = new RegExp(`<h${level}[^>]*>([\\s\\S]*?)<\\/h${level}>`, "gi");
        s = s.replace(re, (_, inner) => `\n\n${"#".repeat(level)} ${inner.trim()}\n\n`);
    }

    s = s.replace(/<img[^>]*>/gi, (tag) => {
        const srcMatch = tag.match(/src=["']([^"']+)["']/i);
        if (!srcMatch) return "";
        const altMatch = tag.match(/alt=["']([^"']*)["']/i);
        const alt = altMatch ? altMatch[1] : "";
        return `![${alt}](${srcMatch[1]})`;
    });

    s = s.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
        const cleanLabel = label.replace(/<[^>]+>/g, "").trim();
        if (!cleanLabel) return href;
        if (cleanLabel === href) return `<${href}>`;
        return `[${cleanLabel}](${href})`;
    });

    s = s.replace(/<(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, inner) => {
        const t = inner.trim();
        return t ? `**${t}**` : "";
    });
    s = s.replace(/<(em|i)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, inner) => {
        const t = inner.trim();
        return t ? `*${t}*` : "";
    });
    s = s.replace(/<(del|s|strike)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, inner) => {
        const t = inner.trim();
        return t ? `~~${t}~~` : "";
    });

    s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
        const lines = inner
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .trim()
            .split("\n")
            .map((line) => "> " + line.trim());
        return "\n\n" + lines.join("\n") + "\n\n";
    });

    s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
        const clean = inner.replace(/<\/?p[^>]*>/gi, "").trim();
        return `\n- ${clean}`;
    });
    s = s.replace(/<\/(ul|ol)>/gi, "\n\n");

    s = s.replace(/<hr\s*\/?>/gi, "\n\n---\n\n");
    s = s.replace(/<br\s*\/?>/gi, "\n");
    s = s.replace(/<\/(p|div|section|article|tr)>/gi, "\n\n");
    s = s.replace(/<\/(td|th)>/gi, " | ");
    s = s.replace(/<[^>]+>/g, "");
    s = decodeHtmlEntities(s);

    codeBlocks.forEach((block, i) => {
        s = s.replace(`@@CODEBLOCK_${i}@@`, block);
    });

    return s
        .replace(/\u00a0/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

// ---------------------------------------------------------------------------
// Simplified <-> Traditional Chinese Converter
// ---------------------------------------------------------------------------

function findOpenCC() {
    if (state.cachedOpenCCPath !== undefined) return state.cachedOpenCCPath;
    const candidates = ["/opt/homebrew/bin/opencc", "/usr/local/bin/opencc"];
    for (const p of candidates) {
        try {
            if (hs.fs.exists(p)) {
                state.cachedOpenCCPath = p;
                return p;
            }
        } catch (_) {}
    }
    state.cachedOpenCCPath = null;
    return null;
}

function convertChinese(text, toSimplified) {
    const engine = state.settings.zhConverterEngine || "auto";
    const openccPath = engine === "macos" ? null : findOpenCC();
    if (engine === "opencc" && !openccPath) {
        return Promise.reject(
            new Error(
                t(
                    "OpenCC not found (install at /opt/homebrew/bin/opencc or /usr/local/bin/opencc, or switch to Auto / macOS Native)",
                    "找不到 OpenCC（請安裝至 /opt/homebrew/bin/opencc 或 /usr/local/bin/opencc，或改選「自動」／「macOS 原生」）"
                )
            )
        );
    }
    if (openccPath) {
        return new Promise((resolve, reject) => {
            const configFile = toSimplified ? "tw2sp.json" : "s2twp.json";
            let stdout = "";
            let stderr = "";
            const task = hs.task.create(
                openccPath,
                ["-c", configFile],
                (exitCode) => {
                    if (exitCode === 0) resolve(stdout);
                    else reject(new Error(stderr || `opencc exited with ${exitCode}`));
                },
                null,
                (stream, data) => {
                    if (stream === "stdout") stdout += data;
                    else stderr += data;
                }
            );
            task.start();
            task.sendInput(text);
            task.closeInput();
        });
    }

    const script = `
        ObjC.import("Foundation");
        var input = ${JSON.stringify(text)};
        var ns = $.NSString.stringWithString(input);
        var out = ns.stringByApplyingTransformReverse("Simplified-Traditional", ${toSimplified ? "true" : "false"});
        out ? ObjC.unwrap(out) : input;
    `;
    return hs.osascript.javascript(script).then((res) => {
        if (res && res.success && typeof res.result === "string") {
            return res.result;
        }
        throw new Error((res && res.raw) || t("Conversion failed", "簡繁轉換失敗"));
    });
}

// ---------------------------------------------------------------------------
// External App Integrations (Bob, Easydict, Dictionary, Finder)
// ---------------------------------------------------------------------------

function translateWithBob(text) {
    const escaped = escapeAppleScriptString(text);
    const script = `tell application id "com.hezongyidev.Bob"\n  translate "${escaped}"\nend tell`;
    hs.osascript.applescript(script).then((res) => {
        if (!res || !res.success) {
            showToast(t("Unable to call Bob. Ensure Bob is installed and Automation permission is allowed.", "無法呼叫 Bob，請確認 Bob 已安裝並允許自動化權限"));
            console.log("[PopMenu] Bob error: " + JSON.stringify(res));
        }
    });
}

const EASYDICT_BUNDLE_ID = "com.izual.Easydict";

function isAppRunning(bundleID) {
    try {
        const app = hs.application.matchingBundleID(bundleID);
        return !!(app && app.isRunning);
    } catch (_) {
        return false;
    }
}

function launchAppByBundleID(bundleID) {
    return new Promise((resolve) => {
        const fallbackOpen = () => {
            try {
                const task = hs.task.create("/usr/bin/open", ["-b", bundleID], (exitCode) => {
                    if (exitCode !== 0) {
                        console.log(`[PopMenu] open -b ${bundleID} exited with ${exitCode}`);
                    }
                    resolve(exitCode === 0);
                });
                task.start();
            } catch (err) {
                console.log(`[PopMenu] fallback open failed for ${bundleID}: ${err}`);
                resolve(false);
            }
        };

        try {
            hs.application
                .launchOrFocus(bundleID)
                .then((ok) => {
                    if (ok) {
                        resolve(true);
                    } else {
                        console.log(`[PopMenu] launchOrFocus returned false for ${bundleID}, trying open -b`);
                        fallbackOpen();
                    }
                })
                .catch((err) => {
                    console.log(`[PopMenu] launchOrFocus error for ${bundleID}: ${err}, trying open -b`);
                    fallbackOpen();
                });
        } catch (err) {
            console.log(`[PopMenu] launchOrFocus threw for ${bundleID}: ${err}, trying open -b`);
            fallbackOpen();
        }
    });
}

function translateWithEasydict(text) {
    const url = "easydict://query?text=" + encodeQuery(text);
    const openQuery = () => {
        const ok = hs.urlevent.openURL(url);
        if (!ok) {
            showToast(t("Unable to open Easydict", "無法開啟 Easydict"));
        }
    };

    if (isAppRunning(EASYDICT_BUNDLE_ID)) {
        openQuery();
        return;
    }

    launchAppByBundleID(EASYDICT_BUNDLE_ID).then((ok) => {
        if (!ok) {
            showToast(t("Unable to open Easydict", "無法開啟 Easydict"));
            return;
        }
        hs.timer.doAfter(0.8, openQuery);
    });
}

function lookupInDictionary(text) {
    const cleaned = text.trim();
    if (!cleaned) return;
    hs.urlevent.openURL("dict://" + encodeQuery(cleaned));
}

function scanInputShortcuts() {
    const script = `
        set us to ASCII character 31
        set rs to ASCII character 30
        tell application "Shortcuts Events"
            set allNames to name of every shortcut
            set allIDs to id of every shortcut
            set allAccepts to accepts input of every shortcut
        end tell
        set outLines to {}
        repeat with i from 1 to count of allIDs
            if (item i of allAccepts) is true then
                set end of outLines to (item i of allIDs) & us & (item i of allNames)
            end if
        end repeat
        set AppleScript's text item delimiters to rs
        set resultText to outLines as string
        set AppleScript's text item delimiters to ""
        return resultText
    `;
    return runAppleScriptSubprocess(script).then((res) => {
        if (!res || !res.success) {
            return {
                ok: false,
                shortcuts: [],
                error: t(
                    "Unable to scan Shortcuts. Allow Hammerspoon 2 Automation permission for Shortcuts Events.",
                    "無法掃描捷徑，請確認已允許 Hammerspoon 2 的「自動化 → Shortcuts Events」權限"
                ),
            };
        }
        const raw = res.result || "";
        const shortcuts = [];
        const seen = new Set();
        if (raw) {
            raw.split("\u001e").forEach((entry) => {
                const idx = entry.indexOf("\u001f");
                if (idx <= 0) return;
                const id = entry.slice(0, idx).trim();
                const name = entry.slice(idx + 1).trim();
                if (!id || !name || seen.has(id)) return;
                seen.add(id);
                shortcuts.push({ id, name });
            });
        }
        return { ok: true, shortcuts };
    });
}

function copyResult(text) {
    try {
        if (hs.pasteboard.writeString(text) === false) return false;
        // A manual copy must not be read back as the source app's selection.
        stopTimer("fallbackPollTimer");
        return true;
    } catch (_) {
        return false;
    }
}

function closeShortcutPreview(win) {
    if (!win || state.shortcutPreview?.win !== win) return;
    state.shortcutPreview = null;
    try { win.destroy(); } catch (_) {}
}

function invalidateShortcutOutput() {
    state.shortcutRun++;
    closeShortcutPreview(state.shortcutPreview?.win);
}

function shortcutExcerpt(text) {
    let excerpt = "", length = 0, lines = 1;
    for (const ch of text) {
        const isCRLF = ch === "\n" && excerpt.endsWith("\r");
        if (!isCRLF && /[\r\n\u2028\u2029]/.test(ch)) lines++;
        if (++length > 240 || lines > 6) return excerpt + "…";
        excerpt += ch;
    }
    return excerpt;
}

function showShortcutPreview(name, text, reason) {
    let win;
    try {
        const screen = hs.mouse.getCurrentScreen()?.frame || preferencesScreen();
        const w = Math.min(520, screen.w - 24), h = Math.min(284, screen.h - 24);
        win = hs.ui.window({ x: screen.x + (screen.w - w) / 2, y: screen.y + (screen.h - h) / 2, w, h });
        state.shortcutPreview = { win, text };
        win.titled(true).windowTitle(name).closable(true).allowKeyboardFocus(true).level("floating")
            .onHide(() => closeShortcutPreview(win))
            .onDestroy(() => { if (state.shortcutPreview?.win === win) state.shortcutPreview = null; });
        win.vstack(() => {
            if (reason) win.text(reason);
            win.text(shortcutExcerpt(text)).frame({ w: "fill", h: "fill" });
            win.hstack(() => {
                win.spacer();
                win.button(t("Close", "關閉")).onClick(() => closeShortcutPreview(win));
                win.button(t("Copy Full Text", "複製全文")).onClick(() => {
                    const current = state.shortcutPreview;
                    if (current?.win !== win) return;
                    if (copyResult(current.text)) closeShortcutPreview(win);
                    else showToast(t("Copy failed", "複製失敗"));
                });
            }).spacing(10);
        }).spacing(12).padding(16);
        win.show();
    } catch (_) {
        closeShortcutPreview(win);
        showToast(t("Unable to preview shortcut result", "無法預覽捷徑結果"));
    }
}

async function runMacShortcut(shortcutItem, text) {
    const { id, output = "copy" } = shortcutItem;
    const settings = state.settings;
    if (!settings.enabledShortcuts.includes(shortcutItem) || !settings.actionEnabled.shortcuts) return;
    invalidateShortcutOutput();
    const run = state.shortcutRun;
    const before = output === "copy" ? pasteboardChangeCount() : null;
    // Success is text, failures are numeric AppleScript codes, never the raw error (which may echo input).
    const script = `
        try
            tell application "Shortcuts Events"
                set sc to first shortcut whose id is "${escapeAppleScriptString(id)}"
                set outVal to run sc with input "${escapeAppleScriptString(text)}"
            end tell
        on error errMsg number errNum
            return errNum
        end try
        try
            if outVal is missing value then return ""
            return outVal as text
        on error
            return ""
        end try
    `;
    let res;
    try {
        res = await hs.osascript.applescript(script);
    } catch (_) { /* Handled below, after checking whether this run is still current. */ }
    if (run !== state.shortcutRun || settings !== state.settings || !settings.actionEnabled.shortcuts ||
        !settings.enabledShortcuts.includes(shortcutItem) || (shortcutItem.output || "copy") !== output) return;
    if (!res?.success || typeof res.result === "number") {
        const code = res?.success ? res.result : Number(/\((-?\d+)\)\s*$/.exec(res?.raw || "")?.[1]);
        if (code === -128) return;
        showToast(code === -1743
            ? t("Allow Automation → Shortcuts Events for Hammerspoon 2", "請允許 Hammerspoon 2 的「自動化 → Shortcuts Events」權限")
            : t("Shortcut failed. Try scanning again.", "捷徑執行失敗，請嘗試重新掃描。"), 2.6);
        return;
    }
    const result = res.result;
    if (output === "ignore" || typeof result !== "string" || !result.trim()) {
        showToast(t("Shortcut completed", "捷徑執行完成"));
        return;
    }
    let reason;
    if (output === "copy") {
        if (state.fallbackPollTimer) {
            reason = t("Reading a new selection. Not copied.", "正在讀取新選字，未自動複製。");
        } else if (!Number.isFinite(before) || pasteboardChangeCount() !== before) {
            reason = t("Clipboard changed or unavailable. Not copied.", "剪貼簿已變更或無法確認，未自動複製。");
        } else if (copyResult(result)) {
            showToast(t("Shortcut result copied", "已複製捷徑結果"));
            return;
        } else reason = t("Copy failed. Try again below.", "複製失敗，請按下方按鈕重試。");
    }
    showShortcutPreview(shortcutItem.name, result, reason);
}

function revealInFinder(pathStr) {
    const expanded = expandTilde(pathStr);
    hs.task
        .runAsync("/usr/bin/open", ["-R", expanded])
        .catch(() => showToast(t("Path not found: ", "找不到路徑：") + truncateLabel(pathStr, 36)));
}

function copyAsMarkdownAction(session) {
    const finish = (html, plain) => {
        const md = html ? htmlToMarkdown(html) : (plain || session.text || "");
        if (!md) {
            showToast(t("Nothing to convert", "沒有可轉換的文字"));
            return;
        }
        hs.pasteboard.writeString(md);
        showToast(t("Copied as Markdown", "已複製為 Markdown"));
    };

    if (session.html) {
        finish(session.html, session.text);
        return;
    }

    const targetApp = session.targetApp;
    const beforeCount = hs.pasteboard.changeCount;
    sendKeyToApp(["cmd"], "c", targetApp, 0.04);
    hs.timer.doAfter(0.18, () => {
        if (hs.pasteboard.changeCount !== beforeCount) {
            const html = hs.pasteboard.readHTML();
            const plain = hs.pasteboard.readString();
            finish(html, plain);
        } else {
            finish(null, session.text);
        }
    });
}

function pastePlainTextAction(targetApp) {
    const plain = hs.pasteboard.readString();
    if (plain === null || plain === undefined || plain.length === 0) {
        showToast(t("Clipboard has no text", "剪貼簿目前沒有文字"));
        return;
    }
    const restoreIfUnchanged = writeTemporaryText(plain);
    if (!restoreIfUnchanged) return;
    sendKeyToApp(["cmd"], "v", targetApp, 0.05);
    hs.timer.doAfter(0.28, restoreIfUnchanged);
}

// ---------------------------------------------------------------------------
// Selection Capture (AX API + Optional Clipboard Fallback)
// ---------------------------------------------------------------------------

function readSelectionViaAX() {
    try {
        const el = hs.ax.focusedElement();
        if (!el) return null;
        const text = el.attributeValue("AXSelectedText");
        if (typeof text === "string" && text.trim().length > 0) {
            return text;
        }
    } catch (_) {}
    return null;
}

function isCursorOverChrome(pos) {
    try {
        if (!pos) return false;
        const el = hs.ax.elementAtPoint(new HSPoint(pos.x, pos.y));
        if (!el) return false;
        const role = el.attributeValue("AXRole");
        if (role && NON_TEXT_AX_ROLES.has(role)) return true;
    } catch (_) {}
    return false;
}

function appPID(app) {
    try {
        const pid = app && app.pid;
        return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch (_) {
        return null;
    }
}

function isCaptureTargetActive(app) {
    try {
        return !!(app && app.isRunning && app.isActive);
    } catch (_) {
        return false;
    }
}

function captureSelection(pos, allowClipboardFallback, callback, downPos, targetApp) {
    stopTimer("fallbackPollTimer");
    // Cancellation is not an empty selection: callback(null) opens the hotkey menu.
    if (!isCaptureTargetActive(targetApp)) return;
    const bundleID = targetApp.bundleID;

    if (isSystemExcludedApp(bundleID)) {
        console.log("[PopMenu] Skipped protected system app: " + bundleID);
        callback(null);
        return;
    }

    const axText = readSelectionViaAX();
    if (!isCaptureTargetActive(targetApp)) return;
    if (axText) {
        callback({ text: axText, html: null, targetApp, pos });
        return;
    }

    if (!allowClipboardFallback) {
        callback(null);
        return;
    }
    if (!state.settings.useClipboardFallback) {
        console.log("[PopMenu] Clipboard fallback disabled for app: " + bundleID);
        callback(null);
        return;
    }
    if (!hs.permissions.checkEventPosting()) {
        console.log("[PopMenu] Missing Event Posting permission; cannot use Cmd+C fallback for app: " + bundleID);
        callback(null);
        return;
    }
    if (bundleID && (state.settings.noClipboardFallbackApps || []).includes(bundleID)) {
        console.log("[PopMenu] App in noClipboardFallbackApps: " + bundleID);
        callback(null);
        return;
    }
    const chromeCheckPos = downPos || pos;
    if (isCursorOverChrome(chromeCheckPos)) {
        console.log("[PopMenu] Skipped fallback: cursor started over non-text AX role in " + bundleID);
        callback(null);
        return;
    }

    const savedItems = snapshotPasteboard();
    const beforeCount = hs.pasteboard.changeCount;
    if (!isCaptureTargetActive(targetApp)) return;
    hs.eventtap.keyStroke(["cmd"], "c", targetApp);

    // Poll every 25 ms up to 250 ms (stops immediately once pasteboard updates)
    const maxAttempts = 10;
    let attempts = 0;
    const poll = () => {
        state.fallbackPollTimer = null;
        if (!isCaptureTargetActive(targetApp)) return;
        attempts += 1;
        if (hs.pasteboard.changeCount !== beforeCount) {
            const text = hs.pasteboard.readString();
            const html = hs.pasteboard.readHTML();
            if (!isCaptureTargetActive(targetApp)) return;
            restorePasteboard(savedItems);
            if (typeof text === "string" && text.trim().length > 0) {
                callback({ text, html, targetApp, pos });
                return;
            }
            console.log("[PopMenu] Clipboard changed but empty/whitespace in " + bundleID);
            callback(null);
            return;
        }
        if (attempts >= maxAttempts) {
            console.log("[PopMenu] Clipboard fallback timed out (250 ms) in " + bundleID);
            callback(null);
            return;
        }
        state.fallbackPollTimer = hs.timer.doAfter(0.025, poll);
    };
    state.fallbackPID = appPID(targetApp);
    state.fallbackPollTimer = hs.timer.doAfter(0.025, poll);
}

// ---------------------------------------------------------------------------
// Native Dropdown Menu Builder (Dynamic, Respects UI Toggles & Custom Order)
// ---------------------------------------------------------------------------

function buildSingleActionMenuItem(id, ctx) {
    const { text, session, targetApp, detectedURL, detectedEmail, detectedPath } = ctx;

    switch (id) {
        case "hex_rgb":
        case "unix_local": {
            const result = id === "hex_rgb" ? hexToRGB(text) : unixToLocalTime(text);
            if (!result) return null;
            return {
                title: actionLabel(ACTION_DEF_MAP[id]) + t(": ", "：") + result,
                icon: actionIcon(id),
                fn: () => {
                    if (!copyResult(result)) showToast(t("Copy failed", "複製失敗"));
                },
            };
        }

        case "openlink":
            if (!detectedURL) return null;
            return {
                title: t(
                    `Open Link: ${truncateLabel(detectedURL.replace(/^https?:\/\//i, ""), 26)}`,
                    `開啟連結：${truncateLabel(detectedURL.replace(/^https?:\/\//i, ""), 26)}`
                ),
                icon: actionIcon(id),
                shortcut: "O",
                fn: () => hs.urlevent.openURL(detectedURL),
            };

        case "openmail":
            if (!detectedEmail) return null;
            return {
                title: t(
                    `Send Email: ${truncateLabel(detectedEmail, 26)}`,
                    `寄送郵件：${truncateLabel(detectedEmail, 26)}`
                ),
                icon: actionIcon(id),
                fn: () => hs.urlevent.openURL("mailto:" + detectedEmail),
            };

        case "revealfile":
            if (!detectedPath) return null;
            return {
                title: t(
                    `Reveal in Finder: ${truncateLabel(detectedPath, 24)}`,
                    `在 Finder 中顯示：${truncateLabel(detectedPath, 24)}`
                ),
                icon: actionIcon(id),
                shortcut: "F",
                fn: () => revealInFinder(detectedPath),
            };

        case "search":
            return {
                title: t(
                    `Search: ${truncateLabel(text, 22)}`,
                    `搜尋：${truncateLabel(text, 22)}`
                ),
                icon: actionIcon(id),
                shortcut: "S",
                fn: () =>
                    hs.urlevent.openURL(
                        (state.settings.searchEngineURL || "https://www.google.com/search?q=") +
                            encodeQuery(text.trim())
                    ),
            };

        case "copy":
            return {
                title: t("Copy", "複製"),
                icon: actionIcon(id),
                shortcut: "C",
                fn: () => {
                    hs.pasteboard.writeString(text);
                    sendKeyToApp(["cmd"], "c", targetApp, 0.04);
                },
            };

        case "cut":
            return {
                title: t("Cut", "剪下"),
                icon: actionIcon(id),
                shortcut: "X",
                fn: () => sendKeyToApp(["cmd"], "x", targetApp, 0.04),
            };

        case "copy_markdown":
            return {
                title: t("Copy as Markdown", "複製為 Markdown"),
                icon: actionIcon(id),
                shortcut: "M",
                fn: () => copyAsMarkdownAction(session),
            };

        case "paste":
            return {
                title: t("Paste", "貼上"),
                icon: actionIcon(id),
                shortcut: "V",
                fn: () => sendKeyToApp(["cmd"], "v", targetApp, 0.04),
            };

        case "paste_plain":
            return {
                title: t("Paste as Plain Text", "純文字貼上"),
                icon: actionIcon(id),
                shortcut: "P",
                fn: () => pastePlainTextAction(targetApp),
            };

        case "bob":
            return {
                title: t("Bob Translate", "Bob 翻譯"),
                icon: actionIcon(id),
                shortcut: "B",
                fn: () => translateWithBob(text),
            };

        case "easydict":
            return {
                title: t("Easydict Translate", "Easydict 翻譯"),
                icon: actionIcon(id),
                shortcut: "E",
                fn: () => translateWithEasydict(text),
            };

        case "dictionary":
            return {
                title: t("Dictionary", "字典查詢"),
                icon: actionIcon(id),
                shortcut: "D",
                fn: () => lookupInDictionary(text),
            };

        case "douban":
            return {
                title: t("Douban Search", "豆瓣搜尋"),
                icon: actionIcon(id),
                fn: () =>
                    hs.urlevent.openURL(
                        "https://www.douban.com/search?q=" + encodeQuery(text.trim())
                    ),
            };

        case "douban_movie":
            return {
                title: t("Douban Movie", "豆瓣電影搜尋"),
                icon: actionIcon(id),
                fn: () =>
                    hs.urlevent.openURL(
                        "https://search.douban.com/movie/subject_search?search_text=" +
                            encodeQuery(text.trim())
                    ),
            };

        case "douban_book":
            return {
                title: t("Douban Book", "豆瓣讀書搜尋"),
                icon: actionIcon(id),
                fn: () =>
                    hs.urlevent.openURL(
                        "https://search.douban.com/book/subject_search?search_text=" +
                            encodeQuery(text.trim())
                    ),
            };

        case "zh_convert":
            return {
                title: t("Chinese Converter", "簡繁轉換器"),
                icon: actionIcon(id),
                menu: [
                    {
                        title: t("To Traditional (Replace)", "轉為繁體（替換選字）"),
                        fn: () => {
                            convertChinese(text, false)
                                .then((res) => replaceSelection(res, targetApp))
                                .catch((err) => showToast(t("Conversion failed: ", "轉換失敗：") + err.message));
                        },
                    },
                    {
                        title: t("To Simplified (Replace)", "轉為簡體（替換選字）"),
                        fn: () => {
                            convertChinese(text, true)
                                .then((res) => replaceSelection(res, targetApp))
                                .catch((err) => showToast(t("Conversion failed: ", "轉換失敗：") + err.message));
                        },
                    },
                    { title: "-" },
                    {
                        title: t("To Traditional & Copy", "轉為繁體並複製"),
                        fn: () => {
                            convertChinese(text, false)
                                .then((res) => {
                                    hs.pasteboard.writeString(res);
                                    showToast(t("Converted to Traditional & copied", "已轉為繁體並複製"));
                                })
                                .catch((err) => showToast(t("Conversion failed: ", "轉換失敗：") + err.message));
                        },
                    },
                    {
                        title: t("To Simplified & Copy", "轉為簡體並複製"),
                        fn: () => {
                            convertChinese(text, true)
                                .then((res) => {
                                    hs.pasteboard.writeString(res);
                                    showToast(t("Converted to Simplified & copied", "已轉為簡體並複製"));
                                })
                                .catch((err) => showToast(t("Conversion failed: ", "轉換失敗：") + err.message));
                        },
                    },
                ],
            };

        case "case_convert":
            return {
                title: t("Change Case", "大小寫轉換"),
                icon: actionIcon(id),
                menu: [
                    {
                        title: t("UPPERCASE", "大寫 (UPPERCASE)"),
                        fn: () => replaceSelection(text.toUpperCase(), targetApp),
                    },
                    {
                        title: t("lowercase", "小寫 (lowercase)"),
                        fn: () => replaceSelection(text.toLowerCase(), targetApp),
                    },
                    {
                        title: t("Capitalize Words", "首字母大寫 (Capitalize Words)"),
                        fn: () => replaceSelection(toCapitalizeWords(text), targetApp),
                    },
                ],
            };

        case "word_count": {
            const stats = computeWordStats(text);
            return {
                title: t(
                    `Word Count: ${stats.totalWords} words (${stats.charsAll} chars)`,
                    `字數統計：${stats.totalWords} 字（${stats.charsAll} 字元）`
                ),
                icon: actionIcon(id),
                fn: () => {
                    const detail = t(
                        `Words: ${stats.totalWords} (CJK ${stats.cjkCount} / Latin ${stats.latinCount})\nChars: ${stats.charsAll} (no spaces ${stats.charsNoSpace})\nLines: ${stats.lines}`,
                        `字數：${stats.totalWords}（中文 ${stats.cjkCount} / 英文詞 ${stats.latinCount}）\n字元：${stats.charsAll}（不含空白 ${stats.charsNoSpace}）\n行數：${stats.lines}`
                    );
                    hs.pasteboard.writeString(detail);
                    showToast(detail, 3.0);
                },
            };
        }

        case "shortcuts": {
            const enabled = Array.isArray(state.settings.enabledShortcuts)
                ? state.settings.enabledShortcuts
                : [];
            if (enabled.length === 0) return null;
            return {
                title: t("macOS Shortcuts", "macOS 捷徑"),
                icon: actionIcon(id),
                menu: enabled.map((sc) => ({
                    title: sc.name,
                    fn: () => runMacShortcut(sc, text),
                })),
            };
        }

        default:
            return null;
    }
}

function currentActionMap() {
    return new Map(getActionDefs(state.settings).map(def => [def.id, def]));
}

function customSearchItem(def, text) {
    return {
        title: actionLabel(def),
        icon: def.icon(),
        fn: () => {
            const url = buildSearchURL(def.urlTemplate, text);
            try {
                if (url && hs.urlevent.openURL(url) !== false) return;
            } catch (_) { /* Exceptions may contain the full search URL. */ }
            showToast(t("Unable to open custom search", "無法開啟自訂搜尋"));
        },
    };
}

function groupedMenuItems(entries) {
    const items = [];
    let previous;
    for (const { def, item } of entries) {
        if (items.length && previous !== def.group) items.push({ title: "-" });
        items.push(item);
        previous = def.group;
    }
    return items;
}

function arrangeMenu(pinned, remaining, compact) {
    const items = [];
    function append(section) {
        if (!section.length) return;
        if (items.length) items.push({ title: "-" });
        items.push(...section);
    }
    if (!compact) {
        append(pinned);
        append(groupedMenuItems(remaining));
        return items;
    }
    const smart = [], singles = [], submenus = [];
    for (const entry of remaining) {
        if (entry.def.smart) smart.push(entry.item);
        else if (entry.item.menu) submenus.push(entry.item);
        else singles.push(entry);
    }
    append(pinned.length ? pinned : singles.splice(0, 3).map(entry => entry.item));
    append(smart);
    if (singles.length) submenus.unshift({ title: t("More Actions", "更多動作"), menu: groupedMenuItems(singles) });
    append(submenus);
    return items;
}

function buildPopupMenu(session) {
    const text = (session && session.text) || "";
    const hasText = text.trim().length > 0;
    const targetApp = (session && session.targetApp) || hs.application.frontmost();
    const items = [];
    const enabledMap = state.settings.actionEnabled || {};
    const order = state.settings.actionOrder || [];

    if (hasText) {
        const ctx = {
            text,
            session,
            targetApp,
            detectedURL: detectURL(text),
            detectedEmail: detectEmail(text),
            detectedPath: detectExistingFilePath(text),
        };

        const definitions = currentActionMap();
        const pins = state.settings.pinnedActionIds;
        const pinned = new Map();
        const remaining = [];
        for (const id of order) {
            const def = definitions.get(id);
            if (!def || enabledMap[id] === false) continue;
            const item = def.group === "custom" ? customSearchItem(def, text) : buildSingleActionMenuItem(id, ctx);
            if (!item) continue;
            if (pins.includes(id)) pinned.set(id, item);
            else remaining.push({ def, item });
        }
        const compact = state.settings.menuMode === "compact";
        items.push(...arrangeMenu(pins.map(id => pinned.get(id)).filter(Boolean), remaining, compact));
        if (items.length === 0) {
            const title = compact && order.some(id => enabledMap[id] !== false)
                ? t("(No applicable actions)", "（沒有適用的動作）")
                : t("(All actions are disabled)", "（所有動作皆已停用）");
            items.push({ title, disabled: true });
        }
    } else {
        items.push({ title: t("(No text selected)", "（未偵測到選取文字）"), disabled: true });
        const pasteIds = order.filter((id) =>
            (id === "paste" || id === "paste_plain") && enabledMap[id] !== false
        );
        if (pasteIds.length) items.push({ title: "-" });
        pasteIds.forEach((id) => items.push(buildSingleActionMenuItem(id, { targetApp })));
    }

    items.push({ title: "-" });
    items.push({
        title: t(...PREFERENCES_LABEL),
        icon: makeSymbolIcon("slider.horizontal.3"),
        fn: () => openPreferencesWindow(),
    });
    return items;
}

function openPopupMenu(session) {
    if (!state.popupMenuBar) return;
    hideBadge();
    state.menuOpen = true;
    const entries = buildPopupMenu(session);
    try {
        state.popupMenuBar.popUpMenu(entries);
    } catch (err) {
        console.log("[PopMenu] popUpMenu error: " + err);
    } finally {
        hs.timer.doAfter(0.15, () => {
            state.menuOpen = false;
        });
    }
}

// ---------------------------------------------------------------------------
// High-Visibility Floating Pill Badge (Dual-Contrast Rim + Crisp Vector Icon)
// ---------------------------------------------------------------------------

function buildBadgeElements(isHover) {
    const themeKey = state.settings.badgeTheme || "blue";
    const theme = BADGE_THEMES[themeKey] || BADGE_THEMES.blue;
    const iconType = state.settings.badgeIcon || "menu";

    const elements = [
        // 0: Soft dark drop halo (keeps badge clearly separated over bright/white backgrounds)
        {
            type: "rectangle",
            action: "fill",
            frame: { x: 1, y: 2.5, w: BADGE_WIDTH - 2, h: BADGE_HEIGHT - 3 },
            roundedRectRadii: { xRadius: 9, yRadius: 9 },
            fillColor: { red: 0, green: 0, blue: 0, alpha: 0.36 },
        },
        // 1: Vibrant gradient pill with crisp bright white rim (pops over dark & light text alike)
        {
            id: "pill",
            type: "rectangle",
            action: "strokeAndFill",
            frame: { x: 2, y: 1, w: BADGE_WIDTH - 4, h: BADGE_HEIGHT - 4 },
            roundedRectRadii: { xRadius: 8, yRadius: 8 },
            fillGradient: "linear",
            fillGradientAngle: 135,
            fillGradientColors: isHover ? theme.hover : theme.normal,
            strokeColor: theme.stroke,
            strokeWidth: theme.strokeWidth,
            trackMouseEnterExit: true,
            trackMouseDown: true,
            trackMouseUp: true,
        },
    ];

    const white = { white: 1, alpha: 0.98 };
    const cx = BADGE_WIDTH / 2;
    const cy = (BADGE_HEIGHT - 2) / 2;

    if (iconType === "sparkle") {
        // Crisp 4-point star (✦)
        elements.push({
            type: "segments",
            action: "fill",
            fillColor: white,
            closed: true,
            coordinates: [
                { x: cx, y: cy - 7.5 },
                { x: cx + 2.2, y: cy - 2.2 },
                { x: cx + 7.5, y: cy },
                { x: cx + 2.2, y: cy + 2.2 },
                { x: cx, y: cy + 7.5 },
                { x: cx - 2.2, y: cy + 2.2 },
                { x: cx - 7.5, y: cy },
                { x: cx - 2.2, y: cy - 2.2 },
            ],
        });
    } else if (iconType === "bolt") {
        // Crisp lightning bolt (⚡)
        elements.push({
            type: "segments",
            action: "fill",
            fillColor: white,
            closed: true,
            coordinates: [
                { x: cx + 1.5, y: cy - 7.2 },
                { x: cx - 5.2, y: cy + 0.8 },
                { x: cx - 0.5, y: cy + 0.8 },
                { x: cx - 1.8, y: cy + 7.2 },
                { x: cx + 5.2, y: cy - 1.0 },
                { x: cx + 0.6, y: cy - 1.0 },
            ],
        });
    } else {
        // Default "menu": 3 crisp rounded horizontal bars (unmistakable menu trigger, never confused with text)
        elements.push(
            {
                type: "rectangle",
                action: "fill",
                frame: { x: cx - 7.5, y: cy - 5.3, w: 15, h: 2.3 },
                roundedRectRadii: { xRadius: 1.15, yRadius: 1.15 },
                fillColor: white,
            },
            {
                type: "rectangle",
                action: "fill",
                frame: { x: cx - 7.5, y: cy - 1.15, w: 12.2, h: 2.3 },
                roundedRectRadii: { xRadius: 1.15, yRadius: 1.15 },
                fillColor: white,
            },
            {
                type: "rectangle",
                action: "fill",
                frame: { x: cx - 7.5, y: cy + 3.0, w: 9.2, h: 2.3 },
                roundedRectRadii: { xRadius: 1.15, yRadius: 1.15 },
                fillColor: white,
            }
        );
    }

    return elements;
}

function rebuildBadgeAppearance(isHover = false) {
    if (!state.badgeCanvas) return;
    try {
        state.badgeCanvas.replaceElements(buildBadgeElements(isHover));
    } catch (_) {}
}

function ensureBadgeCanvas() {
    if (state.badgeCanvas) return state.badgeCanvas;

    const c = hs.canvas.create({ x: 0, y: 0, w: BADGE_WIDTH, h: BADGE_HEIGHT });
    try {
        c.level("popUpMenu");
    } catch (_) {
        try {
            c.level("floating");
        } catch (_) {}
    }
    try {
        c.behaviorList(["canJoinAllSpaces", "fullScreenAuxiliary"]);
    } catch (_) {}
    c.clickActivating(false);

    c.appendElements(buildBadgeElements(false));

    c.mouseCallback((canvas, message, id) => {
        if (id !== "pill") return;

        if (message === "mouseEnter") {
            stopTimer("autoHideTimer");
            rebuildBadgeAppearance(true);

            stopTimer("hoverTimer");
            const delay = Number(state.settings.hoverOpenDelay) || 0.07;
            state.hoverTimer = hs.timer.doAfter(delay, () => {
                state.hoverTimer = null;
                if (state.badgeShowing && state.session) {
                    openPopupMenu(state.session);
                }
            });
        } else if (message === "mouseExit") {
            stopTimer("hoverTimer");
            rebuildBadgeAppearance(false);
            scheduleBadgeAutoHide(2.2);
        } else if (message === "mouseUp") {
            stopTimer("hoverTimer");
            if (state.session) {
                openPopupMenu(state.session);
            }
        }
    });

    state.badgeCanvas = c;
    return c;
}

function scheduleBadgeAutoHide(seconds) {
    const secs = typeof seconds === "number" ? seconds : state.settings.badgeAutoHideSeconds || 4.5;
    stopTimer("autoHideTimer");
    state.autoHideTimer = hs.timer.doAfter(secs, () => {
        state.autoHideTimer = null;
        hideBadge();
    });
}

function showBadgeNearCursor(session, autoHideOverride) {
    if (!session || !session.text) return;
    state.session = session;

    const cursor = hs.mouse.absolutePosition();
    const screen = hs.mouse.getCurrentScreen() || hs.screen.main() || hs.screen.primary();
    const sf = screen ? screen.frame : { x: 0, y: 0, w: 1440, h: 900 };

    let x = cursor.x + 14;
    let y = cursor.y - BADGE_HEIGHT - 10;

    if (x + BADGE_WIDTH > sf.x + sf.w - 8) {
        x = cursor.x - BADGE_WIDTH - 14;
    }
    if (x < sf.x + 8) x = sf.x + 8;
    if (y < sf.y + 8) y = cursor.y + 16;
    if (y + BADGE_HEIGHT > sf.y + sf.h - 8) {
        y = sf.y + sf.h - BADGE_HEIGHT - 8;
    }

    const canvas = ensureBadgeCanvas();
    const rect = { x: Math.round(x), y: Math.round(y), w: BADGE_WIDTH, h: BADGE_HEIGHT };
    state.badgeFrame = rect;

    rebuildBadgeAppearance(false);
    canvas.setFrame(rect);
    canvas.show(0.1);
    state.badgeShowing = true;

    scheduleBadgeAutoHide(autoHideOverride);
}

function hideBadge() {
    stopTimer("autoHideTimer");
    stopTimer("hoverTimer");
    if (state.badgeCanvas && state.badgeShowing) {
        try {
            state.badgeCanvas.hide(0.08);
        } catch (_) {}
    }
    state.badgeShowing = false;
    state.badgeFrame = null;
}

// ---------------------------------------------------------------------------
// Native Preferences window (hs.ui.window)
// ---------------------------------------------------------------------------

function closePreferencesWindow(destroy = false) {
    if (!state.prefsWindow) return;
    if (!destroy) {
        try {
            state.prefsWindow.hide();
        } catch (_) {}
        return;
    }
    const window = state.prefsWindow;
    state.prefsWindow = null;
    state.prefsView = null;
    try {
        window.destroy();
    } catch (_) {}
}

function writeTextFileUTF8(filePath, content) {
    const script = `
        ObjC.import("Foundation");
        const path = ${JSON.stringify(filePath)};
        const text = ${JSON.stringify(content)};
        const nsStr = $.NSString.stringWithString(text);
        nsStr.writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null);
    `;
    return hs.osascript.javascript(script).then((res) => !!(res && res.success && res.result));
}

function readTextFileUTF8(filePath) {
    const script = `
        ObjC.import("Foundation");
        const path = ${JSON.stringify(filePath)};
        const nsStr = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
        nsStr ? ObjC.unwrap(nsStr) : null;
    `;
    return hs.osascript.javascript(script).then((res) =>
        res && res.success && typeof res.result === "string" ? res.result : null
    );
}

function setPrefsWindowLevel(level) {
    try {
        if (state.prefsWindow && typeof state.prefsWindow.level === "function") {
            state.prefsWindow.level(level);
        }
    } catch (_) {}
}

function reactivateHammerspoon() {
    try {
        const hsApp = hs.application.matchingBundleID("net.tenshu.Hammerspoon-2");
        if (hsApp) hsApp.activate();
    } catch (_) {}
}

function runAppleScriptSubprocess(script) {
    return new Promise((resolve) => {
        let stdout = "";
        let stderr = "";
        try {
            const task = hs.task.create(
                "/usr/bin/osascript",
                ["-e", script],
                (exitCode) => {
                    resolve({
                        success: exitCode === 0,
                        result: stdout.trim(),
                        error: stderr.trim() || (exitCode === 0 ? "" : `exit ${exitCode}`),
                    });
                },
                null,
                (stream, data) => {
                    if (stream === "stdout") stdout += data;
                    else stderr += data;
                }
            );
            task.start();
        } catch (err) {
            resolve({ success: false, result: "", error: String(err) });
        }
    });
}

function exportSettingsToFile() {
    const promptText = t("Export PopMenu Preferences", "匯出 PopMenu 偏好設定");
    const script = `
        activate
        try
            set f to choose file name with prompt "${escapeAppleScriptString(promptText)}" default name "popmenu-settings.json"
            return POSIX path of f
        on error number -128
            return ""
        end try
    `;
    setPrefsWindowLevel("normal");
    return runAppleScriptSubprocess(script)
        .then((res) => {
            if (!res || !res.success) {
                const detail = res && res.error ? res.error : "unknown error";
                console.log("[PopMenu] exportSettings dialog failed: " + detail);
                return {
                    ok: false,
                    error: t("Unable to open save dialog: ", "無法開啟儲存對話框：") + truncateLabel(detail, 48),
                    settings: state.settings,
                };
            }
            const filePath = String(res.result || "").trim();
            if (!filePath) {
                return { ok: false, canceled: true, settings: state.settings };
            }
            const json = JSON.stringify(state.settings, null, 2);
            return writeTextFileUTF8(filePath, json).then((written) => {
                if (!written) {
                    return { ok: false, error: t("Failed to write file", "寫入檔案失敗"), settings: state.settings };
                }
                const fileName = filePath.split("/").pop() || filePath;
                return { ok: true, path: filePath, fileName, settings: state.settings };
            });
        })
        .catch((err) => ({ ok: false, error: t("Export failed: ", "匯出失敗：") + err, settings: state.settings }))
        .finally(() => {
            setPrefsWindowLevel("floating");
            reactivateHammerspoon();
        });
}

function importSettingsFromFile(isCurrent) {
    const window = state.prefsWindow;
    const promptText = t("Select a PopMenu settings file (JSON) to import", "選擇要匯入的 PopMenu 設定檔（JSON）");
    const script = `
        activate
        try
            set f to choose file with prompt "${escapeAppleScriptString(promptText)}" of type {"public.json", "json", "public.plain-text"}
            return POSIX path of f
        on error number -128
            return ""
        end try
    `;
    setPrefsWindowLevel("normal");
    return runAppleScriptSubprocess(script)
        .then((res) => {
            if (!res || !res.success) {
                const detail = res && res.error ? res.error : "unknown error";
                console.log("[PopMenu] importSettings dialog failed: " + detail);
                return {
                    ok: false,
                    error: t("Unable to open file picker: ", "無法開啟選檔對話框：") + truncateLabel(detail, 48),
                    settings: state.settings,
                };
            }
            const filePath = String(res.result || "").trim();
            if (!filePath || !isCurrent()) {
                return { ok: false, canceled: true, settings: state.settings };
            }
            return readTextFileUTF8(filePath).then((raw) => {
                if (!isCurrent()) return { ok: false, canceled: true };
                if (raw === null) {
                    return { ok: false, error: t("Failed to read file", "讀取檔案失敗"), settings: state.settings };
                }
                if (!raw.trim()) {
                    return { ok: false, error: t("Settings file is empty", "設定檔是空的"), settings: state.settings };
                }
                let parsed;
                try {
                    parsed = JSON.parse(raw);
                } catch (_) {
                    return { ok: false, error: t("File is not valid JSON", "檔案不是有效的 JSON 格式"), settings: state.settings };
                }
                if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
                    return { ok: false, error: t("Settings file is not a valid JSON object", "設定檔內容不是有效的 JSON 物件"), settings: state.settings };
                }
                const knownKeys = new Set(Object.keys(createDefaultSettings()));
                const hasKnownKey = Object.keys(parsed).some((k) => knownKeys.has(k));
                if (!hasKnownKey) {
                    return { ok: false, error: t("No recognized PopMenu settings keys found", "找不到可識別的 PopMenu 設定欄位"), settings: state.settings };
                }
                if (parsed.customSearches !== undefined) {
                    const { invalidIndexes } = normalizeCustomSearches(parsed.customSearches);
                    if (!Array.isArray(parsed.customSearches) || invalidIndexes.length) {
                        const at = invalidIndexes.length ? `[${invalidIndexes[0]}]` : "";
                        return { ok: false, error: t("Invalid customSearches", "無效的 customSearches") + at };
                    }
                }
                if (parsed.pinnedActionIds !== undefined && (!Array.isArray(parsed.pinnedActionIds) ||
                    parsed.pinnedActionIds.some(id => typeof id !== "string" || !id.trim()))) {
                    return { ok: false, error: t("Invalid pinnedActionIds", "無效的 pinnedActionIds") };
                }
                if (parsed.menuMode !== undefined && !MENU_MODES.includes(parsed.menuMode)) {
                    return { ok: false, error: t("Invalid menuMode", "無效的 menuMode") };
                }
                if (parsed.enabledShortcuts !== undefined) {
                    if (!Array.isArray(parsed.enabledShortcuts)) {
                        return { ok: false, error: t("Invalid enabledShortcuts", "無效的 enabledShortcuts") };
                    }
                    const invalid = parsed.enabledShortcuts.findIndex(item =>
                        item?.output !== undefined && !SHORTCUT_OUTPUTS.includes(item.output));
                    if (invalid >= 0) return { ok: false, error: t("Invalid ", "無效的 ") + `enabledShortcuts[${invalid}].output` };
                }
                const imported = mergeSettings(parsed);
                invalidateShortcutOutput();
                state.settings = imported;
                saveSettings();
                if (!state.settings.enabled) hideBadge();
                rebuildBadgeAppearance(false);
                refreshStatusBar();
                updatePrefsWindowTitle();
                const fileName = filePath.split("/").pop() || filePath;
                return { ok: true, path: filePath, fileName, settings: state.settings };
            });
        })
        .catch((err) => ({ ok: false, error: t("Import failed: ", "匯入失敗：") + err, settings: state.settings }))
        .finally(() => {
            if (window === state.prefsWindow) setPrefsWindowLevel("floating");
            if (isCurrent()) reactivateHammerspoon();
        });
}

function updatePrefsWindowTitle() {
    try {
        if (state.prefsWindow && typeof state.prefsWindow.windowTitle === "function") {
            state.prefsWindow.windowTitle(t("PopMenu Preferences", "PopMenu 偏好設定"));
        }
    } catch (_) {}
}

const PREFERENCE_KEYS = new Set([
    "enabled",
    "useClipboardFallback",
    "hoverOpenDelay",
    "badgeAutoHideSeconds",
    "badgeTheme",
    "badgeIcon",
    "showMenuBarIcon",
    "language",
    "uiFontSize",
    "uiDensity",
    "menuMode",
    "zhConverterEngine",
    "updateCheckMode",
    "autoBadgeExcludedApps",
]);

function createPreferencesController(deps) {
    const currentState = deps.state;
    const actionDefs = () => getActionDefs(currentState.settings, deps.actionDefs);
    const knownAction = id => currentState.settings.actionOrder.includes(id);
    const persist = deps.saveSettings;
    const makeDefaults = deps.defaults;

    function save() {
        persist();
        return currentState.settings;
    }

    function setPreference(key, value) {
        if (!PREFERENCE_KEYS.has(key)) return currentState.settings;
        if (key === "uiDensity" && !DENSITIES.includes(value)) return currentState.settings;
        if (key === "menuMode" && !MENU_MODES.includes(value)) return currentState.settings;
        if (key === "badgeTheme" && (typeof value !== "string" || !Object.prototype.hasOwnProperty.call(BADGE_THEMES, value))) return currentState.settings;
        if (key === "badgeIcon" && !BADGE_ICONS.includes(value)) return currentState.settings;
        if (key === "language" && !["en", "zh-Hant"].includes(value)) return currentState.settings;
        if (key === "autoBadgeExcludedApps") {
            if (!Array.isArray(value)) return currentState.settings;
            value = normalizeAutoBadgeExcludedApps(value);
        }
        if (key === "uiFontSize") {
            const n = Math.round(Number(value));
            if (!Number.isFinite(n)) return currentState.settings;
            value = Math.min(18, Math.max(12, n));
        }
        if (key === "zhConverterEngine" && !["auto", "opencc", "macos"].includes(value)) {
            return currentState.settings;
        }
        if (key === "updateCheckMode" && !["manual", "auto"].includes(value)) {
            return currentState.settings;
        }

        currentState.settings[key] = value;
        if (key === "enabled" && !value) deps.hideBadge();
        if (key === "badgeTheme" || key === "badgeIcon") deps.rebuildBadgeAppearance(false);
        if (key === "language") deps.updateWindowTitle();
        save();
        deps.refreshStatusBar();
        return currentState.settings;
    }

    function setActionEnabled(id, enabled) {
        if (!knownAction(id)) return currentState.settings;
        if (id === "shortcuts" && !enabled) deps.invalidateShortcutOutput?.();
        currentState.settings.actionEnabled[id] = !!enabled;
        return save();
    }

    function moveAction(id, delta) {
        if (!knownAction(id)) return currentState.settings;
        const order = [...currentState.settings.actionOrder];
        const index = order.indexOf(id);
        const target = index + Number(delta || 0);
        if (index >= 0 && target >= 0 && target < order.length && target !== index) {
            const [item] = order.splice(index, 1);
            order.splice(target, 0, item);
            currentState.settings.actionOrder = order;
            save();
        }
        return currentState.settings;
    }

    function enableAllActions() {
        for (const id of currentState.settings.actionOrder) currentState.settings.actionEnabled[id] = true;
        return save();
    }

    function saveAction(id) {
        save();
        return { ok: true, id };
    }

    function saveCustomSearch(input) {
        const settings = currentState.settings;
        const searches = settings.customSearches;
        const name = typeof input?.name === "string" ? input.name.trim() : "";
        let id = input?.id;
        const existing = searches.find(item => item.id === id);
        if (id !== undefined && !existing) return { ok: false, error: "missing" };
        const names = builtInNames(deps.actionDefs);
        if (existing?.name === name && LEGACY_SEARCH_NAMES.has(name.toLowerCase())) names.delete(name.toLowerCase());
        for (const item of searches) if (item !== existing) names.add(item.name.toLowerCase());
        const error = searchNameError(name, names);
        if (error) return { ok: false, error };
        const { urlTemplate } = input;
        const result = validateSearchTemplate(urlTemplate);
        if (!result.ok) return result;
        if (existing) {
            if (existing.name === name && existing.urlTemplate === urlTemplate) return { ok: true, id };
            Object.assign(existing, { name, urlTemplate });
        } else {
            let number = 1;
            while (settings.actionEnabled[`custom:${number}`] !== undefined) number++;
            id = `custom:${number}`;
            searches.push({ id, name, urlTemplate });
            settings.actionOrder.push(id);
            settings.actionEnabled[id] = true;
        }
        return saveAction(id);
    }

    function removeCustomSearch(id) {
        const settings = currentState.settings;
        const index = settings.customSearches.findIndex(item => item.id === id);
        if (index < 0) return { ok: false, error: "missing" };
        settings.customSearches.splice(index, 1);
        settings.actionOrder = settings.actionOrder.filter(value => value !== id);
        settings.pinnedActionIds = settings.pinnedActionIds.filter(value => value !== id);
        delete settings.actionEnabled[id];
        return saveAction(id);
    }

    function setActionPinned(id, pinned) {
        const pins = currentState.settings.pinnedActionIds;
        if (!knownAction(id) || typeof pinned !== "boolean") return { ok: false, error: "missing" };
        if (pins.includes(id) === pinned) return { ok: true, id };
        if (pinned && pins.length >= MAX_PINS) return { ok: false, error: "limit" };
        if (pinned) pins.push(id);
        else pins.splice(pins.indexOf(id), 1);
        return saveAction(id);
    }

    function movePinnedAction(id, delta) {
        const pins = currentState.settings.pinnedActionIds;
        const index = pins.indexOf(id);
        if (index < 0 || ![-1, 1].includes(delta) || index + delta < 0 || index + delta >= pins.length) {
            return { ok: false, error: "move" };
        }
        pins.splice(index, 1);
        pins.splice(index + delta, 0, id);
        return saveAction(id);
    }

    function resetPreferences() {
        deps.invalidateShortcutOutput?.();
        currentState.settings = makeDefaults();
        save();
        deps.rebuildBadgeAppearance(false);
        deps.refreshStatusBar();
        deps.updateWindowTitle();
        return currentState.settings;
    }

    function listRunningApps() {
        let runningApps;
        try {
            runningApps = deps.runningApplications();
        } catch (err) {
            deps.log("[PopMenu] Failed to list running applications: " + err);
            return { ok: false, error: deps.unableToListAppsMessage(), apps: [] };
        }
        const seen = new Set();
        const apps = (Array.isArray(runningApps) ? runningApps : [])
            .filter((app) => app && (app.kind === "standard" || app.kind === "accessory"))
            .map((app) => {
                const name = typeof app.name === "string" ? app.name.trim() : "";
                const bundleID = typeof app.bundleID === "string" ? app.bundleID.trim() : "";
                if (!name || !bundleID || isSystemExcludedApp(bundleID) || seen.has(bundleID)) return null;
                seen.add(bundleID);
                return { name, bundleID };
            })
            .filter(Boolean)
            .sort((a, b) => a.name.localeCompare(b.name));
        return { ok: true, apps };
    }

    function loadRunningAppIcon(bundleID) {
        try {
            return deps.appIcon(bundleID.trim()) || undefined;
        } catch (_) {
            return undefined;
        }
    }

    function setShortcutMode(id, name, mode) {
        id = typeof id === "string" ? id.trim() : "";
        name = typeof name === "string" ? name.trim() : "";
        if (!id || !name || (mode !== "off" && !SHORTCUT_OUTPUTS.includes(mode))) {
            return { ok: false, error: "shortcut" };
        }
        const list = currentState.settings.enabledShortcuts;
        const index = list.findIndex(item => item.id === id);
        if (mode === "off") {
            if (index < 0) return { ok: true };
            list.splice(index, 1);
        } else {
            const next = shortcutSetting(id, name, mode);
            if (index < 0) list.push(next);
            else {
                if (list[index].name === name && list[index].output === next.output) return { ok: true };
                list[index] = next;
            }
        }
        save();
        return { ok: true };
    }

    function syncShortcutNames(shortcuts) {
        const names = new Map(shortcuts.map(item => [item.id, item.name]));
        let changed = false;
        for (const item of currentState.settings.enabledShortcuts) {
            const name = names.get(item.id);
            if (name && name !== item.name) {
                item.name = name;
                changed = true;
            }
        }
        if (changed) save();
    }

    return {
        getPreferencesSnapshot: () => ({
            settings: currentState.settings,
            actionDefs: actionDefs(),
            maxPins: MAX_PINS,
            openccPath: deps.openccPath(),
            currentVersion: deps.currentVersion,
        }),
        setPreference,
        saveCustomSearch,
        removeCustomSearch,
        setActionPinned,
        movePinnedAction,
        setActionEnabled,
        moveAction,
        enableAllActions,
        resetPreferences,
        listRunningApps,
        loadRunningAppIcon,
        setShortcutMode,
        syncShortcutNames,
    };
}

function createLivePreferencesController() {
    return createPreferencesController({
        state,
        actionDefs: ACTION_DEFS,
        saveSettings,
        defaults: createDefaultSettings,
        invalidateShortcutOutput,
        hideBadge,
        rebuildBadgeAppearance,
        refreshStatusBar,
        updateWindowTitle: updatePrefsWindowTitle,
        runningApplications: () => hs.application.runningApplications(),
        appIcon: (bundleID) => HSImage.fromAppBundle(bundleID),
        log: (message) => console.log(message),
        unableToListAppsMessage: () => t("Unable to list running apps", "無法列出執行中的 App"),
        openccPath: findOpenCC,
        currentVersion: SPOON_META.version || "",
    });
}

function preferencesScreen(frame) {
    if (frame && hs.screen.all) {
        const x = frame.x + frame.w / 2;
        const y = frame.y + frame.h / 2;
        const screen = hs.screen.all().find(({ frame: f }) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
        if (screen) return screen.frame;
    }
    return (hs.screen.main() || hs.screen.primary())?.frame;
}

// Fonts and stack dimensions are fixed at build time. Keep the old window until
// its replacement is ready, and ignore delayed completions from retired views.
function buildPreferencesWindow(layout, navigation) {
    const old = state.prefsWindow;
    const win = hs.ui.window(layout.frame)
        .titled(true).windowTitle(t("PopMenu Preferences", "PopMenu 偏好設定"))
        .closable(true).miniaturizable(true).allowResize(true).allowKeyboardFocus(true).level("floating");
    let view;
    try {
        view = createPreferencesView(win, createLivePreferencesController(), {
            previewBadge: () => showBadgeNearCursor(
                { text: t("Sample preview text", "範例預覽文字"), html: null, targetApp: hs.application.frontmost(), pos: hs.mouse.absolutePosition() },
                3.5
            ),
            hasEventWatcher: () => !!state.eventTap,
            scanShortcuts: scanInputShortcuts,
            exportSettings: exportSettingsToFile,
            importSettings: importSettingsFromFile,
            checkUpdateNow: checkForUpdates,
            relayout: (page) => {
                if (state.prefsWindow !== win) return;
                const position = win.getFrame();
                const next = preferencesLayout(preferencesScreen(position), state.settings.actionOrder.length, state.settings, position);
                if (next.key === layout.key) return false;
                buildPreferencesWindow(next, page);
                state.prefsWindow.show();
                return true;
            },
        }, layout, navigation);
    } catch (error) {
        win.destroy();
        throw error;
    }
    state.prefsWindow = win;
    state.prefsView = view;
    old?.destroy();
}

function openPreferencesWindow() {
    const position = state.prefsWindow?.getFrame();
    const layout = preferencesLayout(preferencesScreen(position), state.settings.actionOrder.length, state.settings, position);
    if (state.prefsView?.layoutKey !== layout.key) {
        buildPreferencesWindow(layout);
    } else {
        state.prefsView.resetTransient();
        if (position.x !== layout.frame.x || position.y !== layout.frame.y) state.prefsWindow.setFrame(layout.frame);
    }
    updatePrefsWindowTitle();
    state.prefsWindow.show();

    try {
        const hsApp = hs.application.matchingBundleID("net.tenshu.Hammerspoon-2");
        if (hsApp) hsApp.activate();
    } catch (_) {}
}

// ---------------------------------------------------------------------------
// Event Tap & Menu Bar Status Controller
// ---------------------------------------------------------------------------

function hasNonShiftModifier(flags) {
    if (!Array.isArray(flags)) return false;
    return flags.some((f) => f === "cmd" || f === "ctrl" || f === "alt");
}

function startEventWatcher() {
    const ET = hs.eventtap.eventTypes;
    const types = [
        ET.leftMouseDown,
        ET.leftMouseDragged,
        ET.leftMouseUp,
        ET.rightMouseDown,
        ET.scrollWheel,
        ET.keyDown,
    ].filter((v) => typeof v === "number");

    state.eventTap = hs.eventtap.addWatcher(
        types,
        (event) => {
            const code = event.code;

            if (code === ET.keyDown || code === ET.scrollWheel || code === ET.rightMouseDown) {
                stopTimer("fallbackPollTimer");
                if (state.badgeShowing) hideBadge();
                state.prefsView?.handleEvent(event);
                return;
            }

            if (code === ET.leftMouseDown) {
                const pos = event.location;
                if (state.badgeShowing && isPointInRect(pos, state.badgeFrame, 4)) {
                    state.downPos = null;
                    state.didDrag = false;
                    return;
                }

                if (state.badgeShowing) hideBadge();
                stopTimer("captureTimer");
                stopTimer("fallbackPollTimer");

                if (state.prefsView?.handleEvent(event)) {
                    state.downPos = state.lastClickPos = null;
                    state.lastClickTime = state.clickCount = 0;
                    state.didDrag = false;
                    return;
                }
                const now = hs.timer.secondsSinceEpoch();
                const dblInterval = (hs.eventtap.doubleClickInterval() || 0.5) + 0.08;
                if (
                    state.lastClickPos &&
                    now - state.lastClickTime <= dblInterval &&
                    dist(pos, state.lastClickPos) < 10
                ) {
                    state.clickCount += 1;
                } else {
                    state.clickCount = 1;
                }
                state.lastClickTime = now;
                state.lastClickPos = pos;
                state.downPos = pos;
                state.didDrag = false;
                return;
            }

            // A press inside Preferences never seeds a selection, even after Esc or window teardown.
            if (!state.downPos && state.prefsView?.handleEvent(event)) return;
            if (code === ET.leftMouseDragged) {
                if (state.downPos && !state.didDrag) {
                    const threshold = state.settings.dragThresholdPx || 4;
                    if (dist(state.downPos, event.location) >= threshold) {
                        state.didDrag = true;
                    }
                }
                return;
            }

            if (code === ET.leftMouseUp) {
                if (!state.settings.enabled || state.menuOpen || !state.downPos) {
                    state.downPos = null;
                    state.didDrag = false;
                    return;
                }

                const flags = event.flags || [];
                const downPos = state.downPos;
                const upPos = event.location;
                const threshold = state.settings.dragThresholdPx || 4;
                const dragDist = dist(downPos, upPos);
                const isShiftSelect = flags.includes("shift") && !hasNonShiftModifier(flags);
                const isSelectionGesture =
                    (state.didDrag || dragDist >= threshold || state.clickCount >= 2 || isShiftSelect) &&
                    !hasNonShiftModifier(flags);

                state.downPos = null;
                state.didDrag = false;

                if (!isSelectionGesture) return;

                const sourceApp = hs.application.frontmost();
                if (sourceApp && (isSystemExcludedApp(sourceApp.bundleID) || state.settings.autoBadgeExcludedApps.includes(sourceApp.bundleID))) {
                    return;
                }
                stopTimer("captureTimer");
                stopTimer("fallbackPollTimer");
                state.capturePID = appPID(sourceApp);
                state.captureTimer = hs.timer.doAfter(0.11, () => {
                    state.captureTimer = null;
                    if (!state.settings.enabled || state.menuOpen) return;
                    captureSelection(upPos, true, (session) => {
                        if (session && !state.menuOpen) {
                            showBadgeNearCursor(session);
                        }
                    }, downPos, sourceApp);
                });
            }
        },
        true // listenOnly = true
    );

    if (state.eventTap) {
        state.eventTap.start();
    } else {
        console.log("[PopMenu] Failed to create event tap. Check Accessibility permission.");
    }
}

function refreshStatusBar() {
    if (!state.statusMenuBar) return;
    if (state.settings.showMenuBarIcon === false) {
        state.statusMenuBar.hide();
        return;
    }
    state.statusMenuBar.show();
    const isOn = !!state.settings.enabled;
    const icon = makeSymbolIcon(isOn ? "ellipsis.bubble" : "pause.circle", 17);
    if (icon) {
        state.statusMenuBar.setIcon(icon);
        state.statusMenuBar.title = "";
    } else {
        state.statusMenuBar.setIcon(null);
        state.statusMenuBar.title = isOn ? "≡" : "⏸";
    }
    state.statusMenuBar.setTooltip(
        isOn
            ? t("PopMenu (Selection Menu: Enabled)", "PopMenu（劃詞浮動選單：已啟用）")
            : t("PopMenu (Selection Menu: Paused)", "PopMenu（劃詞浮動選單：已暫停）")
    );
}

function buildQuickToggleSubmenu() {
    const enabledMap = state.settings.actionEnabled || {};
    const order = state.settings.actionOrder || [];
    const definitions = currentActionMap();
    const items = order
        .map((id) => definitions.get(id))
        .filter(Boolean)
        .map((def) => ({
            title: actionLabel(def),
            checked: enabledMap[def.id] !== false,
            fn: () => {
                if (state.settings.actionEnabled !== enabledMap || !Object.hasOwn(enabledMap, def.id)) return;
                createLivePreferencesController().setActionEnabled(def.id, enabledMap[def.id] === false);
                state.prefsView?.refresh();
                showToast(
                    (state.settings.actionEnabled[def.id] ? t("Enabled: ", "已開啟：") : t("Disabled: ", "已停用：")) +
                        actionLabel(def),
                    1.1
                );
            },
        }));

    items.push({ title: "-" });
    items.push({
        title: t(...ENABLE_ALL_LABEL),
        fn: () => {
            createLivePreferencesController().enableAllActions();
            state.prefsView?.refresh();
            showToast(t("Enabled all actions", "已開啟全部動作"));
        },
    });
    return items;
}

function compareVersions(a, b) {
    const normalize = (v) =>
        String(v || "")
            .trim()
            .replace(/^v/i, "")
            .split("-")[0]
            .split(".")
            .map((n) => parseInt(n, 10) || 0);
    const pa = normalize(a);
    const pb = normalize(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
        const na = pa[i] || 0;
        const nb = pb[i] || 0;
        if (na > nb) return 1;
        if (na < nb) return -1;
    }
    return 0;
}

function getGitHubRepoSlug() {
    const match = String(SPOON_META.homepage || "").match(/github\.com\/([^/]+\/[^/#?]+)/i);
    return match ? match[1].replace(/\.git$/i, "") : "cowcfj/PopMenu.spoon2";
}

function checkForUpdatesSilently() {
    if (state.settings.updateCheckMode !== "auto") return;
    if (!hs.http || typeof hs.http.get !== "function") return;

    const now = hs.timer.secondsSinceEpoch();
    let lastChecked = 0;
    try {
        lastChecked = Number(hs.userdefaults.get(UPDATE_CHECK_STORAGE_KEY)) || 0;
    } catch (_) {}

    if (lastChecked > 0 && now - lastChecked < UPDATE_CHECK_INTERVAL_SEC) {
        return;
    }

    try {
        hs.userdefaults.set(UPDATE_CHECK_STORAGE_KEY, now);
    } catch (_) {}

    const repo = getGitHubRepoSlug();
    const url = `https://api.github.com/repos/${repo}/releases/latest`;
    hs.http
        .get(url, {
            Accept: "application/vnd.github+json",
            "User-Agent": "PopMenu.spoon2",
        })
        .then((res) => {
            if (!res || res.status !== 200 || !res.body) return;
            const data = JSON.parse(res.body);
            const latestTag = data && data.tag_name ? String(data.tag_name).trim() : "";
            if (!latestTag) return;
            const currentVer = String(SPOON_META.version || "").trim();
            if (currentVer && compareVersions(latestTag, currentVer) > 0) {
                hs.notify.show(
                    t(`PopMenu update available: ${latestTag}`, `PopMenu 發現新版本 ${latestTag}`),
                    t(
                        `Current version v${currentVer}. Use "Check for Updates…" in the menu bar or Preferences to update.`,
                        `目前版本 v${currentVer}；可從選單列或偏好設定點選「檢查更新…」進行更新。`
                    )
                );
            }
        })
        .catch(() => {});
}

function checkForUpdates() {
    if (!hs.spoons || typeof hs.spoons.update !== "function") {
        showToast(
            t("This Hammerspoon 2 version does not support auto-update API", "目前版本的 Hammerspoon 2 不支援自動更新 API"),
            2.5
        );
        return;
    }
    if (hs.spoons.isUpdating) {
        showToast(t("Update already in progress…", "正在更新中，請稍候…"), 1.8);
        return;
    }
    showToast(t("Checking for PopMenu updates…", "正在檢查 PopMenu 更新…"), 1.5);
    hs.spoons
        .update("PopMenu")
        .then((updated) => {
            if (updated) {
                hs.notify.show(
                    t("PopMenu update downloaded", "PopMenu 已有新版本下載完成"),
                    t(
                        "Click \"Reload Hammerspoon 2 Config\" to apply the new version.",
                        "請點選「重新載入 Hammerspoon 2 設定」以套用新版。"
                    )
                );
            } else {
                showToast(t("PopMenu is up to date", "PopMenu 已是最新版本"), 2.0);
            }
        })
        .catch((err) => {
            const msg = String((err && (err.code || err.message)) || err || "");
            if (msg.includes("ENOTINSTALLED") || msg.includes("ENOSOURCE")) {
                showToast(
                    t("Local dev mode cannot update via GitHub; use git pull instead", "本機開發模式無法透過 GitHub 更新，請改用 git pull"),
                    3.0
                );
            } else {
                showToast(
                    t("Update check failed: ", "檢查更新失敗：") + truncateLabel(msg, 48),
                    3.0
                );
            }
        });
}

function setupStatusMenuBar() {
    state.statusMenuBar = hs.menubar.create(false);
    refreshStatusBar();
    state.statusMenuBar.setMenu(() => [
        {
            title: t("Preferences…", "偏好設定視窗…"),
            icon: makeSymbolIcon("slider.horizontal.3"),
            fn: () => openPreferencesWindow(),
        },
        {
            title: t("Quick Toggle Actions", "快速開關動作"),
            icon: makeSymbolIcon("checklist"),
            menu: buildQuickToggleSubmenu(),
        },
        { title: "-" },
        {
            title: t("Enable Selection Floating Badge", "啟用劃詞浮動按鈕"),
            checked: !!state.settings.enabled,
            fn: () => {
                state.settings.enabled = !state.settings.enabled;
                if (!state.settings.enabled) hideBadge();
                saveSettings();
                refreshStatusBar();
            },
        },
        {
            title: t("Clipboard Fallback (for Browsers / Electron)", "剪貼簿備援讀取（適用瀏覽器／Electron）"),
            checked: !!state.settings.useClipboardFallback,
            fn: () => {
                state.settings.useClipboardFallback = !state.settings.useClipboardFallback;
                saveSettings();
            },
        },
        { title: "-" },
        {
            title: t("Preview Floating Badge", "預覽浮動按鈕樣式"),
            icon: makeSymbolIcon("eye"),
            fn: () => {
                showBadgeNearCursor(
                    {
                        text: t("Sample preview text", "範例預覽文字"),
                        html: null,
                        targetApp: hs.application.frontmost(),
                        pos: hs.mouse.absolutePosition(),
                    },
                    3.5
                );
            },
        },
        {
            title: t("Open Action Menu Now (⌥⇧P)", "立即開啟動作選單（快捷鍵 ⌥⇧P）"),
            fn: () => triggerMenuViaHotkey(),
        },
        { title: "-" },
        {
            title: t("Check for Updates…", "檢查更新…"),
            icon: makeSymbolIcon("arrow.triangle.2.circlepath"),
            fn: () => checkForUpdates(),
        },
        {
            title: t("Reload Hammerspoon 2 Config", "重新載入 Hammerspoon 2 設定"),
            fn: () => hs.reload(),
        },
    ]);
}

function triggerMenuViaHotkey() {
    hideBadge();
    const targetApp = hs.application.frontmost();
    const pos = hs.mouse.absolutePosition();
    captureSelection(pos, true, (session) => {
        openPopupMenu(session || { text: "", html: null, targetApp, pos });
    }, null, targetApp);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function checkRequiredPermissions() {
    const hasAX = hs.permissions.checkAccessibility();
    const hasPost = hs.permissions.checkEventPosting();
    if (!hasAX) {
        hs.notify.show(
            t("PopMenu needs Accessibility permission", "PopMenu 需要輔助使用權限"),
            t(
                "Enable Hammerspoon 2 in System Settings → Privacy & Security → Accessibility.",
                "請在「系統設定 → 隱私權與安全性 → 輔助使用」開啟 Hammerspoon 2。"
            )
        );
        hs.permissions.requestAccessibility();
    } else if (!hasPost) {
        hs.notify.show(
            t("PopMenu needs Event Posting permission", "PopMenu 需要事件輸入權限"),
            t(
                "Allow Hammerspoon 2 to post keyboard events and restart it to enable copy/paste and replace actions.",
                "請允許 Hammerspoon 2 傳送按鍵事件，並重啟 Hammerspoon 2 以啟用複製／貼上與替換功能。"
            )
        );
        hs.permissions.requestEventPosting();
    }
}

function toggleEnabled() {
    state.settings.enabled = !state.settings.enabled;
    if (!state.settings.enabled) hideBadge();
    saveSettings();
    refreshStatusBar();
    showToast(
        state.settings.enabled
            ? t("PopMenu selection badge enabled", "已啟用 PopMenu 劃詞浮動按鈕")
            : t("PopMenu selection badge paused", "已暫停 PopMenu 劃詞浮動按鈕"),
        1.2
    );
}

function init() {
    state.settings = loadSettings();
    return spoon;
}

function start() {
    stop();
    state.settings = loadSettings();
    checkRequiredPermissions();

    state.popupMenuBar = hs.menubar.create(true);

    setupStatusMenuBar();
    startEventWatcher();

    state.hotkey = hs.hotkey.bind(
        state.settings.hotkeyMods || ["alt", "shift"],
        state.settings.hotkeyKey || "p",
        () => triggerMenuViaHotkey()
    );

    state.appListener = (app) => {
        // didActivate can arrive after selection starts in the newly focused app.
        const pid = appPID(app);
        if (app?.bundleID !== "net.tenshu.Hammerspoon-2") state.prefsView?.cancelDrag();
        if (!pid || pid !== state.capturePID) stopTimer("captureTimer");
        if (!pid || pid !== state.fallbackPID) stopTimer("fallbackPollTimer");
        if (state.badgeShowing && (!pid || pid !== appPID(state.session.targetApp))) hideBadge();
    };
    try {
        hs.application.on("didActivate", state.appListener);
    } catch (_) {}

    if (state.settings.updateCheckMode === "auto") {
        state.updateCheckTimer = hs.timer.doAfter(UPDATE_CHECK_DELAY_SEC, () => {
            state.updateCheckTimer = null;
            checkForUpdatesSilently();
        });
    }

    console.log("[PopMenu] Started with UI Preferences & High-Contrast Badge");
    return spoon;
}

function shutdown() {
    stop();
}

function stop() {
    invalidateShortcutOutput();
    hideBadge();
    closePreferencesWindow(true);
    stopTimer("captureTimer");
    stopTimer("fallbackPollTimer");
    stopTimer("updateCheckTimer");

    if (state.eventTap) {
        try {
            hs.eventtap.removeWatcher(state.eventTap);
        } catch (_) {}
        state.eventTap = null;
    }
    if (state.hotkey) {
        try {
            state.hotkey.disable();
        } catch (_) {}
        state.hotkey = null;
    }
    if (state.appListener) {
        try {
            hs.application.off("didActivate", state.appListener);
        } catch (_) {}
        state.appListener = null;
    }
    if (state.badgeCanvas) {
        try {
            state.badgeCanvas.destroy();
        } catch (_) {}
        state.badgeCanvas = null;
    }
    if (state.popupMenuBar) {
        try {
            state.popupMenuBar.destroy();
        } catch (_) {}
        state.popupMenuBar = null;
    }
    if (state.statusMenuBar) {
        try {
            state.statusMenuBar.destroy();
        } catch (_) {}
        state.statusMenuBar = null;
    }
}

const spoon = {
    init,
    start,
    stop,
    shutdown,
    openPreferencesWindow,
    triggerMenuViaHotkey,
    toggleEnabled,
    defaultHotkeys: {
        openMenu: [["alt", "shift"], "p"],
    },
    bindings: {
        openMenu: {
            pressed: () => triggerMenuViaHotkey(),
            message: "Open PopMenu action menu",
        },
        openPreferences: {
            pressed: () => openPreferencesWindow(),
            message: "Open PopMenu preferences",
        },
        toggleEnabled: {
            pressed: () => toggleEnabled(),
            message: "Toggle PopMenu selection badge",
        },
    },
};

module.exports = spoon;
if (typeof process !== "undefined" && process.env.NODE_TEST_CONTEXT) {
    module.exports.__test = { createPreferencesController, buildSearchURL, hexToRGB, unixToLocalTime };
}
