import type {
  FrameData,
  MaterialDef,
  ObjectBlueprint,
  ResolutionPreset,
  SceneConfig,
  TelemetrySnapshot,
  TimeMode,
} from './types';

/**
 * StrikeSim 鎖定物理引擎介面契約（角色 A 定義，角色 B 須於 src/engine/index.ts 嚴格實作，不可私改）
 */

export interface EngineInitPayload {
  scene: SceneConfig;
  blueprints: ObjectBlueprint[];
  /** 已解析完成之可用材質清單（含內建 13 種與場景自訂材質） */
  materials: MaterialDef[];
}

export interface EngineInfo {
  particleCount: number;
  gridWidth: number;
  gridHeight: number;
  /** 網格單元尺寸 Δx (m) */
  cellSize: number;
  /** 本次模擬使用到的材質表（FrameData.materialIndices 即索引此陣列） */
  materialPalette: MaterialDef[];
  /** 依初始速度與材料聲速估算之初始 CFL 步長 (s) */
  estimatedInitialDt: number;
  /** 若場內最高初速 >= 5000 m/s 則建議 'hyper_us'，否則 'standard' */
  recommendedTimeMode: TimeMode;
}

export interface AdvanceResult {
  advancedTime: number;
  substeps: number;
  lastDt: number;
  hitSubstepLimit: boolean;
}

export interface RecordProgress {
  recordedFrames: number;
  estimatedTotalFrames: number;
  simTime: number;
  totalDuration: number;
  progress: number;
  lastDt: number;
}

export interface RecordOptions {
  /** 最大錄製幀數上限（防記憶體爆表，預設 400） */
  maxFrames?: number;
  /** 單幀允許之最大 CFL 子步數（防止極端情況無限迴圈，預設 4000） */
  maxSubstepsPerFrame?: number;
  /** 每錄完一幀回呼（可用於即時進度條或串流顯示） */
  onFrame?: (frame: FrameData, progress: RecordProgress) => void;
  /** 回傳 true 時中止錄製 */
  shouldCancel?: () => boolean;
}

export interface RecordResult {
  info: EngineInfo;
  frames: FrameData[];
  cancelled: boolean;
}

/** 單一物理模擬引擎實例契約 */
export interface ISimulationEngine {
  /** 依場景與向量藍圖完成離散化、建立 MPM 網格與初始化熱力狀態 */
  init(payload: EngineInitPayload): EngineInfo;
  /** 重置回最近一次 init 的 t = 0 初始狀態 */
  reset(): EngineInfo;
  /** 執行單一自適應 CFL 子步，回傳實際推進時間 dt (s) */
  stepSubstep(maxDt?: number): number;
  /** 以自適應 CFL 子步推進指定物理時間 deltaTime (s) */
  advanceBy(deltaTime: number, maxSubsteps?: number): AdvanceResult;
  /** 取得當前狀態之緊湊快照（所有 TypedArray 須為獨立複本，供 Worker Transferable 或回放緩存） */
  getFrameSnapshot(frameIndex?: number): FrameData;
  /** 取得當前物理遙測統計 */
  getTelemetry(): TelemetrySnapshot;
  /** 取得初始化後的網格與粒子資訊 */
  getInfo(): EngineInfo;
  /** 取得當前累計物理時間 (s) */
  getTime(): number;
  /** 引擎是否已完成 init */
  isInitialized(): boolean;
}

/** 解析度預設對應長邊網格數 */
export const RESOLUTION_GRID_CELLS: Readonly<Record<Exclude<ResolutionPreset, 'custom'>, number>> = {
  low: 96,
  medium: 160,
  high: 240,
};

/** 依解析度設定計算長邊網格數（鉗制於 [32, 400]） */
export function resolveGridCellsLongestAxis(
  resolution: ResolutionPreset,
  customGridCellsX?: number,
): number {
  const raw =
    resolution === 'custom' && typeof customGridCellsX === 'number'
      ? customGridCellsX
      : RESOLUTION_GRID_CELLS[resolution === 'custom' ? 'medium' : resolution];
  return Math.max(32, Math.min(400, Math.round(raw)));
}

/**
 * 角色 B 於 `src/engine/index.ts` 必須匯出的兩個頂層入口函式簽名：
 * - `export function createSimulationEngine(): ISimulationEngine`
 * - `export function recordSimulation(payload: EngineInitPayload, options?: RecordOptions): RecordResult`
 */
export interface SimulationEngineModule {
  createSimulationEngine(): ISimulationEngine;
  recordSimulation(payload: EngineInitPayload, options?: RecordOptions): RecordResult;
}

/** Web Worker 通訊協定（供 Phase 2 前端串接使用） */
export type WorkerRequest =
  | { type: 'init'; requestId: number; payload: EngineInitPayload }
  | { type: 'reset'; requestId: number }
  | { type: 'step'; requestId: number; deltaTime: number; maxSubsteps?: number; frameIndex: number }
  | {
      type: 'record';
      requestId: number;
      payload: EngineInitPayload;
      maxFrames?: number;
      maxSubstepsPerFrame?: number;
    }
  | { type: 'cancel_record' };

export type WorkerResponse =
  | { type: 'inited'; requestId: number; info: EngineInfo; initialFrame: FrameData }
  | { type: 'frame'; requestId: number; frame: FrameData; hitSubstepLimit?: boolean }
  | { type: 'record_frame'; requestId: number; frame: FrameData; progress: RecordProgress }
  | { type: 'record_done'; requestId: number; totalFrames: number; cancelled: boolean }
  | { type: 'error'; requestId?: number; message: string };
