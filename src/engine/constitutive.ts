import { clamp, type MaterialDef } from '../shared';

/**
 * 2D 平面應變 Johnson–Cook 彈塑性本構模型、共旋應力更新與脆性／延性損傷演化模組
 */

export interface DeviatoricStressState {
  sxx: number;
  syy: number;
  sxy: number;
  szz: number;
}

export interface ConstitutiveUpdateResult {
  sxx: number;
  syy: number;
  sxy: number;
  szz: number;
  vonMises: number;
  deltaEpsP: number;
  deltaDamage: number;
  /** 塑性變形功轉化之比內能增量 (J/kg) */
  plasticHeatDeltaE: number;
}

/** 零配置版本：直接傳入偏應力分量與重用 out 物件（供熱迴圈使用） */
export function updateConstitutiveInto(
  prevSxx: number,
  prevSyy: number,
  prevSxy: number,
  prevSzz: number,
  Lxx: number,
  Lxy: number,
  Lyx: number,
  Lyy: number,
  dt: number,
  rho: number,
  mat: MaterialDef,
  shearModulus0: number,
  epsP: number,
  damage: number,
  temperature: number,
  ambientTemp: number,
  meltFraction: number,
  vaporFraction: number,
  tensileOverloadRatio: number,
  interfaceStrengthScale: number,
  hydrostaticPressure: number,
  out: ConstitutiveUpdateResult,
): ConstitutiveUpdateResult {
  const fluidSuppression = (1 - meltFraction) * (1 - vaporFraction);
  const damageSuppression = 1 - damage;
  const effectiveFactor =
    fluidSuppression > 0 && damageSuppression > 0 ? fluidSuppression * damageSuppression : 0;

  if (effectiveFactor <= 1e-4) {
    out.sxx = 0;
    out.syy = 0;
    out.sxy = 0;
    out.szz = 0;
    out.vonMises = 0;
    out.deltaEpsP = 0;
    out.deltaDamage = 0;
    out.plasticHeatDeltaE = 0;
    return out;
  }

  // 1. 客觀共旋修正（微旋轉角跳過三角運算）
  const dTheta = clamp(0.5 * (Lyx - Lxy) * dt, -0.5, 0.5);
  let sxxRot = prevSxx;
  let syyRot = prevSyy;
  let sxyRot = prevSxy;
  if (dTheta > 1e-9 || dTheta < -1e-9) {
    const c2 = Math.cos(2 * dTheta);
    const s2 = Math.sin(2 * dTheta);
    const avgXY = 0.5 * (prevSxx + prevSyy);
    const diffXY = 0.5 * (prevSxx - prevSyy);
    sxxRot = avgXY + diffXY * c2 - prevSxy * s2;
    syyRot = avgXY - diffXY * c2 + prevSxy * s2;
    sxyRot = diffXY * s2 + prevSxy * c2;
  }

  // 2. 2D 平面應變對稱偏應變率
  const Dxy = 0.5 * (Lxy + Lyx);
  const thirdDiv = (Lxx + Lyy) * (1 / 3);
  const dxx = Lxx - thirdDiv;
  const dyy = Lyy - thirdDiv;
  const dzz = -thirdDiv;

  // 3. 試探彈性偏應力
  const gEff = shearModulus0 * effectiveFactor;
  const twoGdt = 2 * gEff * dt;
  let sxx = sxxRot + twoGdt * dxx;
  let syy = syyRot + twoGdt * dyy;
  let szz = prevSzz + twoGdt * dzz;
  let sxy = sxyRot + twoGdt * Dxy;

  const traceAvg = (sxx + syy + szz) * (1 / 3);
  sxx -= traceAvg;
  syy -= traceAvg;
  szz -= traceAvg;

  const sNormSq = sxx * sxx + syy * syy + szz * szz + 2 * sxy * sxy;
  const sigmaEq = Math.sqrt(1.5 * (sNormSq > 0 ? sNormSq : 0));

  // 4. Johnson–Cook 動態降伏強度（零值跳過 Math.pow / Math.log）
  let thermalFactor = 1.0;
  if (temperature > ambientTemp) {
    const tStar = clamp(
      (temperature - ambientTemp) / Math.max(1, mat.meltingPoint - ambientTemp),
      0,
      1,
    );
    thermalFactor =
      tStar >= 1 ? 0 : Math.max(0, 1 - (mat.thermalSofteningExp === 1 ? tStar : Math.pow(tStar, mat.thermalSofteningExp)));
  }

  let rateFactor = 1.0;
  if (mat.strainRateCoeff > 0) {
    const epsDotSq = (2 / 3) * (dxx * dxx + dyy * dyy + dzz * dzz + 2 * Dxy * Dxy);
    if (epsDotSq > 1) {
      rateFactor = 1 + mat.strainRateCoeff * 0.5 * Math.log(epsDotSq);
    }
  }

  const workHardening =
    epsP > 0 && mat.hardeningModulus > 0
      ? mat.yieldStrength + mat.hardeningModulus * Math.pow(epsP, mat.hardeningExponent)
      : mat.yieldStrength;

  const brittlePressureFactor =
    mat.brittleness > 0.5 && hydrostaticPressure < 0
      ? Math.max(0.15, 1 + (hydrostaticPressure / Math.max(1e5, mat.tensileStrength)) * 0.5)
      : 1.0;

  const sigmaY = Math.max(
    0,
    workHardening * rateFactor * thermalFactor * effectiveFactor * interfaceStrengthScale * brittlePressureFactor,
  );

  // 5. von Mises 徑向回映與塑性生熱
  let deltaEpsP = 0;
  let plasticHeatDeltaE = 0;
  let vonMises = sigmaEq;

  if (sigmaEq > sigmaY && sigmaEq > 1e-6 && gEff > 1e-3) {
    const scale = sigmaY / sigmaEq;
    sxx *= scale;
    syy *= scale;
    szz *= scale;
    sxy *= scale;
    vonMises = sigmaY;

    deltaEpsP = (sigmaEq - sigmaY) / (3 * gEff);
    const meanStress = 0.5 * (sigmaEq + sigmaY);
    plasticHeatDeltaE =
      rho > 0 ? Math.max(0, (mat.taylorQuinney * meanStress * deltaEpsP) / rho) : 0;
  }

  // 6. 損傷累積
  let dDamagePlastic = 0;
  if (deltaEpsP > 0) {
    const baseInc = deltaEpsP / Math.max(1e-4, mat.fractureStrain * interfaceStrengthScale);
    dDamagePlastic = baseInc * (1 + 4 * mat.brittleness * damage);
  }

  let dDamageTensile = 0;
  if (tensileOverloadRatio > 0) {
    const rate = 0.15 + 1.65 * mat.brittleness;
    dDamageTensile = Math.min(1, tensileOverloadRatio * rate);
  }

  const deltaDamage = Math.min(1 - damage, dDamagePlastic + dDamageTensile);

  if (damage + deltaDamage >= 0.999) {
    sxx = 0;
    syy = 0;
    szz = 0;
    sxy = 0;
    vonMises = 0;
  }

  out.sxx = sxx;
  out.syy = syy;
  out.sxy = sxy;
  out.szz = szz;
  out.vonMises = vonMises;
  out.deltaEpsP = deltaEpsP;
  out.deltaDamage = deltaDamage;
  out.plasticHeatDeltaE = plasticHeatDeltaE;
  return out;
}

/** 純函式包裝版本 */
export function updateConstitutive(
  prev: DeviatoricStressState,
  Lxx: number,
  Lxy: number,
  Lyx: number,
  Lyy: number,
  dt: number,
  rho: number,
  mat: MaterialDef,
  shearModulus0: number,
  epsP: number,
  damage: number,
  temperature: number,
  ambientTemp: number,
  meltFraction: number,
  vaporFraction: number,
  tensileOverloadRatio: number,
  interfaceStrengthScale: number,
  hydrostaticPressure: number,
): ConstitutiveUpdateResult {
  return updateConstitutiveInto(
    prev.sxx,
    prev.syy,
    prev.sxy,
    prev.szz,
    Lxx,
    Lxy,
    Lyx,
    Lyy,
    dt,
    rho,
    mat,
    shearModulus0,
    epsP,
    damage,
    temperature,
    ambientTemp,
    meltFraction,
    vaporFraction,
    tensileOverloadRatio,
    interfaceStrengthScale,
    hydrostaticPressure,
    {
      sxx: 0,
      syy: 0,
      sxy: 0,
      szz: 0,
      vonMises: 0,
      deltaEpsP: 0,
      deltaDamage: 0,
      plasticHeatDeltaE: 0,
    },
  );
}
