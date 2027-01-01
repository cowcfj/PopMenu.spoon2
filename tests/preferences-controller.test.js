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
            customActions: [],
            pinnedActionIds: [],
            autoBadgeExcludedApps: [],
            ...initial,
        },
    };
    let saves = 0;
    const controller = __test.createPreferencesController({
        state,
        actionDefs: [{ id: "copy", label: "Copy", labelZh: "複製" }, { id: "paste" }, { id: "cut" }],
        saveSettings: () => { saves += 1; },
        persistSettings: () => { saves += 1; return true; },
        defaults: () => ({
            enabled: true,
            language: "en",
            uiFontSize: 14,
            zhConverterEngine: "auto",
            updateCheckMode: "manual",
            actionOrder: ["copy", "paste", "cut"],
            actionEnabled: { copy: true, paste: true, cut: true },
            customActions: [],
            pinnedActionIds: [],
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
    controller.moveAction("custom:31", -28);
    assert.deepEqual(state.settings.actionOrder, [order[0], order[30], ...order.slice(1, 28), order[29], order[28], ...order.slice(31)]);
    assert.deepEqual(state.settings.pinnedActionIds, ["custom:30"]);
    assert.equal(saves(), 1);
});

const urlTemplate = "https://example.org?q={text}";

for (const editing of [false, true]) {
    test(`single action ${editing ? "edit" : "add"} can retry after a failed save`, () => {
        const id = "custom:1";
        const draft = { type: "search", name: "New", urlTemplate };
        const initial = editing ? { customActions: [{ ...draft, name: "Old", id }], actionOrder: [id] } : {};
        if (editing) draft.id = id;
        const writes = [], invalidated = [];
        const { controller, state } = makeController(initial, {
            persistSettings(next) {
                writes.push(structuredClone(next));
                if (writes.length === 1) return false;
                if (writes.length === 2) throw Error("write failed");
                return true;
            },
            invalidateShortcutOutput(key) { invalidated.push(key); },
        });
        const before = structuredClone(state.settings);
        for (let i = 0; i < 2; i++) {
            assert.deepEqual(controller.saveCustomAction(draft), { ok: false, error: "save" });
            assert.deepEqual(state.settings, before);
            assert.deepEqual(invalidated, []);
        }
        assert.deepEqual(controller.saveCustomAction(draft), { ok: true, id });
        assert.equal(writes.length, 3);
        assert.deepEqual(state.settings, writes[2]);
        assert.deepEqual(state.settings.customActions, [{ ...draft, id }]);
        assert.deepEqual(invalidated, editing ? [id] : []);
    });
}

test("shortcut edit uses the latest scanned name only when saved", () => {
    const id = "custom:1";
    const original = { id, type: "shortcut", name: "Run", shortcutId: "shortcut:a", shortcutName: "Old", output: "copy" };
    const { controller, state } = makeController({ customActions: [original], actionOrder: [id] }, {
        persistSettings: () => true,
    });
    controller.syncShortcutNames([{ id: original.shortcutId, name: "New" }], { preview: true });
    assert.deepEqual(controller.saveCustomAction({ ...original, output: "preview" }), { ok: true, id });
    assert.equal(state.settings.customActions[0].shortcutName, "New");
    assert.equal(state.settings.customActions[0].output, "preview");
});

test("A1: edit preserves id and order", () => {
    const legacy = { id: "custom:1", type: "search", name: "Copy RGB", urlTemplate };
    const other = { ...legacy, id: "custom:3", name: "Docs" };
    const { controller: c, state, saves } = makeController({ customActions: [other, legacy],
        actionEnabled: { copy: true, [other.id]: true, [legacy.id]: false },
        actionOrder: [legacy.id, "copy", other.id], pinnedActionIds: [other.id, legacy.id] });
    const changed = { ...legacy, urlTemplate: "https://docs.example.org/{text}" };
    assert.deepEqual(c.saveCustomAction(changed), { ok: true, id: legacy.id });
    assert.deepEqual(state.settings.customActions, [other, changed]);
    assert.deepEqual(state.settings.actionOrder, [legacy.id, "copy", other.id]);
    assert.deepEqual(state.settings.pinnedActionIds, [other.id, legacy.id]);
    assert.equal(state.settings.actionEnabled[legacy.id], false);
    assert.equal(c.saveCustomAction({ ...changed, name: "dOcS" }).error, "duplicate");
    assert.equal(c.saveCustomAction({ ...changed, type: "unknown" }).ok, false);
    assert.equal(c.saveCustomAction({ name: "Missing type", urlTemplate }).ok, false);
    assert.equal(saves(), 1);
    const created = c.saveCustomAction({ type: "search", name: "New", urlTemplate });
    assert.deepEqual(created, { ok: true, id: "custom:2" });
    assert.equal(state.settings.actionEnabled[created.id], true);
    assert.deepEqual(c.removeCustomAction(legacy.id), { ok: true, id: legacy.id });
    assert.deepEqual(state.settings.actionOrder, ["copy", other.id, created.id]);
    assert.deepEqual(state.settings.pinnedActionIds, [other.id]);
    assert.ok(!Object.hasOwn(state.settings.actionEnabled, legacy.id));
    assert.equal(saves(), 3);
});

test("custom search: unchanged legacy conversion names allow template edits, not new collisions", () => {
    const legacy = { id: "custom:1", type: "search", name: "Copy RGB", urlTemplate };
    const actionDefs = [{ id: "copy", label: "Copy" }];
    const { controller, state, saves } = makeController({ customActions: [legacy] }, { actionDefs });
    const changed = { ...legacy, urlTemplate: "https://docs.example.org/{text}" };
    assert.deepEqual(controller.saveCustomAction(changed), { ok: true, id: legacy.id });
    for (const name of ["COPY RGB", "複製 RGB", "Copy"]) {
        assert.equal(controller.saveCustomAction({ type: "search", name, urlTemplate }).error, "duplicate");
        assert.equal(controller.saveCustomAction({ ...changed, name }).error, "duplicate");
    }
    assert.deepEqual(state.settings.customActions, [changed]);
    assert.equal(saves(), 1);
});

test("custom search: rename preserves identity; deletion removes every reference", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.saveCustomAction, "function");
    const created = c.saveCustomAction({ type: "search", name: " Docs ", urlTemplate });
    assert.deepEqual(created, { ok: true, id: "custom:1" });
    const { id } = created;
    assert.equal(saves(), 1);
    assert.equal(c.getPreferencesSnapshot().actionDefs.at(-1).label, "Docs");
    assert.equal(state.settings.actionEnabled[id], true);
    c.setActionEnabled(id, false);
    c.moveAction(id, -1);
    c.setActionPinned(id, true);
    const edited = c.saveCustomAction({ id, type: "search", name: "Help", urlTemplate: "https://help.example.org/{text}" });
    assert.deepEqual(edited, created);
    assert.equal(saves(), 5);
    assert.equal(c.getPreferencesSnapshot().actionDefs.at(-1).desc, "help.example.org");
    assert.equal(state.settings.actionEnabled[id], false);
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", id, "cut"]);
    assert.deepEqual(state.settings.pinnedActionIds, [id]);
    c.enableAllActions();
    assert.equal(state.settings.actionEnabled[id], true);
    assert.deepEqual(c.removeCustomAction(id), created);
    assert.equal(c.getPreferencesSnapshot().actionDefs.length, 3);
    assert.equal(Object.hasOwn(state.settings.actionEnabled, id), false);
    assert.deepEqual(state.settings.actionOrder, ["copy", "paste", "cut"]);
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.equal(c.saveCustomAction({ id, type: "search", name: "Stale", urlTemplate }).ok, false);
    assert.equal(c.removeCustomAction(id).ok, false);
    assert.equal(saves(), 7);
});

test("custom search: reject malformed edits, duplicate names and no-op writes", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.saveCustomAction, "function");
    const draft = { type: "search", name: "😀".repeat(40), urlTemplate };
    const { id } = c.saveCustomAction(draft);
    assert.equal(id, "custom:1");
    for (const change of [{ id: "copy" }, { id: null }, { name: "copy" }, { name: "複製" }, { name: "" }, { name: draft.name + "!" },
        { name: draft.name }, { name: "Bad", urlTemplate: "javascript:{text}" }, { id, urlTemplate: "https://example.org/" }]) {
        assert.equal(c.saveCustomAction({ ...draft, ...change }).ok, false);
    }
    c.saveCustomAction({ ...draft, id });
    c.setPreference("customActions", []);
    c.setPreference("pinnedActionIds", [id]);
    assert.deepEqual(state.settings.customActions, [{ id, ...draft }]);
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.equal(saves(), 1);
});

test("custom search: reject fixed dot segments before persisting a broken template", () => {
    const { controller, saves } = makeController();
    for (const segment of [".", "..", ".%2E", "%2e", "%2e%2e"]) {
        for (const path of [`/a/${segment}/search?q={text}`, `/{text}/${segment}`]) {
            assert.equal(controller.saveCustomAction({ type: "search", name: "Docs", urlTemplate: "https://example.org" + path }).ok, false);
        }
    }
    assert.equal(saves(), 0);
    assert.ok(controller.saveCustomAction({ type: "search", name: "Docs", urlTemplate: "https://example.org/a.b?q={text}&other=/../" }).ok);
});

test("custom search: fixed menu commands cannot be mistaken for searches", () => {
    const { controller, saves } = makeController();
    for (const name of ["Preferences…", "偏好設定…", "preferences...", "Enable All Actions", "開啟全部動作"]) {
        assert.deepEqual(controller.saveCustomAction({ type: "search", name, urlTemplate }), { ok: false, error: "duplicate" });
    }
    assert.equal(saves(), 0);
});

test("D3: reorder only the visible section", () => {
    const { controller: c, state: { settings }, saves } = makeController({ pinnedActionIds: ["cut", "paste"] });
    const site = c.saveCustomAction({ type: "search", name: "Docs", urlTemplate });
    c.moveAction("copy", 1);
    assert.deepEqual(settings.actionOrder, [site.id, "paste", "cut", "copy"]);
    c.moveAction("cut", 1);
    assert.deepEqual(settings.pinnedActionIds, ["paste", "cut"]);
    assert.deepEqual(settings.actionOrder, [site.id, "paste", "cut", "copy"]);
    c.setActionPinned("cut", false);
    assert.deepEqual(settings.actionOrder.filter(id => !settings.pinnedActionIds.includes(id)), [site.id, "cut", "copy"]);
    assert.equal(saves(), 4);
});

test("D3: invalid moves and single-item sections never save", () => {
    const { controller, saves } = makeController({ pinnedActionIds: ["paste"] });
    for (const args of [["paste", -1], ["paste", 1], ["copy", 2], ["copy", "1"], ["copy", 0.5], ["copy", 0], ["cut", -2], ["none", 1]]) {
        controller.moveAction(...args);
    }
    assert.equal(saves(), 0);
});

test("pins: bounded ordered membership independent of normal order", () => {
    const { controller: c, state, saves } = makeController();
    assert.equal(typeof c.setActionPinned, "function");
    for (let i = 1; i <= 6; i++) c.saveCustomAction({ type: "search", name: `Site ${i}`, urlTemplate });
    const order = [...state.settings.actionOrder];
    for (const id of order.slice(0, 8)) assert.deepEqual(c.setActionPinned(id, true), { ok: true, id });
    assert.equal(saves(), 14);
    assert.deepEqual(c.setActionPinned(order[8], true), { ok: false, error: "limit" });
    for (const args of [["copy", true], ["none", true], [order[8], false], ["copy", 0]]) c.setActionPinned(...args);
    for (const args of [["copy", -1], [order[7], 1], ["none", 1], ["copy", 10], ["copy", "1"]]) c.moveAction(...args);
    assert.equal(saves(), 14);
    c.moveAction("paste", -1);
    c.setActionPinned("copy", false);
    c.setActionPinned(order[8], true);
    assert.equal(saves(), 17);
    assert.deepEqual(state.settings.pinnedActionIds, ["paste", "cut", ...order.slice(3)]);
    assert.deepEqual(state.settings.actionOrder, order);
    c.resetPreferences();
    assert.deepEqual(state.settings.pinnedActionIds, []);
    assert.deepEqual(state.settings.customActions, []);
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
    const { controller } = makeController({ actionOrder: ["copy", "custom:1"], actionEnabled: { "custom:1": true, copy: true } }, {
        invalidateShortcutOutput() { retired++; },
    });
    controller.setActionEnabled("copy", false);
    controller.setPreference("enabled", false);
    assert.equal(retired, 0);
    controller.setActionEnabled("custom:1", false);
    controller.setActionEnabled("custom:1", true);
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

test("A3: scans update actual names by ID, never aliases or missing bindings", () => {
    const { controller: c, state, saves } = makeController();
    const input = { type: "shortcut", name: "Alias", shortcutId: "a", shortcutName: "First", output: "preview" };
    for (const change of [{ shortcutId: "" }, { shortcutName: " " }, { output: "off" }]) {
        assert.equal(c.saveCustomAction({ ...input, ...change }).ok, false);
    }
    const { id } = c.saveCustomAction(input);
    c.saveCustomAction({ ...input, id });
    c.saveCustomAction({ ...input, name: "Other", shortcutId: "b", output: "ignore" });
    assert.equal(saves(), 2);
    const scan = [{ id: "a", name: "New" }, { id: "other", name: "First" }];
    c.syncShortcutNames(scan, { preview: true });
    assert.equal(saves(), 2);
    assert.equal(state.settings.customActions[0].shortcutName, "First");
    assert.match(c.getPreferencesSnapshot().actionDefs.at(-2).desc, /New/);
    c.syncShortcutNames(scan);
    c.syncShortcutNames(scan);
    assert.equal(saves(), 3);
    assert.deepEqual(state.settings.customActions[0], { id, ...input, shortcutName: "New" });
    assert.equal(state.settings.customActions[1].shortcutId, "b");
    assert.match(c.getPreferencesSnapshot().actionDefs.at(-1).desc, /Not found/);
    c.syncShortcutNames([...scan, { id: "b", name: "First" }]);
    assert.doesNotMatch(c.getPreferencesSnapshot().actionDefs.at(-1).desc, /Not found/);
});

test("A3: an unbound action stays off until explicitly bound and enabled", () => {
    const item = { id: "custom:1", type: "shortcut", name: "Note", shortcutName: "Notes", output: "copy" };
    const { controller: c, state } = makeController({ customActions: [item], actionEnabled: { [item.id]: false }, actionOrder: [item.id] });
    c.enableAllActions();
    c.setActionEnabled(item.id, true);
    c.syncShortcutNames([{ id: "a", name: "Notes" }]);
    assert.equal(state.settings.actionEnabled[item.id], false);
    assert.equal(item.shortcutId, undefined);
    assert.ok(c.saveCustomAction({ ...item, shortcutId: "a" }).ok);
    assert.equal(state.settings.actionEnabled[item.id], false);
    c.setActionEnabled(item.id, true);
    assert.equal(state.settings.actionEnabled[item.id], true);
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

test("preferences: legacy sparkle badge values remain accepted", () => {
    const { controller, state } = makeController({ badgeIcon: "sparkle" });
    controller.setPreference("badgeIcon", "sparkle");
    assert.equal(state.settings.badgeIcon, "sparkle");
});

test("A2: transforms validate the operation and output, preserve ID and layout on edit", () => {
    const { controller: c, saves, state } = makeController();
    const draft = { type: "transform", name: "Clean", operation: "trim", output: "copy" };
    for (const invalid of [{ operation: "toString" }, { operation: ["trim"] }, { output: "ignore" }, { output: null }]) {
        assert.equal(c.saveCustomAction({ ...draft, ...invalid }).ok, false);
    }
    assert.equal(saves(), 0);
    const { id } = c.saveCustomAction({ ...draft, urlTemplate: "unused" });
    assert.equal(id, "custom:1");
    assert.deepEqual(state.settings.customActions, [{ id, ...draft }]);
    assert.equal(state.settings.actionOrder.at(-1), id);
    assert.equal(state.settings.actionEnabled[id], true);
    c.moveAction(id, -1);
    c.setActionPinned(id, true);
    c.setActionEnabled(id, false);
    const edit = { ...draft, id, operation: "lowercase", output: "replace" };
    assert.deepEqual(c.saveCustomAction(edit), { ok: true, id });
    c.saveCustomAction(edit);
    assert.equal(saves(), 5);
    assert.deepEqual(state.settings.customActions, [edit]);
    assert.equal(state.settings.actionEnabled[id], false);
    assert.deepEqual(state.settings.pinnedActionIds, [id]);
    assert.equal(state.settings.actionOrder.at(-2), id);
    assert.equal(c.saveCustomAction({ ...edit, type: "search", urlTemplate: "https://example.org/{text}" }).ok, false);
});

const portable = [
    { type: "search", name: "Docs", urlTemplate },
    { type: "transform", name: "Lower", operation: "lowercase", output: "preview" },
    { type: "transform", name: "Clean", operation: "removeLineBreaks", output: "copy" },
];
const pack = { format: "popmenu-actions", schemaVersion: 1, actions: portable };
const { parseActionPack, serializeActionPack, planActionImport, applyActionImport } = __test;

test("B1: portable round trip strips private fields and rejects oversized exports", () => {
    const local = portable.map((item, i) => ({ ...item, id: `custom:${i+1}`, shortcutId: "local", enabled: true, text: "private" }));
    const raw = serializeActionPack(local);
    assert.deepEqual(parseActionPack(raw).pack, pack);
    assert.doesNotMatch(raw, /private|local|custom:|enabled/);
    assert.throws(() => serializeActionPack([{ ...local[1], name: "a".repeat(41) }]));
    assert.throws(() => serializeActionPack([]));
    assert.throws(() => serializeActionPack(Array(101).fill(local[0])));
    for (const count of [1, 100]) assert.equal(parseActionPack(serializeActionPack(Array(count).fill(local[0]))).pack.actions.length, count);
});

test("B1: reject invalid packs, hostile keys, invalid destinations and unsupported outputs", () => {
    for (const raw of ["not json", "{}", "null", JSON.stringify({ ...pack, settings: {} }),
        JSON.stringify({ ...pack, author: "😀".repeat(101) }), JSON.stringify({ ...pack, schemaVersion: 3 }),
        JSON.stringify({ ...pack, actions: [] }), JSON.stringify({ ...pack, actions: Array(101).fill(portable[1]) }),
        JSON.stringify(pack).replace('"format"', '"__proto__":{},"format"'), " ".repeat(1048576) + JSON.stringify(pack)]) {
        assert.equal(parseActionPack(raw).ok, false);
    }
    const [search, , transform] = portable;
    const shortcut = { type: "shortcut", name: "Local", shortcutName: "Summary", output: "ignore" };
    for (const bad of [null, { ...search, id: "custom:1" }, { ...search, script: "test" }, { ...shortcut, shortcutId: "ID" },
        { ...search, urlTemplate: "https://{text}.example.org/" }, { ...search, urlTemplate: urlTemplate + "{text}" },
        { ...search, urlTemplate: urlTemplate + "x".repeat(4096) }, { ...transform, operation: "constructor" },
        { ...transform, output: "ignore" }, { ...shortcut, output: "off" }, { ...shortcut, shortcutName: "\n" },
        { ...search, type: "__proto__" }, { ...transform, name: "\u0000" }]) {
        const result = parseActionPack(JSON.stringify({ ...pack, actions: [search, bad] }));
        assert.equal(result.ok, false);
        assert.equal(result.index, 1);
    }
    const large = { ...search, urlTemplate: urlTemplate + "文".repeat(3900) };
    assert.throws(() => serializeActionPack(Array(100).fill(large)));
    assert.ok(parseActionPack(JSON.stringify({ ...pack, name: "😀".repeat(100) })).ok);
});

function importFixture() {
    const { state, controller } = makeController();
    for (const item of portable) controller.saveCustomAction(item);
    controller.setActionEnabled("custom:1", false);
    controller.setActionPinned("custom:2", true);
    return state.settings;
}

test("B1: conflict decisions preserve local state, order, pins and IDs", () => {
    const before = importFixture(), original = structuredClone(before);
    const edits = [{ ...portable[0], urlTemplate: "https://docs.example.org/{text}" },
        { ...portable[1], output: "replace" }, { ...portable[2], operation: "trim" }];
    const plan = planActionImport(before, { ...pack, actions: edits });
    assert.deepEqual(plan.rows.map(row => row.mode), ["skip", "skip", "skip"]);
    const result = applyActionImport(before, plan, edits.map(() => ({ mode: "update" })));
    assert.deepEqual(result.counts, { added: 0, updated: 3, skipped: 0 });
    assert.deepEqual(result.settings.customActions, edits.map((a,i) => ({ ...a, id: `custom:${i+1}` })));
    for (const key of ["actionOrder", "pinnedActionIds", "actionEnabled"]) assert.deepEqual(result.settings[key], before[key]);
    assert.deepEqual(before, original);
});

test("B1: shortcut references are local only, including in mixed packs", () => {
    const item = { type: "shortcut", name: "Notes", shortcutName: "Notes", output: "ignore" };
    for (const schemaVersion of [1, 2]) {
        const raw = JSON.stringify({ ...pack, schemaVersion, actions: [portable[0], item] });
        assert.deepEqual(parseActionPack(raw), { ok: false, error: "shortcut", index: 1 });
    }
    assert.throws(() => serializeActionPack([portable[0], { ...item, shortcutId: "local" }]));
    const { controller, state } = makeController();
    controller.saveCustomAction({ ...item, shortcutId: "A" });
    const plan = controller.planActionImport({ ...pack, actions: [{ ...portable[0], name: "Notes" }] });
    assert.equal(plan.rows[0].conflict, "type");
    assert.equal(controller.commitActionImport(plan, [{ mode: "update" }]).ok, false);
    assert.equal(state.settings.customActions[0].shortcutId, "A");
});

test("B1: built-ins, cross-type collisions and duplicate content need explicit decisions", () => {
    const before = importFixture();
    const actions = [{ ...portable[0], name: "Copy" }, { ...portable[0], name: "Clean" }, { ...portable[2], name: "More" }];
    const plan = planActionImport(before, { ...pack, actions });
    assert.deepEqual(plan.rows.map(row => row.conflict), ["reserved", "type", "content"]);
    assert.equal(plan.counts.skipped, 3);
    for (const i of [0, 1]) {
        const decisions = []; decisions[i] = { mode: "update" };
        assert.equal(applyActionImport(before, plan, decisions).ok, false);
    }
    const result = applyActionImport(before, plan, [{ mode: "rename", name: "Site" }, null, { mode: "add" }]);
    assert.equal(result.counts.added, 2);
    assert.deepEqual(result.settings.actionOrder, [...before.actionOrder, "custom:4", "custom:5"]);
    assert.deepEqual(result.settings.customActions.slice(-2).map(a => a.name), ["Site", "More"]);
    assert.equal(applyActionImport(before, plan, [{ mode: "rename", name: "COPY" }]).ok, false);
});

test("B1: decisions account for earlier rows and repeat imports never duplicate", () => {
    const { state: { settings } } = makeController();
    const actions = [...portable, portable[1], { ...portable[0], name: "docs", urlTemplate: "https://other.org/{text}" }];
    const plan = planActionImport(settings, { ...pack, actions });
    assert.deepEqual(plan.counts, { added: 3, updated: 0, skipped: 2 });
    assert.equal(plan.rows[4].conflict, "pack");
    assert.equal(applyActionImport(settings, plan, [null, null, null, null, {mode:"update"}]).ok, false);
    const result = applyActionImport(settings, plan);
    assert.equal(result.settings.actionEnabled["custom:2"], true);
    assert.equal(planActionImport(result.settings, pack).counts.skipped, 3);
    assert.deepEqual(settings.customActions, []);
});

test("B2: mixed pack commits once, no-op and stale plans never write", () => {
    const { controller, state, saves } = makeController();
    const plan = controller.planActionImport(pack);
    assert.equal(saves(), 0);
    assert.equal(controller.commitActionImport(plan).counts.added, 3);
    assert.equal(saves(), 1);
    assert.equal(state.settings.customActions.length, 3);
    assert.equal(state.settings.actionEnabled["custom:2"], true);
    assert.equal(controller.commitActionImport(plan).error, "stale");
    assert.equal(controller.commitActionImport(controller.planActionImport(pack)).counts.skipped, 3);
    assert.equal(saves(), 1);
});

test("B2: failed save leaves settings intact, including pending output", () => {
    for (const failure of [() => false, () => { throw Error("private"); }]) {
        let invalidations = 0;
        const { controller, state } = makeController({}, { persistSettings: failure, invalidateShortcutOutput() { invalidations++; } });
        const before = structuredClone(state.settings);
        assert.equal(controller.commitActionImport(controller.planActionImport(pack)).error, "save");
        assert.deepEqual(state.settings, before);
        assert.equal(invalidations, 0);
    }
});

test("App packs: all four translation examples coexist, round-trip and skip reimport", () => {
    const { readFileSync } = require("node:fs");
    const { controller, state } = makeController();
    for (const [app, operation] of [["bob", "bob.translate"], ["easydict", "easydict.query"]]) {
        for (const variant of ["plain", "clean"]) {
            const raw = readFileSync(`${__dirname}/../examples/actions/${app}-${variant}.popmenu.json`, "utf8");
            const { ok, pack } = parseActionPack(raw);
            assert.ok(ok);
            assert.equal(pack.schemaVersion, 2);
            assert.equal(pack.actions.length, 1);
            const plan = controller.planActionImport(pack);
            assert.equal(plan.counts.added, 1);
            assert.ok(controller.commitActionImport(plan).ok);
            const saved = state.settings.customActions.at(-1);
            assert.equal(saved.operation, operation);
            assert.deepEqual(saved.prepare, variant === "plain" ? [] : ["removeLineBreaks", "normalizeWhitespace", "trim"]);
            assert.deepEqual(parseActionPack(serializeActionPack([saved])).pack, pack);
            assert.equal(controller.planActionImport(pack).counts.skipped, 1);
        }
    }
    assert.equal(state.settings.customActions.length, 4);
});

test("C1: examples conform to pack v1 and reproduce all three Douban destinations", () => {
    const { readFileSync } = require("node:fs");
    const load = name => {
        const result = parseActionPack(readFileSync(`${__dirname}/../examples/actions/${name}.popmenu.json`, "utf8"));
        assert.equal(result.ok, true);
        return result.pack;
    };
    const sites = load("douban");
    assert.deepEqual(sites.actions.map(a => __test.buildSearchURL(a.urlTemplate, "C++")), [
        "https://www.douban.com/search?q=C%2B%2B",
        "https://search.douban.com/movie/subject_search?search_text=C%2B%2B",
        "https://search.douban.com/book/subject_search?search_text=C%2B%2B",
    ]);
    assert.equal(planActionImport(makeController().state.settings, sites).counts.added, 3);
    assert.ok(load("developer-tools").actions.some(item => item.urlTemplate.startsWith("https://github.com/")));
    assert.deepEqual(load("text-tools").actions.map(a => a.operation), ["removeLineBreaks", "urlEncode", "urlDecode"]);
});

test("D2: delete the selected IDs once or not at all", () => {
    const removed = [];
    const { state, controller: c, saves } = makeController(importFixture(), { invalidateShortcutOutput: id => removed.push(id) });
    const original = state.settings, keep = original.customActions[2];
    const before = structuredClone(original);
    for (const ids of [[], ["copy"], ["custom:1", "custom:99"], ["custom:2", "custom:2"]]) {
        assert.equal(c.removeCustomActions(ids).ok, false);
    }
    assert.equal(saves(), 0);
    assert.deepEqual(original, before);
    assert.deepEqual(c.removeCustomActions(["custom:1", "custom:2"]), { ok: true, count: 2 });
    assert.equal(saves(), 1);
    assert.equal(state.settings, original);
    assert.equal(original.customActions[0], keep);
    assert.deepEqual(original.customActions, [keep]);
    assert.deepEqual(original.actionOrder, ["copy", "paste", "cut", "custom:3"]);
    assert.deepEqual(original.actionEnabled, { copy: true, paste: true, cut: true, "custom:3": true });
    assert.deepEqual(original.pinnedActionIds, []);
    assert.deepEqual(removed, ["custom:1", "custom:2"]);
});

test("D2: failed persistence leaves actions and pending outputs intact", () => {
    for (const failure of [() => false, () => { throw Error("not saved"); }]) {
        const { state, controller: c } = makeController(importFixture(), {
            persistSettings: failure, invalidateShortcutOutput() { assert.fail("invalidated before saving"); },
        });
        const before = structuredClone(state.settings);
        assert.equal(c.removeCustomAction("custom:2").error, "save");
        assert.equal(c.removeCustomActions(["custom:1", "custom:2"]).error, "save");
        assert.deepEqual(state.settings, before);
    }
});

const appAction = { type: "app", name: "PDF", operation: "bob.translate", prepare: ["removeLineBreaks", "trim"] };
const appPack = { ...pack, schemaVersion: 2, actions: [appAction] };

test("App packs: allow only fixed destinations and ordered, unique cleanups in v2", () => {
    const mixed = { ...appPack, actions: [...portable, appAction] };
    assert.deepEqual(parseActionPack(JSON.stringify(mixed)).pack, mixed);
    assert.deepEqual(JSON.parse(serializeActionPack(mixed.actions)), mixed);
    assert.equal(parseActionPack(JSON.stringify({ ...mixed, schemaVersion: 1 })).ok, false);
    for (const patch of [{ operation: "constructor" }, { operation: "easydict.query ", prepare: [] },
        { operation: ["bob.translate"] }, { output: "copy" }, { bundleId: "other" }, { script: "ignore" },
        { urlTemplate: "other://" }, { shortcutId: "a" }, { shortcutName: "a" }, { launchDelay: 1 },
        ...[null, {}, "trim", ["trim", "trim"], ["urlEncode"], [["trim"]], ["trim", "removeLineBreaks", "normalizeWhitespace", "trim"]].map(prepare => ({ prepare }))]) {
        const invalid = { ...appAction, ...patch };
        const result = parseActionPack(JSON.stringify({ ...appPack, actions: [portable[0], invalid] }));
        assert.equal(result.ok, false, JSON.stringify(patch));
        assert.equal(result.index, 1);
        assert.equal(makeController().controller.saveCustomAction(invalid).ok, false);
    }
});

test("App packs: plain translations are optional and duplicate aliases are skipped", () => {
    const { controller, state } = makeController();
    for (const [operation, name] of [["bob.translate", "Bob 翻譯"], ["easydict.query", "Easydict Translate"]]) {
        const { pack: plain } = parseActionPack(JSON.stringify({ ...appPack, actions: [{ type: "app", name, operation }] }));
        const plan = controller.planActionImport(plain);
        assert.equal(plan.counts.added, 1);
        assert.equal(controller.commitActionImport(plan).ok, true);
        const saved = state.settings.customActions.at(-1);
        assert.deepEqual(saved.prepare, []);
        assert.equal(state.settings.actionEnabled[saved.id], true);
        assert.equal(controller.planActionImport(plain).counts.skipped, 1);
        const alias = { ...plain, actions: [{ ...plain.actions[0], name: "Alias" }] };
        assert.equal(controller.planActionImport(alias).rows[0].conflict, "content");
    }
});

test("App packs: ordered steps survive round trips and compare by value", () => {
    const { controller, state } = makeController();
    const parsed = parseActionPack(JSON.stringify(appPack));
    assert.ok(parsed.ok);
    const plan = controller.planActionImport(parsed.pack);
    assert.equal(controller.commitActionImport(plan).counts.added, 1);
    const saved = state.settings.customActions[0];
    assert.deepEqual(JSON.parse(serializeActionPack([saved])), appPack);
    const conflict = patch => controller.planActionImport({ ...appPack, actions: [{ ...structuredClone(appAction), ...patch }] }).rows[0].conflict;
    assert.equal(conflict({}), "identical");
    assert.equal(conflict({ name: "Alias" }), "content");
    assert.equal(conflict({ prepare: ["trim", "removeLineBreaks"] }), "name");
    assert.equal(conflict({ operation: "easydict.query" }), "name");
});
