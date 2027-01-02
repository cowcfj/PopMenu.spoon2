const test = require("node:test");
const assert = require("node:assert/strict");
const { createPreferencesView, preferencesLayout } = require("../PopMenu.spoon2/prefs.js");
const spoonPath = require.resolve("../PopMenu.spoon2/init.js");

// HSUIWindow is a single builder: modifiers apply to the current element, not a saved view.
function preferences(t, settings = {}, screen = { x: 0, y: 25, w: 1280, h: 800 }, controller, commands) {
    const previous = { hs: globalThis.hs, HSColor: globalThis.HSColor, HSFont: globalThis.HSFont, HSImage: globalThis.HSImage, HSSize: globalThis.HSSize, HSPoint: globalThis.HSPoint };
    const cached = require.cache[spoonPath];
    delete require.cache[spoonPath];
    const signal = (value) => ({ value, set(next) { ui.signalWrites++; this.value = next; } });
    const ui = { signalWrites: 0, created: 0, shown: 0, hidden: 0, destroyed: 0, settings };
    let elements = [];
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
        level(value) { this.windowLevel = value; return this; }, onShow(fn) { this.didShow = fn; return this; }, onHide(fn) { this.didHide = fn; return this; },
        vstack(fn) { return stack("vertical", fn); }, hstack(fn) { return stack("horizontal", fn); },
        button(label) { return add("button", label); }, text(label) { return add("text", label); },
        rectangle() { return add("rectangle"); }, spacer() { return add("spacer"); },
        onHover(fn) { current.hover = fn; return this; },
        onClick(fn) { current.press = fn; return this; }, frame(size) { current.size = size; return this; },
        fill(color) { current.fill = color; return this; }, cornerRadius(radius) { current.radius = radius; return this; },
        spacing(n) { current.gap = n; return this; }, padding(n) { current.padding = n; return this; },
        image(icon) { return add("image", icon); }, resizable() { return this; }, aspectRatio() { return this; },
        zstack(fn) { return stack("layer", fn); },
        font(size) { current.font = size; return this; }, foregroundColor(value) { current.foreground = value; return this; }, opacity() { return this; },
        getFrame() { return this.bounds || ui.frame; },
        setFrame(frame) { this.bounds = frame; if (ui.window === this) ui.frame = frame; },
        show() {
            assert.ok(!this.disposed, "show() after destroy()");
            ui.window = this;
            ui.frame = this.bounds;
            elements = this.elements;
            ui.shown++; this.didShow?.(); return this;
        },
        hide() { ui.hidden++; this.didHide?.(); },
        onDestroy(fn) { this.didDestroy = fn; return this; },
        destroy() { this.disposed = true; ui.destroyed++; this.didDestroy?.(); },
    };
    globalThis.HSColor = { hex: signal };
    globalThis.HSFont = { system: (size) => size };
    globalThis.HSSize = class { constructor(w, h) { this.w = w; this.h = h; } };
    function image(name) {
        return { value: name, set(other) { ui.signalWrites++; this.value = other.value; } };
    }
    globalThis.HSImage = { fromSymbol: image, fromAppBundle: image, fromPath: image };
    globalThis.hs = {
        userdefaults: { get: () => structuredClone(ui.settings), set: (_, value) => { ui.settings = structuredClone(value); } },
        hostinfo: { interfaceStyle: () => screen.interfaceStyle || "light" },
        screen: { main: () => ({ frame: screen }) },
        mouse: { absolutePosition: () => ({ x: 50, y: 50 }), getCurrentScreen: () => null },
        timer: { doAfter() { return { stop() {} }; } },
        canvas: { create: () => ({
            minimumTextSize({ textSize }, text) {
                return { w: Array.from(text).reduce((sum, ch) => sum + textSize * (ch.charCodeAt(0) < 128 ? 0.52 : 1), 0) };
            },
            imageFromCanvas() { return image(this.parts || ""); }, level() {}, behaviorList() {}, clickActivating() {}, appendElements() {}, mouseCallback() {},
            replaceElements(items) { this.parts = items; if (items[1]?.id === "pill") ui.paint = items; }, setFrame() {}, show() { ui.preview = true; }, hide() {}, destroy() {},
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
                elements = [];
                ui.created++;
                ui.frame = frame;
                window = { ...window, elements, bounds: { ...frame }, disposed: false, didShow: null, didHide: null, didDestroy: null };
                ui.window = window;
                return window;
            }, string: signal,
            webview() { assert.fail("WebView must not be used"); },
            dialog(title) { ui.dialog = title; return { buttons(labels) { ui.dialogButtons = labels; return this; }, onButton(fn) { ui.confirm = fn; return this; }, show() {} }; },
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
    ui.icons = () => ui.nodes("image").filter(n => typeof n.label.value === "string" && n.label.value !== "info.circle");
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
        hs.ui.window({ w: 660, h: 780 });
        const view = createPreferencesView(window, controller, commands, undefined, {
            tab: "general", section: "customActions", category: "actions",
        });
        view.refresh("");
        window.show();
    } else {
        spoon.init();
        spoon.openPreferencesWindow();
    }
    return ui;
}

test("preferences: bound sidebar and window size for long action lists", () => {
    const screen = { x: 0, y: 0, w: 1920, h: 984 };
    const layout = (language, uiFontSize = 14) => preferencesLayout(screen, 35, { language, uiFontSize });
    const zh = layout("zh-Hant");
    assert.equal(zh.sidebarWidth, 204);
    assert.ok(zh.frame.h >= 650 && zh.frame.h <= 730);
    assert.equal(layout("en").sidebarWidth, zh.sidebarWidth);
    assert.ok(layout("zh-Hant", 18).sidebarWidth > zh.sidebarWidth);
    assert.equal(zh.frame.w, zh.sidebarWidth + 1 + zh.contentWidth);
});

test("preferences: bound long row labels and expose the complete text on hover", t => {
    const id = "com.example." + "longname".repeat(10);
    const ui = preferences(t, { autoBadgeExcludedApps: [id] });
    ui.click("Excluded Apps");
    const row = ui.nodes("text").find(n => n.label.value.startsWith("com.example."));
    assert.ok(row && row.label.value.endsWith("…") && row.size.w > 0);
    const help = ui.help(ui.buttons("Help").length - 1);
    help.hover(true);
    assert.ok(ui.texts().includes(id));
    help.hover(false);
    assert.ok(!ui.texts().includes(id));
});

test("preferences: a switch updates only changed signals without rescanning AX", t => {
    const ui = gestureWindow(t);
    const timers = ui.timers.length;
    ui.signalWrites = 0;
    ui.click("Off");
    assert.ok(ui.signalWrites > 0 && ui.signalWrites <= 10, `${ui.signalWrites} native writes`);
    assert.equal(ui.timers.length, timers);
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 2);
});

const smallScreen = { x: 0, y: 25, w: 880, h: 568 };
const mediumScreen = { ...smallScreen, h: 688 };

test("preferences: sidebar shows six navigation items and highlights only the active item", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    const labels = ["動作與排序", "介面與語言", "浮動按鈕", "自訂動作與搜尋", "排除 App", "備份與更新"];
    for (const label of labels) assert.equal(ui.buttons(label).length, 1, `missing sidebar item: ${label}`);
    const active = ui.buttons("動作與排序")[0];
    const inactive = ui.buttons("介面與語言")[0];
    const selectedFill = active.fill.value;
    assert.notEqual(selectedFill, inactive.fill.value);
    ui.click("介面與語言");
    assert.equal(ui.buttons("介面與語言")[0].fill.value, selectedFill);
    assert.notEqual(ui.buttons("動作與排序")[0].fill.value, selectedFill);
});

test("preferences: the sidebar marks the current page and reveals full labels in narrow windows", t => {
    const ui = preferences(t, { uiFontSize: 18 }, { ...smallScreen, w: 568 });
    const actions = ui.buttons("Actions & Order")[0];
    const custom = ui.buttons("Custom Actions & Search")[0];
    const mark = button => ui.children(button.parent).find(n => n.kind === "rectangle")?.fill.value;
    assert.ok(mark(actions) && mark(actions) !== "clear");
    assert.equal(mark(custom), "clear");
    custom.hover(true);
    assert.ok(ui.texts().includes("Custom Actions & Search"));
    custom.hover(false);
    assert.ok(!ui.texts().includes("Custom Actions & Search"));
    custom.press();
    assert.equal(mark(ui.buttons("Actions & Order")[0]), "clear");
    assert.notEqual(mark(ui.buttons("Custom Actions & Search")[0]), "clear");
});

test("preferences: sidebar opens sections directly and retires old page state", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("自訂動作與搜尋");
    assert.ok(ui.texts().includes("自訂動作與搜尋"));
    assert.equal(ui.buttons("設定…").length, 0);
    ui.click("浮動按鈕");
    assert.ok(ui.texts().includes("浮動按鈕"));
    assert.equal(ui.buttons("新增動作").length, 0);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.buttons("動作與排序").length, 1);
    assert.ok(numbers(ui).length >= 1);
});

test("language layout: stable geometry across the 600 pt breakpoint", t => {
    for (const w of [568, 761, 766, 767, 1280]) for (const h of [568, 800]) {
        for (const uiFontSize of [12, 14, 18]) {
            const screen = { ...smallScreen, w, h };
            const layout = language => preferencesLayout(screen, 19, { language, uiFontSize });
            const en = layout("en");
            assert.deepEqual(layout("zh-Hant"), en);
            assert.equal(en.stacked, en.contentWidth < 600);
        }
    }
    for (const language of ["en", "zh-Hant"]) {
        const ui = preferences(t, { language, uiFontSize: 18 });
        const zh = language === "zh-Hant";
        const actions = ui.window;
        assert.equal(ui.buttons(zh ? "往下" : "Scroll Down")[0].size.w, 138);
        ui.click(zh ? "介面與語言" : "Interface & Language");
        const settings = ui.window;
        const button = ui.buttons("English")[0];
        ui.click(zh ? "English" : "繁體中文");
        assert.equal(ui.window, settings);
        assert.equal(ui.buttons("English")[0], button);
        ui.click(zh ? "繁體中文" : "English");
        ui.click(zh ? "動作與排序" : "Actions & Order");
        assert.equal(ui.window, actions);
        assert.equal(ui.created, 2);
    }
});

test("preferences: sidebar layout keeps content width at 568 and 800 pt", () => {
    for (const width of [568, 800]) {
        const layout = preferencesLayout({ x: 0, y: 25, w: width, h: 800 }, 19, { uiFontSize: 14 });
        assert.ok(Number.isFinite(layout.sidebarWidth));
        assert.ok(Number.isFinite(layout.contentWidth));
        assert.ok(layout.sidebarWidth >= 140 && layout.sidebarWidth <= 180);
        assert.ok(layout.contentWidth >= 360);
        assert.ok(layout.key.includes(String(layout.sidebarWidth)));
    }
});

test("preferences: general pages render grouped surfaces with stable row backgrounds", (t) => {
    const ui = preferences(t);
    ui.click("Interface & Language");
    assert.ok(ui.texts().includes("Interface"));
    assert.ok(ui.texts().includes("Window & Menu"));
    assert.ok(ui.texts().includes("Text Conversion"));
    const group = surfaceForText(ui, "Interface");
    const language = surfaceForText(ui, "Interface Language");
    const font = surfaceForText(ui, "Interface Text Size");
    assert.notEqual(group, "clear");
    assert.notEqual(language, "clear");
    assert.equal(language, font);
    assert.notEqual(group, language);
    ui.click("Floating Badge");
    assert.ok(ui.texts().includes("Behavior"));
    assert.ok(ui.texts().includes("Button Appearance"));
    assert.ok(ui.texts().includes("Timing"));
    assert.equal(surfaceForText(ui, "Auto Floating Badge"), surfaceForText(ui, "Clipboard Fallback"));
    assert.notEqual(surfaceForText(ui, "Behavior"), surfaceForText(ui, "Auto Floating Badge"));
});

test("appearance cache: switching and reopening use the current palette", t => {
    const screen = { ...smallScreen, interfaceStyle: "light" };
    const ui = preferences(t, { customSearches: sites(30) }, screen);
    ui.click("Search Actions…");
    ui.submit(0, "example.org");
    ui.click("Scroll Down");
    screen.interfaceStyle = "dark";
    ui.click("Interface & Language");
    assert.equal(surfaceForText(ui, "Interface"), "#2C2C2E");
    assert.equal(surface(ui, ui.buttons("English")[0]), "#126BCD");
    assert.equal(ui.destroyed, 1);
    ui.click("Actions & Order");
    assert.equal(ui.buttons("Actions & Order")[0].fill.value, "#126BCD");
    assert.ok(ui.texts().includes("Site 2") && !ui.texts().includes("Site 1"));
    ui.click("Floating Badge");
    assert.equal(ui.created, 3);
    screen.interfaceStyle = "light";
    ui.click("Interface & Language");
    assert.equal(surfaceForText(ui, "Interface"), "#FFFFFF");
    assert.equal(surface(ui, ui.buttons("English")[0]), "#0863CC");
    assert.equal(ui.destroyed, 3);
    ui.click("Actions & Order");
    ui.window.hide();
    screen.interfaceStyle = "dark";
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.buttons("Actions & Order")[0].fill.value, "#126BCD");
    assert.equal(ui.destroyed, 5);
    assert.equal(ui.buttons("Search Actions…").length, 1);
});

test("text roles: ink and muted follow appearance", t => {
    for (const [interfaceStyle, ink, muted] of [["light", "#20324A", "#667085"], ["dark", "#F1F4FA", "#A8A8B0"]]) {
        const ui = preferences(t, {}, { ...smallScreen, interfaceStyle });
        const color = label => ui.nodes("text").find(n => n.label.value === label)?.foreground;
        assert.equal(color("Actions & Order"), ink);
        assert.equal(color("Open Link"), ink);
        assert.equal(color("1"), muted);
        ui.click("Interface & Language");
        for (const label of ["Interface", "Interface Language", "14 pt"]) assert.equal(color(label), ink, label);
        assert.equal(color("Language, text size and density"), muted);
        ui.click("Floating Badge");
        assert.equal(ui.buttons("Amber")[0].foreground.value, "#20324A");
        assert.equal(ui.buttons("✓ Blue")[0].foreground.value, "#FFFFFF");
        assert.equal(ui.buttons("Noir")[0].foreground.value, "#FFFFFF");
        ui.click("Excluded Apps");
        assert.equal(color("No apps excluded yet"), muted);
    }
});

test("preferences: surface roles stay consistent in light and dark mode", (t) => {
    for (const [interfaceStyle, group, row, divider] of [
        ["light", "#FFFFFF", "#FAFAFB", "#D8D8DE"], ["dark", "#2C2C2E", "#323236", "#52525A"],
    ]) {
        const ui = preferences(t, {}, { ...smallScreen, interfaceStyle });
        ui.click("Interface & Language");
        for (const label of ["Interface", "Window & Menu"]) assert.equal(surfaceForText(ui, label), group);
        for (const label of ["Interface Language", "Show Menu Bar Icon"]) assert.equal(surfaceForText(ui, label), row);
        assert.ok(ui.dividers().every(line => (line.fill.value ?? line.fill) === divider));
        ui.click("Backup & Updates");
        assert.equal(surfaceForText(ui, "Updates"), group);
        assert.equal(surfaceForText(ui, "Check for Updates…"), row);
    }
});

test("preferences: setting controls stay aligned inside grouped rows at 12 and 18 pt", (t) => {
    for (const uiFontSize of [12, 18]) {
        const ui = preferences(t, { uiFontSize }, smallScreen);
        ui.click("Interface & Language");
        for (const label of ["Interface Language", "Interface Text Size", "Interface Density", "Show Menu Bar Icon", "Chinese Converter"]) {
            assert.ok(labelSpace(ui, label) >= 96, `${label} is too close to the control column at ${uiFontSize}pt`);
        }
    }
});


test("preferences: custom actions and searches keep category controls in one grouped surface", (t) => {
    const ui = preferences(t, { customSearches: sites(1), enabledShortcuts: [{ id: "a", name: "Local" }] });
    ui.click("Custom Actions & Search");
    const category = ui.buttons("Search (1)")[0];
    for (const [header, prefix, add] of [["Custom Actions (1)", "Local ·", "Add Action"], ["Custom Searches (1)", "Site 1 ·", "Add Search"]]) {
        assert.equal(surfaceForText(ui, header), "#FFFFFF");
        assert.equal(surfaceForText(ui, "Category"), "#FFFFFF");
        for (const label of ["Manage", "Action Packs", ui.texts().find(text => text.startsWith(prefix))]) {
            assert.equal(surfaceForText(ui, label), "#FAFAFB");
        }
        assert.equal(ui.buttons(add).length, 1);
        assert.equal(ui.buttons("Import").length, 1);
        ui.click("Select");
        assert.ok(ui.texts().includes("0 selected"));
        ui.click("Select All");
        assert.equal(surfaceForText(ui, add === "Add Action" ? "Share shortcuts in the Shortcuts app" : "Selected items"), "#FAFAFB");
        assert.equal(ui.buttons("Delete").length, 1);
        category.press();
    }
});

test("preferences: excluded apps keep fixed controls above the grouped list", (t) => {
    const ui = preferences(t, { autoBadgeExcludedApps: ["com.example.one"] });
    ui.click("Excluded Apps");
    assert.ok(ui.texts().includes("Excluded Apps (1)"));
    assert.equal(ui.buttons("Choose").length, 1);
    assert.equal(ui.buttons("Add").length, 1);
    assert.equal(surfaceForText(ui, "Excluded Apps (1)"), "#FFFFFF");
    for (const label of ["Choose Running App…", "Add Bundle ID…", "com.example.one"]) {
        assert.equal(surfaceForText(ui, label), "#FAFAFB");
    }
    ui.click("Remove");
    assert.equal(surfaceForText(ui, "No apps excluded yet"), "#FAFAFB");
});

test("preferences: grouped list surfaces survive paging and keep fixed controls stable", (t) => {
    const ids = Array.from({ length: 17 }, (_, i) => `com.example.item${i}`);
    const ui = preferences(t, { autoBadgeExcludedApps: ids }, smallScreen);
    ui.click("Excluded Apps");
    const choose = ui.buttons("Choose")[0];
    const add = ui.buttons("Add")[0];
    ui.click("Next");
    assert.equal(ui.buttons("Choose")[0], choose);
    assert.equal(ui.buttons("Add")[0], add);
    assert.equal(surfaceForText(ui, "Excluded Apps (17)"), "#FFFFFF");
    assert.equal(surfaceForText(ui, "com.example.item6"), "#FAFAFB");
});

test("preferences: grouped list surfaces retire pending import and deletion when navigating", async t => {
    const ui = preferences(t, { customSearches: sites(9) }, smallScreen);
    const before = structuredClone(ui.settings);
    ui.click("Custom Actions & Search");
    const add = ui.buttons("Add Search")[0];
    ui.click("Next");
    assert.equal(ui.buttons("Add Search")[0], add);
    assert.equal(surfaceForText(ui, "Custom Searches (9)"), "#FFFFFF");
    ui.click("Select"); ui.click("Select All"); ui.click("Delete");
    const stale = ui.confirm;
    ui.click("Actions (0)"); stale(0);
    assert.equal(surfaceForText(ui, "No custom actions yet"), "#FAFAFB");
    await previewPack(ui);
    assert.equal(surfaceForText(ui, "Review Import"), "#FFFFFF");
    ui.click("Cancel");
    const finish = mockFileDialog();
    ui.click("Import"); ui.click("Excluded Apps");
    finish("/example/mixed.popmenu.json"); await finishCommand();
    assert.equal(surfaceForText(ui, "Excluded Apps (0)"), "#FFFFFF");
    assert.equal(ui.buttons("Apply").length, 0);
    assert.deepEqual(ui.settings, before);
});

function numbers(ui) {
    return ui.texts().filter(s => /^\d+$/.test(s)).map(Number);
}

function rowSlot(text) {
    let slot = text.parent;
    while (slot && !(slot.kind === "layer" && slot.size?.w === "fill")) slot = slot.parent;
    return slot;
}

function surfaceForText(ui, label) {
    const text = ui.nodes("text").find(node => node.label.value === label);
    assert.ok(text, `Missing text: ${label}`);
    const backdrop = ui.children(rowSlot(text)).find(node => node.kind === "rectangle" && node.size?.w !== "fill");
    assert.ok(backdrop, `Missing surface for ${label}`);
    return backdrop.fill.value;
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
        assert.equal(ui.buttons("↓").length, numbers(ui).length - (ui.buttons("往下").length ? 0 : 1));
        assert.ok(!ui.texts().some(s => /情境自動|^動作$|^已(開啟|關閉)$/.test(s)));
        assert.ok(ui.frame.y >= 25 && ui.frame.y + ui.frame.h <= h + 25);
        assert.ok(ui.frame.x >= -1280 && ui.frame.x + ui.frame.w <= 0);
        for (const button of ui.buttons("開啟")) assert.ok(button.size.h >= 24);
        assert.equal(ui.help().size.w, 36);
        assert.ok(ui.help().size.h <= ui.buttons("開啟")[0].size.h);
        const row = actionRow(ui, "字典查詢");
        ui.click("↓", row);
        const index = ui.settings.actionOrder.indexOf("dictionary");
        assert.equal(ui.settings.actionOrder[index - 1], "zh_convert");
        assert.ok(ui.texts().indexOf("簡繁轉換器") < ui.texts().indexOf("字典查詢"));
        ui.click("↑", ui.buttons("↑").length - (numbers(ui).at(-1) - index));
        assert.equal(ui.settings.actionOrder[index - 1], "dictionary");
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
    assert.equal(ui.buttons("↓").length, 10);
    ui.click("Search Actions…");
    ui.submit(0, "zz-not-found");
    assert.ok(ui.texts().includes("0 matches"));
    assert.equal(ui.icons().length, 0);
    ui.click("Clear Search");
    assert.ok(ui.texts().includes("Cut"));
});

test("preferences: sidebar destinations open directly with plain numeric text", (t) => {
    const ui = preferences(t);
    assert.ok(!ui.texts().includes("General"));
    assert.equal(ui.buttons("Search Actions…").length + ui.buttons("Enable All").length, 2);
    const sections = [
        ["Interface & Language", "Interface & Language"], ["Floating Badge", "Floating Badge"],
        ["Custom Actions & Search", "Custom Actions & Search"], ["Excluded Apps", "Excluded Apps"],
        ["Backup & Updates", "Backup & Updates"],
    ];
    for (const [navigation, title] of sections) {
        ui.click(navigation);
        assert.ok(ui.texts().includes(title));
        assert.equal(ui.buttons("Configure…").length, 0);
        if (title === "Interface & Language") {
            assert.equal(ui.buttons("14 pt").length, 0);
            ui.click("+");
            assert.ok(ui.texts().includes("15 pt"));
            ui.click("−");
            assert.equal(ui.settings.uiFontSize, 14);
        }
    }
});
test("preferences chooser uses Hammerspoon 2 properties and omits already excluded apps", (t) => {
    const ui = preferences(t, { autoBadgeExcludedApps: ["com.example.excluded"] });
    ui.click("Interface & Language");
    ui.click("Excluded Apps");
    ui.click("Choose");
    assert.equal(ui.chooser.searchSubText, true);
    assert.equal(ui.chooser.placeholder, "Search running apps");
    assert.equal(ui.chooser.shown, true);
    assert.equal(ui.chooser.choices[0].image?.value, "com.example.allowed");
    assert.deepEqual(ui.chooser.choices.map(({ bundleID }) => bundleID), ["com.example.allowed"]);
    ui.chooser.onSelect(ui.chooser.choices[0]);
    assert.deepEqual(ui.settings.autoBadgeExcludedApps, ["com.example.excluded", "com.example.allowed"]);
});

test("empty exclusions: full message near the breakpoint and no stale action", t => {
    for (const w of [766, 767, 800]) for (const language of ["en", "zh-Hant"]) {
        const ui = preferences(t, { language, uiFontSize: 18, autoBadgeExcludedApps: ["com.example.one"] }, { ...smallScreen, w });
        const zh = language === "zh-Hant";
        ui.click(zh ? "排除 App" : "Excluded Apps");
        const remove = ui.buttons(zh ? "移除" : "Remove")[0];
        remove.press();
        const empty = zh ? "尚未排除任何 App" : "No apps excluded yet";
        assert.ok(ui.texts().includes(empty), `${w} pt: ${empty}`);
        assert.ok(ui.texts().includes(zh ? "已排除的 App（0）" : "Excluded Apps (0)"));
        assert.equal(ui.buttons(zh ? "選擇" : "Choose").length, 1);
        const saved = ui.settings;
        remove.press();
        assert.equal(ui.settings, saved);
        ui.click(zh ? "加入" : "Add");
        ui.submit(0, "com.example.two");
        assert.ok(!ui.texts().includes(empty));
        assert.deepEqual(ui.settings.autoBadgeExcludedApps, ["com.example.two"]);
    }
});

test("preferences: exclusions separate the two actions from a live count and empty state", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("介面與語言");
    const baseline = ui.dividers().length;
    ui.click("排除 App");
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
    ui.click("介面與語言");
    assert.equal(ui.dividers().length, baseline);
    assert.ok(!ui.texts().some(s => s.includes("已排除的 App") || s.includes("尚未排除")));
});

test("preferences: only app IDs page; controls stay put and removing the last item clamps the page", (t) => {
    const ids = Array.from({ length: 17 }, (_, i) => `com.example.item${i}`);
    const ui = preferences(t, { autoBadgeExcludedApps: ids, uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    ui.click("Interface & Language");
    ui.click("Excluded Apps");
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
    ui.click("Interface & Language");
    ui.click("繁體中文");
    assert.equal(ui.settings.language, "zh-Hant");
    assert.equal(ui.buttons("繁體中文").length, 1);
    assert.ok(ui.texts().some(text => text.includes("未偵測到 OpenCC")));
    ui.click("介面與語言");
    assert.equal(ui.buttons("介面與語言").length, 1);
    assert.equal(ui.created, 2, "language changes reuse the settings tree");
    const localized = ui.window;
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.notEqual(ui.window, localized);
    assert.equal(ui.created, 2);
    assert.equal(ui.shown, 3);
    assert.equal(ui.destroyed, 0);
    assert.ok(ui.texts().indexOf("貼上") < ui.texts().indexOf("複製"));
    assertActionList(ui);
    ui.spoon.stop();
    assert.equal(ui.destroyed, 2);
});


test("stacked auto: fits the interface groups when space permits", t => {
    const screen = { ...smallScreen, w: 568, h: 800 };
    const ui = preferences(t, { uiFontSize: 14 }, screen);
    ui.click("Interface & Language");
    assert.equal(ui.buttons("OpenCC").length, 1);
    assert.equal(ui.buttons("Next").length, 0);
    assert.ok(ui.frame.h <= screen.h);
    for (const [uiDensity, pitch] of [["auto", 62], ["standard", 64], ["compact", 56]]) {
        const layout = preferencesLayout(screen, 19, { uiDensity });
        assert.equal(layout.rowHeight + layout.gap, pitch);
        assert.ok(layout.rowHeight / 2 >= 24);
    }
});

test("stacked auto: short screens retain exclusion controls after deleting the last page", t => {
    const ui = preferences(t, { uiFontSize: 18, autoBadgeExcludedApps: ["com.a.one", "com.b.two"] }, { ...smallScreen, w: 568 });
    ui.click("Excluded Apps");
    const add = ui.buttons("Add")[0];
    ui.click("Next");
    assert.ok(ui.texts().includes("com.b.two"));
    ui.click("Remove");
    assert.equal(ui.buttons("Add")[0], add);
    assert.equal(ui.buttons("Previous").length, 0);
    assert.ok(ui.texts().includes("com.a.one"));
    assert.ok(ui.frame.h <= 568);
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

function artwork(ui, button) {
    return ui.children(button.parent.parent)[0].label.value || [];
}

function surface(ui, button) {
    const x = ui.children(button.parent).indexOf(button) * button.size.w + 1;
    return artwork(ui, button).find(part => part.frame.x === x && part.roundedRectRadii.xRadius === 6)?.fillColor || "clear";
}

function assertSegmentFrame(ui, button, count) {
    const parts = artwork(ui, button);
    const width = button.size.w, height = button.size.h;
    assert.deepEqual(parts[0].frame, { x: 0, y: 0, w: width * count, h: height });
    assert.ok(parts[0].roundedRectRadii.xRadius > 0);
    for (let i = 1; i < count; i++) {
        const joint = i * width;
        const covers = x => parts.slice(1).findLast(p => p.frame.x <= x && x < p.frame.x + p.frame.w);
        assert.equal(covers(joint - 1), undefined, "one point of rim separates adjacent segments");
        for (const [side, x] of [[i - 1, joint - 2], [i, joint]]) {
            const piece = covers(x);
            assert.equal(piece.roundedRectRadii.xRadius, 0);
            assert.equal(piece.frame.h, height - 2);
            assert.equal(piece.fillColor, surface(ui, ui.children(button.parent)[side]));
        }
    }
}

test("preferences: sidebar reset keeps the selected destination and can return to actions", (t) => {
    const ui = preferences(t);
    const actions = ui.buttons("Actions & Order")[0];
    const active = actions.fill.value;
    ui.click("Backup & Updates");
    assert.equal(ui.buttons("Backup & Updates")[0].fill.value, active);
    assert.notEqual(ui.buttons("Actions & Order")[0].fill.value, active);
    ui.click("Reset Defaults"); ui.confirm(0);
    assert.ok(ui.texts().includes("Backup & Updates"));
    ui.click("Actions & Order");
    assert.equal(actions.fill.value, active);
    assertActionList(ui);
    assert.equal(ui.buttons("← General").length, 0);
});

test("preferences: compact mode and font change resize immediately without losing navigation", (t) => {
    const ui = preferences(t, { uiDensity: "invalid" }, { x: 0, y: 25, w: 1440, h: 988 });
    const first = ui.frame;
    ui.click("Interface & Language");
    ui.click("+");
    assert.equal(ui.settings.uiDensity, "auto");
    const font = () => ui.nodes("text").find(n => n.label.value === "Interface Language")?.font;
    assert.equal(font(), 15);
    ui.click("Compact");
    assert.equal(ui.settings.uiDensity, "compact");
    assert.ok(ui.frame.h < preferencesLayout({ x: 0, y: 25, w: 1440, h: 988 }, 15, { uiDensity: "standard", uiFontSize: 15 }).frame.h);
    assert.equal(ui.frame.x, first.x);
    assert.equal(ui.frame.y, first.y);
    assert.equal(font(), 15);
    const created = ui.created;
    ui.click("Compact");
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, created + 1);
    assertActionList(ui);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.equal(ui.settings.uiDensity, "auto");
    assert.equal(ui.frame.h, first.h);
    assert.equal(ui.nodes("text").find(n => n.label.value === "Copy").font, 14);
});

test("preferences: app icons follow the target across rows and reordering", t => {
    const customActions = ["bob.translate", "easydict.query", "bob.translate"].map((operation, i) => ({
        type: "app", id: `custom:${i + 1}`, name: `Translate ${i}`, operation, prepare: i === 2 ? ["trim"] : [],
    }));
    const ui = preferences(t, { language: "en", customActions, actionOrder: customActions.map(a => a.id) });
    const icons = () => ui.icons().slice(0, 3).map(n => n.label.value);
    const bob = "com.hezongyidev.Bob", easy = "com.izual.Easydict";
    assert.deepEqual(icons(), [bob, easy, bob]);
    ui.click("↓");
    assert.deepEqual(icons(), [easy, bob, bob]);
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
    ui.click("介面與語言");
    const density = ui.buttons("自動").find(button => ["標準", "緊湊"].every(name =>
        ui.buttons(name).some(candidate => candidate.parent === button.parent)));
    assert.ok(density);
    for (const name of ["自動", "標準", "緊湊"]) {
        assert.equal(ui.buttons(name).filter(button => button.parent === density.parent).length, 1);
    }
});

test("preferences: three-way choices share one rounded frame, equal segments and two square joints", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("介面與語言");
    for (const [section, labels] of [
        ["浮動按鈕", ["✓ 海洋藍", "琥珀金", "曜石黑"]], ["浮動按鈕", ["標誌", "≡ 選單", "ϟ 閃電"]],
        ["介面與語言", ["自動", "標準", "緊湊"]], ["介面與語言", ["自動", "OpenCC", "macOS"]],
    ]) {
        ui.click(section);
        const first = ui.buttons(labels[0]).find(button => labels.slice(1).every(label =>
            ui.buttons(label).some(candidate => candidate.parent === button.parent)));
        assert.ok(first, `missing group: ${labels.join(" | ")}`);
        const controls = first.parent;
        const buttons = labels.map(label => ui.buttons(label).find(button => button.parent === controls));
        assert.ok(buttons.every(Boolean), `split group: ${labels.join(" | ")}`);
        assert.equal(controls.gap, 0);
        const width = buttons[0].size.w;
        assert.ok(width >= (labels.length === 4 ? 64 : 96) && buttons.every(b => b.size.w === width && b.radius === 0));
        assertSegmentFrame(ui, first, labels.length);
        ui.click("動作與排序");
        assert.equal(ui.buttons(labels[1]).length, 0);
    }
});

test("preferences: localized appearance choices immediately preview the real badge", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("浮動按鈕");
    const choose = (name) => {
        const option = ui.nodes("button").find(n => n.label.value.includes(name));
        assert.ok(option, `missing ${name}`);
        option.press();
    };
    choose("琥珀金");
    assert.equal(ui.settings.badgeTheme, "amber");
    assert.equal(ui.preview, true);
    const amber = ui.paint[1].fillGradientColors;
    choose("ϟ 閃電");
    assert.equal(ui.settings.badgeIcon, "bolt");
    assert.equal(ui.paint[2].coordinates.length, 6);
    choose("標誌");
    assert.equal(ui.paint[2].image.template, false);
    choose("選單");
    assert.equal(ui.paint[2].type, "rectangle");
    choose("海洋藍");
    assert.notDeepEqual(ui.paint[1].fillGradientColors, amber);
    choose("曜石黑");
    assert.equal(ui.settings.badgeTheme, "noir");
});

test("preferences: logo preview uses the supplied 16pt white artwork", (t) => {
    const ui = preferences(t, { language: "zh-Hant", badgeIcon: "menu" });
    ui.click("浮動按鈕");
    const logo = ui.buttons("標誌")[0];
    assert.ok(logo, "missing 標誌 choice");
    assert.equal(surface(ui, ui.buttons("≡ 選單")[0]), "#0863CC");
    logo.press();
    assert.equal(ui.settings.badgeIcon, "sparkle");
    assert.deepEqual(ui.paint[2].frame, { x: 10, y: 7, w: 16, h: 16 });
    assert.equal(ui.paint[2].image.template, false);
});


for (const [language, tab, other, labels, interfaceStyle, saved] of [
    ["zh-Hant", "浮動按鈕", "介面與語言", ["標誌", "≡ 選單", "ϟ 閃電"], "light", {}],
    ["en", "Floating Badge", "Interface & Language", ["Logo", "≡ Menu", "ϟ Bolt"], "dark", { badgeIcon: "bolt" }],
]) {
    test(`preferences: ${language} badge segments mount A2.1 and clear reused rows`, t => {
        const ui = preferences(t, { language, ...saved }, { ...smallScreen, interfaceStyle });
        ui.click(tab);
        const buttons = ui.children(ui.buttons(labels[1])[0].parent);
        assert.deepEqual(buttons.map(b => b.label.value), labels);
        const [logo, menu, bolt] = buttons;
        const path = require.resolve("../PopMenu.spoon2/assets/popmenu-a21-badge.svg");
        assert.match(require("node:fs").readFileSync(path, "utf8"), /<path .*d="M/);
        const check = selected => {
            const icons = artwork(ui, logo).filter(p => p.type === "image");
            assert.deepEqual(icons.map(p => p.image.value), [path]);
            assert.equal(icons[0].image.template, false);
            const { x, y, w, h } = icons[0].frame;
            assert.ok(w === 16 && h === 16 && x >= 0 && x + w < logo.size.w / 2 && y >= 0 && y + h <= logo.size.h);
            const accent = interfaceStyle === "dark" ? "#126BCD" : "#0863CC";
            assert.deepEqual(buttons.map(b => surface(ui, b) === accent), buttons.map(b => b === selected));
            const backing = artwork(ui, logo).findLast(p => p.type === "rectangle" && p.frame.x <= x && p.frame.x + p.frame.w >= x + w);
            assert.equal(backing.fillColor, accent);
        };
        check(saved.badgeIcon ? bolt : logo);
        menu.press();
        check(menu);
        logo.press();
        check(logo);
        ui.click(other);
        assert.ok(!artwork(ui, logo).some(p => p.type === "image"));
        assert.ok(buttons.every(b => !labels.includes(b.label.value)));
    });
}

function labelSpace(ui, label) {
    const text = ui.nodes("text").find(n => n.label.value === label);
    const content = ui.children(rowSlot(text)).at(-1);
    const [labelColumn, groups] = ui.children(content);
    const sidebar = ui.buttons("Actions & Order")[0].parent.parent.size.w;
    const available = ui.frame.w - sidebar - 1 - 28 - 12;
    const controls = groups.size.w;
    const occupied = content.kind === "vertical" ? Math.max(labelColumn.size.w, controls)
        : labelColumn.size.w + content.gap + controls;
    assert.ok(occupied <= available, `${label}: ${occupied}pt used in ${available}pt`);
    for (const layer of ui.children(groups)) {
        const used = ui.children(layer).reduce((total, child) => total + (child.size?.w || 0), 0);
        assert.ok(used <= controls, `layer uses ${used}pt of ${controls}pt`);
    }
    const items = ui.children(text.parent);
    const fixed = items.reduce((total, item) => total + (item === text ? 0 : item.size?.w || 0), 0);
    return text.parent.size.w - fixed - text.parent.gap * (items.length - 1);
}

test("preferences: hidden three-way choices leave room for 12pt English labels and timing values", (t) => {
    const ui = preferences(t, { uiFontSize: 12, hoverOpenDelay: 0.3, badgeAutoHideSeconds: 10 });
    // AppKit system font widths. A timing value must not take space twice alongside an empty group.
    ui.click("Floating Badge");
    assert.ok(labelSpace(ui, "Preview Floating Badge") >= 133);
    ui.click("Interface & Language");
    ui.click("Excluded Apps");
    assert.ok(labelSpace(ui, "Choose Running App…") >= 129);
    ui.click("Floating Badge");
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
    fits("Interface & Language", 168);
    fits("Pin", 24);
    fits("Off", 24);
    const down = ui.buttons("↓")[0];
    const on = ui.buttons("On")[0];
    assert.equal(down.parent.gap, 0);
    assert.equal(on.parent.gap, 0);
    assert.notEqual(on.parent, down.parent);
    const groups = down.parent.parent.parent;
    assert.equal(groups, on.parent.parent.parent);
    const gap = ui.children(groups).at(-2).size.w;
    assert.ok(gap >= 12 && gap <= 16);
    ui.click("Interface & Language");
    assert.equal(ui.buttons("Configure…").length, 0);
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
    ui.nodes("text").find(n => n.label.value.endsWith("…") && n.label.value.startsWith("測")).hover(true);
    assert.ok(ui.texts().includes(site.name));
    ui.click("Clear Search");
    ui.click("Interface & Language");
    assert.ok(labelSpace(ui, "Interface Density") >= 140);
    assert.ok(ui.buttons("Standard")[0].size.w >= 96);
    ui.click("Next"); ui.click("OpenCC");
    assert.equal(ui.settings.zhConverterEngine, "opencc");
    ui.click("Actions & Order");
    ui.click("↓", 2);
    assert.equal(ui.settings.actionOrder[3], "revealfile");
    assert.equal(ui.created, 2);
});

test("preferences: narrow sidebars leave room for labels, controls and complete setting groups", t => {
    for (const w of [568, 640]) {
        const ui = preferences(t, { uiFontSize: 18, uiDensity: "standard" }, { ...smallScreen, w });
        assert.ok(labelSpace(ui, "Open Link") >= 150);
        ui.click("Interface & Language");
        assert.ok(labelSpace(ui, "Interface Density") >= 140);
        assert.ok(ui.buttons("Standard")[0].size.w >= 96);
        const labels = [];
        do {
            for (const [header, item] of [["Interface", "Interface Density"], ["Window & Menu", "Show Menu Bar Icon"], ["Text Conversion", "Chinese Converter"]]) {
                if (ui.texts().includes(header)) {
                    assert.ok(ui.texts().includes(item), `split group ${header}`);
                    labels.push(header);
                }
            }
            if (!ui.buttons("Next").length) break;
            ui.click("Next");
        } while (labels.length < 4);
        assert.deepEqual(labels, ["Interface", "Window & Menu", "Text Conversion"]);
        ui.click("OpenCC");
        assert.equal(ui.settings.zhConverterEngine, "opencc");
    }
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

for (const operation of ["Import", "Export"]) {
    test(`backup: switching native pages retires pending ${operation} without losing floating level`, async t => {
        const ui = preferences(t);
        const finish = mockFileDialog();
        let accesses = 0;
        hs.osascript = { javascript: async () => { accesses++; return { success: true, result: "{}" }; } };
        ui.click("Backup & Updates");
        const settings = ui.window;
        ui.click(operation);
        assert.equal(settings.windowLevel, "normal");
        ui.click("Actions & Order");
        finish("/example/stale.json");
        await finishCommand();
        assert.equal(accesses, 0);
        ui.click("Backup & Updates");
        assert.equal(ui.window, settings);
        assert.equal(settings.windowLevel, "floating");
    });
}
test("picker ownership: stale completion does not raise a newer picker", async t => {
    for (const first of ["Import", "Export", "Pack"]) {
        const ui = preferences(t);
        const tasks = mockTasks();
        ui.click(first === "Pack" ? "Custom Actions & Search" : "Backup & Updates");
        const settings = ui.window;
        ui.click(first === "Pack" ? "Import" : first);
        ui.click(first === "Import" ? "Actions & Order" : "Floating Badge");
        ui.click("Backup & Updates");
        ui.click(first === "Import" ? "Export" : "Import");
        assert.equal(ui.window, settings);
        tasks.resolve(0, "/example/stale.json");
        await finishCommand();
        assert.equal(settings.windowLevel, "normal", first);
        tasks.resolve(1, "", first === "Export" ? 1 : 0);
        await finishCommand();
        assert.equal(settings.windowLevel, "floating");
        assert.deepEqual(ui.settings, {});
    }
});

test("picker ownership: latest finishes first or a single picker is retired on the same window", async t => {
    const ui = preferences(t);
    const tasks = mockTasks();
    ui.click("Backup & Updates");
    ui.click("Export");
    ui.click("Custom Actions & Search");
    ui.click("Import");
    tasks.resolve(1);
    await finishCommand();
    assert.equal(ui.window.windowLevel, "floating");
    tasks.resolve(0);
    await finishCommand();
    assert.equal(ui.window.windowLevel, "floating");
    ui.click("Import");
    ui.click("Floating Badge");
    tasks.resolve(2);
    await finishCommand();
    assert.equal(ui.window.windowLevel, "floating");
});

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

test("preferences: cancellation and invalid JSON preserve settings, valid import keeps the backup page", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Backup & Updates");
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
    assert.equal(ui.settings.actionOrder.length, 13);
    assert.equal(ui.buttons("Import").length, 1);
    assert.ok(ui.texts().includes("layout.json"));
});

test("A1: backup rejects invalid typed actions and action packs before changing settings", async t => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Backup & Updates");
    const [first, second] = sites(2).map(item => ({ ...item, type: "search" }));
    for (const [fields, message] of [
        [{ format: "popmenu-actions", customActions: [first] }, "popmenu-actions"],
        [{ customActions: null }, "customActions"],
        [{ customActions: [first, first] }, "customActions[1]"],
        [{ customActions: [first, { ...second, type: "unknown" }] }, "customActions[1]"],
        [{ customActions: [first, { ...second, urlTemplate: "http://bad.org/{text}" }] }, "customActions[1]"],
    ]) {
        hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify({ uiFontSize: 12, ...fields }) }) };
        ui.click("Import");
        finish("/example/invalid.json");
        await finishCommand();
        assert.deepEqual(ui.settings, saved);
        assert.ok(ui.texts().some(text => text.includes(message)));
    }
});

test("A1: typed backup replaces a migrated search in the same window", async t => {
    const ui = preferences(t, { customSearches: sites(1) });
    const finish = mockFileDialog();
    const replacement = { ...sites(1)[0], type: "search", name: "Updated" };
    ui.click("Backup & Updates");
    hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify({ customActions: [replacement] }) }) };
    ui.click("Import");
    finish("/example/typed.json");
    await finishCommand();
    assert.deepEqual(ui.settings.customActions, [replacement]);
    assert.ok(!Object.hasOwn(ui.settings, "customSearches"));
    ui.click("Actions & Order");
    actionRow(ui, "Updated");
    assert.ok(!ui.texts().includes("Site 1"));
    assert.equal(ui.created, 2);
});

test("backup: invalid custom definitions preserve current settings", async (t) => {
    const saved = { language: "en", uiFontSize: 16 };
    const ui = preferences(t, saved);
    const finish = mockFileDialog();
    ui.click("Backup & Updates");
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
    ui.click("Backup & Updates");
    ui.click("Import");
    ui.window.hide();
    finish("/example/layout.json");
    await finishCommand();
    assert.equal(ui.shown, 2);
    assert.deepEqual(ui.settings, { uiFontSize: 16 });
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.shown, 3);
    assertActionList(ui);
});

function addShortcut(ui, alias) {
    ui.click("Add Action");
    ui.click("Rename…");
    ui.submit(0, alias);
    ui.click("Choose…");
}

test("A3: cancelling the chooser shows and saves the renamed shortcut in the same editor", async t => {
    const action = { id: "custom:1", type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "Old", output: "copy" };
    const ui = preferences(t, { customActions: [action] });
    const tasks = mockTasks();
    const save = hs.userdefaults.set;
    let writes = 0;
    hs.userdefaults.set = (...args) => { writes++; save(...args); };
    ui.click("Custom Actions & Search");
    ui.click("Edit…");
    ui.click("Choose…");
    tasks.resolve(0, "a\x1fNew");
    await finishCommand();
    ui.chooser.onSelect(null);
    const target = ui.texts().find(text => text.startsWith("macOS Shortcut · "));
    ui.click("Preview");
    assert.equal(writes, 0);
    ui.click("Save");
    assert.equal(writes, 1);
    assert.deepEqual(ui.settings.customActions, [{ ...action, shortcutName: "New", output: "preview" }]);
    assert.equal(target, `macOS Shortcut · ${ui.settings.customActions[0].shortcutName} · a`);
});

for (const match of [true, false]) {
    test(`A3: output-only edit after cancelled scan with ${match ? "matching" : "missing"} ID`, async t => {
        const first = { id: "custom:1", type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "Old", output: "copy" };
        const other = { ...first, id: "custom:2", name: "Other", shortcutId: "b", shortcutName: "Second" };
        const settings = { language: "en", uiFontSize: 14, actionOrder: [first.id, other.id], actionEnabled: {},
            pinnedActionIds: [], customActions: structuredClone([first, other]) };
        let attempts = 0;
        const controller = require(spoonPath).__test.createPreferencesController({
            state: { settings }, actionDefs: [], openccPath: () => null,
            saveSettings: () => assert.fail("Scan must not persist settings"),
            persistSettings: () => ++attempts === 2,
        });
        const payloads = [];
        const save = controller.saveCustomAction;
        controller.saveCustomAction = draft => {
            payloads.push({ ...draft });
            return save(draft);
        };
        const shortcuts = [{ id: match ? "a" : "c", name: "New" }, { id: "b", name: "Updated" }];
        const ui = preferences(t, settings, undefined, controller, { scanShortcuts: async () => ({ ok: true, shortcuts }) });
        ui.click("Edit…");
        ui.click("Choose…");
        await finishCommand();
        ui.chooser.onSelect(null);
        ui.click("Cancel");
        assert.equal(attempts, 0);
        assert.deepEqual(settings.customActions, [first, other]);
        ui.click("Edit…");
        const target = ui.texts().find(text => text.startsWith("macOS Shortcut · "));
        ui.click("Preview");
        ui.click("Save");
        assert.equal(attempts, 1);
        assert.deepEqual(settings.customActions, [first, other]);
        ui.click("Save");
        const expected = { ...first, shortcutName: match ? "New" : "Old", output: "preview" };
        assert.deepEqual({ target, payloads }, {
            target: `macOS Shortcut · ${expected.shortcutName} · a`, payloads: [expected, expected],
        });
        assert.deepEqual(settings.customActions, [expected, other]);
    });
}

test("A3: independent toggle, order and pin after choosing same-name shortcuts", async t => {
    const ui = preferences(t);
    ui.click("Custom Actions & Search");
    const tasks = mockTasks();
    for (const [i, alias] of ["First", "Second"].entries()) {
        addShortcut(ui, alias);
        tasks.resolve(i, "a\x1fNote\x1eb\x1fNote\x1ea\x1fNote");
        await finishCommand();
        assert.deepEqual(ui.chooser.choices.map(c => c.subText), ["a", "b"]);
        ui.chooser.onSelect(ui.chooser.choices[i]);
        for (const label of ["Copy", "Preview", "Replace", "Ignore"]) assert.equal(ui.buttons(label).length, 1);
        assert.ok(ui.texts().some(text => text.includes(`macOS Shortcut · Note · ${i ? "b" : "a"}`)));
        ui.click(i ? "Ignore" : "Replace");
        assert.equal(ui.settings.customActions?.length || 0, i);
        ui.click("Save");
    }
    const [a,b] = ui.settings.customActions;
    assert.deepEqual([a.shortcutId, b.shortcutId, a.output, b.output], ["a", "b", "replace", "ignore"]);
    ui.click("Actions & Order");
    const index = actionRow(ui, "First");
    ui.click("Off", index);
    ui.click("↑", index - (numbers(ui)[0] === 1 ? 1 : 0));
    assert.equal(ui.settings.actionOrder.at(-3), a.id);
    assert.equal(ui.settings.actionEnabled[a.id], false);
    assert.equal(ui.settings.actionEnabled[b.id], true);
    ui.click("Pin", actionRow(ui, "Second"));
    assert.deepEqual(ui.settings.pinnedActionIds, [b.id]);
    ui.window.hide(); ui.spoon.openPreferencesWindow();
    actionRow(ui, "Second");
});

test("A3: drag a migrated shortcut between built-ins", t => {
    const ui = gestureWindow(t, { customSearches: [], enabledShortcuts: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
        actionOrder: ["copy", "shortcuts", "cut"] });
    ui.send(1, ui.at(2)); ui.send(3, ui.at(4.8)); ui.send(2, ui.at(4.8));
    assert.deepEqual(ui.settings.actionOrder.slice(0, 4), ["copy", "custom:2", "cut", "custom:1"]);
});

test("A3: successful scan preserves aliases, missing IDs and last result on failure", async t => {
    const actions = [
        { id: "custom:1", type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "Old", output: "copy" },
        { id: "custom:2", type: "shortcut", name: "Other", shortcutId: "b", shortcutName: "Lost", output: "copy" },
    ];
    const ui = preferences(t, { customActions: actions });
    ui.click("Custom Actions & Search");
    const tasks = mockTasks();
    ui.click("Edit…"); ui.click("Choose…");
    tasks.resolve(0, "a\x1fNew\x1ec\x1fLost");
    await finishCommand();
    ui.chooser.onSelect(null);
    ui.click("Cancel");
    assert.ok(ui.texts().some(s => s.includes("Alias · macOS Shortcut · New")));
    assert.ok(ui.texts().some(s => s.includes("Other · macOS Shortcut · Not found · Lost")));
    assert.deepEqual(ui.settings.customActions, actions);
    ui.click("Edit…"); ui.click("Choose…");
    tasks.resolve(1, "", 1, "private error");
    await finishCommand();
    assert.match(ui.texts().join(), /Shortcuts Events/);
    assert.doesNotMatch(ui.texts().join(), /private error/);
    ui.click("Cancel");
    assert.match(ui.texts().join(), /Not found/);
    ui.click("Edit…");
    ui.click("Choose…");
    tasks.resolve(2, "a\x1fNew"); await finishCommand();
    choose(ui, "New"); ui.click("Ignore"); ui.click("Save");
    assert.equal(ui.settings.customActions[0].name, "Alias");
    assert.equal(ui.settings.customActions[0].shortcutName, "New");
});

for (const leave of ["page", "hide", "tab", "newer scan"]) {
    test(`A3: a late scan cannot open or change a draft after ${leave}`, async t => {
        const enabledShortcuts = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Note ${i}` }));
        const ui = preferences(t, { enabledShortcuts: [{ id: "a", name: "Old" }, ...enabledShortcuts] }, smallScreen);
        ui.click("Custom Actions & Search");
        const tasks = mockTasks();
        addShortcut(ui, "Stale");
        if (leave === "page") ui.click("Interface & Language");
        if (leave === "hide") { ui.window.hide(); ui.spoon.openPreferencesWindow(); }
        if (leave === "tab") ui.click("Actions & Order");
        if (leave === "newer scan") {
            ui.click("Choose…");
            tasks.resolve(1, "a\x1fNew");
            await finishCommand();
        }
        const before = structuredClone(ui.settings), chooser = ui.chooser;
        tasks.resolve(0, "a\x1fStale"); await finishCommand();
        assert.deepEqual(ui.settings, before);
        assert.equal(ui.chooser, chooser);
        assert.doesNotMatch(ui.texts().join(), /Scanning…/);
    });
}

test("A3: empty scans and denied permissions are distinct in Traditional Chinese", async t => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("自訂動作與搜尋");
    const tasks = mockTasks();
    for (const i of [0,1]) {
        ui.click("新增動作");
        ui.click("改名…");
        ui.submit(0, "動作");
        ui.click("選擇…");
        tasks.resolve(i, "", i, "private error"); await finishCommand();
        assert.match(ui.texts().join(), i ? /自動化.*Shortcuts Events/ : /找不到可接收輸入/);
        assert.doesNotMatch(ui.texts().join(), /private error/);
        ui.click("取消");
    }
});

test("backup: invalid shortcut output rejects the whole import", async (t) => {
    const ui = preferences(t, { language: "en" });
    ui.click("Backup & Updates");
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
    ui.click("Interface & Language");
    assert.ok(ui.texts().some(s => s.includes("OpenCC") && s.includes("macOS")));
    assert.ok(ui.texts().includes("Show Menu Bar Icon"));
    ui.click("Floating Badge");
    ui.click("−");
    ui.click("+", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.02);
    assert.equal(ui.settings.badgeAutoHideSeconds, 10);
    ui.click("+");
    ui.click("−", 1);
    assert.equal(ui.settings.hoverOpenDelay, 0.03);
    assert.equal(ui.settings.badgeAutoHideSeconds, 9.5);
    ui.click("Backup & Updates");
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
    ui.click("Interface & Language");
    ui.click("Actions & Order");
    submit(0, "copy");
    assertActionList(ui);
});

test("preferences: small screens use full-width settings and one action column", (t) => {
    const ui = preferences(t, { uiFontSize: 18 }, { x: 0, y: 25, w: 900, h: 568 });
    for (let i = 0; i < 2; i++) {
        ui.click("Interface & Language");
        ui.click(i ? "Standard" : "Compact");
        assert.ok(ui.texts().includes("Interface Density"));
        assert.equal(ui.buttons("← General").length, 0);
        ui.click("Actions & Order");
        assertActionList(ui);
        assert.equal(ui.buttons("↑").length, numbers(ui).length - 1);
        assert.ok(ui.frame.w <= 900 && ui.frame.h <= 568);
    }
});


test("preferences: menu modes, switches and arrows have a continuous rounded frame with a square joint", (t) => {
    const ui = preferences(t);
    for (const button of [ui.buttons("Full")[0], ...ui.buttons("On"), ...ui.buttons("↓").slice(1)]) {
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
        assertSegmentFrame(ui, button, 2);
    }
});


test("preferences: single arrows, search and settings never leave an empty half or border", (t) => {
    const ui = preferences(t, {}, mediumScreen);
    const down = ui.buttons("↓")[0];
    const middle = ui.buttons("↓")[1];
    const assertNoJoint = (button) => {
        assert.ok(artwork(ui, button).every(part => part.roundedRectRadii.xRadius === 6));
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
    const original = artwork(ui, pair);
    assertSegmentFrame(ui, pair, 2);
    ui.click("Off");
    assertSegmentFrame(ui, pair, 2);
    assert.notEqual(artwork(ui, pair), original);
    ui.click("Interface & Language");
    assertNoJoint(ui.buttons("On")[0]);
    ui.click("Actions & Order");
    assertSegmentFrame(ui, pair, 2);
});

test("preferences: switches align with settings cells at 14pt without rebuilding", (t) => {
    const ui = preferences(t);
    const width = ui.buttons("On")[0].size.w * 2;
    for (const button of [...ui.buttons("On"), ...ui.buttons("Off")]) assert.ok(button.size.w >= 50);
    assert.ok(ui.buttons("↓")[0].size.w >= 40);
    ui.click("Interface & Language");
    assert.equal(ui.buttons("On")[0].size.w, width);
    assert.equal(ui.buttons("Standard")[0].size.w, width);
    ui.click("Actions & Order");
    assert.equal(ui.created, 2);
    assertActionList(ui);
});

test("preferences: grouped settings share a fixed trailing column independent of label length", (t) => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("備份與更新");
    const buttons = ["匯出", "匯入", "檢查"].map(label => ui.buttons(label)[0]);
    for (const button of buttons) {
        const pair = button.parent.parent;
        const column = pair.parent.parent;
        assert.deepEqual(column.size, pair.parent.size, "the outer layer must not share elastic space with the row spacer");
        assert.equal(pair.size.w, 2 * button.size.w);
        const [leading, group] = ui.children(pair.parent);
        assert.equal(leading.size.w, button.size.w);
        assert.equal(group, pair);
        assert.ok(column.size.w >= group.size.w);
        const controls = ui.children(column).at(-1);
        assert.equal(ui.children(controls).reduce((sum, part) => sum + part.size.w, 0), column.size.w);
    }
});

test("preferences: icon choices share continuous pointer targets", t => {
    const ui = preferences(t, { language: "zh-Hant", badgeIcon: "menu" });
    ui.click("介面與語言");
    for (const [section, targets] of [["介面與語言", ["標準", "OpenCC", "English"]],
        ["Floating Badge", ["Logo", "ϟ Bolt", "≡ Menu"]]]) {
        ui.click(section);
        for (const label of targets) {
            const button = ui.buttons(label)[0];
            const buttons = ui.children(button.parent).filter(node => node.kind === "button");
            const buttonIndex = buttons.indexOf(button);
            const row = rowSlot(button);
            const strip = ui.children(row).flatMap(function descendants(node) {
                return [node, ...ui.children(node).flatMap(descendants)];
            }).find(node => node.kind === "horizontal" && ui.children(node).some(cell => cell.kind === "rectangle" && cell.press));
            assert.ok(strip, `Missing pointer target for ${label}`);
            const cells = ui.children(strip);
            const x = (buttons.length === 2 ? buttonIndex + 1 : buttonIndex) * button.size.w + button.size.w / 2;
            let offset = 0;
            const hit = cells.find(cell => {
                const contains = x >= offset && x < offset + cell.size.w;
                offset += cell.size.w;
                return contains;
            });
            assert.ok(hit, `No hit region for ${label}`);
            hit.press();
            if (label === "English") assert.equal(ui.settings.language, "en");
            if (label === "標準") assert.equal(ui.settings.uiDensity, "standard");
            if (label === "OpenCC") assert.equal(ui.settings.zhConverterEngine, "opencc");
            if (label === "Logo") assert.equal(ui.settings.badgeIcon, "sparkle");
            if (label === "ϟ Bolt") assert.equal(ui.settings.badgeIcon, "bolt");
            if (label === "≡ Menu") assert.equal(ui.settings.badgeIcon, "menu");
        }
        ui.click("Interface & Language");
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
    hit("On", 0, 48)();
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
    ui.click("Custom Actions & Search");
    assert.equal(ui.buttons("Add Action").length, 1);
    ui.click("Interface & Language");
    hit("繁體中文", 0, 2)();
    assert.equal(ui.settings.language, "zh-Hant");
    hit("English", 0, 94)();
    assert.equal(ui.settings.language, "en");
    ui.click("Interface & Language");
    ui.click("Actions & Order");
    assert.equal(ui.buttons("Full").length, 1);
    hit("Compact", 0, ui.buttons("Compact")[0].size.w - 2)();
    assert.equal(ui.settings.menuMode, "compact");
    hit("Full", 0, 2)();
    assert.equal(ui.settings.menuMode, "full");
    ui.click("Floating Badge");
    hit("Amber", 0, 2)();
    assert.equal(ui.settings.badgeTheme, "amber");
    hit("Noir", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "noir");
    hit("Blue", 0, 94)();
    assert.equal(ui.settings.badgeTheme, "blue");
    ui.click("Actions & Order");
    assert.equal(ui.buttons("Clear Search").length, 1);
    ui.click("Clear Search");
    assertActionList(ui);
});

function sites(count) {
    return Array.from({ length: count }, (_, i) => ({
        id: `custom:${i + 1}`, name: `Site ${i + 1}`, urlTemplate: `https://site${i + 1}.example.org?q={text}`,
    }));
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
            // One fixed mode row and one optional section divider are not actions.
            assert.ok(columns === 1 && lines - 1 >= 8 && lines <= count + 2);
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
        assert.equal(Object.keys(ui.settings.actionEnabled).length, 13);
        assert.ok(Object.values(ui.settings.actionEnabled).every(Boolean));
        assert.ok(!ui.settings.actionOrder.includes("shortcuts"));
        const custom = preferences(t, { language: zh ? "zh-Hant" : "en", customSearches: [{ ...sites(1)[0], name }] });
        custom.click(zh ? "搜尋動作…" : "Search Actions…");
        custom.submit(0, "RGB");
        assert.ok(!custom.texts().includes(name));
        assert.ok(custom.texts().includes(zh ? `搜尋：${name}` : `Search: ${name}`));
    });
}

test("preferences: one-row scrolling reuses controls and tracks moves at each edge", t => {
    const ui = preferences(t, { customSearches: sites(27) }, mediumScreen);
    assert.ok(ui.texts().some(s => s.includes("1–10 / 40")));
    const firstSwitch = ui.buttons("Off")[0];
    ui.click("↓", 9);
    assert.deepEqual(numbers(ui).slice(0, 2), [2, 3]);
    assert.equal(numbers(ui).at(-1), 11);
    ui.click("↑");
    assert.equal(numbers(ui)[0], 1);
    ui.click("Scroll Down");
    assert.ok(ui.texts().some(s => s.includes("2–11 / 40")));
    scrollToEnd(ui);
    assert.ok(ui.texts().some(s => s.includes("31–40 / 40")));
    firstSwitch.press();
    assert.equal(ui.settings.actionEnabled["custom:18"], false);
    assert.equal(ui.settings.actionEnabled.openlink, true);
    assert.equal(ui.created, 1);
});

test("empty action search: reports zero matches", t => {
    for (const language of ["en", "zh-Hant"]) {
        const ui = preferences(t, { language }, smallScreen);
        const zh = language === "zh-Hant";
        const original = ui.texts().find(text => text.includes(zh ? "已啟用" : "enabled"));
        ui.click(zh ? "搜尋動作…" : "Search Actions…");
        ui.submit(0, "nothing-matches-this-query");
        assert.ok(ui.texts().includes(zh ? "找到 0 項" : "0 matches"));
        assert.ok(ui.texts().includes(zh ? "動作與排序" : "Actions & Order"));
        assert.equal(ui.buttons("↑").length + ui.buttons("↓").length, 0);
        ui.click(zh ? "清除搜尋" : "Clear Search");
        assert.ok(ui.texts().includes(original));
        assert.equal(numbers(ui)[0], 1);
    }
});

test("navigation: failed reset preserves live actions, search and offset", t => {
    const ui = preferences(t, { customSearches: sites(30) }, smallScreen);
    ui.click("Search Actions…");
    ui.submit(0, "example.org");
    ui.click("Scroll Down");
    ui.click("Backup & Updates");
    const save = hs.userdefaults.set;
    hs.userdefaults.set = () => false;
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.ok(ui.texts().includes("Could not save settings."));
    ui.click("Actions & Order");
    assert.equal(ui.buttons("Clear Search").length, 1);
    assert.ok(ui.texts().includes("Site 2") && !ui.texts().includes("Site 1"));
    hs.userdefaults.set = () => { throw Error("write failed"); };
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.ok(ui.texts().includes("Could not save settings."));
    assert.ok(ui.texts().includes("Site 2"));
    hs.userdefaults.set = save;
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.equal(ui.buttons("Search Actions…").length, 1);
    assert.equal(ui.settings.customActions.length, 0);
});

test("navigation: successful replacement clears remembered search and offset", async t => {
    for (const operation of ["import", "reset", "cancel import", "cancel reset", "invalid"]) {
        const ui = preferences(t, { customSearches: sites(30) }, smallScreen);
        ui.click("Search Actions…");
        ui.submit(0, "example.org");
        ui.click("Scroll Down");
        ui.click("Backup & Updates");
        if (operation.endsWith("reset")) {
            ui.click("Reset Defaults");
            ui.confirm(operation === "reset" ? 0 : 1);
        } else {
            const finish = mockFileDialog();
            const result = operation === "invalid" ? "{bad" : JSON.stringify({ customSearches: sites(20) });
            hs.osascript = { javascript: async () => ({ success: true, result }) };
            ui.click("Import");
            finish(operation === "cancel import" ? "" : "/example/settings.json");
            await finishCommand();
        }
        ui.click("Actions & Order");
        if (operation === "reset" || operation === "import") {
            assert.equal(ui.buttons("Search Actions…").length, 1, operation);
            assert.equal(numbers(ui)[0], 1, operation);
        } else {
            assert.equal(ui.buttons("Clear Search").length, 1, operation);
            assert.ok(ui.texts().includes("Site 2") && !ui.texts().includes("Site 1"), operation);
        }
    }
});

test("preferences: filter position survives sidebar and font changes, not an explicit reopen", t => {
    const ui = preferences(t, { customSearches: sites(30) }, smallScreen);
    ui.click("Search Actions…");
    ui.submit(0, "example.org");
    assert.ok(ui.texts().includes("Site 1"));
    assert.equal(ui.buttons("↑").length + ui.buttons("↓").length, 0);
    ui.click("Scroll Down");
    ui.click("Interface & Language");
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

test("preferences: mode help still pins and scrolling clears the hint", t => {
    const ui = preferences(t, { language: "zh-Hant" }, smallScreen);
    const hit = ui.help();
    hit.hover(true);
    hit.press();
    hit.hover(false);
    assert.ok(ui.texts().some(s => s.includes("精簡模式先列")));
    ui.click("往下");
    assert.ok(!ui.texts().some(s => s.includes("精簡模式先列")));
    assert.equal(ui.buttons("說明").length, 1);
    assert.equal(ui.settings.actionEnabled, undefined);
});

function gestureWindow(t, settings = {}, screen = mediumScreen) {
    const ui = preferences(t, { customSearches: sites(27), ...settings }, screen);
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
    const { stacked, gap, rowHeight } = preferencesLayout(screen, 40, settings);
    ui.at = (row, x = stacked ? 184 : 232) => ({ x: ui.frame.x + x,
        y: ui.frame.y + (stacked ? 170 + (row - 1) * 64 : 90 + (row - 1) * (rowHeight + gap)) });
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
            const rows = ui.nodes("text").filter(node => /^\d+$/.test(node.label.value)).map(node => {
                const n = node.label.value;
                const slot = rowSlot(node);
                const slots = ui.children(slot.parent).filter(child => child.kind === "layer" && child.size.h > 2);
                // AX reports the handle on the label line, not the center of a two-line row.
                const p = ui.at(slots.indexOf(slot));
                if (stacked) p.y -= 14;
                return element({ AXRole: "AXStaticText", AXValue: ui.buttons("Clear Search").length ? String(n) : "⠿",
                    AXPosition: { x: p.x - 8, y: p.y - 10 }, AXSize: { w: 16, h: 20 } });
            });
            return element({ AXWindows: [element({ AXTitle: "PopMenu Preferences" }, rows)] });
        },
    };
    ui.spoon.start();
    ui.spoon.openPreferencesWindow();
    ui.flush();
    ui.queueWheel = delta => ui.send(4, ui.at(5), { scrollingDeltaY: delta });
    ui.wheel = delta => { ui.queueWheel(delta); ui.flush(); };
    return ui;
}

test("D4: pinned and other action groups use clear surfaces without renaming other actions", t => {
    const ui = preferences(t, { language: "zh-Hant", pinnedActionIds: ["copy"], actionOrder: ["copy", "paste"] });
    const labels = ui.texts();
    const sequence = ["已釘選動作 · 1/8", "複製", "其他動作", "貼上"];
    assert.deepEqual(labels.filter(label => sequence.includes(label)), sequence);
    assert.ok(labels.includes("可用，但不固定在選單前段"));
    for (const label of [sequence[0], sequence[2]]) assert.equal(surfaceForText(ui, label), "#FFFFFF");
    for (const label of ["複製", "貼上"]) assert.equal(surfaceForText(ui, label), "#FAFAFB");
    assert.deepEqual(numbers(ui).slice(0, 3), [1, 2, 3]);
});

test("D4: action group headers never become drag, pin or reorder targets", t => {
    const ui = gestureWindow(t, { pinnedActionIds: ["copy"], actionOrder: ["copy", "cut", "paste"] });
    const drag = (from, to) => {
        ui.send(1, ui.at(from)); ui.send(3, ui.at(to)); ui.send(2, ui.at(to)); ui.flush();
    };
    drag(0, 4); drag(2, 4); drag(3, 2);
    assert.equal(ui.writes, 0);
    ui.send(4, ui.at(4, 42), { scrollingDeltaY: -1 });
    assert.equal(numbers(ui)[0], 1, "the sidebar must not scroll the action list");
    ui.send(1, ui.at(3)); ui.send(3, ui.at(4.2)); ui.send(2, ui.at(4.2, 42));
    assert.equal(ui.writes, 0, "dropping over navigation must cancel the drag");
    ui.wheel(-1);
    const first = ui.buttons("Pin")[0];
    ui.wheel(1);
    first.press();
    assert.equal(ui.writes, 0, "a recycled header cannot pin");
    drag(3, 4.2);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "paste", "cut"]);
    assert.deepEqual(ui.settings.pinnedActionIds, ["copy"]);
    ui.click("↑");
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "cut", "paste"]);
});

test("D4: the bottom of a two-line section heading is not the next action's handle", t => {
    const ui = gestureWindow(t, { pinnedActionIds: ["copy"], actionOrder: ["copy", "cut", "paste"] }, { ...smallScreen, w: 640 });
    const drop = from => {
        ui.send(1, ui.at(from)); ui.send(3, ui.at(4.15)); ui.send(2, ui.at(4.15)); ui.flush();
    };
    drop(3.14);
    assert.equal(ui.writes, 0, "the controls below a handle are not draggable");
    drop(2.4);
    assert.equal(ui.writes, 0, "the header edge is not an action");
    drop(3 - 14 / 64);
    assert.equal(ui.writes, 1);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "paste", "cut"]);
});

test("D4: action surfaces preserve search, paging and compact mode", t => {
    const ui = preferences(t, { pinnedActionIds: ["copy"], customSearches: sites(20) }, { ...smallScreen, interfaceStyle: "dark" });
    ui.click("Compact");
    ui.click("Search Actions…"); ui.submit(0, "site1.example.org");
    assert.equal(surfaceForText(ui, "Other Actions"), "#2C2C2E");
    assert.ok(ui.texts().includes("Available, but not fixed at the top"));
    assert.equal(surfaceForText(ui, "Site 1"), "#323236");
    ui.click("Pin");
    assert.equal(surfaceForText(ui, "Pinned Actions · 2/8"), "#2C2C2E");
    ui.click("Unpin"); ui.click("Clear Search"); scrollToEnd(ui);
    assert.equal(surfaceForText(ui, "Site 20"), "#323236");
    assert.ok(ui.texts().includes("Pinned Actions · 1/8"));
    assert.equal(ui.settings.menuMode, "compact");
});

test("D3: section drag and arrows agree", t => {
    const ui = gestureWindow(t, { pinnedActionIds: ["cut", "paste", "copy"], actionOrder: ["openlink", "copy", "openmail", "revealfile"] });
    const move = (from, to) => {
        ui.send(1, ui.at(from)); ui.send(3, ui.at(to)); ui.send(2, ui.at(to)); ui.flush();
    };
    move(1, 3.2);
    assert.deepEqual(ui.settings.pinnedActionIds, ["paste", "copy", "cut"]);
    assert.equal(ui.writes, 1);
    ui.click("↑", 1);
    assert.deepEqual(ui.settings.pinnedActionIds, ["paste", "cut", "copy"]);
    ui.flush();
    // Physical row 4 is a section label, not an action or a drop target.
    move(4, 6); move(1, 6); move(6, 2); move(1, 4);
    assert.equal(ui.writes, 2);
    move(5, 7.2);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 4), ["openmail", "copy", "revealfile", "openlink"]);
    ui.click("↑", 3);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 4), ["openmail", "copy", "openlink", "revealfile"]);
    assert.equal(ui.writes, 4);
});

test("D3: a changed pin list cancels an in-flight drag", t => {
    const ui = gestureWindow(t, { pinnedActionIds: ["cut", "paste", "copy"] });
    ui.send(1, ui.at(1)); ui.send(3, ui.at(3.2));
    const controller = ui.spoon.__test.createLivePreferencesController();
    controller.setActionPinned("copy", false);
    ui.send(2, ui.at(3.2));
    assert.equal(ui.writes, 1);
    assert.deepEqual(ui.settings.pinnedActionIds, ["cut", "paste"]);
});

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

for (const [from, to] of [[33, 2], [2, 40]]) {
    test(`events: drag ${from} → ${to} across edges commits once on release`, t => {
        const ui = gestureWindow(t, { pinnedActionIds: ["openmail"] });
        if (from === 33) {
            for (let i = 0; i < 12; i++) ui.wheel(-20);
            assert.equal(numbers(ui).at(-1), 40);
        }
        const edge = ui.at(from === 33 ? 0.6 : 11.4);
        ui.send(1, ui.at(3));
        ui.send(3, edge);
        const timer = ui.timers.find(timer => timer.interval === 0.14 && !timer.stopped);
        assert.ok(timer);
        assert.equal(ui.taps, 1);
        for (let i = 0; i < 33; i++) timer.fn();
        assert.equal(numbers(ui)[0], from === 33 ? 2 : 31);
        const drop = from === 33 ? ui.at(1.8) : edge;
        ui.send(3, drop);
        assert.equal(ui.writes, 0);
        assert.ok(ui.texts().some(s => s.includes(`${from} → ${to}`)));
        ui.send(2, drop);
        ui.send(2, drop);
        assert.equal(ui.writes, 1);
        assert.equal(ui.settings.actionOrder[to === 2 ? 0 : 39], from === 33 ? "custom:20" : "openlink");
        assert.equal(ui.settings.actionOrder[1], "openmail");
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
        () => ui.click("Interface & Language"), () => ui.window.hide(), () => ui.spoon.stop()]) {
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
    hs.screen.all = () => [{ frame: mediumScreen }, { frame: { ...mediumScreen, x: -880 } }];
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

test("preferences: retry a failed single action save with the same draft until it succeeds", t => {
    const ui = preferences(t);
    ui.click("Custom Actions & Search");
    ui.click("Search (0)");
    const persist = hs.userdefaults.set;
    let attempts = 0;
    hs.userdefaults.set = () => { attempts++; return false; };
    ui.click("Add Search");
    ui.click("Rename…");
    ui.submit(0, "Docs");
    ui.click("Template…");
    const urlTemplate = "https://docs.example.org/{text}";
    ui.submit(0, urlTemplate);
    ui.click("Save");
    assert.equal(attempts, 1);
    assert.ok(ui.texts().some(text => text.includes("Could not save")));
    assert.ok(ui.texts().includes("Name · Docs"));
    assert.ok(ui.texts().includes(`HTTPS · ${urlTemplate}`));
    assert.equal(ui.buttons("Delete").length, 0);
    assert.equal(ui.settings.customActions?.length || 0, 0);
    assert.equal(ui.dialog, undefined);
    ui.click("Save");
    assert.equal(attempts, 2);
    assert.ok(ui.texts().some(text => text.includes("Could not save")));
    assert.equal(ui.buttons("Delete").length, 0);
    hs.userdefaults.set = persist;
    ui.click("Save");
    assert.equal(attempts, 2);
    assert.equal(ui.settings.customActions.length, 1);
    assert.equal(ui.settings.customActions[0].name, "Docs");
    assert.equal(ui.settings.customActions[0].urlTemplate, urlTemplate);
    assert.ok(ui.texts().includes("Docs · docs.example.org"));
    assert.ok(!ui.texts().some(text => text.includes("Could not save")));
});

for (const leave of ["cancel", "navigate", "hide"]) {
    test(`preferences: a failed edit cannot retry after ${leave}`, t => {
        const original = { type: "app", id: "custom:1", name: "Original", operation: "bob.translate", prepare: [] };
        const ui = preferences(t, { customActions: [original] });
        ui.click("Custom Actions & Search");
        ui.click("Edit…");
        let attempts = 0;
        hs.userdefaults.set = () => { attempts++; return false; };
        ui.submit(0, "Renamed");
        assert.equal(attempts, 1);
        assert.deepEqual(ui.dialogButtons, ["Retry", "Cancel"]);
        const retry = ui.confirm;
        if (leave === "cancel") retry(1);
        if (leave === "navigate") ui.click("Interface & Language");
        if (leave === "hide") { ui.window.hide(); ui.spoon.openPreferencesWindow(); }
        retry(0);
        assert.equal(attempts, 1);
        assert.deepEqual(ui.settings.customActions, [original]);
    });
}

test("preferences: add edit delete search, preserve invalid drafts and confirm deletion", (t) => {
    const ui = preferences(t);
    ui.click("Custom Actions & Search");
    ui.click("Search (0)");
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Add Search");
    ui.click("Rename…");
    ui.submit(1, "Cancel");
    assert.deepEqual(ui.settings, {});
    ui.click("Cancel");
    ui.click("Add Search");
    ui.click("Rename…");
    ui.submit(0, "Canceled");
    ui.click("Template…");
    ui.submit(1, "");
    assert.deepEqual(ui.settings, {});
    ui.click("Cancel");
    ui.click("Add Search");
    ui.click("Rename…");
    ui.submit(0, "Docs");
    ui.click("Template…");
    assert.match(ui.prompt, /\{text\}/);
    ui.submit(0, "http://bad.org/{text}");
    ui.click("Save");
    assert.ok(ui.texts().some(text => text.includes("Use a valid HTTPS URL without credentials or fragments.")));
    ui.click("Template…");
    assert.equal(ui.prefill, "http://bad.org/{text}");
    assert.match(ui.prompt, /HTTPS/);
    ui.submit(0, "https://docs.example.org/../{text}");
    ui.click("Save");
    assert.ok(ui.texts().some(text => text.includes("Remove . or .. path segments, including encoded dots.")));
    ui.click("Template…");
    assert.equal(ui.prefill, "https://docs.example.org/../{text}");
    assert.match(ui.texts().join(), /Remove \. or \.\./);
    const template = "https://docs.example.org/{text}";
    ui.submit(0, template);
    ui.click("Save");
    assert.equal(ui.settings.customActions[0].name, "Docs");
    assert.equal(ui.settings.customActions[0].urlTemplate, template);
    assert.ok(ui.texts().includes("Docs · docs.example.org"));
    const created = ui.created;
    ui.click("Edit…");
    ui.click("Rename…");
    assert.equal(ui.prefill, "Docs");
    ui.submit(0, "Copy");
    ui.click("Template…");
    assert.equal(ui.prefill, template);
    ui.submit(0, template);
    ui.click("Save");
    assert.match(ui.texts().join(), /already/i);
    ui.click("Rename…");
    assert.equal(ui.prefill, "Copy");
    ui.submit(0, "Manual");
    ui.click("Save");
    assert.ok(ui.texts().includes("Manual · docs.example.org"));
    ui.click("Actions & Order");
    actionRow(ui, "Manual");
    assert.equal(ui.created, created);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.created, created);
    actionRow(ui, "Manual");
    ui.click("Custom Actions & Search");
    for (const index of [1, 0]) {
        ui.click("Delete");
        assert.match(ui.dialog, /Manual/);
        ui.confirm(index);
        assert.equal(ui.settings.customActions.length, index);
    }
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Actions & Order");
    assert.ok(!ui.texts().includes("macOS Shortcuts"));
});

test("preferences: custom searches keep fixed controls, clamp on deletion and reuse unchanged geometry", (t) => {
    const ui = preferences(t, { customSearches: sites(7) }, { x: 0, y: 0, w: 880, h: 568 });
    ui.click("Custom Actions & Search");
    const add = ui.buttons("Add Search")[0];
    ui.click("Next");
    assert.equal(ui.buttons("Edit…").length, 1);
    assert.ok(ui.buttons("Add Search")[0] === add);
    ui.click("Delete");
    ui.confirm(0);
    assert.equal(ui.buttons("Previous").length, 0);
    assert.equal(ui.buttons("Edit…").length, 6);
    assert.ok(ui.texts().includes("Custom Searches (6)"));
    assert.ok(ui.buttons("Add Search")[0] === add);
});

test("D3: narrow mode row has room for both the heading and count", t => {
    const ui = preferences(t, { uiFontSize: 18 }, { ...smallScreen, w: 640 });
    const heading = ui.nodes("text").find(node => node.label.value === "Other Actions");
    assert.ok(heading.parent.parent.size.w >= 300);
    assert.ok(ui.texts().includes("Pinned Actions · 0/8"));
    assert.equal(ui.buttons("Compact")[0].parent, ui.buttons("Full")[0].parent);
    ui.click("Pin");
    assert.ok(ui.texts().includes("Pinned Actions · 1/8"));
    assert.equal(ui.texts().filter(s => s === "Other Actions").length, 1);
    ui.click("Interface & Language");
    assert.equal(ui.buttons("Pin").length + ui.buttons("Unpin").length + ui.buttons("Full").length, 0);
    assert.ok(!ui.texts().includes("Pinned Actions · 1/8"));
});

test("D3: pin hit area excludes the gap and clears when a recycled row is empty", t => {
    const ui = preferences(t, { actionOrder: ["copy", "paste", "cut"] });
    const button = ui.buttons("Pin")[0];
    const strip = ui.children(button.parent.parent).at(-1);
    const [pin, gap, on, off] = ui.children(strip);
    assert.equal(pin.size.w, button.size.w);
    gap.press();
    assert.equal(ui.settings.pinnedActionIds, undefined);
    pin.press();
    assert.deepEqual(ui.settings.pinnedActionIds, ["copy"]);
    off.press();
    assert.equal(ui.settings.actionEnabled.copy, false);
    on.press(); pin.press();
    assert.equal(ui.settings.actionEnabled.copy, true);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    ui.click("Search Actions…"); ui.submit(0, "not-a-match");
    pin.press(); off.press();
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.equal(ui.settings.actionEnabled.copy, true);
});

test("D3: each action appears once and unpin restores its slot", t => {
    const ui = preferences(t, { actionOrder: ["copy", "paste", "cut"], pinnedActionIds: ["cut", "paste"] });
    const sequence = () => ui.texts().filter(s => ["Copy", "Paste", "Cut", "Other Actions"].includes(s));
    assert.deepEqual(sequence(), ["Cut", "Paste", "Other Actions", "Copy"]);
    assert.ok(ui.texts().includes("Pinned Actions · 2/8"));
    ui.click("Unpin");
    assert.deepEqual(sequence(), ["Paste", "Other Actions", "Copy", "Cut"]);
    assert.equal(ui.buttons("↑").length, numbers(ui).length - 2);
    ui.click("Unpin");
    assert.deepEqual(sequence(), ["Other Actions", "Copy", "Paste", "Cut"]);
    assert.ok(ui.texts().includes("Pinned Actions · 0/8"));
    ui.click("Pin", 2);
    assert.deepEqual(sequence(), ["Cut", "Other Actions", "Copy", "Paste"]);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 3), ["copy", "paste", "cut"]);
    assert.equal(ui.chooser, undefined);
});

test("D3: search can pin and toggle but cannot reorder either section", t => {
    const ui = preferences(t, { pinnedActionIds: ["paste_plain"] });
    ui.click("Search Actions…"); ui.submit(0, "paste");
    assert.equal(ui.buttons("Unpin").length, 1);
    assert.equal(ui.buttons("Pin").length, 1);
    ui.click("Pin");
    assert.deepEqual(ui.settings.pinnedActionIds, ["paste_plain", "paste"]);
    assert.equal(ui.buttons("↑").length + ui.buttons("↓").length, 0);
    assert.ok(!ui.texts().includes("⠿"));
    ui.click("Off", 1);
    assert.equal(ui.settings.actionEnabled.paste, false);
    ui.click("Clear Search");
    assert.equal(actionRow(ui, "Paste"), 1);
});

test("D3: pin and unpin keep a distant action on screen", t => {
    const ui = preferences(t, { customSearches: sites(30) }, smallScreen);
    const last = actionRow(ui, "Site 30");
    ui.click("Pin", last);
    assert.equal(numbers(ui)[0], 1);
    assert.equal(actionRow(ui, "Site 30"), 0);
    ui.click("Unpin");
    assert.equal(numbers(ui).at(-1), 43);
    assert.ok(ui.texts().includes("Site 30"));
});

test("D3: disabled pins count toward the limit and cannot be duplicated", (t) => {
    const ui = preferences(t, { language: "zh-Hant", uiFontSize: 18, customSearches: sites(1), actionEnabled: { copy: false },
        pinnedActionIds: ["copy", "paste", "openlink", "cut", "revealfile", "dictionary", "word_count"] });
    assert.ok(ui.texts().includes("已釘選動作 · 7/8"));
    assert.equal(surface(ui, ui.buttons("關閉")[0]), ui.buttons("動作與排序")[0].fill.value);
    ui.click("搜尋動作…"); ui.submit(0, "site1.example.org");
    ui.click("釘選");
    ui.click("清除搜尋");
    assert.equal(ui.buttons("釘選").length, 0);
    assert.ok(ui.texts().includes("已釘選動作 · 8/8"));
    assert.equal(ui.buttons("取消釘選").length, 8);
    assert.ok(ui.buttons("取消釘選")[0].size.w >= 96);
    ui.click("↑", 6);
    assert.equal(ui.settings.pinnedActionIds[6], "custom:1");
    ui.click("取消釘選", 6);
    assert.equal(ui.settings.pinnedActionIds.length, 7);
    assert.ok(ui.buttons("釘選").length > 0);
    assert.equal(ui.settings.actionEnabled.copy, false);
});

test("preferences: retired edits, choosers and confirmations cannot mutate or reopen a view", (t) => {
    const saved = { customSearches: sites(7) };
    const ui = preferences(t, saved, { x: 0, y: 0, w: 880, h: 568 });
    ui.click("Custom Actions & Search");
    ui.click("Add Search");
    ui.click("Rename…");
    const name = ui.submit;
    ui.click("Custom Actions & Search");
    name(0, "old name");
    assert.ok(ui.submit === name);
    ui.click("Edit…");
    ui.click("Rename…");
    ui.submit(0, "old edit");
    ui.click("Template…");
    const url = ui.submit;
    ui.click("Custom Actions & Search");
    url(0, "https://old.example.org/{text}");
    assert.deepEqual(ui.settings, saved);
    ui.click("Delete");
    const confirm = ui.confirm;
    ui.click("Interface & Language");
    confirm(0);
    ui.click("Excluded Apps");
    ui.click("Choose");
    const chooser = ui.chooser;
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    const shown = ui.shown;
    chooser.onSelect(chooser.choices[0]);
    assert.deepEqual(ui.settings, saved);
    assert.equal(ui.shown, shown);
    ui.click("Custom Actions & Search");
    ui.click("Edit…");
    ui.click("Rename…");
    ui.submit(0, "destroyed");
    ui.click("Template…");
    const submit = ui.submit;
    ui.spoon.stop();
    submit(0, "https://old.example.org/{text}");
    assert.deepEqual(ui.settings, saved);
});

function quickToggles(ui) {
    let statusMenu;
    hs.permissions = { checkAccessibility: () => true, checkEventPosting: () => true };
    hs.hotkey = { bind: () => ({ disable() {} }) };
    hs.eventtap = { eventTypes: {}, addWatcher: () => ({ start() {} }), removeWatcher() {} };
    hs.menubar = { create: () => ({
        setMenu(fn) { statusMenu = fn; }, show() {}, setIcon() {}, setTooltip() {}, destroy() {},
    }) };
    ui.spoon.start();
    ui.spoon.openPreferencesWindow();
    return title => statusMenu().find(item => item.title === "Quick Toggle Actions").menu.find(item => item.title === title).fn();
}

test("preferences: quick toggles update visible controls and disabled pins without reopening", (t) => {
    const ui = preferences(t, { customSearches: sites(1), pinnedActionIds: ["custom:1"] });
    const quick = quickToggles(ui);
    const shown = ui.shown;
    const row = actionRow(ui, "Site 1");
    quick("Site 1");
    assert.equal(ui.settings.actionEnabled["custom:1"], false);
    ui.click("On", row);
    assert.equal(ui.settings.actionEnabled["custom:1"], true);
    quick("Site 1");
    assert.equal(surface(ui, ui.buttons("Off")[row]), ui.buttons("Actions & Order")[0].fill.value);
    assert.deepEqual(ui.settings.pinnedActionIds, ["custom:1"]);
    quick("Enable All Actions");
    assert.ok(ui.texts().includes("Site 1"));
    ui.window.hide();
    quick("Site 1");
    assert.equal(ui.shown, shown);
});

test("context help: clipboard fallback appears on hover, leaving restores converter status", t => {
    const ui = preferences(t, { language: "zh-Hant" });
    ui.click("浮動按鈕");
    for (const name of ["自動浮動按鈕", "剪貼簿備援", "按鈕配色", "按鈕圖示", "懸停展開延遲", "自動隱藏時間", "預覽浮動按鈕"]) {
        assert.equal(ui.texts().filter(s => s === name).length, 1);
    }
    const hit = ui.help(1);
    hit.hover(true);
    assert.ok(ui.texts().some(s => s.includes("⌘C") && s.includes("還原")));
    hit.hover(false);
    assert.ok(!ui.texts().some(s => s.includes("⌘C")));
    ui.click("介面與語言");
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
    ui.click("備份與更新");
    assert.equal(ui.buttons("說明").length, 0);
    assert.equal(ui.settings.enabled, undefined);
});

test("menu and pins: fixed controls and pin count follow moves across a short page", t => {
    const pins = ["copy", "paste", "openmail", "cut", "openlink", "revealfile", "dictionary", "word_count"];
    const ui = preferences(t, { uiDensity: "standard", pinnedActionIds: pins, actionOrder: ["copy", "paste"] }, { ...smallScreen, h: 520 });
    const mode = ui.buttons("Compact")[0];
    assert.ok(ui.texts().includes("Pinned Actions · 8/8"));
    assert.equal(ui.buttons("Pin").length, 0);
    assert.equal(ui.buttons("Unpin").length, 7);
    ui.click("↓", 6);
    assert.ok(ui.texts().includes("Word Count"));
    assert.equal(numbers(ui)[0], 2);
    assert.equal(ui.buttons("Compact")[0], mode);
    mode.press();
    assert.equal(ui.settings.menuMode, "compact");
    assert.deepEqual(ui.settings.pinnedActionIds, [...pins.slice(0, 6), "word_count", "dictionary"]);
    assert.deepEqual(ui.settings.actionOrder.slice(0, 2), ["copy", "paste"]);
    ui.click("Unpin");
    assert.ok(ui.texts().includes("Pinned Actions · 7/8"));
    assert.ok(ui.texts().includes("Paste"));
    ui.click("Pin");
    assert.ok(ui.texts().includes("Pinned Actions · 8/8"));
    assert.equal(ui.settings.pinnedActionIds.at(-1), "paste");
});

test("menu mode survives density changes and reopening without affecting pins", t => {
    const ui = preferences(t, { language: "zh-Hant", pinnedActionIds: ["paste"] });
    ui.click("精簡");
    assert.equal(ui.settings.menuMode, "compact");
    ui.click("介面與語言");
    ui.click("標準");
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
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
    ui.click("Custom Actions & Search");
    ui.click("Search (0)");
    ui.click("Add Search");
    ui.click("Rename…");
    ui.submit(0, "Docs");
    ui.click("Template…");
    ui.submit(0, "https://example.org/search?q={text}");
    ui.click("Save");
    ui.click("Actions & Order");
    const row = actionRow(ui, "Docs");
    const original = ui.settings.actionOrder.indexOf("custom:2");
    ui.click("Off", row);
    ui.click("↑", row - (numbers(ui)[0] === 1 ? 1 : 0));
    for (const title of ["Copy", "Docs"]) {
        ui.click("Search Actions…"); ui.submit(0, title);
        ui.click("Pin", actionRow(ui, title));
        ui.click("Clear Search");
    }
    ui.click("↑");
    const expected = structuredClone(ui.settings);
    assert.deepEqual(expected.pinnedActionIds, ["custom:2", "copy"]);
    assert.equal(expected.actionOrder[original - 1], "custom:2");
    assert.equal(expected.actionEnabled["custom:2"], false);
    assert.equal(expected.customActions[0].output, "preview");
    ui.click("Backup & Updates");
    ui.click("Export");
    finish("/example/settings.json");
    await finishCommand();
    assert.deepEqual(JSON.parse(backup), expected);
    ui.click("Reset Defaults");
    ui.confirm(0);
    assert.deepEqual(ui.settings.customActions, []);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.equal(ui.settings.menuMode, "full");
    assert.equal(ui.settings.actionOrder[3], "search");
    assert.equal(ui.settings.actionEnabled.search, true);
    ui.click("Backup & Updates");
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
    ui.click("Custom Actions & Search");
    ui.click("Edit…");
    ui.click("Rename…");
    ui.submit(0, "Retired");
    ui.click("Template…");
    const pending = ui.submit;
    const replacement = { id: "custom:5", name: "New", urlTemplate: "https://docs.example.org/{text}" };
    const load = async fields => {
        ui.click("Backup & Updates");
        hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify(fields) }) };
        ui.click("Import");
        finish("/example/new.json");
        await finishCommand();
    };
    await load({ customSearches: [replacement], pinnedActionIds: ["custom:1", "custom:5", "custom:5"] });
    pending(0, "https://old.example.org/{text}");
    assert.deepEqual(ui.settings.customActions, [{ ...replacement, type: "search" }]);
    assert.deepEqual(ui.settings.pinnedActionIds, ["custom:5"]);
    ui.click("Actions & Order");
    assert.equal(ui.created, 2);
    actionRow(ui, "New");
    assert.ok(!ui.texts().includes("Site 1"));
    await load({ actionOrder: ["copy", "paste"], actionEnabled: { copy: false }, excludedApps: ["test.App"] });
    assert.deepEqual(ui.settings.customActions, []);
    assert.deepEqual(ui.settings.pinnedActionIds, []);
    assert.deepEqual(ui.settings.autoBadgeExcludedApps, ["test.App"]);
    assert.equal(ui.settings.actionEnabled.copy, false);
    assert.equal(ui.settings.actionOrder.length, 13);
});

test("backup: import preserves the pinned legacy search and its disabled state", async t => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    const legacy = { ...sites(1)[0], name: "Copy Local Time" };
    const fields = { customSearches: [legacy], pinnedActionIds: ["hex_rgb", "unix_local", legacy.id], actionOrder: [legacy.id, "hex_rgb", "unix_local"],
        actionEnabled: { [legacy.id]: false, hex_rgb: true, unix_local: false } };
    hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify(fields) }) };
    ui.click("Backup & Updates");
    ui.click("Import");
    finish("/example/legacy.json");
    await finishCommand();
    assert.deepEqual(ui.settings.customActions, [{ ...legacy, type: "search" }]);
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
    ui.click("Backup & Updates");
    ui.click("Import");
    finish("/example/old.json");
    await finishCommand();
    ui.click("Custom Actions & Search");
    ui.click("Edit…");
    ui.click("Rename…");
    ui.submit(0, "Newer");
    ui.click("Template…");
    ui.submit(0, "https://example.org/{text}");
    ui.click("Save");
    resolveRead({ success: true, result: '{"customSearches":[]}' });
    await finishCommand();
    assert.equal(ui.settings.customActions[0]?.name, "Newer");
    assert.ok(ui.texts().includes("Newer · example.org"));
});

test("A2: native transform draft is saved only after confirmation, edits keep type and ID", t => {
    const ui = preferences(t);
    ui.click("Custom Actions & Search");
    ui.click("Add Action");
    assert.equal(ui.buttons("Shortcut").length, 1);
    assert.equal(ui.buttons("Transform").length, 1);
    ui.click("Cancel");
    assert.deepEqual(ui.settings, {});
    for (const index of [1, 0]) {
        ui.click("Add Action");
        ui.click("Transform");
        ui.click("Rename…");
        ui.submit(0, "Clean");
        ui.click("Choose…");
        assert.equal(ui.chooser.choices.length, 10);
        for (const title of ["URL Encode", "URL Decode"]) {
            const hint = ui.chooser.choices.find(c => c.text.includes(title)).subText;
            assert.match(hint, /香港 Travel/);
            assert.match(hint, /%E9%A6%99%E6%B8%AF%20Travel/);
        }
        assert.match(ui.chooser.choices.find(c => c.text === "Remove Line Breaks").subText, /PDF/);
        choose(ui, "Remove Line Breaks");
        assert.deepEqual(["Copy", "Preview", "Replace"].map(label => ui.buttons(label).length), [1, 1, 1]);
        assert.equal(ui.buttons("Ignore").length, 0);
        ui.click("Replace");
        assert.ok(ui.texts().includes("Name · Clean"));
        assert.ok(ui.texts().includes("Text Transform · Remove Line Breaks"));
        assert.ok(ui.texts().includes("Output"));
        assert.deepEqual(ui.settings, {});
        if (index) ui.click("Cancel");
        else ui.click("Save");
    }
    const item = { id: "custom:1", name: "Clean", type: "transform", operation: "removeLineBreaks", output: "replace" };
    assert.deepEqual(ui.settings.customActions, [item]);
    ui.click("Edit…");
    ui.click("Rename…");
    assert.equal(ui.prefill, "Clean");
    ui.submit(0, "Clean");
    ui.click("Choose…");
    choose(ui, "Uppercase");
    ui.click("Copy");
    ui.click("Save");
    assert.deepEqual(ui.settings.customActions, [{ ...item, operation: "uppercase", output: "copy" }]);
    ui.click("Edit…");
    ui.click("Rename…");
    ui.submit(0, "Late");
    ui.click("Choose…");
    choose(ui, "Lowercase");
    ui.click("Preview");
    const late = ui.buttons("Save")[0];
    ui.click("Actions & Order");
    late.press();
    assert.deepEqual(ui.settings.customActions, [{ ...item, operation: "uppercase", output: "copy" }]);
    actionRow(ui, "Clean");
    ui.click("Custom Actions & Search");
    ui.click("Delete");
    ui.confirm(0);
    assert.deepEqual(ui.settings.customActions, []);
});

test("A2: Traditional Chinese transform chooser includes URL and PDF guidance", t => {
    const ui = preferences(t, { language: "zh-Hant" }, smallScreen);
    ui.click("自訂動作與搜尋");
    assert.ok(ui.texts().includes("自訂動作與搜尋"));
    ui.click("新增動作");
    ui.click("文字轉換");
    ui.click("改名…");
    ui.submit(0, "測試");
    ui.click("選擇…");
    for (const name of ["網址文字編碼", "還原網址文字", "移除換行"]) {
        assert.match(ui.chooser.choices.find(c => c.text.includes(name)).subText, /香港 Travel|PDF/);
    }
    ui.chooser.onSelect(null);
    assert.deepEqual(ui.settings, { language: "zh-Hant" });
});

const sharedActions = [
    { type: "search", name: "Research", urlTemplate: "https://research.example.org/?q={text}" },
    { type: "shortcut", name: "Summary", shortcutName: "Summarize", output: "preview" },
    { type: "transform", name: "Tidy", operation: "trim", output: "copy" },
];

const portableActions = [sharedActions[0], { type: "transform", name: "Lower", operation: "lowercase", output: "preview" }, sharedActions[2]];

async function previewPack(ui, actions = portableActions, schemaVersion = 1) {
    const finish = mockFileDialog();
    hs.osascript = { javascript: async () => ({ success: true, result: JSON.stringify({ format: "popmenu-actions", schemaVersion, actions }) }) };
    ui.click("Import");
    finish("/example/mixed.popmenu.json");
    await finishCommand();
}

test("C1: restore a legacy Douban-only backup, remove the migrated search and reset", async t => {
    const ui = preferences(t);
    const finish = mockFileDialog();
    hs.osascript = { javascript: async () => ({ success: true, result: '{"actionEnabled":{"douban":false}}' }) };
    ui.click("Backup & Updates");
    ui.click("Import"); finish("/example/legacy.json"); await finishCommand();
    assert.equal(ui.settings.customActions[0].name, "Douban Search");
    assert.equal(ui.settings.actionEnabled["custom:1"], false);
    ui.click("Custom Actions & Search");
    ui.click("Delete"); ui.confirm(0);
    assert.deepEqual(ui.settings.customActions, []);
    ui.click("Reset Defaults"); ui.confirm(0);
    assert.ok(!ui.settings.actionOrder.some(id => id.startsWith("douban")));
    assert.deepEqual(ui.settings.customActions, []);
});

test("B2: mixed preview shows destinations and counts, saves once and skips duplicates", async t => {
    const ui = preferences(t);
    const save = hs.userdefaults.set;
    let writes = 0;
    hs.userdefaults.set = (...args) => { writes++; save(...args); };
    ui.click("Custom Actions & Search");
    await previewPack(ui);
    assert.equal(writes, 0);
    ui.help(1).hover(true);
    const text = ui.texts().join();
    for (const value of ["research.example.org", "Lowercase", "Preview", "Trim", "Copy", "3 added"]) assert.ok(text.includes(value), value);
    assert.doesNotMatch(text, /unbound/i);
    ui.click("Cancel");
    assert.equal(writes, 0);
    await previewPack(ui);
    ui.click("Apply");
    assert.equal(writes, 1);
    assert.equal(ui.settings.customActions.length, 3);
    assert.equal(ui.settings.actionEnabled["custom:2"], true);
    await previewPack(ui);
    assert.match(ui.texts().join(), /3 skipped/);
    ui.click("Apply");
    assert.equal(writes, 1);
    ui.click("Actions & Order");
    ui.click("Enable All");
    assert.equal(ui.settings.actionEnabled["custom:2"], true);
});

test("B2: stale preview never overwrites changes, failed writes stay in preview", async t => {
    const ui = preferences(t);
    const quick = quickToggles(ui);
    ui.click("Custom Actions & Search");
    await previewPack(ui);
    quick("Copy");
    const before = structuredClone(ui.settings);
    ui.click("Apply");
    assert.deepEqual(ui.settings, before);
    assert.match(ui.texts().join(), /changed/i);
    const save = hs.userdefaults.set;
    hs.userdefaults.set = () => { throw Error("private failure"); };
    ui.click("Apply");
    assert.deepEqual(ui.settings, before);
    assert.match(ui.texts().join(), /could not save/i);
    assert.doesNotMatch(ui.texts().join(), /private failure/);
    hs.userdefaults.set = save;
    ui.click("Apply");
    assert.equal(ui.settings.actionEnabled.copy, false);
    assert.equal(ui.settings.customActions.length, 3);
});

test("B2: legacy packs containing shortcuts are rejected without changing local actions", async t => {
    const old = { ...sharedActions[1], id: "custom:5", shortcutId: "A" };
    const ui = preferences(t, { customActions: [old], pinnedActionIds: [old.id] });
    const before = structuredClone(ui.settings);
    ui.click("Custom Actions & Search");
    await previewPack(ui, sharedActions);
    assert.equal(ui.buttons("Apply").length, 0);
    assert.match(ui.texts().join(), /macOS Shortcut/i);
    assert.deepEqual(ui.settings, before);
    assert.equal(ui.buttons("Share").length, 0);
    assert.equal(ui.buttons("Export").length, 0);
});

test("B2: shortcuts cannot be shared but still participate in batch delete", t => {
    const customActions = sharedActions.map((a, i) => ({ ...a, id: `custom:${i + 1}` }));
    const ui = preferences(t, { customActions });
    ui.click("Custom Actions & Search");
    assert.equal(ui.buttons("Share").length, 1);
    ui.click("Export");
    assert.equal(ui.buttons("Select").length, 2);
    assert.doesNotMatch(ui.texts().join(), /Summarize/);
    ui.click("Cancel"); ui.click("Select"); ui.click("Select All");
    assert.equal(ui.buttons("Export").length, 0);
    assert.match(ui.texts().join(), /Shortcuts app/);
    ui.click("Delete"); assert.match(ui.dialog, /Summary/); assert.match(ui.dialog, /Tidy/);
    ui.confirm(1);
});

test("B2: failed full backup write does not replace the live settings or report success", async t => {
    const ui = preferences(t, { customSearches: sites(1) });
    ui.click("Backup & Updates");
    const finish = mockFileDialog();
    hs.osascript = { javascript: async () => ({ success: true, result: '{"customActions":[]}' }) };
    hs.userdefaults.set = () => false;
    ui.click("Import"); finish("/example/empty.json"); await finishCommand();
    assert.match(ui.texts().join(), /could not save/i);
    assert.doesNotMatch(ui.texts().join(), /empty.json/);
    ui.click("Custom Actions & Search");
    assert.match(ui.texts().join(), /Site 1/);
});

test("B2: preview pages and retired rename callbacks cannot modify later rows", async t => {
    const ui = preferences(t, {}, smallScreen);
    ui.click("Custom Actions & Search");
    const actions = sites(14).map(({ name, urlTemplate }) => ({ name, urlTemplate, type: "search" }));
    actions[0].name = "Copy";
    await previewPack(ui, actions);
    ui.click("Skip"); choose(ui, "Rename…");
    const late = ui.submit;
    ui.click("Next"); late(0, "Stale");
    ui.click("Previous"); ui.click("Skip"); choose(ui, "Rename…"); ui.submit(0, "Manual");
    ui.click("Next"); ui.click("Apply");
    assert.equal(ui.settings.customActions.length, 14);
    assert.equal(ui.settings.customActions[0].name, "Manual");
    assert.equal(ui.settings.customActions.at(-1).name, "Site 14");
});

test("B2: share one and export selected across pages without local state", async t => {
    const ui = preferences(t, { customSearches: sites(14), pinnedActionIds: ["custom:1"] }, smallScreen);
    ui.click("Custom Actions & Search");
    const finish = mockFileDialog(), written = [];
    hs.osascript = { javascript: async script => {
        written.push(JSON.parse(JSON.parse(script.match(/const text = (.*);/)[1])));
        return { success: true, result: true };
    } };
    ui.click("Share", 1); assert.match(ui.dialog, /private/i); ui.confirm(1);
    assert.deepEqual(written, []);
    ui.click("Share", 1); ui.confirm(0); finish("/example/one.popmenu.json"); await finishCommand();
    ui.click("Export"); ui.click("Select"); ui.click("Next");
    const name = ui.texts().find(s => s.startsWith("Site ")).split(" · ")[0];
    ui.click("Select"); ui.click("Save…"); ui.confirm(0); finish("/example/pair.popmenu.json"); await finishCommand();
    assert.deepEqual(written.map(p => p.actions.map(a => a.name)), [["Site 2"], ["Site 1", name]]);
    for (const p of written) {
        assert.equal(p.format, "popmenu-actions");
        assert.doesNotMatch(JSON.stringify(p), /custom:|pinnedActionIds/);
    }
});

test("B2: cancelled, invalid, oversized, .shortcut or late selection cannot import", async t => {
    const ui = preferences(t);
    ui.click("Custom Actions & Search");
    const finish = mockFileDialog();
    let reads = 0;
    hs.osascript = { javascript: async () => ({ success: true, result: ++reads === 1 ? '{"actionOrder":[]}' : " ".repeat(1048577) }) };
    for (const path of ["", "/backup.json", "/large.json", "/demo.shortcut"]) {
        ui.click("Import"); finish(path); await finishCommand();
        assert.deepEqual(ui.settings, {});
        assert.equal(ui.buttons("Apply").length, 0);
    }
    assert.match(ui.texts().join(), /Shortcuts app/);
    ui.click("Import"); ui.click("Actions & Order"); finish("/stale.json"); await finishCommand();
    ui.click("Custom Actions & Search");
    ui.click("Import"); ui.window.hide(); ui.spoon.openPreferencesWindow(); finish("/hidden.json"); await finishCommand();
    assert.equal(reads, 2);
    assertActionList(ui);
    assert.deepEqual(ui.settings, {});
});

test("D1: categories show distinct rows and add flows without changing order", t => {
    const customActions = sharedActions.map((a, i) => ({ ...a, id: `custom:${i + 1}` }));
    const ui = preferences(t, { customActions });
    ui.click("Custom Actions & Search");
    assert.equal(ui.buttons("Edit…").length, 2);
    assert.match(ui.texts().join(), /Summary · macOS Shortcut/);
    assert.match(ui.texts().join(), /Tidy · Text Transform/);
    assert.doesNotMatch(ui.texts().join(), /research.example.org/);
    ui.click("Add Action");
    assert.equal(ui.buttons("Shortcut").length, 1);
    assert.equal(ui.buttons("Transform").length, 1);
    ui.click("Cancel");
    ui.click("Search (1)");
    assert.equal(ui.buttons("Edit…").length, 1);
    assert.ok(ui.texts().includes("Research · research.example.org"));
    ui.click("Add Search");
    ui.click("Rename…");
    assert.match(ui.prompt, /Search name/);
    ui.submit(0, "Docs");
    ui.click("Template…");
    ui.submit(0, "https://docs.example.org/?q={text}");
    ui.click("Save");
    assert.deepEqual(ui.settings.customActions.slice(0, 3), customActions);
    assert.equal(ui.settings.customActions[3].type, "search");
    assert.ok(ui.texts().includes("Docs · docs.example.org"));
    ui.click("Actions (2)");
    assert.equal(ui.buttons("Edit…").length, 2);
});

test("D1: switching category retires old callbacks and scopes the new page", async t => {
    const ui = preferences(t, { language: "zh-Hant", customSearches: sites(7) }, smallScreen);
    ui.click("自訂動作與搜尋");
    const before = structuredClone(ui.settings);
    ui.click("編輯…"); ui.click("範本…");
    const stale = ui.submit;
    stale(1, "https://new.example.org/q={text}");
    ui.click("自訂動作與搜尋");
    ui.click("自訂搜尋 (7)");
    ui.click("自訂動作 (0)");
    assert.equal(ui.buttons("上一頁").length, 0);
    assert.match(ui.texts().join(), /尚未新增自訂動作/);
    assert.deepEqual(ui.settings, before);
});

test("D1: mixed packs are independent of the active category", async t => {
    const ui = preferences(t, { customSearches: sites(1) });
    ui.click("Custom Actions & Search");
    await previewPack(ui);
    assert.match(ui.texts().join(), /3 added/);
    ui.click("Apply");
    assert.equal(ui.buttons("Edit…").length, 2);
    ui.click("Actions (2)");
    await previewPack(ui);
    assert.match(ui.texts().join(), /3 skipped/);
    ui.click("Cancel"); ui.click("Export");
    assert.equal(ui.buttons("Select").length, 4);
    ui.click("Cancel");
    assert.match(ui.texts().join(), /Tidy/);
    assert.doesNotMatch(ui.texts().join(), /site1.example.org/);
});

test("D2: confirm the exact rows across pages and retry a failed write", t => {
    const ui = preferences(t, { customSearches: sites(14), enabledShortcuts: [{ id: "a", name: "Local" }] }, smallScreen);
    ui.click("Custom Actions & Search");
    ui.click("Search (14)");
    assert.equal(ui.buttons("Delete").length, 6);
    ui.click("Delete", 4);
    assert.match(ui.dialog, /Site 5/);
    ui.confirm(1);
    ui.click("Select"); ui.click("Select All");
    assert.match(ui.texts().join(), /14 selected/);
    ui.click("Deselect All");
    assert.equal(ui.buttons("Delete").length, 0);
    ui.click("Select", 1); ui.click("Next"); ui.click("Select", 2);
    assert.match(ui.texts().join(), /2 selected/);
    ui.click("Delete");
    assert.match(ui.dialog, /2.*\n.*Site 2\n.*Site 9/);
    assert.doesNotMatch(ui.dialog, /Local/);
    const stale = ui.confirm, before = structuredClone(ui.settings);
    ui.click("Previous"); stale(0);
    assert.deepEqual(ui.settings, before);
    const set = hs.userdefaults.set;
    let writes = 0;
    hs.userdefaults.set = (...args) => ++writes === 1 ? false : set(...args);
    ui.click("Delete"); ui.confirm(0);
    assert.match(ui.texts().join(), /could not save/i);
    assert.match(ui.texts().join(), /2 selected/);
    assert.deepEqual(ui.settings, before);
    ui.click("Delete"); ui.confirm(0);
    assert.equal(writes, 2);
    assert.equal(ui.settings.customActions.length, 13);
    assert.ok(!ui.settings.customActions.some(a => ["Site 2", "Site 9"].includes(a.name)));
    assert.equal(ui.settings.customActions.at(-1).shortcutId, "a");
    assert.equal(ui.buttons("Search (12)").length, 1);
});

test("D2: review long lists before deleting, never carry a selection between categories", t => {
    const ui = preferences(t, { customSearches: sites(14), enabledShortcuts: [{ id: "a", name: "Local" }] }, smallScreen);
    ui.click("Custom Actions & Search"); ui.click("Search (14)");
    const before = structuredClone(ui.settings);
    ui.click("Select"); ui.click("Select All"); ui.click("Delete");
    assert.match(ui.dialog, /14.*\n.*Site 1\n/);
    ui.confirm(0); ui.confirm(0);
    assert.match(ui.dialog, /Site 14/);
    ui.confirm(1);
    assert.deepEqual(ui.settings, before);
    ui.click("Actions (1)"); ui.click("Select");
    assert.match(ui.texts().join(), /0 selected/);
    ui.click("Select All"); ui.click("Delete");
    assert.match(ui.dialog, /Local/);
    assert.doesNotMatch(ui.dialog, /Site/);
    ui.confirm(0);
    assert.equal(ui.settings.customActions.length, 14);
    assert.ok(ui.settings.customActions.every(a => a.type === "search"));
});

test("D2: export selected searches without leaking another category or deleting them", async t => {
    const ui = preferences(t, { customSearches: sites(8), enabledShortcuts: [{ id: "a", name: "Local" }] }, smallScreen);
    const before = structuredClone(ui.settings);
    ui.click("Custom Actions & Search"); ui.click("Search (8)");
    const finish = mockFileDialog();
    let saved;
    hs.osascript = { javascript: async script => {
        saved = JSON.parse(JSON.parse(script.match(/const text = (.*);/)[1]));
        return { success: true, result: true };
    } };
    ui.click("Select"); ui.click("Select All"); ui.click("Export"); ui.confirm(0);
    finish("/example/sites.popmenu.json"); await finishCommand();
    assert.equal(saved.actions.length, 8);
    assert.ok(saved.actions.every(a => a.type === "search"));
    assert.deepEqual(ui.settings, before);
});

test("D2: a stale confirmation cannot delete an edited item with the same ID", t => {
    const item = { ...sites(1)[0], type: "search" };
    const ui = preferences(t, { customActions: [item] });
    const controller = ui.spoon.__test.createLivePreferencesController();
    ui.click("Custom Actions & Search");
    ui.click("Delete");
    const changed = { ...item, name: "Replacement" };
    controller.saveCustomAction(changed);
    ui.confirm(0);
    assert.deepEqual(ui.settings.customActions, [changed]);
    assert.match(ui.texts().join(), /Select again/);
});

test("wheel burst: combine steps, reverse and stop at the final row", t => {
    const ui = gestureWindow(t);
    ui.signalWrites = 0;
    for (let i = 0; i < 8; i++) ui.queueWheel(-1);
    ui.queueWheel(2);
    assert.equal(ui.signalWrites, 0);
    ui.flush();
    assert.equal(numbers(ui)[0], 2, "two rows down, one row back");
    const writes = ui.signalWrites;
    ui.flush();
    assert.equal(ui.signalWrites, writes);
    assert.ok(writes < 100, `burst caused ${writes} writes`);
});

test("action rows: no help buttons except for menu mode; long labels reveal only their name", t => {
    const name = "寬".repeat(28);
    const ui = preferences(t, { language: "zh-Hant", customSearches: [{ ...sites(1)[0], name }] });
    assert.equal(ui.buttons("說明").length, 1);
    scrollToEnd(ui);
    const label = ui.nodes("text").find(n => n.label.value.startsWith("寬"));
    assert.ok(label.label.value.endsWith("…"));
    label.hover(true);
    assert.ok(ui.texts().includes(name));
    label.hover(false);
    assert.ok(!ui.texts().includes(name));
});


test("wheel burst: reverse at a boundary and cancel stale redraws on navigation, drag or hide", t => {
    const ui = gestureWindow(t);
    ui.queueWheel(3);
    ui.queueWheel(-1);
    ui.flush();
    assert.equal(numbers(ui)[0], 2);
    for (const interrupt of [
        () => ui.send(4, ui.at(2, 42), { scrollingDeltaY: -1 }),
        () => { ui.click("Search Actions…"); ui.submit(1, ""); },
        () => { ui.click("Floating Badge"); ui.click("Actions & Order"); },
        () => { ui.send(1, ui.at(2)); ui.send(2, ui.at(2)); },
        () => { ui.window.hide(); ui.spoon.openPreferencesWindow(); },
    ]) {
        ui.time += 0.3;
        ui.queueWheel(-2);
        const pending = ui.timers.at(-1);
        assert.ok(!pending.stopped);
        interrupt();
        ui.flush();
        assert.ok(pending.stopped);
        const visible = numbers(ui);
        pending.fn();
        assert.deepEqual(numbers(ui), visible);
    }
});


test("auto density shows ten actions excluding both headers, even at the pin limit", t => {
    const ids = ["copy", "paste", "openmail", "cut", "openlink", "revealfile", "dictionary", "zh_convert", "case_convert", "word_count"];
    const ui = preferences(t, { pinnedActionIds: ids, actionOrder: ids });
    const frame = { ...ui.frame };
    assert.equal(ui.buttons("Unpin").length, 8);
    assert.equal(numbers(ui).length, 10);
    assert.ok(ui.texts().includes("Other Actions"));
    for (let count = 8; count > 0; count--) {
        ui.click("Unpin");
        assert.equal(numbers(ui).length, 10);
        assert.deepEqual(ui.frame, frame);
    }
    assert.equal(ui.buttons("Pin").length, 10);
});

test("lifecycle: nested relayout never shows a destroyed window", t => {
    for (const h of [568, 800]) {
        const screen = { x: 0, y: 0, w: 880, h: 568 };
        const ui = preferences(t, { customSearches: sites(1) }, screen);
        const actions = ui.window;
        ui.click("Custom Actions & Search");
        ui.click("Delete");
        ui.confirm(0);
        screen.h = h;
        ui.click("Actions & Order");
        assert.equal(ui.window === actions, h === 568);
        assert.ok(ui.texts().includes("Actions & Order"));
        ui.spoon.stop();
        assert.equal(ui.destroyed, ui.created);
    }
});

test("native pages are built on demand, reused at the current position and released on stop", t => {
    const ui = preferences(t);
    const actions = ui.window;
    assert.equal(ui.created, 1);
    ui.click("Interface & Language");
    const settings = ui.window;
    assert.notEqual(settings, actions);
    ui.click("Floating Badge");
    assert.equal(ui.window, settings);
    ui.frame.x += 24;
    const moved = { ...ui.frame };
    ui.click("Actions & Order");
    assert.equal(ui.window, actions);
    assert.deepEqual(ui.frame, moved);
    ui.click("Excluded Apps");
    assert.equal(ui.window, settings);
    ui.window.hide();
    ui.spoon.openPreferencesWindow();
    assert.equal(ui.window, actions);
    assert.equal(ui.created, 2);
    ui.spoon.stop();
    assert.equal(ui.destroyed, 2);
});

test("wheel: short Magic Mouse swipe batches once, fast swipes travel farther and the footer stays fixed", t => {
    const ui = gestureWindow(t, { uiDensity: "standard" }, { x: 0, y: 25, w: 1280, h: 900 });
    const range = () => ui.texts().find(text => text.includes(" / 40"));
    assert.match(range(), /^1–15 /);
    const enable = ui.buttons("Enable All")[0];
    for (const delta of [-3, -1]) ui.queueWheel(delta);
    const timer = ui.timers.at(-1);
    // Two packets 24 ms apart used to change both the range and indicator twice.
    ui.time += 0.024;
    if (timer.interval <= 0.024) { timer.stop(); timer.fn(); }
    for (const delta of [-3, -1]) ui.queueWheel(delta);
    assert.match(range(), /^1–15 /);
    ui.flush();
    assert.match(range(), /^3–17 /);
    assert.equal(ui.buttons("Scroll Up").length + ui.buttons("Scroll Down").length, 0);
    assert.equal(ui.buttons("Enable All")[0], enable);
    ui.time += 0.35;
    for (let i = 0; i < 8; i++) ui.queueWheel(-3);
    ui.flush();
    assert.ok(numbers(ui)[0] > 6);
    assert.equal(ui.writes, 0);
});

test("wheel: a small tail cannot cause a second jump, but a new gesture still responds", t => {
    const ui = gestureWindow(t);
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 2);
    ui.signalWrites = 0;
    ui.time += 0.08;
    ui.wheel(-2);
    assert.equal(ui.signalWrites, 0);
    assert.equal(numbers(ui)[0], 2);
    ui.time += 0.3;
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 3);
    ui.wheel(1);
    assert.equal(numbers(ui)[0], 2);
});

test("wheel: the indicator keeps its length on the way to the last row", t => {
    const ui = gestureWindow(t, { uiDensity: "standard" }, { x: 0, y: 25, w: 1280, h: 900 });
    const accent = ui.buttons("Enable All")[0].fill.value;
    const track = ui.window.elements.filter(n => n.kind === "rectangle" && n.size?.w === 4 && n.size?.h === 19);
    const thumb = () => track.filter(bar => bar.fill.value === accent);
    const length = thumb().length;
    assert.ok(length && thumb()[0] === track[0]);
    for (let i = 0; i < 25; i++) {
        ui.time += 0.3;
        ui.wheel(-1);
        assert.equal(thumb().length, length);
    }
    assert.equal(numbers(ui).at(-1), 40);
    assert.equal(thumb().at(-1), track.at(-1));
    assert.equal(ui.buttons("Scroll Up").length + ui.buttons("Scroll Down").length, 0);
    ui.signalWrites = 0;
    ui.wheel(-20);
    assert.equal(ui.signalWrites, 0);
});

test("wheel: losing window hit testing after measurement restores button navigation", t => {
    const ui = gestureWindow(t);
    ui.top.title = "Other app";
    ui.wheel(-1);
    assert.equal(ui.buttons("Scroll Down").length, 0);
    hs.window.windowAtPoint = () => { throw Error("unavailable"); };
    ui.wheel(-1);
    assert.equal(numbers(ui)[0], 1);
    ui.click("Scroll Down");
    assert.equal(numbers(ui)[0], 2);
});

test("wheel: narrow fallback controls leave room for the range and enabled count at 18 pt", t => {
    const ui = preferences(t, { uiFontSize: 18, customSearches: sites(27) }, { ...smallScreen, w: 568 });
    const down = ui.buttons("Down")[0] || ui.buttons("Scroll Down")[0];
    down.press();
    const up = ui.buttons("Up")[0] || ui.buttons("Scroll Up")[0];
    const footer = ui.children(down.parent);
    const available = ui.frame.w - ui.buttons("Actions & Order")[0].parent.parent.size.w - 1 - 28;
    // Native widths: Enable All 101 pt including padding, 40 enabled 92 pt.
    const remaining = available - 101 - up.size.w - down.size.w - (footer.length - 1) * down.parent.gap;
    assert.ok(remaining >= 92, `only ${remaining} pt for the range`);
    assert.match(ui.texts().join(" "), /2–5\s*\/\s*40\s+40 enabled/);
    up.press();
    assert.equal(numbers(ui)[0], 1);
});

test("wheel: scroll buttons appear only on failure and retire after AX recovers", t => {
    const ui = gestureWindow(t);
    const ax = hs.ax.applicationElement;
    const reopen = () => { ui.window.hide(); ui.spoon.openPreferencesWindow(); ui.flush(); };
    assert.equal(ui.buttons("Scroll Down").length, 0);
    hs.ax.applicationElement = () => { throw Error("AX unavailable"); };
    reopen();
    const down = ui.buttons("Scroll Down")[0];
    assert.ok(down?.size.w > 0);
    down.press();
    assert.equal(numbers(ui)[0], 2);
    assert.equal(ui.buttons("Scroll Up")[0].size.w, down.size.w);
    hs.ax.applicationElement = ax;
    reopen();
    assert.equal(ui.buttons("Scroll Down").length + ui.buttons("Scroll Up").length, 0);
    down.press();
    assert.equal(numbers(ui)[0], 1);
});

test("App packs: narrow preview discloses recipient, steps and data before applying and supports rename", async t => {
    const ui = preferences(t, {}, smallScreen);
    ui.click("Custom Actions & Search");
    const item = { type: "app", name: "Read this", operation: "easydict.query", prepare: ["removeLineBreaks", "normalizeWhitespace", "trim"] };
    await previewPack(ui, [item], 2);
    assert.ok(ui.buttons("Details").length);
    ui.click("Details");
    assert.match(ui.dialog, /Remove Line Breaks → Normalize Whitespace → Trim → Easydict/);
    assert.match(ui.dialog, /selection/i);
    ui.confirm(0);
    assert.deepEqual(ui.settings, {});
    ui.click("Apply");
    assert.deepEqual(ui.settings.customActions, [{ id: "custom:1", ...item }]);
    ui.click("Edit…"); ui.submit(0, "PDF");
    assert.deepEqual(ui.settings.customActions, [{ ...item, id: "custom:1", name: "PDF" }]);
    await previewPack(ui, [{ ...item, name: "PDF" }], 2);
    assert.match(ui.texts().join(), /1 skipped/);
    ui.click("Cancel");
    const reopened = preferences(t, structuredClone(ui.settings));
    reopened.click("Custom Actions & Search");
    assert.match(reopened.texts().join(), /PDF · App · Easydict/);
});

test("App packs: plain translation can be added after upgrade and is not restored on reset", async t => {
    const ui = preferences(t, { actionEnabled: { bob: false, easydict: true } });
    ui.click("Custom Actions & Search");
    await previewPack(ui, [{ type: "app", name: "Bob Translate", operation: "bob.translate" }], 2);
    assert.match(ui.texts().join(), /1 added/);
    ui.click("Details"); assert.match(ui.dialog, /Bob Translate/); assert.match(ui.dialog, /Automation/); ui.confirm(0);
    ui.click("Apply");
    assert.deepEqual(ui.settings.customActions[0].prepare, []);
    assert.equal(ui.settings.actionEnabled["custom:1"], true);
    ui.click("Reset Defaults"); ui.confirm(0);
    assert.deepEqual(ui.settings.customActions, []);
    for (const id of ["bob", "easydict"]) {
        assert.ok(!ui.settings.actionOrder.includes(id));
        assert.ok(!Object.hasOwn(ui.settings.actionEnabled, id));
    }
});


test("preferences: shortcut output choices share one native row when adding and editing", t => {
    for (const editing of [false, true]) {
        const customActions = editing ? [{ id: "custom:1", type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "Notes", output: "copy" }] : [];
        const ui = preferences(t, { customActions });
        ui.click("Interface & Language");
        ui.click("Custom Actions & Search");
        ui.click(editing ? "Edit…" : "Add Action");
        const outputs = ["Copy", "Preview", "Replace", "Ignore"].map(label => ui.buttons(label)[0]);
        assert.ok(outputs.every(Boolean), "all four shortcut output choices are visible");
        assert.ok(outputs.every(button => button.parent === outputs[0].parent), "all output choices share one segmented control");
        assert.equal(ui.texts().filter(text => text === "Output").length, 1, "the output label appears once");
        const row = rowSlot(outputs[0]);
        const descendants = parent => [parent, ...ui.children(parent).flatMap(descendants)];
        const strip = descendants(row).find(node => node.kind === "horizontal" && ui.children(node).length >= 4
            && ui.children(node).every(cell => cell.kind === "rectangle" && cell.press));
        assert.ok(strip, "mouse hit regions cover the output segments");
        const cells = ui.children(strip);
        assert.equal(cells.reduce((width, cell) => width + cell.size.w, 0), outputs.reduce((width, button) => width + button.size.w, 0));
        outputs[3].press();
        if (editing) {
            ui.click("Save");
            assert.equal(ui.settings.customActions[0].output, "ignore", "selecting Ignore saves the matching output mode");
        }
    }
});


test("preferences: shortcut output hit regions route segment centers and edges", t => {
    const modes = ["copy", "preview", "replace", "ignore"];
    for (let i = 0; i < modes.length; i++) for (const fraction of [0.01, 0.5, 0.99]) {
        const ui = preferences(t, { customActions: [{ id: "custom:1", type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "Notes", output: "copy" }] });
        ui.click("Interface & Language");
        ui.click("Custom Actions & Search");
        ui.click("Edit…");
        const button = ui.buttons(["Copy", "Preview", "Replace", "Ignore"][i])[0];
        const row = rowSlot(button);
        const descendants = parent => [parent, ...ui.children(parent).flatMap(descendants)];
        const strip = descendants(row).find(node => node.kind === "horizontal" && ui.children(node).length > 4
            && ui.children(node).every(cell => cell.kind === "rectangle" && cell.press));
        assert.ok(strip, "segmented pointer layer exists");
        const cells = ui.children(strip);
        const width = button.size.w;
        const x = (i + fraction) * width;
        let offset = 0;
        const hit = cells.find(cell => {
            const contains = x >= offset && x < offset + cell.size.w;
            offset += cell.size.w;
            return contains;
        });
        assert.ok(hit, `missing hit region at ${fraction} in segment ${i}`);
        hit.press();
        ui.click("Save");
        assert.equal(ui.settings.customActions[0].output, modes[i], `segment ${i} at ${fraction}`);
    }
});
