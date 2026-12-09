/**
 * StrikeSim 鎖定共用型別定義（角色 A 維護，角色 B 唯讀不可修改）
 *
 * 座標與單位約定：
 * - 全面採用 SI 國際單位：m、kg、s、K、Pa、J、rad。
 * - 2D 右手直角座標系：+X 向右，+Y 向上，正旋轉角為逆時針（CCW）。
 * - 試驗場範圍固定為 x ∈ [0, domain.width]、y ∈ [0, domain.height]。
 */

export const STRIKESIM_SCHEMA_VERSION = 1 as const;

export const AMBIENT_TEMPERATURE_DEFAULT = 293.15; // 20°C (K)
export const HYPERVELOCITY_WARNING_SPEED = 5000; // m/s (5 km/s)

export interface Vec2 {
  x: number;
  y: number;
}

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type MaterialCategory =
  | 'armor_metal'
  | 'penetrator'
  | 'ceramic_brittle'
  | 'cushion'
  | 'energetic'
  | 'custom';

/** 含能爆炸材料（HE / ERA）起爆與釋能參數（皆為 SI 單位） */
export interface EnergeticSpec {
  /** 衝擊起爆壓力門檻 P_det (Pa) */
  detonationPressure: number;
  /** 熱起爆溫度門檻 T_det (K) */
  detonationTemp: number;
  /** 單位質量化學釋能 Q_det (J/kg) */
  specificEnergy: number;
  /** 爆轟波速參考值 D_CJ (m/s) */
  detonationVelocity: number;
  /** 爆轟氣體產物絕熱指數 γ (> 1) */
  gasGamma: number;
  /** 反應燃燒釋能時間常數 (s) */
  burnTime: number;
}

/** 完整連續介質熱力耦合材質定義（真實 SI 國際單位） */
export interface MaterialDef {
  id: string;
  name: string;
  category: MaterialCategory;
  color: string;
  isBuiltIn?: boolean;
  description?: string;

  // --- 力學與 Johnson-Cook 彈塑性 ---
  /** 初始密度 ρ0 (kg/m³) */
  density: number;
  /** 楊氏模數 E (Pa) */
  youngsModulus: number;
  /** 蒲松比 ν (0 <= ν < 0.495) */
  poissonsRatio: number;
  /** 初始降伏強度 A (Pa) */
  yieldStrength: number;
  /** 應變硬化係數 B (Pa) */
  hardeningModulus: number;
  /** 應變硬化指數 n (> 0) */
  hardeningExponent: number;
  /** 應變率強化係數 C (>= 0) */
  strainRateCoeff: number;
  /** 熱軟化指數 m (> 0) */
  thermalSofteningExp: number;
  /** 抗拉／背面崩落截斷強度 σ_spall (Pa) */
  spallStrength: number;
  /** 等效塑性斷裂應變 ε_f (> 0) */
  fractureStrain: number;
  /** 脆性指標 [0, 1]（0=高延展金屬，1=純脆性陶瓷／玻璃） */
  brittleness: number;
  /** 庫倫滑動摩擦係數 μ (>= 0) */
  frictionCoeff: number;

  // --- 衝擊狀態方程式（Mie-Grüneisen + 氣態 EOS）---
  /** 體積聲速 c0 (m/s) */
  bulkSoundSpeed: number;
  /** Hugoniot 線性斜率 s (Us = c0 + s * up) */
  hugoniotSlope: number;
  /** Mie-Grüneisen 參數 Γ0 */
  gruneisenGamma: number;
  /** 汽化氣態絕熱指數 γ_vap (> 1) */
  vaporGamma: number;

  // --- 熱力學與相變 ---
  /** 定壓／有效比熱 cp (J/(kg·K)) */
  specificHeat: number;
  /** 熱傳導係數 k (W/(m·K)) */
  thermalConductivity: number;
  /** 熔點 Tm (K) */
  meltingPoint: number;
  /** 沸點／汽化溫度 Tb (K, 須大於 Tm) */
  boilingPoint: number;
  /** 熔化潛熱 Lf (J/kg) */
  latentHeatFusion: number;
  /** 汽化潛熱 Lv (J/kg) */
  latentHeatVaporization: number;
  /** 塑性功轉熱比例 Taylor-Quinney 係數 β [0, 1] */
  taylorQuinney: number;

  /** 選配：含能炸藥參數（存在即代表具起爆特性） */
  energetic?: EnergeticSpec;
}

export type ShapeOperation = 'add' | 'subtract';

/** 複合物件內部元素與鄰近元素之接合模式 */
export type BondingMode = 'fused' | 'adhesive' | 'contact';

export interface ShapeBase {
  id: string;
  name?: string;
  materialId: string;
  operation: ShapeOperation;
  bonding: BondingMode;
  /** bonding='adhesive' 時之介面強度折減係數 (0..1]，預設 0.25 */
  adhesiveStrengthRatio?: number;
  /** 相對於物件藍圖原點之局部偏移 (m) */
  x: number;
  y: number;
  /** 局部旋轉角 (rad, 逆時針) */
  rotation: number;
  /** 圖層疊加順序（數值越大越晚套用；subtract 會挖除 zIndex 較低之區域） */
  zIndex: number;
}

export interface RectShape extends ShapeBase {
  kind: 'rect';
  width: number;
  height: number;
}

export interface CircleShape extends ShapeBase {
  kind: 'circle';
  radiusX: number;
  radiusY: number;
}

export interface RegularPolygonShape extends ShapeBase {
  kind: 'polygon';
  sides: number;
  radius: number;
}

export interface OgiveWarheadShape extends ShapeBase {
  kind: 'ogive_warhead';
  /** 彈體全長（沿局部 +X 軸，單位 m） */
  length: number;
  /** 彈體底部寬度（沿局部 Y 軸，單位 m） */
  diameter: number;
  /** 彈尖錐段佔全長比例 [0.1, 0.9] */
  noseRatio: number;
  /** 彈尖鈍度 [0, 1]：0=尖錐(APFSDS)、0.5=標準弧形彈頭、1=半圓鈍頭 */
  bluntness: number;
}

export interface FreeformPolygonShape extends ShapeBase {
  kind: 'freeform';
  /** 局部頂點清單（至少 3 點，依序閉合） */
  vertices: Vec2[];
}

export type VectorShape =
  | RectShape
  | CircleShape
  | RegularPolygonShape
  | OgiveWarheadShape
  | FreeformPolygonShape;

export type BlueprintCategory = 'projectile' | 'armor' | 'structure' | 'custom';

/** 單物件藍圖（由多個向量幾何元素組合而成） */
export interface ObjectBlueprint {
  id: string;
  name: string;
  description?: string;
  category?: BlueprintCategory;
  shapes: VectorShape[];
  createdAt?: string;
  updatedAt?: string;
}

export type ObjectRole = 'projectile' | 'target' | 'neutral';

/** 靶體／結構固定支撐模式 */
export type AnchorMode = 'none' | 'edges' | 'bottom' | 'fixed_all';

export type AimTarget =
  | { mode: 'none' }
  | { mode: 'point'; point: Vec2 }
  | { mode: 'object'; targetInstanceId: string; offset?: Vec2 };

/** 場景內單一物件實例設定 */
export interface SceneObjectInstance {
  id: string;
  blueprintId: string;
  label: string;
  role: ObjectRole;
  /** 世界座標位置 (m) */
  position: Vec2;
  /** 世界旋轉角 (rad, 逆時針) */
  rotation: number;
  /** 初始線速度 (m/s) */
  velocity: Vec2;
  /** 初始角速度 (rad/s, 逆時針) */
  angularVelocity: number;
  /** 固定支撐模式（'edges' 夾持兩端可呈現裝甲彎曲與貫穿；'bottom' 固定底座；'fixed_all' 全固定） */
  anchorMode: AnchorMode;
  /** 瞄準時是否自動將物件 +X 軸對齊速度方向 */
  alignToVelocity: boolean;
  /** 選配：瞄準目標設定 */
  aimTarget?: AimTarget;
}

export type BoundaryCondition = 'open' | 'wall' | 'floor';
export type TimeMode = 'standard' | 'hyper_us';
export type ResolutionPreset = 'low' | 'medium' | 'high' | 'custom';

export interface GravityConfig {
  enabled: boolean;
  x: number;
  y: number;
}

export interface SimulationSettings {
  resolution: ResolutionPreset;
  /** 當 resolution='custom' 時指定主軸（長邊）網格數（建議 40..400） */
  gridCellsX?: number;
  /** 每個網格之粒子採樣數（建議 4 = 2x2，可選 1 / 4 / 9） */
  particlesPerCell: number;
  /** CFL 安全係數，建議 0.2~0.3，內部鉗制於 [0.05, 0.45] */
  cflNumber: number;
  /** 錄製／預設模擬總物理時長 (s) */
  totalDuration: number;
  /** 錄製影格時間間隔 (s)；超級微秒模式可細至 1e-7 s (0.1 µs) */
  frameInterval: number;
  /** 環境初始溫度 (K)，預設 293.15 K */
  ambientTemperature: number;
  /** 是否啟用熱傳導擴散 */
  enableThermalConduction: boolean;
  /** 是否啟用基礎黑體輻射散熱 */
  enableRadiationCooling: boolean;
  /** 2D 平面應變假設剖面厚度 (m)，用於換算真實質量與動能焦耳數 */
  sectionThickness: number;
}

/** 完整試驗場全局場景設定 */
export interface SceneConfig {
  id: string;
  name: string;
  description?: string;
  /** 真實試驗場尺寸 (m)，支援 0.05 m ~ 50 m */
  domain: {
    width: number;
    height: number;
  };
  boundaryCondition: BoundaryCondition;
  gravity: GravityConfig;
  timeMode: TimeMode;
  simulation: SimulationSettings;
  objects: SceneObjectInstance[];
}

/** 粒子相態列舉（對應 Uint8Array 緊湊渲染緩衝區，相容 isolatedModules 與 esbuild 跨檔引用） */
export const ParticlePhase = {
  SOLID: 0,
  DAMAGED: 1,
  MELTING: 2,
  LIQUID: 3,
  VAPOR: 4,
  DETONATED: 5,
} as const;

export type ParticlePhase = (typeof ParticlePhase)[keyof typeof ParticlePhase];

export type BallisticOutcome =
  | 'pending'
  | 'penetrated'
  | 'stopped'
  | 'ricochet'
  | 'vaporized';

/** 單幀彈道與熱力學遙測統計 */
export interface TelemetrySnapshot {
  time: number;
  totalKineticEnergy: number;
  totalThermalEnergy: number;
  totalElasticEnergy: number;
  totalChemicalEnergyReleased: number;
  totalMomentumX: number;
  totalMomentumY: number;
  maxTemperature: number;
  maxSpeed: number;
  maxPressure: number;
  maxVonMisesStress: number;
  meltedFraction: number;
  vaporizedFraction: number;
  damagedFraction: number;
  detonatedCount: number;
  projectileInitialSpeed: number;
  projectileResidualSpeed: number;
  projectileInitialKE: number;
  projectileResidualKE: number;
  energyAbsorptionRatio: number;
  maxPenetrationDepth: number;
  spallFragmentCount: number;
  maxSpallSpeed: number;
  outcome: BallisticOutcome;
}

/** 緊湊型單幀粒子資料（支援 Web Worker Transferable 與時間軸錄製快取） */
export interface FrameData {
  frameIndex: number;
  time: number;
  substepsExecuted: number;
  lastDt: number;
  particleCount: number;
  /** 長度 2 * N，交錯儲存 [x0, y0, x1, y1, ...] (m) */
  positions: Float32Array;
  /** 長度 2 * N，交錯儲存 [vx0, vy0, ...] (m/s) */
  velocities: Float32Array;
  /** 長度 N，溫度 (K) */
  temperatures: Float32Array;
  /** 長度 N，von Mises 等效應力 (Pa) */
  vonMisesStress: Float32Array;
  /** 長度 N，靜水壓力 (Pa，正值壓縮／負值拉伸) */
  pressures: Float32Array;
  /** 長度 N，損傷度 [0, 1] */
  damages: Float32Array;
  /** 長度 N，ParticlePhase 數值 */
  phases: Uint8Array;
  /** 長度 N，對應 EngineInfo.materialPalette 索引 */
  materialIndices: Uint16Array;
  /** 長度 N，對應 SceneConfig.objects 索引 */
  objectIndices: Uint16Array;
  /** 長度 N，1=場內有效粒子、0=已離開開放邊界 */
  activeMask: Uint8Array;
  telemetry: TelemetrySnapshot;
}

/** 單物件自包含存檔格式 (.strikesim-obj.json) */
export interface ObjectSaveFile {
  format: 'strikesim-object';
  schemaVersion: typeof STRIKESIM_SCHEMA_VERSION;
  savedAt: string;
  blueprint: ObjectBlueprint;
  customMaterials: MaterialDef[];
}

/** 全局試驗場自包含存檔格式 (.strikesim-scene.json) */
export interface SceneSaveFile {
  format: 'strikesim-scene';
  schemaVersion: typeof STRIKESIM_SCHEMA_VERSION;
  savedAt: string;
  scene: SceneConfig;
  blueprints: ObjectBlueprint[];
  customMaterials: MaterialDef[];
}

/** 科學視覺化著色視圖 */
export type VisualizationMode =
  | 'material'
  | 'temperature'
  | 'stress'
  | 'velocity'
  | 'phase_damage';
