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
- `src/worker/`（Web Worker 非阻塞執行層）：
  - `simWorker.ts`、`simClient.ts`：ES Module Web Worker（零拷貝 `Transferable` 傳輸 `FrameData`、協作式可即時中止 `cancel_record` 高精度錄製）與自動主執行緒回退客戶端。
- `src/renderer/`（科學視覺化與向量工程 HUD 渲染層）：
  - `colorMaps.ts`：五種物理視圖配色（材質含 `> 750 K` 黑體高溫發光與汽化氣雲輝光、溫度黑體輻射、von Mises 應力雲圖、速度場熱圖、相態與損傷裂紋）。
  - `particleRenderer.ts`：WebGL2 點精靈（Point-Sprite）高速粒子渲染器（附 Canvas2D 自動回退）。
  - `overlayRenderer.ts`：DPI 自適應 2D 工程覆蓋層（SI 動態比例尺格線、邊界地基斜線、向量幾何外框與挖空、可拖曳速度箭頭、拋物線軌跡與入射角標註、左下比例尺）。
- `src/ui/`（深色連續介質實驗室前端介面）：
  - `App.tsx`、`styles/theme.css`、`components/TopBar.tsx`：主應用編排、深色石墨工程設計系統（Vanilla CSS）與頂部實驗室工具列。
  - `arena/ArenaSidebar.tsx`、`arena/ArenaCanvas.tsx`、`arena/ArenaInspector.tsx`、`arena/TelemetryBar.tsx`：試驗場物件／藍圖庫、互動畫布（平移／縮放／拖曳瞄準／點選鎖定目標與超高速微秒模式自動建議）、右欄屬性與時間模式面板、底部播放／高精度錄製／時間軸回放列與即時遙測 KPI＋SVG 正規化時序曲線。
  - `studio/ObjectStudio.tsx`：向量幾何單物件工坊（5 種基礎與自由多邊形繪製、`subtract` 布林挖空、`zIndex` 層序調整、3 種結合模式、格點吸附與一鍵送入試驗場）。
  - `modals/MaterialModal.tsx`：13 種內建 SI 材質瀏覽與自訂材質複製／編輯／驗證器。
  - `store/storage.ts`、`store/formatters.ts`：本地瀏覽器藍圖／材質／場景庫、`.strikesim-obj.json` 與 `.strikesim-scene.json` 匯出匯入及 SI 數值格式化工具。
- `index.html`、`src/main.tsx`：應用入口、字體載入與內嵌 SVG 圖示。

## 2. 已完成功能
- **Phase 0**：完成 Vite + React + TS + Vitest 骨架、GitHub Pages 部署隔離與 `src/shared/**` 全套鎖定契約。
- **Phase 1（物理引擎核心）**：完成純 TypeScript 零外部依賴、SoA 零配置之熱力耦合 2D MLS-MPM 連續介質物理引擎，通過全部 19 項真實物理與契約測試（涵蓋無重力守恆、重力加速、焓法熔化／汽化潛熱、玻璃脆裂、60° 斜板偏折防沾黏、100 km/s Whipple 衝擊汽化、20 km/s 隕石坑熔融與重置決定性）。
- **Phase 2（前端 UI、WebGL2 渲染器與工坊完成並通過瀏覽器 QA）**：
  - 完成 Web Worker 零拷貝傳輸、WebGL2 五視圖粒子渲染器與雙畫布向量工程 HUD。
  - 完成試驗場完整工作流：即時推演／暫停、高精度錄製（支援 `0.1 µs` 超級微秒模式與可中止錄製）、時間軸逐幀拖曳回放、5 種視圖無重置即時切換、8 項物理遙測 KPI 與多曲線時序圖。
  - 完成向量幾何物件工坊、SI 材質編輯彈窗，以及單物件藍圖／全局場景雙層自包含 JSON 存檔與本地資料庫。
  - 經實機瀏覽器 QA 驗證零主控台錯誤、零 404，預設實驗 ① 60° 斜板入射角與即時暫停切換視圖、預設實驗 ② 100 km/s Whipple 41 幀錄製回放與 `> 200k K` 衝擊汽化雲（26.9% 汽化）皆穩定運作。

## 3. 進行中與待辦事項（Next Steps）
1. **Phase 3（角色 A）**：針對 4 組預設場景進行端對端實機體驗與參數調校、確認雙層 JSON 存檔匯出匯入與手機／窄螢幕體驗、完成正式建置驗證、回寫長期決策至 `PROGRESS.md` 並刪除臨時規劃檔 `PLAN_STRIKESIM.md`，推送 `main` 完成最終部署。

## 4. 活躍文件導航
- `HANDOFF.md`：狀態 **`IDLE`** — [HANDOFF.md](HANDOFF.md)
- 執行中臨時規劃檔：[PLAN_STRIKESIM.md](PLAN_STRIKESIM.md)
