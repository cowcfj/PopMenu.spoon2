const test = require("node:test");
const assert = require("node:assert/strict");

const { __test } = require("../PopMenu.spoon2/init.js");

function makeController(initial = {}, overrides = {}) {
    const state = {
        settings: {
            enabled: true,
            language: "en",
            uiFontSize: 14,
            zhConverterEngine: "auto",
            updateCheckMode: "manual",
            actionOrder: ["copy", "paste", "cut"],
            actionEnabled: { copy: true, paste: true, cut: true },
            customSearches: [],
            pinnedActionIds: [],
            enabledShortcuts: [],
            autoBadgeExcludedApps: [],
            ...initial,
        },
    };
    let saves = 0;
    const controller = __test.createPreferencesController({
        state,
        actionDefs: [{ id: "copy", label: "Copy", labelZh: "複製" }, { id: "paste" }, { id: "cut" }],
        saveSettings: () => { saves += 1; },
        defaults: () => ({
            enabled: true,
            language: "en",
            uiFontSize: 14,
            zhConverterEngine: "auto",
            updateCheckMode: "manual",
            actionOrder: ["copy", "paste", "cut"],
            actionEnabled: { copy: true, paste: true, cut: true },
            customSearches: [],
            pinnedActionIds: [],
            enabledShortcuts: [],
            autoBadgeExcludedApps: [],
        }),
        hideBadge() {},
        rebuildBadgeAppearance() {},
        refreshStatusBar() {},
        updateWindowTitle() {},
        runningApplications: () => [],
        appIcon: () => null,
        log() {},
        unableToListAppsMessage: () => "Unable to list running apps",
        openccPath: () => "",
        currentVersion: "test",
        ...overrides,
    });
    return { controller, state, saves: () => saves };
}

test("moving an action across the list saves once without changing pins", () => {
    const order = Array.from({ length: 40 }, (_, i) => `custom:${i + 1}`);
    const { controller, state, saves } = makeController({ actionOrder: order, pinnedActionIds: ["custom:30"] });
    controller.moveAction("custom:30", -28);
    assert.deepEqual(state.settings.actionOrder, [order[0], order[29], ...order.slice(1, 29), ...order.slice(30)]);
    assert.deepEqual(state.settings.pinnedActionIds, ["custom:30"]);
    assert.equal(saves(), 1);
});

const urlTemplate = "https://example.org?q={text}";

test("custom search: unchanged legacy conversion names allow template edits, not new collisions", () => {
    const legacy = { id: "custom:1", name: "Copy RGB", urlTemplate };
    const actionDefs = [{ id: "hex_rgb", label: "Copy RGB", labelZh: "複製 RGB" },
        { id: "unix_local", label: "Copy Local Time", labelZh: "複製本地時間" }, { id: "copy", label: "Copy" }];
    const { controller, state, saves } = makeController({ customSearches: [legacy] }, { actionDefs });
    const changed = { ...legacy, urlTemplate: "https://docs.example.org/{text}" };
    assert.deepEqual(controller.saveCustomSearch(changed), { ok: true, id: legacy.id });
    for (const name of ["COPY RGB", "複製 RGB", "copy local time", "複製本地時間", "Copy"]) {
        assert.equal(controller.saveCustomSearch({ name, urlTemplate }).error, "duplicate");
        assert.equal(controller.saveCustomSearch({ ...changed, name }).error, "duplicate");
    }
    assert.deepEqual(state.settings.customSearches, [changed]);
    assert.equal(saves(), 1);
});

test("custom search: rename preserves identity; deletion removes every reference", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.saveCustomSearch, "function");
    const created = c.saveCustomSearch({ name: " Docs ", urlTemplate });
    assert.deepEqual(created, { ok: true, id: "custom:1" });
    const { id } = created;
    assert.equal(saves(), 1);
    assert.equal(c.getPreferencesSnapshot().actionDefs.at(-1).label, "Docs");
    assert.equal(state.settings.actionEnabled[id], true);
    c.setActionEnabled(id, false);
    c.moveAction(id, -1);
    c.setActionPinned(id, true);
    const edited = c.saveCustomSearch({ id, name: "Help", urlTemplate: "https://help.example.org/{text}" });
    assert.deepEqual(edited, created);
    assert.equal(saves(), 5);
    assert.equal(c.getPreferencesSnapshot().actionDefs.at(-1).desc, "help.example.org");
    assert.equal(state.settings.actionEnabled[id], false);
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", id, "cut"]);
    assert.deepEqual(state.settings.pinnedActionIds, [id]);
    c.enableAllActions();
    assert.equal(state.settings.actionEnabled[id], true);
    assert.deepEqual(c.removeCustomSearch(id), created);
    assert.equal(c.getPreferencesSnapshot().actionDefs.length, 3);
    assert.equal(Object.hasOwn(state.settings.actionEnabled, id), false);
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", "cut"]);
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.equal(c.saveCustomSearch({ id, name: "Stale", urlTemplate }).ok, false);
    assert.equal(c.removeCustomSearch(id).ok, false);
    assert.equal(saves(), 7);
});

test("custom search: reject malformed edits, duplicate names and no-op writes", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.saveCustomSearch, "function");
    const draft = { name: "😀".repeat(40), urlTemplate };
    const { id } = c.saveCustomSearch(draft);
    assert.equal(id, "custom:1");
    for (const change of [{ id: "copy" }, { id: null }, { name: "copy" }, { name: "複製" }, { name: "" }, { name: draft.name + "!" },
        { name: draft.name }, { name: "Bad", urlTemplate: "javascript:{text}" }, { id, urlTemplate: "https://example.org/" }]) {
        assert.equal(c.saveCustomSearch({ ...draft, ...change }).ok, false);
    }
    c.saveCustomSearch({ ...draft, id });
    c.setPreference("customSearches", []);
    c.setPreference("pinnedActionIds", [id]);
    assert.deepEqual(state.settings.customSearches, [{ id, ...draft }]);
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.equal(saves(), 1);
});

test("custom search: reject fixed dot segments before persisting a broken template", () => {
    const { controller, saves } = makeController();
    for (const segment of [".", "..", ".%2E", "%2e", "%2e%2e"]) {
        for (const path of [`/a/${segment}/search?q={text}`, `/{text}/${segment}`]) {
            assert.equal(controller.saveCustomSearch({ name: "Docs", urlTemplate: "https://example.org" + path }).ok, false);
        }
    }
    assert.equal(saves(), 0);
    assert.ok(controller.saveCustomSearch({ name: "Docs", urlTemplate: "https://example.org/a.b?q={text}&other=/../" }).ok);
});

test("custom search: fixed menu commands cannot be mistaken for searches", () => {
    const { controller, saves } = makeController();
    for (const name of ["Preferences…", "偏好設定…", "preferences...", "Enable All Actions", "開啟全部動作"]) {
        assert.deepEqual(controller.saveCustomSearch({ name, urlTemplate }), { ok: false, error: "duplicate" });
    }
    assert.equal(saves(), 0);
});

test("pins: bounded ordered membership independent of normal order", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.setActionPinned, "function");
    for (let i = 1; i <= 4; i++) c.saveCustomSearch({ name: `Site ${i}`, urlTemplate });
    const order = [...state.settings.actionOrder];
    for (const id of order.slice(0, 6)) assert.deepEqual(c.setActionPinned(id, true), { ok: true, id });
    assert.equal(saves(), 10);
    assert.deepEqual(c.setActionPinned(order[6], true), { ok: false, error: "limit" });
    for (const args of [["copy", true], ["none", true], [order[6], false], ["copy", 0]]) c.setActionPinned(...args);
    for (const args of [["copy", -1], [order[5], 1], ["none", 1], ["copy", 2], ["copy", "1"]]) c.movePinnedAction(...args);
    assert.equal(saves(), 10);
    assert.deepEqual(c.movePinnedAction("paste", -1), { ok: true, id: "paste" });
    c.setActionPinned("copy", false);
    c.setActionPinned(order[6], true);
    assert.equal(saves(), 13);
    assert.deepEqual(state.settings.pinnedActionIds, ["paste", "cut", ...order.slice(3)]);
    assert.deepEqual(state.settings.actionOrder, order);
    c.resetPreferences();
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.deepEqual(state.settings.customSearches, []);
    assert.equal(c.getPreferencesSnapshot().actionDefs.length, 3);
});

test("preferences controller validates supported settings and saves accepted values", () => {
    const { controller, state, saves } = makeController();

    controller.setPreference("language", "zh-Hant");
    controller.setPreference("uiFontSize", 30);
    controller.setPreference("zhConverterEngine", "macos");
    controller.setPreference("updateCheckMode", "auto");
    controller.setPreference("notASetting", true);
    controller.setPreference("language", "fr");

    assert.equal(state.settings.language, "zh-Hant");
    assert.equal(state.settings.uiFontSize, 18);
    assert.equal(state.settings.zhConverterEngine, "macos");
    assert.equal(state.settings.updateCheckMode, "auto");
    assert.equal(Object.hasOwn(state.settings, "notASetting"), false);
    assert.equal(saves(), 4);
});

test("preferences: disabling Shortcuts invalidates pending output before reenable", () => {
    let retired = 0;
    const { controller } = makeController({ actionOrder: ["copy", "shortcuts"], actionEnabled: { shortcuts: true, copy: true } }, {
        actionDefs: [{ id: "shortcuts", label: "macOS Shortcuts" }, { id: "copy", label: "Copy" }],
        invalidateShortcutOutput() { retired++; },
    });
    controller.setActionEnabled("copy", false);
    controller.setPreference("enabled", false);
    assert.equal(retired, 0);
    controller.setActionEnabled("shortcuts", false);
    controller.setActionEnabled("shortcuts", true);
    assert.equal(retired, 1);
});

test("preferences controller validates menu mode without changing order or pins", () => {
    const { controller, state, saves } = makeController({ pinnedActionIds: ["paste"] });
    controller.setPreference("menuMode", "compact");
    controller.setPreference("menuMode", "auto");
    assert.equal(state.settings.menuMode, "compact");
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", "cut"]);
    assert.deepEqual(state.settings.pinnedActionIds, ["paste"]);
    assert.equal(saves(), 1);
});

test("preferences controller enables a known action and persists it", () => {
    const { controller, state, saves } = makeController();

    controller.setActionEnabled("paste", false);

    assert.equal(state.settings.actionEnabled.paste, false);
    assert.equal(saves(), 1);
});

test("preferences controller moves an action only when the target index is valid", () => {
    const { controller, state, saves } = makeController();

    controller.moveAction("copy", -1);
    controller.moveAction("cut", 1);
    controller.moveAction("paste", -1);

    assert.deepEqual(state.settings.actionOrder, ["paste", "copy", "cut"]);
    assert.equal(saves(), 1);
});

test("preferences controller reset restores defaults and persists", () => {
    const { controller, state, saves } = makeController({ enabled: false, language: "zh-Hant" });

    controller.resetPreferences();

    assert.equal(state.settings.enabled, true);
    assert.equal(state.settings.language, "en");
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", "cut"]);
    assert.equal(saves(), 1);
});

test("shortcut modes: rename by ID preserves order and output, no-op changes never save", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.setShortcutMode, "function");
    for (const args of [["", "A", "copy"], ["a", " ", "preview"], ["a", "A", "invalid"]]) {
        assert.equal(c.setShortcutMode(...args).ok, false);
    }
    c.setShortcutMode("a", "First", "copy");
    c.setShortcutMode("b", "Second", "ignore");
    c.setShortcutMode("a", "First", "preview");
    c.setShortcutMode("a", "First", "preview");
    assert.equal(saves(), 3);
    const scan = [{ id: "a", name: "New" }, { id: "other", name: "Second" }];
    c.syncShortcutNames(scan);
    c.syncShortcutNames(scan);
    assert.equal(saves(), 4);
    assert.deepEqual(state.settings.enabledShortcuts, [
        { id: "a", name: "New", output: "preview" }, { id: "b", name: "Second", output: "ignore" },
    ]);
    c.setShortcutMode("a", "New", "off");
    c.setShortcutMode("a", "New", "off");
    c.setShortcutMode("b", "Second", "copy");
    assert.deepEqual(state.settings.enabledShortcuts, [{ id: "b", name: "Second" }]);
    assert.equal(saves(), 6);
});


test("preferences controller returns selectable running apps sorted and deduplicated", () => {
    const runningApplications = () => [
        { name: "Safari", bundleID: "com.apple.Safari", kind: "standard" },
        { name: "Finder", bundleID: "com.apple.finder", kind: "standard" },
        { name: "Helper", bundleID: "com.example.helper", kind: "accessory" },
        { name: "Background", bundleID: "com.example.background", kind: "background" },
        { name: "Safari duplicate", bundleID: "com.apple.Safari", kind: "standard" },
        { name: "Protected", bundleID: "net.tenshu.Hammerspoon-2", kind: "standard" },
    ];
    const { controller } = makeController({}, { runningApplications });

    assert.deepEqual(controller.listRunningApps(), {
        ok: true,
        apps: [
            { name: "Finder", bundleID: "com.apple.finder" },
            { name: "Helper", bundleID: "com.example.helper" },
            { name: "Safari", bundleID: "com.apple.Safari" },
        ],
    });
});

test("preferences controller reports running app listing failures safely", () => {
    const { controller } = makeController({}, {
        runningApplications: () => { throw new Error("permission denied"); },
        unableToListAppsMessage: () => "Unable to list running apps",
    });

    assert.deepEqual(controller.listRunningApps(), {
        ok: false,
        error: "Unable to list running apps",
        apps: [],
    });
});

test("preferences controller returns native app icons and safely handles missing icons", () => {
    const finder = { name: "Finder icon" };
    const { controller } = makeController({}, {
        appIcon: (bundleID) => {
            if (bundleID === "com.apple.finder") return finder;
            throw new Error("missing icon");
        },
    });
    assert.equal(controller.loadRunningAppIcon(" com.apple.finder "), finder);
    assert.equal(controller.loadRunningAppIcon("com.example.noicon"), undefined);
});

test("preferences: validate density and appearance before persisting or painting", () => {
    let redraws = 0;
    const { controller, saves, state } = makeController({}, { rebuildBadgeAppearance() { redraws++; } });
    for (const key of ["uiDensity", "badgeTheme", "badgeIcon"]) controller.setPreference(key, "unknown");
    assert.equal(saves(), 0);
    for (const density of ["standard", "compact", "auto"]) {
        controller.setPreference("uiDensity", density);
        assert.equal(state.settings.uiDensity, density);
    }
    controller.setPreference("badgeTheme", "amber");
    controller.setPreference("badgeIcon", "bolt");
    assert.equal(redraws, 2);
    assert.equal(saves(), 5);
});
