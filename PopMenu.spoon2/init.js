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

    // Reference
    { id: "dictionary", icon: () => makeSymbolIcon("book"), label: "Dictionary", desc: "Look up selected text in macOS Dictionary", labelZh: "字典查詢", descZh: "開啟 macOS 內建「辭典」查詢", group: "lookup", shortcut: "D", defaultEnabled: true },

    // Text Transformations & Stats
    { id: "zh_convert", icon: () => makeSymbolIcon("arrow.left.arrow.right"), label: "Chinese Converter", desc: "Convert Simplified / Traditional Chinese (replace or copy)", labelZh: "簡繁轉換器", descZh: "簡體／繁體互轉（替換選字或複製）", group: "text", defaultEnabled: true },
    { id: "case_convert", icon: () => makeSymbolIcon("textformat"), label: "Change Case", desc: "UPPERCASE / lowercase / Capitalize Words", labelZh: "大小寫轉換", descZh: "大寫 / 小寫 / 首字母大寫", group: "text", defaultEnabled: true },
    { id: "word_count", icon: () => makeSymbolIcon("number"), label: "Word Count", desc: "Show CJK characters, words, and character counts", labelZh: "字數統計", descZh: "即時顯示中文字數、英文詞數與字元數", group: "text", defaultEnabled: true },
];

const ACTION_DEF_MAP = {};
ACTION_DEFS.forEach((d) => {
    ACTION_DEF_MAP[d.id] = d;
});

// Keep handling older custom searches that share the retired RGB name.
const LEGACY_SEARCH_NAMES = new Set(["copy rgb", "複製 rgb"]);
const MAX_PINS = 8;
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

function actionNameError(name, names) {
    if (!name || name === "-" || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(name) || [...name].length > 40) return "name";
    return names.has(name.toLowerCase()) ? "duplicate" : null;
}

function builtInNames(builtIns) {
    const labels = builtIns.flatMap(d => [d.label, d.labelZh]).filter(Boolean);
    labels.push(...PREFERENCES_LABEL, ...PREFERENCES_LABEL.map(label => label.replace("…", "...")), ...ENABLE_ALL_LABEL);
    return new Set([...LEGACY_SEARCH_NAMES, ...labels.map(label => label.toLowerCase())]);
}

const TRANSFORM_NAMES = {
    toTraditional: ["Traditional Chinese", "繁體"], toSimplified: ["Simplified Chinese", "簡體"],
    uppercase: ["Uppercase", "大寫"], lowercase: ["Lowercase", "小寫"], capitalize: ["Capitalize Words", "首字母大寫"],
    trim: ["Trim", "移除首尾空白"], normalizeWhitespace: ["Normalize Whitespace", "合併多餘空白"],
    removeLineBreaks: ["Remove Line Breaks", "移除換行"],
    urlEncode: ["URL Encode", "網址文字編碼"], urlDecode: ["URL Decode", "還原網址文字"],
};
const TRANSFORM_OUTPUTS = { copy: ["Copy", "複製"], preview: ["Preview", "預覽"], replace: ["Replace", "替換選字"] };

const APP_OPERATIONS = {
    "bob.translate": { id: "bob", name: "Bob", bundle: "com.hezongyidev.Bob" },
    "easydict.query": { id: "easydict", name: "Easydict", bundle: "com.izual.Easydict" },
};
const APP_PREPARATIONS = ["removeLineBreaks", "normalizeWhitespace", "trim"];

function validateCustomAction(input, names) {
    const name = typeof input?.name === "string" ? input.name.trim() : "";
    const error = actionNameError(name, names);
    if (error) return { ok: false, error };
    if (input.type === "app") {
        const { operation, prepare = [] } = input;
        if (Object.keys(input).some(k => !["id", "name", "type", "operation", "prepare"].includes(k)) ||
            typeof operation !== "string" || !Object.hasOwn(APP_OPERATIONS, operation) ||
            !Array.isArray(prepare) || prepare.length > APP_PREPARATIONS.length || new Set(prepare).size !== prepare.length ||
            !prepare.every(step => APP_PREPARATIONS.includes(step))) return { ok: false, error: "operation" };
        return { ok: true, action: { type: "app", name, operation, prepare: [...prepare] } };
    }
    if (input.type === "shortcut") {
        const { shortcutName, shortcutId, output } = input;
        if (typeof shortcutName !== "string" || !shortcutName.trim() ||
            (shortcutId !== undefined && (typeof shortcutId !== "string" || !shortcutId.trim()))) return { ok: false, error: "shortcut" };
        if (typeof output !== "string" || !Object.hasOwn(SHORTCUT_OUTPUTS, output)) return { ok: false, error: "output" };
        const action = { type: input.type, name, shortcutName: shortcutName.trim(), output };
        if (shortcutId) action.shortcutId = shortcutId.trim();
        return { ok: true, action };
    }
    if (input.type === "transform") {
        const { operation, output } = input;
        if (typeof operation !== "string" || !Object.hasOwn(TRANSFORM_NAMES, operation)) return { ok: false, error: "operation" };
        if (typeof output !== "string" || !Object.hasOwn(TRANSFORM_OUTPUTS, output)) return { ok: false, error: "output" };
        return { ok: true, action: { type: input.type, name, operation, output } };
    }
    if (input.type !== "search") return { ok: false, error: "type" };
    const result = validateSearchTemplate(input.urlTemplate);
    if (!result.ok) return result;
    return { ok: true, action: { type: input.type, name, urlTemplate: input.urlTemplate } };
}

function normalizeCustomActions(saved, builtIns = ACTION_DEFS) {
    // An explicitly empty list must not resurrect searches from an older backup.
    const legacy = !Object.prototype.hasOwnProperty.call(saved, "customActions");
    const field = legacy ? "customSearches" : "customActions";
    const value = saved[field];
    const items = [], invalidIndexes = [];
    const ids = new Set(builtIns.map(d => d.id));
    const names = builtInNames(builtIns);
    for (const name of LEGACY_SEARCH_NAMES) names.delete(name);
    if (Array.isArray(value)) value.forEach((item, index) => {
        const id = item?.id;
        const result = validateCustomAction(legacy ? { ...item, type: "search" } : item, names);
        if (typeof id !== "string" || !/^custom:[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id.slice(7))) ||
            ids.has(id) || !result.ok) {
            invalidIndexes.push(index);
            return;
        }
        ids.add(id);
        names.add(result.action.name.toLowerCase());
        items.push({ id, ...result.action });
    });
    return { field, items, invalidIndexes };
}

function getActionDefs(settings, builtIns = ACTION_DEFS, scanned) {
    const actions = settings.customActions || [];
    const names = new Set(actions.map(item => item.name.toLowerCase()));
    return builtIns.concat(actions.map(action => {
        const { id, type, name, urlTemplate } = action;
        if (type === "shortcut") {
            const missing = !!action.shortcutId && scanned && !scanned.has(action.shortcutId);
            const status = !action.shortcutId ? ["Unbound", "尚未綁定"] : missing ? ["Not found", "未找到"] : null;
            const actualName = scanned?.get(action.shortcutId) || action.shortcutName;
            const description = lang => [status?.[lang], actualName, SHORTCUT_OUTPUTS[action.output][lang]].filter(Boolean).join(" · ");
            return { id, type, action, label: name, labelZh: name, group: "custom", unavailable: !!status,
                desc: description(0), descZh: description(1), icon: () => makeSymbolIcon("square.stack.3d.up") };
        }
        if (type === "app") {
            const target = APP_OPERATIONS[action.operation];
            const description = lang => [target.name, ...action.prepare.map(step => TRANSFORM_NAMES[step][lang])].join(" · ");
            return { id, type, action, label: name, labelZh: name, group: "custom", defaultEnabled: true,
                desc: description(0), descZh: description(1), icon: () => makeAppIcon(target.bundle, "character.bubble") };
        }
        if (type === "transform") {
            const description = lang => `${TRANSFORM_NAMES[action.operation][lang]} · ${TRANSFORM_OUTPUTS[action.output][lang]}`;
            return { id, type, action, label: name, labelZh: name, group: "custom", defaultEnabled: true,
                desc: description(0), descZh: description(1), icon: () => makeSymbolIcon("textformat") };
        }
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
            id, type, label: displayName("Search: "), labelZh: displayName("搜尋："),
            desc: host, group: "custom", urlTemplate,
            icon: () => makeSymbolIcon("magnifyingglass"), defaultEnabled: true,
        };
    }));
}

const SHORTCUT_OUTPUTS = { ...TRANSFORM_OUTPUTS, ignore: ["Ignore", "忽略"] };
const LEGACY_SHORTCUT_OUTPUTS = ["copy", "preview", "ignore"];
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
        badgeIcon: "sparkle",     // "menu" | "sparkle" | "bolt" (sparkle is the Logo badge)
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
        customActions: [],
        pinnedActionIds: [],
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

function nextCustomId(settings) {
    const reserved = new Set([...settings.actionOrder, ...settings.customActions.map(item => item.id)]);
    let number = 1;
    while (reserved.has(`custom:${number}`)) number++;
    return `custom:${number}`;
}

function uniqueActionName(value, names) {
    const base = [...value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ").trim()];
    for (let i = 1; ; i++) {
        const suffix = i === 1 ? "" : ` (${i})`;
        const name = base.slice(0, 40 - suffix.length).join("").trimEnd() + suffix;
        if (!actionNameError(name, names)) {
            names.add(name.toLowerCase());
            return name;
        }
    }
}

// Action packs carry data only. Never spread a file's fields into local settings.
const PACK_LIMIT = 1024 * 1024;
const PACK_FIELDS = {
    search: ["urlTemplate"], transform: ["operation", "output"], app: ["operation", "prepare"],
};

function withinPackLimit(raw) {
    if (typeof raw !== "string" || raw.length > PACK_LIMIT) return false;
    let bytes = 0;
    for (const ch of raw) {
        const cp = ch.codePointAt(0);
        bytes += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
        if (bytes > PACK_LIMIT) return false;
    }
    return true;
}

function parseActionPack(raw) {
    if (!withinPackLimit(raw)) return { ok: false, error: "size" };
    let pack;
    try { pack = JSON.parse(raw); } catch (_) { return { ok: false, error: "json" }; }
    const allowed = ["format", "schemaVersion", "name", "author", "actions"];
    if (pack?.format !== "popmenu-actions" || ![1, 2].includes(pack.schemaVersion) || Object.keys(pack).some(key => !allowed.includes(key)) ||
        [pack.name, pack.author].some(s => s !== undefined && (typeof s !== "string" || [...s].length > 100)) ||
        !Array.isArray(pack.actions) || pack.actions.length < 1 || pack.actions.length > 100) return { ok: false, error: "format" };
    for (const [index, input] of pack.actions.entries()) {
        if (input?.type === "shortcut") return { ok: false, error: "shortcut", index };
        const result = validateCustomAction(input, new Set());
        if (!result.ok || (input.type === "app" && pack.schemaVersion !== 2) ||
            Object.keys(input).some(key => !Object.hasOwn(result.action, key)) ||
            (input.urlTemplate && [...input.urlTemplate].length > 4096)) return { ok: false, error: "action", index };
        pack.actions[index] = result.action;
    }
    return { ok: true, pack };
}

function serializeActionPack(actions) {
    const items = actions.map(item => {
        if (!Object.hasOwn(PACK_FIELDS, item.type)) throw new Error("Unsupported action");
        const entry = { type: item.type, name: item.name };
        for (const key of PACK_FIELDS[item.type]) entry[key] = item[key];
        return entry;
    });
    const schemaVersion = items.some(item => item.type === "app") ? 2 : 1;
    const raw = JSON.stringify({ format: "popmenu-actions", schemaVersion, actions: items }, null, 2);
    if (!parseActionPack(raw).ok) throw new Error("Invalid action pack");
    return raw;
}

function planActionImport(settings, pack) {
    const baseline = JSON.stringify(settings);
    const { rows, counts } = applyActionImport(settings, { pack, baseline });
    return { pack, baseline, rows, counts };
}

function importConflict(action, existing, actions, reserved, touched) {
    const same = other => other.type === action.type && PACK_FIELDS[action.type].every(key =>
        key === "prepare" ? JSON.stringify(other.prepare) === JSON.stringify(action.prepare) : other[key] === action[key]);
    if (reserved.has(action.name.toLowerCase())) return "reserved";
    if (!existing) return actions.some(same) ? "content" : "";
    if (same(existing)) return "identical";
    if (touched.has(existing.id)) return "pack";
    if (existing.type !== action.type) return "type";
    return "name";
}

// Preview and commit replay the same decisions on a copy, including earlier rows in this pack.
function applyActionImport(settings, plan, decisions = []) {
    if (JSON.stringify(settings) !== plan.baseline) return { ok: false, error: "stale" };
    const next = JSON.parse(plan.baseline);
    const actions = next.customActions;
    const reserved = builtInNames(ACTION_DEFS);
    const touched = new Set(), rows = [];
    const counts = { added: 0, updated: 0, skipped: 0 };
    for (const [index, input] of plan.pack.actions.entries()) {
        const decision = decisions[index] || {};
        const action = { ...input };
        const invalid = { ok: false, error: "decision", index };
        if (!Object.hasOwn(PACK_FIELDS, action.type) || decision.binding) return invalid;
        const existing = actions.find(a => a.name.toLowerCase() === action.name.toLowerCase());
        const conflict = importConflict(action, existing, actions, reserved, touched);
        const mode = decision.mode || (conflict ? "skip" : "add");
        const canUpdate = conflict === "name";
        const canAdd = !conflict || conflict === "content";
        if (mode === "skip") counts.skipped++;
        else {
            if (mode === "update" && canUpdate) {
                action.id = existing.id;
                action.name = existing.name;
                actions[actions.indexOf(existing)] = action;
                counts.updated++;
            } else {
                if (mode === "rename") {
                    const name = typeof decision.name === "string" ? decision.name.trim() : "";
                    if (actionNameError(name, reserved) || actions.some(item => item.name.toLowerCase() === name.toLowerCase())) return invalid;
                    action.name = name;
                } else if (mode !== "add" || !canAdd) return invalid;
                action.id = nextCustomId(next);
                actions.push(action);
                next.actionOrder.push(action.id);
                next.actionEnabled[action.id] = true;
                counts.added++;
            }
            touched.add(action.id);
        }
        rows.push({ index, action, existing, conflict, mode, canUpdate, canAdd });
    }
    return { ok: true, settings: next, counts, rows };
}

const pendingMigration = new WeakSet();

function migrateShortcutGroup(settings) {
    const legacy = settings.enabledShortcuts;
    delete settings.enabledShortcuts;
    if (!Array.isArray(legacy)) return;
    const names = builtInNames(ACTION_DEFS);
    const bound = new Map();
    for (const item of settings.customActions) {
        names.add(item.name.toLowerCase());
        if (item.shortcutId) bound.set(item.shortcutId, item.id);
    }
    const ids = [], seen = new Set();
    for (const item of legacy) {
        const shortcutId = typeof item?.id === "string" && item.id.trim();
        const shortcutName = typeof item?.name === "string" && item.name.trim();
        if (!shortcutId || !shortcutName || seen.has(shortcutId)) continue;
        seen.add(shortcutId);
        let id = bound.get(shortcutId);
        if (!id) {
            id = nextCustomId(settings);
            const name = uniqueActionName(shortcutName, names);
            const output = item.output === undefined ? "copy" : LEGACY_SHORTCUT_OUTPUTS.includes(item.output) ? item.output : "ignore";
            settings.customActions.push({ id, type: "shortcut", name, shortcutId, shortcutName, output });
            settings.actionEnabled[id] = settings.actionEnabled.shortcuts !== false;
        }
        ids.push(id);
    }
    if (ids.length) pendingMigration.add(settings);
    settings.actionOrder = settings.actionOrder.flatMap(id => id === "shortcuts" ? ids : [id]);
    settings.pinnedActionIds = settings.pinnedActionIds.map(id => id === "shortcuts" ? ids[0] : id);
}

function migrateLegacyActions(settings) {
    const sites = [
        ["douban", "Douban Search", "豆瓣搜尋", "https://www.douban.com/search?q={text}"],
        ["douban_movie", "Douban Movie", "豆瓣電影搜尋", "https://search.douban.com/movie/subject_search?search_text={text}"],
        ["douban_book", "Douban Book", "豆瓣讀書搜尋", "https://search.douban.com/book/subject_search?search_text={text}"],
    ];
    const names = new Set(settings.customActions.map(a => a.name.toLowerCase()));
    for (const [legacy, en, zh, urlTemplate] of sites) {
        const { actionOrder, actionEnabled, pinnedActionIds } = settings;
        if (!actionOrder.includes(legacy) && !Object.hasOwn(actionEnabled, legacy) && !pinnedActionIds.includes(legacy)) continue;
        const id = nextCustomId(settings);
        const name = uniqueActionName(settings.language === "zh-Hant" ? zh : en, names);
        settings.customActions.push({ id, type: "search", name, urlTemplate });
        actionEnabled[id] = typeof actionEnabled[legacy] === "boolean" ? actionEnabled[legacy] : legacy === "douban";
        delete actionEnabled[legacy];
        const replace = key => key === legacy ? id : key;
        settings.actionOrder = actionOrder.map(replace);
        settings.pinnedActionIds = pinnedActionIds.map(replace);
    }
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

    merged.customActions = normalizeCustomActions(saved).items;
    delete merged.customSearches;
    merged.actionOrder = Array.isArray(saved.actionOrder) ? saved.actionOrder : [];
    merged.pinnedActionIds = Array.isArray(saved.pinnedActionIds) ? saved.pinnedActionIds : [];
    merged.actionEnabled = { ...saved.actionEnabled };
    migrateShortcutGroup(merged);
    migrateLegacyActions(merged);
    const nextEnabled = { ...defaults.actionEnabled };
    for (const { id } of merged.customActions) nextEnabled[id] = true;
    for (const id of Object.keys(nextEnabled)) {
        if (typeof merged.actionEnabled[id] === "boolean") nextEnabled[id] = merged.actionEnabled[id];
    }
    for (const item of merged.customActions) {
        if (item.type === "shortcut" && !item.shortcutId) nextEnabled[item.id] = false;
    }
    merged.actionEnabled = nextEnabled;

    // Each known ID can be claimed once; append missing actions in default order.
    const remaining = new Set(Object.keys(nextEnabled));
    merged.pinnedActionIds = [...new Set(merged.pinnedActionIds.filter(id => remaining.has(id)))].slice(0, MAX_PINS);
    const savedOrder = merged.actionOrder.filter(id => remaining.delete(id));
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

    return merged;
}

function loadSettings() {
    let saved = null;
    try {
        saved = hs.userdefaults.get(STORAGE_KEY);
    } catch (_) {}

    return mergeSettings(saved);
}

function persistSettings(next) {
    try {
        return hs.userdefaults.set(STORAGE_KEY, next) !== false;
    } catch (_) { return false; }
}

function saveSettings() {
    if (!persistSettings(state.settings)) {
        showToast(t("Could not save settings.", "無法儲存設定。"));
        return false;
    }
    if (pendingMigration.delete(state.settings)) notifyMigration();
    return true;
}

function notifyMigration() {
    showToast(t("Shortcuts are now separate in Actions & Order. The first inherits the group pin.",
        "捷徑已分列於「動作與排序」，第一個捷徑承接原有群組釘選。"), 4);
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
    prefsSpare: null,
    actionGeneration: 0,
    runningActionId: null,
    replacement: null,
    builtInRestore: null,
    pendingPastes: 0,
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

function makeMenuBarLogoIcon() {
    try {
        const img = HSImage.fromPath(`${__dirname}/assets/popmenu-menu-bar.svg`);
        if (!img) return undefined;
        img.size = new HSSize(18, 18);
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

function guardedSnapshot() {
    // Filtering by type can silently drop entire items or a private representation.
    const items = hs.pasteboard.readItems();
    if (!Array.isArray(items) || !items.length) return null;
    for (const item of items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) return null;
        const types = Object.keys(item);
        if (!types.length || types.some(type => !RESTORE_UTIS.includes(type) || item[type] == null)) return null;
    }
    return items;
}

function writeTemporaryText(text, canWrite) {
    // Built-in pastes cannot be cancelled. Never snapshot another action's temporary text.
    if (canWrite && (state.builtInRestore || state.pendingPastes)) return null;
    if (!canWrite) state.replacement?.cancel();

    // Guarded replacements need a restorable snapshot; don't fall back to a lossy text read.
    const saved = canWrite ? guardedSnapshot() : snapshotPasteboard();
    if (!Array.isArray(saved) || (canWrite && !canWrite())) return null;
    if (hs.pasteboard.writeString(text) === false) return null;
    const writtenCount = pasteboardChangeCount();

    // A later copy wins, even when its plain text is identical.
    const restore = () => {
        if (Number.isFinite(writtenCount) && pasteboardChangeCount() === writtenCount) {
            restorePasteboard(saved);
        }
        if (state.builtInRestore === restore) state.builtInRestore = null;
    };
    restore.writtenCount = writtenCount;
    if (!canWrite) state.builtInRestore = restore;
    return restore;
}

function sendKeyToApp(mods, key, targetApp, delaySec = 0.05) {
    // The clipboard is consumed at key dispatch, not when the menu item is clicked.
    const pasting = key === "v";
    if (pasting) {
        state.replacement?.cancel();
        state.pendingPastes++;
    }
    const finish = () => { if (pasting) state.pendingPastes--; };
    const failed = () => {
        finish();
        showToast(t("Unable to send key. Check Event Posting access.", "無法送出按鍵，請確認事件輸入權限。"));
    };
    const run = () => {
        try {
            if (targetApp?.isRunning) {
                if (!targetApp.isActive) targetApp.activate();
                hs.timer.doAfter(0.03, () => {
                    try { hs.eventtap.keyStroke(mods, key, targetApp); }
                    catch (_) { return failed(); }
                    finish();
                });
            } else {
                hs.eventtap.keyStroke(mods, key);
                finish();
            }
        } catch (_) { failed(); }
    };
    if (delaySec <= 0) return run();
    try { hs.timer.doAfter(delaySec, run); }
    catch (_) { failed(); }
}

function replaceSelection(newText, targetApp) {
    if (typeof newText !== "string") return;
    const restoreIfUnchanged = writeTemporaryText(newText);
    if (!restoreIfUnchanged) return;

    function schedule(seconds, callback) {
        try {
            if (hs.timer.doAfter(seconds, callback)) return;
        } catch (_) {}
        restoreIfUnchanged();
    }
    schedule(0.05, () => {
        try {
            if (targetApp && targetApp.isRunning && !targetApp.isActive) {
                targetApp.activate();
            }
        } catch (_) {}
        schedule(0.04, () => {
            try {
                if (hs.eventtap.keyStroke(["cmd"], "v", targetApp || null) === false) return restoreIfUnchanged();
            } catch (_) {
                restoreIfUnchanged();
                return showToast(t("Unable to send key. Check Event Posting access.", "無法送出按鍵，請確認事件輸入權限。"));
            }
            schedule(0.24, restoreIfUnchanged);
        });
    });
}

// ---------------------------------------------------------------------------
// Text Detection & Parsers (URL, Email, File Path, Word Count, HTML->MD)
// ---------------------------------------------------------------------------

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

function removeLineBreaks(text) {
    // Consume whitespace runs once. Preserve horizontal whitespace away from a line break.
    return text.replace(/[\s\u0085]+/gu, (space, index) => {
        if (!/[\r\n\u0085\u2028\u2029]/.test(space)) return space;
        const end = index + space.length;
        if (!index || end === text.length) return "";
        const left = text.slice(Math.max(0, index - 2), index);
        const right = text.slice(end, end + 2);
        if (/^\p{P}/u.test(right) || (/\p{Script=Han}$/u.test(left) && /^\p{Script=Han}/u.test(right))) return "";
        return " ";
    });
}

async function transformText(operation, text) {
    if (typeof text !== "string") throw new TypeError("Expected text");
    switch (operation) {
        case "toTraditional": return convertChinese(text, false);
        case "toSimplified": return convertChinese(text, true);
        case "uppercase": return text.toUpperCase();
        case "lowercase": return text.toLowerCase();
        case "capitalize": return toCapitalizeWords(text);
        case "trim": return text.trim();
        case "normalizeWhitespace": return text.replace(/[ \t]+/g, " ");
        case "removeLineBreaks": return removeLineBreaks(text);
        case "urlEncode": return encodeURIComponent(text);
        case "urlDecode": return decodeURIComponent(text);
        default: throw new Error("Unknown transform");
    }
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

async function translateWithBob(text) {
    // Keep selected text out of both the script source and the process arguments.
    const script = `use framework "Foundation"
        set inputData to current application's NSFileHandle's fileHandleWithStandardInput()'s readDataToEndOfFile()
        set queryText to (current application's NSString's alloc()'s initWithData:inputData encoding:4) as text
        tell application id "${APP_OPERATIONS["bob.translate"].bundle}" to translate queryText`;
    const result = await hs.task.builder("/usr/bin/osascript").withArgs("-e", script).withInput(text).run();
    return result.exitCode === 0;
}

function isAppRunning(bundleID) {
    try {
        const app = hs.application.matchingBundleID(bundleID);
        return !!(app && app.isRunning);
    } catch (_) {
        return false;
    }
}

async function launchAppByBundleID(bundleID, run) {
    try {
        if (await hs.application.launchOrFocus(bundleID)) return true;
    } catch (_) { /* Try the same bundle through Launch Services. */ }
    if (!currentRun(run)) return false;
    const result = await hs.task.runAsync("/usr/bin/open", ["-b", bundleID]);
    return result.exitCode === 0;
}

async function translateWithEasydict(text, run) {
    const { bundle } = APP_OPERATIONS["easydict.query"];
    if (typeof hs.urlevent.openURLWithBundle !== "function") return false;
    const url = "easydict://query?text=" + encodeURIComponent(text);
    if (!isAppRunning(bundle)) {
        if (!await launchAppByBundleID(bundle, run) || !currentRun(run)) return false;
        await new Promise(resolve => hs.timer.doAfter(0.8, resolve));
    }
    return currentRun(run) && hs.urlevent.openURLWithBundle(url, bundle);
}

async function runAppAction(action, text) {
    const { id, operation } = action;
    if (!state.popupMenuBar || !state.settings.actionEnabled[id] || !state.settings.customActions.includes(action)) return;
    const target = APP_OPERATIONS[operation];
    const run = beginActionRun(id, target.name);
    try {
        for (const step of action.prepare) text = await transformText(step, text);
    } catch (_) {
        if (currentRun(run)) showToast(t("Text conversion failed", "文字轉換失敗"));
        return;
    }
    if (!currentRun(run) || !text.trim()) return;
    try {
        if (!hs.application.pathForBundleID(target.bundle)) {
            showToast(t(`Please install ${target.name} first`, `請先安裝 ${target.name}`));
            return;
        }
        if (operation === "bob.translate" && await translateWithBob(text)) return;
        if (operation === "easydict.query" && await translateWithEasydict(text, run)) return;
    } catch (_) { /* Script errors and URLs can contain selected text. */ }
    if (currentRun(run)) showToast(operation === "bob.translate"
        ? t("Unable to call Bob. Check Automation permission.", "無法呼叫 Bob，請檢查自動化權限")
        : t("Unable to open Easydict", "無法開啟 Easydict"));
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
        if (!res?.success) return { ok: false };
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

function invalidateShortcutOutput(id) {
    if (id !== undefined && id !== state.runningActionId) return;
    state.actionGeneration++;
    state.runningActionId = null;
    state.replacement?.cancel();
    closeShortcutPreview(state.shortcutPreview?.win);
}

function beginActionRun(id, name, output, session) {
    invalidateShortcutOutput();
    state.runningActionId = id;
    return { id, name, output, session, settings: state.settings, generation: state.actionGeneration,
        before: output === "copy" || output === "replace" ? pasteboardChangeCount() : null };
}

function currentRun(run) {
    return run.generation === state.actionGeneration && run.settings === state.settings && run.settings.actionEnabled[run.id];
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
        showToast(t("Unable to preview result", "無法預覽結果"));
    }
}

function originalSelection(session) {
    const { targetApp, selection, text } = session;
    try {
        if (!selection || !hs.permissions.checkAccessibility() || !hs.permissions.checkEventPosting() ||
            !isCaptureTargetActive(targetApp) || appPID(targetApp) !== selection.pid ||
            appPID(hs.application.frontmost()) !== selection.pid) return false;
        const element = hs.ax.focusedElement();
        // AX may return a fresh wrapper for the same field.
        if (!element?.isEqualToElement(selection.element) || element.attributeValue("AXSelectedText") !== text) return false;
        const range = element.attributeValue("AXSelectedTextRange");
        return range?.location === selection.location && range.length === selection.length;
    } catch (_) { return false; }
}

function unchangedBoard(count) {
    return !state.fallbackPollTimer && Number.isSafeInteger(count) && count >= 0 && pasteboardChangeCount() === count;
}

function guardedReplace(run, text) {
    let timer, restore, pasted = false;
    const canPaste = count => currentRun(run) && originalSelection(run.session) && unchangedBoard(count);
    function cancel() {
        if (state.replacement !== pending) return;
        state.replacement = null;
        try { timer?.stop(); } catch (_) {}
        restore?.();
        if (!pasted && currentRun(run)) showShortcutPreview(run.name, text,
            t("Cannot verify selection, permissions or clipboard. Not replaced.", "無法確認原選字、輔助使用與事件輸入權限或剪貼簿，未替換。"));
    }
    const pending = { cancel };
    state.replacement = pending;
    try {
        if (!canPaste(run.before)) return cancel();
        const temporary = writeTemporaryText(text, () => canPaste(run.before));
        // Another copy can precede the post-write count. Only claim a single change.
        if (!Number.isSafeInteger(temporary?.writtenCount) || temporary.writtenCount !== run.before + 1) return cancel();
        restore = temporary;
        timer = hs.timer.doAfter(0.05, () => {
            if (state.replacement !== pending) return;
            try {
                // A read can race another copy of the same text. Verify ownership last.
                if (hs.pasteboard.readString() !== text || !canPaste(restore.writtenCount)) return cancel();
                if (hs.eventtap.keyStroke(["cmd"], "v", run.session.targetApp) === false) return cancel();
                pasted = true;
                timer = hs.timer.doAfter(0.24, cancel);
            } catch (_) { cancel(); }
        });
    } catch (_) { cancel(); }
}

function deliverActionResult(run, text) {
    if (!currentRun(run)) return;
    if (run.output === "ignore" || typeof text !== "string" || !text.trim()) {
        showToast(run.shortcutId ? t("Shortcut completed", "捷徑執行完成") : t("No text returned", "轉換結果為空白"));
        return;
    }
    if (run.output === "replace") return guardedReplace(run, text);
    let reason;
    if (run.output === "copy") {
        if (state.builtInRestore || state.pendingPastes) {
            reason = t("Paste in progress. Not copied.", "正在貼上，未自動複製。");
        } else if (state.fallbackPollTimer) {
            reason = t("Reading a new selection. Not copied.", "正在讀取新選字，未自動複製。");
        } else if (!unchangedBoard(run.before)) {
            reason = t("Clipboard changed or unavailable. Not copied.", "剪貼簿已變更或無法確認，未自動複製。");
        } else if (copyResult(text)) {
            showToast(run.shortcutId ? t("Shortcut result copied", "已複製捷徑結果") : t("Result copied", "已複製轉換結果"));
            return;
        } else reason = t("Copy failed. Try again below.", "複製失敗，請按下方按鈕重試。");
    }
    showShortcutPreview(run.name, text, reason);
}

async function runTransform(action, ctx) {
    if (!state.settings.customActions.includes(action) || !state.settings.actionEnabled[action.id]) return;
    const run = beginActionRun(action.id, action.name, action.output, ctx.session);
    try {
        deliverActionResult(run, await transformText(action.operation, ctx.text));
    } catch (_) {
        if (currentRun(run)) showToast(action.operation === "urlDecode"
            ? t("Invalid URL encoding", "網址文字編碼無效") : t("Text conversion failed", "文字轉換失敗"));
    }
}

async function runMacShortcut(action, ctx) {
    const { shortcutId: id, output } = action;
    const available = () => id && state.settings.customActions.includes(action) && state.settings.actionEnabled[action.id] &&
        action.shortcutId === id && action.output === output && (!state.scannedShortcuts || state.scannedShortcuts.has(id));
    if (!available()) return;
    const run = beginActionRun(action.id, action.name, output, ctx.session);
    run.shortcutId = id;
    const { text } = ctx;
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
    if (!currentRun(run) || !available()) return;
    if (!res?.success || typeof res.result === "number") {
        const code = res?.success ? res.result : Number(/\((-?\d+)\)\s*$/.exec(res?.raw || "")?.[1]);
        if (code === -128) return;
        showToast(code === -1743
            ? t("Allow Automation → Shortcuts Events for Hammerspoon 2", "請允許 Hammerspoon 2 的「自動化 → Shortcuts Events」權限")
            : t("Shortcut failed. Try scanning again.", "捷徑執行失敗，請嘗試重新掃描。"), 2.6);
        return;
    }
    deliverActionResult(run, res.result);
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
    // This built-in reads the source before it requests its own temporary write.
    state.replacement?.cancel();
    const plain = hs.pasteboard.readString();
    if (plain === null || plain === undefined || plain.length === 0) {
        showToast(t("Clipboard has no text", "剪貼簿目前沒有文字"));
        return;
    }
    replaceSelection(plain, targetApp);
}

// ---------------------------------------------------------------------------
// Selection Capture (AX API + Optional Clipboard Fallback)
// ---------------------------------------------------------------------------

function captureSelectionIdentity(element, targetApp, text) {
    try {
        if (!state.settings.customActions.some(item => item.output === "replace" && state.settings.actionEnabled[item.id])) return null;
        const pid = appPID(targetApp);
        const range = element.attributeValue("AXSelectedTextRange");
        if (pid && appPID(hs.application.frontmost()) === pid && Number.isSafeInteger(range?.location) &&
            range.location >= 0 && range.length === text.length && element.attributeValue("AXSelectedText") === text &&
            hs.permissions.checkAccessibility() && hs.permissions.checkEventPosting()) {
            return { pid, element, location: range.location, length: range.length };
        }
    } catch (_) { /* Unsupported AX attributes leave the original selection unverified. */ }
    return null;
}

function readSelectionViaAX(targetApp) {
    try {
        const el = hs.ax.focusedElement();
        if (!el) return null;
        const text = el.attributeValue("AXSelectedText");
        if (typeof text === "string" && text.trim().length > 0) {
            return { text, selection: captureSelectionIdentity(el, targetApp, text) };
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

    const ax = readSelectionViaAX(targetApp);
    if (!isCaptureTargetActive(targetApp)) return;
    if (ax) {
        callback({ ...ax, html: null, targetApp, pos });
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

    // Don't snapshot temporary replacement text as the user's clipboard during Cmd+C polling.
    state.replacement?.cancel();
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

        case "dictionary":
            return {
                title: t("Dictionary", "字典查詢"),
                icon: actionIcon(id),
                shortcut: "D",
                fn: () => lookupInDictionary(text),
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

        default:
            return null;
    }
}

function currentActionMap() {
    return new Map(getActionDefs(state.settings, ACTION_DEFS, state.scannedShortcuts).map(def => [def.id, def]));
}

function buildActionItem(def, ctx) {
    if (def.group !== "custom") return buildSingleActionMenuItem(def.id, ctx);
    if (def.type === "shortcut" && !def.unavailable) return { title: actionLabel(def), icon: def.icon(), fn: () => runMacShortcut(def.action, ctx) };
    if (def.type === "search") return customSearchItem(def, ctx.text);
    if (def.type === "app") {
        const { operation } = def.action;
        return { title: `${APP_OPERATIONS[operation].name} · ${actionLabel(def)}`, icon: def.icon(),
            fn: () => runAppAction(def.action, ctx.text) };
    }
    if (def.type === "transform") return { title: actionLabel(def), icon: def.icon(), fn: () => runTransform(def.action, ctx) };
    return null;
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
            const item = buildActionItem(def, ctx);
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

    const iconType = state.settings.badgeIcon || "sparkle";
    const white = { white: 1, alpha: 0.98 };
    const cx = BADGE_WIDTH / 2;
    const cy = (BADGE_HEIGHT - 2) / 2;
    if (iconType === "sparkle") {
        try {
            const image = HSImage.fromPath(`${__dirname}/assets/popmenu-a21-badge.svg`);
            if (image) {
                image.size = new HSSize(16, 16);
                image.template = false;
                elements.push({ type: "image", image, frame: { x: 10, y: 7, w: 16, h: 16 } });
                return elements;
            }
        } catch (_) {}
        return buildBadgeElementsForIcon(elements, "menu", white, cx, cy);
    }
    return buildBadgeElementsForIcon(elements, iconType, white, cx, cy);
}

function buildBadgeElementsForIcon(elements, iconType, white, cx, cy) {
    const iconTypeSafe = iconType === "bolt" ? iconType : "menu";
    if (iconTypeSafe === "sparkle") {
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
    } else if (iconTypeSafe === "bolt") {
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
    state.prefsSpare?.win.destroy();
    state.prefsSpare = null;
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

// Check metadata first, then bound the read itself in case the file grows.
function readActionPackFile(filePath) {
    const script = `
        ObjC.import("Foundation");
        const path = ${JSON.stringify(filePath)};
        const attributes = $.NSFileManager.defaultManager.attributesOfItemAtPathError(path, null);
        let raw = null;
        if (ObjC.unwrap(attributes.objectForKey($.NSFileType)) === "NSFileTypeRegular" &&
            ObjC.unwrap(attributes.objectForKey($.NSFileSize)) <= ${PACK_LIMIT}) {
            const file = $.NSFileHandle.fileHandleForReadingAtPath(path);
            try {
                const data = file.readDataOfLength(${PACK_LIMIT + 1});
                if (data.length <= ${PACK_LIMIT}) raw = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
            } finally { file.closeFile; }
        }
        raw;
    `;
    return hs.osascript.javascript(script).then(res => res?.success ? res.result : null);
}

async function actionPackFile(ids, isCurrent) {
    const title = ids ? t("Export Actions", "匯出動作") : t("Import Actions", "匯入動作");
    const choose = ids ? `choose file name with prompt "${title}" default name "actions.popmenu.json"`
        : `choose file with prompt "${title}"`;
    const script = `
        activate
        try
            set f to ${choose}
            return POSIX path of f
        on error number -128
            return ""
        end try
    `;
    const canceled = { ok: false, canceled: true };
    const failed = { ok: false, error: t("Cannot read or write this file. Use UTF-8 JSON up to 1 MiB.", "無法讀寫檔案。請使用不超過 1 MiB 的 UTF-8 JSON。") };
    let raw;
    if (ids) {
        const actions = state.settings.customActions.filter(item => ids.includes(item.id));
        if (actions.length !== ids.length) return canceled;
        try { raw = serializeActionPack(actions); }
        catch (_) { return { ok: false, error: t("Check action fields, 100-action and 1 MiB limits.", "請確認動作欄位及 100 筆、1 MiB 上限。") }; }
    }
    const finishDialog = beginPrefsFileDialog(isCurrent);
    try {
        const result = await runAppleScriptSubprocess(script);
        if (!result.success) return failed;
        const path = result.result;
        if (!path || !isCurrent()) return canceled;
        if (/\.shortcut$/i.test(path)) return { ok: false, error: t("Open .shortcut files in the macOS Shortcuts app.", "請在 macOS「捷徑」App 加入 .shortcut 檔。") };
        if (ids) return await writeTextFileUTF8(path, raw) ? { ok: true, fileName: path.split("/").pop() } : failed;
        const text = await readActionPackFile(path);
        if (!isCurrent()) return canceled;
        if (typeof text !== "string") return failed;
        const parsed = parseActionPack(text);
        if (parsed.ok) return parsed;
        if (parsed.error === "shortcut") return { ok: false, error: t(
            "Pack contains macOS shortcuts. Use Add Action for shortcuts and export other actions separately.",
            "此動作包含 macOS 捷徑。請在「新增動作」加入本機捷徑，其他動作請另行匯出。") };
        const at = parsed.index === undefined ? "" : ` · actions[${parsed.index}]`;
        return { ok: false, error: t("Invalid action pack. Use Backup & Updates for settings.", "動作包格式錯誤。設定備份請到「備份與更新」匯入。") + at };
    } catch (_) { return failed; }
    finally { finishDialog(); }
}

// Navigation can invalidate a result without replacing the window or opening a new picker.
let prefsDialogId = 0;
function beginPrefsFileDialog(isCurrent) {
    const id = ++prefsDialogId;
    const win = state.prefsWindow;
    setPrefsWindowLevel("normal");
    return () => {
        if (id !== prefsDialogId || win !== state.prefsWindow) return;
        setPrefsWindowLevel("floating");
        if (isCurrent()) reactivateHammerspoon();
    };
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

function exportSettingsToFile(isCurrent) {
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
    const finishDialog = beginPrefsFileDialog(isCurrent);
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
            if (!filePath || !isCurrent()) {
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
        .finally(finishDialog);
}

function importSettingsFromFile(isCurrent) {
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
    const finishDialog = beginPrefsFileDialog(isCurrent);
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
                if (parsed.format === "popmenu-actions") {
                    return { ok: false, error: t("A popmenu-actions file is not a settings backup.", "popmenu-actions 動作包不是設定備份。") };
                }
                const knownKeys = new Set(Object.keys(createDefaultSettings()));
                knownKeys.add("customSearches");
                knownKeys.add("enabledShortcuts");
                const hasKnownKey = Object.keys(parsed).some((k) => knownKeys.has(k));
                if (!hasKnownKey) {
                    return { ok: false, error: t("No recognized PopMenu settings keys found", "找不到可識別的 PopMenu 設定欄位"), settings: state.settings };
                }
                const { field, invalidIndexes } = normalizeCustomActions(parsed);
                if (parsed[field] !== undefined && (!Array.isArray(parsed[field]) || invalidIndexes.length)) {
                    const at = invalidIndexes.length ? `[${invalidIndexes[0]}]` : "";
                    return { ok: false, error: t("Invalid ", "無效的 ") + field + at };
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
                        item?.output !== undefined && !LEGACY_SHORTCUT_OUTPUTS.includes(item.output));
                    if (invalid >= 0) return { ok: false, error: t("Invalid ", "無效的 ") + `enabledShortcuts[${invalid}].output` };
                }
                const imported = mergeSettings(parsed);
                if (!persistSettings(imported)) {
                    return { ok: false, error: t("Could not save settings.", "無法儲存設定。"), settings: state.settings };
                }
                invalidateShortcutOutput();
                state.settings = imported;
                if (pendingMigration.delete(imported)) notifyMigration();
                if (!state.settings.enabled) hideBadge();
                rebuildBadgeAppearance(false);
                refreshStatusBar();
                updatePrefsWindowTitle();
                const fileName = filePath.split("/").pop() || filePath;
                return { ok: true, path: filePath, fileName, settings: state.settings };
            });
        })
        .catch((err) => ({ ok: false, error: t("Import failed: ", "匯入失敗：") + err, settings: state.settings }))
        .finally(finishDialog);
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
    const actionDefs = () => getActionDefs(currentState.settings, deps.actionDefs, currentState.scannedShortcuts);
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
        if (enabled && currentState.settings.customActions.some(item => item.id === id && item.type === "shortcut" && !item.shortcutId)) return currentState.settings;
        if (!enabled && id.startsWith("custom:")) deps.invalidateShortcutOutput?.(id);
        currentState.settings.actionEnabled[id] = !!enabled;
        return save();
    }

    function moveAction(id, delta) {
        const settings = currentState.settings;
        if (!knownAction(id) || !Number.isInteger(delta) || !delta) return settings;
        const { actionOrder, pinnedActionIds: pins } = settings;
        const pinned = pins.includes(id);
        const order = pinned ? [...pins] : actionOrder.filter(key => !pins.includes(key));
        const index = order.indexOf(id);
        const target = index + delta;
        if (target < 0 || target >= order.length) return settings;
        order.splice(index, 1);
        order.splice(target, 0, id);
        if (pinned) settings.pinnedActionIds = order;
        else {
            // Keep each pin's slot for when it returns to the ordinary list.
            let next = 0;
            settings.actionOrder = actionOrder.map(key => pins.includes(key) ? key : order[next++]);
        }
        return save();
    }

    function enableAllActions() {
        const { actionOrder, actionEnabled, customActions } = currentState.settings;
        for (const id of actionOrder) actionEnabled[id] = true;
        for (const item of customActions) if (item.type === "shortcut" && !item.shortcutId) actionEnabled[item.id] = false;
        return save();
    }

    function saveCustomAction(input) {
        const settings = currentState.settings;
        const actions = settings.customActions;
        let id = input?.id;
        const existing = actions.find(item => item.id === id);
        if (id !== undefined && !existing) return { ok: false, error: "missing" };
        if (existing && input.type !== existing.type) return { ok: false, error: "type" };
        const names = builtInNames(deps.actionDefs);
        if (existing && typeof input.name === "string" && existing.name === input.name.trim() && LEGACY_SEARCH_NAMES.has(existing.name.toLowerCase())) {
            names.delete(existing.name.toLowerCase());
        }
        for (const item of actions) if (item !== existing) names.add(item.name.toLowerCase());
        const result = validateCustomAction(input, names);
        if (!result.ok) return result;
        const scannedName = result.action.type === "shortcut" && currentState.scannedShortcuts?.get(result.action.shortcutId);
        const action = scannedName ? { ...result.action, shortcutName: scannedName } : result.action;
        if (action.type === "shortcut" && !action.shortcutId) return { ok: false, error: "shortcut" };
        const changes = { customActions: [...actions] };
        if (existing) {
            if (Object.keys(action).every(key => existing[key] === action[key])) return { ok: true, id };
            changes.customActions[actions.indexOf(existing)] = { id, ...action };
        } else {
            id = nextCustomId(settings);
            changes.customActions.push({ id, ...action });
            changes.actionOrder = [...settings.actionOrder, id];
            changes.actionEnabled = { ...settings.actionEnabled, [id]: true };
        }
        try {
            if (!deps.persistSettings({ ...settings, ...changes })) return { ok: false, error: "save" };
        } catch (_) { return { ok: false, error: "save" }; }
        Object.assign(settings, changes);
        if (existing) deps.invalidateShortcutOutput?.(id);
        if (pendingMigration.delete(settings)) notifyMigration();
        return { ok: true, id };
    }

    function removeCustomActions(ids) {
        const settings = currentState.settings;
        if (!Array.isArray(ids) || !ids.length) return { ok: false, error: "missing" };
        const removing = new Set(ids);
        const keep = id => !removing.has(id);
        const customActions = settings.customActions.filter(item => keep(item.id));
        if (settings.customActions.length - customActions.length !== ids.length) return { ok: false, error: "missing" };
        const changes = {
            customActions,
            actionOrder: settings.actionOrder.filter(keep),
            pinnedActionIds: settings.pinnedActionIds.filter(keep),
            actionEnabled: { ...settings.actionEnabled },
        };
        for (const id of ids) delete changes.actionEnabled[id];
        try {
            if (!deps.persistSettings({ ...settings, ...changes })) return { ok: false, error: "save" };
        } catch (_) { return { ok: false, error: "save" }; }
        // Unrelated in-flight conversions retain their settings and action identities.
        Object.assign(settings, changes);
        for (const id of ids) deps.invalidateShortcutOutput?.(id);
        if (pendingMigration.delete(settings)) notifyMigration();
        deps.refreshStatusBar();
        return { ok: true, count: ids.length };
    }

    function removeCustomAction(id) {
        const result = removeCustomActions([id]);
        return result.ok ? { ok: true, id } : result;
    }

    function setActionPinned(id, pinned) {
        const pins = currentState.settings.pinnedActionIds;
        if (!knownAction(id) || typeof pinned !== "boolean") return { ok: false, error: "missing" };
        if (pins.includes(id) === pinned) return { ok: true, id };
        if (pinned && pins.length >= MAX_PINS) return { ok: false, error: "limit" };
        if (pinned) pins.push(id);
        else pins.splice(pins.indexOf(id), 1);
        save();
        return { ok: true, id };
    }

    function resetPreferences() {
        const defaults = makeDefaults();
        try {
            if (!deps.persistSettings(defaults)) return null;
        } catch (_) { return null; }
        deps.invalidateShortcutOutput?.();
        currentState.settings = defaults;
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

    function syncShortcutNames(shortcuts, { preview = false } = {}) {
        const names = new Map(shortcuts.map(item => [item.id, item.name]));
        currentState.scannedShortcuts = names;
        let changed = false;
        for (const item of currentState.settings.customActions) {
            if (item.type !== "shortcut" || !item.shortcutId) continue;
            const name = names.get(item.shortcutId);
            if (!name) deps.invalidateShortcutOutput?.(item.id);
            else if (!preview && name !== item.shortcutName) {
                item.shortcutName = name;
                changed = true;
            }
        }
        if (changed) save();
    }

    function commitActionImport(plan, decisions = []) {
        const result = applyActionImport(currentState.settings, plan, decisions);
        if (!result.ok || !(result.counts.added || result.counts.updated)) return result;
        try {
            if (!deps.persistSettings(result.settings)) return { ok: false, error: "save" };
        } catch (_) { return { ok: false, error: "save" }; }
        deps.invalidateShortcutOutput?.();
        if (pendingMigration.delete(currentState.settings)) notifyMigration();
        currentState.settings = result.settings;
        deps.refreshStatusBar();
        return result;
    }

    return {
        planActionImport: pack => planActionImport(currentState.settings, pack),
        previewActionImport: (plan, decisions) => applyActionImport(currentState.settings, plan, decisions),
        commitActionImport,
        getPreferencesSnapshot: () => ({
            settings: currentState.settings,
            actionDefs: actionDefs(),
            maxPins: MAX_PINS,
            appOperations: APP_OPERATIONS,
            transformNames: TRANSFORM_NAMES,
            transformOutputs: TRANSFORM_OUTPUTS,
            shortcutOutputs: SHORTCUT_OUTPUTS,
            openccPath: deps.openccPath(),
            currentVersion: deps.currentVersion,
        }),
        setPreference,
        validateSearchTemplate,
        saveCustomAction,
        removeCustomAction,
        removeCustomActions,
        setActionPinned,
        setActionEnabled,
        moveAction,
        enableAllActions,
        resetPreferences,
        listRunningApps,
        loadRunningAppIcon,
        getScannedShortcutName: id => currentState.scannedShortcuts?.get(id),
        syncShortcutNames,
    };
}

function createLivePreferencesController() {
    return createPreferencesController({
        state,
        actionDefs: ACTION_DEFS,
        saveSettings,
        persistSettings,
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
    return (hs.screen.main() || hs.screen.primary())?.frame || { x: 0, y: 0, w: 1440, h: 900 };
}

// Fonts and stack dimensions are fixed at build time. Keep the old window until
// its replacement is ready, and ignore delayed completions from retired views.
function buildPreferencesWindow(layout, navigation) {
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
            screenForFrame: preferencesScreen,
            scanShortcuts: scanInputShortcuts,
            readActionPack: isCurrent => actionPackFile(null, isCurrent),
            exportActionPack: actionPackFile,
            exportSettings: exportSettingsToFile,
            importSettings: importSettingsFromFile,
            checkUpdateNow: checkForUpdates,
            switchPage: (page, appearanceChanged) => {
                if (state.prefsWindow !== win) return;
                const frame = win.getFrame();
                const next = appearanceChanged
                    ? preferencesLayout(preferencesScreen(frame), state.settings.actionOrder.length, state.settings, frame)
                    : { ...layout, frame };
                showPreferencesPage(next, { ...page, entering: true });
            },
            relayout: (page) => {
                if (state.prefsWindow !== win) return;
                const position = win.getFrame();
                const next = preferencesLayout(preferencesScreen(position), state.settings.actionOrder.length, state.settings, position);
                if (next.key === layout.key) return false;
                showPreferencesPage(next, page);
                return true;
            },
        }, layout, navigation);
    } catch (error) {
        win.destroy();
        throw error;
    }
    return { win, view };
}

// At most two native trees per layout. Retire both when fixed dimensions change.
function showPreferencesPage(layout, page) {
    const current = { win: state.prefsWindow, view: state.prefsView };
    const sameLayout = current.view?.layoutKey === layout.key;
    const cached = sameLayout && (current.view.tab === page.tab ? current : state.prefsSpare);
    const target = cached || buildPreferencesWindow(layout, page);
    if (!sameLayout) {
        closePreferencesWindow(true);
    } else if (target !== current) {
        current.win.hide();
        state.prefsSpare = current;
    }
    state.prefsWindow = target.win;
    state.prefsView = target.view;
    if (cached) {
        // A file picker may have lowered this page before it was hidden.
        setPrefsWindowLevel("floating");
        const frame = target.win.getFrame();
        if (["x", "y", "w", "h"].some(key => frame[key] !== layout.frame[key])) target.win.setFrame(layout.frame);
        target.view.activate(page);
        // Activation can trigger a nested relayout and retire both cached windows.
        if (state.prefsView !== target.view) return;
    }
    updatePrefsWindowTitle();
    target.win.show();
}

function openPreferencesWindow() {
    const position = state.prefsWindow?.getFrame();
    const layout = preferencesLayout(preferencesScreen(position), state.settings.actionOrder.length, state.settings, position);
    showPreferencesPage(layout, { tab: "actions", entering: true });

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
    const icon = isOn
        ? makeMenuBarLogoIcon() || makeSymbolIcon("ellipsis.bubble", 17)
        : makeSymbolIcon("pause.circle", 17);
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
            disabled: def.type === "shortcut" && !def.action.shortcutId,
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
    state.scannedShortcuts = null;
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
    module.exports.__test = { createPreferencesController, createLivePreferencesController, buildSearchURL, transformText,
        parseActionPack, serializeActionPack, planActionImport, applyActionImport };
}
