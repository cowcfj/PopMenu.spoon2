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
            enabledShortcuts: [],
            autoBadgeExcludedApps: [],
            ...initial,
        },
    };
    let saves = 0;
    const controller = __test.createPreferencesController({
        state,
        actionDefs: [{ id: "copy" }, { id: "paste" }, { id: "cut" }],
        saveSettings: () => { saves += 1; },
        defaults: () => ({
            enabled: true,
            language: "en",
            uiFontSize: 14,
            zhConverterEngine: "auto",
            updateCheckMode: "manual",
            actionOrder: ["copy", "paste", "cut"],
            actionEnabled: { copy: true, paste: true, cut: true },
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

test("preferences controller toggles shortcuts without duplicates", () => {
    const { controller, state, saves } = makeController();

    controller.toggleShortcut("app.open", "Open", true);
    controller.toggleShortcut("app.open", "Open app", true);
    controller.toggleShortcut("app.close", "Close", true);
    controller.toggleShortcut("app.open", "Open app", false);

    assert.deepEqual(state.settings.enabledShortcuts, [{ id: "app.close", name: "Close" }]);
    assert.equal(saves(), 4);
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
