# PROGRESS — StrikeSim 開發進度與跨對話交接檔

## 1. 目前檔案架構
- `AGENTS.md`：專案通用開發與雙 Agent 協作規範（第 7 節含 StrikeSim 專屬設定與 SI 單位限制）。
- `PROGRESS.md`：本專案動態進度、長期架構決策、檔案架構與活躍文件導航。
- `HANDOFF.md`：跨 Agent 任務交接單（目前狀態：`IDLE`）。
- `.github/workflows/deploy.yml`：僅於 `main` 分支 push 觸發之 GitHub Pages 靜態建置與部署工作流程。
- `package.json` / `package-lock.json` / `tsconfig.json` / `vite.config.ts` / `vitest.config.ts` / `index.html` / `src/main.tsx`：Vite + React + TS + Vitest 建置、離線測試與應用入口（相容子路徑 `base: './'`）。
- `src/shared/`（鎖定共用契約與 SI 材質／實驗資料）：
  - `types.ts`、`materials.ts`（13 種 SI 工程／航太／地質材質與物理驗證）、`geometry.ts`（5 種向量圖元、布林挖空與瞄準／入射角數學）、`engineContract.ts`、`serialization.ts`（`.strikesim-obj.json` 與 `.strikesim-scene.json` 雙層自包含存檔）、`presets.ts`（10 組藍圖＋4 組實戰調校預設實驗）、`__tests__/shared.test.ts`。
- `src/engine/`（純 TypeScript 零外部依賴熱力耦合 2D MLS-MPM 物理核心）：
  - `rasterizer.ts`（向量離散、`zIndex`、`subtract`、`anchorMode` 與 `fused/adhesive/contact` 接合群組）、`eos.ts`（Mie-Grüneisen 固液高壓＋抗拉截斷＋理想膨脹氣體 EOS）、`constitutive.ts`（2D 平面應變共旋偏應力、Johnson-Cook 彈塑性熱軟化與脆性／延性損傷）、`thermal.ts`（焓法固／液／氣潛熱平台、von Neumann-Richtmyer 衝擊人工黏性與輻射散熱）、`solver.ts`（SoA 零配置主迴圈、4 槽成對動量守恆多體滑動摩擦防沾黏接觸、守恆型網格熱傳導與自適應 CFL）、`recorder.ts`、`index.ts`、`__tests__/physics.test.ts`。
- `src/worker/`：`simWorker.ts`、`simClient.ts`（ES Web Worker 零拷貝 `Transferable` 傳輸、可即時中止協作錄製與主執行緒回退）。
- `src/renderer/`：`colorMaps.ts`（五視圖科學配色與高溫黑體發光）、`particleRenderer.ts`（WebGL2 點精靈渲染＋Canvas2D 回退）、`overlayRenderer.ts`（DPI 自適應 SI 比例尺格線、向量藍圖、拖曳速度箭頭與軌跡／入射角 HUD）。
- `src/ui/`：`App.tsx`、`styles/theme.css`、`components/TopBar.tsx`、`arena/*`（試驗場側欄／互動畫布／屬性與自訂網格面板／時間軸與遙測圖表）、`studio/ObjectStudio.tsx`（向量物件工坊）、`modals/MaterialModal.tsx`（SI 材質庫與自訂編輯）、`store/storage.ts`、`store/formatters.ts`。

## 2. 長期架構決策與關鍵技術限制
- **純前端 SI 連續介質模擬**：全程採用真實 SI 單位（`m / kg / s / K / Pa / J`），場地支援 `0.05 m – 50 m`，速度支援 `0 – 150+ km/s`，雙時間模式涵蓋一般毫秒級與超級微秒模式（`0.1 µs/幀`、奈秒級自適應 CFL）。
- **物理核心效能與穩定性設計**：採用 SoA TypedArray 零配置熱迴圈、無 `1/dt` 迴授崩塌之速度上限散度防護、`ParticlePhase` 使用 `as const` 物件常數（相容 `isolatedModules` + `esbuild`），以及 4 槽成對多體接觸避免高速斜向撞擊虛假沾黏。
- **雙層自包含存檔與零後端部署**：單物件（`.strikesim-obj.json`）與全局場景（`.strikesim-scene.json`）皆內嵌自訂材質與藍圖可跨機完全重現；無後端伺服器與 `.env` 依賴，純靜態部署於 GitHub Pages。

## 3. 已完成功能（v1.0 全階段交付）
- **Phase 0**：Vite + React + TS + Vitest 專案骨架、GitHub Pages 部署隔離與 `src/shared/**` 全套鎖定契約。
- **Phase 1**：熱力耦合 2D MLS-MPM 物理核心引擎與 19 項真實物理／契約科學測試全數通過。
- **Phase 2**：Web Worker 零拷貝傳輸、WebGL2 五視圖粒子渲染器、深色實驗室試驗場 UI、向量幾何物件工坊、SI 材質編輯器與雙層存檔／本地庫。
- **Phase 3（實戰調校、端對端驗證與清理上線）**：
  - 調校 4 組預設實驗參數，使全部 4 組實驗皆能於 `4 s – 14 s` 內完成高精度背景錄製（其中預設 ③ 重力落體緩衝壓潰與彈性回彈由 `58.3 s` 加速至 `14.2 s`，提速 4.1 倍）。
  - 補齊自訂網格解析度控制（`40–320` 格）、鍵盤快捷鍵（`Space` 播放／暫停、`←/→` 逐幀檢視、`Esc` 取消瞄準）、底部防遮擋 Toast 與緊湊色階圖例、及平板／窄螢幕（`≤ 860px`）響應式排版。
  - 完成實機瀏覽器全流程 QA（零主控台錯誤／零 404，驗證自訂材質、工坊布林挖空送入試驗場、本地場景庫、JSON 匯出、820px 窄螢幕排版與預設實驗 ①～④ 物理現象），並依規範刪除臨時規劃檔 `PLAN_STRIKESIM.md`。

## 4. 進行中與待辦事項（Next Steps）
- StrikeSim v1.0 全數規劃階段（Phase 0–3）已完成上線；後續可視使用者回饋擴充新材質、新預設實驗或匯出影片／GIF 功能。

## 5. 活躍文件導航
- `HANDOFF.md`：狀態 **`IDLE`** — [HANDOFF.md](HANDOFF.md)
