const test = require("node:test");
const assert = require("node:assert/strict");
const { createPreferencesView, preferencesLayout } = require("../PopMenu.spoon2/prefs.js");
const spoonPath = require.resolve("../PopMenu.spoon2/init.js");

// HSUIWindow is a single builder: modifiers apply to the current element, not a saved view.
function preferences(t, settings = {}, screen = { x: 0, y: 25, w: 1280, h: 800 }, controller) {
    const previous = { hs: globalThis.hs, HSColor: globalThis.HSColor, HSFont: globalThis.HSFont, HSImage: globalThis.HSImage, HSSize: globalThis.HSSize };
    const cached = require.cache[spoonPath];
    delete require.cache[spoonPath];
    const signal = (value) => ({ value, set(next) { this.value = next; } });
    const ui = { created: 0, shown: 0, hidden: 0, destroyed: 0, settings };
    const elements = [];
    let current, parent;
    function add(kind, label = "") {
        current = { kind, label: typeof label === "string" ? signal(label) : label, parent };
        elements.push(current);
        return window;
    }
    function stack(kind, content) {
        add(kind);
        parent = current;
        content(window);
        current = parent;
        parent = current.parent;
        return window;
    }
    let window = {
        titled() { return this; }, windowTitle() { return this; }, closable() { return this; },
        miniaturizable() { return this; }, allowResize() { return this; }, allowKeyboardFocus() { return this; },
        level() { return this; }, onHide(fn) { this.didHide = fn; return this; },
        vstack(fn) { return stack("vertical", fn); }, hstack(fn) { return stack("horizontal", fn); },
        button(label) { return add("button", label); }, text(label) { return add("text", label); },
        rectangle() { return add("rectangle"); }, spacer() { return add("spacer"); },
        onClick(fn) { current.press = fn; return this; }, frame(size) { current.size = size; return this; },
        fill(color) { current.fill = color; return this; }, cornerRadius(radius) { current.radius = radius; return this; },
        spacing(n) { current.gap = n; return this; }, padding(n) { current.padding = n; return this; },
        image(icon) { return add("image", icon); }, resizable() { return this; }, aspectRatio() { return this; },
        zstack(fn) { return stack("layer", fn); },
        font(size) { current.font = size; return this; }, foregroundColor() { return this; }, opacity() { return this; },
        getFrame() { return ui.frame; }, show() { ui.shown++; return this; }, hide() { ui.hidden++; this.didHide?.(); },
        onDestroy(fn) { this.didDestroy = fn; return this; },
        destroy() { ui.destroyed++; this.didDestroy?.(); },
    };
    globalThis.HSColor = { hex: signal };
    globalThis.HSFont = { system: (size) => size };
    globalThis.HSSize = class { constructor(w, h) { this.w = w; this.h = h; } };
    function image(name) {
        return { value: name, set(other) { this.value = other.value; } };
    }
    globalThis.HSImage = { fromSymbol: image, fromAppBundle: image };
    globalThis.hs = {
        userdefaults: { get: () => structuredClone(ui.settings), set: (_, value) => { ui.settings = structuredClone(value); } },
        screen: { main: () => ({ frame: screen }) },
        mouse: { absolutePosition: () => ({ x: 50, y: 50 }), getCurrentScreen: () => null },
        timer: { doAfter() { return { stop() {} }; } },
        canvas: { create: () => ({
            imageFromCanvas: () => image(""), level() {}, behaviorList() {}, clickActivating() {}, appendElements() {}, mouseCallback() {},
            replaceElements(items) { ui.paint = items; }, setFrame() {}, show() { ui.preview = true; }, hide() {}, destroy() {},
        }) },
        application: { frontmost: () => null, matchingBundleID: () => null, runningApplications: () => [
            { name: "Allowed", bundleID: "com.example.allowed", kind: "standard" },
            { name: "Excluded", bundleID: "com.example.excluded", kind: "standard" },
        ] },
        chooser: { create() {
            ui.chooser = { setChoices(choices) { this.choices = choices; return this; }, show() { this.shown = true; } };
            return ui.chooser;
        } },
        ui: {
            window(frame) {
                elements.length = 0;
                ui.created++;
                ui.frame = frame;
                window = { ...window, didHide: null, didDestroy: null };
                ui.window = window;
                return window;
            }, string: signal,
            webview() { assert.fail("WebView must not be used"); },
            dialog(title) { ui.dialog = title; return { buttons() { return this; }, onButton(fn) { ui.confirm = fn; return this; }, show() {} }; },
            textPrompt(title) { ui.prompt = title; return { defaultText(value) { ui.prefill = value; return this; }, buttons() { return this; },
                onButton(fn) { ui.submit = fn; return this; }, show() {} }; },
        },
        notify: { show() {} },
    };
    const spoon = require(spoonPath);
    t.after(() => {
        spoon.stop();
        if (cached) require.cache[spoonPath] = cached;
        else delete require.cache[spoonPath];
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    });
    ui.children = (parent) => elements.filter((node) => node.parent === parent);
    ui.nodes = (kind) => elements.filter((node) => node.kind === kind && node.label.value);
    ui.texts = () => ui.nodes("text").map((n) => n.label.value);
    ui.dividers = () => elements.filter(n => n.kind === "rectangle" && n.size?.w === "fill" && n.size.h === 1
        && (n.fill.value ?? n.fill) !== "clear");
    ui.buttons = (name) => ui.nodes("button").filter((n) => n.label.value === name);
    ui.click = (name, index = 0) => {
        const button = ui.buttons(name)[index];
        assert.ok(button, `Missing button: ${name} [${index}]`);
        button.press();
    };
    ui.window = window;
    ui.spoon = spoon;
    if (controller) {
        ui.frame = { w: 660, h: 780 };
        createPreferencesView(window, controller);
    } else {
        spoon.init();
        spoon.openPreferencesWindow();
    }
    return ui;
}

test("preferences: one page also fits a registry with 20 actions, with no Smart suffix", (t) => {
    const actionDefs = Array.from({ length: 20 }, (_, i) => ({ id: String(i), label: `Action ${i + 1}`, smart: i < 3 }));
    const settings = { language: "en", uiFontSize: 14, actionOrder: actionDefs.map((a) => a.id), actionEnabled: {} };
    const ui = preferences(t, {}, undefined, { getPreferencesSnapshot: () => ({ settings, actionDefs }),
        setActionEnabled(id, enabled) { settings.actionEnabled[id] = enabled; } });
    assert.deepEqual(ui.texts().filter((s) => /^Action /.test(s)), actionDefs.map((a) => a.label));
    assert.equal(ui.buttons("Off").length, 20);
    assert.equal(ui.buttons("↑").length, 19);
    assert.equal(ui.buttons("↓").length, 19);
    assert.equal(ui.buttons("Next").length + ui.buttons("Previous").length, 0);
    assert.ok(!ui.texts().includes("Actions"));
    ui.click("Off");
    assert.equal(settings.actionEnabled["0"], false);
    assert.equal(ui.buttons("On").length, 20);
});

for (const h of [800, 568]) {
    test(`preferences: all production rows have nonzero space at ${h}pt usable height`, (t) => {
        const ui = preferences(t, { language: "zh-Hant", uiFontSize: 18 }, { x: -1280, y: 25, w: 1280, h });
        assert.equal(ui.buttons("開啟").length, 20);
        assert.equal(ui.buttons("↑").length, 19);
        assert.equal(ui.buttons("↓").length, 20);
        assert.ok(ui.texts().includes("開啟連結") && ui.texts().includes("macOS 捷徑"));
        assert.ok(!ui.texts().some((s) => /情境自動|^動作$|^已(開啟|關閉)$/.test(s)));
        assert.ok(ui.frame.y >= 25 && ui.frame.y + ui.frame.h <= h + 25);
        assert.ok(ui.frame.x >= -1280 && ui.frame.x + ui.frame.w <= 0);
        const columns = new Map();
        for (const button of ui.buttons("開啟")) {
            let row = button.parent;
            while (row && row.size?.w !== "fill") row = row.parent;
            assert.ok(row.size?.h >= 24, `Collapsed row: ${row.size?.h}`);
            const column = row.parent;
            columns.set(column, (columns.get(column) || 0) + row.size.h + (column.gap || 0));
        }
        for (const height of columns.values()) assert.ok(height + 90 <= ui.frame.h, `Rows need ${height}pt before toolbar and title`);
        ui.click("↓", 9);
        assert.deepEqual(ui.settings.actionOrder.slice(9, 11), ["easydict", "bob"]);
        assert.ok(ui.texts().indexOf("Easydict 翻譯") < ui.texts().indexOf("Bob 翻譯"));
        ui.click("↑", 9);
        assert.deepEqual(ui.settings.actionOrder.slice(9, 11), ["bob", "easydict"]);
    });
}

test("preferences: search keeps matching rows and does not move hidden actions", (t) => {
    const ui = preferences(t, { actionOrder: ["paste", "copy", "cut"] });
    ui.click("Search Actions…");
    ui.submit(0, "  貼上  ");
    assert.ok(ui.texts().includes("Paste") && ui.texts().includes("Paste as Plain Text"));
    assert.ok(!ui.texts().includes("Cut"));
    assert.equal(ui.nodes("image").length, 2);
    assert.equal(ui.buttons("↓").length + ui.buttons("↑").length, 0);
    ui.click("Off");
    assert.equal(ui.settings.actionEnabled.paste, false);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["paste", "copy", "cut"]);
    ui.click("Clear Search");
    assert.equal(ui.buttons("↓").length, 20);
    ui.click("Search Actions…");
    ui.submit(0, "zz-not-found");
    assert.ok(ui.texts().some((text) => /no matching actions/i.test(text)));
    assert.equal(ui.nodes("image").length, 0);
    ui.click("Clear Search");
    assert.ok(ui.texts().includes("Cut"));
});

test("preferences: eight sections return to General, with plain numeric text and distinct buttons", (t) => {
    const ui = preferences(t);
    ui.click("Appearance & General");
    assert.ok(!ui.texts().includes("General"));
    assert.equal(ui.buttons("Search Actions…").length + ui.buttons("Enable All").length, 0);
    const sections = ["Window & Language", "Floating Badge", "Trigger & Behavior", "macOS Shortcuts", "Excluded Apps", "Backup & Updates", "Custom Searches", "Pinned Actions"];
    for (const [i, title] of sections.entries()) {
        assert.equal(ui.buttons("Configure…").length, 8);
        ui.click("Configure…", i);
        assert.ok(ui.texts().includes(title));
        assert.equal(ui.buttons("Configure…").length, 0);
        if (i === 0) {
            assert.equal(ui.buttons("14 pt").length, 0);
            ui.click("+");
            assert.ok(ui.texts().includes("15 pt"));
            ui.click("−");
            assert.equal(ui.settings.uiFontSize, 14);
        }
        ui.click("← General");
        assert.ok(sections.every((name) => ui.texts().includes(name)));
        assert.equal(ui.buttons("← General").length, 0);
    }
    for (const button of ui.buttons("Configure…")) assert.notEqual(surface(ui, button), "clear");
});

test("preferences chooser uses Hammerspoon 2 properties and omits already excluded apps", (t) => {
    const ui = preferences(t, { autoBadgeExcludedApps: ["com.example.excluded"] });
    ui.click("Appearance & General");
    ui.click("Configure…", 4);
    ui.click("Choose");
    assert.equal(ui.chooser.searchSubText, true);
    assert.equal(ui.chooser.placeholder, "Search running apps");
    assert.equal(ui.chooser.shown, true);
    assert.equal(ui.chooser.choices[0].image?.value, "com.example.allowed");
    assert.deepEqual(ui.chooser.choices.map(({ bundleID }) => bundleID), ["com.example.allowed"]);
    ui.chooser.onSelect(ui.chooser.choices[0]);
    assert.deepEqual(ui.settings.autoBadgeExcludedApps, ["com.example.excluded", "com.example.allowed"]);
});

test("preferences: exclusions separate the two actions from a live count and empty state", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    const baseline = ui.dividers().length;
    ui.click("設定…", 4);
    assert.equal(ui.dividers().length, baseline + 1, "missing divider above the exclusion list");
    assert.ok(ui.texts().includes("已排除的 App（0）"));
    assert.ok(ui.texts().includes("尚未排除任何 App"));
    assert.equal(ui.buttons("移除").length, 0);
    ui.click("加入");
    ui.submit(0, "com.example.first");
    assert.ok(ui.texts().includes("已排除的 App（1）"));
    assert.ok(!ui.texts().includes("尚未排除任何 App"));
    assert.ok(ui.texts().indexOf("已排除的 App（1）") < ui.texts().indexOf("com.example.first"));
    ui.click("移除");
    assert.ok(ui.texts().includes("尚未排除任何 App"));
    ui.click("← 返回");
    assert.equal(ui.dividers().length, baseline);
    assert.ok(!ui.texts().some(s => s.includes("已排除的 App") || s.includes("尚未排除")));
});

test("preferences: only app IDs page; controls stay put and removing the last item clamps the page", (t) => {
    const ids = Array.from({ length: 17 }, (_, i) => `com.example.item${i}`);
    const ui = preferences(t, { autoBadgeExcludedApps: ids, uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    ui.click("Appearance & General");
    ui.click("Configure…", 4);
    const choose = ui.buttons("Choose")[0], add = ui.buttons("Add")[0];
    const visible = () => ui.texts().filter(s => s.startsWith("com.example."));
    const first = visible();
    assert.ok(first.length > 0 && first.length < ids.length);
    ui.click("Next");
    assert.ok(ui.buttons("Choose")[0] === choose && ui.buttons("Add")[0] === add, "paging displaced actions");
    assert.ok(ui.texts().includes("Excluded Apps (17)"));
    assert.deepEqual(visible(), ids.slice(first.length, 2 * first.length));
    ui.click("Previous");
    assert.deepEqual(visible(), first);
    const seen = [...first];
    while (ui.buttons("Next").length && seen.length < ids.length) {
        ui.click("Next");
        const page = visible();
        assert.ok(page.length > 0);
        seen.push(...page);
    }
    assert.deepEqual(seen, ids);
    const lastPage = visible();
    for (const id of lastPage) {
        assert.equal(visible()[0], id);
        ui.click("Remove");
    }
    const remaining = ids.slice(0, -lastPage.length);
    assert.deepEqual(ui.settings.autoBadgeExcludedApps, remaining);
    assert.deepEqual(visible(), remaining.slice(-first.length));
    assert.ok(ui.texts().includes(`Excluded Apps (${remaining.length})`));
    assert.equal(ui.buttons("Next").length, 0);
    ui.click("Choose");
    ui.chooser.onSelect(ui.chooser.choices[0]);
    ui.click("Next");
    assert.deepEqual(visible(), ["com.example.allowed"]);
});

test("preferences: reuses the native window, resets navigation, persists order and destroys on stop", (t) => {
    const ui = preferences(t, { actionOrder: ["copy", "paste", "cut"], actionEnabled: { copy: false } });
    ui.click("↓");
    assert.equal(ui.settings.actionOrder[0], "paste");
    ui.click("Enable All");
    assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
    ui.click("Appearance & General");
    ui.click("Configure…");
    ui.click("繁體中文");
    assert.equal(ui.settings.language, "zh-Hant");
    assert.equal(ui.buttons("繁體中文").length, 1);
    ui.click("← 返回");
    assert.equal(ui.buttons("設定…").length, 8);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, 1);
    assert.equal(ui.shown, 2);
    assert.equal(ui.hidden, 1);
    assert.equal(ui.destroyed, 0);
    assert.ok(ui.texts().indexOf("貼上") < ui.texts().indexOf("複製"));
    assert.equal(ui.buttons("關閉").length, 20);
    ui.spoon.stop();
    assert.equal(ui.destroyed, 1);
});


test("preferences: automatic density uses available height before splitting, compact keeps text legible", () => {
    const at = (h, uiDensity, uiFontSize = 14) => preferencesLayout({ x: 0, y: 25, w: 1280, h }, 19, { uiDensity, uiFontSize });
    const standard = at(988, "standard");
    const compact = at(988, "compact");
    assert.ok(standard.frame.h - compact.frame.h >= 130);
    assert.equal(at(700, "auto").columns, 1);
    assert.equal(at(568, "auto").columns, 2);
    assert.ok(at(988, "compact", 18).rowHeight >= 24);
    for (const density of ["auto", "standard", "compact"]) {
        for (const h of [568, 600, 700, 800, 988]) {
            const r = at(h, density, 18);
            assert.ok(r.frame.h <= h && r.lines * r.columns >= 19 && r.rowHeight >= 24);
        }
    }
});

function surface(ui, button) {
    const controls = button.parent;
    const body = ui.children(controls.parent)[1];
    return ui.children(body)[ui.children(controls).indexOf(button)].fill.value;
}

test("preferences: main tabs switch both ways and highlight only the selected tab", (t) => {
    const ui = preferences(t);
    const actions = ui.buttons("Actions & Order")[0];
    const general = ui.buttons("Appearance & General")[0];
    const active = surface(ui, actions);
    assert.notEqual(active, surface(ui, general));
    general.press();
    assert.equal(surface(ui, general), active);
    assert.notEqual(surface(ui, actions), active);
    ui.click("Configure…");
    actions.press();
    assert.equal(surface(ui, actions), active);
    assert.equal(ui.buttons("On").length, 20);
    assert.equal(ui.buttons("← General").length, 0);
});

test("preferences: compact mode and font change resize immediately without losing navigation", (t) => {
    const ui = preferences(t, { uiDensity: "invalid" }, { x: 0, y: 25, w: 1440, h: 988 });
    const first = ui.frame;
    ui.click("Appearance & General");
    ui.click("Configure…");
    ui.click("+");
    assert.equal(ui.settings.uiDensity, "auto");
    const font = () => ui.nodes("text").find(n => n.label.value === "Interface Language")?.font;
    assert.equal(font(), 15);
    ui.click("Compact");
    assert.equal(ui.settings.uiDensity, "compact");
    assert.ok(ui.frame.h < first.h);
    assert.equal(ui.frame.x, first.x);
    assert.equal(ui.frame.y, first.y);
    assert.equal(font(), 15);
    const created = ui.created;
    ui.click("Compact");
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, created);
    assert.equal(ui.buttons("On").length, 20);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.equal(ui.settings.uiDensity, "auto");
    assert.equal(ui.frame.h, first.h);
    assert.equal(ui.nodes("text").find(n => n.label.value === "Copy").font, 14);
});

test("preferences: grouped controls select explicit states; icons move with the action", (t) => {
    const ui = preferences(t, { language: "zh-Hant", actionOrder: ["copy", "cut"] });
    assert.equal(ui.buttons("動作與排序").length, 1);
    const icons = () => ui.nodes("image").map(n => n.label.value);
    assert.deepEqual(icons().slice(0, 2), ["doc.on.doc", "scissors"]);
    const active = () => surface(ui, ui.buttons("開啟")[0]);
    const selected = active();
    assert.notEqual(selected, surface(ui, ui.buttons("關閉")[0]));
    ui.click("關閉");
    ui.click("關閉");
    assert.equal(ui.settings.actionEnabled.copy, false);
    assert.equal(surface(ui, ui.buttons("關閉")[0]), selected);
    ui.click("↓");
    assert.deepEqual(icons().slice(0, 2), ["scissors", "doc.on.doc"]);
    ui.click("開啟", 1);
    assert.equal(ui.settings.actionEnabled.copy, true);
    ui.click("外觀與一般設定");
    ui.click("設定…");
    for (const name of ["自動", "標準", "緊湊"]) assert.equal(ui.buttons(name).length, 1);
});

test("preferences: three-way choices share one rounded frame, equal segments and two square joints", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    for (const [section, labels] of [
        [1, ["✓ 海洋藍", "琥珀金", "曜石黑"]], [1, ["≡ 選單", "✦ 星芒", "ϟ 閃電"]],
        [0, ["自動", "標準", "緊湊"]], [2, ["自動", "OpenCC", "macOS"]],
    ]) {
        ui.click("設定…", section);
        const buttons = labels.map(label => ui.buttons(label)[0]);
        const controls = buttons[0].parent;
        assert.ok(buttons.every(b => b.parent === controls), `split group: ${labels.join(" | ")}`);
        assert.equal(controls.gap, 0);
        const width = buttons[0].size.w;
        assert.ok(width >= 96 && buttons.every(b => b.size.w === width && b.radius === 0));
        const [rim, body, joins] = ui.children(controls.parent);
        assert.equal(rim.size.w, width * 3);
        assert.ok(rim.radius > 0 && rim.fill.value !== "clear");
        assert.equal(body.gap, 0);
        const rules = ui.children(joins).filter(part => part.size.w === 1 && part.fill.value !== "clear");
        assert.equal(rules.length, 2);
        assert.ok(rules.every(rule => rule.size.h === rim.size.h - 2));
        ui.click("← 返回");
        assert.equal(rim.fill.value, "clear");
        assert.ok(rules.every(rule => rule.fill.value === "clear"));
    }
});

test("preferences: localized appearance choices immediately preview the real badge", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    ui.click("設定…", 1);
    const choose = (name) => {
        const option = ui.nodes("button").find(n => n.label.value.includes(name));
        assert.ok(option, `missing ${name}`);
        option.press();
    };
    choose("琥珀金");
    assert.equal(ui.settings.badgeTheme, "amber");
    assert.equal(ui.preview, true);
    const amber = ui.paint[1].fillGradientColors;
    choose("閃電");
    assert.equal(ui.settings.badgeIcon, "bolt");
    assert.equal(ui.paint[2].coordinates.length, 6);
    choose("星芒");
    assert.equal(ui.paint[2].coordinates.length, 8);
    choose("選單");
    assert.equal(ui.paint[2].type, "rectangle");
    choose("海洋藍");
    assert.notDeepEqual(ui.paint[1].fillGradientColors, amber);
    choose("曜石黑");
    assert.equal(ui.settings.badgeTheme, "noir");
});


test("preferences: hidden three-way choices leave room for 12pt English labels and timing values", (t) => {
    const ui = preferences(t, { uiFontSize: 12, hoverOpenDelay: 0.3, badgeAutoHideSeconds: 10 });
    ui.click("Appearance & General");
    const labelSpace = label => {
        const text = ui.nodes("text").find(n => n.label.value === label);
        let row = text.parent;
        while (row.size?.w !== "fill") row = row.parent;
        const items = ui.children(row);
        const groups = items.at(-1);
        const controls = ui.children(groups).reduce((total, group) => total + group.size.w, groups.gap);
        const fixed = items.slice(0, -1).reduce((total, item) => total + (item.size?.w || 0), 0);
        return ui.frame.w - 28 - fixed - controls - row.gap * (items.length - 1);
    };
    // AppKit system font widths. A timing value must not take space twice alongside an empty group.
    ui.click("Configure…", 1);
    assert.ok(labelSpace("Preview Floating Badge") >= 133);
    ui.click("← General");
    ui.click("Configure…", 4);
    assert.ok(labelSpace("Choose Running App…") >= 129);
    ui.click("← General");
    ui.click("Configure…", 2);
    for (const [label, value, width] of [["Hover Open Delay", "300 ms", 103], ["Auto-Hide Timeout", "10.0 s", 108]]) {
        const number = ui.nodes("text").find(n => n.label.value === value);
        assert.ok(labelSpace(label) >= width);
        assert.ok(number.size?.w >= 44, `missing space for ${value} inside the control column`);
    }
});

test("preferences: segmented controls leave enough room for native button padding on small screens", (t) => {
    const ui = preferences(t, { uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    const fits = (name, labelWidth) => {
        const button = ui.buttons(name)[0];
        assert.ok(button, name);
        // Hammerspoon adds 12pt on each side when laying out a native button.
        assert.ok(button.size.w === undefined || button.size.w >= labelWidth + 24, name);
    };
    for (const key of ["↑", "↓"]) fits(key, 15);
    fits("Search Actions…", 132);
    fits("Actions & Order", 124);
    fits("Appearance & General", 172);
    const down = ui.buttons("↓")[0];
    const on = ui.buttons("On")[0];
    assert.equal(down.parent.gap, 0);
    assert.equal(on.parent.gap, 0);
    assert.notEqual(on.parent, down.parent);
    const groups = down.parent.parent.parent;
    assert.equal(groups, on.parent.parent.parent);
    assert.ok(groups.gap >= 12 && groups.gap <= 16);
    ui.click("Appearance & General");
    fits("Configure…", 92);
    assert.equal(ui.nodes("image").length, 8);
    ui.click("Configure…");
    fits("Standard", 72);
    fits("繁體中文", 68);
});

test("preferences: narrow displays still split before rows collapse", () => {
    const screen = { x: 0, y: 0, w: 880, h: 568 };
    const layout = preferencesLayout(screen, 19, { uiFontSize: 18 });
    assert.equal(layout.columns, 2);
    assert.ok(layout.rowHeight >= 24 && layout.frame.h <= screen.h);
    assert.ok(layout.frame.w <= screen.w);
    assert.ok(preferencesLayout({ ...screen, h: 300 }, 19).rowHeight >= 24);
});

const finishCommand = () => new Promise((resolve) => setImmediate(resolve));
function mockFileDialog() {
    let finish;
    hs.task = { create(path, args, callback, input, stream) {
        finish = (result) => { stream("stdout", result); callback(0); };
        return { start() {} };
    } };
    return (result) => finish(result);
}

test("preferences: cancellation and invalid JSON preserve settings, valid import keeps the General page", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    ui.click("Configure…", 5);
    for (const name of ["Export", "Import"]) {
        ui.click(name);
        finish("");
        await finishCommand();
        assert.deepEqual(ui.settings, saved);
        assert.ok(ui.texts().includes("Canceled"));
    }
    for (const raw of ["{bad", "{}", '{"uiDensity":"compact","uiFontSize":18}']) {
        hs.osascript = { javascript: async () => ({ success: true, result: raw }) };
        ui.click("Import");
        finish("/example/layout.json");
        await finishCommand();
        if (raw.length < 10) assert.deepEqual(ui.settings, saved);
    }
    assert.equal(ui.settings.uiDensity, "compact");
    assert.equal(ui.settings.uiFontSize, 18);
    assert.equal(ui.settings.actionOrder.length, 21);
    assert.equal(ui.buttons("Import").length, 1);
    assert.ok(ui.texts().includes("layout.json"));
});

test("backup: invalid custom definitions preserve current settings", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    ui.click("Configure…", 5);
    const item = { id: "custom:1", name: "Example", urlTemplate: "https://example.org/{text}" };
    for (const fields of [{ menuMode: "bad" }, { customSearches: {} }, { customSearches: [item, item] }, { customSearches: [{ ...item, urlTemplate: "http://bad.org/{text}" }] },
        { customSearches: [{ ...item, urlTemplate: "https://example.org/a/../search?q={text}" }] },
        { customSearches: [{ ...item, name: "偏好設定…" }] }, { pinnedActionIds: "copy" }, { pinnedActionIds: [null] }]) {
        hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify({ uiFontSize: 12, ...fields }) }) };
        ui.click("Import");
        finish("/example/invalid.json");
        await finishCommand();
        assert.deepEqual(ui.settings, saved);
        assert.ok(ui.texts().some(text => text.includes(Object.keys(fields)[0])));
    }
});

test("preferences: delayed import must not reopen a hidden window", async (t) => {
    const ui = preferences(t, { uiFontSize: 16 });
    const finish = mockFileDialog();
    hs.osascript = { javascript: async () => ({ success: true, result: '{"uiDensity":"compact"}' }) };
    ui.click("Appearance & General");
    ui.click("Configure…", 5);
    ui.click("Import");
    ui.window.hide();
    finish("/example/layout.json");
    await finishCommand();
    assert.equal(ui.shown, 1);
    assert.deepEqual(ui.settings, { uiFontSize: 16 });
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.shown, 2);
    assert.equal(ui.buttons("On").length, 20);
});

test("preferences: scan results and status belong to the initiating section", async (t) => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    ui.click("Configure…", 3);
    ui.click("Scan");
    ui.click("← General");
    ui.click("Configure…", 1);
    finish("id1\x1fTest Shortcut");
    await finishCommand();
    assert.ok(!ui.texts().some((text) => text.includes("Found")));
    ui.click("← General");
    ui.click("Configure…", 3);
    ui.click("Scan");
    finish("id1\x1fTest Shortcut");
    await finishCommand();
    ui.click("Off");
    choose(ui, "Copy");
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "id1", name: "Test Shortcut" }]);
    ui.click("Copy");
    choose(ui, "Off");
    assert.deepEqual(ui.settings.enabledShortcuts, []);
});

test("shortcuts: a late scan never rewrites names after a new scan or hiding", async (t) => {
    const ui = preferences(t, { enabledShortcuts: [{ id: "a", name: "Old", output: "preview" }, { id: "b", name: "Lost" }] });
    general(ui, 3);
    const stale = mockFileDialog();
    ui.click("Scan");
    const current = mockFileDialog();
    ui.click("Scan");
    current("c\x1fOther\x1ea\x1fNew");
    await finishCommand();
    stale("a\x1fStale");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "a", name: "New", output: "preview" }, { id: "b", name: "Lost" }]);
    assert.ok(ui.texts().includes("Lost · Not found"));
    assert.ok(ui.texts().indexOf("New") < ui.texts().indexOf("Other"));
    ui.click("Copy");
    choose(ui, "Off");
    ui.click("Scan");
    ui.window.hide();
    current("a\x1fHidden");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "a", name: "New", output: "preview" }]);
});

test("shortcuts: existing modes work before scanning; canceled and retired choices cannot save", async (t) => {
    const enabledShortcuts = Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, name: `Item ${i}` }));
    const ui = preferences(t, { enabledShortcuts });
    general(ui, 3);
    assert.ok(ui.texts().includes("Item 0"));
    ui.click("Copy");
    assert.ok(ui.chooser.choices.some(choice => choice.text === "✓ Copy"));
    ui.chooser.onSelect(null);
    ui.click("Copy");
    const previous = ui.chooser;
    ui.click("Next");
    previous.onSelect(previous.choices.find(c => c.text === "Preview"));
    ui.click("Copy");
    ui.window.hide();
    choose(ui, "Ignore");
    assert.deepEqual(ui.settings.enabledShortcuts, enabledShortcuts);
    ui.spoon.openPreferencesWindow();
    general(ui, 3);
    ui.click("Copy");
    choose(ui, "Ignore");
    assert.equal(ui.settings.enabledShortcuts[0].output, "ignore");
    hs.task = { create() { throw new Error("denied"); } };
    ui.click("Scan");
    await finishCommand();
    assert.ok(ui.texts().some(s => s.includes("Automation")));
    assert.ok(!ui.texts().some(s => s.includes("Not found")));
    assert.equal(ui.buttons("Ignore").length, 1);
});

test("backup: invalid shortcut output rejects the whole import", async (t) => {
    const ui = preferences(t, { language: "en" });
    general(ui, 5);
    const finish = mockFileDialog();
    const raw = JSON.stringify({ language: "zh-Hant", enabledShortcuts: [{ id: "a", name: "A", output: "replace" }] });
    hs.osascript = { javascript: async () => ({ success: true, result: raw }) };
    ui.click("Import");
    finish("/example/invalid.json");
    await finishCommand();
    assert.deepEqual(ui.settings, { language: "en" });
    assert.ok(ui.texts().some(s => s.includes("enabledShortcuts[0].output")));
});

test("preferences: report converter availability and version, and honor timing boundaries", (t) => {
    const ui = preferences(t, { hoverOpenDelay: 0.02, badgeAutoHideSeconds: 10 });
    ui.click("Appearance & General");
    ui.click("Configure…", 2);
    assert.ok(ui.texts().some(s => s.includes("OpenCC") && s.includes("macOS")));
    ui.click("−");
    ui.click("+", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.02);
    assert.equal(ui.settings.badgeAutoHideSeconds, 10);
    ui.click("+");
    ui.click("−", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.03);
    assert.equal(ui.settings.badgeAutoHideSeconds, 9.5);
    ui.click("← General");
    ui.click("Configure…", 5);
    assert.ok(ui.texts().some(s => s.includes(require("../PopMenu.spoon2/spoon.json").version)));
});

test("preferences: a retired dialog cannot alter a reopened window", (t) => {
    const ui = preferences(t, { language: "en", uiFontSize: 16 });
    ui.click("Reset Defaults");
    const confirm = ui.confirm;
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    confirm(0);
    assert.equal(ui.settings.uiFontSize, 16);
    ui.click("Search Actions…");
    const submit = ui.submit;
    ui.click("Appearance & General");
    ui.click("Actions & Order");
    submit(0, "copy");
    assert.equal(ui.buttons("On").length, 20);
});

test("preferences: small screens switch between two action columns and full-width settings", (t) => {
    const ui = preferences(t, { uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    for (let i = 0; i < 2; i++) {
        ui.click("Appearance & General");
        ui.click("Configure…");
        ui.click(i ? "Standard" : "Compact");
        assert.equal(ui.buttons("← General").length, 1);
        ui.click("Actions & Order");
        assert.equal(ui.buttons("On").length, 20);
        assert.equal(ui.buttons("↑").length, 19);
        assert.ok(ui.frame.w <= 900 && ui.frame.h <= 568);
    }
});


test("preferences: tabs, switches and arrows have a continuous rounded frame with a square joint", (t) => {
    const ui = preferences(t);
    for (const button of [ui.buttons("Actions & Order")[0], ...ui.buttons("On"), ...ui.buttons("↓").slice(1)]) {
        const controls = button.parent;
        assert.equal(controls.gap, 0, button.label.value);
        const [left, right] = ui.children(controls);
        assert.equal(left.kind, "button");
        assert.equal(right.kind, "button");
        assert.equal(left.fill, "clear");
        assert.equal(right.fill, "clear");
        assert.equal(left.radius, 0);
        assert.equal(right.radius, 0);
        const group = controls.parent;
        assert.equal(group.kind, "layer");
        const [frame, body, join] = ui.children(group);
        assert.ok(frame.radius > 0 && frame.fill.value !== "clear");
        assert.equal(frame.size.w, left.size.w + right.size.w);
        assert.equal(frame.size.h, left.size.h);
        const sides = ui.children(body);
        const [start, divider, end] = ui.children(join);
        assert.equal(body.gap, 0);
        assert.equal(join.gap, 0);
        assert.equal(start.fill.value, sides[0].fill.value);
        assert.equal(end.fill.value, sides[1].fill.value);
        assert.ok(start.size.w >= sides[0].radius && end.size.w >= sides[1].radius);
        assert.equal(divider.size.w, 1);
        assert.equal(divider.size.h, frame.size.h - 2);
        assert.notEqual(divider.fill.value, "clear");
    }
});


test("preferences: single arrows, search and General never leave an empty half or border", (t) => {
    const ui = preferences(t);
    const down = ui.buttons("↓")[0];
    const middle = ui.buttons("↓")[1];
    const assertNoJoint = (button) => {
        const [frame, , join] = ui.children(button.parent.parent);
        assert.equal(frame.fill.value, "clear", button.label.value);
        for (const part of ui.children(join)) assert.equal(part.fill.value, "clear");
    };
    assertNoJoint(down);
    assert.notEqual(surface(ui, down), "clear");
    ui.click("Next");
    const up = ui.buttons("↑")[0];
    assertNoJoint(up);
    assert.notEqual(surface(ui, up), "clear");
    ui.click("Previous");
    ui.click("Search Actions…");
    ui.submit(0, "Paste");
    assertNoJoint(middle);
    assert.equal(surface(ui, middle), "clear");
    ui.click("Clear Search");
    const pair = ui.buttons("On")[0];
    const [frame, , join] = ui.children(pair.parent.parent);
    const [left, , right] = ui.children(join);
    assert.notEqual(frame.fill.value, "clear");
    ui.click("Off");
    assert.equal(left.fill.value, surface(ui, pair));
    assert.equal(right.fill.value, surface(ui, ui.buttons("Off")[0]));
    ui.click("Appearance & General");
    for (const button of ui.buttons("Configure…")) assertNoJoint(button);
    ui.click("Actions & Order");
    assert.notEqual(frame.fill.value, "clear");
});

test("preferences: switches use 64pt halves at 14pt without shrinking General or rebuilding", (t) => {
    const ui = preferences(t);
    for (const button of [...ui.buttons("On"), ...ui.buttons("Off")]) assert.equal(button.size.w, 64);
    assert.equal(ui.buttons("↓")[0].size.w, 40);
    ui.click("Appearance & General");
    assert.equal(ui.buttons("Configure…")[0].size.w, 96);
    ui.click("Configure…");
    assert.equal(ui.buttons("Standard")[0].size.w, 96);
    ui.click("Actions & Order");
    assert.equal(ui.created, 1);
    assert.equal(ui.buttons("On").length, 20);
});

test("preferences: all eight General buttons share a fixed trailing column independent of label length", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    const buttons = ui.buttons("設定…");
    assert.equal(buttons.length, 8);
    for (const button of buttons) {
        const pair = button.parent.parent;
        const column = pair.parent.parent;
        assert.deepEqual(column.size, pair.parent.size, "the outer layer must not share elastic space with the row spacer");
        assert.equal(pair.size.w, 2 * button.size.w);
        const groupWidth = ui.children(pair.parent).reduce((sum, n) => sum + n.size.w, 0);
        assert.equal(column.size.w, groupWidth);
        const [leading, switches] = ui.children(ui.children(column).at(-2));
        assert.equal(leading.size.w + switches.size.w, column.size.w);
        assert.equal(switches.size.w, 128);
    }
});

test("preferences: full segment backgrounds invoke the active callback once and clear on search", (t) => {
    const ui = preferences(t, { actionOrder: ["copy", "paste", "cut"] });
    // Walk topmost-first, just as a pointer does (not an AXPress on the label).
    const hit = (name, index = 0, inset = 2) => {
        const button = ui.buttons(name)[index];
        const controls = button.parent;
        const side = ui.children(controls).indexOf(button);
        const pair = controls.parent;
        const shared = pair.parent.kind === "layer" ? pair.parent : pair.parent.parent?.kind === "layer" ? pair.parent.parent : null;
        const group = shared || pair;
        const strip = ui.children(group).at(-1);
        assert.equal(strip.kind, "horizontal", `Missing pointer layer for ${name}`);
        assert.equal(strip.gap, 0);
        const cells = ui.children(strip);
        const width = cells.reduce((n,cell) => n + cell.size.w, 0);
        assert.equal(width, shared ? ui.children(shared)[0].size.w : pair.size.w);
        let x = width - (ui.children(controls).length - side) * button.size.w + inset;
        for (const cell of cells) {
            assert.equal(cell.kind, "rectangle");
            assert.equal(cell.size.h, button.size.h);
            if (x < cell.size.w) return cell.press;
            x -= cell.size.w;
        }
        assert.fail(`No target for ${name}`);
    };
    hit("Off")();
    assert.equal(ui.settings.actionEnabled.copy, false);
    hit("On", 0, 62)();
    assert.equal(ui.settings.actionEnabled.copy, true);
    const down = hit("↓");
    down();
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["paste", "copy", "cut"]);
    hit("Off")();
    assert.equal(ui.settings.actionEnabled.paste, false);
    hit("↑")();
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "paste", "cut"]);
    ui.click("Search Actions…");
    ui.submit(0, "paste");
    down();
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "paste", "cut"]);
    hit("Appearance & General")();
    assert.equal(ui.buttons("Configure…").length, 8);
    hit("Configure…", 7, 94)();
    assert.equal(ui.buttons("Pin").length, 1);
    ui.click("← General");
    hit("Configure…", 6, 94)();
    assert.equal(ui.buttons("Add").length, 1);
    ui.click("← General");
    hit("Configure…", 0, 94)();
    hit("繁體中文", 0, 2)();
    assert.equal(ui.settings.language, "zh-Hant");
    hit("English", 0, 94)();
    assert.equal(ui.settings.language, "en");
    ui.click("← General");
    hit("Configure…", 2)();
    assert.equal(ui.buttons("Full").length, 1);
    hit("Compact", 0, 94)();
    assert.equal(ui.settings.menuMode, "compact");
    hit("Full", 0, 2)();
    assert.equal(ui.settings.menuMode, "full");
    ui.click("← General");
    hit("Configure…", 1)();
    hit("Amber", 0, 2)();
    assert.equal(ui.settings.badgeTheme, "amber");
    hit("Noir", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "noir");
    hit("Blue", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "blue");
    hit("Actions & Order")();
    assert.equal(ui.buttons("On").length, 20);
});

function sites(count) {
    return Array.from({ length: count }, (_, i) => ({
        id: `custom:${i + 1}`, name: `Site ${i + 1}`, urlTemplate: `https://site${i + 1}.example.org?q={text}`,
    }));
}

function general(ui, section) {
    ui.click("Appearance & General");
    ui.click("Configure…", section);
}

function choose(ui, text) {
    const choice = ui.chooser.choices.find(c => c.text === text);
    assert.ok(choice, `Missing choice: ${text}`);
    ui.chooser.onSelect(choice);
}

test("preferences: 19/20 fit; 21/32/50 remain reachable at all densities and sizes", () => {
    for (const h of [568, 800]) for (const uiFontSize of [12, 14, 18]) for (const uiDensity of ["auto", "standard", "compact"]) {
        const screen = { x: 0, y: 0, w: 880, h };
        for (const count of [19, 20, 21, 32, 50]) {
            const { frame, rowHeight, lines, columns } = preferencesLayout(screen, count, { uiFontSize, uiDensity });
            assert.ok(frame.h <= h && frame.w <= screen.w && rowHeight >= 24);
            assert.ok(lines * columns >= Math.min(20, count) && lines * columns <= 20);
        }
    }
});

// Start from the first unfiltered page; locate the actual row, not a fixed built-in count.
function actionRow(ui, label) {
    while (!ui.texts().includes(label) && ui.buttons("Next").length) ui.click("Next");
    const labels = ui.texts().filter(text => !/^\d+$/.test(text));
    const index = labels.indexOf(label);
    assert.ok(index >= 0, `Missing action: ${label}`);
    return index;
}

for (const zh of [false, true]) {
    test(`preferences: 21 built-ins span two pages and distinguish legacy searches (${zh})`, t => {
        const name = zh ? "複製 RGB" : "Copy RGB";
        const ui = preferences(t, { language: zh ? "zh-Hant" : "en" });
        assert.ok(ui.texts().includes(name));
        ui.click(zh ? "下一頁" : "Next");
        assert.equal(ui.buttons(zh ? "開啟" : "On").length, 1);
        assert.ok(ui.texts().includes(zh ? "複製本地時間" : "Copy Local Time"));
        ui.click(zh ? "開啟" : "On");
        assert.equal(ui.settings.actionEnabled.unix_local, true);
        assert.equal(ui.settings.actionEnabled.hex_rgb, false);
        ui.click("↑");
        assert.equal(ui.settings.actionOrder[19], "unix_local");
        assert.equal(ui.buttons(zh ? "上一頁" : "Previous").length, 0);
        ui.click(zh ? "全部開啟" : "Enable All");
        assert.equal(Object.keys(ui.settings.actionEnabled).length, 21);
        assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
        const custom = preferences(t, { language: zh ? "zh-Hant" : "en", customSearches: [{ ...sites(1)[0], name }] });
        custom.click(zh ? "搜尋動作…" : "Search Actions…");
        custom.submit(0, "RGB");
        assert.ok(custom.texts().includes(name));
        assert.ok(custom.texts().includes(zh ? `搜尋：${name}` : `Search: ${name}`));
    });
}

for (const [n, h, zh] of [[1, 800, false], [2, 568, false], [11, 800, true], [29, 568, true]]) {
    test(`preferences: page all ${21 + n} actions and retain global toggles`, (t) => {
        const customSearches = sites(n);
        const ui = preferences(t, { customSearches, uiFontSize: 18, language: zh ? "zh-Hant" : "en" }, { x: 0, y: 0, w: 880, h });
        const next = zh ? "下一頁" : "Next";
        const seen = [];
        for (let page = 1; page <= Math.ceil((21 + n) / 20); page++) {
            if (page > 1) ui.click(next);
            assert.ok(ui.texts().some(text => text.includes(`${page}/${Math.ceil((21 + n) / 20)}`)));
            seen.push(...ui.texts().filter(text => text.startsWith("Site ")));
            assert.equal(ui.buttons(zh ? "全部開啟" : "Enable All").length, 1);
        }
        assert.deepEqual(seen, customSearches.map(item => item.name));
        assert.equal(ui.buttons(next).length, 0);
        ui.click(zh ? "關閉" : "Off", ui.buttons(zh ? "關閉" : "Off").length - 1);
        assert.equal(ui.settings.actionEnabled[`custom:${n}`], false);
        ui.click(zh ? "全部開啟" : "Enable All");
        assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
    });
}

test("preferences: follow moves across 20/21 and reset search page with host filtering", (t) => {
    const ui = preferences(t, { customSearches: sites(3) });
    ui.click("↓", 19);
    assert.equal(ui.settings.actionOrder[20], "hex_rgb");
    assert.deepEqual(ui.texts().filter(text => text.startsWith("Site ")), ["Site 1", "Site 2", "Site 3"]);
    ui.click("↑");
    assert.equal(ui.settings.actionOrder[19], "hex_rgb");
    assert.equal(ui.buttons("Previous").length, 0);
    ui.click("Next");
    ui.click("Search Actions…");
    ui.submit(0, "site1.example.org");
    assert.ok(ui.texts().includes("Site 1"));
    assert.equal(ui.buttons("On").length, 1);
    assert.equal(ui.buttons("↑").length + ui.buttons("↓").length, 0);
    ui.click("Clear Search");
    assert.equal(ui.buttons("On").length, 20);
    assert.equal(ui.created, 1);
});

test("preferences: add edit delete search, preserve invalid drafts and confirm deletion", (t) => {
    const ui = preferences(t);
    general(ui, 6);
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Add");
    ui.submit(1, "Cancel");
    ui.click("Add");
    ui.submit(0, "Canceled");
    ui.submit(1, "");
    assert.deepEqual(ui.settings, {});
    ui.click("Add");
    ui.submit(0, "Docs");
    assert.match(ui.prompt, /\{text\}/);
    ui.submit(0, "http://bad.org/{text}");
    assert.equal(ui.prefill, "http://bad.org/{text}");
    assert.match(ui.prompt, /HTTPS/);
    ui.submit(0, "https://docs.example.org/../{text}");
    assert.equal(ui.prefill, "https://docs.example.org/../{text}");
    assert.match(ui.prompt, /\.\./);
    const template = "https://docs.example.org/{text}";
    ui.submit(0, template);
    assert.equal(ui.settings.customSearches[0].name, "Docs");
    assert.ok(ui.texts().includes("Docs · docs.example.org"));
    const created = ui.created;
    ui.click("Edit…");
    assert.equal(ui.prefill, "Docs");
    ui.submit(0, "Copy");
    assert.equal(ui.prefill, template);
    ui.submit(0, template);
    assert.equal(ui.prefill, "Copy");
    assert.match(ui.prompt, /already/i);
    ui.submit(0, "Manual");
    assert.ok(ui.texts().includes("Manual · docs.example.org"));
    ui.click("Actions & Order");
    actionRow(ui, "Manual");
    assert.equal(ui.created, created);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, created);
    actionRow(ui, "Manual");
    general(ui, 6);
    for (const index of [1, 0]) {
        ui.click("Delete");
        choose(ui, "Manual");
        assert.match(ui.dialog, /Manual/);
        ui.confirm(index);
        assert.equal(ui.settings.customSearches.length, index);
    }
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Actions & Order");
    assert.equal(ui.buttons("On").length, 20);
});

test("preferences: custom searches keep fixed controls, clamp on deletion and reuse unchanged geometry", (t) => {
    const ui = preferences(t, { customSearches: sites(7) }, { x: 0, y: 0, w: 880, h: 568 });
    general(ui, 6);
    const add = ui.buttons("Add")[0];
    ui.click("Next");
    assert.equal(ui.buttons("Edit…").length, 1);
    assert.ok(ui.buttons("Add")[0] === add);
    ui.click("Delete");
    choose(ui, "Site 7");
    ui.confirm(0);
    assert.equal(ui.buttons("Previous").length, 0);
    assert.equal(ui.buttons("Edit…").length, 6);
    assert.ok(ui.texts().includes("Custom Searches (6)"));
    assert.ok(ui.buttons("Add")[0] === add);
});

test("preferences: pin chooser omits pinned IDs, limits membership and marks disabled items", (t) => {
    const ui = preferences(t, { language: "zh-Hant", uiFontSize: 18, customSearches: sites(1), actionEnabled: { copy: false },
        pinnedActionIds: ["copy", "paste", "openlink", "cut", "shortcuts"] });
    ui.click("外觀與一般設定");
    ui.click("設定…", 7);
    assert.ok(ui.texts().some(text => text.includes("複製") && text.includes("已停用")));
    ui.click("釘選");
    assert.ok(!ui.chooser.choices.some(item => item.text === "複製"));
    choose(ui, "Site 1");
    assert.equal(ui.buttons("釘選").length, 0);
    assert.ok(ui.texts().some(text => text.includes("取消釘選")));
    assert.equal(ui.buttons("取消釘選").length, 6);
    assert.ok(ui.buttons("取消釘選")[0].size.w >= 96);
    ui.click("↑", 4);
    assert.equal(ui.settings.pinnedActionIds[4], "custom:1");
    ui.click("取消釘選", 4);
    assert.equal(ui.settings.pinnedActionIds.length, 5);
    assert.equal(ui.buttons("釘選").length, 1);
    assert.equal(ui.settings.actionEnabled.copy, false);
});

test("preferences: retired edits, choosers and confirmations cannot mutate or reopen a view", (t) => {
    const saved = { customSearches: sites(7) };
    const ui = preferences(t, saved, { x: 0, y: 0, w: 880, h: 568 });
    general(ui, 6);
    ui.click("Add");
    const name = ui.submit;
    ui.click("Next");
    name(0, "old name");
    assert.ok(ui.submit === name);
    ui.click("Edit…");
    ui.submit(0, "old edit");
    const url = ui.submit;
    ui.click("Previous");
    url(0, "https://old.example.org/{text}");
    ui.click("Delete");
    choose(ui, "Site 1");
    const confirm = ui.confirm;
    ui.click("← General");
    confirm(0);
    ui.click("Configure…", 7);
    ui.click("Pin");
    const chooser = ui.chooser;
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    const shown = ui.shown;
    chooser.onSelect(chooser.choices[0]);
    assert.deepEqual(ui.settings, saved);
    assert.equal(ui.shown, shown);
    general(ui, 6);
    ui.click("Edit…");
    ui.submit(0, "destroyed");
    const submit = ui.submit;
    ui.spoon.stop();
    submit(0, "https://old.example.org/{text}");
    assert.deepEqual(ui.settings, saved);
});

test("preferences: quick toggles update visible controls and disabled pins without reopening", (t) => {
    const ui = preferences(t, { customSearches: sites(1), pinnedActionIds: ["custom:1"] });
    let statusMenu;
    hs.permissions = { checkAccessibility: () => true, checkEventPosting: () => true };
    hs.hotkey = { bind: () => ({ disable() {} }) };
    hs.eventtap = { eventTypes: {}, addWatcher: () => ({ start() {} }), removeWatcher() {} };
    hs.menubar = { create: () => ({
        setMenu(fn) { statusMenu = fn; }, show() {}, setIcon() {}, setTooltip() {}, destroy() {},
    }) };
    ui.spoon.start();
    ui.spoon.openPreferencesWindow();
    const quick = title => statusMenu().find(item => item.title === "Quick Toggle Actions").menu.find(item => item.title === title).fn();
    const shown = ui.shown;
    const row = actionRow(ui, "Site 1");
    quick("Site 1");
    assert.equal(ui.settings.actionEnabled["custom:1"], false);
    ui.click("On", row);
    assert.equal(ui.settings.actionEnabled["custom:1"], true);
    general(ui, 7);
    quick("Site 1");
    assert.ok(ui.texts().includes("Site 1 · Disabled"));
    quick("Enable All Actions");
    assert.ok(ui.texts().includes("Site 1"));
    ui.window.hide();
    quick("Site 1");
    assert.equal(ui.shown, shown);
});

test("menu mode survives density changes and reopening without affecting pins", t => {
    const ui = preferences(t, { language: "zh-Hant", pinnedActionIds: ["paste"] });
    ui.click("外觀與一般設定");
    ui.click("設定…", 2);
    ui.click("精簡");
    assert.equal(ui.settings.menuMode, "compact");
    ui.click("← 返回");
    ui.click("設定…", 0);
    ui.click("標準");
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    ui.click("外觀與一般設定");
    ui.click("設定…", 2);
    assert.equal(ui.settings.menuMode, "compact");
    ui.click("完整");
    assert.equal(ui.settings.uiDensity, "standard");
    assert.deepEqual(ui.settings.pinnedActionIds, ["paste"]);
});

test("backup: export reset import restores shortcuts, search and pins with both orders", async (t) => {
    const ui = preferences(t, { menuMode: "compact", enabledShortcuts: [{ id: "a", name: "A", output: "preview" }] });
    const finish = mockFileDialog();
    let backup;
    hs.osascript = { javascript: async script => {
        const write = script.match(/const text = (.*);/);
        if (write) backup = JSON.parse(write[1]);
        return { success: true, result: write ? true : backup };
    } };
    general(ui, 6);
    ui.click("Add");
    ui.submit(0, "Docs");
    ui.submit(0, "https://example.org/search?q={text}");
    ui.click("Actions & Order");
    const row = actionRow(ui, "Docs");
    const original = ui.settings.actionOrder.indexOf("custom:1");
    ui.click("Off", row);
    ui.click("↑", row);
    general(ui, 7);
    for (const title of ["Copy", "Docs"]) {
        ui.click("Pin");
        choose(ui, title);
    }
    ui.click("↑");
    const expected = structuredClone(ui.settings);
    assert.deepEqual(expected.pinnedActionIds, ["custom:1", "copy"]);
    assert.equal(expected.actionOrder[original - 1], "custom:1");
    assert.equal(expected.actionEnabled["custom:1"], false);
    assert.equal(expected.enabledShortcuts[0].output, "preview");
    general(ui, 5);
    ui.click("Export");
    finish("/example/settings.json");
    await finishCommand();
    assert.deepEqual(JSON.parse(backup), expected);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.deepEqual(ui.settings.customSearches, []);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.equal(ui.settings.menuMode, "full");
    general(ui, 5);
    ui.click("Import");
    finish("/example/settings.json");
    await finishCommand();
    assert.deepEqual(ui.settings, expected);
    ui.click("Actions & Order");
    actionRow(ui, "Docs");
});

test("backup: same-size replacement renews definitions and invalidates pending edits; old backups still load", async (t) => {
    const ui = preferences(t, { customSearches: sites(1) });
    const finish = mockFileDialog();
    general(ui, 6);
    ui.click("Edit…");
    ui.submit(0, "Retired");
    const pending = ui.submit;
    const replacement = { id: "custom:5", name: "New", urlTemplate: "https://docs.example.org/{text}" };
    const load = async fields => {
        general(ui, 5);
        hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify(fields) }) };
        ui.click("Import");
        finish("/example/new.json");
        await finishCommand();
    };
    await load({ customSearches: [replacement], pinnedActionIds: ["custom:1", "custom:5", "custom:5"] });
    pending(0, "https://old.example.org/{text}");
    assert.deepEqual(ui.settings.customSearches, [replacement]);
    assert.deepEqual(ui.settings.pinnedActionIds, ["custom:5"]);
    ui.click("Actions & Order");
    assert.equal(ui.created, 1);
    actionRow(ui, "New");
    assert.ok(!ui.texts().includes("Site 1"));
    await load({ actionOrder: ["copy", "paste"], actionEnabled: { copy: false }, excludedApps: ["test.App"] });
    assert.deepEqual(ui.settings.customSearches, []);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.deepEqual(ui.settings.autoBadgeExcludedApps, ["test.App"]);
    assert.equal(ui.settings.actionEnabled.copy, false);
    assert.equal(ui.settings.actionOrder.length, 21);
});

test("backup: import preserves the pinned legacy search and its disabled state", async t => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    const legacy = { ...sites(1)[0], name: "Copy Local Time" };
    const fields = { customSearches: [legacy], pinnedActionIds: [legacy.id], actionOrder: [legacy.id], actionEnabled: { [legacy.id]: false } };
    hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify(fields) }) };
    general(ui, 5);
    ui.click("Import");
    finish("/example/legacy.json");
    await finishCommand();
    assert.deepEqual(ui.settings.customSearches, [legacy]);
    assert.deepEqual(ui.settings.pinnedActionIds, [legacy.id]);
    assert.equal(ui.settings.actionEnabled[legacy.id], false);
    assert.equal(ui.settings.actionOrder[0], legacy.id);
    ui.click("Actions & Order");
    assert.ok(ui.texts().includes("Search: Copy Local Time"));
});

test("backup: late import cannot replace a newer edit after leaving the page", async (t) => {
    const ui = preferences(t, { customSearches: sites(1) });
    const finish = mockFileDialog();
    let resolveRead;
    hs.osascript = { javascript: () => new Promise(resolve => { resolveRead = resolve; }) };
    general(ui, 5);
    ui.click("Import");
    finish("/example/old.json");
    await finishCommand();
    general(ui, 6);
    ui.click("Edit…");
    ui.submit(0, "Newer");
    ui.submit(0, "https://example.org/{text}");
    resolveRead({ success: true, result: '{"customSearches":[]}' });
    await finishCommand();
    assert.equal(ui.settings.customSearches[0]?.name, "Newer");
    assert.ok(ui.texts().includes("Newer · example.org"));
});
