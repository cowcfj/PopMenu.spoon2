const ACTIONS_PER_PAGE = 20;

// Reserve the title bar and window chrome before choosing a row pitch. Prefer
// a single column; a compact row still has a 24pt control and a 4pt gutter.
function preferencesLayout(screen, actionCount, settings = {}, position, tab = "actions") {
    const count = Math.max(8, Math.min(ACTIONS_PER_PAGE, actionCount));
    const size = settings.uiFontSize || 14;
    const density = settings.uiDensity || "auto";
    const chrome = 158;
    const available = screen.h - 16 - chrome;
    const compact = Math.max(28, size + 12);
    const preferred = density === "compact" ? compact : 36;
    const minimum = density === "standard" ? 34 : compact;
    // General needs one wider column for three-way choices, even on short screens.
    const split = available < count * minimum - 8;
    const columns = split && tab === "actions" ? 2 : 1;
    const lines = split ? Math.ceil(count / 2) : count;
    const pitch = Math.max(26, Math.min(preferred, Math.floor((available + 4) / lines)));
    const gap = Math.max(2, Math.min(8, pitch - 24));
    const rowHeight = pitch - gap;
    const w = Math.min(screen.w - 16, split ? 1000 + (size - 14) * 26 : 664 + (size - 14) * 28);
    const h = chrome + lines * pitch - gap;
    const origin = (start, total, extent, old) => Math.max(start, Math.min(start + total - extent,
        old ?? Math.round(start + (total - extent) / 2)));
    const x = origin(screen.x, screen.w, w, position?.x);
    const y = origin(screen.y, screen.h, h, position?.y);
    return { frame: { x, y, w, h }, split, columns, lines, gap, rowHeight, key: [w, h, columns, lines, size, density].join(":") };
}

function createPreferencesView(window, controller, commands = {}, layout, navigation = {}) {
    const initial = controller.getPreferencesSnapshot();
    const size = initial.settings.uiFontSize;
    const density = initial.settings.uiDensity;
    layout = layout || preferencesLayout(window.getFrame(), initial.actionDefs.length, initial.settings);
    const { columns, lines, gap, rowHeight } = layout;
    let definitions;
    let actionCount = initial.actionDefs.length;
    const sections = {
        appearance: ["Window & Language", "語言與視窗"],
        badge: ["Floating Badge", "浮動按鈕"],
        behavior: ["Trigger & Behavior", "觸發與行為"],
        shortcuts: ["macOS Shortcuts", "macOS 捷徑"],
        exclusions: ["Excluded Apps", "排除 App"],
        backup: ["Backup & Updates", "備份與更新"],
        customSearches: ["Custom Searches", "自訂搜尋"],
        pins: ["Pinned Actions", "動作釘選"],
    };
    const heading = hs.ui.string("");
    const status = hs.ui.string("");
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
    let { tab = "actions", section = "", pageIndex = 0, query = "", shortcuts = null } = navigation;
    let generation = 0;
    const invalidate = () => { generation++; };
    window.onHide(invalidate);
    window.onDestroy?.(invalidate);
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

    function exclusionHeader(count) {
        return [
            rowItem(t("Choose Running App…", "選擇執行中的 App…"), t("Choose", "選擇"), chooseRunningApp),
            rowItem(t("Add Bundle ID…", "加入 Bundle ID…"), t("Add", "加入"), addBundleID),
            { divider: true },
            { heading: t(`Excluded Apps (${count})`, `已排除的 App（${count}）`) },
        ];
    }

    function listHeader(settings) {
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
        const full = pins.length >= initial.maxPins;
        const move = (id, delta) => { controller.movePinnedAction(id, delta); refresh(); };
        return [
            full ? { label: t("Limit reached. Unpin an action first.", "已達上限，請先取消釘選。") }
                : rowItem(t("Pin Action…", "釘選動作…"), t("Pin", "釘選"), () => chooseAction(false)),
            ...pins.map((id, i) => {
                const def = definitions.get(id);
                const suffix = settings.actionEnabled[id] === false ? t(" · Disabled", " · 已停用") : "";
                return rowItem(t(def.label, def.labelZh || def.label) + suffix, t("Unpin", "取消釘選"), () => {
                    controller.setActionPinned(id, false);
                    refresh();
                }, i > 0 ? "↑" : "", () => move(id, -1), i < pins.length - 1 ? "↓" : "", () => move(id, 1));
            }),
        ];
    }

    function shortcutRows(settings) {
        const labels = { off: t("Off", "關閉"), copy: t("Copy", "複製"), preview: t("Preview", "預覽"), ignore: t("Ignore", "忽略") };
        const enabled = new Map(settings.enabledShortcuts.map(item => [item.id, item.output || "copy"]));
        const found = new Set((shortcuts || []).map(item => item.id));
        const items = settings.enabledShortcuts.concat((shortcuts || []).filter(item => !enabled.has(item.id)));
        return [
            rowItem(t("Scan Shortcuts", "掃描捷徑"), t("Scan", "掃描"), () => runCommand("scanShortcuts")),
            ...items.map(({ id, name }) => {
                const mode = enabled.get(id) || "off";
                const missing = shortcuts && !found.has(id) ? t(" · Not found", " · 未找到") : "";
                return rowItem(name + missing, labels[mode], () => {
                    const request = ++generation;
                    const options = Object.entries(labels).map(([value, label]) => ({
                        mode: value, text: (value === mode ? "✓ " : "") + label,
                    }));
                    const chooser = hs.chooser.create().setChoices(options);
                    chooser.placeholder = t(`Output: ${name}`, `輸出：${name}`);
                    chooser.onSelect = choice => {
                        if (request !== generation || settings !== controller.getPreferencesSnapshot().settings) return;
                        invalidate();
                        if (!choice || choice.mode === mode) return;
                        controller.setShortcutMode(id, name, choice.mode);
                        refresh();
                    };
                    chooser.show();
                });
            }),
        ];
    }

    function settingsRows(settings) {
        if (!section) {
            return Object.entries(sections).map(([key, title]) =>
                rowItem(t(...title), t("Configure…", "設定…"), () => openSection(key)));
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
                choices(settings, t("Interface Density", "介面密度"), "uiDensity", [
                    ["auto", t("Auto", "自動")], ["standard", t("Standard", "標準")], ["compact", t("Compact", "緊湊")],
                ]),
            ],
            badge: [
                choices(settings, t("Badge Theme", "按鈕配色"), "badgeTheme", [
                    ["blue", t("Blue", "海洋藍"), "#0763CB"], ["amber", t("Amber", "琥珀金"), "#F7B649"],
                    ["noir", t("Noir", "曜石黑"), "#262833"],
                ]),
                choices(settings, t("Badge Icon", "按鈕圖示"), "badgeIcon", [
                    ["menu", t("≡ Menu", "≡ 選單")], ["sparkle", t("✦ Star", "✦ 星芒")], ["bolt", t("ϟ Bolt", "ϟ 閃電")],
                ]),
                rowItem(t("Show Menu Bar Icon", "顯示選單列圖示"), settings.showMenuBarIcon === false ? t("Off", "關閉") : t("On", "開啟"), () => set("showMenuBarIcon", settings.showMenuBarIcon === false)),
                rowItem(t("Preview Floating Badge", "預覽浮動按鈕"), t("Preview", "預覽"), () => commands.previewBadge?.()),
            ],
            behavior: [
                rowItem(t("Auto Floating Badge", "自動浮動按鈕"), settings.enabled ? t("On", "開啟") : t("Off", "關閉"), () => set("enabled", !settings.enabled)),
                rowItem(t("Clipboard Fallback", "剪貼簿備援"), settings.useClipboardFallback ? t("On", "開啟") : t("Off", "關閉"), () => set("useClipboardFallback", !settings.useClipboardFallback)),
                rowItem(t("Hover Open Delay", "懸停展開延遲"), `${Math.round(settings.hoverOpenDelay * 1000)} ms`, null, "−", () => set("hoverOpenDelay", Math.max(0.02, Number((settings.hoverOpenDelay - 0.01).toFixed(2)))), "+", () => set("hoverOpenDelay", Math.min(0.30, Number((settings.hoverOpenDelay + 0.01).toFixed(2)))),),
                rowItem(t("Auto-Hide Timeout", "自動隱藏時間"), `${settings.badgeAutoHideSeconds.toFixed(1)}${t(" s", " 秒")}`, null, "−", () => set("badgeAutoHideSeconds", Math.max(2, Number((settings.badgeAutoHideSeconds - 0.5).toFixed(1)))), "+", () => set("badgeAutoHideSeconds", Math.min(10, Number((settings.badgeAutoHideSeconds + 0.5).toFixed(1))))),
                choices(settings, t("Chinese Converter", "簡繁轉換引擎"), "zhConverterEngine", [["auto", t("Auto", "自動")], ["opencc", "OpenCC"], ["macos", "macOS"]]),
                choices(settings, t("Selection Menu", "選取選單"), "menuMode", [["full", t("Full", "完整")], ["compact", t("Compact", "精簡")]]),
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
        if (tab === "general" && section) status.set(message || "");
    }

    async function runCommand(name) {
        const request = ++generation;
        const { settings } = controller.getPreferencesSnapshot();
        try {
            const result = name === "importSettings"
                ? await commands.importSettings(() => request === generation)
                : await commands[name]?.();
            if (request !== generation) return;
            let message = result?.fileName || "";
            if (name === "scanShortcuts") {
                if (settings !== controller.getPreferencesSnapshot().settings) return;
                if (result?.ok) {
                    shortcuts = result.shortcuts;
                    controller.syncShortcutNames(shortcuts);
                    message = t(`Found ${shortcuts.length} input shortcut(s)`, `找到 ${shortcuts.length} 個支援輸入的捷徑`);
                }
            } else if (name === "importSettings" && result?.ok) shortcuts = null;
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
        status.set("");
        if (section === "behavior") {
            setStatus(initial.openccPath
                ? `OpenCC: ${initial.openccPath}`
                : t("OpenCC not found · Auto uses macOS", "未偵測到 OpenCC，自動模式使用 macOS"));
        } else if (section === "backup" && initial.currentVersion) {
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
            if (search && ![item.id, item.label, item.labelZh, item.desc, item.descZh]
                .some((text) => typeof text === "string" && text.toLowerCase().includes(search))) return [];
            const enabled = settings.actionEnabled[item.id] !== false;
            const move = (delta) => {
                controller.moveAction(item.id, delta);
                pageIndex = Math.floor((index + delta) / Math.min(ACTIONS_PER_PAGE, rows.length));
                refresh();
            };
            return [{
                label: t(item.label, item.labelZh || item.label),
                number: String(index + 1), id: item.id, icon: item.icon, enabled,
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

    function openTab(name) {
        tab = name;
        query = "";
        openSection("");
    }

    function searchActions() {
        if (query) { openTab("actions"); return; }
        const request = ++generation;
        hs.ui.textPrompt(t("Search actions", "搜尋動作"))
            .defaultText("")
            .buttons([t("Search", "搜尋"), t("Cancel", "取消")])
            .onButton((index, text) => {
                if (request !== generation || index !== 0) return;
                query = typeof text === "string" ? text.trim() : "";
                pageIndex = 0;
                refresh();
            }).show();
    }

    function confirmReset() {
        const request = ++generation;
        hs.ui.dialog(t("Reset all Preferences to defaults?", "要將所有偏好設定還原為預設值嗎？"))
            .buttons([t("Reset", "重設"), t("Cancel", "取消")])
            .onButton((index) => {
                if (request !== generation || index !== 0) return;
                controller.resetPreferences();
                shortcuts = null;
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
            for (const [width, press] of cells) {
                window.rectangle().fill("#00000004").frame({ w: width, h: height }).onClick(press);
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
    const sectionSymbols = ["globe", "paintpalette", "cursorarrow.click", "square.stack.3d.up", "app.badge", "arrow.triangle.2.circlepath", "magnifyingglass", "pin"];
    const arrowFont = HSFont.system(Math.max(16, size), "semibold");
    const switchWidth = size * 2 + (columns === 2 ? 24 : 36);
    const optionWidth = Math.max(96, size * 6 + 12);
    const showNumbers = columns === 1 || layout.frame.w >= 920;
    function buildRow(index) {
        const number = hs.ui.string("");
        const name = hs.ui.string("");
        const detail = hs.ui.string("");
        const height = Math.min(28, rowHeight);
        const icon = HSImage.fromSymbol("circle");
        let lastIcon, switches, options, arrows, triple;
        let threeWay = false;
        window.hstack(() => {
            if (showNumbers) window.text(number).font(controlFont).opacity(0.72).frame({ w: 22 });
            if (icon) window.image(icon).resizable().aspectRatio("fit").frame({ w: 18, h: 18 });
            if (columns === 1 && index === 3) {
                window.zstack(() => {
                    window.text(name).font(labelFont);
                    window.text(listTitle).font(HSFont.system(size, "semibold"));
                });
            } else window.text(name).font(labelFont);
            window.spacer();
            window.hstack(() => {
                if (columns === 1) {
                    // Keep all groups right-aligned without a second flexible spacer.
                    const leading = index < 5 ? optionWidth : 0;
                    const bounds = { w: leading + 2 * optionWidth, h: height };
                    const inset = 2 * (optionWidth - switchWidth);
                    const option = i => threeWay ? triple.press[i + 1]() : options.press[i]();
                    window.zstack(() => {
                        if (leading) triple = segmentedControl(optionWidth, height, controlFont, true, 3);
                        window.hstack(() => {
                            // Numeric values and three-way choices never occupy a row together.
                            if (leading) window.text(detail).font(controlFont).frame({ w: leading });
                            options = segmentedControl(optionWidth, height, controlFont, true);
                        }).spacing(0).frame(bounds);
                        window.hstack(() => {
                            window.rectangle().fill("clear").frame({ w: leading + inset, h: height });
                            switches = segmentedControl(switchWidth, height, controlFont, true);
                        }).spacing(0).frame(bounds);
                        // Split once at every visible edge or divider, including the narrow switches.
                        hitStrip(height, [
                            ...(leading ? [[leading, triple.press[0]]] : []),
                            [inset, () => option(0)],
                            [optionWidth - inset, () => tab === "actions" ? switches.press[0]() : option(0)],
                            [optionWidth - switchWidth, () => tab === "actions" ? switches.press[0]() : option(1)],
                            [switchWidth, () => tab === "actions" ? switches.press[1]() : option(1)],
                        ]);
                    }).frame(bounds);
                } else {
                    switches = segmentedControl(switchWidth, height);
                }
                arrows = segmentedControl(40, height, arrowFont);
            }).spacing(14);
        }).spacing(columns === 2 || size === 12 ? 4 : 7).frame({ w: "fill", h: rowHeight });
        rows.push((item) => {
            const action = !!item?.number;
            number.set(item?.number || "");
            name.set(item?.label || "");
            if (index === 2) listRule.set(item?.divider ? "#808A9D66" : "clear");
            if (index === 3) listTitle.set(item?.heading || "");
            const symbol = item?.id || (item && !section ? sectionSymbols[index] : "");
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
            if (list?.length === 2) options(...list.map(choice));
            else options?.([], item?.onValue ? [item.value, item.onValue] : []);
            if (action) {
                switches([t("On", "開啟"), () => item.setEnabled(true), item.enabled ? accent : neutral],
                    [t("Off", "關閉"), () => item.setEnabled(false), item.enabled ? neutral : accent]);
            } else switches();
            arrows([item?.before, item?.onBefore], [item?.after, item?.onAfter]);
        });
    }

    function refresh(message) {
        const { settings, actionDefs } = controller.getPreferencesSnapshot();
        const needsColumns = layout.split && (tab === "actions") !== (columns === 2);
        if (commands.relayout && (needsColumns || actionCount !== actionDefs.length || size !== settings.uiFontSize || density !== settings.uiDensity)) {
            if (commands.relayout({ tab, section, pageIndex, query, shortcuts, message }) !== false) return;
        }
        actionCount = actionDefs.length;
        definitions = new Map(actionDefs.map(item => [item.id, item]));
        if (message !== undefined) setStatus(message);
        chinese = settings.language === "zh-Hant";
        const actions = tab === "actions";
        tabs([t("Actions & Order", "動作與排序"), () => openTab("actions"), actions ? accent : neutral],
            [t("Appearance & General", "外觀與一般設定"), () => openTab("general"), actions ? neutral : accent]);
        heading.set(section ? t(...sections[section]) : "");
        reset(t("Reset Defaults", "重設預設"), confirmReset);
        const source = actions ? actionRows(settings) : settingsRows(settings);
        const pinned = listHeader(settings);
        const capacity = actions ? Math.min(ACTIONS_PER_PAGE, rows.length) : rows.length - pinned.length;
        const pages = Math.max(1, Math.ceil(source.length / capacity));
        pageIndex = Math.min(pageIndex, pages - 1);
        const start = pageIndex * capacity;
        const visible = pinned.concat(source.slice(start, start + capacity));
        rows.forEach((render, index) => render(visible[index]));
        const turnPage = delta => { invalidate(); pageIndex += delta; refresh(); };
        previous(pageIndex > 0 ? t("Previous", "上一頁") : "", () => turnPage(-1));
        next(pageIndex + 1 < pages ? t("Next", "下一頁") : "", () => turnPage(1));
        if (actions) {
            toolbar(query ? t("Clear Search", "清除搜尋") : t("Search Actions…", "搜尋動作…"), searchActions);
            enableAll(t("Enable All", "全部開啟"), () => { controller.enableAllActions(); refresh(); }, accent);
            const count = source.filter((item) => item.enabled).length;
            const summary = query ? (source.length ? t(`${source.length} matches`, `找到 ${source.length} 項`) : t("No matching actions", "沒有符合的動作"))
                : t(`${count} of ${source.length} enabled`, `已啟用 ${count} / ${source.length} 項`);
            status.set(pages > 1 ? `${pageIndex + 1}/${pages} · ${summary}` : summary);
        } else {
            enableAll("");
            toolbar(section ? t("← General", "← 返回") : "", () => openSection(""));
        }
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
            for (let column = 0; column < columns; column++) {
                if (column) window.rectangle().fill("#808A9D66").frame({ w: 1, h: lines * (rowHeight + gap) - gap });
                window.vstack(() => {
                    for (let i = 0; i < lines; i++) {
                        // Fixed headers reserve one row for a separator above the list.
                        if (columns === 1 && i === 2) {
                            window.zstack(() => {
                                divider(listRule);
                                buildRow(rows.length);
                            }).frame({ w: "fill", h: rowHeight });
                        } else buildRow(rows.length);
                    }
                }).spacing(gap).frame({ w: "fill" });
            }
        }).spacing(12).frame({ w: "fill" });
        divider();
        window.hstack(() => {
            window.text(status).font(controlFont).frame({ w: "fill" });
            previous = button();
            next = button();
            enableAll = button();
            reset = button();
        }).spacing(8).frame({ w: "fill" });
    }).spacing(9).padding(14);

    refresh(navigation.message);
    return { layoutKey: layout.key, refresh, resetTransient: () => openTab("actions") };
}

module.exports = { createPreferencesView, preferencesLayout };
