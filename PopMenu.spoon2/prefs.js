// Preferences Window HTML generator for PopMenu (Hammerspoon 2 UIWebView)

function buildPreferencesHTML(initialPayload) {
    const safeJSON = JSON.stringify(initialPayload).replace(/<\/script>/gi, "<\\/script>");
    const rawFontSize = Math.round(Number(initialPayload && initialPayload.settings && initialPayload.settings.uiFontSize));
    const initialFontSize = Number.isFinite(rawFontSize) ? Math.min(18, Math.max(12, rawFontSize)) : 14;
    return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PopMenu 偏好設定</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --card: #ffffff;
    --card-hover: #f0f0f5;
    --border: rgba(0, 0, 0, 0.09);
    --text: #1d1d1f;
    --muted: #6e6e73;
    --accent: #007aff;
    --accent-soft: rgba(0, 122, 255, 0.14);
    --switch-off: #d1d1d6;
    --switch-on: #34c759;
    --input-bg: #ffffff;
    --seg-bg: rgba(0, 0, 0, 0.06);
    --seg-active: #ffffff;
    --danger: #ff3b30;
    --ui-font-size: ${initialFontSize}px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e20;
      --card: #28282b;
      --card-hover: #323236;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f5f5f7;
      --muted: #98989d;
      --accent: #0a84ff;
      --accent-soft: rgba(10, 132, 255, 0.22);
      --switch-off: #48484a;
      --switch-on: #30d158;
      --input-bg: #1c1c1e;
      --seg-bg: rgba(255, 255, 255, 0.08);
      --seg-active: #3a3a3e;
      --danger: #ff453a;
    }
  }
  * { box-sizing: border-box; -webkit-user-select: none; user-select: none; }
  html, body {
    margin: 0; padding: 0; height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", sans-serif;
    font-size: var(--ui-font-size); color: var(--text); background: var(--bg);
    overflow: hidden;
  }
  .app { display: flex; flex-direction: column; height: 100%; }

  /* Header & Tabs */
  .header {
    padding: 12px 16px 10px;
    border-bottom: 1px solid var(--border);
    display: flex; flex-direction: column; gap: 10px;
    background: var(--bg);
  }
  .tabs {
    display: grid; grid-template-columns: 1fr 1fr;
    background: var(--seg-bg); border-radius: 8px; padding: 2px;
  }
  .tab-btn {
    border: none; background: transparent; color: var(--muted);
    font-size: var(--ui-font-size); font-weight: 500; padding: 6px 12px; border-radius: 6px;
    cursor: pointer; transition: all 0.15s ease;
  }
  .tab-btn.active {
    background: var(--seg-active); color: var(--text);
    box-shadow: 0 1px 3px rgba(0,0,0,0.16);
  }
  .search-wrap { position: relative; }
  .search-input {
    width: 100%; padding: 7px 10px 7px 30px;
    border-radius: 8px; border: 1px solid var(--border);
    background: var(--input-bg); color: var(--text);
    font-size: var(--ui-font-size); outline: none;
    -webkit-user-select: text; user-select: text;
  }
  .search-input:focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
  .search-icon {
    position: absolute; left: 9px; top: 50%; transform: translateY(-50%);
    color: var(--muted); font-size: var(--ui-font-size); pointer-events: none;
  }

  /* Scrollable Body */
  .content { flex: 1; overflow-y: auto; padding: 12px 16px 16px; }
  .pane { display: none; }
  .pane.active { display: block; }

  /* Action List */
  .action-list {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 10px; overflow: hidden;
  }
  .action-row {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 12px; border-bottom: 1px solid var(--border);
    transition: background 0.12s ease;
  }
  .action-row:last-child { border-bottom: none; }
  .action-row:hover { background: var(--card-hover); }
  .action-row.disabled-row .action-title { color: var(--muted); }
  .action-info { flex: 1; min-width: 0; }
  .action-title-line { display: flex; align-items: center; gap: 6px; }
  .action-title { font-weight: 500; font-size: var(--ui-font-size); }
  .badge-tag {
    font-size: calc(var(--ui-font-size) * 0.77); padding: 1px 5px; border-radius: 4px;
    background: var(--seg-bg); color: var(--muted); font-weight: 500;
  }
  .action-desc { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .order-btns { display: flex; gap: 3px; }
  .icon-btn {
    min-width: 1.9em; height: 1.8em; border-radius: 5px; border: 1px solid var(--border);
    background: transparent; color: var(--muted); cursor: pointer;
    display: flex; align-items: center; justify-content: center; font-size: calc(var(--ui-font-size) * 0.85);
  }
  .icon-btn:hover:not(:disabled) { background: var(--seg-bg); color: var(--text); }
  .icon-btn:disabled { opacity: 0.25; cursor: default; }

  /* Toggle Switch */
  .switch { position: relative; width: 36px; height: 21px; flex-shrink: 0; }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute; inset: 0; border-radius: 21px;
    background: var(--switch-off); cursor: pointer; transition: background 0.18s ease;
  }
  .slider:before {
    content: ""; position: absolute; width: 17px; height: 17px;
    left: 2px; top: 2px; border-radius: 50%; background: #ffffff;
    box-shadow: 0 1px 2px rgba(0,0,0,0.28); transition: transform 0.18s ease;
  }
  .switch input:checked + .slider { background: var(--switch-on); }
  .switch input:checked + .slider:before { transform: translateX(15px); }

  /* General Settings Cards */
  .section-title {
    font-size: calc(var(--ui-font-size) * 0.85); font-weight: 600; color: var(--muted);
    text-transform: uppercase; letter-spacing: 0.04em;
    margin: 14px 4px 6px;
  }
  .section-title:first-child { margin-top: 2px; }
  .card {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 10px; overflow: hidden;
  }
  .setting-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--border);
  }
  .setting-row:last-child { border-bottom: none; }
  .setting-label { font-weight: 500; }
  .setting-sub { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); margin-top: 2px; }

  /* Swatches & Pill Choices */
  .choice-group { display: flex; gap: 6px; flex-wrap: wrap; }
  .choice-pill {
    border: 1px solid var(--border); background: transparent; color: var(--text);
    padding: 5px 10px; border-radius: 7px; font-size: calc(var(--ui-font-size) * 0.92); cursor: pointer;
    display: flex; align-items: center; gap: 6px; transition: all 0.15s ease;
  }
  .choice-pill.active {
    border-color: var(--accent); background: var(--accent-soft); color: var(--accent); font-weight: 600;
  }
  .swatch { width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,0.85); box-shadow: 0 0 0 1px rgba(0,0,0,0.25); }
  .swatch-blue { background: linear-gradient(135deg, #2b95ff, #0066e6); }
  .swatch-amber { background: linear-gradient(135deg, #ffaa2b, #e86f00); }
  .swatch-noir { background: #18181c; }

  .range-wrap { display: flex; align-items: center; gap: 8px; }
  .range-wrap input[type="range"] { width: 110px; accent-color: var(--accent); }
  .range-val { min-width: 3.6em; text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); font-size: calc(var(--ui-font-size) * 0.92); }

  .text-input {
    padding: 5px 8px; border-radius: 6px; border: 1px solid var(--border);
    background: var(--input-bg); color: var(--text); font-size: calc(var(--ui-font-size) * 0.92); outline: none;
    -webkit-user-select: text; user-select: text;
  }
  .text-input:focus { border-color: var(--accent); }

  .excluded-list { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px; }
  .chip {
    display: inline-flex; align-items: center; gap: 5px;
    background: var(--seg-bg); padding: 3px 8px; border-radius: 6px; font-size: calc(var(--ui-font-size) * 0.85);
  }
  .chip button {
    border: none; background: transparent; color: var(--muted);
    cursor: pointer; padding: 0; font-size: var(--ui-font-size); line-height: 1;
  }
  .chip button:hover { color: var(--danger); }

  /* Footer */
  .footer {
    padding: 10px 16px; border-top: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between;
    background: var(--bg);
  }
  .footer-status { font-size: calc(var(--ui-font-size) * 0.85); color: var(--muted); }
  .footer-btns { display: flex; gap: 8px; }
  .btn {
    border: 1px solid var(--border); background: var(--card); color: var(--text);
    padding: 5px 11px; border-radius: 7px; font-size: calc(var(--ui-font-size) * 0.92); font-weight: 500; cursor: pointer;
  }
  .btn:hover { background: var(--card-hover); }
  .btn:disabled { opacity: 0.55; cursor: wait; }
  .btn-primary { background: var(--accent); border-color: transparent; color: #fff; }
  .btn-primary:hover { filter: brightness(1.08); background: var(--accent); }
  .btn-danger { background: var(--danger); border-color: transparent; color: #fff; }
  .btn-danger:hover { filter: brightness(1.08); background: var(--danger); }
  .empty { text-align: center; padding: 28px 12px; color: var(--muted); }
</style>
</head>
<body>
<div class="app">
  <div class="header">
    <div class="tabs">
      <button class="tab-btn active" data-tab="actions">動作開關與排序</button>
      <button class="tab-btn" data-tab="general">外觀與一般設定</button>
    </div>
    <div class="search-wrap" id="searchWrap">
      <span class="search-icon">🔍</span>
      <input class="search-input" id="searchInput" type="search" placeholder="搜尋動作名稱或說明…" />
    </div>
  </div>

  <div class="content">
    <!-- Tab 1: Actions -->
    <div class="pane active" id="pane-actions">
      <div class="action-list" id="actionList"></div>
    </div>

    <!-- Tab 2: General -->
    <div class="pane" id="pane-general">
      <div class="section-title">視窗外觀</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">介面文字大小</div>
            <div class="setting-sub">調整偏好設定視窗字體大小（12–18 px）；劃詞原生選單跟隨系統設定</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optUiFontSize" min="12" max="18" step="1" />
            <span class="range-val" id="optUiFontSizeVal"></span>
          </div>
        </div>
      </div>

      <div class="section-title">浮動按鈕外觀</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">按鈕配色</div>
            <div class="setting-sub">雙層對比外框，白底／深色文字上方都清楚</div>
          </div>
          <div class="choice-group" id="themeChoices">
            <button class="choice-pill" data-theme="blue"><span class="swatch swatch-blue"></span>活力藍</button>
            <button class="choice-pill" data-theme="amber"><span class="swatch swatch-amber"></span>琥珀金</button>
            <button class="choice-pill" data-theme="noir"><span class="swatch swatch-noir"></span>墨黑框</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">按鈕圖示</div>
            <div class="setting-sub">取代原本不易辨識的省略號</div>
          </div>
          <div class="choice-group" id="iconChoices">
            <button class="choice-pill" data-icon="menu">≡ 選單</button>
            <button class="choice-pill" data-icon="sparkle">✦ 星芒</button>
            <button class="choice-pill" data-icon="bolt">⚡ 閃電</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">在選單列顯示圖示</div>
            <div class="setting-sub">關閉後仍可從劃詞選單最底部的「偏好設定…」回來開啟</div>
          </div>
          <label class="switch"><input type="checkbox" id="optShowMenuBarIcon" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">即時預覽浮動按鈕</div>
            <div class="setting-sub">在游標旁短暫顯示目前樣式</div>
          </div>
          <button class="btn btn-primary" id="previewBadgeBtn">預覽按鈕</button>
        </div>
      </div>

      <div class="section-title">觸發與行為</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">啟用劃詞自動浮動按鈕</div>
            <div class="setting-sub">關閉時仍可用快捷鍵 ⌥⇧P 開啟選單</div>
          </div>
          <label class="switch"><input type="checkbox" id="optEnabled" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">剪貼簿備援讀取</div>
            <div class="setting-sub">適用未提供輔助選字資訊的瀏覽器／Electron App（讀取後自動還原剪貼簿）</div>
          </div>
          <label class="switch"><input type="checkbox" id="optFallback" /><span class="slider"></span></label>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">懸停展開延遲</div>
            <div class="setting-sub">游標停在按鈕上多久後展開原生選單</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optHoverDelay" min="0.02" max="0.30" step="0.01" />
            <span class="range-val" id="optHoverDelayVal"></span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">自動隱藏時間</div>
            <div class="setting-sub">未移到按鈕上時幾秒後自動收起</div>
          </div>
          <div class="range-wrap">
            <input type="range" id="optAutoHide" min="2.0" max="10.0" step="0.5" />
            <span class="range-val" id="optAutoHideVal"></span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">簡繁轉換引擎</div>
            <div class="setting-sub" id="zhEngineStatus">自動模式下優先使用 OpenCC，未安裝時改用 macOS 原生</div>
          </div>
          <div class="choice-group" id="zhEngineChoices">
            <button class="choice-pill" data-engine="auto">自動</button>
            <button class="choice-pill" data-engine="opencc">OpenCC</button>
            <button class="choice-pill" data-engine="macos">macOS 原生</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Pot 翻譯本機埠號</div>
            <div class="setting-sub">預設為 60828（對應 Pot 外部呼叫服務）</div>
          </div>
          <input class="text-input" id="optPotPort" type="number" style="width: 84px;" />
        </div>
      </div>

      <div class="section-title">macOS 捷徑（自動掃描）</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">支援輸入的捷徑</div>
            <div class="setting-sub" id="shortcutsStatus">僅列出可接收輸入的捷徑，勾選後收進「macOS 捷徑」子選單；有回傳文字時會自動複製並提示</div>
          </div>
          <button class="btn" id="rescanShortcutsBtn">重新掃描</button>
        </div>
        <div id="shortcutsList"></div>
      </div>

      <div class="section-title">排除 App（不自動彈出按鈕）</div>
      <div class="card">
        <div class="excluded-list" id="excludedList"></div>
        <div class="setting-row" style="border-top: 1px solid var(--border);">
          <input class="text-input" id="newExcludedInput" type="text" placeholder="輸入 Bundle ID，例如 com.apple.Terminal" style="flex:1;" />
          <button class="btn" id="addExcludedBtn">加入</button>
        </div>
      </div>

      <div class="section-title">設定備份</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">匯出／匯入設定檔</div>
            <div class="setting-sub">儲存為 JSON 檔案，或從本機設定檔還原（會保留相容合併）</div>
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button class="btn" id="exportSettingsBtn">匯出檔案…</button>
            <button class="btn" id="importSettingsBtn">匯入檔案…</button>
          </div>
        </div>
      </div>

      <div class="section-title">更新</div>
      <div class="card">
        <div class="setting-row">
          <div>
            <div class="setting-label">檢查更新方式</div>
            <div class="setting-sub">自動模式每日最多靜默檢查一次，有新版僅通知、不自動覆蓋檔案</div>
          </div>
          <div class="choice-group" id="updateModeChoices">
            <button class="choice-pill" data-mode="manual">手動檢查</button>
            <button class="choice-pill" data-mode="auto">自動檢查</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">立即檢查更新</div>
            <div class="setting-sub" id="currentVersionLabel">檢查 GitHub 是否有最新版本</div>
          </div>
          <button class="btn" id="checkUpdateBtn">檢查更新…</button>
        </div>
      </div>
    </div>
  </div>

  <div class="footer">
    <div class="footer-status" id="footerStatus">設定會自動儲存</div>
    <div class="footer-btns">
      <button class="btn" id="enableAllBtn">全部開啟</button>
      <button class="btn" id="resetBtn">重設預設</button>
    </div>
  </div>
</div>

<script>
  const INITIAL = ${safeJSON};
  let defsById = {};
  INITIAL.actionDefs.forEach(d => { defsById[d.id] = d; });
  let settings = INITIAL.settings;
  let searchQuery = "";
  let scannedShortcuts = null;
  let shortcutsError = "";
  let shortcutsLoading = false;

  async function send(type, payload) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.popmenu) {
        const reply = await window.webkit.messageHandlers.popmenu.postMessage({ type, payload });
        if (reply && reply.settings) {
          settings = reply.settings;
        }
        return reply;
      }
    } catch (e) {
      console.error(e);
    }
    return null;
  }

  function flashStatus(msg) {
    const el = document.getElementById("footerStatus");
    el.textContent = msg;
    clearTimeout(window.__statusTimer);
    window.__statusTimer = setTimeout(() => updateFooterCount(), 1800);
  }

  function updateFooterCount() {
    const total = settings.actionOrder.length;
    const active = settings.actionOrder.filter(id => settings.actionEnabled[id] !== false).length;
    document.getElementById("footerStatus").textContent = \`已啟用 \${active} / \${total} 項動作（即時儲存）\`;
  }

  function renderActions() {
    const list = document.getElementById("actionList");
    const q = searchQuery.trim().toLowerCase();
    const order = settings.actionOrder.filter(id => defsById[id]);
    const filtered = order.filter(id => {
      if (!q) return true;
      const d = defsById[id];
      return (
        d.label.toLowerCase().includes(q) ||
        (d.desc && d.desc.toLowerCase().includes(q)) ||
        d.id.toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      list.innerHTML = '<div class="empty">找不到符合的動作</div>';
      updateFooterCount();
      return;
    }

    list.innerHTML = "";
    filtered.forEach((id) => {
      const d = defsById[id];
      const idxInOrder = order.indexOf(id);
      const isOn = settings.actionEnabled[id] !== false;

      const row = document.createElement("div");
      row.className = "action-row" + (isOn ? "" : " disabled-row");

      const tagHTML = d.smart
        ? '<span class="badge-tag">情境自動</span>'
        : (d.shortcut ? \`<span class="badge-tag">\${d.shortcut}</span>\` : "");

      row.innerHTML = \`
        <div class="order-btns">
          <button class="icon-btn move-up" title="上移" \${idxInOrder === 0 || q ? "disabled" : ""}>↑</button>
          <button class="icon-btn move-down" title="下移" \${idxInOrder === order.length - 1 || q ? "disabled" : ""}>↓</button>
        </div>
        <div class="action-info">
          <div class="action-title-line">
            <span class="action-title">\${d.label}</span>
            \${tagHTML}
          </div>
          <div class="action-desc">\${d.desc || ""}</div>
        </div>
        <label class="switch">
          <input type="checkbox" \${isOn ? "checked" : ""} />
          <span class="slider"></span>
        </label>
      \`;

      const checkbox = row.querySelector('input[type="checkbox"]');
      checkbox.addEventListener("change", async () => {
        await send("toggleAction", { id, enabled: checkbox.checked });
        renderActions();
        flashStatus((checkbox.checked ? "已開啟：" : "已停用：") + d.label);
      });

      row.querySelector(".move-up").addEventListener("click", async () => {
        await send("moveAction", { id, delta: -1 });
        renderActions();
      });
      row.querySelector(".move-down").addEventListener("click", async () => {
        await send("moveAction", { id, delta: 1 });
        renderActions();
      });

      list.appendChild(row);
    });
    updateFooterCount();
  }

  function applyUiFontSize(value) {
    const raw = Math.round(Number(value));
    const size = Number.isFinite(raw) ? Math.min(18, Math.max(12, raw)) : 14;
    document.documentElement.style.setProperty("--ui-font-size", size + "px");
    const slider = document.getElementById("optUiFontSize");
    const valEl = document.getElementById("optUiFontSizeVal");
    if (slider) slider.value = String(size);
    if (valEl) valEl.textContent = size + " px";
    return size;
  }

  function renderGeneral() {
    applyUiFontSize(settings.uiFontSize);
    document.querySelectorAll("#themeChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.theme === settings.badgeTheme);
    });
    document.querySelectorAll("#iconChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.icon === settings.badgeIcon);
    });
    const zhEngine = settings.zhConverterEngine || "auto";
    document.querySelectorAll("#zhEngineChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.engine === zhEngine);
    });
    const zhStatus = document.getElementById("zhEngineStatus");
    if (zhStatus) {
      zhStatus.textContent = INITIAL.openccPath
        ? "已偵測到 OpenCC：" + INITIAL.openccPath
        : "未偵測到 OpenCC（自動模式將使用 macOS 原生）";
    }

    const updateMode = settings.updateCheckMode === "auto" ? "auto" : "manual";
    document.querySelectorAll("#updateModeChoices .choice-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.mode === updateMode);
    });
    const versionEl = document.getElementById("currentVersionLabel");
    if (versionEl && INITIAL.currentVersion) {
      versionEl.textContent = "目前版本 v" + INITIAL.currentVersion;
    }

    document.getElementById("optEnabled").checked = !!settings.enabled;
    document.getElementById("optFallback").checked = !!settings.useClipboardFallback;
    document.getElementById("optShowMenuBarIcon").checked = settings.showMenuBarIcon !== false;

    const hd = Number(settings.hoverOpenDelay || 0.07);
    document.getElementById("optHoverDelay").value = hd.toFixed(2);
    document.getElementById("optHoverDelayVal").textContent = Math.round(hd * 1000) + " ms";

    const ah = Number(settings.badgeAutoHideSeconds || 4.5);
    document.getElementById("optAutoHide").value = ah.toFixed(1);
    document.getElementById("optAutoHideVal").textContent = ah.toFixed(1) + " 秒";

    document.getElementById("optPotPort").value = settings.potPort || 60828;

    const exWrap = document.getElementById("excludedList");
    exWrap.innerHTML = "";
    (settings.excludedApps || []).forEach(bid => {
      const chip = document.createElement("span");
      chip.className = "chip";
      const locked = bid === "net.tenshu.Hammerspoon-2";
      chip.innerHTML = locked
        ? \`<span>\${bid}</span>\`
        : \`<span>\${bid}</span><button title="移除">×</button>\`;
      if (!locked) {
        chip.querySelector("button").addEventListener("click", async () => {
          const next = settings.excludedApps.filter(x => x !== bid);
          await send("updateSetting", { key: "excludedApps", value: next });
          renderGeneral();
        });
      }
      exWrap.appendChild(chip);
    });
  }

  function renderShortcuts() {
    const listEl = document.getElementById("shortcutsList");
    const statusEl = document.getElementById("shortcutsStatus");
    const rescanBtn = document.getElementById("rescanShortcutsBtn");
    if (!listEl || !statusEl || !rescanBtn) return;

    rescanBtn.disabled = shortcutsLoading;
    const enabledList = Array.isArray(settings.enabledShortcuts) ? settings.enabledShortcuts : [];
    const enabledIds = new Set(enabledList.map(item => item.id));

    if (shortcutsLoading) {
      statusEl.textContent = "正在掃描本機支援輸入的捷徑…";
      listEl.innerHTML = "";
      return;
    }

    if (shortcutsError) {
      statusEl.textContent = shortcutsError;
      listEl.innerHTML = "";
      return;
    }

    if (scannedShortcuts === null) {
      statusEl.textContent = "僅列出可接收輸入的捷徑，勾選後收進「macOS 捷徑」子選單；有回傳文字時會自動複製並提示";
      listEl.innerHTML = "";
      return;
    }

    if (scannedShortcuts.length === 0) {
      statusEl.textContent = "找不到可接收輸入的捷徑（可點「重新掃描」再試一次）";
      listEl.innerHTML = "";
      return;
    }

    const activeCount = scannedShortcuts.filter(sc => enabledIds.has(sc.id)).length;
    statusEl.textContent = \`已找到 \${scannedShortcuts.length} 個支援輸入的捷徑，已啟用 \${activeCount} 個（有回傳文字時自動複製並提示）\`;

    listEl.innerHTML = "";
    scannedShortcuts.forEach((sc) => {
      const row = document.createElement("div");
      row.className = "setting-row";

      const left = document.createElement("div");
      const title = document.createElement("div");
      title.className = "setting-label";
      title.textContent = sc.name;
      left.appendChild(title);

      const label = document.createElement("label");
      label.className = "switch";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = enabledIds.has(sc.id);
      const slider = document.createElement("span");
      slider.className = "slider";
      label.appendChild(checkbox);
      label.appendChild(slider);

      checkbox.addEventListener("change", async () => {
        await send("toggleShortcut", { id: sc.id, name: sc.name, enabled: checkbox.checked });
        renderShortcuts();
        flashStatus((checkbox.checked ? "已啟用捷徑：" : "已停用捷徑：") + sc.name);
      });

      row.appendChild(left);
      row.appendChild(label);
      listEl.appendChild(row);
    });
  }

  async function scanShortcuts() {
    if (shortcutsLoading) return;
    shortcutsLoading = true;
    shortcutsError = "";
    renderShortcuts();
    const reply = await send("scanShortcuts", {});
    shortcutsLoading = false;
    if (reply && reply.ok && Array.isArray(reply.shortcuts)) {
      scannedShortcuts = reply.shortcuts;
      shortcutsError = "";
    } else {
      scannedShortcuts = null;
      shortcutsError = (reply && reply.error) || "無法掃描捷徑，請稍後再試";
    }
    renderShortcuts();
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));
      document.getElementById("pane-" + tab).classList.add("active");
      document.getElementById("searchWrap").style.display = tab === "actions" ? "block" : "none";
      document.getElementById("enableAllBtn").style.display = tab === "actions" ? "inline-block" : "none";
      if (tab === "general" && scannedShortcuts === null && !shortcutsLoading) {
        scanShortcuts();
      }
    });
  });

  document.getElementById("rescanShortcutsBtn").addEventListener("click", () => {
    scanShortcuts();
  });

  document.getElementById("searchInput").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderActions();
  });

  // Theme & Icon buttons
  document.querySelectorAll("#themeChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "badgeTheme", value: btn.dataset.theme });
      renderGeneral();
      flashStatus("已切換按鈕配色");
    });
  });
  document.querySelectorAll("#iconChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "badgeIcon", value: btn.dataset.icon });
      renderGeneral();
      flashStatus("已切換按鈕圖示");
    });
  });
  document.querySelectorAll("#zhEngineChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "zhConverterEngine", value: btn.dataset.engine });
      renderGeneral();
      const labels = { auto: "自動", opencc: "OpenCC", macos: "macOS 原生" };
      flashStatus("已切換簡繁轉換引擎：" + (labels[btn.dataset.engine] || btn.dataset.engine));
    });
  });
  document.getElementById("previewBadgeBtn").addEventListener("click", () => {
    send("previewBadge", {});
  });
  document.querySelectorAll("#updateModeChoices .choice-pill").forEach(btn => {
    btn.addEventListener("click", async () => {
      await send("updateSetting", { key: "updateCheckMode", value: btn.dataset.mode });
      renderGeneral();
      flashStatus(btn.dataset.mode === "auto" ? "已切換為自動檢查更新（僅通知）" : "已切換為手動檢查更新");
    });
  });
  document.getElementById("checkUpdateBtn").addEventListener("click", () => {
    send("checkUpdateNow", {});
    flashStatus("已開始檢查更新…");
  });

  // General toggles & sliders
  document.getElementById("optEnabled").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "enabled", value: e.target.checked });
    flashStatus(e.target.checked ? "已啟用自動浮動按鈕" : "已暫停自動浮動按鈕");
  });
  document.getElementById("optFallback").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "useClipboardFallback", value: e.target.checked });
    flashStatus("已更新剪貼簿備援設定");
  });
  document.getElementById("optShowMenuBarIcon").addEventListener("change", async (e) => {
    await send("updateSetting", { key: "showMenuBarIcon", value: e.target.checked });
    flashStatus(e.target.checked ? "已顯示選單列圖示" : "已隱藏選單列圖示");
  });
  document.getElementById("optUiFontSize").addEventListener("input", async (e) => {
    const v = applyUiFontSize(e.target.value);
    await send("updateSetting", { key: "uiFontSize", value: v });
  });
  document.getElementById("optHoverDelay").addEventListener("input", async (e) => {
    const v = parseFloat(e.target.value);
    document.getElementById("optHoverDelayVal").textContent = Math.round(v * 1000) + " ms";
    await send("updateSetting", { key: "hoverOpenDelay", value: v });
  });
  document.getElementById("optAutoHide").addEventListener("input", async (e) => {
    const v = parseFloat(e.target.value);
    document.getElementById("optAutoHideVal").textContent = v.toFixed(1) + " 秒";
    await send("updateSetting", { key: "badgeAutoHideSeconds", value: v });
  });
  document.getElementById("optPotPort").addEventListener("change", async (e) => {
    const v = parseInt(e.target.value, 10);
    if (v > 0 && v < 65536) {
      await send("updateSetting", { key: "potPort", value: v });
      flashStatus("已更新 Pot 埠號：" + v);
    }
  });
  document.getElementById("addExcludedBtn").addEventListener("click", async () => {
    const input = document.getElementById("newExcludedInput");
    const bid = input.value.trim();
    if (!bid) return;
    const list = Array.from(new Set([...(settings.excludedApps || []), bid]));
    await send("updateSetting", { key: "excludedApps", value: list });
    input.value = "";
    renderGeneral();
    flashStatus("已加入排除清單");
  });

  // Backup & Restore
  const exportBtn = document.getElementById("exportSettingsBtn");
  const importBtn = document.getElementById("importSettingsBtn");
  function setBackupBusy(busy) {
    exportBtn.disabled = busy;
    importBtn.disabled = busy;
  }
  exportBtn.addEventListener("click", async () => {
    setBackupBusy(true);
    document.getElementById("footerStatus").textContent = "正在開啟儲存對話框…";
    try {
      const reply = await send("exportSettings", {});
      if (reply && reply.canceled) {
        updateFooterCount();
      } else if (reply && reply.ok) {
        flashStatus("已匯出：" + (reply.fileName || "設定檔"));
      } else {
        flashStatus((reply && reply.error) || "匯出失敗");
      }
    } finally {
      setBackupBusy(false);
    }
  });
  importBtn.addEventListener("click", async () => {
    setBackupBusy(true);
    document.getElementById("footerStatus").textContent = "正在開啟選檔對話框…";
    try {
      const reply = await send("importSettings", {});
      if (reply && reply.canceled) {
        updateFooterCount();
      } else if (reply && reply.ok) {
        renderActions();
        renderGeneral();
        flashStatus("已匯入：" + (reply.fileName || "設定檔"));
      } else {
        flashStatus((reply && reply.error) || "匯入失敗");
      }
    } finally {
      setBackupBusy(false);
    }
  });

  // Footer actions
  document.getElementById("enableAllBtn").addEventListener("click", async () => {
    await send("enableAll", {});
    renderActions();
    flashStatus("已開啟全部動作");
  });
  const resetBtn = document.getElementById("resetBtn");
  let resetArmed = false;
  let resetArmTimer = null;
  function disarmResetBtn() {
    resetArmed = false;
    clearTimeout(resetArmTimer);
    resetBtn.textContent = "重設預設";
    resetBtn.classList.remove("btn-danger");
  }
  resetBtn.addEventListener("click", async () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = "確定重設？";
      resetBtn.classList.add("btn-danger");
      flashStatus("再點一次「確定重設？」才會還原預設值");
      resetArmTimer = setTimeout(disarmResetBtn, 4000);
      return;
    }
    disarmResetBtn();
    await send("resetDefaults", {});
    renderActions();
    renderGeneral();
    flashStatus("已重設為預設設定");
  });

  renderActions();
  renderGeneral();
  renderShortcuts();
</script>
</body>
</html>`;
}

module.exports = { buildPreferencesHTML };
