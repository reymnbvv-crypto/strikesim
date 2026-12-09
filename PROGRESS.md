# PROGRESS — StrikeSim 開發進度與跨對話交接檔

## 1. 目前檔案架構
- `AGENTS.md`：專案通用開發與雙 Agent 協作規範（已升級至 Codex 斷網相容新版並完成第 7 節 StrikeSim 專屬設定）。
- `PROGRESS.md`：本專案動態進度、檔案架構與活躍文件導航。
- `PLAN_STRIKESIM.md`：【臨時規劃檔】記錄 2D 熱力耦合 MLS-MPM 物理模擬器完整規格、13 種首版材質、雙層存檔 Schema、深色實驗室 UI 與四階段開發路線。

## 2. 已完成功能
- 完成 StrikeSim 需求收斂與系統架構定案：
  - 確定採 **2D 橫切面連續介質模擬（熱力耦合 MLS-MPM）**，純前端靜態網頁（Vite + React + TypeScript + Web Worker + WebGL2 + Vitest）。
  - 涵蓋公分～數十公尺級尺度、可開關重力、一般毫秒級與**超級微秒模式（`0.1–1 µs` 影格精度，內部奈秒級自適應 CFL）**、固／液／氣相變與含能炸藥（ERA／HE）首版支援。
  - 定案 13 種內建真實 SI 材質庫（支援自訂擴充）、向量幾何物件工坊、雙層自包含 JSON 存檔（單物件＋全局場景）、深色工程／彈道實驗室儀表風 UI 與 4 個開箱預設實驗範本。
- 升級 `AGENTS.md` 至最新雙 Agent × Codex 斷網相容規範，並補齊第 7 節專案設定（含 Codex Setup 指令、離線測試策略與前後端目錄邊界）。
- 建立臨時規劃檔 `PLAN_STRIKESIM.md`。

## 3. 進行中與待辦事項（Next Steps）
1. **Phase 0（角色 A）**：初始化 Vite + React + TS + Vitest 專案骨架與 `package-lock.json`、設定僅限 `main` 觸發之 GitHub Pages 部署 workflow、定義並鎖定 `src/shared/**` 共用契約與資料定義、建立 `HANDOFF.md`（`TODO`）並派發物理引擎任務給角色 B。
2. **Phase 1（角色 B）**：依 `HANDOFF.md` 與零新增依賴原則，於獨立分支實作 `src/engine/**` 熱力耦合 2D MLS-MPM 物理核心並離線通過 Vitest 真實物理測試。
3. **Phase 2（角色 A）**：審查並自動合併物理核心分支，接著完成 Web Worker 串接、WebGL2 五視圖粒子渲染器、深色實驗室試驗場 UI、向量幾何物件工坊、瞄準預測與雙層存檔系統。
4. **Phase 3（角色 A）**：4 個預設場景端對端實測與參數調校、清理臨時規劃檔並推送部署。

## 4. 活躍文件導航
- `HANDOFF.md`：尚未建立（將於 Phase 0 鎖定共用契約並預裝依賴後建立，狀態設為 `TODO`）。
- 執行中臨時規劃檔：[PLAN_STRIKESIM.md](PLAN_STRIKESIM.md)
