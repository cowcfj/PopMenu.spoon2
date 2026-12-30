const test = require("node:test");
const assert = require("node:assert/strict");

const spoonPath = require.resolve("../PopMenu.spoon2/init.js");
const noop = () => {};

function loadSpoon(t, settings = {}) {
    const previousHs = globalThis.hs;
    const cached = require.cache[spoonPath];
    delete require.cache[spoonPath];
    const store = { "popmenu.settings.v1": settings };
    globalThis.hs = {
        userdefaults: {
            get: (key) => structuredClone(store[key]),
            set: (key, value) => { store[key] = structuredClone(value); },
        },
        notify: { show: noop },
    };
    const spoon = require(spoonPath);
    t.after(() => {
        spoon.stop();
        if (cached) require.cache[spoonPath] = cached;
        else delete require.cache[spoonPath];
        if (previousHs === undefined) delete globalThis.hs;
        else globalThis.hs = previousHs;
    });
    return { spoon, store };
}

function settingsRoundTrip(t) {
    const { spoon, store } = loadSpoon(t);
    return (settings) => {
        store["popmenu.settings.v1"] = settings;
        spoon.init();
        spoon.toggleEnabled(); // Persist through the public interface.
        return store["popmenu.settings.v1"];
    };
}

test("settings: shortcut outputs round trip and unknown modes never opt into copying", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const saved = roundTrip({ enabledShortcuts: [null, { id: "1", name: "Old" },
        { id: "2", name: "Copy", output: "copy" }, { id: " 3 ", name: " Show ", output: "preview", extra: true },
        { id: "3", name: "Duplicate" }, { id: "4", name: "Run", output: "ignore" },
        { id: "5", name: "Future", output: "unknown" }, { id: "6", name: "Invalid", output: null }] });
    assert.deepEqual(saved.customActions.map(a => [a.shortcutId, a.shortcutName, a.output]), [
        ["1", "Old", "copy"], ["2", "Copy", "copy"], ["3", "Show", "preview"],
        ["4", "Run", "ignore"], ["5", "Future", "ignore"], ["6", "Invalid", "ignore"],
    ]);
    assert.equal(saved.customActions[1].name, "Copy (2)");
    assert.deepEqual(roundTrip(saved).customActions, saved.customActions);
});

const defaultIds = ["openlink", "openmail", "revealfile", "search", "copy", "cut", "copy_markdown", "paste", "paste_plain",
    "dictionary", "zh_convert", "case_convert", "word_count"];

test("settings: retiring built-in translations preserves imported actions, shortcuts and remaining pins", t => {
    const load = settingsRoundTrip(t);
    const customActions = [
        { id: "custom:1", type: "app", name: "PDF", operation: "easydict.query", prepare: ["trim"] },
        { id: "custom:2", type: "shortcut", name: "Translate", shortcutName: "Bob", shortcutId: "local", output: "ignore" },
    ];
    const old = { customActions, actionOrder: ["bob", "custom:2", "copy", "easydict", "custom:1"],
        actionEnabled: { bob: false, easydict: true, "custom:1": false, "custom:2": true },
        pinnedActionIds: ["easydict", "custom:1", "bob", "copy", "custom:2"] };
    const saved = load(old);
    assert.deepEqual(saved.customActions, customActions);
    assert.deepEqual(saved.pinnedActionIds, ["custom:1", "copy", "custom:2"]);
    assert.deepEqual(saved.actionOrder, ["custom:2", "copy", "custom:1", ...defaultIds.filter(id => id !== "copy")]);
    assert.equal(saved.actionEnabled["custom:1"], false);
    assert.equal(saved.actionEnabled["custom:2"], true);
    for (const id of ["bob", "easydict"]) assert.ok(!Object.hasOwn(saved.actionEnabled, id));
    assert.deepEqual(load(saved).customActions, customActions);
    assert.deepEqual(load({ actionOrder: ["bob", "easydict"] }).customActions, []);
});

const doubanTemplates = ["https://www.douban.com/search?q={text}",
    "https://search.douban.com/movie/subject_search?search_text={text}",
    "https://search.douban.com/book/subject_search?search_text={text}"];

test("C1: old douban ids migrate once, preserving order, pins and disabled states", t => {
    const load = settingsRoundTrip(t);
    assert.deepEqual(load({}).actionOrder, defaultIds);
    const site = { id: "custom:2", name: "豆瓣搜尋", urlTemplate: doubanTemplates[0] };
    const old = { language: "zh-Hant", actionOrder: ["douban_book", "copy", "douban", "douban_movie"],
        actionEnabled: { douban: false, douban_movie: true }, pinnedActionIds: ["douban_movie", "copy"], customSearches: [site] };
    const saved = load(old);
    const [original, main, film, book] = saved.customActions;
    assert.deepEqual(original, { ...site, type: "search" });
    assert.deepEqual([main.name, film.name, book.name], ["豆瓣搜尋 (2)", "豆瓣電影搜尋", "豆瓣讀書搜尋"]);
    assert.deepEqual([main, film, book].map(a => a.urlTemplate), doubanTemplates);
    assert.deepEqual(saved.actionOrder.slice(0, 4), [book.id, "copy", main.id, film.id]);
    assert.deepEqual(saved.pinnedActionIds, [film.id, "copy"]);
    assert.deepEqual([main, film, book].map(a => saved.actionEnabled[a.id]), [false, true, false]);
    assert.ok(!Object.keys(saved.actionEnabled).some(id => id.startsWith("douban")));
    assert.deepEqual(load(saved).customActions, saved.customActions);
    assert.deepEqual(load({ ...saved, customActions: [original] }).customActions, [original]);
    assert.equal(load({ pinnedActionIds: ["douban_book"] }).customActions[0].name, "Douban Book");
    assert.equal(load({ actionEnabled: { douban_movie: false } }).customActions.length, 1);
});

test("C1: migrated search uses the original URL with a single encoding", t => {
    const env = startSpoon(t, { actionOrder: ["douban"], pinnedActionIds: ["douban"] });
    const item = env.popup(" C++ & JS ")[0];
    assert.equal(item.title, "Douban Search");
    item.fn();
    assert.deepEqual(env.openedURLs, ["https://www.douban.com/search?q=C%2B%2B%20%26%20JS"]);
});

test("A3: shortcut group expands in place and migration works offline", t => {
    const load = settingsRoundTrip(t);
    const pins = ["shortcuts", ...defaultIds.slice(0, 9)];
    const name = "星".repeat(51);
    const saved = load({ actionOrder: ["copy", "shortcuts", "cut"], actionEnabled: { shortcuts: false },
        customSearches: [search], pinnedActionIds: pins, enabledShortcuts: [null, { id: "", name }, { id: "A", name },
            { id: "A", name: "duplicate" }, { id: "B", name, output: "preview" }] });
    const [, a, b] = saved.customActions;
    assert.deepEqual([a.shortcutId, b.shortcutId], ["A", "B"]);
    assert.equal(a.shortcutName, name);
    assert.notEqual(a.name, b.name);
    assert.ok([a,b].every(x => [...x.name].length <= 40));
    assert.deepEqual(saved.actionOrder.slice(0, 4), ["copy", a.id, b.id, "cut"]);
    assert.deepEqual(saved.pinnedActionIds, [a.id, ...pins.slice(1, 8)]);
    assert.deepEqual([a.output, b.output], ["copy", "preview"]);
    assert.deepEqual([a,b].map(x => saved.actionEnabled[x.id]), [false, false]);
    assert.ok(!("shortcuts" in saved.actionEnabled) && !("enabledShortcuts" in saved));
    assert.deepEqual(load(saved).customActions, saved.customActions);
    assert.deepEqual(load({ ...saved, enabledShortcuts: [{ id: "A", name }] }).customActions, saved.customActions);
    assert.deepEqual(load({ enabledShortcuts: [], pinnedActionIds: ["shortcuts"] }).pinnedActionIds, []);
});

test("A3: successful first save explains migration only once", t => {
    const env = startSpoon(t, { enabledShortcuts: [{ id: "a", name: "Example" }] });
    const notices = () => env.notifications.filter(s => /Actions & Order/.test(s));
    assert.equal(notices().length, 0);
    const save = hs.userdefaults.set;
    hs.userdefaults.set = () => false;
    env.spoon.toggleEnabled();
    assert.equal(notices().length, 0);
    hs.userdefaults.set = save;
    env.spoon.toggleEnabled();
    env.spoon.toggleEnabled();
    assert.equal(notices().length, 1);
});

const search = { id: "custom:1", name: "GitHub Code", urlTemplate: "https://github.com/search?q={text}&type=code" };

test("template: encode only text once in a query value or path", (t) => {
    const { buildSearchURL } = loadSpoon(t).spoon.__test;
    assert.equal(typeof buildSearchURL, "function");
    assert.equal(buildSearchURL(search.urlTemplate, " C++ & JS "), "https://github.com/search?q=C%2B%2B%20%26%20JS&type=code");
    const base = "https://xn--fsq.example.org:443/%2F/";
    for (const [text, encoded] of [["台北", "%E5%8F%B0%E5%8C%97"], ["#/測試?%20", "%23%2F%E6%B8%AC%E8%A9%A6%3F%2520"], ["a\n😀", "a%0A%F0%9F%98%80"]]) {
        assert.equal(buildSearchURL(base + "{text}?lang=en", text), base + encoded + "?lang=en");
    }
    for (const value of ["", "  ", "\ud800", ".", ".."]) assert.equal(buildSearchURL(base + "{text}", value), null);
    assert.equal(buildSearchURL(base + "%2e{text}", "."), null);
    assert.equal(buildSearchURL("https://example.org?q={text}", ".."), "https://example.org?q=..");
});

test("template: reject ambiguous, malformed or dynamic destinations", (t) => {
    const { buildSearchURL } = loadSpoon(t).spoon.__test;
    assert.equal(typeof buildSearchURL, "function");
    for (const url of [null, 123, "http://example.org/{text}", "https://{text}.org/", "https://me@example.org/{text}",
        "https://example.org:{text}/", "https://example.org:0/{text}", "https://example.org:65536/{text}",
        "https://127.0.0.1/{text}", "https://-bad.org/{text}", "https://example..org/{text}", "https://example.org\\evil.org/{text}",
        ...["{TEXT}", "{text}/{other}", "{text}/{text}", "no-token", "a b/{text}", "?{text}=1", "?x=a&{text}=b", "?x={text}#a",
            "#q={text}", "?q=%%{text}", "?q={text}\n", "?q=%2q{text}"].map(path => "https://example.org/" + path)]) {
        assert.equal(buildSearchURL(url, "word"), null, String(url));
    }
});

test("settings: retired actions disappear without reordering other actions or pins", t => {
    const reload = settingsRoundTrip(t);
    const saved = reload({ actionOrder: ["copy", "hex_rgb", "unix_local", "cut"],
        actionEnabled: { hex_rgb: true, unix_local: false, cut: false }, pinnedActionIds: ["hex_rgb", "unix_local", "cut"] });
    assert.deepEqual(saved.actionOrder.slice(0, 2), ["copy", "cut"]);
    assert.equal(saved.actionEnabled.cut, false);
    assert.deepEqual(saved.pinnedActionIds, ["cut"]);
    for (const settings of [saved, reload(saved), reload({})]) {
        assert.deepEqual([...settings.actionOrder].sort(), [...defaultIds].sort());
        for (const id of ["hex_rgb", "unix_local"]) {
            assert.ok(!settings.actionOrder.includes(id));
            assert.ok(!Object.hasOwn(settings.actionEnabled, id));
        }
    }
});

test("A1: search survives migration twice", t => {
    const roundTrip = settingsRoundTrip(t);
    const saved = roundTrip({ customSearches: [search], actionEnabled: { [search.id]: false },
        actionOrder: [search.id, "copy", search.id], pinnedActionIds: [search.id] });
    assert.deepEqual(saved.customActions, [{ ...search, type: "search" }]);
    for (const settings of [saved, roundTrip(saved)]) {
        assert.deepEqual(settings.customActions, saved.customActions);
        assert.ok(!Object.hasOwn(settings, "customSearches"));
        assert.equal(settings.actionEnabled[search.id], false);
        assert.equal(settings.actionOrder[0], search.id);
        assert.equal(new Set(settings.actionOrder).size, settings.actionOrder.length);
        assert.deepEqual(settings.pinnedActionIds, [search.id]);
    }
});

test("A1: an explicit customActions field never revives old searches", t => {
    const roundTrip = settingsRoundTrip(t);
    for (const customActions of [[], null, {}, [search]]) {
        const saved = roundTrip({ customActions, customSearches: [search] });
        assert.deepEqual(saved.customActions, []);
        assert.ok(!Object.hasOwn(saved, "customSearches"));
    }
    const valid = { ...search, type: "search", id: "custom:8" };
    const saved = roundTrip({ customActions: [null, { ...search, type: "unknown" }, valid], customSearches: [search] });
    assert.deepEqual(saved.customActions, [valid]);
    assert.ok(!saved.actionOrder.includes(search.id));
});

test("settings: custom search and pins round trip with only valid references", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const legacy = roundTrip({ searchEngineURL: "https://example.org?q=" });
    assert.deepEqual(legacy.actionOrder, defaultIds);
    assert.deepEqual(legacy.customActions, []);
    assert.deepEqual(legacy.pinnedActionIds, []);
    const other = { ...search, id: "custom:8", name: "Docs" };
    const saved = roundTrip({ searchEngineURL: legacy.searchEngineURL,
        customSearches: [null, { ...search, id: "copy" }, { ...search, name: " GitHub Code ", extra: 1 },
            { ...search, name: "Duplicate ID" }, ...["github code", "COPY", "複製", "-", "", 3, "a\nb", "😀".repeat(41)].map(name => ({ ...other, name })),
            ...["custom:0", "custom:01", "custom:9007199254740992", 5].map(id => ({ ...other, id })), { ...other, urlTemplate: "invalid" }, other],
        actionEnabled: { "custom:1": false, "custom:2": true }, actionOrder: ["custom:1", "copy", "custom:1", "custom:2"],
        pinnedActionIds: ["custom:1", "copy", "custom:1", "custom:2", null, "cut", "openlink", "paste", "search", "bob", "openmail", "dictionary", "word_count", "shortcuts"],
    });
    assert.deepEqual(saved.customActions, [search, other].map(item => ({ ...item, type: "search" })));
    assert.deepEqual(saved.actionOrder.slice(0, 3), ["custom:1", "copy", "openlink"]);
    assert.deepEqual(saved.actionOrder.slice(-1), ["custom:8"]);
    assert.equal(saved.actionOrder.length, legacy.actionOrder.length + saved.customActions.length);
    assert.equal(saved.actionEnabled[search.id], false);
    assert.equal(saved.actionEnabled[other.id], true);
    assert.equal(saved.actionEnabled["custom:2"], undefined);
    assert.deepEqual(saved.pinnedActionIds, [search.id, "copy", "cut", "openlink", "paste", "search", "openmail", "dictionary"]);
    for (const id of ["dictionary", "word_count"]) {
        assert.ok(saved.actionOrder.includes(id));
        assert.equal(saved.actionEnabled[id], legacy.actionEnabled[id]);
    }
    assert.equal(saved.searchEngineURL, "https://example.org?q=");
    assert.deepEqual(roundTrip(saved), { ...saved, enabled: !saved.enabled });
});

test("settings: keeps first valid occurrence and preserves disabled actions on reload", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const defaults = roundTrip({});
    const saved = roundTrip({
        actionOrder: ["copy", "paste_plain", "copy", "pot", "paste", "paste_plain"],
        actionEnabled: { cut: false },
    });
    assert.deepEqual(saved.actionOrder.slice(0, 5), ["copy", "paste_plain", "paste", "openlink", "openmail"]);
    assert.deepEqual([...saved.actionOrder].sort(), [...defaults.actionOrder].sort());
    assert.equal(saved.actionEnabled.cut, false);
    assert.deepEqual(roundTrip(saved).actionOrder, saved.actionOrder);
});

test("settings: ignores malformed orders, unknown IDs and non-string IDs", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const defaults = roundTrip({});
    for (const actionOrder of ["copy", null, ["unknown", "toString", ["copy"], 1, null]]) {
        assert.deepEqual(roundTrip({ actionOrder }).actionOrder, defaults.actionOrder);
    }
});

test("settings: migrates legacy app exclusions to automatic badge rules", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const saved = roundTrip({
        excludedApps: [
            "net.tenshu.Hammerspoon-2",
            "com.apple.ScreenContinuity",
            "com.apple.loginwindow",
            "com.example.Editor",
            " com.example.Editor ",
        ],
    });
    assert.deepEqual(saved.autoBadgeExcludedApps, ["com.example.Editor"]);
    assert.equal(Object.hasOwn(saved, "excludedApps"), false);
});

test("settings: prefers and normalizes new automatic badge rules", (t) => {
    const roundTrip = settingsRoundTrip(t);
    const saved = roundTrip({
        excludedApps: ["com.example.Legacy"],
        autoBadgeExcludedApps: [" com.example.Editor ", "", null, "com.example.Editor", 7],
    });
    assert.deepEqual(saved.autoBadgeExcludedApps, ["com.example.Editor"]);
    assert.equal(Object.hasOwn(saved, "excludedApps"), false);

    const fallback = roundTrip({ excludedApps: ["com.example.Legacy", "com.apple.loginwindow"] });
    assert.deepEqual(fallback.autoBadgeExcludedApps, ["com.example.Legacy"]);
    assert.equal(Object.hasOwn(fallback, "excludedApps"), false);

    const defaults = roundTrip({ autoBadgeExcludedApps: "invalid" });
    assert.deepEqual(defaults.autoBadgeExcludedApps, []);
});

const textType = "public.utf8-plain-text";

function startSpoon(t, settings, imageAPI = {}) {
    const { spoon } = loadSpoon(t, settings);
    const previousPoint = globalThis.HSPoint;
    const previousImage = globalThis.HSImage;
    const previousSize = globalThis.HSSize;
    globalThis.HSPoint = class { constructor(x, y) { this.x = x; this.y = y; } };
    globalThis.HSSize = class { constructor(w, h) { this.w = w; this.h = h; } };
    globalThis.HSImage = {
        fromPath: () => null,
        fromSymbol: () => null,
        ...imageAPI,
    };
    t.after(() => {
        if (previousPoint === undefined) delete globalThis.HSPoint;
        else globalThis.HSPoint = previousPoint;
        if (previousImage === undefined) delete globalThis.HSImage;
        else globalThis.HSImage = previousImage;
        if (previousSize === undefined) delete globalThis.HSSize;
        else globalThis.HSSize = previousSize;
    });
    let changeCount = 0;
    const board = {
        items: [{ [textType]: "original", "public.html": "<b>original</b>" }],
        get changeCount() { return changeCount; },
        readItems: () => structuredClone(board.items),
        readString: () => board.items[0]?.[textType] ?? null,
        readHTML: () => board.items[0]?.["public.html"] ?? null,
        writeItems(items) { board.items = structuredClone(items); changeCount++; return true; },
        writeString: (text) => board.writeItems([{ [textType]: text }]),
        clear: () => board.writeItems([]),
    };
    const env = {
        spoon, board,
        statusBar: null,
        front: { pid: 101, bundleID: "test.A", isRunning: true, isActive: true },
        activate(app, notify = true) {
            env.front.isActive = false;
            env.front = app;
            app.isActive = true;
            if (notify) env.onActivate(app);
        },
        drag() {
            env.watcher({ code: 1, location: { x: 10, y: 100 } });
            env.watcher({ code: 2, location: { x: 100, y: 100 }, flags: [] });
        },
        axReads: [],
        badgeShows: 0,
        badgeVisible: false,
        selection: "",
        popups: [],
        openedURLs: [], notifications: [],
        quickActions: () => env.statusMenu().find(item => item.title === "Quick Toggle Actions").menu,
        popup(text) {
            env.advance(160);
            env.selection = text;
            env.spoon.triggerMenuViaHotkey();
            return env.popups.at(-1);
        },
        keys: [],
    };
    let now = 0;
    const timers = [];
    env.advance = (ms) => {
        const end = now + ms;
        while (timers.length && timers[0].at <= end) {
            const timer = timers.shift();
            now = timer.at;
            if (!timer.cancelled) timer.fn();
        }
        now = end;
    };
    Object.assign(globalThis.hs, {
        timer: {
            secondsSinceEpoch: () => now / 1000,
            doAfter(seconds, fn) {
                const timer = { at: now + Math.round(seconds * 1000), fn, stop() { this.cancelled = true; } };
                timers.push(timer);
                timers.sort((a, b) => a.at - b.at);
                return timer;
            },
        },
        application: {
            frontmost: () => env.front,
            on: (event, callback) => { if (event === "didActivate") env.onActivate = callback; },
            off: noop,
        },
        mouse: {
            absolutePosition: () => ({ x: 100, y: 100 }),
            getCurrentScreen: () => ({ frame: { x: 0, y: 0, w: 1440, h: 900 } }),
        },
        ax: {
            focusedElement() {
                env.axReads.push(env.front.bundleID);
                return { attributeValue: () => env.selection };
            },
            elementAtPoint: () => null,
        },
        canvas: { create: () => ({
            level: noop, behaviorList: noop, clickActivating: noop, appendElements: noop,
            mouseCallback: noop, replaceElements: noop, setFrame: noop, destroy: noop,
            show: () => { env.badgeShows++; env.badgeVisible = true; },
            hide: () => { env.badgeVisible = false; },
        }) },
        pasteboard: board,
        urlevent: { openURL(url) { env.openedURLs.push(url); return true; } },
        notify: { show: (title, message) => env.notifications.push(message) },
        permissions: { checkAccessibility: () => true, checkEventPosting: () => true },
        menubar: { create: () => (env.statusBar = {
            setMenu: fn => { env.statusMenu = fn; },
            show() { env.statusShown = true; },
            hide() { env.statusShown = false; },
            setIcon(icon) { env.statusIcon = icon; },
            setTooltip(tooltip) { env.statusTooltip = tooltip; },
            destroy: noop,
            popUpMenu: (items) => env.popups.push(items),
        }) },
        hotkey: { bind: () => ({ disable: noop }) },
        eventtap: {
            eventTypes: { leftMouseDown: 1, leftMouseUp: 2 },
            addWatcher: (types, fn) => { env.watcher = fn; return { start: noop }; },
            removeWatcher: noop, doubleClickInterval: () => 0.5,
            keyStroke: (mods, key, app) => env.keys.push([mods, key, app?.bundleID]),
        },
    });
    spoon.start();
    return env;
}

test("menu bar: enabled state uses the A2.1 template logo at 18 pt", (t) => {
    const imageCalls = [];
    const logo = { size: null, template: false };
    const symbols = [];
    const env = startSpoon(t, {}, {
        fromPath(path) {
            imageCalls.push(path);
            return logo;
        },
        fromSymbol(name) {
            symbols.push(name);
            return { name };
        },
    });

    assert.equal(imageCalls.length, 1);
    assert.match(imageCalls[0], /PopMenu\.spoon2\/assets\/popmenu-menu-bar\.svg$/);
    assert.equal(logo.size.w, 18);
    assert.equal(logo.size.h, 18);
    assert.equal(logo.template, true);
    assert.equal(env.statusIcon, logo);
    assert.equal(env.statusBar.title, "");
    assert.match(env.statusTooltip, /Enabled/);

    env.statusMenu().find(item => item.title.includes("Enable Selection")).fn();
    assert.equal(env.statusIcon.name, "pause.circle");
    assert.match(env.statusTooltip, /Paused/);
    env.statusMenu().find(item => item.title.includes("Enable Selection")).fn();
    assert.equal(env.statusIcon, logo);
    assert.deepEqual(symbols.filter(name => ["pause.circle", "ellipsis.bubble"].includes(name)), ["pause.circle"]);
});

test("menu bar: hidden state stays hidden and missing logo keeps SF Symbol fallback", (t) => {
    const env = startSpoon(t, {}, {
        fromPath: () => null,
        fromSymbol: (name) => ({ name }),
    });

    assert.equal(env.statusIcon.name, "ellipsis.bubble");
    env.statusMenu().find(item => item.title.includes("Enable Selection")).fn();
    assert.equal(env.statusIcon.name, "pause.circle");
    assert.match(env.statusTooltip, /Paused/);
    env.statusMenu().find(item => item.title.includes("Enable Selection")).fn();
    assert.equal(env.statusIcon.name, "ellipsis.bubble");
});

test("menu bar: hidden setting hides status item", (t) => {
    const env = startSpoon(t, { showMenuBarIcon: false });
    assert.equal(env.statusShown, false);
});

test("menu bar: missing logo and SF Symbols keep the text fallback", (t) => {
    const env = startSpoon(t, {}, {
        fromPath: () => null,
        fromSymbol: () => null,
    });

    assert.equal(env.statusBar.title, "≡");
    env.statusMenu().find(item => item.title.includes("Enable Selection")).fn();
    assert.equal(env.statusBar.title, "⏸");
});

for (const menuMode of ["full", "compact"]) for (const [paste, pastePlain, expected] of [
    [true, true, ["P", "V"]],
    [true, false, ["V"]],
    [false, true, ["P"]],
    [false, false, []],
]) {
    test(`${menuMode} menu: honors paste toggles without selection (${paste}, ${pastePlain})`, (t) => {
        const env = startSpoon(t, {
            menuMode, useClipboardFallback: false,
            actionOrder: ["paste_plain", "paste"],
            actionEnabled: { paste, paste_plain: pastePlain },
        });
        env.spoon.triggerMenuViaHotkey();
        const [items] = env.popups;
        assert.deepEqual(items.filter((item) => item.shortcut).map((item) => item.shortcut), expected);
        assert.equal(items[0].disabled, true);
        assert.equal(items.at(-1).title, "Preferences…");
        if (!expected.length) {
            assert.deepEqual(items.map((item) => item.title), ["(No text selected)", "-", "Preferences…"]);
        }
    });
}

test("menu: custom search opens on click only, S keeps the configured engine", (t) => {
    const env = startSpoon(t, { customSearches: [search], searchEngineURL: "https://example.org/find?q=" });
    const menu = env.popup(" C++ & JS ");
    assert.deepEqual(env.openedURLs, []);
    const entry = menu.find(item => item.title === search.name);
    assert.ok(entry);
    env.selection = "another selection";
    entry.fn();
    assert.deepEqual(env.openedURLs, ["https://github.com/search?q=C%2B%2B%20%26%20JS&type=code"]);
    menu.find(item => item.shortcut === "S").fn();
    assert.equal(env.openedURLs[1], "https://example.org/find?q=C%2B%2B%20%26%20JS");
});

test("menu: failed search never retries elsewhere or discloses selection", (t) => {
    const env = startSpoon(t, { language: "zh-Hant", customSearches: [search] });
    const entry = env.popup("private").find(item => item.title === search.name);
    assert.ok(entry);
    for (const throws of [false, true]) {
        hs.urlevent.openURL = url => { env.openedURLs.push(url); if (throws) throw Error(url); return false; };
        entry.fn();
    }
    assert.equal(env.openedURLs.length, 2);
    assert.equal(env.notifications.length, 2);
    assert.ok(env.notifications.every(message => /無法/.test(message) && !/private|github/.test(message)));
});

test("menu: pins filter before grouping and leave no duplicate actions or separators", (t) => {
    const env = startSpoon(t, { customSearches: [search], useClipboardFallback: false,
        pinnedActionIds: ["openlink", search.id, "shortcuts", "copy", "paste_plain"], actionOrder: ["paste", "paste_plain", "copy"] });
    for (const text of ["plain text", "https://example.org"]) {
        const items = env.popup(text);
        const titles = items.map(item => item.title);
        const start = text === "plain text" ? 0 : 1;
        if (start) assert.equal(items[0].shortcut, "O");
        assert.deepEqual(titles.slice(start, start + 3), [search.name, "Copy", "Paste as Plain Text"]);
        assert.equal(titles[start + 3], "-");
        assert.equal(items[start + 4].shortcut, "V");
        assert.ok(!titles.includes("macOS Shortcuts"));
        assert.equal(titles.filter(title => title === search.name).length, 1);
        assert.equal(items.filter(item => item.shortcut === "C").length, 1);
        assert.ok(!titles.some((title, index) => title === "-" && titles[index - 1] === "-"));
    }
    assert.deepEqual(env.popup("").filter(item => item.shortcut).map(item => item.shortcut), ["V", "P"]);
});

test("quick toggle: custom actions share enabled state without reordering pins", (t) => {
    const env = startSpoon(t, { actionOrder: ["copy", search.id], pinnedActionIds: [search.id, "copy"], customSearches: [search] });
    const quick = () => env.quickActions()[1];
    assert.equal(quick().title, search.name);
    quick().fn();
    assert.equal(quick().checked, false);
    const menu = env.popup("abc");
    assert.equal(menu[0].title, "Copy");
    assert.ok(!menu.some(item => item.title === search.name));
    env.quickActions().at(-1).fn();
    assert.equal(quick().checked, true);
    assert.equal(env.popup("abc")[0].title, search.name);
});

test("A3: migrate the group pin to its first shortcut and keep all-disabled fallback", (t) => {
    const env = startSpoon(t, { pinnedActionIds: ["shortcuts"], enabledShortcuts: [{ id: "one", name: "Example" }] });
    const items = env.popup("test");
    assert.equal(items[0].title, "Example");
    assert.equal(items[0].menu, undefined);
    for (const item of env.quickActions()) if (item.checked) item.fn();
    assert.deepEqual(env.popup("abc").map(item => item.title), ["(All actions are disabled)", "-", "Preferences…"]);
});

test("settings: menu mode defaults to full and stays independent of density", t => {
    const roundTrip = settingsRoundTrip(t);
    assert.equal(roundTrip({ uiDensity: "compact" }).menuMode, "full");
    assert.equal(roundTrip({ menuMode: "other" }).menuMode, "full");
    assert.equal(roundTrip({ menuMode: "compact", uiDensity: "standard" }).menuMode, "compact");
});

test("smart: upgrade keeps all actions disabled and preserves custom search names", t => {
    const roundTrip = settingsRoundTrip(t);
    const customSearches = ["Copy RGB", "複製 RGB", "copy local time", "複製本地時間", "Timestamp to Local Time", "時間戳轉本地時間"].map((name, i) => ({ ...search, id: `custom:${i + 1}`, name }));
    const legacy = roundTrip({ customSearches, actionOrder: ["custom:4", "copy"], pinnedActionIds: ["custom:2", "copy"] });
    const actionOrder = legacy.actionOrder.filter(id => id !== "hex_rgb" && id !== "unix_local");
    const actionEnabled = Object.fromEntries(actionOrder.map(id => [id, false]));
    const next = roundTrip({ ...legacy, actionOrder, actionEnabled, customSearches });
    assert.deepEqual(next.customActions, customSearches.map(item => ({ ...item, type: "search" })));
    assert.deepEqual(next.actionOrder, actionOrder);
    assert.deepEqual(next.actionEnabled, actionEnabled);
    assert.deepEqual(next.pinnedActionIds, ["custom:2", "copy"]);
    assert.deepEqual(roundTrip(next).actionOrder, next.actionOrder);
});

for (const menuMode of ["full", "compact"]) {
    test(`smart: ${menuMode} never offers retired conversions, even with old pins`, t => {
        const env = startSpoon(t, { menuMode, pinnedActionIds: ["unix_local"], actionEnabled: { unix_local: true } });
        const retired = /Copy RGB|Timestamp to Local Time|Copy Local Time/;
        assert.ok(!env.quickActions().some(item => retired.test(item.title)));
        for (const input of ["#fff", "1700000000", "1700000000123"]) {
            assert.ok(!menuLeaves(env.popup(input)).some(([title]) => retired.test(title)));
        }
        assert.equal(env.board.changeCount, 0);
    });
}

for (const [language, prefix] of [["en", "Search: "], ["zh-Hant", "搜尋："]]) {
    test(`smart: generated search titles never hide another destination (${language})`, t => {
        const legacy = { ...search, name: "Copy RGB" };
        const other = { id: "custom:2", name: prefix + legacy.name, urlTemplate: "https://example.org/{text}" };
        const env = startSpoon(t, { language, customSearches: [other, legacy], pinnedActionIds: [legacy.id, other.id] });
        const [first, second] = env.popup("#fff");
        assert.notEqual(first.title, second.title);
        assert.ok(first.title.includes("github.com"));
        assert.equal(second.title, other.name);
        first.fn();
        second.fn();
        assert.deepEqual(env.openedURLs, ["https://github.com/search?q=%23fff&type=code", "https://example.org/%23fff"]);
        if (language === "en") {
            const toggles = env.quickActions().map(item => item.title);
            for (const item of [first, second]) assert.equal(toggles.filter(title => title === item.title).length, 1);
        }
    });
}

test("smart: former timestamp labels remain executable as custom searches in Chinese", t => {
    const old = { ...search, name: "複製本地時間" };
    const current = { id: "custom:2", name: "時間戳轉本地時間", urlTemplate: "https://example.org/{text}" };
    const env = startSpoon(t, { language: "zh-Hant", customSearches: [old, current], pinnedActionIds: [old.id, current.id, "unix_local"] });
    const [first, second] = env.popup("1700000000");
    assert.equal(first.title, old.name);
    assert.equal(second.title, current.name);
    first.fn();
    second.fn();
    assert.deepEqual(env.openedURLs, ["https://github.com/search?q=1700000000&type=code", "https://example.org/1700000000"]);
    assert.equal(env.board.changeCount, 0);
});

function menuLeaves(items) {
    assert.ok(items.length && items[0].title !== "-" && items.at(-1).title !== "-");
    assert.ok(!items.some((item, i) => item.title === "-" && items[i - 1]?.title === "-"));
    return items.flatMap(item => item.menu ? menuLeaves(item.menu) : item.fn ? [[item.title, item.shortcut]] : []);
}

test("compact menu: pins, context and More expose the same actions as full, exactly once", t => {
    const settings = { customSearches: [search], enabledShortcuts: [{ id: "one", name: "Test" }],
        pinnedActionIds: ["copy", "openlink"], searchEngineURL: "https://example.org/find?q=" };
    const text = "https://example.org";
    const full = menuLeaves(startSpoon(t, settings).popup(text));
    const env = startSpoon(t, { ...settings, menuMode: "compact" });
    const items = env.popup(text);
    assert.deepEqual(items.map(item => item.title), ["Copy", "Open Link: example.org", "-", "More Actions",
        "Chinese Converter", "Change Case", "-", "Preferences…"]);
    assert.deepEqual(menuLeaves(items).sort(), full.sort());
    assert.equal(items[3].menu.some(item => item.menu), false);
    assert.deepEqual(env.openedURLs, []);
    items[3].menu.find(item => item.shortcut === "S").fn();
    items[3].menu.find(item => item.title === search.name).fn();
    assert.deepEqual(env.openedURLs, ["https://example.org/find?q=https%3A%2F%2Fexample.org",
        "https://github.com/search?q=https%3A%2F%2Fexample.org&type=code"]);
    const toggle = env.quickActions().find(item => item.title === "Copy");
    toggle.fn();
    assert.equal(env.popup(text)[0].shortcut, "O");
    toggle.fn();
    assert.equal(env.popup(text)[0].shortcut, "C");
    assert.deepEqual(env.popup("hi@example.org").slice(0, 4).map(item => item.title),
        ["Copy", "-", "Send Email: hi@example.org", "-"]);
});

for (const pins of [[], ["shortcuts", "openlink"]]) {
    test(`compact menu: three visible singles with ${pins.length} inapplicable pins`, t => {
        const env = startSpoon(t, { menuMode: "compact", pinnedActionIds: pins,
            actionOrder: ["zh_convert", "copy", "cut", "paste", "paste_plain"], actionEnabled: { cut: false } });
        const menu = env.popup("plain");
        assert.deepEqual(menu.slice(0, 5).map(item => item.title), ["Copy", "Paste", "Paste as Plain Text", "-", "More Actions"]);
        assert.ok(!menu.some(item => item.title === "Demo"));
        for (const item of env.quickActions()) if (item.checked && item.title !== "Open Link") item.fn();
        assert.deepEqual(env.popup("plain").map(item => item.title), ["(No applicable actions)", "-", "Preferences…"]);
        assert.deepEqual(env.popup("example.org").map(item => item.title), ["Open Link: example.org", "-", "Preferences…"]);
        env.quickActions().find(item => item.title === "Open Link").fn();
        assert.deepEqual(env.popup("plain").map(item => item.title), ["(All actions are disabled)", "-", "Preferences…"]);
    });
}

for (const menuMode of ["full", "compact"]) {
    test(`A3: ${menuMode} standalone shortcuts toggle independently and run by ID`, t => {
        const env = startSpoon(t, { menuMode, useClipboardFallback: false, enabledShortcuts: [{ id: "a", name: "Note" }, { id: "b", name: "Note" }] });
        const leaves = text => menuLeaves(env.popup(text)).map(([name]) => name).filter(name => name.startsWith("Note"));
        assert.deepEqual(leaves("abc"), ["Note", "Note (2)"]);
        env.quickActions().find(a => a.title === "Note").fn();
        assert.deepEqual(leaves("abc"), ["Note (2)"]);
        const calls = [];
        hs.osascript = { applescript: script => { calls.push(script); return new Promise(() => {}); } };
        const popup = env.popups.at(-1);
        (popup.find(a => a.title === "More Actions")?.menu || popup).find(a => a.title === "Note (2)").fn();
        assert.match(calls[0], /whose id is "b"/);
        assert.deepEqual(leaves(""), []);
    });
}

function appEnv(t, prepare = ["removeLineBreaks", "normalizeWhitespace", "trim"]) {
    const env = startSpoon(t, { useClipboardFallback: false, customActions: [
        { id: "custom:1", type: "app", name: "Clean E", operation: "easydict.query", prepare },
        { id: "custom:2", type: "app", name: "Clean B", operation: "bob.translate", prepare },
    ] });
    env.launches = [];
    env.queries = [];
    env.tasks = [];
    env.scripts = [];
    hs.application.pathForBundleID = id => `/Applications/${id}.app`;
    hs.application.matchingBundleID = () => ({ isRunning: !env.cold });
    hs.application.launchOrFocus = async id => { env.launches.push(id); return true; };
    hs.urlevent.openURLWithBundle = (url, id) => { env.queries.push([url, id]); return true; };
    hs.osascript = { applescript: async script => { env.scripts.push(script); return { success: true }; } };
    hs.task = { builder: path => ({
        withArgs(...args) { this.args = args; return this; },
        withInput(text) { this.text = text; return this; },
        async run() {
            env.tasks.push({ path, args: this.args, text: this.text });
            if (env.denied) throw new Error(`-1743: ${this.text}`);
            return { exitCode: 0 };
        },
    }) };
    env.tick = async ms => {
        env.advance(ms);
        await new Promise(resolve => setImmediate(resolve));
    };
    env.click = async (name, text) => {
        const item = env.popup(text).find(entry => entry.title === name);
        assert.ok(item, `Missing menu item: ${name}`);
        item.fn();
        await new Promise(resolve => setImmediate(resolve));
    };
    return env;
}

const appInput = '  香港\nTravel    "C++" & 100% #?=  ';
const easydictID = "com.izual.Easydict";

test("app: the menu identifies the actual recipient even when the name suggests another app", t => {
    const env = startSpoon(t, { customActions: [
        { id: "custom:1", name: "Ask Bob", type: "app", operation: "easydict.query", prepare: ["trim"] },
    ] });
    assert.ok(env.popup("hello").some(item => item.title === "Easydict · Ask Bob"));
});

test("app: warm Easydict receives one encoded query only after clicking, with no clipboard or shortcut", async t => {
    const env = appEnv(t);
    const menu = env.popup(appInput);
    assert.ok(!menu.some(entry => ["B", "E"].includes(entry.shortcut)));
    assert.ok(!env.quickActions().some(entry => ["Bob Translate", "Easydict Translate"].includes(entry.title)));
    assert.deepEqual(env.queries, []);
    await env.click("Easydict · Clean E", appInput);
    assert.deepEqual(env.queries, [["easydict://query?text=%E9%A6%99%E6%B8%AF%20Travel%20%22C%2B%2B%22%20%26%20100%25%20%23%3F%3D", easydictID]]);
    assert.deepEqual([...env.launches, ...env.openedURLs, ...env.tasks, ...env.scripts], []);
    assert.equal(env.board.changeCount, 0);
});

test("app: Bob reads only prepared data from stdin, never from script source or arguments", async t => {
    const env = appEnv(t, ["trim"]);
    await env.click("Bob · Clean B", appInput);
    await env.click("Bob · Clean B", '  second\\text "引號"  ');
    assert.deepEqual(env.tasks.map(task => task.text), ['香港\nTravel    "C++" & 100% #?=', 'second\\text "引號"']);
    assert.equal(env.tasks[0].path, "/usr/bin/osascript");
    assert.deepEqual(env.tasks[0].args, env.tasks[1].args);
    assert.match(env.tasks[0].args.join(" "), /tell application id "com\.hezongyidev\.Bob"[\s\S]*translate/);
    assert.deepEqual([...env.scripts, ...env.queries, ...env.openedURLs], []);
    assert.equal(env.board.changeCount, 0);
});

test("app: plain translation preserves line breaks, spacing and symbols without quick keys", async t => {
    const env = appEnv(t, []);
    await env.click("Bob · Clean B", appInput);
    await env.click("Easydict · Clean E", appInput);
    assert.deepEqual(env.tasks.map(task => task.text), [appInput]);
    assert.deepEqual(env.queries, [["easydict://query?text=" + encodeURIComponent(appInput), easydictID]]);
    assert.ok(!env.popups.at(-1).some(entry => ["B", "E"].includes(entry.shortcut)));
    assert.equal(env.board.changeCount, 0);
});

test("app: empty prepared text never starts an app", async t => {
    const env = appEnv(t);
    env.cold = true;
    // U+0085 survives JS trim, but removeLineBreaks removes it.
    for (const name of ["Bob · Clean B", "Easydict · Clean E"]) await env.click(name, " \u0085 ");
    await env.tick(1000);
    assert.deepEqual([...env.launches, ...env.queries, ...env.openedURLs, ...env.tasks, ...env.scripts], []);
});

test("app: missing targets prompt for installation without launching or falling back", async t => {
    const env = appEnv(t);
    hs.application.pathForBundleID = () => null;
    hs.application.matchingBundleID = () => null;
    for (const name of ["Bob · Clean B", "Easydict · Clean E"]) await env.click(name, appInput);
    assert.match(env.notifications[0], /install.*Bob/i);
    assert.match(env.notifications[1], /install.*Easydict/i);
    assert.deepEqual([...env.launches, ...env.queries, ...env.openedURLs, ...env.tasks, ...env.scripts], []);
});

test("app: failures never retry through a generic handler or expose text or raw errors", async t => {
    const env = appEnv(t);
    const logs = t.mock.method(console, "log", noop);
    env.denied = true;
    await env.click("Bob · Clean B", "private-data");
    assert.equal(env.tasks.length, 1);
    assert.match(env.notifications.at(-1), /Automation/);
    for (const handler of [undefined, () => false, url => { throw new Error(url); }]) {
        hs.urlevent.openURLWithBundle = handler;
        await env.click("Easydict · Clean E", "private-data");
        assert.match(env.notifications.at(-1), /Easydict/);
    }
    assert.equal(env.notifications.length, 4);
    assert.deepEqual(env.openedURLs, []);
    assert.doesNotMatch(JSON.stringify([env.notifications, logs.mock.calls.map(call => call.arguments)]), /private-data|easydict:\/\/|-1743/);
});

test("app: a late launch failure after stop must not reopen Easydict or show an error", async t => {
    const env = appEnv(t);
    env.cold = true;
    let finish;
    hs.application.launchOrFocus = () => new Promise(resolve => { finish = resolve; });
    const fallback = [];
    hs.task.create = hs.task.runAsync = (...args) => { fallback.push(args); throw new Error("failed"); };
    await env.click("Easydict · Clean E", "stale");
    env.spoon.stop();
    finish(false);
    await env.tick(1000);
    assert.deepEqual([...fallback, ...env.notifications, ...env.queries, ...env.openedURLs], []);
});

test("app: cold Easydict waits 0.8 s after launch and sends once", async t => {
    const env = appEnv(t);
    env.cold = true;
    await env.click("Easydict · Clean E", "  Hello\nworld  ");
    assert.deepEqual(env.launches, [easydictID]);
    await env.tick(799);
    assert.deepEqual(env.queries, []);
    await env.tick(1);
    assert.deepEqual(env.queries, [["easydict://query?text=Hello%20world", easydictID]]);
    await env.tick(1000);
    assert.equal(env.queries.length, 1);
});

for (const reason of ["disable and reenable", "delete", "replace settings", "stop", "new query", "another app"]) {
    test(`app: cold query is retired on ${reason}`, async t => {
        const env = appEnv(t);
        env.cold = true;
        await env.click("Easydict · Clean E", "stale");
        assert.deepEqual(env.launches, [easydictID]);
        env.cold = false;
        if (reason === "disable and reenable") {
            const toggle = () => env.quickActions().find(entry => entry.title === "Clean E").fn();
            toggle(); toggle();
        } else if (reason === "delete") {
            assert.ok(env.spoon.__test.createLivePreferencesController().removeCustomAction("custom:1").ok);
        } else if (reason === "replace settings") env.spoon.init();
        else if (reason === "stop") env.spoon.stop();
        else if (reason === "new query") await env.click("Easydict · Clean E", "  fresh  ");
        else await env.click("Bob · Clean B", "a\nb");
        await env.tick(1000);
        if (reason === "another app") assert.deepEqual(env.tasks.map(task => task.text), ["a b"]);
        const expected = reason === "new query" ? "fresh" : null;
        assert.deepEqual(env.queries, expected ? [["easydict://query?text=" + expected, easydictID]] : []);
        assert.deepEqual(env.openedURLs, []);
    });
}

function shortcutEnv(t, output = "copy", settings = {}) {
    const env = startSpoon(t, { ...settings, enabledShortcuts: [{ id: "test", name: "Demo", output }] });
    env.calls = [];
    env.windows = [];
    hs.osascript = { applescript: script => new Promise((resolve, reject) => env.calls.push({ script, resolve, reject })) };
    hs.ui = { window() {
        const view = {
            labels: [], buttons: {},
            titled() { return this; }, windowTitle() { return this; }, closable() { return this; },
            allowKeyboardFocus() { return this; }, level() { return this; }, padding() { return this; },
            spacing() { return this; }, frame() { return this; }, spacer() { return this; },
            vstack(fn) { fn(); return this; }, hstack(fn) { fn(); return this; },
            text(label) { this.labels.push(label); return this; },
            button(title) { this.title = title; return this; }, onClick(fn) { this.buttons[this.title] = fn; return this; },
            onHide(fn) { this.hide = fn; return this; }, onDestroy(fn) { this.closed = fn; return this; },
            show() { env.windows.push(this); }, destroy() { this.destroyed = true; this.closed?.(); },
        };
        return view;
    } };
    env.run = () => {
        const before = env.calls.length;
        const item = env.popup("private selection").find(entry => entry.title === "Demo");
        assert.equal(env.calls.length, before);
        item.fn();
        return env.calls.at(-1);
    };
    env.finish = async (call, result) => {
        call.resolve({ success: true, result });
        await new Promise(resolve => setImmediate(resolve));
    };
    return env;
}

test("shortcut: copy retains exact whitespace, literal missing value, and skips empty results", async (t) => {
    const env = shortcutEnv(t);
    for (const text of ["  A\nB\n", "missing value"]) {
        await env.finish(env.run(), text);
        assert.equal(env.board.readString(), text);
    }
    for (const empty of [null, "", " \n\t"]) await env.finish(env.run(), empty);
    assert.equal(env.board.changeCount, 2);
    assert.deepEqual(env.keys, []);
    assert.equal(env.windows.length, 0);
});

test("shortcut: ignore executes once without touching the pasteboard or preview", async (t) => {
    const env = shortcutEnv(t, "ignore");
    let reads = 0;
    Object.defineProperty(env.board, "changeCount", { get() { reads++; return 0; } });
    await env.finish(env.run(), "private output");
    assert.equal(env.calls.length, 1);
    assert.equal(reads, 0);
    assert.equal(env.board.readString(), "original");
    assert.equal(env.windows.length, 0);
    assert.ok(!env.notifications.join().includes("private"));
});

test("shortcut: a later copy (even identical) or missing count falls back to explicit preview", async (t) => {
    const env = shortcutEnv(t);
    const pending = env.run();
    env.board.writeString("original");
    await env.finish(pending, "late");
    assert.equal(env.board.readString(), "original");
    assert.equal(env.windows.length, 1);
    Object.defineProperty(env.board, "changeCount", { get() { throw new Error("unavailable"); } });
    await env.finish(env.run(), "another");
    assert.equal(env.board.readString(), "original");
    assert.equal(env.windows.length, 2);
    assert.ok(env.windows[0].destroyed);
    env.windows[0].closed();
    env.windows[0].buttons["Copy Full Text"]();
    assert.equal(env.board.readString(), "original");
    env.windows[1].buttons["Copy Full Text"]();
    assert.equal(env.board.readString(), "another");
});

test("shortcut: preview still opens when no display can be identified", async t => {
    const env = shortcutEnv(t, "preview");
    const call = env.run();
    hs.mouse.getCurrentScreen = () => null;
    hs.screen = { main: () => null, primary: () => null };
    await env.finish(call, "example");
    assert.equal(env.windows.length, 1);
    assert.equal(env.board.changeCount, 0);
});

test("shortcut: preview truncates by code point and line, but retry copies the complete original once", async (t) => {
    const env = shortcutEnv(t, "preview");
    const text = "😀".repeat(240) + "hidden\n";
    await env.finish(env.run(), text);
    assert.equal(env.windows.length, 1);
    const view = env.windows[0];
    assert.ok(view.labels.join().includes("😀".repeat(240)));
    assert.ok(!view.labels.join().includes("hidden"));
    assert.equal(env.board.changeCount, 0);
    const write = env.board.writeString;
    env.board.writeString = () => false;
    view.buttons["Copy Full Text"]();
    assert.ok(!view.destroyed);
    env.board.writeString = write;
    view.buttons["Copy Full Text"]();
    view.buttons["Copy Full Text"]();
    assert.equal(env.board.changeCount, 1);
    assert.equal(env.board.readString(), text);
    assert.ok(view.destroyed);
    await env.finish(env.run(), "1\n2\n3\n4\n5\n6\nsecret");
    assert.ok(!env.windows[1].labels.join().includes("secret"));
    env.windows[1].hide();
    env.windows[1].buttons["Copy Full Text"]();
    assert.equal(env.board.changeCount, 1);
});

test("shortcut: a result during Cmd+C polling cannot become the new selection", async t => {
    const env = shortcutEnv(t);
    const pending = env.run();
    env.popup("");
    assert.deepEqual(env.keys.at(-1), [["cmd"], "c", "test.A"]);
    await env.finish(pending, "#def");
    env.advance(250);
    assert.equal(env.board.changeCount, 0);
    assert.equal(env.windows.length, 1);
    assert.ok(!env.popups.at(-1).some(item => item.shortcut === "S"));
    assert.ok(!env.notifications.includes("Shortcut result copied"));
    env.windows[0].buttons["Copy Full Text"]();
    assert.equal(env.board.readString(), "#def");
});

test("shortcut: explicit preview copy during fallback is not captured or restored away", async t => {
    const env = shortcutEnv(t, "preview");
    await env.finish(env.run(), "preview result");
    env.popup("");
    const count = env.popups.length;
    env.windows[0].buttons["Copy Full Text"]();
    env.advance(250);
    assert.equal(env.board.readString(), "preview result");
    assert.equal(env.popups.length, count);
});

test("shortcut: disabling then reenabling via quick toggle permanently retires the old run", async t => {
    const env = shortcutEnv(t);
    const pending = env.run();
    const toggle = () => env.quickActions().find(item => item.title === "Demo").fn();
    toggle();
    toggle();
    await env.finish(pending, "stale");
    assert.equal(env.board.changeCount, 0);
    assert.equal(env.windows.length, 0);
    await env.finish(env.run(), "fresh");
    assert.equal(env.board.readString(), "fresh");
});

test("shortcut: late completions cannot overwrite newer work, disabled actions or stop", async (t) => {
    const env = shortcutEnv(t);
    const first = env.run();
    await env.finish(env.run(), "second");
    await env.finish(first, "first");
    assert.equal(env.board.readString(), "second");
    const disabled = env.run();
    const toggle = env.quickActions().find(item => item.title === "Demo");
    toggle.fn();
    await env.finish(disabled, "disabled");
    toggle.fn();
    const stopped = env.run();
    env.spoon.stop();
    await env.finish(stopped, "stopped");
    assert.equal(env.board.changeCount, 1);
    assert.equal(env.windows.length, 0);
});

test("shortcut: failed automatic write shows preview, not a success alert", async (t) => {
    const env = shortcutEnv(t);
    env.board.writeString = () => false;
    await env.finish(env.run(), "private output");
    assert.equal(env.windows.length, 1);
    assert.ok(!env.notifications.join().includes("copied"));
    env.spoon.stop();
    assert.ok(env.windows[0].destroyed);
});

test("shortcut: permission errors, cancel, throw and rejection do not expose raw errors or retry", async (t) => {
    const env = shortcutEnv(t);
    const logged = t.mock.method(console, "log", noop);
    const flush = () => new Promise(resolve => setImmediate(resolve));
    env.run().resolve({ success: true, result: -128 });
    await flush();
    assert.equal(env.notifications.length, 0);
    env.run().resolve({ success: false, raw: "private (-1743)" });
    await flush();
    assert.match(env.notifications[0], /Automation/);
    env.run().reject(new Error("private"));
    await flush();
    assert.equal(env.calls.length, 3);
    hs.osascript.applescript = () => { throw new Error("private"); };
    env.run();
    await flush();
    assert.equal(env.notifications.length, 3);
    assert.ok(!env.notifications.join().includes("private"));
    assert.ok(!logged.mock.calls.some(call => call.arguments.join().includes("private")));
    assert.equal(env.board.changeCount, 0);
    assert.equal(env.windows.length, 0);
});

test("menu: default paste order and target are preserved", (t) => {
    const env = startSpoon(t, { useClipboardFallback: false });
    env.spoon.triggerMenuViaHotkey();
    const entries = env.popups[0].filter((item) => item.shortcut);
    assert.deepEqual(entries.map((item) => item.shortcut), ["V", "P"]);
    entries[0].fn();
    env.advance(100);
    assert.deepEqual(env.keys, [[["cmd"], "v", "test.A"]]);
});

test("menu: copy still uses selected text", (t) => {
    const env = startSpoon(t);
    env.selection = "selected";
    env.spoon.triggerMenuViaHotkey();
    env.popups[0].find((item) => item.shortcut === "C").fn();
    assert.equal(env.board.readString(), "selected");
});

test("capture: app rules only suppress automatic badges", (t) => {
    const env = startSpoon(t, { autoBadgeExcludedApps: ["com.example.Editor"] });
    const original = env.board.readItems();
    env.front.bundleID = "com.example.Editor";
    env.selection = "selected";
    env.drag();
    env.advance(500);
    assert.equal(env.badgeShows, 0);
    assert.deepEqual(env.keys, []);
    assert.deepEqual(env.board.items, original);

    env.spoon.triggerMenuViaHotkey();
    assert.ok(env.popups[0].some((item) => item.title === "Search: selected"));
    env.advance(150);

    env.selection = "";
    env.spoon.triggerMenuViaHotkey();
    env.board.writeString("captured by keyboard");
    env.advance(25);
    assert.deepEqual(env.keys, [[["cmd"], "c", "com.example.Editor"]]);
    assert.ok(env.popups[1].some((item) => item.title === "Search: captured by keyboard"));
    assert.deepEqual(env.board.items, original);
    env.advance(150);

    env.activate({ pid: 202, bundleID: "com.example.Other", isRunning: true });
    env.selection = "other text";
    env.drag();
    env.advance(110);
    assert.equal(env.badgeShows, 1);
});

test("capture: system apps remain protected from selection reads", (t) => {
    for (const bundleID of ["net.tenshu.Hammerspoon-2", "com.apple.ScreenContinuity", "com.apple.loginwindow"]) {
        const env = startSpoon(t, { autoBadgeExcludedApps: [bundleID] });
        const original = env.board.readItems();
        env.front.bundleID = bundleID;
        env.selection = "protected text";
        env.spoon.triggerMenuViaHotkey();
        assert.deepEqual(env.axReads, [], bundleID);
        assert.deepEqual(env.keys, [], bundleID);
        assert.deepEqual(env.board.items, original, bundleID);
        env.advance(150);

        env.drag();
        env.advance(500);
        assert.equal(env.badgeShows, 0, bundleID);
        assert.deepEqual(env.axReads, [], bundleID);
        assert.deepEqual(env.keys, [], bundleID);
        assert.deepEqual(env.board.items, original, bundleID);
    }
});

test("capture: a late activation from the same process keeps a pending drag", (t) => {
    const env = startSpoon(t);
    env.selection = "selected";
    env.drag();
    env.advance(50);
    env.onActivate({ ...env.front });
    env.advance(60);
    assert.equal(env.badgeShows, 1);
    assert.deepEqual(env.keys, []);
});

test("capture: a visible badge survives only its own process activating", (t) => {
    const env = startSpoon(t);
    env.selection = "selected";
    env.drag();
    env.advance(110);
    env.onActivate({ ...env.front });
    assert.equal(env.badgeVisible, true);
    env.activate({ ...env.front, pid: 202 });
    assert.equal(env.badgeVisible, false);
});

for (const mode of ["drag", "hotkey"]) {
    test(`capture: a late activation from the same process keeps clipboard fallback (${mode})`, (t) => {
        const env = startSpoon(t);
        const original = env.board.readItems();
        if (mode === "drag") {
            env.drag();
            env.advance(110);
        } else {
            env.spoon.triggerMenuViaHotkey();
        }
        env.advance(10);
        env.onActivate({ ...env.front });
        env.board.writeString("captured");
        env.advance(15);
        assert.deepEqual(env.keys, [[["cmd"], "c", "test.A"]]);
        if (mode === "drag") assert.equal(env.badgeShows, 1);
        else assert.ok(env.popups[0]?.some((item) => item.title === "Search: captured"));
        assert.deepEqual(env.board.items, original);
    });
}

for (const mode of ["switch", "switch back", "same bundle", "unknown activation", "missed event", "exit"]) {
    test(`capture: cancels a delayed drag before reading AX or posting keys (${mode})`, (t) => {
        const env = startSpoon(t);
        const source = env.front;
        env.drag();
        env.advance(50);
        if (mode === "exit") source.isRunning = false;
        else if (mode === "unknown activation") env.onActivate(null);
        else if (mode === "same bundle") env.activate({ ...source, pid: 202 });
        else env.activate({ pid: 202, bundleID: "test.B", isRunning: true }, mode !== "missed event");
        if (mode === "switch back" || mode === "same bundle") {
            env.advance(30);
            env.activate(source);
        }
        env.advance(400);
        assert.deepEqual(env.keys, []);
        assert.deepEqual(env.axReads, []);
        assert.equal(env.badgeShows, 0);
    });
}

for (const mode of ["hotkey", "drag", "switch back", "missed event", "stop"]) {
    test(`capture: abandoned polling leaves another copy untouched (${mode})`, (t) => {
        const env = startSpoon(t);
        if (mode === "drag") {
            env.drag();
            env.advance(110);
        } else {
            env.spoon.triggerMenuViaHotkey();
        }
        env.advance(10);
        const source = env.front;
        if (mode === "stop") env.spoon.stop();
        else env.activate({ pid: 202, bundleID: "test.B", isRunning: true }, mode !== "missed event");
        env.board.writeString("B-copy");
        if (mode === "switch back") env.activate(source);
        env.advance(300);
        assert.deepEqual(env.keys, [[["cmd"], "c", "test.A"]]);
        assert.equal(env.board.readString(), "B-copy");
        assert.equal(env.popups.length, 0);
        assert.equal(env.badgeShows, 0);
    });
}

test("capture: a focus change during AX lookup discards the result", (t) => {
    const env = startSpoon(t);
    const other = { pid: 202, bundleID: "test.B", isRunning: true };
    globalThis.hs.ax.focusedElement = () => ({ attributeValue() {
        env.activate(other, false);
        return "stale";
    } });
    env.spoon.triggerMenuViaHotkey();
    assert.equal(env.popups.length, 0);
});

test("capture: a focus change during clipboard snapshot cancels copy", (t) => {
    const env = startSpoon(t);
    const other = { pid: 202, bundleID: "test.B", isRunning: true };
    env.board.readItems = () => { env.activate(other, false); return []; };
    env.spoon.triggerMenuViaHotkey();
    assert.deepEqual(env.keys, []);
});

test("capture: a drag with AX selection needs no clipboard fallback", (t) => {
    const env = startSpoon(t);
    env.selection = "selected";
    env.drag();
    env.advance(110);
    assert.equal(env.badgeShows, 1);
    assert.deepEqual(env.keys, []);
});

test("capture: same-app fallback restores formatted clipboard and uses the captured text", (t) => {
    const env = startSpoon(t);
    const original = env.board.readItems();
    env.spoon.triggerMenuViaHotkey();
    env.board.writeString("captured");
    env.advance(25);
    assert.deepEqual(env.keys, [[["cmd"], "c", "test.A"]]);
    assert.deepEqual(env.board.items, original);
    assert.ok(env.popups[0].some((item) => item.title === "Search: captured"));
});

test("capture: no selection after 250 ms opens the hotkey menu once", (t) => {
    const env = startSpoon(t);
    env.spoon.triggerMenuViaHotkey();
    env.advance(249);
    assert.equal(env.popups.length, 0);
    env.advance(1);
    assert.equal(env.popups[0][0].title, "(No text selected)");
    env.advance(300);
    assert.equal(env.popups.length, 1);
});

test("capture: denied Event Posting never simulates copy", (t) => {
    const env = startSpoon(t);
    globalThis.hs.permissions.checkEventPosting = () => false;
    env.drag();
    env.advance(400);
    assert.deepEqual(env.keys, []);
    assert.equal(env.badgeShows, 0);
});

function runPasteAction(env, action) {
    env.selection = action === "replace" ? "selected" : "";
    env.spoon.triggerMenuViaHotkey();
    const [items] = env.popups;
    if (action === "replace") {
        const changeCase = items.find((item) => item.title === "Change Case");
        changeCase.menu.find((item) => item.title === "UPPERCASE").fn();
    } else {
        items.find((item) => item.shortcut === "P").fn();
    }
}

for (const action of ["plain paste", "replace"]) {
    test(`restore: ${action} preserves a newer copy`, (t) => {
        const env = startSpoon(t, { useClipboardFallback: false });
        runPasteAction(env, action);
        env.advance(150);
        assert.deepEqual(env.keys, [[["cmd"], "v", "test.A"]]);
        env.board.writeString("B");
        env.advance(250);
        assert.equal(env.board.readString(), "B");
    });

    test(`restore: ${action} preserves a new copy of the same text with different formatting`, (t) => {
        const env = startSpoon(t, { useClipboardFallback: false });
        runPasteAction(env, action);
        env.advance(150);
        const newer = [{ [textType]: env.board.readString(), "public.html": "<i>new</i>" }];
        env.board.writeItems(newer);
        env.advance(250);
        assert.deepEqual(env.board.items, newer);
    });

    test(`restore: ${action} restores all formats when untouched`, (t) => {
        const env = startSpoon(t, { useClipboardFallback: false });
        const original = env.board.readItems();
        runPasteAction(env, action);
        env.advance(150);
        assert.deepEqual(env.board.items, [{ [textType]: action === "replace" ? "SELECTED" : "original" }]);
        env.advance(250);
        assert.deepEqual(env.board.items, original);
    });
}

test("restore: failed plain paste dispatch restores formatting immediately", t => {
    const env = startSpoon(t, { useClipboardFallback: false });
    const original = env.board.readItems();
    hs.eventtap.keyStroke = () => { throw Error("dispatch failed"); };
    runPasteAction(env, "plain paste");
    env.advance(100);
    assert.deepEqual(env.board.items, original);
});

test("restore: an empty snapshot must not clear a later copy", (t) => {
    const env = startSpoon(t);
    env.board.clear();
    runPasteAction(env, "replace");
    env.advance(150);
    env.board.writeString("B");
    env.advance(250);
    assert.equal(env.board.readString(), "B");
});

test("restore: an unavailable change count never authorizes a restore", (t) => {
    const env = startSpoon(t);
    Object.defineProperty(env.board, "changeCount", { value: undefined });
    runPasteAction(env, "replace");
    env.advance(150);
    env.board.writeString("B");
    env.advance(250);
    assert.equal(env.board.readString(), "B");
});

test("restore: if reading the change count fails later, skip restoring", (t) => {
    const env = startSpoon(t);
    runPasteAction(env, "replace");
    env.advance(150);
    env.board.writeString("B");
    Object.defineProperty(env.board, "changeCount", { get() { throw new Error("unavailable"); } });
    env.advance(250);
    assert.equal(env.board.readString(), "B");
});

test("restore: a failed temporary write never pastes the previous clipboard", (t) => {
    const env = startSpoon(t);
    env.board.writeString = () => false;
    runPasteAction(env, "replace");
    env.advance(400);
    assert.deepEqual(env.keys, []);
    assert.equal(env.board.changeCount, 0);
});

const transform = { id: "custom:2", name: "Convert", type: "transform", operation: "uppercase", output: "replace" };

function transformEnv(t, changes = {}, settings = {}) {
    const env = shortcutEnv(t, "copy", { ...settings, zhConverterEngine: "macos", customActions: [
        { ...search, type: "search" }, { ...transform, ...changes },
        { ...transform, id: "custom:3", name: "Permanent", output: "copy" },
    ] });
    env.range = { location: 2, length: 3 };
    env.field = { attributeValue: key => key === "AXSelectedTextRange" ? env.range : env.selection };
    hs.ax.focusedElement = () => ({
        field: env.field,
        attributeValue: env.field.attributeValue,
        isEqualToElement(other) { return this.field === other?.field; },
    });
    hs.osascript.javascript = hs.osascript.applescript;
    env.convert = (text = "abc") => env.popup(text).find(item => item.title === "Convert").fn();
    return env;
}

test("A2: transform examples", async t => {
    const env = transformEnv(t);
    const { transformText } = env.spoon.__test;
    assert.equal(await transformText("urlEncode", "香港 Travel"), "%E9%A6%99%E6%B8%AF%20Travel");
    assert.equal(await transformText("urlDecode", "C%2B%2B+A"), "C+++A");
    assert.equal(await transformText("urlDecode", "%252B"), "%2B");
    await assert.rejects(transformText("urlDecode", "%E9%ZZ"));
    await assert.rejects(transformText("urlEncode", "\ud800"));
    await assert.rejects(transformText("toString", "abc"));
    assert.equal(await transformText("removeLineBreaks", "中\r\n文\nPDF\n複製"), "中文 PDF 複製");
    assert.equal(await transformText("removeLineBreaks", "Hello\nworld"), "Hello world");
    assert.equal(await transformText("removeLineBreaks", "\n中 \r 文\u2028\t，A\u2029B\n!\n"), "中文，A B!");
    assert.equal(await transformText("normalizeWhitespace", "a  b\nc\t  d\r\n\n e"), "a b\nc d\r\n\n e");
    assert.equal(await transformText("uppercase", "Hello"), "HELLO");
    assert.equal(await transformText("lowercase", "Hello"), "hello");
    assert.equal(await transformText("capitalize", "aBC-dEF"), "Abc-Def");
    assert.equal(await transformText("trim", "\tHello \n"), "Hello");
    for (const [operation, result, reverse] of [["toTraditional", "繁體", false], ["toSimplified", "简体", true]]) {
        const pending = transformText(operation, "中文字");
        const call = env.calls.at(-1);
        assert.ok(call.script.includes(`"Simplified-Traditional", ${reverse}`));
        await env.finish(call, result);
        assert.equal(await pending, result);
    }
});

test("A2: unsafe replacement only previews", async t => {
    const env = transformEnv(t);
    const field = env.field;
    for (const change of [() => { env.field = { ...field }; }, () => { env.range.location++; },
        () => { env.selection = "xyz"; }, () => { hs.permissions.checkEventPosting = () => false; },
        () => { hs.permissions.checkAccessibility = () => false; }, () => { env.range = null; },
        () => { env.activate({ pid: 102, bundleID: "test.B", isRunning: true }); }]) {
        hs.permissions.checkAccessibility = hs.permissions.checkEventPosting = () => true;
        env.field = field;
        env.range = { location: 2, length: 3 };
        const pending = env.convert();
        change();
        await pending;
        env.advance(500);
        assert.deepEqual(env.keys, []);
        assert.equal(env.board.changeCount, 0);
        assert.equal(env.windows.at(-1).destroyed, undefined);
        assert.ok(env.windows.at(-1).labels.includes("ABC"));
    }
});

test("A2: fresh AX wrappers for the same field allow replacement and restore rich contents", async t => {
    const env = transformEnv(t);
    const original = env.board.readItems();
    await env.convert();
    assert.equal(env.board.readString(), "ABC");
    env.advance(500);
    assert.deepEqual(env.keys, [[["cmd"], "v", "test.A"]]);
    assert.deepEqual(env.board.items, original);
    assert.deepEqual(env.windows, []);
});

for (const risk of ["field", "range", "text", "permission", "app", "same copy", "throw", "disable", "stop"]) {
    test(`A2: cancel delayed paste on ${risk}`, async t => {
        const env = transformEnv(t);
        await env.convert();
        assert.equal(env.board.readString(), "ABC");
        if (risk === "field") env.field = { ...env.field };
        if (risk === "range") env.range.location++;
        if (risk === "text") env.selection = "xyz";
        if (risk === "permission") hs.permissions.checkEventPosting = () => false;
        if (risk === "app") env.activate({ pid: 102, bundleID: "test.B", isRunning: true });
        if (risk === "same copy") env.board.writeString("ABC");
        if (risk === "throw") hs.eventtap.keyStroke = () => { throw Error("private"); };
        if (risk === "stop") env.spoon.stop();
        if (risk === "disable") for (let i = 0; i < 2; i++) env.quickActions().find(a => a.title === "Convert").fn();
        env.advance(500);
        assert.deepEqual(env.keys, []);
        assert.equal(env.board.readString(), risk === "same copy" ? "ABC" : "original");
        assert.equal(env.windows.length, ["disable", "stop"].includes(risk) ? 0 : 1);
    });
}

test("A2: stale run is discarded", async t => {
    const env = transformEnv(t, { operation: "toTraditional" });
    env.convert();
    const pending = env.calls.at(-1);
    for (let i = 0; i < 2; i++) env.quickActions().find(a => a.title === "Convert").fn();
    await env.finish(pending, "private");
    assert.deepEqual(env.windows, []);
    assert.deepEqual(env.keys, []);
    assert.equal(env.board.changeCount, 0);
});

test("A2: intent distinguishes a new command from a new selection", async t => {
    const env = transformEnv(t, { operation: "toTraditional", output: "copy" });
    env.convert();
    const first = env.calls.at(-1);
    env.popup("different").find(a => a.title === search.name).fn();
    env.quickActions().find(a => a.title === "Permanent").fn();
    await env.finish(first, "kept");
    assert.equal(env.board.readString(), "kept");
    env.convert();
    const second = env.calls.at(-1);
    const shortcut = env.run();
    env.convert();
    await env.finish(second, "stale");
    await env.finish(shortcut, "also stale");
    assert.equal(env.board.readString(), "kept");
    assert.deepEqual(env.windows, []);
    env.board.writeString("kept");
    await env.finish(env.calls.at(-1), "not copied");
    assert.equal(env.board.readString(), "kept");
    assert.ok(env.windows[0].labels.includes("not copied"));
});

test("A2: subsequent command cancels delayed replacement without undoing permanent copy", async t => {
    const env = transformEnv(t);
    const menu = env.popup("abc");
    await menu.find(a => a.title === "Convert").fn();
    await menu.find(a => a.title === "Permanent").fn();
    env.advance(500);
    assert.equal(env.board.readString(), "ABC");
    assert.deepEqual(env.keys, []);
    assert.deepEqual(env.windows, []);
});

test("A2: unprovable range or failed write only previews and explicit copy keeps full result", async t => {
    const env = transformEnv(t);
    env.range = null;
    await env.convert("a".repeat(300));
    assert.equal(env.windows[0].labels.at(-1), "A".repeat(240) + "…");
    env.windows[0].buttons["Copy Full Text"]();
    assert.equal(env.board.readString(), "A".repeat(300));
    env.range = { location: 0, length: 3 };
    env.board.writeString = () => false;
    await env.convert();
    assert.equal(env.windows.length, 2);
    env.advance(500);
    assert.deepEqual(env.keys, []);
    assert.equal(env.board.changeCount, 1);
});

test("A2: malformed decode and whitespace-only results leave clipboard and selection alone", async t => {
    const env = transformEnv(t, { operation: "urlDecode", output: "copy" });
    await env.convert("%E9%ZZ");
    await env.convert("%20");
    assert.deepEqual(env.keys, []);
    assert.deepEqual(env.windows, []);
    assert.equal(env.board.changeCount, 0);
    assert.equal(env.openedURLs.length, 0);
    assert.ok(env.notifications.length > 0);
});

test("A2: a new identical copy during the final pasteboard read prevents Cmd+V", async t => {
    const env = transformEnv(t);
    await env.convert();
    const read = env.board.readString;
    env.board.readString = () => {
        env.board.writeString("ABC");
        return read();
    };
    env.advance(500);
    assert.deepEqual(env.keys, []);
    assert.equal(read(), "ABC");
    assert.equal(env.windows.length, 1);
});

test("A2: failed Chinese conversion is private and built-in Chinese copy remains available", async t => {
    const env = transformEnv(t, { operation: "toSimplified" });
    const pending = env.convert();
    env.calls.at(-1).resolve({ success: false, raw: "private error" });
    await pending;
    assert.equal(env.board.changeCount, 0);
    assert.deepEqual(env.keys, []);
    assert.deepEqual(env.windows, []);
    assert.equal(env.notifications.at(-1), "Text conversion failed");
    const builtIn = env.popup("abc").find(a => a.title === "Chinese Converter");
    builtIn.menu.find(a => a.title === "To Traditional & Copy").fn();
    await env.finish(env.calls.at(-1), "繁體");
    assert.equal(env.board.readString(), "繁體");
});

for (const newer of ["ABC", "newer"]) {
    test(`A2: copy of ${newer} before the post-write count forbids paste and restore`, async t => {
        const env = transformEnv(t);
        const write = env.board.writeString;
        env.board.writeString = text => {
            const result = write(text);
            write(newer);
            return result;
        };
        await env.convert();
        env.advance(500);
        assert.deepEqual({ keys: env.keys, text: env.board.readString(), count: env.board.changeCount },
            { keys: [], text: newer, count: 2 });
        assert.equal(env.windows.length, 1);
        assert.ok(env.windows[0].labels.includes("ABC"));
    });
}

for (const first of ["custom", "built-in"]) {
    test(`A2: overlapping temporary writes (${first} first) preserve the original clipboard`, async t => {
        const env = transformEnv(t);
        const original = env.board.readItems();
        const menu = env.popup("abc");
        const chinese = menu.find(item => item.title === "Chinese Converter");
        chinese.menu.find(item => item.title === "To Traditional (Replace)").fn();
        const finishBuiltIn = () => env.finish(env.calls.at(-1), "繁體");
        const custom = menu.find(item => item.title === "Convert");
        if (first === "custom") {
            await custom.fn();
            assert.equal(env.board.readString(), "ABC");
            env.advance(20);
            await finishBuiltIn();
        } else {
            await finishBuiltIn();
            assert.equal(env.board.readString(), "繁體");
            env.advance(20);
            await custom.fn();
        }
        env.advance(500);
        assert.deepEqual(env.board.items, original);
        assert.deepEqual(env.keys, [[["cmd"], "v", "test.A"]]);
        assert.equal(env.windows.length, 1);
        assert.ok(env.windows[0].labels.includes("ABC"));
        await env.convert();
        env.advance(500);
        assert.equal(env.keys.length, 2);
        assert.deepEqual(env.board.items, original);
    });
}

for (const output of ["copy", "replace"]) {
    test(`A2: ordinary Paste keeps the requested text during ${output}`, async t => {
        const env = transformEnv(t, { operation: "toTraditional", output }, { useClipboardFallback: false });
        const pasted = [];
        hs.eventtap.keyStroke = (mods, key) => pasted.push([mods, key, env.board.readString()]);
        env.board.writeString("A");
        env.convert();
        env.popup("").find(item => item.shortcut === "V").fn();
        env.advance(20);
        if (output === "replace") env.selection = "abc";
        await env.finish(env.calls.at(-1), "B");
        env.advance(500);
        assert.deepEqual(pasted, [[["cmd"], "v", "A"]]);
        assert.ok(env.windows[0].labels.includes("B"));
        assert.equal(env.board.changeCount, 1);
        await env.popup("xyz").find(item => item.title === "Permanent").fn();
        assert.equal(env.board.readString(), "XYZ");
    });
}

test("A2: a failed Paste does not release a second pending Paste or block later copies", async t => {
    const env = transformEnv(t, { operation: "toTraditional", output: "copy" });
    env.convert();
    const paste = env.popups.at(-1).find(item => item.shortcut === "V");
    let sent = 0;
    hs.eventtap.keyStroke = () => { if (!sent++) throw Error("unavailable"); };
    paste.fn();
    env.advance(30);
    paste.fn();
    env.advance(50);
    await env.finish(env.calls.at(-1), "B");
    assert.equal(env.board.readString(), "original");
    env.advance(100);
    assert.equal(sent, 2);
    await env.popup("xyz").find(item => item.title === "Permanent").fn();
    assert.equal(env.board.readString(), "XYZ");
});

for (const failure of ["dispatch", "new copy", 0.05, 0.04, 0.24]) {
    test(`restore: built-in replacement cleans up after failure at ${failure}`, async t => {
        const env = transformEnv(t);
        const original = env.board.readItems();
        const menu = env.popup("abc");
        const after = hs.timer.doAfter;
        const send = hs.eventtap.keyStroke;
        hs.timer.doAfter = (seconds, fn) => {
            if (seconds === failure) throw Error("timer unavailable");
            return after(seconds, fn);
        };
        if (typeof failure === "string") hs.eventtap.keyStroke = () => {
            if (failure === "new copy") env.board.writeString("newer");
            throw Error("dispatch failed");
        };
        menu.find(item => item.title === "Change Case").menu.find(item => item.title === "UPPERCASE").fn();
        env.advance(100);
        if (failure === "new copy") assert.equal(env.board.readString(), "newer");
        else assert.deepEqual(env.board.items, original);
        hs.timer.doAfter = after;
        hs.eventtap.keyStroke = send;
        await env.popup("xyz").find(item => item.title === "Permanent").fn();
        assert.equal(env.board.readString(), "XYZ");
    });
}

test("A2: automatic copy previews while a built-in paste is pending", async t => {
    const env = transformEnv(t);
    const original = env.board.readItems();
    const pasted = [];
    hs.eventtap.keyStroke = (mods, key) => pasted.push([mods, key, env.board.readString()]);
    const menu = env.popup("xyz");
    const chinese = menu.find(item => item.title === "Chinese Converter");
    chinese.menu.find(item => item.title === "To Traditional (Replace)").fn();
    await env.finish(env.calls.at(-1), "繁體");
    env.advance(20);
    await menu.find(item => item.title === "Permanent").fn();
    env.advance(500);
    assert.deepEqual(pasted, [[["cmd"], "v", "繁體"]]);
    assert.deepEqual(env.board.items, original);
    assert.equal(env.windows.length, 1);
    assert.ok(env.windows[0].labels.includes("XYZ"));
});

for (const mixed of [false, true]) {
    test(`A2: guarded replace preserves ${mixed ? "mixed" : "only"} unsupported clipboard formats`, async t => {
        const env = transformEnv(t);
        const original = [{ "com.example.private": "source" }];
        if (mixed) original[0][textType] = "visible";
        env.board.items = structuredClone(original);
        const read = env.board.readItems;
        env.board.readItems = ({ types } = {}) => types ? read().map(item => Object.fromEntries(
            Object.entries(item).filter(([type]) => types.includes(type))
        )).filter(item => Object.keys(item).length) : read();
        await env.convert();
        env.advance(500);
        assert.deepEqual(env.board.items, original);
        assert.equal(env.board.changeCount, 0);
        assert.deepEqual(env.keys, []);
        assert.equal(env.windows.length, 1);
        assert.ok(env.windows[0].labels.includes("ABC"));
    });
}

for (const elapsed of [10, 80]) {
    test(`A2: Paste never uses a pending replacement as its source at ${elapsed} ms`, async t => {
        const env = transformEnv(t);
        const menu = env.popup("abc");
        const pasted = [];
        hs.eventtap.keyStroke = () => pasted.push(env.board.readString());
        await menu.find(item => item.title === "Convert").fn();
        env.advance(elapsed);
        assert.equal(env.board.readString(), "ABC");
        menu.find(item => item.shortcut === "V").fn();
        env.advance(500);
        assert.deepEqual(pasted, elapsed < 50 ? ["original"] : ["ABC", "original"]);
        assert.equal(env.board.readString(), "original");
    });
}

test("D2: deleting unrelated actions preserves a pending conversion; deleting its ID retires it", async t => {
    const env = transformEnv(t, { operation: "toTraditional", output: "copy" });
    const c = env.spoon.__test.createLivePreferencesController();
    env.convert();
    const first = env.calls.at(-1);
    assert.equal(c.removeCustomActions([search.id, "custom:3"]).ok, true);
    await env.finish(first, "kept");
    assert.equal(env.board.readString(), "kept");
    env.convert();
    const late = env.calls.at(-1);
    assert.equal(c.removeCustomAction(transform.id).ok, true);
    await env.finish(late, "stale");
    assert.equal(env.board.readString(), "kept");
    assert.deepEqual(env.windows, []);
});
