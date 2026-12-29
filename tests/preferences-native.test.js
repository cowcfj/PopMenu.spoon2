const test = require("node:test");
const assert = require("node:assert/strict");
const { createPreferencesView, preferencesLayout } = require("../PopMenu.spoon2/prefs.js");
const spoonPath = require.resolve("../PopMenu.spoon2/init.js");

// HSUIWindow is a single builder: modifiers apply to the current element, not a saved view.
function preferences(t, settings = {}, screen = { x: 0, y: 25, w: 1280, h: 800 }, controller, commands) {
    const previous = { hs: globalThis.hs, HSColor: globalThis.HSColor, HSFont: globalThis.HSFont, HSImage: globalThis.HSImage, HSSize: globalThis.HSSize, HSPoint: globalThis.HSPoint };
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
        level() { return this; }, onShow(fn) { this.didShow = fn; return this; }, onHide(fn) { this.didHide = fn; return this; },
        vstack(fn) { return stack("vertical", fn); }, hstack(fn) { return stack("horizontal", fn); },
        button(label) { return add("button", label); }, text(label) { return add("text", label); },
        rectangle() { return add("rectangle"); }, spacer() { return add("spacer"); },
        onHover(fn) { current.hover = fn; return this; },
        onClick(fn) { current.press = fn; return this; }, frame(size) { current.size = size; return this; },
        fill(color) { current.fill = color; return this; }, cornerRadius(radius) { current.radius = radius; return this; },
        spacing(n) { current.gap = n; return this; }, padding(n) { current.padding = n; return this; },
        image(icon) { return add("image", icon); }, resizable() { return this; }, aspectRatio() { return this; },
        zstack(fn) { return stack("layer", fn); },
        font(size) { current.font = size; return this; }, foregroundColor() { return this; }, opacity() { return this; },
        getFrame() { return ui.frame; }, show() { ui.shown++; this.didShow?.(); return this; }, hide() { ui.hidden++; this.didHide?.(); },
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
                window = { ...window, didShow: null, didHide: null, didDestroy: null };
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
    ui.icons = () => ui.nodes("image").filter(n => n.label.value !== "info.circle");
    ui.help = (index = 0) => {
        const button = (ui.buttons("Help")[index] || ui.buttons("說明")[index]);
        assert.ok(button, `Missing help button ${index}`);
        const hit = ui.children(button.parent).at(-1);
        assert.ok(hit.hover && hit.press);
        return hit;
    };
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
        createPreferencesView(window, controller, commands);
    } else {
        spoon.init();
        spoon.openPreferencesWindow();
    }
    return ui;
}

const smallScreen = { x: 0, y: 25, w: 880, h: 568 };
const thirteenRows = { ...smallScreen, h: 654 };

function numbers(ui) {
    return ui.texts().filter(s => /^\d+$/.test(s)).map(Number);
}

function assertActionList(ui) {
    const visible = numbers(ui);
    assert.equal(visible[0], 1);
    assert.ok(visible.length >= 8);
    assert.equal(ui.buttons("On").length + ui.buttons("開啟").length, visible.length);
    assert.equal(ui.buttons("Next").length + ui.buttons("Previous").length, 0);
}

for (const h of [800, 568]) {
    test(`preferences: visible rows retain full controls on one column at ${h}pt`, t => {
        const ui = preferences(t, { language: "zh-Hant", uiFontSize: 18 }, { x: -1280, y: 25, w: 1280, h });
        assertActionList(ui);
        assert.equal(ui.buttons("↑").length, numbers(ui).length - 1);
        assert.equal(ui.buttons("↓").length, numbers(ui).length);
        assert.ok(!ui.texts().some(s => /情境自動|^動作$|^已(開啟|關閉)$/.test(s)));
        assert.ok(ui.frame.y >= 25 && ui.frame.y + ui.frame.h <= h + 25);
        assert.ok(ui.frame.x >= -1280 && ui.frame.x + ui.frame.w <= 0);
        for (const button of ui.buttons("開啟")) assert.ok(button.size.h >= 24);
        assert.equal(ui.help().size.w, 36);
        assert.ok(ui.help().size.h <= ui.buttons("開啟")[0].size.h);
        const row = actionRow(ui, "Bob 翻譯");
        ui.click("↓", row);
        const index = ui.settings.actionOrder.indexOf("bob");
        assert.equal(ui.settings.actionOrder[index - 1], "easydict");
        assert.ok(ui.texts().indexOf("Easydict 翻譯") < ui.texts().indexOf("Bob 翻譯"));
        ui.click("↑", ui.buttons("↑").length - (numbers(ui).at(-1) - index));
        assert.equal(ui.settings.actionOrder[index - 1], "bob");
    });
}

test("preferences: search keeps matching rows and does not move hidden actions", (t) => {
    const ui = preferences(t, { actionOrder: ["paste", "copy", "cut"] });
    ui.click("Search Actions…");
    ui.submit(0, "  貼上  ");
    assert.ok(ui.texts().includes("Paste") && ui.texts().includes("Paste as Plain Text"));
    assert.ok(!ui.texts().includes("Cut"));
    assert.equal(ui.icons().length, 2);
    assert.equal(ui.buttons("↓").length + ui.buttons("↑").length, 0);
    ui.click("Off");
    assert.equal(ui.settings.actionEnabled.paste, false);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["paste", "copy", "cut"]);
    ui.click("Clear Search");
    assert.equal(ui.buttons("↓").length, numbers(ui).length);
    ui.click("Search Actions…");
    ui.submit(0, "zz-not-found");
    assert.ok(ui.texts().some((text) => /no matching actions/i.test(text)));
    assert.equal(ui.icons().length, 0);
    ui.click("Clear Search");
    assert.ok(ui.texts().includes("Cut"));
});

test("preferences: seven sections return to General, with plain numeric text and distinct buttons", (t) => {
    const ui = preferences(t);
    ui.click("Appearance & General");
    assert.ok(!ui.texts().includes("General"));
    assert.equal(ui.buttons("Search Actions…").length + ui.buttons("Enable All").length, 0);
    const sections = ["Window & Language", "Badge & Trigger", "Menu & Pins", "Custom Searches", "macOS Shortcuts", "Excluded Apps", "Backup & Updates"];
    for (const title of sections) {
        assert.equal(ui.buttons("Configure…").length, 7);
        openSection(ui, title);
        assert.ok(ui.texts().includes(title));
        assert.equal(ui.buttons("Configure…").length, 0);
        if (title === "Window & Language") {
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
    openSection(ui, "Excluded Apps");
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
    openSection(ui, "排除 App");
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
    openSection(ui, "Excluded Apps");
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
    openSection(ui, "Window & Language");
    ui.click("繁體中文");
    assert.equal(ui.settings.language, "zh-Hant");
    assert.equal(ui.buttons("繁體中文").length, 1);
    assert.ok(ui.texts().some(text => text.includes("未偵測到 OpenCC")));
    ui.click("← 返回");
    assert.equal(ui.buttons("設定…").length, 7);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, 1);
    assert.equal(ui.shown, 2);
    assert.equal(ui.hidden, 1);
    assert.equal(ui.destroyed, 0);
    assert.ok(ui.texts().indexOf("貼上") < ui.texts().indexOf("複製"));
    assertActionList(ui);
    ui.spoon.stop();
    assert.equal(ui.destroyed, 1);
});


test("preferences: automatic density uses available height before scrolling, compact keeps text legible", () => {
    const at = (h, uiDensity, uiFontSize = 14) => preferencesLayout({ x: 0, y: 25, w: 1280, h }, 19, { uiDensity, uiFontSize });
    const standard = at(988, "standard");
    const compact = at(988, "compact");
    assert.ok(standard.frame.h - compact.frame.h >= 130);
    assert.equal(at(700, "auto").columns, 1);
    assert.equal(at(568, "auto").columns, 1);
    assert.ok(at(988, "compact", 18).rowHeight >= 24);
    for (const density of ["auto", "standard", "compact"]) {
        for (const h of [568, 600, 700, 800, 988]) {
            const r = at(h, density, 18);
            assert.ok(r.frame.h <= h && r.lines >= 8 && r.columns === 1 && r.rowHeight >= 24);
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
    openSection(ui, "Window & Language");
    actions.press();
    assert.equal(surface(ui, actions), active);
    assertActionList(ui);
    assert.equal(ui.buttons("← General").length, 0);
});

test("preferences: compact mode and font change resize immediately without losing navigation", (t) => {
    const ui = preferences(t, { uiDensity: "invalid" }, { x: 0, y: 25, w: 1440, h: 988 });
    const first = ui.frame;
    ui.click("Appearance & General");
    openSection(ui, "Window & Language");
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
    assertActionList(ui);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.equal(ui.settings.uiDensity, "auto");
    assert.equal(ui.frame.h, first.h);
    assert.equal(ui.nodes("text").find(n => n.label.value === "Copy").font, 14);
});

test("preferences: grouped controls select explicit states; icons move with the action", (t) => {
    const ui = preferences(t, { language: "zh-Hant", actionOrder: ["copy", "cut"] });
    assert.equal(ui.buttons("動作與排序").length, 1);
    const icons = () => ui.icons().map(n => n.label.value);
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
    openSection(ui, "語言與視窗");
    const density = ui.buttons("自動").find(button => ["標準", "緊湊"].every(name =>
        ui.buttons(name).some(candidate => candidate.parent === button.parent)));
    assert.ok(density);
    for (const name of ["自動", "標準", "緊湊"]) {
        assert.equal(ui.buttons(name).filter(button => button.parent === density.parent).length, 1);
    }
});

test("preferences: three-way choices share one rounded frame, equal segments and two square joints", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    for (const [section, labels] of [
        ["浮動按鈕與觸發", ["✓ 海洋藍", "琥珀金", "曜石黑"]], ["浮動按鈕與觸發", ["≡ 選單", "✦ 星芒", "ϟ 閃電"]],
        ["語言與視窗", ["自動", "標準", "緊湊"]], ["語言與視窗", ["自動", "OpenCC", "macOS"]],
    ]) {
        openSection(ui, section);
        const first = ui.buttons(labels[0]).find(button => labels.slice(1).every(label =>
            ui.buttons(label).some(candidate => candidate.parent === button.parent)));
        assert.ok(first, `missing group: ${labels.join(" | ")}`);
        const controls = first.parent;
        const buttons = labels.map(label => ui.buttons(label).find(button => button.parent === controls));
        assert.ok(buttons.every(Boolean), `split group: ${labels.join(" | ")}`);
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
    openSection(ui, "浮動按鈕與觸發");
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


function labelSpace(ui, label) {
    const text = ui.nodes("text").find(n => n.label.value === label);
    let row = text.parent;
    while (row.size?.w !== "fill") row = row.parent;
    const items = ui.children(row);
    const groups = items.at(-1);
    const controls = groups.size.w;
    for (const layer of ui.children(groups)) {
        const used = ui.children(layer).reduce((total, child) => total + (child.size?.w || 0), 0);
        assert.ok(used <= controls, `layer uses ${used}pt of ${controls}pt`);
    }
    const fixed = items.slice(0, -1).reduce((total, item) => total + (item.size?.w || 0), 0);
    return ui.frame.w - 28 - 12 - fixed - controls - row.gap * (items.length - 1);
}

test("preferences: hidden three-way choices leave room for 12pt English labels and timing values", (t) => {
    const ui = preferences(t, { uiFontSize: 12, hoverOpenDelay: 0.3, badgeAutoHideSeconds: 10 });
    ui.click("Appearance & General");
    // AppKit system font widths. A timing value must not take space twice alongside an empty group.
    openSection(ui, "Badge & Trigger");
    assert.ok(labelSpace(ui, "Preview Floating Badge") >= 133);
    ui.click("← General");
    openSection(ui, "Excluded Apps");
    assert.ok(labelSpace(ui, "Choose Running App…") >= 129);
    ui.click("← General");
    openSection(ui, "Badge & Trigger");
    for (const [label, value, width] of [["Hover Open Delay", "300 ms", 103], ["Auto-Hide Timeout", "10.0 s", 108]]) {
        const number = ui.nodes("text").find(n => n.label.value === value);
        assert.ok(labelSpace(ui, label) >= width);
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
    const gap = ui.children(groups).at(-2).size.w;
    assert.ok(gap >= 12 && gap <= 16);
    ui.click("Appearance & General");
    fits("Configure…", 92);
    assert.equal(ui.icons().length, 7);
    openSection(ui, "Window & Language");
    fits("Standard", 72);
    fits("繁體中文", 68);
});

test("preferences: never hand missing or non-finite screen coordinates to AppKit", t => {
    const frame = Object.create({ x: -1920, y: 25, w: 1920, h: 988 });
    const ui = preferences(t, {}, frame);
    assert.ok(ui.frame.x < 0 && ui.frame.x + ui.frame.w <= 0);
    for (const screen of [{ ...frame, h: 654 }, { ...smallScreen, x: NaN }, { ...smallScreen, w: 0 }]) {
        const layout = preferencesLayout(screen, 40);
        assert.ok(Object.values(layout.frame).every(Number.isFinite));
        assert.ok(layout.frame.w > 0 && layout.frame.h > 0);
    }
});

test("preferences: 640pt display leaves space for names, help and native controls at 18pt", t => {
    const site = { ...sites(1)[0], name: "測".repeat(40) };
    const ui = preferences(t, { uiFontSize: 18, customSearches: [site] }, { ...smallScreen, w: 640 });
    const room = labelSpace(ui, "Open Link");
    assert.ok(room >= 150, `only ${room}pt for the name`);
    ui.click("Search Actions…");
    ui.submit(0, "site1.example.org");
    ui.help().hover(true);
    assert.ok(ui.texts().some(s => s.includes(site.name) && s.includes("site1.example.org")));
    ui.click("Clear Search");
    ui.click("Appearance & General");
    openSection(ui, "Window & Language");
    assert.ok(labelSpace(ui, "Interface Density") >= 140);
    assert.ok(ui.buttons("Standard")[0].size.w >= 96);
    ui.click("OpenCC");
    assert.equal(ui.settings.zhConverterEngine, "opencc");
    ui.click("Actions & Order");
    ui.click("↓", 2);
    assert.equal(ui.settings.actionOrder[3], "revealfile");
    assert.equal(ui.created, 1);
});

test("preferences: narrow displays scroll before rows collapse", () => {
    const screen = { x: 0, y: 0, w: 880, h: 568 };
    const layout = preferencesLayout(screen, 19, { uiFontSize: 18 });
    assert.equal(layout.columns, 1);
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

function mockTasks() {
    const pending = [];
    hs.task = { create(path, args, callback, input, stream) {
        pending.push({ callback, stream });
        return { start() {} };
    } };
    return {
        resolve(index, stdout = "", exitCode = 0, stderr = "") {
            const task = pending[index];
            assert.ok(task, `Missing pending task ${index}`);
            if (stdout) task.stream("stdout", stdout);
            if (stderr) task.stream("stderr", stderr);
            task.callback(exitCode);
        },
    };
}

test("preferences: cancellation and invalid JSON preserve settings, valid import keeps the General page", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    openSection(ui, "Backup & Updates");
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
    assert.equal(ui.settings.actionOrder.length, 19);
    assert.equal(ui.buttons("Import").length, 1);
    assert.ok(ui.texts().includes("layout.json"));
});

test("backup: invalid custom definitions preserve current settings", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    openSection(ui, "Backup & Updates");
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
    openSection(ui, "Backup & Updates");
    ui.click("Import");
    ui.window.hide();
    finish("/example/layout.json");
    await finishCommand();
    assert.equal(ui.shown, 1);
    assert.deepEqual(ui.settings, { uiFontSize: 16 });
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.shown, 2);
    assertActionList(ui);
});

test("preferences: scan results and status belong to the initiating section", async (t) => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    ui.click("Appearance & General");
    openSection(ui, "macOS Shortcuts");
    ui.click("Scan");
    ui.click("← General");
    openSection(ui, "Badge & Trigger");
    finish("id1\x1fTest Shortcut");
    await finishCommand();
    assert.ok(!ui.texts().some((text) => text.includes("Found")));
    ui.click("← General");
    openSection(ui, "macOS Shortcuts");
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
    general(ui, "macOS Shortcuts");
    const stale = mockFileDialog();
    ui.click("Scan");
    const current = mockFileDialog();
    ui.click("Rescan");
    current("c\x1fOther\x1ea\x1fNew");
    await finishCommand();
    stale("a\x1fStale");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "a", name: "New", output: "preview" }, { id: "b", name: "Lost" }]);
    assert.ok(ui.texts().includes("Lost · Not found"));
    assert.ok(ui.texts().indexOf("New") < ui.texts().indexOf("Other"));
    ui.click("Copy");
    choose(ui, "Off");
    ui.click("Rescan");
    ui.window.hide();
    current("a\x1fHidden");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "a", name: "New", output: "preview" }]);
});

test("shortcuts: existing modes work before scanning; canceled and retired choices cannot save", async (t) => {
    const enabledShortcuts = Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, name: `Item ${i}` }));
    const ui = preferences(t, { enabledShortcuts });
    general(ui, "macOS Shortcuts");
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
    general(ui, "macOS Shortcuts");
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

test("shortcuts: fixed scan header keeps result rows pageable and chooser explains output modes", async (t) => {
    const enabledShortcuts = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Item ${i}` }));
    const ui = preferences(t, { enabledShortcuts }, smallScreen);
    general(ui, "macOS Shortcuts");
    assert.equal(ui.buttons("Scan").length, 1);
    assert.ok(ui.texts().includes("Shortcuts (12)"));
    assert.ok(ui.texts().some(text => text.includes("Output result mode")));
    assert.ok(ui.buttons("Next").length > 0);
    const tasks = mockTasks();
    ui.click("Scan");
    assert.ok(ui.texts().some(text => text.includes("Scanning")));
    assert.equal(ui.buttons("Rescan").length, 1);
    ui.click("Rescan");
    tasks.resolve(0, "s0\x1fStale\x1ec\x1fOther");
    await finishCommand();
    assert.ok(ui.texts().some(text => text.includes("Scanning")));
    tasks.resolve(1, "c\x1fOther\x1es0\x1fRenamed");
    await finishCommand();
    const summary = ui.nodes("text").find(node => node.label.value.includes("Found 2 input shortcut"));
    assert.equal(summary?.size?.w, "fill", "the status must not compete with hidden mode controls for space");
    assert.ok(ui.texts().includes("Shortcuts (13)"));
    assert.ok(ui.texts().includes("Renamed"));
    ui.click("Copy");
    assert.ok(ui.chooser.choices.every(choice => choice.subText));
});

test("shortcuts: failed scan keeps the last success without inventing missing entries", async (t) => {
    const ui = preferences(t, { enabledShortcuts: [{ id: "a", name: "Old", output: "preview" }, { id: "b", name: "Lost" }] });
    general(ui, "macOS Shortcuts");
    const tasks = mockTasks();
    ui.click("Scan");
    tasks.resolve(0, "a\x1fNew");
    await finishCommand();
    assert.ok(ui.texts().includes("New"));
    assert.ok(ui.texts().includes("Lost · Not found"));
    ui.click("Rescan");
    tasks.resolve(1, "", 1, "permission denied");
    await finishCommand();
    assert.ok(ui.texts().some(text => text.includes("Last result")));
    assert.ok(ui.texts().some(text => text.includes("Shortcuts Events")));
    assert.ok(!ui.texts().some(text => text.includes("Not found")));
    assert.ok(ui.texts().includes("New"));
    assert.ok(ui.texts().includes("Lost"));
});

test("shortcuts: paging cancels a scan immediately; the next success returns to page one", async t => {
    const enabledShortcuts = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, name: `Item ${i}` }));
    const ui = preferences(t, { enabledShortcuts }, smallScreen);
    const tasks = mockTasks();
    general(ui, "macOS Shortcuts");
    const scan = ui.buttons("Scan")[0];
    ui.click("Scan");
    ui.click("Next");
    assert.ok(ui.texts().some(s => s.includes("Not scanned")));
    assert.ok(ui.texts().includes("Item 6"));
    assert.equal(ui.buttons("Scan")[0], scan);
    tasks.resolve(0, "s0\x1fExpired");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, enabledShortcuts);
    ui.click("Scan");
    ui.click("Rescan");
    tasks.resolve(1, "", 1);
    await finishCommand();
    assert.ok(ui.texts().some(s => s.includes("Scanning")));
    tasks.resolve(2, "s0\x1fFirst\x1es0\x1fDuplicate");
    await finishCommand();
    assert.ok(ui.texts().includes("First"));
    assert.ok(ui.texts().some(s => s.includes("Found 1")));
    assert.equal(ui.buttons("Previous").length, 0);
    ui.click("Next");
    ui.click("Copy");
    choose(ui, "Off");
    assert.equal(ui.buttons("Previous").length, 0);
    assert.ok(ui.texts().includes("Shortcuts (6)"));
});

test("shortcuts: choosing or canceling during a scan restores the complete previous state", async t => {
    const ui = preferences(t, { enabledShortcuts: [{ id: "a", name: "Saved" }] });
    const tasks = mockTasks();
    general(ui, "macOS Shortcuts");
    ui.click("Scan");
    ui.click("Copy");
    assert.ok(ui.texts().some(s => s.includes("Not scanned")));
    ui.chooser.onSelect(null);
    tasks.resolve(0, "a\x1fToo late");
    await finishCommand();
    assert.ok(ui.texts().includes("Saved"));
    ui.click("Scan");
    tasks.resolve(1, "b\x1fRetained");
    await finishCommand();
    ui.click("Rescan");
    tasks.resolve(2, "", 1);
    await finishCommand();
    const failed = ui.texts();
    assert.ok(failed.includes("Retained") && failed.includes("Saved"));
    ui.click("Rescan");
    assert.ok(!ui.texts().some(s => s.includes("Automation")));
    ui.click("Copy");
    assert.deepEqual(ui.texts(), failed);
    choose(ui, "Preview");
    tasks.resolve(3, "a\x1fExpired");
    await finishCommand();
    assert.deepEqual(ui.settings.enabledShortcuts, [{ id: "a", name: "Saved", output: "preview" }]);
    assert.ok(ui.texts().some(s => s.includes("Last result")));
    ui.click("Rescan");
    ui.click("Reset Defaults");
    ui.confirm(1);
    assert.ok(ui.texts().some(s => s.includes("Last result")));
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    general(ui, "macOS Shortcuts");
    tasks.resolve(4, "a\x1fHidden");
    await finishCommand();
    assert.ok(ui.texts().includes("Saved") && !ui.texts().includes("Retained"));
    assert.ok(ui.texts().some(s => s.includes("Not scanned")));
});

test("shortcuts: only a successful empty scan marks missing; first failure is not a last result", async t => {
    const ui = preferences(t, { enabledShortcuts: [{ id: "a", name: "Saved" }] });
    general(ui, "macOS Shortcuts");
    const tasks = mockTasks();
    ui.click("Scan");
    tasks.resolve(0, "", 1, "private data");
    await finishCommand();
    assert.ok(ui.texts().includes("Saved"));
    assert.ok(ui.texts().some(s => s.includes("Automation")));
    assert.ok(!ui.texts().some(s => /Last result|private data|Not found/.test(s)));
    ui.click("Rescan");
    tasks.resolve(1);
    await finishCommand();
    assert.ok(ui.texts().includes("Saved · Not found"));
    ui.click("Copy");
    choose(ui, "Off");
    assert.ok(ui.texts().includes("No shortcuts available yet"));
    assert.equal(ui.buttons("Rescan").length, 1);
});

test("shortcuts: a thrown scan error is localized and never displays raw input", async t => {
    const settings = { language: "zh-Hant", uiFontSize: 14, actionOrder: [], enabledShortcuts: [] };
    const ui = preferences(t, settings, smallScreen, { getPreferencesSnapshot: () => ({ settings, actionDefs: [] }) },
        { scanShortcuts() { throw new Error("private data"); } });
    ui.click("外觀與一般設定");
    openSection(ui, "macOS 捷徑");
    ui.click("掃描");
    await finishCommand();
    assert.ok(!ui.texts().some(s => s.includes("private data")));
    assert.ok(ui.texts().some(s => s.includes("自動化") && s.includes("Shortcuts Events")));
});

for (const zh of [false, true]) {
    test(`shortcuts: mode help sits in the output column and explains all choices (${zh})`, t => {
        const ui = preferences(t, { language: zh ? "zh-Hant" : "en", uiFontSize: 18, enabledShortcuts: [{ id: "a", name: "Test" }] }, smallScreen);
        ui.click(zh ? "外觀與一般設定" : "Appearance & General");
        openSection(ui, zh ? "macOS 捷徑" : "macOS Shortcuts");
        const hit = ui.help();
        hit.hover(true);
        const modes = zh ? ["複製", "預覽", "忽略", "關閉"] : ["Copy", "Preview", "Ignore", "Off"];
        assert.ok(ui.texts().some(s => modes.every(mode => s.includes(mode))));
        const title = ui.nodes("text").find(n => n.label.value === (zh ? "輸出結果方式" : "Output result mode"));
        assert.ok(title.size.w > ui.buttons(modes[0])[0].size.w);
        hit.hover(false);
        ui.click(modes[0]);
        assert.equal(ui.chooser.searchSubText, true);
        assert.equal(ui.chooser.choices.length, 4);
        assert.ok(ui.chooser.choices.find(c => c.mode === "copy").subText.includes(zh ? "無法確認" : "unverified"));
        ui.chooser.onSelect(null);
        ui.click(zh ? "動作與排序" : "Actions & Order");
        assert.equal(title.label.value, "");
        assert.equal(ui.buttons(zh ? "說明" : "Help").length, numbers(ui).length);
        hit.press();
        // The same rightmost 40pt now belongs to the fourth row's down arrow.
        assert.equal(ui.settings.actionOrder[4], "search");
        assert.equal(ui.settings.actionEnabled.search, true);
    });
}

test("backup: invalid shortcut output rejects the whole import", async (t) => {
    const ui = preferences(t, { language: "en" });
    general(ui, "Backup & Updates");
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
    openSection(ui, "Window & Language");
    assert.ok(ui.texts().some(s => s.includes("OpenCC") && s.includes("macOS")));
    assert.ok(ui.texts().includes("Show Menu Bar Icon"));
    ui.click("← General");
    openSection(ui, "Badge & Trigger");
    ui.click("−");
    ui.click("+", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.02);
    assert.equal(ui.settings.badgeAutoHideSeconds, 10);
    ui.click("+");
    ui.click("−", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.03);
    assert.equal(ui.settings.badgeAutoHideSeconds, 9.5);
    ui.click("← General");
    openSection(ui, "Backup & Updates");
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
    assertActionList(ui);
});

test("preferences: small screens use full-width settings and one action column", (t) => {
    const ui = preferences(t, { uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    for (let i = 0; i < 2; i++) {
        ui.click("Appearance & General");
        openSection(ui, "Window & Language");
        ui.click(i ? "Standard" : "Compact");
        assert.equal(ui.buttons("← General").length, 1);
        ui.click("Actions & Order");
        assertActionList(ui);
        assert.equal(ui.buttons("↑").length, numbers(ui).length - 1);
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
    scrollToEnd(ui);
    const up = ui.buttons("↑").at(-1);
    assertNoJoint(up);
    assert.notEqual(surface(ui, up), "clear");
    ui.click("Scroll Up");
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

test("preferences: switches align with General cells at 14pt without rebuilding", (t) => {
    const ui = preferences(t);
    for (const button of [...ui.buttons("On"), ...ui.buttons("Off")]) assert.equal(button.size.w, 96);
    assert.equal(ui.buttons("↓")[0].size.w, 40);
    ui.click("Appearance & General");
    assert.equal(ui.buttons("Configure…")[0].size.w, 96);
    openSection(ui, "Window & Language");
    assert.equal(ui.buttons("Standard")[0].size.w, 96);
    ui.click("Actions & Order");
    assert.equal(ui.created, 1);
    assertActionList(ui);
});

test("preferences: all seven General buttons share a fixed trailing column independent of label length", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    const buttons = ui.buttons("設定…");
    assert.equal(buttons.length, 7);
    for (const button of buttons) {
        const pair = button.parent.parent;
        const column = pair.parent.parent;
        assert.deepEqual(column.size, pair.parent.size, "the outer layer must not share elastic space with the row spacer");
        assert.equal(pair.size.w, 2 * button.size.w);
        const [leading, group] = ui.children(pair.parent);
        assert.equal(leading.size.w, button.size.w);
        assert.equal(group, pair);
        assert.ok(column.size.w >= group.size.w);
        const [switches, gap, arrows] = ui.children(ui.children(column).find(layer =>
            layer.kind === "horizontal" && ui.children(layer)[0]?.kind === "layer" && ui.children(layer).length === 3));
        assert.ok(switches.size.w + gap.size.w + arrows.size.w <= column.size.w);
        assert.equal(switches.size.w, 192);
    }
});

test("preferences: English and middle choices each have one continuous pointer target", t => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    for (const [section, targets] of [["語言與視窗", ["標準", "OpenCC", "English"]],
        ["Badge & Trigger", ["Amber", "✦ Star"]]]) {
        openSection(ui, section);
        for (const label of targets) {
            const button = ui.buttons(label)[0];
            const group = button.parent.parent;
            const column = group.parent.kind === "layer" ? group.parent : group.parent.parent;
            const strip = ui.children(column).at(-1);
            const cells = ui.children(strip);
            const w = button.size.w;
            let right = 0;
            const hits = [];
            for (const cell of cells.slice().reverse()) {
                if (right < 2 * w && right + cell.size.w > w) hits.push(cell);
                right += cell.size.w;
            }
            assert.deepEqual(hits.map(c => c.size.w), [w], label);
            hits[0].press();
            if (label === "English") assert.equal(ui.settings.language, "en");
            if (label === "標準") assert.equal(ui.settings.uiDensity, "standard");
            if (label === "OpenCC") assert.equal(ui.settings.zhConverterEngine, "opencc");
            if (label === "Amber") assert.equal(ui.settings.badgeTheme, "amber");
            if (label === "✦ Star") assert.equal(ui.settings.badgeIcon, "sparkle");
        }
        ui.click("← General");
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
        const siblings = ui.children(pair.parent);
        const trailing = shared && pair.parent !== shared ? siblings.slice(siblings.indexOf(pair) + 1).reduce((n, item) => n + item.size.w, 0) : 0;
        let x = width - trailing - (ui.children(controls).length - side) * button.size.w + inset;
        for (const cell of cells) {
            const target = cell.kind === "layer" ? ui.children(cell).at(-1) : cell;
            assert.equal(target.kind, "rectangle");
            assert.equal(target.size.h, button.size.h);
            if (x < cell.size.w) return target.press;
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
    assert.equal(ui.buttons("Configure…").length, 7);
    hit("Configure…", sectionIndex(ui, "Menu & Pins"), 94)();
    assert.equal(ui.buttons("Pin").length, 1);
    ui.click("← General");
    hit("Configure…", sectionIndex(ui, "Custom Searches"), 94)();
    assert.equal(ui.buttons("Add").length, 1);
    ui.click("← General");
    hit("Configure…", sectionIndex(ui, "Window & Language"), 94)();
    hit("繁體中文", 0, 2)();
    assert.equal(ui.settings.language, "zh-Hant");
    hit("English", 0, 94)();
    assert.equal(ui.settings.language, "en");
    ui.click("← General");
    hit("Configure…", sectionIndex(ui, "Menu & Pins"))();
    assert.equal(ui.buttons("Full").length, 1);
    hit("Compact", 0, 94)();
    assert.equal(ui.settings.menuMode, "compact");
    hit("Full", 0, 2)();
    assert.equal(ui.settings.menuMode, "full");
    ui.click("← General");
    hit("Configure…", sectionIndex(ui, "Badge & Trigger"))();
    hit("Amber", 0, 2)();
    assert.equal(ui.settings.badgeTheme, "amber");
    hit("Noir", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "noir");
    hit("Blue", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "blue");
    hit("Actions & Order")();
    assert.equal(ui.buttons("Clear Search").length, 1);
    ui.click("Clear Search");
    assertActionList(ui);
});

function sites(count) {
    return Array.from({ length: count }, (_, i) => ({
        id: `custom:${i + 1}`, name: `Site ${i + 1}`, urlTemplate: `https://site${i + 1}.example.org?q={text}`,
    }));
}

function sectionIndex(ui, title) {
    const buttons = ui.buttons("Configure…").concat(ui.buttons("Open…"), ui.buttons("設定…"));
    const index = buttons.findIndex(button => {
        let row = button.parent;
        while (row.size?.w !== "fill") row = row.parent;
        return ui.nodes("text").some(node => node.label.value === title &&
            (node.parent === row || node.parent.parent === row));
    });
    assert.notEqual(index, -1, `Missing section: ${title}`);
    return index;
}

function openSection(ui, title) {
    ui.click(["Configure…", "Open…", "設定…"].find(name => ui.buttons(name).length), sectionIndex(ui, title));
}

function general(ui, title) {
    ui.click("Appearance & General");
    openSection(ui, title);
}

function choose(ui, text) {
    const choice = ui.chooser.choices.find(c => c.text === text);
    assert.ok(choice, `Missing choice: ${text}`);
    ui.chooser.onSelect(choice);
}

test("preferences: every action remains reachable across sizes, densities and languages", t => {
    for (const h of [568, 800]) for (const uiFontSize of [12, 14, 18]) for (const uiDensity of ["auto", "standard", "compact"]) {
        const screen = { ...smallScreen, h };
        for (const count of [19, 20, 21, 32, 50]) {
            const { frame, rowHeight, lines, columns } = preferencesLayout(screen, count, { uiFontSize, uiDensity });
            assert.ok(frame.h <= h && frame.w <= screen.w && rowHeight >= 24);
            assert.ok(columns === 1 && lines >= 8 && lines <= count);
        }
        for (const language of ["en", "zh-Hant"]) {
            const zh = language === "zh-Hant";
            const ui = preferences(t, { language, uiDensity, uiFontSize, customSearches: sites(30) }, screen);
            assertActionList(ui);
            const seen = new Set(ui.texts().filter(text => text.startsWith("Site ")));
            scrollToEnd(ui, () => ui.texts().filter(text => text.startsWith("Site ")).forEach(name => seen.add(name)));
            assert.deepEqual([...seen], sites(30).map(item => item.name));
            ui.click(zh ? "關閉" : "Off", numbers(ui).length - 1);
            assert.equal(ui.settings.actionEnabled["custom:30"], false);
            ui.click(zh ? "全部開啟" : "Enable All");
            assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
            assert.equal(ui.created, 1);
        }
    }
});

function scrollToEnd(ui, visit = () => {}) {
    const down = ui.buttons("往下").length ? "往下" : "Scroll Down";
    for (let n = 0; ui.buttons(down).length; n++) {
        assert.ok(n < 100, "scroll never reached the end");
        ui.click(down);
        visit();
    }
}

function actionRow(ui, label) {
    for (let n = 0; n < 100; n++) {
        const text = ui.nodes("text").find(node => node.label.value === label);
        if (text) {
            const row = text.parent.kind === "layer" ? text.parent.parent : text.parent;
            const index = ui.children(row).find(child => /^\d+$/.test(child.label.value));
            if (index) return numbers(ui).indexOf(Number(index.label.value));
        }
        const down = ui.buttons("往下").length ? "往下" : "Scroll Down";
        if (!ui.buttons(down).length) break;
        ui.click(down);
    }
    assert.fail(`Missing action: ${label}`);
}

for (const zh of [false, true]) {
    test(`preferences: removed conversions are not searchable as built-ins (${zh})`, t => {
        const name = zh ? "複製 RGB" : "Copy RGB";
        const ui = preferences(t, { language: zh ? "zh-Hant" : "en" });
        for (const term of ["複製本地時間", "Copy Local Time", "Unix", "timestamp", "時間戳"]) {
            ui.click(zh ? "搜尋動作…" : "Search Actions…");
            ui.submit(0, term);
            assert.deepEqual(numbers(ui), []);
            ui.click(zh ? "清除搜尋" : "Clear Search");
        }
        ui.click(zh ? "全部開啟" : "Enable All");
        assert.equal(Object.keys(ui.settings.actionEnabled).length, 19);
        assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
        const shortcut = actionRow(ui, zh ? "macOS 捷徑" : "macOS Shortcuts");
        ui.help(shortcut).hover(true);
        assert.ok(ui.texts().some(s => s.includes(zh ? "輸出方式" : "output mode")));
        const custom = preferences(t, { language: zh ? "zh-Hant" : "en", customSearches: [{ ...sites(1)[0], name }] });
        custom.click(zh ? "搜尋動作…" : "Search Actions…");
        custom.submit(0, "RGB");
        assert.ok(!custom.texts().includes(name));
        assert.ok(custom.texts().includes(zh ? `搜尋：${name}` : `Search: ${name}`));
    });
}

test("preferences: one-row scrolling reuses controls and tracks moves at each edge", t => {
    const ui = preferences(t, { customSearches: sites(21) }, thirteenRows);
    assert.ok(ui.texts().some(s => s.includes("1–13 / 40")));
    const firstSwitch = ui.buttons("Off")[0];
    ui.click("↓", 12);
    assert.deepEqual(numbers(ui).slice(0, 2), [2, 3]);
    assert.equal(numbers(ui).at(-1), 14);
    ui.click("↑");
    assert.equal(numbers(ui)[0], 1);
    ui.click("Scroll Down");
    assert.ok(ui.texts().some(s => s.includes("2–14 / 40")));
    scrollToEnd(ui);
    assert.ok(ui.texts().some(s => s.includes("28–40 / 40")));
    firstSwitch.press();
    assert.equal(ui.settings.actionEnabled["custom:9"], false);
    assert.equal(ui.settings.actionEnabled.openlink, true);
    assert.equal(ui.created, 1);
});

test("preferences: filter position survives tab and font changes, not an explicit reopen", t => {
    const ui = preferences(t, { customSearches: sites(30) }, smallScreen);
    ui.click("Search Actions…");
    ui.submit(0, "example.org");
    assert.ok(ui.texts().includes("Site 1"));
    assert.equal(ui.buttons("↑").length + ui.buttons("↓").length, 0);
    ui.click("Scroll Down");
    general(ui, "Window & Language");
    ui.click("+");
    ui.click("Compact");
    ui.click("Actions & Order");
    assert.ok(ui.texts().includes("Site 2") && !ui.texts().includes("Site 1"));
    ui.click("Off");
    assert.equal(ui.settings.actionEnabled["custom:2"], false);
    ui.click("Clear Search");
    assertActionList(ui);
    ui.click("Search Actions…");
    ui.submit(0, "site1.example.org");
    assert.equal(ui.buttons("On").length, 1);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assertActionList(ui);
});

test("preferences: help on hover, click pins without toggling and recycled rows clear it", t => {
    const site = { ...sites(1)[0], name: "說".repeat(40) };
    const ui = preferences(t, { language: "zh-Hant", customSearches: [site] }, smallScreen);
    const hit = ui.help();
    const image = ui.children(hit.parent).find(n => n.kind === "image");
    assert.equal(image.label.value, "info.circle");
    assert.deepEqual(image.size, { w: 18, h: 18 });
    hit.hover(true);
    assert.ok(ui.texts().some(s => s.includes("選到網址")));
    hit.press();
    hit.hover(false);
    assert.ok(ui.texts().some(s => s.includes("選到網址")));
    ui.click("往下");
    assert.ok(!ui.texts().some(s => s.includes("選到網址")));
    hit.hover(true);
    assert.ok(ui.texts().some(s => s.includes("選到 Email")));
    hit.hover(false);
    assert.ok(!ui.texts().some(s => s.includes("選到 Email")));
    ui.click("搜尋動作…");
    ui.submit(0, "site1.example.org");
    hit.hover(true);
    assert.ok(ui.texts().some(s => s.includes(site.name) && s.includes("site1.example.org")));
    assert.equal(ui.buttons("說明").length, 1);
    assert.equal(ui.settings.actionEnabled, undefined);
});

function gestureWindow(t, settings = {}) {
    const ui = preferences(t, { customSearches: sites(21), ...settings }, thirteenRows);
    const app = { pid: 10, bundleID: "net.tenshu.Hammerspoon-2" };
    ui.top = { pid: 10, title: "PopMenu Preferences", isFocused: true, isVisible: true };
    ui.front = app;
    ui.time = 1;
    ui.writes = 0;
    ui.taps = 0;
    ui.timers = [];
    ui.reads = 0;
    const save = hs.userdefaults.set;
    hs.userdefaults.set = (...args) => { ui.writes++; save(...args); };
    hs.permissions = { checkAccessibility: () => true, checkEventPosting: () => true };
    hs.hotkey = { bind: () => ({ disable() {} }) };
    hs.menubar = { create: () => ({ setMenu() {}, show() {}, setIcon() {}, setTooltip() {}, destroy() {} }) };
    hs.application.matchingBundleID = () => app;
    hs.application.frontmost = () => ui.front;
    hs.application.on = (_, cb) => { ui.activate = cb; };
    hs.window = { windowAtPoint: () => ui.top };
    globalThis.HSPoint = class { constructor(x, y) { this.x = x; this.y = y; } };
    const types = { leftMouseDown: 1, leftMouseUp: 2, leftMouseDragged: 3, scrollWheel: 4, keyDown: 5, rightMouseDown: 6 };
    hs.eventtap = { eventTypes: types, doubleClickInterval: () => 0.5,
        addWatcher(events, fn, listenOnly) {
            assert.equal(listenOnly, true);
            assert.ok(Object.values(types).every(code => events.includes(code)));
            ui.taps++;
            ui.send = (code, point, extra) => {
                ui.point = point;
                assert.equal(fn({ code, location: point, ...extra }), undefined);
            };
            return { start() {} };
        }, removeWatcher() { ui.taps--; }, checkMouseButtons: () => ({ left: true }),
        keyStroke: () => assert.fail("unexpected clipboard read") };
    ui.at = (row, x = 38) => ({ x: ui.frame.x + x, y: ui.frame.y + 90 + (row - 1) * 34 });
    hs.mouse.absolutePosition = () => ui.point;
    hs.timer.secondsSinceEpoch = () => ui.time;
    hs.timer.doEvery = hs.timer.doAfter = (interval, fn) => {
        const timer = { interval, fn, stop() { this.stopped = true; } };
        ui.timers.push(timer);
        return timer;
    };
    ui.flush = () => {
        for (const timer of ui.timers.slice()) if (!timer.stopped && timer.interval !== 0.14) {
            timer.stop(); timer.fn();
        }
    };
    const element = (attrs, children = []) => ({ attributeValue: key => attrs[key], children: () => children });
    hs.ax = {
        focusedElement() { ui.reads++; return { attributeValue: () => "selected text" }; },
        applicationElement() {
            const rows = numbers(ui).map((n, i) => {
                const p = ui.at(i + 1);
                return element({ AXRole: "AXStaticText", AXValue: ui.buttons("Clear Search").length ? String(n) : "⠿",
                    AXPosition: { x: p.x - 8, y: p.y - 10 }, AXSize: { w: 16, h: 20 } });
            });
            return element({ AXWindows: [element({ AXTitle: "PopMenu Preferences" }, rows)] });
        },
    };
    ui.spoon.start();
    ui.spoon.openPreferencesWindow();
    ui.flush();
    ui.wheel = delta => ui.send(4, ui.at(5), { scrollingDeltaY: delta });
    return ui;
}

test("events: wheel follows macOS, respects coverage, accumulates fractions and only scrolls the list", t => {
    const ui = gestureWindow(t, { enabled: false });
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 2);
    ui.wheel(-20);
    assert.equal(numbers(ui)[0], 5);
    ui.wheel(0.75);
    ui.wheel(-0.4);
    ui.time += 0.3;
    ui.wheel(-0.7);
    assert.equal(numbers(ui)[0], 5);
    ui.wheel(-0.4);
    assert.equal(numbers(ui)[0], 6);
    ui.wheel(1);
    assert.equal(numbers(ui)[0], 5);
    ui.send(4, ui.at(0), { scrollingDeltaY: -1 });
    ui.top.title = "Other window";
    ui.wheel(-1);
    ui.top.title = "PopMenu Preferences";
    ui.top.isMinimized = true;
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 5);
    ui.top.isMinimized = false;
    ui.frame.x -= 30;
    ui.wheel(1);
    assert.equal(numbers(ui)[0], 4);
    ui.click("Search Actions…");
    ui.submit(0, "example.org");
    ui.flush();
    ui.wheel(-1);
    assert.ok(ui.texts().includes("Site 2") && !ui.texts().includes("Site 1"));
    ui.send(1, ui.at(1)); ui.send(3, ui.at(5)); ui.send(2, ui.at(5));
    assert.equal(ui.writes, 0);
});

for (const [from, to] of [[30, 2], [2, 40]]) {
    test(`events: drag ${from} → ${to} across edges commits once on release`, t => {
        const ui = gestureWindow(t, { pinnedActionIds: ["openmail"] });
        if (from === 30) scrollToEnd(ui);
        const edge = ui.at(from === 30 ? 0.6 : 13.4);
        ui.send(1, ui.at(from === 30 ? 3 : 2));
        ui.send(3, edge);
        const timer = ui.timers.find(timer => timer.interval === 0.14 && !timer.stopped);
        assert.ok(timer);
        assert.equal(ui.taps, 1);
        for (let i = 0; i < 30; i++) timer.fn();
        assert.equal(numbers(ui)[0], from === 30 ? 1 : 28);
        const drop = from === 30 ? ui.at(1.8) : edge;
        ui.send(3, drop);
        assert.equal(ui.writes, 0);
        assert.ok(ui.texts().some(s => s.includes(`${from} → ${to}`)));
        ui.send(2, drop);
        ui.send(2, drop);
        assert.equal(ui.writes, 1);
        assert.equal(ui.settings.actionOrder[to - 1], from === 30 ? "custom:11" : "openmail");
        assert.deepEqual(ui.settings.pinnedActionIds, ["openmail"]);
        assert.ok(timer.stopped);
        assert.equal(ui.reads, 0);
    });
}

for (const [row, position] of [[4.8, 4], [5.2, 5]]) {
    test(`events: line at row ${row} inserts the second action at ${position}`, t => {
        const ui = gestureWindow(t);
        ui.send(1, ui.at(2)); ui.send(3, ui.at(row)); ui.send(2, ui.at(row));
        assert.equal(ui.settings.actionOrder?.[position - 1], "openmail");
        assert.equal(ui.writes, 1);
    });
}

test("events: cancel on Escape, outside, lost focus, tab, hide or stop; stale timers cannot commit", t => {
    const ui = gestureWindow(t);
    for (const cancel of [() => ui.send(5, null, { keyCode: 53 }), () => ui.send(3, ui.at(0)),
        () => { ui.top.isFocused = false; }, () => { ui.top.title = "Chooser"; },
        () => ui.click("Appearance & General"), () => ui.window.hide(), () => ui.spoon.stop()]) {
        ui.send(1, ui.at(2)); ui.send(3, ui.at(5));
        const timer = ui.timers.find(timer => timer.interval === 0.14 && !timer.stopped);
        assert.ok(timer);
        cancel();
        ui.send(2, ui.at(5));
        timer.fn();
        assert.ok(timer.stopped);
        assert.equal(ui.writes, 0);
        if (!ui.taps) break;
        ui.top.isFocused = true; ui.top.title = "PopMenu Preferences";
        ui.spoon.openPreferencesWindow(); ui.flush();
    }
    assert.equal(ui.taps, 0);
});

for (const failure of ["null", "exception"]) {
    test(`events: unknown window (${failure}) inside Preferences never starts a selection or reorder`, t => {
        const ui = gestureWindow(t);
        ui.front = { pid: 22, bundleID: "example.editor", isRunning: true, isActive: true };
        hs.window.windowAtPoint = () => {
            if (failure === "exception") throw Error("window lookup unavailable");
            return null;
        };
        const outside = ui.at(2, -30);
        ui.send(1, ui.at(2)); ui.send(3, ui.at(5)); ui.send(2, outside); ui.flush();
        assert.equal(ui.reads, 0);
        assert.equal(ui.writes, 0);
        ui.send(1, outside); ui.send(3, ui.at(5, -30)); ui.send(2, ui.at(5, -30)); ui.flush();
        assert.ok(ui.reads > 0, "outside the frame the editor still receives selection detection");
    });
}

test("events: non-grips and aborted drags never fall through to automatic selection in another app", t => {
    const ui = gestureWindow(t);
    ui.front = { pid: 22, bundleID: "example.editor", isRunning: true, isActive: true };
    for (const x of [38, 240]) {
        ui.send(1, ui.at(2, x)); ui.send(3, ui.at(5)); ui.send(2, ui.at(5, -30)); ui.flush();
        assert.equal(ui.reads, 0);
        assert.equal(ui.writes, 0);
    }
    ui.top = { pid: 22, title: "Editor" };
    ui.send(1, ui.at(2)); ui.send(3, ui.at(5)); ui.send(2, ui.at(5)); ui.flush();
    assert.ok(ui.reads > 0 && ui.preview);
});

test("events: moving within a screen uses relative positions, changing display or size remeasures", t => {
    const ui = gestureWindow(t);
    hs.screen.all = () => [{ frame: thirteenRows }, { frame: { ...thirteenRows, x: -880 } }];
    ui.frame.x += 10;
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 2);
    ui.frame.x -= 880;
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 2, "do not scroll with geometry from another screen");
    ui.flush();
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 3);
    ui.frame.w += 8;
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 3);
    ui.flush();
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 4);
});

for (const invalid of ["duplicate window", "non-finite marker"]) {
    test(`events: ${invalid} disables gestures rather than guessing row positions`, t => {
        const ui = gestureWindow(t);
        const application = hs.ax.applicationElement;
        hs.ax.applicationElement = () => {
            const windows = application().attributeValue("AXWindows");
            if (invalid === "duplicate window") windows.push(windows[0]);
            else windows[0].children()[0].attributeValue("AXPosition").x = NaN;
            return { attributeValue: () => windows };
        };
        ui.window.hide();
        ui.spoon.openPreferencesWindow(); ui.flush();
        ui.wheel(-1);
        assert.equal(numbers(ui)[0], 1);
        assert.ok(ui.texts().some(s => s.includes("arrows")));
        ui.click("Scroll Down");
        assert.equal(numbers(ui)[0], 2);
    });
}

test("events: unavailable AX keeps button navigation and sorting usable", t => {
    const ui = gestureWindow(t);
    ui.window.hide();
    hs.ax.applicationElement = () => { throw Error("unavailable"); };
    ui.spoon.openPreferencesWindow(); ui.flush();
    assert.ok(ui.texts().some(s => s.includes("arrows")));
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 1);
    ui.click("Scroll Down"); ui.click("↑");
    assert.equal(ui.settings.actionOrder[0], "openmail");
});

test("preferences: add edit delete search, preserve invalid drafts and confirm deletion", (t) => {
    const ui = preferences(t);
    general(ui, "Custom Searches");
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
    general(ui, "Custom Searches");
    for (const index of [1, 0]) {
        ui.click("Delete");
        choose(ui, "Manual");
        assert.match(ui.dialog, /Manual/);
        ui.confirm(index);
        assert.equal(ui.settings.customSearches.length, index);
    }
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Actions & Order");
    assert.ok(ui.texts().includes("macOS Shortcuts"));
});

test("preferences: custom searches keep fixed controls, clamp on deletion and reuse unchanged geometry", (t) => {
    const ui = preferences(t, { customSearches: sites(7) }, { x: 0, y: 0, w: 880, h: 568 });
    general(ui, "Custom Searches");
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
        pinnedActionIds: ["copy", "paste", "openlink", "cut", "shortcuts", "dictionary", "bob", "easydict", "word_count"] });
    ui.click("外觀與一般設定");
    openSection(ui, "選單與釘選");
    assert.ok(ui.texts().some(text => text.includes("複製") && text.includes("已停用")));
    ui.click("釘選");
    assert.ok(!ui.chooser.choices.some(item => item.text === "複製"));
    choose(ui, "Site 1");
    assert.equal(ui.buttons("釘選").length, 0);
    assert.ok(ui.texts().some(text => text.includes("取消釘選")));
    assert.equal(ui.buttons("取消釘選").length, 10);
    assert.ok(ui.buttons("取消釘選")[0].size.w >= 96);
    ui.click("↑", 8);
    assert.equal(ui.settings.pinnedActionIds[8], "custom:1");
    ui.click("取消釘選", 8);
    assert.equal(ui.settings.pinnedActionIds.length, 9);
    assert.equal(ui.buttons("釘選").length, 1);
    assert.equal(ui.settings.actionEnabled.copy, false);
});

test("preferences: retired edits, choosers and confirmations cannot mutate or reopen a view", (t) => {
    const saved = { customSearches: sites(7) };
    const ui = preferences(t, saved, { x: 0, y: 0, w: 880, h: 568 });
    general(ui, "Custom Searches");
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
    openSection(ui, "Menu & Pins");
    ui.click("Pin");
    const chooser = ui.chooser;
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    const shown = ui.shown;
    chooser.onSelect(chooser.choices[0]);
    assert.deepEqual(ui.settings, saved);
    assert.equal(ui.shown, shown);
    general(ui, "Custom Searches");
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
    general(ui, "Menu & Pins");
    quick("Site 1");
    assert.ok(ui.texts().includes("Site 1 · Disabled"));
    quick("Enable All Actions");
    assert.ok(ui.texts().includes("Site 1"));
    ui.window.hide();
    quick("Site 1");
    assert.equal(ui.shown, shown);
});

test("context help: clipboard fallback appears on hover, leaving restores converter status", t => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("外觀與一般設定");
    openSection(ui, "浮動按鈕與觸發");
    for (const name of ["自動浮動按鈕", "剪貼簿備援", "按鈕配色", "按鈕圖示", "懸停展開延遲", "自動隱藏時間", "預覽浮動按鈕"]) {
        assert.equal(ui.texts().filter(s => s === name).length, 1);
    }
    const hit = ui.help(1);
    hit.hover(true);
    assert.ok(ui.texts().some(s => s.includes("⌘C") && s.includes("還原")));
    hit.hover(false);
    assert.ok(!ui.texts().some(s => s.includes("⌘C")));
    ui.click("← 返回");
    openSection(ui, "語言與視窗");
    assert.ok(ui.texts().includes("簡繁轉換引擎"));
    const density = ui.help();
    density.hover(true);
    assert.ok(ui.texts().some(s => s.includes("緊湊") && s.includes("精簡")));
    density.hover(false);
    const converter = ui.help(1);
    converter.hover(true);
    assert.ok(ui.texts().some(s => s.includes("優先") && s.includes("OpenCC")));
    converter.hover(false);
    assert.ok(ui.texts().some(s => s.includes("未偵測到 OpenCC")));
    ui.click("← 返回");
    assert.equal(ui.buttons("說明").length, 0);
    assert.equal(ui.settings.enabled, undefined);
});

test("menu and pins: fixed controls and pin count follow moves across a short page", t => {
    const pins = ["copy", "paste", "openmail", "cut", "openlink", "shortcuts", "dictionary", "bob", "easydict", "word_count"];
    const ui = preferences(t, { uiDensity: "standard", pinnedActionIds: pins, actionOrder: ["copy", "paste"] }, smallScreen);
    general(ui, "Menu & Pins");
    const mode = ui.buttons("Compact")[0];
    assert.ok(ui.texts().includes("Pinned Actions (10/10)"));
    assert.equal(ui.buttons("Pin").length, 0);
    assert.equal(ui.buttons("Unpin").length, 5);
    ui.click("↓", 4);
    assert.ok(ui.texts().includes("Open Link"));
    assert.equal(ui.buttons("Unpin").length, 5);
    assert.equal(ui.buttons("Compact")[0], mode);
    mode.press();
    assert.equal(ui.settings.menuMode, "compact");
    assert.deepEqual(ui.settings.pinnedActionIds, ["copy", "paste", "openmail", "cut", "shortcuts", "openlink", ...pins.slice(6)]);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 2), ["copy", "paste"]);
    ui.click("Unpin");
    assert.ok(ui.texts().includes("Pinned Actions (9/10)"));
    assert.equal(ui.buttons("Previous").length, 1);
    ui.click("Pin"); choose(ui, "Open Link");
    assert.ok(ui.texts().includes("Pinned Actions (10/10)"));
});

test("menu mode survives density changes and reopening without affecting pins", t => {
    const ui = preferences(t, { language: "zh-Hant", pinnedActionIds: ["paste"] });
    ui.click("外觀與一般設定");
    openSection(ui, "選單與釘選");
    ui.click("精簡");
    assert.equal(ui.settings.menuMode, "compact");
    ui.click("← 返回");
    openSection(ui, "語言與視窗");
    ui.click("標準");
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    ui.click("外觀與一般設定");
    openSection(ui, "選單與釘選");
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
    general(ui, "Custom Searches");
    ui.click("Add");
    ui.submit(0, "Docs");
    ui.submit(0, "https://example.org/search?q={text}");
    ui.click("Actions & Order");
    const row = actionRow(ui, "Docs");
    const original = ui.settings.actionOrder.indexOf("custom:1");
    ui.click("Off", row);
    ui.click("↑", row);
    general(ui, "Menu & Pins");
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
    general(ui, "Backup & Updates");
    ui.click("Export");
    finish("/example/settings.json");
    await finishCommand();
    assert.deepEqual(JSON.parse(backup), expected);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.deepEqual(ui.settings.customSearches, []);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.equal(ui.settings.menuMode, "full");
    assert.equal(ui.settings.actionOrder[3], "search");
    assert.equal(ui.settings.actionEnabled.search, true);
    general(ui, "Backup & Updates");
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
    general(ui, "Custom Searches");
    ui.click("Edit…");
    ui.submit(0, "Retired");
    const pending = ui.submit;
    const replacement = { id: "custom:5", name: "New", urlTemplate: "https://docs.example.org/{text}" };
    const load = async fields => {
        general(ui, "Backup & Updates");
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
    assert.equal(ui.settings.actionOrder.length, 19);
});

test("backup: import preserves the pinned legacy search and its disabled state", async t => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    const legacy = { ...sites(1)[0], name: "Copy Local Time" };
    const fields = { customSearches: [legacy], pinnedActionIds: ["hex_rgb", "unix_local", legacy.id], actionOrder: [legacy.id, "hex_rgb", "unix_local"],
        actionEnabled: { [legacy.id]: false, hex_rgb: true, unix_local: false } };
    hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify(fields) }) };
    general(ui, "Backup & Updates");
    ui.click("Import");
    finish("/example/legacy.json");
    await finishCommand();
    assert.deepEqual(ui.settings.customSearches, [legacy]);
    assert.deepEqual(ui.settings.pinnedActionIds, [legacy.id]);
    assert.equal(ui.settings.actionEnabled[legacy.id], false);
    assert.equal(ui.settings.actionOrder[0], legacy.id);
    assert.ok(!ui.settings.actionOrder.includes("unix_local"));
    assert.ok(!Object.hasOwn(ui.settings.actionEnabled, "unix_local"));
    assert.ok(!Object.hasOwn(ui.settings.actionEnabled, "hex_rgb"));
    ui.click("Actions & Order");
    assert.ok(ui.texts().includes(legacy.name));
});

test("backup: late import cannot replace a newer edit after leaving the page", async (t) => {
    const ui = preferences(t, { customSearches: sites(1) });
    const finish = mockFileDialog();
    let resolveRead;
    hs.osascript = { javascript: () => new Promise(resolve => { resolveRead = resolve; }) };
    general(ui, "Backup & Updates");
    ui.click("Import");
    finish("/example/old.json");
    await finishCommand();
    general(ui, "Custom Searches");
    ui.click("Edit…");
    ui.submit(0, "Newer");
    ui.submit(0, "https://example.org/{text}");
    resolveRead({ success: true, result: '{"customSearches":[]}' });
    await finishCommand();
    assert.equal(ui.settings.customSearches[0]?.name, "Newer");
    assert.ok(ui.texts().includes("Newer · example.org"));
});
