## 變更摘要

- 做了什麼：
- 為什麼需要：

## PR 標題格式

請使用 Conventional Commits（會由 `pr-title.yml` 檢查並連動 `release-please`）：
- `feat:` 新功能　`fix:` 修復　`docs:` 文件　`refactor:` 重構　`chore:` 雜項

## 測試與驗證

- [ ] 已通過 JS 語法檢查（`node --check PopMenu.spoon2/*.js`）
- [ ] 已於 Hammerspoon 2 執行 **Reload Config** 實測
- [ ] 若變更設定欄位，已確認 `mergeSettings()` 與既有 `hs.userdefaults` 相容
- [ ] 若涉及系統權限（輔助使用／事件輸入／自動化），已確認未授權時能安全降級

## 其他備註（選填）

- 截圖、已知限制或相關 Issue：
