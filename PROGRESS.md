# PROGRESS — StrikeSim 開發進度與跨對話交接檔

## 1. 目前檔案架構
- `AGENTS.md`：專案通用開發與雙 Agent 協作規範（已升級至 Codex 斷網相容新版並對齊第 7 節通用材料力學／航太撞擊模擬定位）。
- `PROGRESS.md`：本專案動態進度、檔案架構與活躍文件導航。
- `HANDOFF.md`：跨 Agent 任務交接單（目前狀態：`IDLE`；Phase 1 物理引擎核心已由角色 A 直接完成）。
- `PLAN_STRIKESIM.md`：【臨時規劃檔】記錄 2D 熱力耦合 MLS-MPM 物理模擬器完整規格與四階段開發路線。
- `.github/workflows/deploy.yml`：僅於 `main` 分支觸發之 GitHub Pages 靜態建置與部署工作流程。
- `package.json` / `package-lock.json` / `tsconfig.json` / `vite.config.ts` / `vitest.config.ts`：Vite + React + TS + Vitest 建置與離線測試設定。
- `src/shared/`（鎖定共用契約）：
  - `types.ts`、`materials.ts`（13 種 SI 工程／航太／地質材質）、`geometry.ts`（向量圖元點內與瞄準數學）、`engineContract.ts`、`serialization.ts`（單物件＋全局場景自包含存檔）、`presets.ts`（10 組藍圖＋4 組預設實驗）、`__tests__/shared.test.ts`。
- `src/engine/`（Phase 1 物理核心，純 TS SoA 零配置熱迴圈）：
  - `rasterizer.ts`：向量幾何離散化、`zIndex` 覆蓋、`subtract` 布林挖空、`anchorMode` 支撐與 `bonding` 接觸群組／接縫強度折減。
  - `eos.ts`：Mie-Grüneisen 固液高壓衝擊 EOS、拉伸抗拉截斷與汽化膨脹氣態 EOS。
  - `constitutive.ts`：2D 平面應變共旋偏應力、Johnson-Cook 彈塑性熱軟化、von Mises 回映與脆性／延性損傷。
  - `thermal.ts`：焓法（Enthalpy Method）熔化／汽化潛熱平台、von Neumann-Richtmyer 衝擊人工黏性與黑體輻射散熱。
  - `solver.ts`：2D 熱力耦合 MLS-MPM 主求解器、4 槽成對動量守恆多體滑動摩擦防沾黏接觸、守恆型網格熱傳導與自適應 CFL（支援奈秒級 100 km/s 超高速）。
  - `recorder.ts`、`index.ts`：雙模式（毫秒／超級微秒 `0.1 µs`）錄製器與連續介質遙測入口。
  - `__tests__/physics.test.ts`：真實物理與 4 組預設場景端對端科學驗證測試。
- `src/main.tsx`、`src/ui/App.tsx`：Phase 0 主線預覽殼層（Phase 2 將升級為完整深色實驗室 UI 與物件工坊）。

## 2. 已完成功能
- **Phase 0**：完成 Vite + React + TS + Vitest 骨架、GitHub Pages 部署隔離與 `src/shared/**` 全套鎖定契約。
- **Phase 1（物理引擎核心完成並全數通過科學測試）**：
  - 完成純 TypeScript 零外部依賴、SoA 零堆疊配置之熱力耦合 2D MLS-MPM 連續介質物理引擎。
  - 通過全部 19 項真實物理與契約測試（向量離散與挖空、無重力動量／動能守恆 < 1%、地球重力加速度誤差 < 3%、焓法熔化與汽化潛熱平台、強化玻璃脆裂與抗拉截斷、60° 斜板偏折防沾黏、100 km/s Whipple 太空防盾奈秒級 CFL 衝擊汽化、20 km/s 花崗岩／純銅隕石坑熔融、重置決定性與取消控制）。

## 3. 進行中與待辦事項（Next Steps）
1. **Phase 2（角色 A）**：建立 Web Worker 零拷貝串接（`src/worker/simWorker.ts`）、WebGL2 五視圖粒子渲染器（材質含高溫發光／溫度黑體輻射／應力雲圖／速度熱圖／相態與損傷）、深色工程實驗室試驗場 UI（拖曳瞄準、軌跡預覽與入射角、時間軸回放精度至 `0.1 µs`、即時遙測圖表）、向量幾何物件工坊、自訂材質編輯器與雙層 JSON 存檔／本地庫。
2. **Phase 3（角色 A）**：4 個預設場景端對端實測調校、正式建置驗證、清理 `PLAN_STRIKESIM.md` 並推上 `main` 部署。

## 4. 活躍文件導航
- `HANDOFF.md`：狀態 **`IDLE`** — [HANDOFF.md](HANDOFF.md)
- 執行中臨時規劃檔：[PLAN_STRIKESIM.md](PLAN_STRIKESIM.md)
