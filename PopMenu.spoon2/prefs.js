function darkAppearance() {
    return typeof hs !== "undefined" && hs.hostinfo?.interfaceStyle?.() === "dark";
}

// Both native pages share one layout. Only the action viewport scrolls; General pages its lists.
function preferencesLayout(screen, actionCount, settings = {}, position) {
    // AppKit can abort the host on NaN. HSRect fields need not be own properties.
    if (!screen || ![screen.x, screen.y, screen.w, screen.h].every(Number.isFinite) || screen.w <= 16 || screen.h <= 16) {
        screen = { x: 0, y: 0, w: 1440, h: 900 };
    }
    const size = settings.uiFontSize || 14;
    const density = settings.uiDensity || "auto";
    // Reserve the wider localization so a language change never moves the controls.
    const sidebar = 48 + Math.max(12, size - 1) * 12;
    const w = Math.min(screen.w - 16, sidebar + 746 + (size - 14) * 28);
    const sidebarWidth = Math.min(sidebar, Math.max(150, w - 650));
    const contentWidth = Math.max(1, w - sidebarWidth - 1);
    const stacked = contentWidth < 600;
    const chrome = stacked ? 228 : 196;
    // Limit the number of live native rows even on a large display.
    const available = Math.min(screen.h - 16, density === "auto" ? 730 : 840) - chrome;
    const compact = Math.max(28, size + 12);
    // Reserve the section heading and break without resizing when a pin changes.
    const desired = Math.max(8, (density === "auto" ? Math.min(10, actionCount) : actionCount) + 2);
    let pitch;
    if (stacked) {
        // Fit as many complete rows as Compact, then spend spare height on spacing.
        const capacity = Math.max(5, Math.min(desired, Math.floor(available / 56)));
        pitch = density === "standard" ? 64 : density === "compact" ? 56
            : Math.max(56, Math.min(64, Math.floor(available / capacity)));
    } else {
        pitch = density === "standard" ? 38 : density === "compact" ? compact
            : Math.max(34, Math.min(38, Math.floor(available / desired)));
    }
    const lines = Math.max(5, Math.min(desired, density === "compact" ? 17 : 16, Math.floor(available / pitch)));
    const gap = Math.min(8, pitch - 24);
    const rowHeight = pitch - gap;
    const h = chrome + lines * pitch;
    const origin = (start, total, extent, old) => Math.max(start, Math.min(start + total - extent,
        Number.isFinite(old) ? old : Math.round(start + (total - extent) / 2)));
    const x = origin(screen.x, screen.w, w, position?.x);
    const y = origin(screen.y, screen.h, h, position?.y);
    const dark = darkAppearance();
    return {
        frame: { x, y, w, h }, columns: 1, sidebarWidth, contentWidth, stacked, dark,
        lines, gap, rowHeight, key: [w, h, sidebarWidth, contentWidth, lines, gap, rowHeight, size, density, dark].join(":"),
    };
}

function createPreferencesView(window, controller, commands = {}, layout, navigation = {}) {
    const initial = controller.getPreferencesSnapshot();
    const size = initial.settings.uiFontSize;
    const density = initial.settings.uiDensity;
    layout = layout || preferencesLayout(window.getFrame(), initial.actionDefs.length, initial.settings);
    const { lines, gap, rowHeight, stacked } = layout;
    // The fixed heading always occupies one line. Only a visible section break
    // may use the extra line in auto density.
    const actionLimit = density === "auto" ? Math.min(10, lines - 1) : lines - 1;
    function visibleSlots(offset) {
        return actionLimit < lines - 1 && offset <= breakIndex && breakIndex < offset + actionLimit
            ? actionLimit + 1 : actionLimit;
    }
    let breakIndex = -1;
    let definitions;
    let actionCount = initial.actionDefs.length;
    const sidebarItems = {
        actions: ["Actions & Order", "動作與排序"],
        appearance: ["Interface & Language", "介面與語言"],
        badge: ["Floating Badge", "浮動按鈕"],
        customActions: ["Custom Actions & Search", "自訂動作與搜尋"],
        exclusions: ["Excluded Apps", "排除 App"],
        backup: ["Backup & Updates", "備份與更新"],
    };
    const sidebarKey = () => tab === "actions" ? "actions" : section;

    // A native set invalidates layout even when the value is unchanged. Keep the
    // cache local to this window; callbacks must still be rebound on every render.
    const rendered = new WeakMap();
    function update(signal, value) {
        if (rendered.get(signal) === value) return;
        signal.set(value);
        rendered.set(signal, value);
    }

    const heading = hs.ui.string("");
    const status = hs.ui.string("");
    const hint = hs.ui.string("");
    const track = [], insertionLines = [];
    let shown = false, geometry, measureTimer, drag, dragHint = "";
    let useScrollButtons = false;
    let hovered = "", pinnedHelp = "", actionItems = [], actionSummary = "";
    let actionSlots = [], pinnedHeader, otherHeader;
    let actionOffset = navigation.actionOffset || 0;
    let notice = "";

    const rows = [];
    const { dark } = layout;
    const accent = dark ? "#126BCD" : "#0863CC";
    const neutral = dark ? "#404650" : "#E4EAF2";
    const ink = dark ? "#F1F4FA" : "#20324A";
    const surfaces = {
        canvas: dark ? "#1C1C1E" : "#F5F5F7",
        sidebar: dark ? "#2C2C2E" : "#ECECEF",
        group: dark ? "#2C2C2E" : "#FFFFFF",
        row: dark ? "#323236" : "#FAFAFB",
        selected: accent,
        divider: dark ? "#52525A" : "#D8D8DE",
        muted: dark ? "#A8A8B0" : "#667085",
    };
    const labelFont = HSFont.system(size);
    const controlFont = HSFont.system(Math.max(12, size - 1), "medium");
    let sidebarButtons, toolbar, modes, modeHelp, previous, next, enableAll, reset;
    const tab = navigation.tab || "actions";
    let { section = "", pageIndex = 0, query = "" } = navigation;
    let category = navigation.category || "actions";
    let generation = 0;
    let sharing = null;
    let editor = null;
    function clearHelp() {
        hovered = pinnedHelp = "";
        showHint();
    }
    function showHint() {
        update(hint, dragHint || hovered || pinnedHelp || notice);
    }
    function invalidate() {
        generation++;
        cancelDrag();
        clearHelp();
    }
    function retire() {
        shown = false;
        editor = null;
        sharing = null;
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
            title, color, selected: value === settings[key], logo: key === "badgeIcon" && value === "sparkle",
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

    function categoryItems(settings) {
        return settings.customActions.filter(item => (item.type === "search") === (category === "searches"));
    }

    function categoryHeader(settings) {
        const total = settings.customActions.length;
        const searches = settings.customActions.filter(item => item.type === "search").length;
        return { label: t("Category", "分類"), groupHeader: true, options: [
            ["actions", `${t("Actions", "自訂動作")} (${total - searches})`],
            ["searches", `${t("Search", "自訂搜尋")} (${searches})`],
        ].map(([key, title]) => ({
            title, selected: category === key,
            select() {
                if (category === key) return;
                category = key;
                endSharing();
            },
        })) };
    }

    function selectionHeader(settings) {
        const { selected } = sharing;
        const count = selected.size;
        const hasShortcut = settings.customActions.some(item => selected.has(item.id) && item.type === "shortcut");
        const toggleAll = all => {
            invalidate();
            selected.clear();
            if (all) for (const item of categoryItems(settings)) selected.add(item.id);
            refresh("");
        };
        return [
            categoryHeader(settings),
            rowItem(t(`${count} selected`, `已選 ${count} 項`), t("Cancel", "取消"), endSharing),
            pairedRow(t("This category", "目前分類"), t("Select All", "全選"), () => toggleAll(true),
                t("Deselect All", "取消全選"), () => toggleAll(false)),
            pairedRow(hasShortcut ? t("Share shortcuts in the Shortcuts app", "請在「捷徑」App 分享捷徑") : t("Selected items", "已選項目"),
                count && !hasShortcut ? t("Export", "匯出所選") : "", () => confirmExport([...selected]),
                count ? t("Delete", "刪除所選") : "", () => confirmDelete(categoryItems(settings).filter(a => selected.has(a.id)))),
        ];
    }

    function listHeader(settings) {
        if (section === "exclusions") return exclusionHeader(settings.autoBadgeExcludedApps.length);
        if (section !== "customActions") return [];
        const canExport = settings.customActions.some(item => item.type !== "shortcut");
        if (sharing?.plan) return [
            { ...pairedRow(t("Review Import", "匯入預覽"), t("Cancel", "取消"), endSharing, t("Apply", "套用"), commitImport), groupHeader: true },
            { label: importSummary(sharing.preview.counts) },
        ];
        if (sharing?.scoped) return selectionHeader(settings);
        if (sharing?.selected) return [pairedRow(t(`${sharing.selected.size} selected`, `已選 ${sharing.selected.size} 項`),
            t("Cancel", "取消"), endSharing, sharing.selected.size ? t("Save…", "儲存…") : "", () => confirmExport([...sharing.selected]))];
        const search = category === "searches";
        const visible = categoryItems(settings).length;
        const title = search ? t("Custom Searches", "自訂搜尋") : t("Custom Actions", "自訂動作");
        return [
            categoryHeader(settings),
            pairedRow(t("Manage", "管理"), search ? t("Add Search", "新增搜尋") : t("Add Action", "新增動作"),
                () => editCustomAction(search ? { type: "search" } : {}), visible ? t("Select", "選取") : "", () => {
                    invalidate(); sharing = { selected: new Set(), scoped: true }; refresh("");
                }),
            pairedRow(t("Action Packs", "動作包"), t("Import", "匯入"), () => packDialog(), canExport ? t("Export", "匯出") : "", () => {
                invalidate(); sharing = { selected: new Set() }; pageIndex = 0; refresh("");
            }),
            { heading: `${title} (${visible})` },
        ];
    }

    function settingsRows(settings) {
        if (section === "customActions") {
            if (sharing?.plan) return sharing.preview.rows.map(importRow);
            const items = sharing?.selected && !sharing.scoped ? settings.customActions.filter(item => item.type !== "shortcut") : categoryItems(settings);
            if (!items.length) return [{ description: category === "searches" ? t("No searches yet", "尚未新增自訂搜尋") : t("No custom actions yet", "尚未新增自訂動作") }];
            return items.map(item => {
                const kind = item.type === "search" ? "" : item.type === "app" ? "App · "
                    : item.type === "shortcut" ? t("macOS Shortcut · ", "macOS 捷徑 · ") : t("Text Transform · ", "文字轉換 · ");
                const label = `${item.name} · ${kind}${actionDescription(definitions.get(item.id))}`;
                if (!sharing?.selected) return { label, options: [
                    { title: t("Edit…", "編輯…"), select: () => editCustomAction(item) },
                    ...(item.type === "shortcut" ? [] : [{ title: t("Share", "分享"), select: () => confirmExport([item.id]) }]),
                    { title: t("Delete", "刪除"), select: () => confirmDelete([item]) },
                ] };
                const { selected } = sharing;
                const checked = selected.has(item.id);
                return rowItem(label, checked ? t("✓ Selected", "✓ 已選") : t("Select", "選取"), () => {
                    invalidate();
                    if (checked) selected.delete(item.id);
                    else selected.add(item.id);
                    refresh("");
                });
            });
        }
        if (section === "exclusions") {
            const ids = settings.autoBadgeExcludedApps || [];
            if (!ids.length) return [{ description: t("No apps excluded yet", "尚未排除任何 App") }];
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
                    "Compact density only reduces row spacing. Choose the selection menu mode in Actions & Order.",
                    "「緊湊」只縮小偏好設定的列距，不影響「動作與排序」的精簡模式。"),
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
                    ["sparkle", t("Logo", "標誌")], ["menu", t("≡ Menu", "≡ 選單")], ["bolt", t("ϟ Bolt", "ϟ 閃電")],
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
        const makeGroup = (id, title, description, items) => [
            { groupId: id, heading: title, description },
            ...items.map(item => ({ ...item, groupId: id })),
        ];
        const groupedPages = {
            appearance: [
                ...makeGroup("interface", t("Interface", "介面"), t("Language, text size and density", "語言、文字大小與密度"), pages.appearance.slice(0, 3)),
                ...makeGroup("window", t("Window & Menu", "視窗與選單"), t("Menu bar visibility", "選單列顯示方式"), [pages.appearance[4]]),
                ...makeGroup("conversion", t("Text Conversion", "文字轉換"), t("Chinese conversion engine", "簡繁轉換引擎"), [pages.appearance[3]]),
            ],
            badge: [
                ...makeGroup("behavior", t("Behavior", "行為"), t("When the floating badge appears", "浮動按鈕何時出現"), pages.badge.slice(0, 2)),
                ...makeGroup("badgeAppearance", t("Button Appearance", "按鈕外觀"), t("Color, icon and preview", "配色、圖示與預覽"), [pages.badge[2], pages.badge[3], pages.badge[6]]),
                ...makeGroup("timing", t("Timing", "時間"), t("Hover and auto-hide timing", "懸停與自動隱藏時間"), [pages.badge[4], pages.badge[5]]),
            ],
            backup: [
                ...makeGroup("backup", t("Backup", "備份"), t("Export or import PopMenu settings", "匯出或匯入 PopMenu 設定"), pages.backup.slice(0, 2)),
                ...makeGroup("updates", t("Updates", "更新"), t("Choose how PopMenu checks for updates", "選擇 PopMenu 檢查更新的方式"), pages.backup.slice(2)),
            ],
        };
        return groupedPages[section];
    }

    function setStatus(message) {
        if (tab === "general" && section) {
            notice = message || "";
            showHint();
        }
    }

    async function chooseShortcut(onSelect) {
        const request = ++generation;
        const { settings } = controller.getPreferencesSnapshot();
        const current = () => request === generation && section === "customActions" && settings === controller.getPreferencesSnapshot().settings;
        setStatus(t("Scanning…", "掃描中…"));
        let result;
        try { result = await commands.scanShortcuts(); }
        catch (_) { result = null; }
        if (!current()) return;
        if (!result?.ok) return setStatus(t("Scan failed. Check Automation → Shortcuts Events.", "掃描失敗，請確認「自動化 → Shortcuts Events」權限。"));
        const { shortcuts } = result;
        controller.syncShortcutNames(shortcuts, { preview: true });
        refresh("");
        if (!shortcuts.length) return setStatus(t("No shortcuts accepting input found.", "找不到可接收輸入的捷徑。"));
        const chooser = hs.chooser.create().setChoices(shortcuts.map(({ id, name }) => ({ text: name, subText: id })));
        chooser.searchSubText = true;
        chooser.placeholder = t("Choose Shortcut · Check the ID", "選擇捷徑 · 請核對 ID");
        chooser.onSelect = choice => {
            if (!current()) return;
            invalidate();
            const selected = shortcuts.find(item => item.id === choice?.subText);
            if (selected) onSelect(selected);
        };
        chooser.show();
    }

    async function runCommand(name) {
        const request = ++generation;
        try {
            const result = name === "importSettings" || name === "exportSettings"
                ? await commands[name](() => request === generation)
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

    function openSidebar(key) {
        invalidate();
        editor = null;
        const nextTab = key === "actions" ? "actions" : "general";
        const appearanceChanged = shown && dark !== darkAppearance();
        if (nextTab !== tab || appearanceChanged) {
            commands.switchPage({ tab: nextTab, section: key === "actions" ? "" : key, query, actionOffset }, appearanceChanged);
            return;
        }
        section = key === "actions" ? "" : key;
        if (section === "customActions") {
            const { customActions } = controller.getPreferencesSnapshot().settings;
            category = customActions.length && customActions.every(item => item.type === "search") ? "searches" : "actions";
        }
        sharing = null;
        pageIndex = 0;
        notice = "";
        if (section === "backup" && initial.currentVersion) {
            setStatus(t(`Current version v${initial.currentVersion}`, `目前版本 v${initial.currentVersion}`));
        }
        refresh();
    }

    function actionDescription(def) {
        return t(def.desc, def.descZh || def.desc);
    }

    function pairedRow(label, left, onLeft, right, onRight) {
        return { label, options: [{ title: left, select: onLeft }, { title: right, select: right ? onRight : null }] };
    }

    function endSharing(message = "") {
        invalidate();
        sharing = null;
        pageIndex = 0;
        refresh(message);
    }

    function confirmExport(ids) {
        const request = ++generation;
        hs.ui.dialog(t("Check URLs for private parameters before sharing.", "分享前請確認網址不含私人參數。"))
            .buttons([t("Export", "匯出"), t("Cancel", "取消")]).onButton(index => {
                if (request !== generation) return;
                invalidate();
                if (!index) packDialog(ids);
            }).show();
    }

    async function packDialog(ids) {
        const request = ++generation;
        const current = () => request === generation && section === "customActions";
        setStatus(ids ? t("Opening save dialog…", "正在開啟儲存對話框…") : t("Opening file picker…", "正在開啟選檔對話框…"));
        const result = ids ? await commands.exportActionPack(ids, current) : await commands.readActionPack(current);
        if (!current()) return;
        if (!result.ok) return setStatus(result.error || t("Canceled", "已取消"));
        if (ids) return endSharing(result.fileName);
        startPreview(result.pack);
    }

    function startPreview(pack, message = "") {
        invalidate();
        const plan = controller.planActionImport(pack);
        sharing = { plan, preview: plan, decisions: [] };
        pageIndex = 0;
        refresh(message);
    }

    function importSummary({ added, updated, skipped }) {
        return t(`${added} added · ${updated} updated · ${skipped} skipped`,
            `新增 ${added} · 更新 ${updated} · 略過 ${skipped}`);
    }

    function importError(error) {
        if (error === "stale") return startPreview(sharing.plan.pack,
            t("Settings changed. Review again before applying.", "設定已變更，請重新檢視後再套用。"));
        setStatus(error === "save" ? t("Could not save. Nothing was imported.", "無法儲存，尚未匯入任何動作。")
            : t("Check the name or conflicting decisions.", "請檢查動作名稱或衝突的選項。"));
    }

    function commitImport() {
        invalidate();
        const result = controller.commitActionImport(sharing.plan, sharing.decisions);
        if (!result.ok) return importError(result.error);
        endSharing(importSummary(result.counts));
    }

    function importRow(row) {
        const { action, conflict, mode, index, existing } = row;
        const labels = { add: t("Add", "新增"), skip: t("Skip", "略過"), update: t("Update", "更新"),
            rename: t("Rename…", "改名新增…") };
        const conflicts = { reserved: t("Reserved", "內建名稱"), identical: t("Identical", "已存在"),
            name: t("Same name", "同名"), content: t("Same content", "內容相同"), type: t("Different type", "類型不同"),
            pack: t("Pack conflict", "包內同名") };
        const app = action.type === "app" && initial.appOperations[action.operation];
        const detail = action.type === "search" ? `${t("Search", "搜尋")} · ${action.urlTemplate.split("/")[2].split("?")[0]}`
            : app ? `App · ${app.name}` : `${t("Transform", "轉換")} · ${t(...initial.transformNames[action.operation])}`;
        const summary = [action.name, conflicts[conflict], detail, action.output && t(...initial.shortcutOutputs[action.output])].filter(Boolean).join(" · ");
        const previous = existing && (existing.shortcutName || existing.urlTemplate || existing.operation);
        const help = previous ? `${summary} · ${t("Current", "目前")}：${previous}` : summary;
        function showDetails() {
            const steps = action.prepare.map(step => t(...initial.transformNames[step]));
            const destination = app.id === "bob" ? t("Bob Translate", "Bob 翻譯") : t("Easydict Query", "Easydict 查詢");
            const message = [steps.concat(destination).join(" → "),
                t(`Your selection is sent to ${app.name}. Translation services depend on its settings.`,
                    `選字會交給 ${app.name}；翻譯服務依 App 設定而定。`),
                app.id === "bob" && t("macOS may request Automation access to Bob.", "macOS 可能要求自動化控制 Bob 的權限。")];
            hs.ui.dialog(message.filter(Boolean).join("\n\n")).buttons([t("OK", "好")]).onButton(() => {}).show();
        }
        return { ...rowItem(summary, labels[mode], () => {
            const request = ++generation;
            const modes = ["skip", row.canAdd && "add", row.canUpdate && "update", "rename"].filter(Boolean);
            const chooser = hs.chooser.create().setChoices(modes.map(value => ({ value, text: labels[value], subText: help })));
            chooser.placeholder = action.name;
            chooser.onSelect = choice => {
                if (request !== generation) return;
                invalidate();
                if (!modes.includes(choice?.value)) return;
                const apply = decision => {
                    const decisions = sharing.decisions.slice();
                    decisions[index] = decision;
                    const preview = controller.previewActionImport(sharing.plan, decisions);
                    if (!preview.ok) return importError(preview.error);
                    sharing = { plan: sharing.plan, decisions, preview };
                    refresh("");
                };
                const decision = { mode: choice.value };
                if (choice.value !== "rename") return apply(decision);
                const rename = ++generation;
                hs.ui.textPrompt(t("New action name", "新動作名稱")).defaultText(action.name)
                    .buttons([t("Add", "新增"), t("Cancel", "取消")]).onButton((button, name) => {
                        if (rename !== generation) return;
                        invalidate();
                        if (button === 0) apply({ ...decision, name });
                    }).show();
            };
            chooser.show();
        }, app ? t("Details", "詳情") : "", app ? showDetails : null), help };
    }

    function editCustomAction(item = {}) {
        invalidate();
        const draft = item.type ? { ...item } : { type: "shortcut", output: "copy" };
        let named = !!item.id;
        const { settings, transformNames, transformOutputs, shortcutOutputs } = controller.getPreferencesSnapshot();
        const example = "香港 Travel ↔ %E9%A6%99%E6%B8%AF%20Travel";
        const hints = {
            urlEncode: t(`Encode URL parameter text: ${example}`, `URL Encode：編碼網址參數文字，${example}`),
            urlDecode: t(`Decode URL parameter text: ${example}`, `URL Decode：還原網址參數文字，${example}`),
            removeLineBreaks: t("Join lines copied from a PDF: Hello↵world → Hello world", "合併 PDF 複製時的斷行：中↵文 → 中文"),
            normalizeWhitespace: t("Merge spaces and tabs, keeping paragraphs.", "合併空格與 Tab，保留段落。"),
            copy: t("Preview if the clipboard has changed.", "若剪貼簿已變更，改為預覽。"),
            preview: t("Review the result before copying.", "先檢視結果，再決定是否複製。"),
            ignore: t("Run without using the result.", "執行捷徑但不取用結果。"),
            replace: t("Replace only a verified selection; otherwise preview.", "只替換可確認的原選字，否則改為預覽。"),
        };
        const errors = {
            shortcut: t("Choose a macOS shortcut first.", "請先選擇 macOS 捷徑。"),
            operation: t("Choose a text transform first.", "請先選擇文字轉換。"),
            save: t("Could not save settings. Your draft is still here. Try again.", "無法儲存設定。編輯內容已保留，請重試。"),
            name: t("Use 1–40 characters, not just a dash or control characters.", "請輸入 1–40 個字，不可只用 - 或包含控制字元。"),
            duplicate: t("This name is already in use.", "名稱已被使用。"),
            template: t("Use a valid HTTPS URL without credentials or fragments.", "請輸入有效的 HTTPS 網址，不含帳密或片段。"),
            path: t("Remove . or .. path segments, including encoded dots.", "請移除路徑中的 . 或 .. 區段，包括編碼後的點。"),
            placeholder: t("Use {text} once in a path or query value.", "請在路徑或查詢值中使用一次 {text}。"),
        };
        function guard(callback) {
            const request = ++generation;
            return (...args) => {
                if (request !== generation || settings !== controller.getPreferencesSnapshot().settings) return;
                invalidate();
                if (!item.id || settings.customActions.includes(item)) callback(...args);
            };
        }
        function changed() {
            invalidate();
            if (!named) {
                if (draft.type === "search") draft.name = controller.validateSearchTemplate(draft.urlTemplate).host;
                else if (draft.type === "shortcut") draft.name = draft.shortcutName;
                else draft.name = draft.operation && t(...transformNames[draft.operation]);
            }
            refresh("");
        }
        function pick() {
            if (draft.type === "shortcut") return chooseShortcut(selected => {
                draft.shortcutName = selected.name;
                draft.shortcutId = selected.id;
                changed();
            });
            const choices = Object.entries(transformNames).map(([value, label]) => ({
                value, text: (draft.operation === value ? "✓ " : "") + t(...label), subText: hints[value] || "",
            }));
            const chooser = hs.chooser.create().setChoices(choices);
            chooser.searchSubText = true;
            chooser.placeholder = t("Text Transform", "文字轉換");
            chooser.onSelect = guard(choice => {
                if (!choice || !choices.some(option => option.value === choice.value)) return;
                draft.operation = choice.value;
                changed();
            });
            chooser.show();
        }
        function save() {
            invalidate();
            if (settings !== controller.getPreferencesSnapshot().settings || (item.id && !settings.customActions.includes(item))) {
                return cancel(t("Actions changed. Select again.", "動作已變更，請重新選取。"));
            }
            if (draft.type === "shortcut" && !draft.shortcutId) return setStatus(errors.shortcut);
            if (draft.type === "transform" && !draft.operation) return setStatus(errors.operation);
            if (draft.type === "search") {
                const check = controller.validateSearchTemplate(draft.urlTemplate);
                if (!check.ok) return setStatus(errors[check.error]);
            }
            const result = controller.saveCustomAction(draft);
            if (result.ok) {
                editor = null;
                if (!item.id) pageIndex = Math.floor((categoryItems(settings).length - 1) / (lines - listHeader(settings).length));
                refresh("");
            } else if (draft.type === "app" && result.error === "save") {
                setStatus(t("Could not save settings.", "無法儲存設定。"));
                hs.ui.dialog(errors.save).buttons([t("Retry", "重試"), t("Cancel", "取消")])
                    .onButton(guard(index => { if (index === 0) save(); })).show();
            } else if (draft.type === "app") prompt("name", result.error);
            else setStatus(errors[result.error] || errors.save);
        }
        function cancel(message = "") {
            invalidate();
            editor = null;
            refresh(message);
        }
        function prompt(field, error) {
            const nameTitle = draft.type === "search" ? t("Search name", "搜尋名稱") : t("Action name", "動作名稱");
            const title = field === "name" ? nameTitle
                : t("HTTPS URL: use {text} for the selection. Trust the site; do not include secrets.",
                    "HTTPS 網址：用 {text} 代表選字。只用信任的網站，不要填入密鑰。");
            hs.ui.textPrompt(error ? `${errors[error]}\n${title}` : title)
                .defaultText(draft[field] || "")
                .buttons([draft.type === "app" ? t("Save", "儲存") : t("Done", "完成"), t("Cancel", "取消")])
                .onButton(guard((index, text) => {
                    if (index !== 0) return;
                    draft[field] = text;
                    if (draft.type === "app") return save();
                    if (field === "name") named = true;
                    changed();
                })).show();
        }
        if (item.type === "app") return prompt("name");
        function rows() {
            const name = rowItem(`${t("Name", "名稱")} · ${draft.name || "—"}`, t("Rename…", "改名…"), () => prompt("name"));
            if (draft.type === "search") return [
                { heading: item.id ? t("Edit Search", "編輯搜尋") : t("Add Search", "新增搜尋") },
                rowItem(`HTTPS · ${draft.urlTemplate || "{text}"}`, t("Template…", "範本…"), () => prompt("urlTemplate")), name,
            ];
            const shortcut = draft.type === "shortcut";
            if (shortcut && draft.shortcutId) draft.shortcutName = controller.getScannedShortcutName(draft.shortcutId) || draft.shortcutName;
            const target = shortcut ? [draft.shortcutName, draft.shortcutId].filter(Boolean).join(" · ")
                : draft.operation && t(...transformNames[draft.operation]);
            const type = shortcut ? t("macOS Shortcut", "macOS 捷徑") : t("Text Transform", "文字轉換");
            const result = [item.id ? { heading: t("Edit Action", "編輯動作") } : {
                label: t("Add Action", "新增動作"), groupHeader: true,
                options: [["shortcut", t("Shortcut", "捷徑")], ["transform", t("Transform", "文字轉換")]].map(([value, title]) => ({
                    title, selected: value === draft.type, select() {
                        draft.type = value;
                        if (value === "transform" && !transformOutputs[draft.output]) draft.output = "copy";
                        changed();
                    },
                })),
            }, rowItem(`${type} · ${target || "—"}`, t("Choose…", "選擇…"), pick), name];
            const outputs = Object.entries(shortcut ? shortcutOutputs : transformOutputs).map(([value, label]) => ({
                title: t(...label), selected: draft.output === value,
                select() { draft.output = value; changed(); },
            }));
            result.push({ label: t("Output", "輸出方式"), options: outputs, help: hints[draft.output] });
            return result;
        }
        editor = { rows, save, cancel };
        refresh("");
    }

    function confirmDelete(items) {
        const { settings } = controller.getPreferencesSnapshot();
        const snapshot = JSON.stringify(items);
        const ids = items.map(item => item.id);
        const total = ids.length;
        if (!total) return;
        function review(start) {
            const request = ++generation;
            const end = Math.min(start + 6, total);
            const names = items.slice(start, end).map(item => item.name).join("\n");
            const title = t(`Delete from PopMenu? ${start + 1}–${end} of ${total}`, `從 PopMenu 刪除？第 ${start + 1}–${end} 項，共 ${total} 項`);
            hs.ui.dialog(`${title}\n${names}`)
                .buttons([end < total ? t("Next", "下一頁") : t("Delete", "刪除"), t("Cancel", "取消")])
                .onButton(index => {
                    if (request !== generation) return;
                    invalidate();
                    if (index !== 0) return;
                    const current = controller.getPreferencesSnapshot().settings;
                    if (current !== settings || JSON.stringify(items) !== snapshot || !items.every(item => current.customActions.includes(item))) {
                        return endSharing(t("Actions changed. Select again.", "動作已變更，請重新選取。"));
                    }
                    if (end < total) return review(end);
                    const result = total === 1 ? controller.removeCustomAction(ids[0]) : controller.removeCustomActions(ids);
                    if (!result.ok) return setStatus(t("Could not save. Nothing was deleted.", "無法儲存，尚未刪除任何項目。"));
                    sharing = null;
                    refresh(t(`Deleted: ${total}`, `已刪除 ${total} 項`));
                }).show();
        }
        review(0);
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
        const pins = settings.pinnedActionIds;
        const ordered = pins.concat(settings.actionOrder.filter(id => !pins.includes(id)))
            .map(id => definitions.get(id)).filter(Boolean);
        const search = query.toLowerCase();
        return ordered.flatMap((item, index) => {
            if (search && ![item.id, item.label, item.labelZh, item.desc, item.descZh]
                .some((text) => typeof text === "string" && text.toLowerCase().includes(search))) return [];
            const enabled = settings.actionEnabled[item.id] !== false;
            const pinned = index < pins.length;
            const first = pinned ? 0 : pins.length;
            const end = pinned ? pins.length : ordered.length;
            const move = delta => moveTo(item.id, index, index + delta);
            return [{
                label: t(item.label, item.labelZh || item.label),
                number: String(index + 1), id: item.id, icon: item.icon, enabled, index, pinned,
                iconKey: item.type === "app" ? `custom:app:${item.action.operation}` :
                    item.group === "custom" ? `custom:${item.type}` : item.id,
                groupId: pinned ? "pinned" : "other",
                pinTitle: pinned ? t("Unpin", "取消釘選") : pins.length < initial.maxPins ? t("Pin", "釘選") : "",
                togglePin() {
                    if (controller.setActionPinned(item.id, !pinned).ok) refresh(undefined, item.id);
                },
                setEnabled(value) {
                    if (enabled === value) return;
                    if (value && item.type === "shortcut" && !item.action.shortcutId) {
                        update(hint, t("Bind this shortcut in Custom Actions & Search first.", "請先在「自訂動作與搜尋」綁定捷徑。"));
                        return;
                    }
                    controller.setActionEnabled(item.id, value);
                    refresh();
                },
                before: !query && index > first ? "↑" : "",
                onBefore: () => move(-1),
                after: !query && index + 1 < end ? "↓" : "",
                onAfter: () => move(1),
            }];
        });
    }

    function moveTo(id, from, to) {
        const source = actionItems[from];
        if (query || from === to || source?.id !== id || source.pinned !== actionItems[to]?.pinned) return;
        controller.moveAction(id, to - from);
        refresh(undefined, id);
    }

    function resetNavigation() {
        query = "";
        actionOffset = 0;
    }

    function searchActions() {
        cancelWheel();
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
        const request = ++generation;
        hs.ui.dialog(t("Reset all Preferences to defaults?", "要將所有偏好設定還原為預設值嗎？"))
            .buttons([t("Reset", "重設"), t("Cancel", "取消")])
            .onButton((index) => {
                if (request !== generation || index !== 0) return;
                if (!controller.resetPreferences()) {
                    notice = t("Could not save settings.", "無法儲存設定。");
                    clearHelp();
                    return;
                }
                resetNavigation();
                openSidebar(sidebarKey());
            }).show();
    }

    // Bind geometry once. Only the title, colors, image and callback change on reorder.
    function button(width, height = 28, radius = 7, font = controlFont, transparent = false) {
        const label = hs.ui.string("");
        const fill = transparent ? "clear" : HSColor.hex("#00000000");
        const text = HSColor.hex(ink);
        let onClick, lastTitle = "", lastColor = "clear";
        const press = () => { if (shown) onClick?.(); };
        window.button(label).font(font).fill(fill).foregroundColor(text)
            .cornerRadius(radius).frame(width ? { w: width, h: height } : { h: height }).onClick(press);
        const render = (title, callback, color = neutral) => {
            onClick = title ? callback : null;
            const background = title ? color : "clear";
            if (background !== lastColor) {
                if (!transparent) fill.set(background);
                update(text, background === neutral || background === "clear" ? ink
                    : background === "#F7B649" ? "#20324A" : "#FFFFFF");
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
            for (const [width, press] of cells) {
                window.rectangle().fill("#00000004").frame({ w: width, h: height }).onClick(press);
            }
        }).spacing(0);
    }

    // Cache only the decorative layer. Text, keyboard/AX buttons and hit targets
    // stay native; a window has just a few distinct colour/size combinations.
    const segmentImages = new Map();
    function segmentImage(width, height, colors, logo) {
        if (!colors.some(Boolean)) return blank;
        const key = [width, height, ...colors, logo].join(":");
        if (segmentImages.has(key)) return segmentImages.get(key);
        const w = width * colors.length;
        const canvas = hs.canvas.create({ x: 0, y: 0, w, h: height });
        try {
            const parts = [];
            const rect = (x, y, w, h, fillColor, radius = 0) => parts.push({
                type: "rectangle", action: "fill", frame: { x, y, w, h }, fillColor,
                roundedRectRadii: { xRadius: radius, yRadius: radius },
            });
            const grouped = colors.every(Boolean);
            const rim = dark ? "#646B76" : "#B5C1D0";
            if (grouped) rect(0, 0, w, height, rim, 7);
            colors.forEach((color, i) => {
                if (!color) return;
                const x = i * width;
                rect(x + 1, 1, width - 2, height - 2, color, 6);
                if (!grouped) return;
                if (i) rect(x, 1, 8, height - 2, color);
                if (i < colors.length - 1) rect(x + width - 8, 1, 7, height - 2, color);
            });
            if (logo) {
                const image = HSImage.fromPath(`${__dirname}/assets/popmenu-a21-badge.svg`);
                if (image) {
                    image.template = false;
                    const y = Math.floor((height - 16) / 2);
                    // The badge artwork is white, including on the unselected light surface.
                    if (colors[0] === neutral) rect(6, y - 2, 20, 20, accent, 5);
                    parts.push({ type: "image", image, frame: { x: 8, y, w: 16, h: 16 } });
                }
            }
            canvas.replaceElements(parts);
            const image = canvas.imageFromCanvas();
            segmentImages.set(key, image);
            return image;
        } finally { canvas.destroy(); }
    }

    function segmentedControl(width, height, font = controlFont, shared = false, count = 2) {
        const bounds = { w: width * count, h: height };
        const background = HSImage.fromSymbol("circle");
        let buttons;
        window.zstack(() => {
            window.image(background).resizable().frame(bounds);
            window.hstack(() => {
                buttons = Array.from({ length: count }, () => button(width, height, 0, font, true));
            }).spacing(0);
            if (!shared) hitStrip(height, buttons.map(b => [width, b.press]));
        }).frame(bounds);
        const render = (...items) => {
            const colors = buttons.map((draw, i) => {
                const item = items[i] || [];
                draw(...item);
                return item[0] ? item[2] || neutral : null;
            });
            update(background, segmentImage(width, height, colors, items[0]?.[3]));
        };
        render.press = buttons.map(b => b.press);
        return render;
    }

    // SF Symbols “space” draws a space bar. A transparent image clears a reused slot.
    const tile = hs.canvas.create({ x: 0, y: 0, w: 2, h: 2 });
    let blank;
    try { blank = tile.imageFromCanvas(); } finally { tile.destroy(); }
    const arrowFont = HSFont.system(Math.max(16, size), "semibold");
    // The same three cells serve Pin, On/Off and arrows, or General's options.
    const preferredWidth = Math.max(96, size * 6 + 12, size * 4 + 44);
    const rowWidth = Math.max(3 * 96 + 16, layout.contentWidth - 28 - 12);
    const narrow = layout.contentWidth < 3 * preferredWidth + 360;
    const cellWidth = Math.min(preferredWidth, Math.max(96, Math.floor((rowWidth - 16) / 3)));
    const pinGap = narrow ? 4 : 8;
    const arrowGap = 16;
    const arrowWidth = (cellWidth - arrowGap) / 2;
    const info = HSImage.fromSymbol("info.circle");
    const helpWidth = info ? 36 : 60;
    function helpButton(height) {
        const title = hs.ui.string("");
        const image = info && HSImage.fromSymbol("info.circle");
        const bounds = { w: helpWidth, h: height };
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
            }).onClick(pin);
        }).frame(bounds);
        return value => {
            text = value || "";
            update(title, text ? t("Help", "說明") : "");
            if (image && blank) update(image, text ? info : blank);
        };
    }

    // Join adjacent slots behind the controls without moving the AX markers or drag lines.
    function buildSlot(index) {
        const clear = () => HSColor.hex("#00000000");
        const background = clear(), above = clear(), below = clear(), surface = clear(), rule = clear();
        const title = hs.ui.string(""), description = hs.ui.string(""), count = hs.ui.string("");
        const band = rowHeight + gap - 2;
        let render;
        window.zstack(() => {
            window.rectangle().fill(above).frame({ w: "fill", h: 2 });
            window.rectangle().fill(rule).frame({ w: rowWidth - 24, h: 1 });
            insertionLine();
        }).frame({ w: "fill", h: 2 });
        window.zstack(() => {
            window.vstack(() => {
                for (const color of [above, below]) window.rectangle().fill(color).frame({ w: "fill", h: band / 2 });
            }).spacing(0);
            window.rectangle().fill(background).cornerRadius(8).frame({ w: "fill", h: band });
            window.rectangle().fill(surface).cornerRadius(5).frame({ w: rowWidth - 8, h: rowHeight });
            if (index === 2) divider(listRule);
            const subtitle = () => window.text(description).font(controlFont).foregroundColor(surfaces.muted);
            window.vstack(() => {
                window.hstack(() => {
                    window.text(title).font(HSFont.system(size, "semibold")).foregroundColor(ink);
                    if (!stacked) subtitle();
                    window.spacer();
                    window.text(count).font(controlFont).foregroundColor(surfaces.muted);
                }).spacing(8).frame({ w: "fill" });
                if (stacked) window.hstack(() => { subtitle(); window.spacer(); }).frame({ w: "fill" });
            }).spacing(2).frame({ w: rowWidth - 24, h: rowHeight });
            if (tab !== "actions" || index !== 0) render = buildRow(index);
        }).frame({ w: "fill", h: band });
        rows.push((item, previous, next) => {
            const active = item && !item.divider;
            const joins = neighbor => active && neighbor && !neighbor.divider && neighbor.groupId === item.groupId;
            update(background, active ? surfaces.group : "clear");
            update(above, joins(previous) ? surfaces.group : "clear");
            update(below, joins(next) ? surfaces.group : "clear");
            update(rule, joins(previous) && !item.heading ? surfaces.divider : "clear");
            update(surface, !active ? "clear" : item.heading || item.groupHeader ? surfaces.group : surfaces.row);
            if (index === 2) update(listRule, item?.divider ? surfaces.divider : "clear");
            update(title, item?.heading || "");
            update(count, item?.pinCount || "");
            update(description, item?.description || "");
            render?.(item);
        });
    }

    function renderRows(items) {
        rows.forEach((render, i) => render(items[i], items[i - 1], items[i + 1]));
    }

    // Measure with the system font. Bound the cache even if many packs are previewed.
    const fittedLabels = new Map();
    function fitLabel(label, width) {
        if (!label) return "";
        const key = `${width}:${label}`;
        if (fittedLabels.has(key)) return fittedLabels.get(key);
        const canvas = hs.canvas.create({ x: 0, y: 0, w: 2, h: 2 });
        try {
            const fits = text => canvas.minimumTextSize({ textSize: size }, text).w <= width;
            let visible = label;
            if (!fits(label)) {
                const chars = Array.from(label);
                let lo = 0, hi = chars.length;
                while (lo + 1 < hi) {
                    const mid = Math.floor((lo + hi) / 2);
                    if (fits(chars.slice(0, mid).join("") + "…")) lo = mid;
                    else hi = mid;
                }
                visible = chars.slice(0, lo).join("") + "…";
            }
            if (fittedLabels.size >= 256) fittedLabels.clear();
            fittedLabels.set(key, visible);
            return visible;
        } finally { canvas.destroy(); }
    }

    // Share source icons, never the mutable images bound to physical row slots.
    const actionIcons = new Map();
    function buildRow(slotIndex) {
        const height = Math.min(28, stacked ? rowHeight / 2 : rowHeight);
        const spacing = narrow || size === 12 ? 4 : 7;
        const bounds = { w: 3 * cellWidth, h: height };
        const labelWidth = rowWidth - 16 - (stacked ? 0 : bounds.w + spacing);
        let render;
        const content = () => {
            render = tab === "actions" ? buildActionRow(labelWidth, bounds, spacing) : buildSettingRow(labelWidth, bounds, slotIndex === 3);
        };
        if (stacked) window.vstack(content).spacing(0).frame({ w: "fill", h: rowHeight });
        else window.hstack(content).spacing(spacing).frame({ w: "fill", h: rowHeight });
        return render;
    }

    function buildActionRow(width, bounds, spacing) {
        const height = bounds.h;
        const grip = hs.ui.string("");
        const number = hs.ui.string("");
        const icon = HSImage.fromSymbol("circle");
        const actionName = hs.ui.string("");
        let fullName = "", pin, switches, arrows;
        const actionWidth = Math.max(1, width - 22 - 26 - (icon ? 18 : 0) - 4 * spacing);
        window.hstack(() => {
            window.text(grip).font(HSFont.system(20)).opacity(0.72).frame({ w: 22, h: height });
            window.text(number).font(controlFont).foregroundColor(surfaces.muted).frame({ w: 26 });
            if (icon) window.image(icon).resizable().aspectRatio("fit").frame({ w: 18, h: 18 });
            window.text(actionName).font(labelFont).foregroundColor(ink).frame({ w: actionWidth, h: height }).onHover(over => {
                if (!fullName || drag) return;
                if (over) hovered = fullName;
                else if (hovered === fullName) hovered = "";
                showHint();
            });
            window.spacer();
        }).spacing(spacing).frame({ w: width, h: height });
        window.zstack(() => {
            window.hstack(() => {
                pin = button(cellWidth - pinGap, height);
                window.rectangle().fill("clear").frame({ w: pinGap, h: height });
                switches = segmentedControl(cellWidth / 2, height, controlFont, true);
                window.rectangle().fill("clear").frame({ w: arrowGap, h: height });
                arrows = segmentedControl(arrowWidth, height, arrowFont, true);
            }).spacing(0).frame(bounds);
            hitStrip(height, [
                [cellWidth - pinGap, pin.press], [pinGap, () => {}],
                [cellWidth / 2, switches.press[0]], [cellWidth / 2, switches.press[1]],
                [arrowGap, () => {}], [arrowWidth, arrows.press[0]], [arrowWidth, arrows.press[1]],
            ]);
        }).frame(bounds);
        return item => {
            const action = !!item?.number;
            update(grip, action && !query ? "⠿" : "");
            const label = item?.label || "";
            const visible = fitLabel(label, actionWidth);
            fullName = visible !== label ? label : "";
            update(number, item?.number || "");
            update(actionName, action ? visible : "");
            if (icon) {
                if (action && !actionIcons.has(item.iconKey)) {
                    actionIcons.set(item.iconKey, item.icon?.() || HSImage.fromSymbol("square.dashed") || blank);
                }
                const image = action ? actionIcons.get(item.iconKey) : blank;
                if (image) update(icon, image);
            }
            pin(item?.pinTitle, item?.togglePin);
            if (action) {
                const short = cellWidth < size * 4 + 44;
                switches([t("On", short ? "開" : "開啟"), () => item.setEnabled(true), item.enabled ? accent : neutral],
                    [t("Off", short ? "關" : "關閉"), () => item.setEnabled(false), item.enabled ? neutral : accent]);
            } else switches([], []);
            arrows([item?.before, item?.onBefore], [item?.after, item?.onAfter]);
        };
    }

    function buildSettingRow(labelWidth, bounds, supportsFourOptions) {
        const height = bounds.h;
        const width = labelWidth - helpWidth;
        const name = hs.ui.string("");
        const detail = hs.ui.string("");
        let help, arrows, options, triple, quad, threeWay, fourWay, hasArrows;
        window.hstack(() => {
            window.text(name).font(labelFont).foregroundColor(ink).frame({ w: width, h: height });
            help = helpButton(height);
        }).spacing(0).frame({ w: labelWidth, h: height });
        window.zstack(() => {
            window.hstack(() => {
                window.rectangle().fill("clear").frame({ w: 2 * cellWidth + arrowGap, h: height });
                arrows = segmentedControl(arrowWidth, height, arrowFont, true);
            }).spacing(0).frame(bounds);
            window.text(detail).font(controlFont).foregroundColor(ink).frame({ w: cellWidth, h: height });
            window.hstack(() => {
                window.rectangle().fill("clear").frame({ w: cellWidth, h: height });
                options = segmentedControl(cellWidth, height, controlFont, true);
            }).spacing(0).frame(bounds);
            triple = segmentedControl(cellWidth, height, controlFont, true, 3);
            if (supportsFourOptions) quad = segmentedControl(cellWidth * 3 / 4, height, controlFont, true, 4);
            const select = i => fourWay ? quad.press[i]() : threeWay ? triple.press[i]() : options.press[i - 1]?.();
            const hitCells = supportsFourOptions
                ? [0, cellWidth * 3 / 4, cellWidth, cellWidth * 3 / 2, cellWidth * 2,
                    cellWidth * 9 / 4, cellWidth * 2 + arrowGap,
                    cellWidth * 2 + arrowGap + arrowWidth, cellWidth * 3]
                    .sort((a, b) => a - b)
                    .filter((point, i, points) => i === 0 || point - points[i - 1] > 0.01)
                    .slice(1)
                    .map((end, i, ends) => {
                        const start = i ? ends[i - 1] : 0;
                        const x = (start + end) / 2;
                        return [end - start, () => {
                            if (fourWay) quad.press[Math.min(3, Math.floor(x / (cellWidth * 3 / 4)))]();
                            else if (threeWay) triple.press[Math.min(2, Math.floor(x / cellWidth))]();
                            else if (x >= cellWidth && x < cellWidth * 2) options.press[0]?.();
                            else if (x >= cellWidth * 2 && x < cellWidth * 2 + arrowGap) options.press[1]?.();
                            else if (x >= cellWidth * 2 + arrowGap) {
                                if (hasArrows) arrows.press[x < cellWidth * 2 + arrowGap + arrowWidth ? 0 : 1]();
                                else options.press[1]?.();
                            }
                        }];
                    })
                : [
                    [cellWidth, () => select(0)], [cellWidth, () => select(1)],
                    [arrowGap, () => select(2)],
                    [arrowWidth, () => hasArrows ? arrows.press[0]() : select(2)],
                    [arrowWidth, () => hasArrows ? arrows.press[1]() : select(2)],
                ];
            hitStrip(height, hitCells);
        }).frame(bounds);
        return item => {
            const label = item?.label || "";
            const visible = fitLabel(label, width);
            const helpText = item?.help || "";
            help(visible === label || helpText.includes(label) ? helpText : [label, helpText].filter(Boolean).join(" · "));
            update(name, visible);
            update(detail, !item?.onValue ? item?.value || "" : "");
            const choice = (option) => {
                const marker = option.selected && option.color ? "✓ " : "";
                return [marker + option.title, option.select, option.color || (option.selected ? accent : neutral), option.logo];
            };
            const list = item?.options;
            threeWay = list?.length === 3;
            fourWay = list?.length === 4;
            triple(...(threeWay ? list.map(choice) : []));
            quad?.(...(fourWay ? list.map(choice) : []));
            hasArrows = !!(item?.onBefore || item?.onAfter);
            if (list?.length === 2) options(...list.map(choice));
            else options([], !hasArrows && item?.onValue ? [item.value, item.onValue] : []);
            arrows([item?.before, item?.onBefore], [item?.after, item?.onAfter]);
        };
    }

    // Measure our own AX labels after native layout. Never assume a title-bar height.
    const app = hs.application.matchingBundleID("net.tenshu.Hammerspoon-2");
    const windowTitle = () => t("PopMenu Preferences", "PopMenu 偏好設定");
    function resetGeometry() {
        measureTimer?.stop();
        measureTimer = geometry = null;
        cancelWheel();
        cancelDrag();
    }

    function fallback() {
        resetGeometry();
        if (!shown || tab !== "actions") return;
        useScrollButtons = true;
        drawScrollButtons();
        notice = t("Use the scroll buttons and sorting arrows. Check Accessibility permission.",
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
        const count = Math.min(visibleSlots(actionOffset), actionSlots.length);
        const positions = [];
        for (let i = 0; i < count; i++) if (actionSlots[actionOffset + i].id) positions.push(i);
        if (markers.length !== positions.length || markers.length < 2 || markers.some(m => !Number.isFinite(m.x) || !Number.isFinite(m.y))) return fallback();
        const pitch = (markers[markers.length - 1].y - markers[0].y) / (positions[positions.length - 1] - positions[0]);
        const firstY = markers[0].y - pitch * positions[0];
        if (Math.abs(pitch - (rowHeight + gap)) > 2 || markers.some((m, i) =>
            Math.abs(m.y - firstY - pitch * positions[i]) > 2 || Math.abs(m.x - markers[0].x) > 2)) return fallback();
        const frame = window.getFrame();
        // A stacked row's AX marker is centered on the upper (label) half.
        const center = firstY + (stacked ? rowHeight / 4 : 0);
        geometry = { query, grip: markers[0].x - frame.x, top: center - frame.y - pitch / 2, pitch, count,
            x: frame.x, y: frame.y, w: frame.w, h: frame.h, screen: commands.screenForFrame?.(frame) };
    }

    function prepareGeometry() {
        resetGeometry();
        if (!shown || tab !== "actions") return;
        if (useScrollButtons) {
            useScrollButtons = false;
            drawScrollButtons();
        }
        notice = query ? "" : t("Drag within a section. Hold near an edge to scroll. Esc cancels.",
            "拖曳左側把手在區內排序，靠近上下邊緣可連續捲動，按 Esc 取消。");
        showHint();
        if (query && actionSlots.length <= visibleSlots(0)) return;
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
        catch (_) { top = null; }
        if (!top || !app || top.pid == null) {
            if (geometry) fallback();
            return {};
        }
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
        let row = (y - geometry.top) / geometry.pitch;
        // A section break can scroll out from under a held drag. The reserved
        // line remains a bottom-edge drop zone, never an extra action target.
        if (drag && geometry.count === actionLimit && row >= actionLimit && row < lines - 1) {
            row = actionLimit - 0.01;
        }
        if (x < layout.sidebarWidth + 12 || x >= f.w - 12 || row < 0 || row >= geometry.count) return {};
        return { row: Math.floor(row), gap: Math.round(row),
            grip: !query && (!stacked || row % 1 < 0.5) && Math.abs(x - geometry.grip) <= 16,
            edge: row < 0.72 ? -1 : row > geometry.count - 0.72 ? 1 : 0 };
    }

    function cancelDrag() {
        if (!drag) return;
        drag.timer?.stop();
        drag = null;
        dragHint = "";
        insertionLines.forEach(line => update(line, "clear"));
        showHint();
    }

    function aim(target) {
        const item = actionSlots[actionOffset + target.row];
        if (item.pinned !== drag.pinned) {
            drag.to = undefined;
            drag.edge = 0;
            insertionLines.forEach(line => update(line, "clear"));
            dragHint = t("Use Pin or Unpin to change sections.", "請用「釘選」或「取消釘選」移到另一區。");
            showHint();
            return;
        }
        const absoluteGap = item.index + target.gap - target.row;
        drag.edge = target.edge;
        drag.to = absoluteGap > drag.from ? absoluteGap - 1 : absoluteGap;
        insertionLines.forEach((line, i) => update(line, i === target.gap + 1 ? accent : "clear"));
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
                if (target.edge && target.edge === current.edge && scroll(target.edge)) {
                    const next = hit(hs.mouse.absolutePosition(), true);
                    if (next?.gap !== undefined) aim(next);
                    else cancelDrag();
                }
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
                if (drag || tab !== "actions") return false;
                if (hit(event.location)?.gap === undefined) {
                    cancelWheel();
                    return false;
                }
                const delta = event.scrollingDeltaY;
                if (!Number.isFinite(delta) || !delta) return false;
                // macOS has already applied the device's scroll direction.
                queueWheel(-delta, event.location);
                return true;
            }
            const p = event.location;
            if (code === ET.leftMouseDown) {
                cancelWheel();
                cancelDrag();
                const target = hit(p);
                const item = target?.grip && actionSlots[actionOffset + target.row];
                if (item?.id) {
                    const { settings } = controller.getPreferencesSnapshot();
                    drag = { id: item.id, label: item.label, pinned: item.pinned, from: item.index, origin: p, settings,
                        order: [...settings.actionOrder], pins: [...settings.pinnedActionIds] };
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
                const { timer, id, from, to, settings, order, pins } = drag;
                cancelDrag();
                const unchanged = (before, now) => before.length === now.length && before.every((item, i) => item === now[i]);
                if (timer && to !== undefined && settings === controller.getPreferencesSnapshot().settings &&
                    unchanged(order, settings.actionOrder) && unchanged(pins, settings.pinnedActionIds)) {
                    moveTo(id, from, to);
                }
            }
            return true;
        } catch (_) { fallback(); return false; }
    }

    // Scroll events have no gesture phase. Keep the first detent responsive,
    // then count four units per row across redraws until a pause or reversal.
    const wheelRows = distance => Math.sign(distance) * Math.ceil(Math.floor(Math.abs(distance)) / 4);
    let wheel = 0, lastWheel = 0, wheelTimer, wheelTarget, wheelPoint;
    function cancelWheel() {
        wheelTimer?.stop();
        wheelTimer = wheelTarget = wheelPoint = null;
        wheel = 0;
    }
    function clampOffset(offset) {
        const last = Math.max(0, actionSlots.length - actionLimit);
        const start = last > 0 && visibleSlots(last - 1) > actionLimit ? last - 1 : last;
        return Math.max(0, Math.min(offset, start));
    }
    function queueWheel(delta, point) {
        const now = hs.timer.secondsSinceEpoch();
        if (now - lastWheel > 0.25 || Math.sign(delta) !== Math.sign(wheel)) wheel = 0;
        lastWheel = now;
        const before = wheelRows(wheel);
        wheel += delta;
        const steps = wheelRows(wheel) - before;
        if (!steps) return;
        // Clamp each event so a reversal at either end takes effect immediately.
        wheelTarget = clampOffset((wheelTarget ?? actionOffset) + Math.max(-3, Math.min(3, steps)));
        wheelPoint = { x: point.x, y: point.y };
        if (wheelTimer) return;
        // Bound the wait from the first event; continuous swipes must not starve rendering.
        const timer = hs.timer.doAfter(0.04, () => {
            if (timer !== wheelTimer) return;
            const target = wheelTarget, location = wheelPoint;
            wheelTimer = wheelTarget = wheelPoint = null;
            if (!shown || drag || tab !== "actions" || target === actionOffset) return;
            try {
                if (hit(location)?.gap !== undefined) scrollTo(target);
                else cancelWheel();
            } catch (_) { fallback(); }
        });
        wheelTimer = timer;
    }
    function scroll(delta) {
        cancelWheel();
        return scrollTo(clampOffset(actionOffset + delta));
    }
    function scrollTo(nextOffset) {
        if (nextOffset === actionOffset) return false;
        actionOffset = nextOffset;
        clearHelp();
        paintActions();
        return true;
    }

    function drawScrollButtons() {
        previous(useScrollButtons && actionOffset ? t(stacked ? "Up" : "Scroll Up", "往上") : "", () => scroll(-1));
        const more = actionOffset + visibleSlots(actionOffset) < actionSlots.length;
        next(useScrollButtons && more ? t(stacked ? "Down" : "Scroll Down", "往下") : "", () => scroll(1));
    }

    function paintActions() {
        const total = actionSlots.length;
        const end = Math.min(total, actionOffset + visibleSlots(actionOffset));
        const visible = actionSlots.slice(actionOffset, end);
        if (geometry) geometry.count = visible.length;
        const other = visible[0]?.pinned === false;
        renderRows([other ? { ...otherHeader, pinCount: pinnedHeader.heading } : pinnedHeader, ...visible]);
        if (useScrollButtons) drawScrollButtons();
        const items = visible.filter(item => item.id);
        const start = actionItems.indexOf(items[0]) + 1;
        const range = `${start}–${start + items.length - 1} / ${actionItems.length}`;
        update(status, total ? range + (stacked ? "\n" : " · ") + actionSummary : actionSummary);
        // Round the thumb length once, not both endpoints independently.
        const maxOffset = clampOffset(total);
        const thumb = maxOffset ? Math.max(1, Math.round(track.length * (total - maxOffset) / total)) : 0;
        const first = maxOffset ? Math.round((track.length - thumb) * actionOffset / maxOffset) : 0;
        track.forEach((bar, i) => update(bar, !thumb ? "clear" : i >= first && i < first + thumb ? accent : neutral));
    }

    function refresh(message, revealId) {
        cancelWheel();
        const { settings, actionDefs } = controller.getPreferencesSnapshot();
        cancelDrag();
        clearHelp();
        if (commands.relayout && (actionCount !== actionDefs.length || size !== settings.uiFontSize || density !== settings.uiDensity
            || chinese !== (settings.language === "zh-Hant"))) {
            if (commands.relayout({ tab, section, category, pageIndex, query, actionOffset,
                message: message ?? notice }) !== false) return;
        }
        actionCount = actionDefs.length;
        definitions = new Map(actionDefs.map(item => [item.id, item]));
        chinese = settings.language === "zh-Hant";
        if (section === "appearance") {
            setStatus(initial.openccPath ? `OpenCC: ${initial.openccPath}`
                : t("OpenCC not found · Auto uses macOS", "未偵測到 OpenCC，自動模式使用 macOS"));
        } else if (message !== undefined) setStatus(message);
        const actions = tab === "actions";
        const activeSidebar = sidebarKey();
        sidebarButtons.forEach(({ key, draw, marker }) => {
            const color = key === activeSidebar ? surfaces.selected : "clear";
            update(marker, color);
            draw(t(...sidebarItems[key]), () => openSidebar(key), color);
        });
        update(heading, t(...sidebarItems[activeSidebar]));
        reset(t("Reset Defaults", "重設預設"), confirmReset);
        if (actions) {
            toolbar(query ? t("Clear Search", "清除搜尋") : t("Search Actions…", "搜尋動作…"), searchActions);
            enableAll(t("Enable All", "全部開啟"), () => { controller.enableAllActions(); refresh(); }, accent);
            const total = `${settings.pinnedActionIds.length}/${initial.maxPins}`;
            modes(...choices(settings, "", "menuMode", [["full", t("Full", "完整")], ["compact", t("Compact", "精簡")]])
                .options.map(option => [option.title, option.select, option.selected ? accent : neutral]));
            modeHelp(t("Compact shows visible pins or the first 3 available single actions, then smart matches. Disabled pins keep their slots.",
                "精簡模式先列可見釘選，沒有時改列前三個可用普通單項，再列符合的智慧動作。停用仍佔釘選名額。"));
            pinnedHeader = { groupId: "pinned", heading: t(`Pinned Actions · ${total}`, `已釘選動作 · ${total}`),
                description: t("Shown first when enabled and available", "啟用且符合情境時，優先顯示在選單前段") };
            otherHeader = { groupId: "other", heading: t("Other Actions", "其他動作"),
                description: t("Available, but not fixed at the top", "可用，但不固定在選單前段") };
            actionItems = actionRows(settings);
            // Headers occupy a physical row but never an action number or drag index.
            actionSlots = [...actionItems];
            const boundary = actionItems.findIndex(item => !item.pinned);
            breakIndex = boundary > 0 ? boundary : -1;
            if (breakIndex >= 0) actionSlots.splice(breakIndex, 0, otherHeader);
            if (revealId) {
                const slot = actionSlots.findIndex(item => item.id === revealId);
                if (slot >= 0) {
                    actionOffset = Math.min(slot, actionOffset);
                    while (slot >= actionOffset + visibleSlots(actionOffset)) actionOffset++;
                }
            }
            actionOffset = clampOffset(actionOffset);
            const count = actionItems.filter(item => item.enabled).length;
            actionSummary = query ? t(`${actionItems.length} matches`, `找到 ${actionItems.length} 項`)
                : t(`${count} enabled`, `已啟用 ${count} 項`);
            paintActions();
            // The marker column and row pitch are constant across edits and reorders.
            // A search switches AX markers from grips to numbers and needs a new scan.
            if (!geometry || geometry.query !== query) prepareGeometry();
            return;
        }
        resetGeometry();
        track.forEach(bar => update(bar, "clear"));
        update(status, "");
        enableAll("");
        modes([], []);
        modeHelp("");
        toolbar("", null);
        if (editor) {
            renderRows(editor.rows());
            previous(t("Cancel", "取消"), editor.cancel);
            next(t("Save", "儲存"), editor.save, accent);
            return;
        }
        const source = settingsRows(settings);
        const pinned = listHeader(settings);
        const capacity = lines - pinned.length;
        // Keep each static settings group together; only dynamic lists split mid-group.
        const starts = [0];
        for (let start = 0; start + capacity < source.length;) {
            let end = start + capacity;
            const group = source[end].groupId;
            if (group) while (end > start && source[end - 1].groupId === group) end--;
            start = end > start ? end : start + capacity;
            starts.push(start);
        }
        const pages = starts.length;
        pageIndex = Math.min(pageIndex, pages - 1);
        renderRows(pinned.concat(source.slice(starts[pageIndex], starts[pageIndex + 1])));
        const turnPage = delta => {
            invalidate();
            pageIndex += delta;
            refresh(section === "customActions" ? "" : undefined);
        };
        previous(pageIndex > 0 ? t("Previous", "上一頁") : "", () => turnPage(-1));
        next(pageIndex + 1 < pages ? t("Next", "下一頁") : "", () => turnPage(1));
    }

    const divider = (color = surfaces.divider) => window.rectangle().fill(color).frame({ w: "fill", h: 1 });
    const listRule = HSColor.hex("#00000000");
    function insertionLine() {
        const line = HSColor.hex("#00000000");
        insertionLines.push(line);
        window.rectangle().fill(line).frame({ w: "fill", h: 2 });
    }
    window.zstack(() => {
        window.rectangle().fill(surfaces.canvas).frame({ w: "fill", h: "fill" });
        window.hstack(() => {
            window.zstack(() => {
                window.rectangle().fill(surfaces.sidebar).frame({ w: "fill", h: "fill" });
                window.vstack(() => {
                    sidebarButtons = Object.keys(sidebarItems).map(key => {
                        const marker = HSColor.hex("#00000000");
                        let draw;
                        window.hstack(() => {
                            window.rectangle().fill(marker).cornerRadius(1.5).frame({ w: 3, h: 16 });
                            draw = button(layout.sidebarWidth - 23, 30, 7, controlFont);
                            window.onHover(over => {
                                const label = t(...sidebarItems[key]);
                                if (over) hovered = label;
                                else if (hovered === label) hovered = "";
                                showHint();
                            });
                        }).spacing(4).frame({ w: layout.sidebarWidth - 16, h: 30 });
                        return { key, draw, marker };
                    });
                    window.spacer();
                    reset = button(layout.sidebarWidth - 16, 28);
                }).spacing(4).padding(8).frame({ w: layout.sidebarWidth, h: "fill" });
            }).frame({ w: layout.sidebarWidth, h: "fill" });
            window.rectangle().fill(surfaces.divider).frame({ w: 1, h: "fill" });
            window.vstack(() => {
                const menuControls = () => {
                    modeHelp = helpButton(Math.min(28, rowHeight));
                    modes = segmentedControl(Math.max(78, size * 4 + 24), 28);
                };
                window.hstack(() => {
                    window.text(heading).font(HSFont.system(size, "semibold")).foregroundColor(ink);
                    window.spacer();
                    if (!stacked) menuControls();
                    toolbar = button(null, 30);
                }).spacing(6).frame({ w: "fill" });
                if (stacked) window.hstack(menuControls).spacing(6).frame({ w: "fill" });
                divider();
                window.hstack(() => {
                    window.vstack(() => {
                        for (let i = 0; i < lines; i++) buildSlot(i);
                        insertionLine();
                    }).spacing(0).frame({ w: "fill" });
                    window.vstack(() => {
                        for (let i = 0; i < lines * 2; i++) {
                            const bar = HSColor.hex("#00000000");
                            track.push(bar);
                            window.rectangle().fill(bar).frame({ w: 4, h: (rowHeight + gap) / 2 });
                        }
                    }).spacing(0).frame({ w: 4 });
                }).spacing(8).frame({ w: "fill" });
                divider();
                window.text(hint).font(controlFont).foregroundColor(ink).frame({ w: layout.contentWidth - 28, h: 42 });
                window.hstack(() => {
                    window.text(status).font(controlFont).foregroundColor(surfaces.muted).frame({ w: "fill" });
                    const scrollWidth = stacked ? 2.5 * size + 26 : 6 * size + 30;
                    previous = button(tab === "actions" ? scrollWidth : null);
                    next = button(tab === "actions" ? scrollWidth : null);
                    enableAll = button();
                }).spacing(8).frame({ w: "fill" });
            }).spacing(7).padding(14).frame({ w: layout.contentWidth, h: "fill" });
        }).spacing(0).frame({ w: layout.frame.w, h: "fill" });
    }).frame({ w: layout.frame.w, h: "fill" });

    function activate(page) {
        query = page.query || "";
        actionOffset = page.actionOffset || 0;
        openSidebar(page.section || "actions");
    }
    if (navigation.entering) activate(navigation);
    else refresh(navigation.message);
    return { layoutKey: layout.key, tab, refresh, handleEvent, cancelDrag, activate };
}

module.exports = { createPreferencesView, preferencesLayout };
