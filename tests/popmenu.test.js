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
