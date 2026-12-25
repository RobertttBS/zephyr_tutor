# T04：Ch8–Ch15 圖解頁淺色模式、收合區塊與互動檢查（A4）

## 目標
用 headless Google Chrome（CDP）自動化走查 Ch8–Ch15 全部 23 個圖解頁：
- `codeviz/08-ipc/{msgq-intro,msgq-overview,pi-detail,pi-intro,pi-overview}.html`
- `codeviz/09-heap/{intro,overview,split-merge}.html`
- `codeviz/10-userspace/{intro,overview,stack}.html`
- `codeviz/11-timer/{delta,intro,overview}.html`
- `codeviz/12-pm/{intro,overview}.html`
- `codeviz/13-device/{intro,overview}.html`
- `codeviz/14-smp/{handoff,intro,overview}.html`
- `codeviz/15-debug/{intro,overview}.html`

## 檢查項目（每頁）
1. **載入與錯誤**：0 個 `console.error`、0 個 uncaught `pageerror`、無斷裂資源。
2. **淺色模式**：切換到淺色模式後（檢查 `prefers-color-scheme: light` 或頁面主題切換按鈕），文字可讀、背景為淺色、無明顯 SVG/文字隱形或水平溢出（1100px 桌機與 500px 手機寬）。
3. **收合區塊**：找出頁面所有 `<details>` 或收合按鈕，實際點擊展開與收合，確認狀態切換正常且無 JS 錯誤、無嚴重溢版。
4. **互動操作**：步驟切換（下一步、上一步、點擊進度條／步驟點、鍵盤方向鍵或跳轉首末步），確認步驟計數器更新、SVG 圖與程式碼高亮隨步驟變化、走完所有步驟無錯誤。
5. **截圖佐證**：至少存下代表性截圖（含淺色模式、展開收合區塊、桌機與手機寬）供審查核對，放在 `pm/` 以外的暫存區或 `pm/evidence/`（視大小決定，避免塞爆 git）。

## 驗收條件
- 產出可重跑的自動化檢查腳本（建議放在 `pm/check-codeviz.mjs` 或暫存）。
- 23 頁全部通過，0 個阻擋使用問題、0 個破版或 JS 錯誤。
- 若有問題，在 worktree 修正（遵循 `CLAUDE.md` 與 `AGENTS.md`：改網頁/CSS 時檢查對比度、字級、`prefers-reduced-motion`、不用 `transition: all`），重建相關頁面並重驗。
