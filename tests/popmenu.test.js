const test = require("node:test");
const assert = require("node:assert/strict");

const spoonPath = require.resolve("../PopMenu.spoon2/init.js");
const { buildPreferencesHTML } = require("../PopMenu.spoon2/prefs.js");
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

test("preferences: generated inline scripts parse in the WebView", () => {
    for (const language of ["en", "zh-Hant"]) {
        const html = buildPreferencesHTML({ settings: { language } });
        const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
        assert.ok(scripts.length > 0, language);
        for (const [, script] of scripts) new Function(script);
    }
});

test("preferences: app picker output includes an accessible searchable dialog", () => {
    const html = buildPreferencesHTML({ settings: { language: "en" } });
    assert.match(html, /id="chooseRunningAppsBtn"/);
    assert.match(html, /<dialog id="runningAppsDialog" aria-labelledby="runningAppsTitle">/);
    assert.match(html, /id="runningAppsSearchInput"[^>]*type="search"/);
    assert.match(html, /id="runningAppsList" role="group"/);
});

function preferencesMessageHarness(t, runningApps, missingIconBundleID = null) {
    const { spoon } = loadSpoon(t);
    const previousImage = globalThis.HSImage;
    let iconCallCount = 0;
    globalThis.HSImage = {
        fromAppBundle(bundleID) {
            iconCallCount += 1;
            if (bundleID === missingIconBundleID) throw new Error("icon unavailable");
            return { toDataURL: (format) => `data:image/${format};base64,${bundleID}` };
        },
    };
    t.after(() => {
        if (previousImage === undefined) delete globalThis.HSImage;
        else globalThis.HSImage = previousImage;
    });

    let handler;
    const webview = {
        onMessage(name, callback) { assert.equal(name, "popmenu"); handler = callback; return this; },
        loadHTML() { return this; },
        removeMessageHandler: noop,
    };
    const window = {
        titled() { return this; }, windowTitle() { return this; }, closable() { return this; },
        miniaturizable() { return this; }, allowResize() { return this; }, allowKeyboardFocus() { return this; },
        level() { return this; }, webview() { return this; }, onHide() { return this; }, show() { return this; }, destroy: noop,
    };
    Object.assign(globalThis.hs, {
        fs: { exists: () => false },
        screen: { main: () => ({ frame: { x: 0, y: 0, w: 1000, h: 800 } }), primary: noop },
        application: { runningApplications: () => runningApps, matchingBundleID: () => null },
        ui: { webview: () => webview, window: () => window },
    });
    spoon.openPreferencesWindow();
    const message = (body) => handler(body);
    message.iconCallCount = () => iconCallCount;
    return message;
}

test("preferences: lists selectable running apps", (t) => {
    const message = preferencesMessageHarness(t, [
        { name: "Safari", bundleID: "com.apple.Safari", kind: "standard" },
        { name: "Finder", bundleID: "com.apple.finder", kind: "standard" },
        { name: "Menu Helper", bundleID: "com.example.helper", kind: "accessory" },
        { name: "Background Service", bundleID: "com.example.service", kind: "background" },
        { name: "No Bundle", bundleID: null, kind: "standard" },
        { name: "Empty Bundle", bundleID: "  ", kind: "standard" },
        { name: "  ", bundleID: "com.example.no-name", kind: "standard" },
        { name: "Protected", bundleID: "net.tenshu.Hammerspoon-2", kind: "standard" },
        { name: "Safari Duplicate", bundleID: "com.apple.Safari", kind: "standard" },
    ]);
    const reply = message({ type: "listRunningApps" });
    assert.equal(reply.ok, true);
    assert.deepEqual(reply.apps.map((app) => [app.name, app.bundleID]), [
        ["Finder", "com.apple.finder"],
        ["Menu Helper", "com.example.helper"],
        ["Safari", "com.apple.Safari"],
    ]);
    assert.equal(message.iconCallCount(), 0);
    assert.ok(reply.apps.every((app) => !Object.hasOwn(app, "iconDataURL")));
});

test("preferences: single app icon request returns an icon URL", (t) => {
    const message = preferencesMessageHarness(t, []);
    const reply = message({ type: "loadRunningAppIcon", payload: { bundleID: "com.apple.finder" } });
    assert.equal(reply.ok, true);
    assert.equal(reply.iconDataURL, "data:image/png;base64,com.apple.finder");
    assert.equal(message.iconCallCount(), 1);
});

test("preferences: failed app icon request returns an empty URL", (t) => {
    const message = preferencesMessageHarness(t, [], "com.example.noicon");
    const reply = message({ type: "loadRunningAppIcon", payload: { bundleID: "com.example.noicon" } });
    assert.equal(reply.ok, true);
    assert.equal(reply.iconDataURL, "");
    assert.equal(message.iconCallCount(), 1);
});

test("preferences: canceled icon requests can retry after the dialog reopens", async () => {
    const html = buildPreferencesHTML({ settings: { language: "en" } });
    const script = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)][0][1];
    const functionSource = script.match(/  function loadRunningAppIcon[\s\S]*?(?=\n  function renderRunningApps\(\))/);
    assert.ok(functionSource);

    let dialogOpen = false;
    let sendCalls = 0;
    const document = {
        getElementById: () => ({ open: dialogOpen }),
        createElement: () => ({}),
    };
    const setup = new Function("document", "send", `
        const runningAppIconCache = new Map();
        const runningAppIconRequests = new Map();
        let runningAppIconQueue = Promise.resolve();
        ${functionSource[0]}
        return { loadRunningAppIcon, wait: () => runningAppIconQueue };
    `);
    const loader = setup(document, async () => {
        sendCalls += 1;
        return { ok: true, iconDataURL: "data:image/png;base64,icon" };
    });
    const target = { isConnected: true, replaceWith() {} };

    loader.loadRunningAppIcon(target, "com.example.app");
    await loader.wait();
    dialogOpen = true;
    loader.loadRunningAppIcon(target, "com.example.app");
    await loader.wait();

    assert.equal(sendCalls, 1);
});

const textType = "public.utf8-plain-text";

function startSpoon(t, settings) {
    const { spoon } = loadSpoon(t, settings);
    const previousPoint = globalThis.HSPoint;
    globalThis.HSPoint = class { constructor(x, y) { this.x = x; this.y = y; } };
    t.after(() => {
        if (previousPoint === undefined) delete globalThis.HSPoint;
        else globalThis.HSPoint = previousPoint;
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
        permissions: { checkAccessibility: () => true, checkEventPosting: () => true },
        menubar: { create: () => ({
            setMenu: noop, show: noop, setIcon: noop, setTooltip: noop, destroy: noop,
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

for (const [paste, pastePlain, expected] of [
    [true, true, ["P", "V"]],
    [true, false, ["V"]],
    [false, true, ["P"]],
    [false, false, []],
]) {
    test(`menu: honors paste toggles without selection (${paste}, ${pastePlain})`, (t) => {
        const env = startSpoon(t, {
            useClipboardFallback: false,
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
