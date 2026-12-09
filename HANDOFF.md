# HANDOFF — 跨 Agent 任務交接單

- **任務名稱**：Phase 1 — 熱力耦合 2D MLS-MPM 物理核心引擎、向量離散化、含能起爆與雙模式錄製遙測
- **狀態**：`TODO` <!-- 可選值：IDLE | TODO | READY_FOR_REVIEW | CHANGES_REQUESTED | BLOCKED -->
- **建議分支**：`backend/physics-core`（或使用工具預設工作分支，嚴禁操作 `main`）
- **允許修改範圍**：`src/engine/**`、`HANDOFF.md`（嚴禁修改 `src/shared/**`、`src/ui/**`、`src/renderer/**`、`src/worker/**`、`.github/**` 及任何根目錄設定與鎖定檔；嚴格遵守**零新增依賴原則**）
- **必讀既有檔案（Context Files）**：
  - `AGENTS.md`（專案協作規範與第 7 節 StrikeSim 專屬設定）
  - `PROGRESS.md`（專案最新架構與進度）
  - `PLAN_STRIKESIM.md`（完整熱力耦合 2D MLS-MPM 物理架構規格）
  - `src/shared/types.ts`（SI 單位、相態列舉、材質、幾何、場景、FrameData、TelemetrySnapshot 型別）
  - `src/shared/materials.ts`（13 種內建 SI 物理材質參數與彈性模數換算）
  - `src/shared/geometry.ts`（前後端共用之 `evaluateBlueprintAtPoint`、`worldToLocal`、`computeBlueprintBounds` 等幾何函式）
  - `src/shared/engineContract.ts`（鎖定之 `ISimulationEngine`、`recordSimulation` 與型別契約）
  - `src/shared/presets.ts`（9 組內建藍圖與 4 個開箱預設實驗場景，須納入整合驗證）

---

## 1. 需求背景與核心邏輯規則

請於 `src/engine/**` 實作 StrikeSim 的純 TypeScript 物理核心引擎（無瀏覽器 DOM 依賴、零新增 npm 套件、全程使用真實 SI 單位與 `Float64Array`/`Float32Array` SoA 結構化陣列，以利 Web Worker 高效執行與 Node/Vitest 離線測試）。

建議模組結構（可依實作合理微調，須統一由 `src/engine/index.ts` 匯出契約介面）：
- `src/engine/rasterizer.ts` — 向量幾何離散化與接合群組／支撐遮罩建立
- `src/engine/eos.ts` — Mie-Grüneisen 固液高壓 EOS、高壓氣體 EOS、含能炸藥起爆模型
- `src/engine/constitutive.ts` — Johnson-Cook 彈塑性熱軟化、von Mises 徑向回映、損傷與 Spall 截斷
- `src/engine/thermal.ts` — 塑性功轉熱、von Neumann–Richtmyer 人工黏性衝擊生熱、焓法潛熱相變、熱傳導與輻射冷卻
- `src/engine/solver.ts` — 熱力耦合 2D MLS-MPM 主迴圈、多體滑動摩擦接觸、自適應 CFL 時間步長、重力與邊界處理
- `src/engine/recorder.ts` — 雙模式錄製驅動（一般毫秒級 / 超級微秒級 `0.1 µs`）與彈道遙測統計
- `src/engine/index.ts` — 匯出 `createSimulationEngine` 與 `recordSimulation`
- `src/engine/__tests__/*.test.ts` — 完整真實物理與數值單元／整合測試

### 核心物理與數值規則

1. **向量幾何離散化（`rasterizer.ts`）**：
   - 依 `resolveGridCellsLongestAxis(scene.simulation.resolution, scene.simulation.gridCellsX)` 計算長邊網格數與正方形網格尺寸 $\Delta x = \max(W, H) / N_{\text{long}}$。
   - 依 `particlesPerCell`（1 → 1×1、4 → 2×2、9 → 3×3）於各物件實例世界包圍盒內均勻採樣，**必須呼叫 `src/shared/geometry.ts` 的 `worldToLocal` 與 `evaluateBlueprintAtPoint`** 以確保 5 種形狀、`zIndex` 覆蓋與 `subtract` 布林挖空與前端向量完全一致。
   - 每粒子初始體積 $V_p^0 = (\Delta x^2 / \text{particlesPerCell}) \cdot \text{sectionThickness}$，質量 $m_p = \rho_0 V_p^0$。
   - 初始速度含剛體自轉：$\mathbf{v}_p = \mathbf{v}_{\text{obj}} + (-\omega_{\text{obj}}(y_p - y_{\text{obj}}),\ \omega_{\text{obj}}(x_p - x_{\text{obj}}))$。
   - 固定支撐 `anchorMode`：
     - `'none'`：全自由；
     - `'edges'`：物件局部包圍盒長軸兩端各約 10%（且至少 1.5$\Delta x$）區域粒子標記為固定，中央保持自由變形、彎曲與可被貫穿；
     - `'bottom'`：局部包圍盒底部約 12%（且至少 1.5$\Delta x$）區域標記為固定；
     - `'fixed_all'`：整個物件粒子皆固定。
   - 接觸群組 ID（`contactGroupId`）：不同場景物件分屬不同群組；同一物件內 `bonding === 'contact'` 之形狀分得獨立群組 ID；`bonding === 'fused'` 共用群組；`bonding === 'adhesive'` 記錄介面強度折減係數 `adhesiveStrengthRatio`（預設 `0.25`），超載時可層間剝離。

2. **熱力耦合 2D MLS-MPM 主迴圈與多體滑動接觸（`solver.ts`）**：
   - 採二次 B-spline 權重（3×3 stencil）之 APIC / MLS-MPM 流程（P2G → 網格受力／接觸／邊界與重力 → G2P 與應力／應變／熱能更新）。
   - **多體接觸防沾黏（Multi-field Contact）**：
     - 當單一網格節點僅有單一群組貢獻時走快速單場路徑；當多個 `contactGroupId` 重疊於同一網格節點時，僅對**相互靠近（法向壓入）**的群組對施加法向防穿透衝量與庫倫摩擦（切向摩擦上限 $\mu |\Delta p_n|$），對**相互遠離（分離）**不施加任何拉力。
     - 確保 60° 傾斜裝甲能真實產生跳彈偏折，且 `contact` 複合層可乾淨分離。
   - **重力與邊界**：
     - `gravity.enabled === true` 時套用 `(gravity.x, gravity.y)`；否則嚴格 0g。
     - `boundaryCondition`：`'open'` 超出 `[0, width] × [0, height]` 即標記 `activeMask = 0` 停算；`'wall'` 四側滑移無穿透；`'floor'` 底面 `y = 0` 無穿透支撐（含地面摩擦），其餘三側開放。
   - **自適應 CFL 時間步長**：
     - 每子步依據全場活躍粒子最大速度 $v_{\max}$ 與最大有效聲速／衝擊波速 $c_{\max}$ 動態計算 $\Delta t = C_{\text{CFL}} \cdot \Delta x / \max(c_{\max} + v_{\max}, 1)$（$C_{\text{CFL}}$ 鉗制於 `[0.05, 0.45]`）。
     - 須支援 100 km/s 等級超高速（自動縮至奈秒～亞微秒級 $\Delta t$），任何情境皆禁止產生 `NaN` 或 `Infinity`。

3. **狀態方程式（`eos.ts`）與含能材料起爆（C-4/RDX）**：
   - 壓縮比 $\mu = 1 / J - 1$（對極端 $J$ 實施安全上下界鉗制以防數值奇異點）。
   - **固／液態（Mie-Grüneisen EOS）**：
     - 壓縮區（$\mu \ge 0$）：以 $c_0, s$ 計算 Hugoniot 參考壓 $p_H(\mu)$（分母 $1 - s\mu/(1+\mu)$ 須設安全正下限防極端壓縮奇異），加上熱壓項 $\Gamma_0 \rho_0 e_{\text{th}}$（於室溫無壓縮狀態 $J=1, e_{\text{th}}=0$ 時 $p = 0$）。
     - 拉伸區（$\mu < 0$）：彈性體積模數 $p = K \mu$，若 $-p > \sigma_{\text{spall}}(1 - D)$ 則推進損傷並截斷拉應力。
   - **汽化氣態與爆轟氣體（Gas EOS）**：
     - 粒子轉為 `ParticlePhase.VAPOR` 或 `ParticlePhase.DETONATED` 後，採高壓氣體膨脹公式 $p = (\gamma - 1)\rho e_{\text{gas}} \ge 0$（相變過渡區平滑混合）。
   - **含能材料起爆（`mat.energetic`）**：
     - 追蹤每粒子反應度 $\lambda \in [0, 1]$。當壓縮壓力 $p \ge P_{\text{det}}$ 或溫度 $T \ge T_{\text{det}}$，或鄰近起爆網格傳入爆轟波時啟動反應；於 `burnTime` 時間尺度內推進 $\lambda \to 1$，將 $\Delta\lambda \cdot Q_{\text{det}}$ 注入比內能 $e$ 並累計 `totalChemicalEnergyReleased`，轉為 `ParticlePhase.DETONATED` 高壓氣體反推周圍裝甲（ERA 飛板效應）。低速輕觸不可誤引爆。

4. **Johnson-Cook 彈塑性、熱軟化與損傷斷裂（`constitutive.ts`）**：
   - 以 2D 平面應變偏應力張量（含共旋修正）進行試探更新，並依 Johnson-Cook 降伏強度進行 von Mises 徑向回映：
     $$\sigma_y = \left(A + B\varepsilon_p^n\right)\left(1 + C\ln\max(1, \dot{\varepsilon})\right)\max\left(0, 1 - {T^*}^m\right)$$
   - 拉伸超載（Spall）與塑性超載（$\varepsilon_p / \varepsilon_f$）推進損傷 $D \in [0, 1]$；高 `brittleness` 材質（SiC 陶瓷、玻璃、混凝土）脆裂快速劣化。
   - $D \ge 0.85$（未熔化）標記 `ParticlePhase.DAMAGED`；完全損傷（$D \to 1$）抗拉截斷、抗剪衰減至 0；`LIQUID`／`VAPOR`／`DETONATED` 偏應力歸零。

5. **熱力學、衝擊人工黏性與潛熱相變（`thermal.ts`）**：
   - 熱源包含：**塑性變形功轉熱**（乘以 `taylorQuinney`）與 **von Neumann–Richtmyer 人工黏性衝擊耗散生熱**（針對壓縮率 $\nabla\cdot\mathbf{v} < 0$ 加入線性＋二次黏性項 $q$，將衝擊壓縮耗散功精確轉為比內能 $e$，使百公里每秒撞擊自然升溫至上萬 K 並熔化汽化）。
   - **焓法（Enthalpy Method）潛熱守恆相變**：以 $c_p, T_m, L_f, T_b, L_v$ 對應比內能區間反算溫度 $T$ 與相態（`SOLID` → `MELTING` → `LIQUID` → `VAPOR`），確保熔化與汽化潛熱嚴格吸收、溫度於相變平台正確持平。
   - 若 `enableThermalConduction` 為真，透過網格進行穩定受限的顯式熱擴散；若 `enableRadiationCooling` 為真，施加輕量輻射降溫（不低於 `ambientTemperature`）。

6. **雙模式錄製與彈道遙測（`recorder.ts`）**：
   - `recordSimulation` 輸出第 0 幀（`t = 0`）起至 `totalDuration`、每 `frameInterval` 一幀之完整快照陣列，支援 `standard`（毫秒級）與 `hyper_us`（`0.1–1 µs`/幀），正確回應 `maxFrames`、`maxSubstepsPerFrame`、`onFrame` 與 `shouldCancel`。
   - 正確計算 `TelemetrySnapshot` 全欄位（含動能／熱能／彈性勢能／化學釋能／總動量、最高溫壓速應力、熔化／汽化／損傷比例、起爆計數、`'projectile'` 初始與殘餘速度／動能、能量吸收率、最大貫穿深度 `maxPenetrationDepth`、背面破片數 `spallFragmentCount` 與 `maxSpallSpeed`，以及合理的 `outcome` 分類）。

---

## 2. 鎖定介面契約（角色 B 唯讀不可私改）

請完整閱讀並嚴格實作 `src/shared/engineContract.ts` 與 `src/shared/types.ts`。`src/engine/index.ts` 必須匯出以下兩個符合 `SimulationEngineModule` 簽名的具名函式：

```ts
import type {
  EngineInitPayload,
  ISimulationEngine,
  RecordOptions,
  RecordResult,
} from '../shared/engineContract';

export function createSimulationEngine(): ISimulationEngine;
export function recordSimulation(
  payload: EngineInitPayload,
  options?: RecordOptions,
): RecordResult;
```

- `FrameData` 內所有 TypedArray（`positions`、`velocities`、`temperatures`、`vonMisesStress`、`pressures`、`damages`、`phases`、`materialIndices`、`objectIndices`、`activeMask`）在 `getFrameSnapshot` 回傳時必須為獨立複本，不可直接暴露會被後續步進覆寫的內部緩衝區。
- `EngineInfo.recommendedTimeMode`：當場景內任一物件初速 $\ge 5000\text{ m/s}$（`HYPERVELOCITY_WARNING_SPEED`）時回傳 `'hyper_us'`，否則 `'standard'`。

---

## 3. 驗收標準與必測項目（禁止跳過或對核心機制造假 Mock）

請於 `src/engine/__tests__/` 撰寫並執行真實 Vitest 物理與整合測試（執行 `npm run typecheck` 與 `npm test` 皆須 100% 通過）：

- [ ] **契約合規與型別檢查**：`npm run typecheck` 與 `npm test` 全數通過；未改動任何 `src/shared/**`、`src/ui/**`、`.github/**` 或根目錄設定檔，零新增依賴。
- [ ] **向量光柵化與支撐遮罩測試**：涵蓋 `rect` / `circle` / `polygon` / `ogive_warhead` / `freeform`、`zIndex` 覆蓋與 `subtract` 挖空；驗證離散總質量與解析面積×密度一致，且 `anchorMode: 'edges'` 僅固定邊緣而不鎖死中心區域。
- [ ] **動量／能量守恆與重力開關測試**：
  - 無重力（`gravity.enabled = false`）孤立飛體動量與動能誤差 < 1%；
  - 開啟地球重力（`y = -9.81`）自由落體質心速度符合 $v_y(t) \approx v_{y0} - 9.81 t$（誤差 < 3%）。
- [ ] **彈塑性、脆性損傷與多體傾斜防沾黏測試**：
  - 高速撞擊脆性材料（如 SiC 陶瓷或強化玻璃）產生真實損傷（`damagedFraction > 0`）與拉應力截斷；
  - 傾斜角度高速撞擊測試驗證不同 `contactGroupId` 間於法向分離不沾黏，可產生跳彈偏折或分層滑移。
- [ ] **極高速（100 km/s）衝擊生熱、潛熱相變與超級微秒模式測試**：
  - 真實執行 `PRESET_SCENES[1]`（`preset_whipple_100kms`：100 km/s 鋁彈丸撞擊 Whipple 防盾，`frameInterval = 0.15 µs`）：驗證自適應 CFL 步長降至亞微秒／奈秒級（`lastDt < 1e-6`）、無 `NaN`/`Infinity`、撞擊後 `maxTemperature` 突破鋁沸點（`> 2743 K`）並實際產生汽化相態粒子（`vaporizedFraction > 0`）。
- [ ] **含能爆炸材料（C-4/RDX）起爆與防誤爆測試**：
  - 低速輕觸（如 5 m/s）不得觸發起爆（`detonatedCount === 0`）；
  - 高速撞擊 C-4 夾層（如 `preset_era_vs_apfsds` 或專設高速撞擊測試）必須觸發起爆（`detonatedCount > 0`、`totalChemicalEnergyReleased > 0`），並使鄰近飛板獲得額外動能。
- [ ] **4 個開箱預設場景完整端對端錄製與遙測測試**：
  - 以 `recordSimulation` 實跑全部 4 個 `PRESET_SCENES`（測試中可調整 `resolution: 'low'` 以控制測試耗時，但不可偽造或跳過真實撞擊過程），確認全程無 `NaN`、時間單調遞增、影格緩衝區彼此獨立不互蓋、且遙測欄位呈現合理物理變化。
- [ ] **重置與中止控制測試**：驗證 `engine.reset()` 可精準復原初始狀態且結果具決定性，且 `recordSimulation` 的 `shouldCancel` 可即時安全中止。

---
## 4. 實作回報（由角色 B 完工或卡關時填寫）
- **變更檔案清單**：
- **新增環境變數（須同步更新 `.env.example`）**：無
- **測試執行指令與原始結果摘要**：
- **規格偏離／卡關說明／需前端配合事項**：

---
## 5. 審查與返工意見（Review Feedback，由角色 A 退件時追加）
<!-- 範例：### Round 1 — 列出具體檔案、行號與須修正項目 -->
