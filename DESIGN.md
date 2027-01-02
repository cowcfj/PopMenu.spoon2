---
name: PopMenu
description: Native macOS preferences and floating badge previews for PopMenu on Hammerspoon 2.
omitted:
  - section: spacing
    reason: Row spacing adapts to density and available height in macOS points.
  - section: rounded
    reason: Native corner radii use macOS points and depend on the control and segment position.
colors:
  primary: "{colors.light.accent}"
  light:
    accent: "#0863CC"
    neutral: "#E4EAF2"
    ink: "#20324A"
    canvas: "#F5F5F7"
    sidebar: "#ECECEF"
    group: "#FFFFFF"
    row: "#FAFAFB"
    divider: "#D8D8DE"
    muted: "#667085"
  dark:
    accent: "#126BCD"
    neutral: "#404650"
    ink: "#F1F4FA"
    canvas: "#1C1C1E"
    sidebar: "#2C2C2E"
    group: "#2C2C2E"
    row: "#323236"
    divider: "#52525A"
    muted: "#A8A8B0"
  badge:
    blue: "#0763CB"
    amber: "#F7B649"
    noir: "#262833"
typography:
  label:
    fontFamily: system-ui
  control:
    fontFamily: system-ui
    fontWeight: 500
---

# PopMenu Native Interface

## Overview

PopMenu's preferences should feel like a macOS settings panel. A user scanning a row should be able to tell which choices belong together, which one is selected, and what a click will change. Keep controls in place when the selection changes. Show the result of a badge customization on the actual floating badge.

## Colors

Match the palette to the macOS appearance. The `primary` token defaults to the light accent for tools that expect a single color. In dark mode, use `{colors.dark.accent}` instead.

Use `ink` for labels, `muted` for supporting text, and `accent` for the current sidebar item and selected options. An unselected option uses `neutral` and remains interactive.

The three badge theme swatches keep their own colors in both appearances. Mark the selected swatch with a checkmark rather than replacing its color. Use dark text (`{colors.light.ink}`) on Amber and white on Blue and Noir. Badge Blue is distinct from the preferences accent.

## Typography

Use the macOS system font via `HSFont.system`. The base size defaults to **14 pt** and ranges from **12 to 18 pt**. Use medium-weight control labels one point below the base size, never smaller than 12 pt. All measurements here are native points, not CSS pixels.

Allow for native insets, icons, and the ✓ glyph. Check long English labels and Traditional Chinese glyphs before adjusting widths. Never shrink the type for just one language.

## Layout

- Use one column (`columns: 1`) for both actions and settings. At **600 pt or more** of content width, align icons and labels at the leading edge and status and controls at the trailing edge. Changing languages must not move the controls.
- Subtract the sidebar and divider before testing the width. Below **600 pt**, use `stacked` rows with the label above the controls. Keep every three-way choice intact on every row.
- Start with the screen's **available height** and subtract window chrome and toolbar space. Auto adjusts row spacing to fit, Standard keeps wider spacing, and Compact still separates adjacent rows. When rows overflow, scroll actions and paginate settings.

## Elevation & Depth

Use the sidebar and canvas to separate navigation from content. Group related rows on a shared surface and use spacing and dividers to show boundaries. Keep the title and bottom status visible as the action list scrolls.

## Shapes

A segmented control has one rounded outline. Round only the outer ends. Adjacent segments meet at straight seams with no gap. Three choices have equal widths and exactly two seams.

## Motion & Micro-interaction

- A short Magic Mouse swipe should move the action list **1–3 rows**. A faster swipe can travel farther. The list must not jump again after the gesture ends.
- Dragging the leading handle shows the insertion point. Apply the move on release, or cancel with Esc. The icon travels with its action, not with the row number.
- Update the selection in place. Changing the badge theme or icon immediately previews the real floating badge.

## Voice & Content Strategy

Match the content title to the selected sidebar label. Keep transient messages in the status area, never in place of the title. Label actions with verbs such as **Choose**, **Add**, and **Remove**. Show a count even when a list is empty.

Distinguish the two meanings of **Compact**. Under Interface Density, Compact (`緊湊`) changes row spacing only. Under Actions & Order, switching between Full (`完整`) and Compact (`精簡`) changes the action menu.

## Components

### Segmented controls

The entire colored segment is a click target. Clicking the label, padding, or either side of a seam must trigger exactly one action in the intended segment. Keep native controls available to keyboard and accessibility users.

| Control | Expected behavior | Avoid |
| --- | --- | --- |
| Badge Theme | Show `✓ Blue │ Amber │ Noir` in one group. Move the checkmark with the selection. | A standalone Blue button beside a two-way control. |
| Badge Icon, Interface Density, Chinese Converter | Keep three equal segments on every settings row. | Rounding each segment or shifting the group on selection. |
| Full / Compact, action toggles, paired arrows | Share one outline. Highlight only one option for mutually exclusive choices. | Separate buttons that suggest both states can be active. |
| Only one move is possible | Show only the available arrow. | An empty half that still triggers the previous row's action. |

### Actions & Order

Scroll only within the fixed list area. Hide **Scroll Up** and **Scroll Down** unless PopMenu cannot locate the action rows. In that case, show only available directions and hide the fallback controls again when row detection recovers.

Drag handles and reorder arrows work only within **Pinned Actions** or **Other Actions**. While searching, users can toggle or pin actions but cannot reorder them within a group. Give search its own control, without a spare half-button or an extra outline.

### Excluded Apps

```text
Choose Running App…              [Choose]
Add Bundle ID…                      [Add]
─────────────────────────────────────────
Excluded Apps (2)
com.example.editor               [Remove]
com.example.reader               [Remove]
```

Keep both add actions, the padded divider, and the heading with the current total fixed. Page only the app rows. Removing the last item on the last page returns to a valid page. At zero, keep both actions and the heading visible and show **No apps excluded yet**. Clear the divider and heading when leaving this page.

### Floating Badge

Expose **Badge Theme** and **Badge Icon** directly on this page. The theme choices are Blue (`海洋藍`), Amber (`琥珀金`), and Noir (`曜石黑`). The preview must reflect both the current theme and icon.

### Sidebar

Show these destinations in order, with only the current one highlighted:

1. Actions & Order (`動作與排序`)
2. Interface & Language (`介面與語言`) — font size, interface density, and Chinese converter
3. Floating Badge (`浮動按鈕`)
4. Custom Actions & Search (`自訂動作與搜尋`)
5. Excluded Apps (`排除 App`)
6. Backup & Updates (`備份與更新`)

## Do's and Don'ts

- Do show numeric values as readouts with adjacent − / + controls. Don't make the number itself look like a button.
- Do keep unselected options clickable. Don't leave a live hit area behind an unavailable or hidden action.
- Do preserve alignment across languages and selection changes. Don't split a group to make a long label fit.

## Native Window Lifecycle

For each `layout.key`, create at most two native control trees on demand: one for Actions & Order and one shared by the other five destinations. Keep the window in place when switching. During layout recalculation, discard the old trees only if the key changes.

| Event | State to preserve or reset |
| --- | --- |
| Switch destinations | Start settings on the first page. Clear the previous destination's selection, import preview, and messages. |
| Return to Actions & Order | Restore the search query and scroll position. |
| Import a full settings backup or reset to defaults | Clear the remembered action search and scroll position only after saving succeeds. Cancellation or failure preserves them. |
| Change font size or density | Keep the current destination and page, adjusting the page only if it is no longer valid. |
| Reopen preferences | Start at the top of Actions & Order with an empty search. |
| A stale dialog returns after navigation or closing | Ignore it. It must not write settings, navigate back, or reopen the window. |

## Acceptance Checks

Check **568 pt and 800 pt** of available height, narrow screens, both appearances, English and Traditional Chinese, **12 / 14 / 18 pt**, and all three densities. Verify alignment, truncation, selection stability, and mouse and keyboard operation. Check both sides of every seam and confirm that each click changes the intended setting only once.

Keep the palette and measurements in sync with [prefs.js](PopMenu.spoon2/prefs.js). The [native UI tests](tests/preferences-native.test.js) cover control structure and events. After **Reload Config** in Hammerspoon 2, verify rendering, focus, badge previews, and scrolling on macOS.
