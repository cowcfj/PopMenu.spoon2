// Fixed rows share a window. Only the action viewport scrolls; General pages its lists.
function preferencesLayout(screen, actionCount, settings = {}, position) {
    // AppKit can abort the host on NaN. HSRect fields need not be own properties.
    if (!screen || ![screen.x, screen.y, screen.w, screen.h].every(Number.isFinite) || screen.w <= 16 || screen.h <= 16) {
        screen = { x: 0, y: 0, w: 1440, h: 900 };
    }
    const size = settings.uiFontSize || 14;
    const density = settings.uiDensity || "auto";
    const chrome = 196;
    const available = screen.h - 16 - chrome;
    const compact = Math.max(28, size + 12);
    const pitch = density === "standard" ? 38 : density === "compact" ? compact
        : Math.max(34, Math.min(38, Math.floor(available / Math.max(8, actionCount))));
    const lines = Math.max(5, Math.min(Math.max(8, actionCount), Math.floor(available / pitch)));
    const gap = Math.min(8, pitch - 24);
    const rowHeight = pitch - gap;
    const w = Math.min(screen.w - 16, 746 + (size - 14) * 28);
    const h = chrome + lines * pitch;
    const origin = (start, total, extent, old) => Math.max(start, Math.min(start + total - extent,
        Number.isFinite(old) ? old : Math.round(start + (total - extent) / 2)));
    const x = origin(screen.x, screen.w, w, position?.x);
    const y = origin(screen.y, screen.h, h, position?.y);
    return { frame: { x, y, w, h }, columns: 1, lines, gap, rowHeight, key: [w, h, lines, gap, rowHeight, size, density].join(":") };
}

function createPreferencesView(window, controller, commands = {}, layout, navigation = {}) {
    const initial = controller.getPreferencesSnapshot();
    const size = initial.settings.uiFontSize;
    const density = initial.settings.uiDensity;
    layout = layout || preferencesLayout(window.getFrame(), initial.actionDefs.length, initial.settings);
    const { lines, gap, rowHeight } = layout;
    let definitions;
    let actionCount = initial.actionDefs.length;
    const sections = {
        appearance: ["Window & Language", "語言與視窗", "globe"],
        badge: ["Badge & Trigger", "浮動按鈕與觸發", "paintpalette"],
        pins: ["Menu & Pins", "選單與釘選", "pin"],
        customSearches: ["Custom Searches", "自訂搜尋", "magnifyingglass"],
        shortcuts: ["macOS Shortcuts", "macOS 捷徑", "square.stack.3d.up"],
        exclusions: ["Excluded Apps", "排除 App", "app.badge"],
        backup: ["Backup & Updates", "備份與更新", "arrow.triangle.2.circlepath"],
    };
    const heading = hs.ui.string("");
    const status = hs.ui.string("");
    const hint = hs.ui.string("");
    const track = [], insertionLines = [];
    let shown = false, geometry, measureTimer, drag, wheel = 0, lastWheel = 0, dragHint = "";
    let hovered = "", pinnedHelp = "", actionItems = [], actionSummary = "";
    let actionOffset = navigation.actionOffset || 0;
    let notice = "";

    const scanSummary = hs.ui.string("");
    const listRule = HSColor.hex("#00000000");
    const listTitle = hs.ui.string("");
    const rows = [];
    const dark = hs.hostinfo?.interfaceStyle?.() === "dark";
    const accent = dark ? "#126BCD" : "#0863CC";
    const neutral = dark ? "#404650" : "#E4EAF2";
    const ink = dark ? "#F1F4FA" : "#20324A";
    const labelFont = HSFont.system(size);
    const controlFont = HSFont.system(Math.max(12, size - 1), "medium");
    let tabs, toolbar, previous, next, enableAll, reset;
    let { tab = "actions", section = "", pageIndex = 0, query = "", shortcuts = null, scanFailed = false } = navigation;
    let generation = 0;
    // An in-flight scan never replaces the last completed result or error.
    let scanning = false;
    function clearHelp() {
        hovered = pinnedHelp = "";
        showHint();
    }
    function showHint() {
        const scanError = section === "shortcuts" && scanFailed && !scanning
            ? t("Scan failed. Check Automation access to Shortcuts Events for Hammerspoon 2.",
                "掃描失敗，請確認 Hammerspoon 2 的「自動化 → Shortcuts Events」權限。") : "";
        hint.set(dragHint || hovered || pinnedHelp || scanError || notice);
    }
    function invalidate() {
        generation++;
        scanning = false;
        cancelDrag();
        clearHelp();
    }
    function retire() {
        shown = false;
        resetGeometry();
        invalidate();
    }
    window.onShow(() => { shown = true; prepareGeometry(); });
    window.onHide(retire);
    window.onDestroy?.(retire);
    let chinese = initial.settings.language === "zh-Hant";

    const t = (en, zh) => chinese ? zh : en;
    const set = (key, value) => { controller.setPreference(key, value); refresh(); };
    function choices(settings, label, key, options) {
        return { label, options: options.map(([value, title, color]) => ({
            title, color, selected: value === settings[key],
            select() {
                if (value !== settings[key]) set(key, value);
                if (key === "badgeTheme" || key === "badgeIcon") commands.previewBadge?.();
            },
        })) };
    }
    const rowItem = (label, value, onValue, before = "", onBefore = null, after = "", onAfter = null) => ({
        label, value, onValue, before, onBefore, after, onAfter,
    });

    const withHelp = (row, en, zh) => ({ ...row, help: t(en, zh) });

    function exclusionHeader(count) {
        return [
            rowItem(t("Choose Running App…", "選擇執行中的 App…"), t("Choose", "選擇"), chooseRunningApp),
            rowItem(t("Add Bundle ID…", "加入 Bundle ID…"), t("Add", "加入"), addBundleID),
            { divider: true },
            withHelp({ heading: t(`Excluded Apps (${count})`, `已排除的 App（${count}）`) },
                "Exclusions stop the automatic badge, not the manual hotkey.", "排除 App 只停用自動浮動按鈕，仍可使用手動快捷鍵。"),
        ];
    }

    function listHeader(settings, rowCount) {
        if (section === "pins") {
            const count = settings.pinnedActionIds.length;
            const total = `${count}/${initial.maxPins}`;
            return [
                withHelp(choices(settings, t("Selection Menu", "選取選單"), "menuMode", [["full", t("Full", "完整")], ["compact", t("Compact", "精簡")]]),
                    "Compact shows pins (or the first 3 available single actions), then smart matches. Other single actions go in More Actions.",
                    "精簡模式先列可見釘選，沒有時改列前三個可用普通單項，再列符合的智慧動作。其餘單項收入「更多動作」。"),
                count >= initial.maxPins ? { label: t("Unpin an action first.", "已達上限，請先取消釘選。") }
                    : rowItem(t("Pin Action…", "釘選動作…"), t("Pin", "釘選"), () => chooseAction(false)),
                { divider: true },
                withHelp({ heading: t(`Pinned Actions (${total})`, `已釘選動作（${total}）`) },
                    "Up to 6 pins, ordered independently. Disabled pins keep their slots. Smart actions need a match.",
                    "最多釘選六項，排序獨立。停用仍佔名額，智慧動作只在選字符合時顯示。"),
            ];
        }
        if (section === "shortcuts") return shortcutHeader(settings, rowCount);
        if (section === "exclusions") return exclusionHeader(settings.autoBadgeExcludedApps.length);
        if (section !== "customSearches") return [];
        const count = settings.customSearches.length;
        return [
            rowItem(t("Add Search…", "新增搜尋…"), t("Add", "新增"), () => editSearch()),
            rowItem(t("Delete Search…", "刪除搜尋…"), count ? t("Delete", "刪除") : "", count ? () => chooseAction(true) : null),
            { divider: true },
            { heading: t(`Custom Searches (${count})`, `自訂搜尋（${count}）`) },
        ];
    }

    function pinRows(settings) {
        const pins = settings.pinnedActionIds;
        if (!pins.length) return [{ label: t("No pinned actions yet", "尚未釘選動作") }];
        return pins.map((id, i) => {
            const def = definitions.get(id);
            const suffix = settings.actionEnabled[id] === false ? t(" · Disabled", " · 已停用") : "";
            const move = delta => {
                controller.movePinnedAction(id, delta);
                pageIndex = Math.floor((i + delta) / (lines - 4));
                refresh();
            };
            return rowItem(t(def.label, def.labelZh || def.label) + suffix, t("Unpin", "取消釘選"), () => {
                controller.setActionPinned(id, false);
                refresh();
            }, i > 0 ? "↑" : "", () => move(-1), i < pins.length - 1 ? "↓" : "", () => move(1));
        });
    }

    function shortcutHeader(settings, count) {
        const configured = settings.enabledShortcuts.length;
        let summary = t("Not scanned", "尚未掃描");
        if (scanning) summary = t("Scanning…", "掃描中…");
        else if (scanFailed) summary = shortcuts ? t("Scan failed · Last result", "掃描失敗 · 上次結果") : t("Scan failed", "掃描失敗");
        else if (shortcuts) summary = t(`Found ${shortcuts.length} input shortcut(s)`, `本次找到 ${shortcuts.length} 個`);
        const status = summary + t(` · ${configured} enabled`, ` · 已啟用 ${configured} 個`);
        const scanLabel = scanning || shortcuts || scanFailed ? t("Rescan", "重新掃描") : t("Scan", "掃描");
        return [
            rowItem(t("Scan input shortcuts", "掃描可接收輸入的捷徑"), scanLabel, scanShortcuts),
            { summary: status },
            { divider: true },
            withHelp({ heading: t(`Shortcuts (${count})`, `捷徑（${count}）`), output: t("Output result mode", "輸出結果方式") },
                "Copy: copy if safe, otherwise preview. Preview: choose whether to copy. Ignore: run and discard output. Off: remove from menu.",
                "複製：無法安全複製時改用預覽。預覽：自行決定是否複製。忽略：執行但不取用結果。關閉：從選單移除。"),
        ];
    }

    function shortcutRows(settings) {
        const labels = { off: t("Off", "關閉"), copy: t("Copy", "複製"), preview: t("Preview", "預覽"), ignore: t("Ignore", "忽略") };
        const descriptions = {
            off: t("Remove this shortcut from PopMenu.", "從 PopMenu 移除此捷徑。"),
            copy: t("Copy text; preview if the clipboard changed or is unverified, writing failed, or a new selection is being read.", "嘗試複製文字；剪貼簿變動、無法確認、寫入失敗或正在讀取新選字時改用預覽。"),
            preview: t("Show a preview and let you decide whether to copy.", "顯示預覽，由你決定是否複製。"),
            ignore: t("Run the shortcut without using its result.", "執行捷徑但不取用結果。"),
        };
        const enabled = new Map(settings.enabledShortcuts.map(item => [item.id, item.output || "copy"]));
        const found = new Set((shortcuts || []).map(item => item.id));
        const items = settings.enabledShortcuts.concat((shortcuts || []).filter(item => !enabled.has(item.id)));
        return items.map(({ id, name }) => {
            const mode = enabled.get(id) || "off";
            const missing = shortcuts && !scanning && !scanFailed && !found.has(id);
            const suffix = missing ? t(" · Not found", " · 未找到") : "";
            return rowItem(name + suffix, labels[mode], () => {
                const request = beginDialog();
                const options = Object.entries(labels).map(([value, label]) => ({
                    mode: value,
                    text: (value === mode ? "✓ " : "") + label,
                    subText: descriptions[value],
                }));
                const chooser = hs.chooser.create().setChoices(options);
                chooser.searchSubText = true;
                chooser.placeholder = t(`Output result mode: ${name}`, `輸出結果方式：${name}`);
                chooser.onSelect = choice => {
                    if (request !== generation || settings !== controller.getPreferencesSnapshot().settings) return;
                    invalidate();
                    if (!choice || choice.mode === mode) return;
                    controller.setShortcutMode(id, name, choice.mode);
                    refresh();
                };
                chooser.show();
            });
        });
    }

    function settingsRows(settings) {
        if (!section) {
            return Object.entries(sections).map(([key, [en, zh, symbol]]) => ({
                ...rowItem(t(en, zh), t("Configure…", "設定…"), () => openSection(key)), symbol,
            }));
        }
        if (section === "pins") return pinRows(settings);
        if (section === "shortcuts") return shortcutRows(settings);
        if (section === "customSearches") {
            if (!settings.customSearches.length) return [{ label: t("No custom searches yet", "尚未新增自訂搜尋") }];
            return settings.customSearches.map(item => rowItem(`${item.name} · ${definitions.get(item.id).desc}`,
                t("Edit…", "編輯…"), () => editSearch(item)));
        }
        if (section === "exclusions") {
            const ids = settings.autoBadgeExcludedApps || [];
            if (!ids.length) return [{ label: t("No apps excluded yet", "尚未排除任何 App") }];
            return ids.map(bundleID => rowItem(bundleID, t("Remove", "移除"), () => {
                set("autoBadgeExcludedApps", ids.filter(id => id !== bundleID));
            }));
        }
        const pages = {
            appearance: [
                choices(settings, t("Interface Language", "介面語言"), "language", [["en", "English"], ["zh-Hant", "繁體中文"]]),
                rowItem(t("Interface Text Size", "介面文字大小"), `${settings.uiFontSize} pt`, null,
                    "−", () => set("uiFontSize", Math.max(12, settings.uiFontSize - 1)),
                    "+", () => set("uiFontSize", Math.min(18, settings.uiFontSize + 1))),
                withHelp(choices(settings, t("Interface Density", "介面密度"), "uiDensity", [
                    ["auto", t("Auto", "自動")], ["standard", t("Standard", "標準")], ["compact", t("Compact", "緊湊")],
                ]),
                    "Compact density reduces row spacing here. It does not change the selection menu in Menu & Pins.",
                    "「緊湊」只縮小偏好設定的列距，不影響「選單與釘選」的精簡模式。"),
                withHelp(choices(settings, t("Chinese Converter", "簡繁轉換引擎"), "zhConverterEngine", [["auto", t("Auto", "自動")], ["opencc", "OpenCC"], ["macos", "macOS"]]),
                    "Auto prefers OpenCC, then macOS. Selecting OpenCC shows a warning if it is unavailable.",
                    "自動模式優先使用 OpenCC，找不到時改用 macOS；指定 OpenCC 而無法使用時會提示。"),
                rowItem(t("Show Menu Bar Icon", "顯示選單列圖示"), settings.showMenuBarIcon === false ? t("Off", "關閉") : t("On", "開啟"), () => set("showMenuBarIcon", settings.showMenuBarIcon === false)),
            ],
            badge: [
                withHelp(rowItem(t("Auto Floating Badge", "自動浮動按鈕"), settings.enabled ? t("On", "開啟") : t("Off", "關閉"), () => set("enabled", !settings.enabled)),
                    "Show the badge after selecting text. The manual hotkey still works when this is off.",
                    "選取文字後自動顯示浮動按鈕。關閉後仍可使用手動快捷鍵（預設 ⌥⇧P）。"),
                withHelp(rowItem(t("Clipboard Fallback", "剪貼簿備援"), settings.useClipboardFallback ? t("On", "開啟") : t("Off", "關閉"), () => set("useClipboardFallback", !settings.useClipboardFallback)),
                    "If selection reading fails, try ⌘C and restore supported clipboard formats. Not available in every app.",
                    "讀不到選字時，嘗試用 ⌘C 讀取，再盡量還原剪貼簿。部分 App 不適用。"),
                choices(settings, t("Badge Theme", "按鈕配色"), "badgeTheme", [
                    ["blue", t("Blue", "海洋藍"), "#0763CB"], ["amber", t("Amber", "琥珀金"), "#F7B649"],
                    ["noir", t("Noir", "曜石黑"), "#262833"],
                ]),
                choices(settings, t("Badge Icon", "按鈕圖示"), "badgeIcon", [
                    ["menu", t("≡ Menu", "≡ 選單")], ["sparkle", t("✦ Star", "✦ 星芒")], ["bolt", t("ϟ Bolt", "ϟ 閃電")],
                ]),
                withHelp(rowItem(t("Hover Open Delay", "懸停展開延遲"), `${Math.round(settings.hoverOpenDelay * 1000)} ms`, null, "−", () => set("hoverOpenDelay", Math.max(0.02, Number((settings.hoverOpenDelay - 0.01).toFixed(2)))), "+", () => set("hoverOpenDelay", Math.min(0.30, Number((settings.hoverOpenDelay + 0.01).toFixed(2)))),),
                    "How long the pointer rests on the badge before the menu opens.",
                    "滑鼠停留在浮動按鈕上多久後，自動展開選單。"),
                withHelp(rowItem(t("Auto-Hide Timeout", "自動隱藏時間"), `${settings.badgeAutoHideSeconds.toFixed(1)}${t(" s", " 秒")}`, null, "−", () => set("badgeAutoHideSeconds", Math.max(2, Number((settings.badgeAutoHideSeconds - 0.5).toFixed(1)))), "+", () => set("badgeAutoHideSeconds", Math.min(10, Number((settings.badgeAutoHideSeconds + 0.5).toFixed(1))))),
                    "How long an unused badge stays visible before it disappears.",
                    "浮動按鈕未使用時，多久後自動消失。"),
                rowItem(t("Preview Floating Badge", "預覽浮動按鈕"), t("Preview", "預覽"), () => commands.previewBadge?.()),
            ],
            backup: [
                rowItem(t("Export Settings…", "匯出設定…"), t("Export", "匯出"), () => runCommand("exportSettings")),
                rowItem(t("Import Settings…", "匯入設定…"), t("Import", "匯入"), () => runCommand("importSettings")),
                choices(settings, t("Update Check Mode", "檢查更新方式"), "updateCheckMode", [["manual", t("Manual", "手動")], ["auto", t("Auto", "自動")]]),
                rowItem(t("Check for Updates…", "檢查更新…"), t("Check", "檢查"), () => runCommand("checkUpdateNow")),
            ],
        };
        return pages[section] || [];
    }

    function setStatus(message) {
        if (tab === "general" && section) {
            notice = message || "";
            showHint();
        }
    }

    function beginDialog() {
        const request = ++generation;
        if (scanning) {
            scanning = false;
            refresh();
        }
        return request;
    }

    async function scanShortcuts() {
        const request = ++generation;
        const { settings } = controller.getPreferencesSnapshot();
        scanning = true;
        refresh();
        let result;
        try { result = await commands.scanShortcuts(); }
        catch (_) { result = null; }
        if (request !== generation || section !== "shortcuts" || settings !== controller.getPreferencesSnapshot().settings) return;
        scanning = false;
        scanFailed = !result?.ok;
        if (!scanFailed) {
            shortcuts = result.shortcuts;
            controller.syncShortcutNames(shortcuts);
            pageIndex = 0;
        }
        refresh();
    }

    async function runCommand(name) {
        const request = ++generation;
        try {
            const result = name === "importSettings"
                ? await commands.importSettings(() => request === generation)
                : await commands[name]?.();
            if (request !== generation) return;
            let message = result?.fileName || "";
            if (name === "importSettings" && result?.ok) resetNavigation();
            if (result?.canceled) message = t("Canceled", "已取消");
            refresh(result?.error || message);
        } catch (error) {
            if (request === generation) setStatus(String(error));
        }
    }

    function openSection(next) {
        invalidate();
        section = next;
        pageIndex = 0;
        notice = "";
        if (section === "backup" && initial.currentVersion) {
            setStatus(t(`Current version v${initial.currentVersion}`, `目前版本 v${initial.currentVersion}`));
        }
        refresh();
    }

    function editSearch(item = {}) {
        const draft = { ...item };
        const { settings } = controller.getPreferencesSnapshot();
        const errors = {
            name: t("Use 1–40 characters, not just a dash or control characters.", "請輸入 1–40 個字，不可只用 - 或包含控制字元。"),
            duplicate: t("This name is already in use.", "名稱已被使用。"),
            template: t("Use a valid HTTPS URL without credentials or fragments.", "請輸入有效的 HTTPS 網址，不含帳密或片段。"),
            path: t("Remove . or .. path segments, including encoded dots.", "請移除路徑中的 . 或 .. 區段，包括編碼後的點。"),
            placeholder: t("Use {text} once in a path or query value.", "請在路徑或查詢值中使用一次 {text}。"),
        };
        function prompt(field, error) {
            const request = ++generation;
            const next = field === "name" && !error;
            const title = field === "name" ? t("Search name", "搜尋名稱")
                : t("HTTPS URL: use {text} for the selection. Trust the site; do not include secrets.",
                    "HTTPS 網址：用 {text} 代表選字。只用信任的網站，不要填入密鑰。");
            hs.ui.textPrompt(error ? `${errors[error]}\n${title}` : title)
                .defaultText(draft[field] || "")
                .buttons([next ? t("Next", "下一步") : t("Save", "儲存"), t("Cancel", "取消")])
                .onButton((index, text) => {
                    if (request !== generation || settings !== controller.getPreferencesSnapshot().settings) return;
                    invalidate();
                    if (index !== 0) return;
                    draft[field] = text;
                    if (next) return prompt("urlTemplate");
                    const result = controller.saveCustomSearch(draft);
                    if (result.ok) {
                        if (!item.id) pageIndex = Math.floor((settings.customSearches.length - 1) / (rows.length - 4));
                        refresh("");
                    } else if (errors[result.error]) {
                        prompt(["name", "duplicate"].includes(result.error) ? "name" : "urlTemplate", result.error);
                    }
                }).show();
        }
        prompt("name");
    }

    function chooseAction(deleting) {
        const request = ++generation;
        const { settings } = controller.getPreferencesSnapshot();
        const ids = deleting ? settings.customSearches.map(item => item.id)
            : settings.actionOrder.filter(id => !settings.pinnedActionIds.includes(id));
        const choices = ids.map(id => {
            const def = definitions.get(id);
            return { actionId: id, text: t(def.label, def.labelZh || def.label), subText: t(def.desc, def.descZh || def.desc) };
        });
        const chooser = hs.chooser.create().setChoices(choices);
        chooser.searchSubText = true;
        chooser.placeholder = deleting ? t("Delete Search…", "刪除搜尋…") : t("Pin Action…", "釘選動作…");
        chooser.onSelect = choice => {
            if (request !== generation || !ids.includes(choice?.actionId) || settings !== controller.getPreferencesSnapshot().settings) return;
            const id = choice.actionId;
            invalidate();
            if (!deleting) {
                controller.setActionPinned(id, true);
                pageIndex = Math.floor((settings.pinnedActionIds.length - 1) / (lines - 4));
                refresh();
                return;
            }
            const item = settings.customSearches.find(search => search.id === id);
            if (!item) return;
            const confirmation = generation;
            hs.ui.dialog(t(`Delete “${item.name}”?`, `要刪除「${item.name}」嗎？`))
                .buttons([t("Delete", "刪除"), t("Cancel", "取消")])
                .onButton(index => {
                    if (confirmation !== generation || settings !== controller.getPreferencesSnapshot().settings) return;
                    invalidate();
                    if (index !== 0 || !settings.customSearches.includes(item)) return;
                    controller.removeCustomSearch(id);
                    refresh("");
                }).show();
        };
        chooser.show();
    }

    function chooseRunningApp() {
        const request = ++generation;
        const result = controller.listRunningApps();
        if (!result.ok) {
            setStatus(result.error);
            return;
        }
        const excluded = new Set(controller.getPreferencesSnapshot().settings.autoBadgeExcludedApps || []);
        const choices = result.apps.filter((app) => !excluded.has(app.bundleID)).map((app) => ({
            text: app.name,
            subText: app.bundleID,
            image: controller.loadRunningAppIcon(app.bundleID),
            bundleID: app.bundleID,
        }));
        const chooser = hs.chooser.create().setChoices(choices);
        chooser.searchSubText = true;
        chooser.placeholder = t("Search running apps", "搜尋執行中的 App");
        chooser.onSelect = (choice) => {
            if (request !== generation || !choice?.bundleID) return;
            const settings = controller.getPreferencesSnapshot().settings;
            controller.setPreference("autoBadgeExcludedApps", [...settings.autoBadgeExcludedApps, choice.bundleID]);
            refresh();
        };
        chooser.show();
    }

    function addBundleID() {
        const request = ++generation;
        hs.ui.textPrompt(t("Enter an app Bundle ID", "輸入 App 的 Bundle ID"))
            .defaultText("")
            .buttons([t("Add", "加入"), t("Cancel", "取消")])
            .onButton((index, text) => {
                const bundleID = typeof text === "string" ? text.trim() : "";
                if (request !== generation || index !== 0 || !bundleID) return;
                const settings = controller.getPreferencesSnapshot().settings;
                controller.setPreference("autoBadgeExcludedApps", [...settings.autoBadgeExcludedApps, bundleID]);
                refresh();
            })
            .show();
    }

    function actionRows(settings) {
        const ordered = settings.actionOrder.map((id) => definitions.get(id)).filter(Boolean);
        const search = query.toLowerCase();
        return ordered.flatMap((item, index) => {
            if (search && ![item.id, item.label, item.labelZh, item.desc, item.descZh, ...(item.aliases || [])]
                .some((text) => typeof text === "string" && text.toLowerCase().includes(search))) return [];
            const enabled = settings.actionEnabled[item.id] !== false;
            const move = delta => moveTo(item.id, index, index + delta);
            return [{
                label: t(item.label, item.labelZh || item.label),
                number: String(index + 1), id: item.id, icon: item.icon, enabled,
                help: item.id === "zh_convert"
                    ? t("Convert simplified or traditional Chinese. Choose the engine in Window & Language.", "簡體／繁體互轉，可替換或複製。請在「語言與視窗」選擇轉換引擎。")
                    : item.group === "custom" ? `${t(item.label, item.labelZh)} · ${item.desc}` : t(item.desc, item.descZh || item.desc),
                setEnabled(value) {
                    if (enabled === value) return;
                    controller.setActionEnabled(item.id, value);
                    refresh();
                },
                before: !query && index > 0 ? "↑" : "",
                onBefore: () => move(-1),
                after: !query && index < ordered.length - 1 ? "↓" : "",
                onAfter: () => move(1),
            }];
        });
    }

    function moveTo(id, from, to) {
        if (query || from === to || to < 0 || to >= actionItems.length) return;
        controller.moveAction(id, to - from);
        actionOffset = Math.min(to, Math.max(actionOffset, to - lines + 1));
        refresh();
    }

    function resetNavigation() {
        query = "";
        actionOffset = 0;
        shortcuts = null;
        scanFailed = scanning = false;
    }

    function openTab(name) {
        tab = name;
        openSection("");
    }

    function searchActions() {
        if (query) { query = ""; actionOffset = 0; refresh(); return; }
        const request = ++generation;
        hs.ui.textPrompt(t("Search actions", "搜尋動作"))
            .defaultText("")
            .buttons([t("Search", "搜尋"), t("Cancel", "取消")])
            .onButton((index, text) => {
                if (request !== generation || index !== 0) return;
                query = typeof text === "string" ? text.trim() : "";
                actionOffset = 0;
                refresh();
            }).show();
    }

    function confirmReset() {
        const request = beginDialog();
        hs.ui.dialog(t("Reset all Preferences to defaults?", "要將所有偏好設定還原為預設值嗎？"))
            .buttons([t("Reset", "重設"), t("Cancel", "取消")])
            .onButton((index) => {
                if (request !== generation || index !== 0) return;
                controller.resetPreferences();
                resetNavigation();
                openTab(tab);
            }).show();
    }

    // Bind geometry once. Only the title, colors, image and callback change on reorder.
    function button(width, height = 28, radius = 7, font = controlFont, surface) {
        const label = hs.ui.string("");
        const fill = surface || HSColor.hex("#00000000");
        const text = HSColor.hex(ink);
        let onClick, lastTitle = "", lastColor = "clear";
        const press = () => onClick?.();
        window.button(label).font(font).fill(surface ? "clear" : fill).foregroundColor(text)
            .cornerRadius(radius).frame(width ? { w: width, h: height } : { h: height }).onClick(press);
        const render = (title, callback, color = neutral) => {
            onClick = title ? callback : null;
            const background = title ? color : "clear";
            if (background !== lastColor) {
                fill.set(background);
                text.set(background === neutral ? ink : background === "#F7B649" ? "#20324A" : "#FFFFFF");
            }
            if ((title || "") !== lastTitle) label.set(title || "");
            lastTitle = title || "";
            lastColor = background;
        };
        render.press = press;
        return render;
    }

    // A single top layer handles pointer input. Native buttons remain for keyboard and AX.
    function hitStrip(height, cells) {
        window.hstack(() => {
            for (const [width, press, render] of cells) {
                if (render) render(width, press);
                else window.rectangle().fill("#00000004").frame({ w: width, h: height }).onClick(press);
            }
        }).spacing(0);
    }

    // Cover only the inner corners of adjacent segments; a lone button keeps all four curves.
    function segmentedControl(width, height, font = controlFont, shared = false, count = 2) {
        const clear = () => HSColor.hex("#00000000");
        const rim = clear();
        const fills = Array.from({ length: count }, clear);
        const joins = Array.from({ length: count }, clear);
        const radius = 6;
        const bounds = { w: width * count, h: height };
        const h = height - 2;
        let buttons;
        window.zstack(() => {
            window.rectangle().fill(rim).cornerRadius(radius + 1).frame(bounds);
            window.hstack(() => {
                fills.forEach((fill, i) => {
                    const outer = i === 0 || i === count - 1;
                    window.rectangle().fill(fill).cornerRadius(outer ? radius : 0).frame({ w: outer ? width - 1 : width, h });
                });
            }).spacing(0);
            window.hstack(() => {
                for (let i = 1; i < count; i++) {
                    if (i > 1) window.rectangle().fill("clear").frame({ w: width - 2 * radius - 1, h });
                    window.rectangle().fill(joins[i - 1]).frame({ w: radius, h });
                    window.rectangle().fill(rim).frame({ w: 1, h });
                    window.rectangle().fill(joins[i]).frame({ w: radius, h });
                }
            }).spacing(0);
            window.hstack(() => {
                buttons = fills.map(fill => button(width, height, 0, font, fill));
            }).spacing(0);
            if (!shared) hitStrip(height, buttons.map(b => [width, b.press]));
        }).frame(bounds);
        const render = (...items) => {
            const grouped = items.length === count && items.every(item => item[0]);
            rim.set(grouped ? (dark ? "#646B76" : "#B5C1D0") : "clear");
            buttons.forEach((draw, i) => {
                draw(...(items[i] || []));
                joins[i].set(grouped ? items[i][2] || neutral : "clear");
            });
        };
        render.press = buttons.map(b => b.press);
        return render;
    }

    // SF Symbols “space” draws a space bar. A transparent image clears a reused slot.
    const tile = hs.canvas.create({ x: 0, y: 0, w: 2, h: 2 });
    let blank;
    try { blank = tile.imageFromCanvas(); } finally { tile.destroy(); }
    const arrowFont = HSFont.system(Math.max(16, size), "semibold");
    const switchWidth = size * 2 + 36;
    const optionWidth = Math.max(96, size * 6 + 12);
    const narrow = layout.frame.w < 3 * optionWidth + 360;
    const choiceWidth = narrow ? Math.min(100, optionWidth) : optionWidth;
    const arrowSpace = 80 + 14;
    function helpButton(height, width, fallbackPress) {
        const title = hs.ui.string("");
        const info = HSImage.fromSymbol("info.circle");
        const image = info && HSImage.fromSymbol("info.circle");
        const bounds = { w: width || (image ? 36 : 60), h: height };
        let text = "";
        const pin = () => {
            if (!text || drag) return;
            pinnedHelp = pinnedHelp === text ? "" : text;
            showHint();
        };
        window.zstack(() => {
            window.button(title).font(HSFont.system(12)).foregroundColor(image ? "clear" : ink)
                .fill("clear").frame(bounds).onClick(pin);
            if (image) window.image(image).resizable().aspectRatio("fit").frame({ w: 18, h: 18 });
            window.rectangle().fill("#00000004").frame(bounds).onHover(over => {
                if (!text || drag) return;
                if (over) hovered = text;
                else if (hovered === text) hovered = "";
                showHint();
            }).onClick(() => text ? pin() : fallbackPress?.());
        }).frame(bounds);
        return value => {
            text = value || "";
            title.set(text ? t("Help", "說明") : "");
            if (image && blank) image.set(text ? info : blank);
        };
    }

    function buildRow(index) {
        const grip = hs.ui.string("");
        const number = hs.ui.string("");
        const name = hs.ui.string("");
        const detail = hs.ui.string("");
        const outputTitle = index === 3 ? hs.ui.string("") : null;
        const height = Math.min(28, rowHeight);
        const icon = HSImage.fromSymbol("circle");
        let lastIcon, switches, options, arrows, triple, help, outputHelp;
        let threeWay = false, hasArrows = false, pinAction, pinButton;
        window.hstack(() => {
            window.text(grip).font(HSFont.system(20)).opacity(0.72).frame({ w: 32, h: height });
            window.text(number).font(controlFont).opacity(0.72).frame({ w: 32 });
            if (icon) window.image(icon).resizable().aspectRatio("fit").frame({ w: 18, h: 18 });
            if (index === 3) {
                window.zstack(() => {
                    window.text(name).font(labelFont);
                    window.text(listTitle).font(HSFont.system(size, "semibold"));
                });
            } else window.text(name).font(labelFont);
            help = helpButton(height);
            window.spacer();
            // Three-way choices never share a row with arrows. Overlay their columns
            // rather than reserving both widths, even when the controls are hidden.
            const hasTriple = index === 2 || index === 3;
            const width = Math.max(hasTriple ? 3 * choiceWidth : 0, 2 * optionWidth, 2 * switchWidth + arrowSpace);
            const bounds = { w: width, h: height };
            const right = draw => window.hstack(() => {
                window.spacer();
                draw();
            }).spacing(0).frame(bounds);
            window.zstack(() => {
                if (hasTriple) right(() => { triple = segmentedControl(choiceWidth, height, controlFont, true, 3); });
                if (outputTitle) right(() => {
                    window.text(outputTitle).font(controlFont).frame({ w: 2 * optionWidth - switchWidth });
                    window.rectangle().fill("clear").frame({ w: switchWidth, h: height });
                });
                right(() => { options = segmentedControl(optionWidth, height, controlFont, true); });
                right(() => {
                    window.zstack(() => {
                        window.text(detail).font(controlFont).frame({ w: optionWidth });
                        pinButton = button(optionWidth, height);
                    }).frame({ w: optionWidth, h: height });
                    window.rectangle().fill("clear").frame({ w: arrowSpace, h: height });
                });
                right(() => {
                    switches = segmentedControl(switchWidth, height, controlFont, true);
                    window.rectangle().fill("clear").frame({ w: 14, h: height });
                    arrows = segmentedControl(40, height, arrowFont, true);
                });
                // Distances from the right edge. Split the pointer layer at every
                // possible boundary so only the currently visible group responds.
                const edges = [0, 40, 80, arrowSpace, arrowSpace + switchWidth, arrowSpace + 2 * switchWidth,
                    optionWidth, 2 * optionWidth, arrowSpace + optionWidth, width];
                if (hasTriple) edges.push(choiceWidth, 2 * choiceWidth, 3 * choiceWidth);
                const stops = [...new Set(edges)].sort((a, b) => b - a);
                hitStrip(height, stops.slice(1).map((x, i) => {
                    const press = () => {
                        if (threeWay) return triple.press[2 - Math.floor(x / choiceWidth)]?.();
                        if (tab === "actions" || hasArrows) {
                            if (x < 80) return arrows.press[x < 40 ? 1 : 0]();
                            if (x < arrowSpace) return;
                            if (tab === "actions") return switches.press[1 - Math.floor((x - arrowSpace) / switchWidth)]?.();
                            if (x < arrowSpace + optionWidth) return pinAction?.();
                            return;
                        }
                        options.press[1 - Math.floor(x / optionWidth)]?.();
                    };
                    return [stops[i] - x, press, outputTitle && x === 0 && ((w, cb) => { outputHelp = helpButton(height, w, cb); })];
                }));
            }).frame(bounds);
        }).spacing(narrow || size === 12 ? 4 : 7).frame({ w: "fill", h: rowHeight });
        rows.push((item) => {
            const action = !!item?.number;
            grip.set(action && !query ? "⠿" : "");
            help(item?.output ? "" : item?.help);
            outputTitle?.set(item?.output || "");
            outputHelp?.(item?.output ? item.help : "");
            number.set(item?.number || "");
            name.set(item?.label || "");
            if (index === 1) scanSummary.set(item?.summary || "");
            if (index === 2) listRule.set(item?.divider ? "#808A9D66" : "clear");
            if (index === 3) listTitle.set(item?.heading || "");
            const symbol = item?.id || item?.symbol || "";
            if (icon && symbol !== lastIcon) {
                const image = action ? item.icon?.() || HSImage.fromSymbol("square.dashed")
                    : symbol && HSImage.fromSymbol(symbol);
                if (image || blank) icon.set(image || blank);
                lastIcon = symbol;
            }
            detail.set(!action && !item?.onValue ? item?.value || "" : "");
            const choice = (option) => {
                const marker = option.selected && option.color ? "✓ " : "";
                return [marker + option.title, option.select, option.color || (option.selected ? accent : neutral)];
            };
            const list = item?.options;
            threeWay = list?.length === 3;
            triple?.(...(threeWay ? list.map(choice) : []));
            hasArrows = !!(item?.before || item?.after || (item?.onBefore && item?.onAfter));
            pinAction = hasArrows && item?.onValue;
            pinButton(pinAction ? item.value : "", pinAction);
            if (list?.length === 2) options(...list.map(choice));
            else options([], !hasArrows && item?.onValue ? [item.value, item.onValue] : []);
            if (action) {
                switches([t("On", "開啟"), () => item.setEnabled(true), item.enabled ? accent : neutral],
                    [t("Off", "關閉"), () => item.setEnabled(false), item.enabled ? neutral : accent]);
            } else switches();
            arrows([item?.before, item?.onBefore], [item?.after, item?.onAfter]);
        });
    }

    // Measure our own AX labels after native layout. Never assume a title-bar height.
    const app = hs.application.matchingBundleID("net.tenshu.Hammerspoon-2");
    const windowTitle = () => t("PopMenu Preferences", "PopMenu 偏好設定");
    function resetGeometry() {
        measureTimer?.stop();
        measureTimer = geometry = null;
        wheel = 0;
        cancelDrag();
    }

    function fallback() {
        resetGeometry();
        notice = t("Use Scroll Up / Down and the arrows. Check Accessibility permission.",
            "無法定位動作列，請用往上／往下與排序箭頭，並確認輔助使用權限。");
        showHint();
    }

    function measure() {
        const windows = hs.ax.applicationElement(app)?.attributeValue("AXWindows")?.filter(el => el.attributeValue("AXTitle") === windowTitle());
        if (windows?.length !== 1) return fallback();
        const markers = [];
        function visit(el) {
            if (el.attributeValue("AXRole") === "AXStaticText") {
                const value = el.attributeValue("AXValue");
                if (query ? !/^\d+$/.test(value) : value !== "⠿") return;
                const pos = el.attributeValue("AXPosition"), size = el.attributeValue("AXSize");
                if (pos && size) markers.push({ x: pos.x + size.w / 2, y: pos.y + size.h / 2 });
            } else for (const child of el.children() || []) visit(child);
        }
        visit(windows[0]);
        markers.sort((a, b) => a.y - b.y);
        const count = Math.min(lines, actionItems.length);
        if (markers.length !== count || count < 2 || markers.some(m => !Number.isFinite(m.x) || !Number.isFinite(m.y))) return fallback();
        const pitch = (markers[count - 1].y - markers[0].y) / (count - 1);
        if (Math.abs(pitch - (rowHeight + gap)) > 2 || markers.some((m, i) =>
            Math.abs(m.y - markers[0].y - pitch * i) > 2 || Math.abs(m.x - markers[0].x) > 2)) return fallback();
        const frame = window.getFrame();
        geometry = { grip: markers[0].x - frame.x, top: markers[0].y - frame.y - pitch / 2, pitch, count,
            x: frame.x, y: frame.y, w: frame.w, h: frame.h, screen: commands.screenForFrame?.(frame) };
    }

    function prepareGeometry() {
        resetGeometry();
        if (!shown || tab !== "actions") return;
        notice = query ? "" : t("Drag a handle to reorder. Hold near an edge to scroll. Esc cancels.",
            "拖曳左側把手排序，靠近上下邊緣可連續捲動，按 Esc 取消。");
        showHint();
        if (query && actionItems.length <= lines) return;
        try {
            if (!app || !commands.hasEventWatcher?.() || !hs.permissions.checkAccessibility()) return fallback();
            const timer = hs.timer.doAfter(0.15, () => {
                if (timer !== measureTimer || !shown) return;
                measureTimer = null;
                try { measure(); } catch (_) { fallback(); }
            });
            measureTimer = timer;
        } catch (_) { fallback(); }
    }

    // A window hit suppresses PopMenu's selection detector, even outside the list.
    function hit(point, requireFocus = false) {
        if (!shown || !point) return null;
        const f = window.getFrame();
        const x = point.x - f.x, y = point.y - f.y;
        if (x < 0 || y < 0 || x >= f.w || y >= f.h) return null;
        // Unknown inside the frame: neither reorder nor seed a selection in the app behind it.
        let top;
        try { top = hs.window.windowAtPoint(new HSPoint(point.x, point.y)); }
        catch (_) { return {}; }
        if (!top || !app || top.pid == null) return {};
        if (top.pid !== app.pid || top.title !== windowTitle() || top.isMinimized || top.isVisible === false) return null;
        if (requireFocus && (!top.isFocused || hs.application.frontmost()?.pid !== app.pid)) return null;
        if (!geometry || tab !== "actions") return {};
        if (f.w !== geometry.w || f.h !== geometry.h) { prepareGeometry(); return {}; }
        if (f.x !== geometry.x || f.y !== geometry.y) {
            const screen = commands.screenForFrame?.(f);
            if (screen?.x !== geometry.screen?.x || screen?.y !== geometry.screen?.y) { prepareGeometry(); return {}; }
            geometry.x = f.x;
            geometry.y = f.y;
        }
        const row = (y - geometry.top) / geometry.pitch;
        if (x < 12 || x >= f.w - 12 || row < 0 || row >= geometry.count) return {};
        return { index: actionOffset + Math.floor(row), gap: Math.round(row),
            grip: !query && Math.abs(x - geometry.grip) <= 16,
            edge: row < 0.72 ? -1 : row > geometry.count - 0.72 ? 1 : 0 };
    }

    function cancelDrag() {
        if (!drag) return;
        drag.timer?.stop();
        drag = null;
        dragHint = "";
        insertionLines.forEach(line => line.set("clear"));
        showHint();
    }

    function aim(target) {
        const absoluteGap = actionOffset + target.gap;
        drag.edge = target.edge;
        drag.to = absoluteGap > drag.from ? absoluteGap - 1 : absoluteGap;
        insertionLines.forEach((line, i) => line.set(i === target.gap ? accent : "clear"));
        dragHint = `${drag.from + 1} → ${drag.to + 1} · ${t("Release to move, Esc to cancel", "放開套用，Esc 取消")} · ${drag.label}`;
        showHint();
    }

    function startDrag() {
        clearHelp();
        const current = drag;
        current.timer = hs.timer.doEvery(0.14, () => {
            if (current !== drag) return;
            try {
                const target = hit(hs.mouse.absolutePosition(), true);
                if (target?.gap === undefined || !hs.eventtap.checkMouseButtons().left) return cancelDrag();
                if (target.edge && target.edge === current.edge && scroll(target.edge)) aim(target);
            } catch (_) { fallback(); }
        });
    }

    function handleEvent(event) {
        if (!shown) return false;
        const ET = hs.eventtap.eventTypes;
        const code = event.code;
        try {
            if (code === ET.keyDown || code === ET.rightMouseDown) {
                if (code === ET.rightMouseDown || event.keyCode === 53) cancelDrag();
                return false;
            }
            if (code === ET.scrollWheel) {
                if (drag || tab !== "actions" || hit(event.location)?.gap === undefined) return false;
                const delta = event.scrollingDeltaY;
                if (!Number.isFinite(delta) || !delta) return false;
                const now = hs.timer.secondsSinceEpoch();
                if (now - lastWheel > 0.25 || Math.sign(delta) !== Math.sign(wheel)) wheel = 0;
                lastWheel = now;
                wheel += delta;
                const steps = Math.trunc(wheel);
                wheel -= steps;
                // macOS already applied the device preference; content and list indices move oppositely.
                if (steps) scroll(-Math.max(-3, Math.min(3, steps)));
                return true;
            }
            const p = event.location;
            if (code === ET.leftMouseDown) {
                cancelDrag();
                const target = hit(p);
                if (target?.grip) {
                    const { settings } = controller.getPreferencesSnapshot();
                    const { id, label } = actionItems[target.index];
                    drag = { id, label, from: target.index, origin: p, settings, order: [...settings.actionOrder] };
                }
                return !!target;
            }
            if (!drag) return false;
            const target = hit(p, true);
            if (target?.gap === undefined) { cancelDrag(); return true; }
            if (code === ET.leftMouseDragged) {
                if (!drag.timer) {
                    if (Math.hypot(p.x - drag.origin.x, p.y - drag.origin.y) < 4) return true;
                    startDrag();
                }
                aim(target);
            } else if (code === ET.leftMouseUp) {
                if (drag.timer) aim(target);
                const { timer, id, from, to, settings, order } = drag;
                cancelDrag();
                if (timer && settings === controller.getPreferencesSnapshot().settings && order[from] === id &&
                    order.length === settings.actionOrder.length && order.every((item, i) => item === settings.actionOrder[i])) {
                    moveTo(id, from, to);
                }
            }
            return true;
        } catch (_) { fallback(); return false; }
    }

    function scroll(delta) {
        const nextOffset = Math.max(0, Math.min(actionOffset + delta, actionItems.length - lines));
        if (nextOffset === actionOffset) return false;
        actionOffset = nextOffset;
        clearHelp();
        paintActions();
        return true;
    }

    function paintActions() {
        const total = actionItems.length;
        const end = Math.min(total, actionOffset + lines);
        rows.forEach((render, i) => render(actionItems[actionOffset + i]));
        previous(actionOffset ? t("Scroll Up", "往上") : "", () => scroll(-1));
        next(end < total ? t("Scroll Down", "往下") : "", () => scroll(1));
        status.set(total ? `${actionOffset + 1}–${end} / ${total} · ${actionSummary}` : actionSummary);
        const first = Math.floor(track.length * actionOffset / total);
        const last = Math.ceil(track.length * end / total);
        track.forEach((bar, i) => bar.set(total <= lines ? "clear" : i >= first && i < last ? accent : neutral));
    }

    function refresh(message) {
        const { settings, actionDefs } = controller.getPreferencesSnapshot();
        resetGeometry();
        clearHelp();
        if (commands.relayout && (actionCount !== actionDefs.length || size !== settings.uiFontSize || density !== settings.uiDensity)) {
            if (commands.relayout({ tab, section, pageIndex, query, actionOffset,
                shortcuts, scanFailed, message: message ?? notice }) !== false) return;
        }
        actionCount = actionDefs.length;
        definitions = new Map(actionDefs.map(item => [item.id, item]));
        chinese = settings.language === "zh-Hant";
        if (section === "appearance") {
            setStatus(initial.openccPath ? `OpenCC: ${initial.openccPath}`
                : t("OpenCC not found · Auto uses macOS", "未偵測到 OpenCC，自動模式使用 macOS"));
        } else if (message !== undefined) setStatus(message);
        const actions = tab === "actions";
        tabs([t("Actions & Order", "動作與排序"), () => openTab("actions"), actions ? accent : neutral],
            [t("Appearance & General", "外觀與一般設定"), () => openTab("general"), actions ? neutral : accent]);
        heading.set(section ? t(...sections[section]) : "");
        reset(t("Reset Defaults", "重設預設"), confirmReset);
        if (actions) {
            toolbar(query ? t("Clear Search", "清除搜尋") : t("Search Actions…", "搜尋動作…"), searchActions);
            enableAll(t("Enable All", "全部開啟"), () => { controller.enableAllActions(); refresh(); }, accent);
            actionItems = actionRows(settings);
            actionOffset = Math.max(0, Math.min(actionOffset, actionItems.length - lines));
            const count = actionItems.filter(item => item.enabled).length;
            actionSummary = !actionItems.length ? t("No matching actions", "沒有符合的動作")
                : query ? t(`${actionItems.length} matches`, `找到 ${actionItems.length} 項`)
                : t(`${count} enabled`, `已啟用 ${count} 項`);
            paintActions();
            prepareGeometry();
            return;
        }
        track.forEach(bar => bar.set("clear"));
        status.set("");
        enableAll("");
        toolbar(section ? t("← General", "← 返回") : "", () => openSection(""));
        const source = settingsRows(settings);
        const pinned = listHeader(settings, source.length);
        if (section === "shortcuts" && !source.length) source.push({ label: t("No shortcuts available yet", "尚無可管理的捷徑") });
        const capacity = lines - pinned.length;
        const pages = Math.max(1, Math.ceil(source.length / capacity));
        pageIndex = Math.min(pageIndex, pages - 1);
        const start = pageIndex * capacity;
        const visible = pinned.concat(source.slice(start, start + capacity));
        rows.forEach((render, index) => render(visible[index]));
        const turnPage = delta => { invalidate(); pageIndex += delta; refresh(); };
        previous(pageIndex > 0 ? t("Previous", "上一頁") : "", () => turnPage(-1));
        next(pageIndex + 1 < pages ? t("Next", "下一頁") : "", () => turnPage(1));
    }

    const divider = (color = "#808A9D66") => window.rectangle().fill(color).frame({ w: "fill", h: 1 });
    window.vstack(() => {
        window.hstack(() => {
            tabs = segmentedControl(Math.max(170, size * 11 + 6), 32);
            window.spacer();
            window.text(heading).font(HSFont.system(size, "semibold"));
            toolbar = button(null, 30);
        }).spacing(8).frame({ w: "fill" });
        divider();
        window.hstack(() => {
            window.vstack(() => {
                for (let i = 0; i <= lines; i++) {
                    const line = HSColor.hex("#00000000");
                    insertionLines.push(line);
                    window.rectangle().fill(line).frame({ w: "fill", h: 2 });
                    if (i === lines) break;
                    if (i === 1 || i === 2) {
                        window.zstack(() => {
                            if (i === 1) window.text(scanSummary).font(controlFont).frame({ w: "fill" });
                            else divider(listRule);
                            buildRow(i);
                        }).frame({ w: "fill", h: rowHeight });
                    } else buildRow(i);
                }
            }).spacing((gap - 2) / 2).frame({ w: "fill" });
            window.vstack(() => {
                for (let i = 0; i < lines * 2; i++) {
                    const bar = HSColor.hex("#00000000");
                    track.push(bar);
                    window.rectangle().fill(bar).frame({ w: 4, h: (rowHeight + gap) / 2 });
                }
            }).spacing(0).frame({ w: 4 });
        }).spacing(8).frame({ w: "fill" });
        divider();
        window.text(hint).font(controlFont).frame({ w: "fill", h: 42 });
        window.hstack(() => {
            window.text(status).font(controlFont).frame({ w: "fill" });
            previous = button();
            next = button();
            enableAll = button();
            reset = button();
        }).spacing(8).frame({ w: "fill" });
    }).spacing(7).padding(14);

    refresh(navigation.message);
    return { layoutKey: layout.key, refresh, handleEvent, cancelDrag,
        resetTransient: () => { resetNavigation(); openTab("actions"); } };
}

module.exports = { createPreferencesView, preferencesLayout };
