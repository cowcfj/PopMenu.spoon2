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

function startSpoon(t, settings) {
    const { spoon } = loadSpoon(t, settings);
    const env = {
        spoon,
        front: { bundleID: "test.A", isRunning: true, isActive: true },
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
        application: { frontmost: () => env.front, on: noop, off: noop },
        mouse: { absolutePosition: () => ({ x: 100, y: 100 }) },
        ax: { focusedElement: () => ({ attributeValue: () => env.selection }) },
        pasteboard: { writeString: (text) => { env.copied = text; } },
        permissions: { checkAccessibility: () => true, checkEventPosting: () => true },
        menubar: { create: () => ({
            setMenu: noop, show: noop, setIcon: noop, setTooltip: noop, destroy: noop,
            popUpMenu: (items) => env.popups.push(items),
        }) },
        hotkey: { bind: () => ({ disable: noop }) },
        eventtap: {
            eventTypes: {}, addWatcher: () => ({ start: noop }), removeWatcher: noop,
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
    assert.equal(env.copied, "selected");
});
