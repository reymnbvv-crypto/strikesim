import { ParticlePhase, type MaterialDef } from '../shared';

/**
 * 焓法（Enthalpy Method）熱力學相變狀態與人工黏性衝擊生熱模組
 *
 * 比內能 e (J/kg) 以環境初始溫度 T_amb 為零點基準：
 * - e < e1             : 固態 (SOLID / DAMAGED)，T = T_amb + e / cp
 * - e1 <= e < e2       : 熔化潛熱平台 (MELTING)，T 精準持平於 Tm
 * - e2 <= e < e3       : 液態 (LIQUID)，T = Tm + (e - e2) / cp
 * - e3 <= e < e4       : 汽化潛熱平台 (LIQUID -> VAPOR 混合)，T 精準持平於 Tb
 * - e >= e4            : 完全汽化氣態 (VAPOR)，T = Tb + (e - e4) / cp
 */

export interface MaterialEnthalpyThresholds {
  e1: number; // 達熔點所需比內能 (J/kg)
  e2: number; // 完成熔化所需比內能 (J/kg)
  e3: number; // 達沸點所需比內能 (J/kg)
  e4: number; // 完成汽化所需比內能 (J/kg)
}

export interface ThermalStateResult {
  temperature: number;
  meltFraction: number;
  vaporFraction: number;
  phase: ParticlePhase;
  /** 用於固／液熱膨脹壓力之顯熱能 (J/kg) */
  sensibleEnergy: number;
  /** 用於氣態 EOS 之有效膨脹內能 (J/kg) */
  gasEnergy: number;
}

/** 預先計算材質相對於環境溫度的四段焓值門檻 */
export function computeEnthalpyThresholds(
  mat: MaterialDef,
  ambientTemp: number,
): MaterialEnthalpyThresholds {
  const cp = mat.specificHeat;
  const e1 = Math.max(0, cp * (mat.meltingPoint - ambientTemp));
  const e2 = e1 + Math.max(0, mat.latentHeatFusion);
  const e3 = e2 + Math.max(0, cp * (mat.boilingPoint - mat.meltingPoint));
  const e4 = e3 + Math.max(0, mat.latentHeatVaporization);
  return { e1, e2, e3, e4 };
}

/** 零配置版本：將相變計算結果寫入呼叫端重用之 out 物件（供熱迴圈使用） */
export function evaluateThermalStateInto(
  specificEnergy: number,
  mat: MaterialDef,
  thresholds: MaterialEnthalpyThresholds,
  ambientTemp: number,
  damage: number,
  out: ThermalStateResult,
): ThermalStateResult {
  const cp = mat.specificHeat;
  const { e1, e2, e3, e4 } = thresholds;

  if (specificEnergy < e1) {
    out.temperature = Math.max(1, ambientTemp + specificEnergy / cp);
    out.meltFraction = 0;
    out.vaporFraction = 0;
    out.phase = damage >= 0.85 ? ParticlePhase.DAMAGED : ParticlePhase.SOLID;
    out.sensibleEnergy = specificEnergy > 0 ? specificEnergy : 0;
    out.gasEnergy = 0;
    return out;
  }

  if (specificEnergy < e2 && mat.latentHeatFusion > 0) {
    out.temperature = mat.meltingPoint;
    out.meltFraction = (specificEnergy - e1) / mat.latentHeatFusion;
    out.vaporFraction = 0;
    out.phase = ParticlePhase.MELTING;
    out.sensibleEnergy = e1;
    out.gasEnergy = 0;
    return out;
  }

  if (specificEnergy < e3) {
    out.temperature = mat.meltingPoint + (specificEnergy - e2) / cp;
    out.meltFraction = 1;
    out.vaporFraction = 0;
    out.phase = ParticlePhase.LIQUID;
    out.sensibleEnergy = e1 + (specificEnergy - e2);
    out.gasEnergy = 0;
    return out;
  }

  const sensibleAtBoil = cp * Math.max(1, mat.boilingPoint - ambientTemp);
  if (specificEnergy < e4 && mat.latentHeatVaporization > 0) {
    const vf = (specificEnergy - e3) / mat.latentHeatVaporization;
    out.temperature = mat.boilingPoint;
    out.meltFraction = 1;
    out.vaporFraction = vf;
    out.phase = vf >= 0.5 ? ParticlePhase.VAPOR : ParticlePhase.LIQUID;
    out.sensibleEnergy = sensibleAtBoil;
    out.gasEnergy = sensibleAtBoil + (specificEnergy - e3) * 0.25;
    return out;
  }

  const excess = specificEnergy - e4;
  out.temperature = mat.boilingPoint + excess / cp;
  out.meltFraction = 1;
  out.vaporFraction = 1;
  out.phase = ParticlePhase.VAPOR;
  out.sensibleEnergy = sensibleAtBoil + excess;
  out.gasEnergy = sensibleAtBoil + 0.25 * mat.latentHeatVaporization + excess;
  return out;
}

/** 依目前比內能 e 與損傷度，精確計算溫度、熔化／汽化分率與相態（嚴格遵守潛熱平台） */
export function evaluateThermalState(
  specificEnergy: number,
  mat: MaterialDef,
  thresholds: MaterialEnthalpyThresholds,
  ambientTemp: number,
  damage: number,
): ThermalStateResult {
  return evaluateThermalStateInto(specificEnergy, mat, thresholds, ambientTemp, damage, {
    temperature: ambientTemp,
    meltFraction: 0,
    vaporFraction: 0,
    phase: ParticlePhase.SOLID,
    sensibleEnergy: 0,
    gasEnergy: 0,
  });
}

/**
 * von Neumann–Richtmyer 衝擊人工黏性壓力（僅於壓縮區 divV < 0 生效）：
 * - 線性項抑制高頻震盪
 * - 二次項依 Rankine–Hugoniot 條件捕捉超音速衝擊波並將動能精準耗散為內能
 */
export function computeArtificialViscosity(
  divV: number,
  rho: number,
  soundSpeed: number,
  cellSize: number,
  linearCoeff = 0.15,
  quadCoeff = 1.5,
): number {
  if (divV >= 0) return 0;
  const absDiv = -divV;
  const lDiv = cellSize * absDiv;
  return rho * (linearCoeff * soundSpeed * lDiv + quadCoeff * lDiv * lDiv);
}

const STEFAN_BOLTZMANN = 5.670374419e-8; // W/(m²·K⁴)

/**
 * 基礎黑體輻射冷卻比內能減少量 (J/kg)，保證冷卻後不低於環境溫度。
 * 以粒子特徵尺度 cellSize 估算等效表面積體積比 (2 / cellSize)。
 */
export function computeRadiationCoolingDeltaE(
  temperature: number,
  ambientTemp: number,
  rho: number,
  cellSize: number,
  dt: number,
  emissivity = 0.65,
): number {
  if (temperature <= ambientTemp + 1 || rho <= 0 || cellSize <= 0 || dt <= 0) return 0;
  const t4 = temperature * temperature * temperature * temperature;
  const ta4 = ambientTemp * ambientTemp * ambientTemp * ambientTemp;
  const areaToVol = 2 / cellSize;
  const powerPerMass = (emissivity * STEFAN_BOLTZMANN * (t4 - ta4) * areaToVol) / rho;
  return Math.max(0, powerPerMass * dt);
}
