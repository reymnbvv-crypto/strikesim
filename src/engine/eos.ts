import { clamp, type MaterialDef } from '../shared';

/**
 * 連續介質狀態方程式模組（EOS）：
 * - 固／液態壓縮區：Mie–Grüneisen Hugoniot 狀態方程式（U_s = c0 + s * u_p）
 * - 固／液態拉伸區：線性體積模數 + 抗拉斷裂截斷
 * - 汽化氣態區：高壓理想膨脹氣體狀態方程式 p = (γ - 1) ρ e_gas
 */

export interface EosEvaluation {
  /** 靜水壓力 p (Pa；正值為壓縮，負值為拉伸) */
  pressure: number;
  /** 有效局部體積／氣體聲速 (m/s，供 CFL 步長與人工黏性使用) */
  effectiveSoundSpeed: number;
  /** 若拉伸壓力超過當前有效抗拉強度，回傳超載比例 (> 0) 以驅動抗拉損傷 */
  tensileOverloadRatio: number;
}

/** 零配置版本：寫入預先配置之 EosEvaluation 物件 */
export function evaluateEosInto(
  J: number,
  mat: MaterialDef,
  bulkModulus: number,
  sensibleEnergy: number,
  gasEnergy: number,
  meltFraction: number,
  vaporFraction: number,
  damage: number,
  interfaceStrengthScale: number,
  out: EosEvaluation,
): EosEvaluation {
  const rho0 = mat.density;
  const jSolid = clamp(J, 0.3, 4.0);
  const jGas = clamp(J, 0.25, 50.0);
  const rhoSolid = rho0 / jSolid;
  const rhoGas = rho0 / jGas;

  let pSolid = 0;
  let cSolid = mat.bulkSoundSpeed;
  let tensileOverloadRatio = 0;

  if (vaporFraction < 1) {
    const eta = 1 - jSolid;
    const thermalP = sensibleEnergy > 0 ? mat.gruneisenGamma * rho0 * sensibleEnergy : 0;

    if (eta >= 0) {
      const s = mat.hugoniotSlope;
      const denom = Math.max(0.18, 1 - s * eta);
      const pHug = (rho0 * mat.bulkSoundSpeed * mat.bulkSoundSpeed * eta) / (denom * denom);
      const mgFactor = Math.max(0.25, 1 - 0.5 * mat.gruneisenGamma * eta);
      pSolid = pHug * mgFactor + thermalP;

      const stiffBoost = (1 + 2 * s * eta) / denom;
      cSolid = mat.bulkSoundSpeed * Math.min(8, Math.max(1, stiffBoost));
    } else {
      const muVol = 1 / jSolid - 1;
      const pRaw = bulkModulus * muVol + thermalP;

      const intactFactor = Math.max(0, 1 - damage) * Math.max(0, 1 - meltFraction);
      const sigmaTEff = mat.tensileStrength * intactFactor * interfaceStrengthScale;

      if (pRaw < -sigmaTEff) {
        const denomStrength = Math.max(1e4, mat.tensileStrength * interfaceStrengthScale);
        tensileOverloadRatio = (-pRaw - sigmaTEff) / denomStrength;
        pSolid = -sigmaTEff;
      } else {
        pSolid = pRaw;
      }
      cSolid = Math.sqrt(Math.max(1, bulkModulus / rhoSolid));
    }
  }

  let pGas = 0;
  let cGas = mat.bulkSoundSpeed;
  if (vaporFraction > 0) {
    const gamma = Math.max(1.05, mat.vaporGamma);
    const eEff = gasEnergy > 0 ? gasEnergy : 0;
    pGas = (gamma - 1) * rhoGas * eEff;
    cGas = Math.sqrt(Math.max(100, gamma * (gamma - 1) * eEff));
  }

  const vf = clamp(vaporFraction, 0, 1);
  out.pressure = (1 - vf) * pSolid + vf * pGas;
  out.effectiveSoundSpeed = Math.max(10, Math.max((1 - vf) * cSolid, vf * cGas));
  out.tensileOverloadRatio = tensileOverloadRatio;
  return out;
}

/** 評估粒子在當前體積比 J、損傷與相態下的靜水壓力與有效聲速 */
export function evaluateEos(
  J: number,
  mat: MaterialDef,
  bulkModulus: number,
  sensibleEnergy: number,
  gasEnergy: number,
  meltFraction: number,
  vaporFraction: number,
  damage: number,
  interfaceStrengthScale: number,
): EosEvaluation {
  return evaluateEosInto(
    J,
    mat,
    bulkModulus,
    sensibleEnergy,
    gasEnergy,
    meltFraction,
    vaporFraction,
    damage,
    interfaceStrengthScale,
    { pressure: 0, effectiveSoundSpeed: mat.bulkSoundSpeed, tensileOverloadRatio: 0 },
  );
}
