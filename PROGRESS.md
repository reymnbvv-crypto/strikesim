# PROGRESS — StrikeSim 開發進度與跨對話交接檔

## 1. 目前檔案架構
- `AGENTS.md`：專案通用開發與雙 Agent 協作規範（已升級至 Codex 斷網相容新版並對齊第 7 節通用材料力學／航太撞擊模擬定位）。
- `PROGRESS.md`：本專案動態進度、檔案架構與活躍文件導航。
- `HANDOFF.md`：跨 Agent 任務交接單（目前狀態：`TODO`，重新派發 Phase 1 通用熱力耦合 MLS-MPM 物理核心給角色 B）。
- `PLAN_STRIKESIM.md`：【臨時規劃檔】記錄 2D 熱力耦合 MLS-MPM 物理模擬器完整規格與四階段開發路線。
- `.github/workflows/deploy.yml`：僅於 `main` 分支觸發之 GitHub Pages 靜態建置與部署工作流程。
- `package.json` / `package-lock.json` / `tsconfig.json` / `vite.config.ts` / `vitest.config.ts`：Vite + React + TS + Vitest 建置與離線測試設定。
- `src/shared/`（角色 A 鎖定契約，角色 B 唯讀）：
  - `types.ts`：SI 單位、材質、向量幾何（含 `tapered_rod`）、接合模式、場景設定、緊湊 `FrameData` 與 `TelemetrySnapshot` 型別。
  - `materials.ts`：第一版 13 種內建真實 SI 工程、航太與地質材質庫與檢核工具。
  - `geometry.ts`：前後端共用向量圖元點內判斷、超橢圓漸縮曲線、`subtract` 挖空、包圍盒與瞄準運算。
  - `engineContract.ts`：`ISimulationEngine`、`recordSimulation` 與 Web Worker 通訊協定。
  - `serialization.ts`：單物件（`.strikesim-obj.json`）與全局場景（`.strikesim-scene.json`）自包含 JSON 序列化與驗證。
  - `presets.ts`：10 組內建工程／航太藍圖與 4 個開箱預設物理場景（60° 複合板、100 km/s Whipple 太空防盾、重力落體緩衝、20 km/s 行星隕石坑熔融）。
  - `__tests__/shared.test.ts`：共用契約、材質、幾何、雙層存檔與 4 預設場景單元測試（7/7 通過）。
- `src/main.tsx`、`src/ui/App.tsx`：Phase 0 主線預覽殼層（確保 `npm run build` 與部署常綠；Phase 2 替換為完整深色實驗室介面）。

## 2. 已完成功能
- 完成需求定案、臨時規劃檔與 Codex 斷網相容雙 Agent 規範升級。
- **Phase 0 基礎架構、鎖定契約與派單完成（已清理首輪卡關分支並重構為純工程材料力學／航太撞擊定位）**：
  - 建立並鎖定 Vite + React + TypeScript + Vitest 專案骨架與 `package-lock.json`，以及僅限 `main` 觸發之 GitHub Pages 自動部署 workflow。
  - 定義並測試通過 `src/shared/**` 全套鎖定契約、13 種工程與航太 SI 材質庫、前後端一致之幾何離散介面、雙層存檔驗證與 4 組預設物理場景。
  - 刪除先前受限於政策卡關之遠端分支 `backend/physics-core`，重整並派發新版 `HANDOFF.md`（狀態 `TODO`）。

## 3. 進行中與待辦事項（Next Steps）
1. **Phase 1（角色 B — 待輸入 `後端開工`）**：於新獨立分支依 `HANDOFF.md` 實作 `src/engine/**` 通用熱力耦合 2D MLS-MPM 物理核心、向量離散化、焓法潛熱相變、脆性／延性損傷、多體接觸與 Vitest 真實物理測試。
2. **Phase 2（角色 A — 待輸入 `審查並合併`）**：審查並自動合併物理核心分支，清理遠端分支與重置 `HANDOFF.md`，接著實作 Web Worker、WebGL2 五視圖粒子渲染器、深色實驗室 UI、向量幾何物件工坊、瞄準軌跡預覽、時間軸與雙層存檔。
3. **Phase 3（角色 A）**：4 個預設場景端對端實戰調校、建置驗證、清理 `PLAN_STRIKESIM.md` 並推送上線。

## 4. 活躍文件導航
- `HANDOFF.md`：狀態 **`TODO`** — [HANDOFF.md](HANDOFF.md)（Phase 1：通用熱力耦合 2D MLS-MPM 物理核心，待角色 B 開工）
- 執行中臨時規劃檔：[PLAN_STRIKESIM.md](PLAN_STRIKESIM.md)
