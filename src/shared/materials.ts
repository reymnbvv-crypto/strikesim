import { AMBIENT_TEMPERATURE_DEFAULT, type MaterialDef } from './types';

/**
 * StrikeSim 第一版內建 13 種真實 SI 工程與航太物理材質庫（角色 A 維護，角色 B 唯讀）
 *
 * 數值參考公開材料科學與熱力學文獻（Johnson-Cook 本構參數、衝擊 Hugoniot 數據、NIST 熱物理表），
 * 涵蓋結構金屬、高密度工業金屬、工程陶瓷與脆性材、地質岩石與低速緩衝材。
 */
export const BUILT_IN_MATERIALS: readonly MaterialDef[] = [
  // ==================== 1. 結構與航太金屬（4 種）====================
  {
    id: 'structural_steel',
    name: '高強度結構合金鋼 (AISI 4340)',
    category: 'structural_metal',
    color: '#64748b',
    isBuiltIn: true,
    description: '工程結構與防護板基準材料，強度與延展性均衡。',
    density: 7850,
    youngsModulus: 210e9,
    poissonsRatio: 0.29,
    yieldStrength: 792e6,
    hardeningModulus: 510e6,
    hardeningExponent: 0.26,
    strainRateCoeff: 0.014,
    thermalSofteningExp: 1.03,
    tensileStrength: 2.2e9,
    fractureStrain: 0.85,
    brittleness: 0.15,
    frictionCoeff: 0.25,
    bulkSoundSpeed: 4570,
    hugoniotSlope: 1.49,
    gruneisenGamma: 2.17,
    vaporGamma: 1.4,
    specificHeat: 477,
    thermalConductivity: 45,
    meltingPoint: 1793,
    boilingPoint: 3134,
    latentHeatFusion: 2.47e5,
    latentHeatVaporization: 6.09e6,
    taylorQuinney: 0.9,
  },
  {
    id: 'hardened_tool_steel',
    name: '高硬度硬化工具鋼',
    category: 'structural_metal',
    color: '#475569',
    isBuiltIn: true,
    description: '降伏門檻與表面硬度高於一般結構鋼，但延展性較低、高載下較易脆性剝裂。',
    density: 7850,
    youngsModulus: 212e9,
    poissonsRatio: 0.29,
    yieldStrength: 1450e6,
    hardeningModulus: 420e6,
    hardeningExponent: 0.22,
    strainRateCoeff: 0.012,
    thermalSofteningExp: 1.0,
    tensileStrength: 1.6e9,
    fractureStrain: 0.3,
    brittleness: 0.55,
    frictionCoeff: 0.22,
    bulkSoundSpeed: 4600,
    hugoniotSlope: 1.49,
    gruneisenGamma: 2.17,
    vaporGamma: 1.4,
    specificHeat: 470,
    thermalConductivity: 42,
    meltingPoint: 1770,
    boilingPoint: 3130,
    latentHeatFusion: 2.47e5,
    latentHeatVaporization: 6.09e6,
    taylorQuinney: 0.9,
  },
  {
    id: 'al_6061',
    name: '航太鋁合金 (Al 6061-T6)',
    category: 'structural_metal',
    color: '#cbd5e1',
    isBuiltIn: true,
    description: '航太艙體與太空船 Whipple 微隕石防盾主力材料，低熔點使超高速衝擊易迅速汽化。',
    density: 2700,
    youngsModulus: 69e9,
    poissonsRatio: 0.33,
    yieldStrength: 324e6,
    hardeningModulus: 114e6,
    hardeningExponent: 0.42,
    strainRateCoeff: 0.002,
    thermalSofteningExp: 1.34,
    tensileStrength: 0.95e9,
    fractureStrain: 0.55,
    brittleness: 0.2,
    frictionCoeff: 0.3,
    bulkSoundSpeed: 5328,
    hugoniotSlope: 1.338,
    gruneisenGamma: 2.0,
    vaporGamma: 1.4,
    specificHeat: 896,
    thermalConductivity: 167,
    meltingPoint: 925,
    boilingPoint: 2743,
    latentHeatFusion: 3.97e5,
    latentHeatVaporization: 1.09e7,
    taylorQuinney: 0.9,
  },
  {
    id: 'ti_6al4v',
    name: '航太鈦合金 (Ti-6Al-4V)',
    category: 'structural_metal',
    color: '#94a3b8',
    isBuiltIn: true,
    description: '高比強度、高熔點與低導熱係數，適合耐高溫輕量航太結構實驗。',
    density: 4430,
    youngsModulus: 114e9,
    poissonsRatio: 0.34,
    yieldStrength: 1098e6,
    hardeningModulus: 1092e6,
    hardeningExponent: 0.93,
    strainRateCoeff: 0.014,
    thermalSofteningExp: 1.1,
    tensileStrength: 2.4e9,
    fractureStrain: 0.45,
    brittleness: 0.28,
    frictionCoeff: 0.32,
    bulkSoundSpeed: 5130,
    hugoniotSlope: 1.028,
    gruneisenGamma: 1.23,
    vaporGamma: 1.4,
    specificHeat: 526,
    thermalConductivity: 6.7,
    meltingPoint: 1923,
    boilingPoint: 3560,
    latentHeatFusion: 2.95e5,
    latentHeatVaporization: 8.88e6,
    taylorQuinney: 0.9,
  },

  // ==================== 2. 高密度與高延展工業金屬（2 種）====================
  {
    id: 'tungsten_alloy',
    name: '工業鎢合金 (WHA)',
    category: 'high_density_metal',
    color: '#f59e0b',
    isBuiltIn: true,
    description: '超高密度（17,600 kg/m³）與超高熔點（3,695 K），用於高動能密度實驗試棒與工業配重。',
    density: 17600,
    youngsModulus: 350e9,
    poissonsRatio: 0.28,
    yieldStrength: 1506e6,
    hardeningModulus: 177e6,
    hardeningExponent: 0.12,
    strainRateCoeff: 0.016,
    thermalSofteningExp: 1.0,
    tensileStrength: 2.6e9,
    fractureStrain: 0.35,
    brittleness: 0.35,
    frictionCoeff: 0.2,
    bulkSoundSpeed: 4030,
    hugoniotSlope: 1.237,
    gruneisenGamma: 1.54,
    vaporGamma: 1.4,
    specificHeat: 134,
    thermalConductivity: 110,
    meltingPoint: 3695,
    boilingPoint: 5828,
    latentHeatFusion: 1.92e5,
    latentHeatVaporization: 4.48e6,
    taylorQuinney: 0.9,
  },
  {
    id: 'copper_c110',
    name: '工業純銅 (Copper C11000)',
    category: 'high_density_metal',
    color: '#ea580c',
    isBuiltIn: true,
    description: '高密度、高延展性與極高熱傳導率，Taylor 圓柱塑性撞擊與衝擊熔融經典基準材。',
    density: 8960,
    youngsModulus: 124e9,
    poissonsRatio: 0.34,
    yieldStrength: 90e6,
    hardeningModulus: 292e6,
    hardeningExponent: 0.31,
    strainRateCoeff: 0.025,
    thermalSofteningExp: 1.09,
    tensileStrength: 1.2e9,
    fractureStrain: 1.1,
    brittleness: 0.08,
    frictionCoeff: 0.28,
    bulkSoundSpeed: 3940,
    hugoniotSlope: 1.489,
    gruneisenGamma: 2.02,
    vaporGamma: 1.4,
    specificHeat: 385,
    thermalConductivity: 398,
    meltingPoint: 1358,
    boilingPoint: 2835,
    latentHeatFusion: 2.05e5,
    latentHeatVaporization: 4.73e6,
    taylorQuinney: 0.9,
  },

  // ==================== 3. 陶瓷、複合纖維與脆性材料（4 種）====================
  {
    id: 'sic_ceramic',
    name: '碳化矽工程陶瓷 (SiC)',
    category: 'ceramic_brittle',
    color: '#38bdf8',
    isBuiltIn: true,
    description: '超高抗壓與硬度、低抗拉易脆裂，用於複合結構吸能與耐磨夾層。',
    density: 3150,
    youngsModulus: 410e9,
    poissonsRatio: 0.16,
    yieldStrength: 3500e6,
    hardeningModulus: 150e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.009,
    thermalSofteningExp: 1.0,
    tensileStrength: 0.35e9,
    fractureStrain: 0.03,
    brittleness: 0.95,
    frictionCoeff: 0.35,
    bulkSoundSpeed: 8000,
    hugoniotSlope: 0.95,
    gruneisenGamma: 1.16,
    vaporGamma: 1.35,
    specificHeat: 750,
    thermalConductivity: 120,
    meltingPoint: 3003,
    boilingPoint: 3600,
    latentHeatFusion: 8.0e5,
    latentHeatVaporization: 1.1e7,
    taylorQuinney: 0.85,
  },
  {
    id: 'aramid_composite',
    name: '芳綸複合纖維板 (Aramid)',
    category: 'ceramic_brittle',
    color: '#eab308',
    isBuiltIn: true,
    description: '輕量且具超高抗拉韌性，常作為複合結構背層吸收衝擊能與承接碎裂層。',
    density: 1440,
    youngsModulus: 18e9,
    poissonsRatio: 0.34,
    yieldStrength: 650e6,
    hardeningModulus: 300e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.02,
    thermalSofteningExp: 1.0,
    tensileStrength: 1.8e9,
    fractureStrain: 0.6,
    brittleness: 0.1,
    frictionCoeff: 0.4,
    bulkSoundSpeed: 3600,
    hugoniotSlope: 1.45,
    gruneisenGamma: 0.9,
    vaporGamma: 1.3,
    specificHeat: 1420,
    thermalConductivity: 0.04,
    meltingPoint: 773,
    boilingPoint: 1100,
    latentHeatFusion: 2.0e5,
    latentHeatVaporization: 2.5e6,
    taylorQuinney: 0.85,
  },
  {
    id: 'tempered_glass',
    name: '強化玻璃',
    category: 'ceramic_brittle',
    color: '#67e8f9',
    isBuiltIn: true,
    description: '高抗壓、極低抗拉的經典脆性對照材，呈現明顯裂紋與碎塊分離。',
    density: 2500,
    youngsModulus: 70e9,
    poissonsRatio: 0.22,
    yieldStrength: 900e6,
    hardeningModulus: 0,
    hardeningExponent: 1.0,
    strainRateCoeff: 0.005,
    thermalSofteningExp: 1.0,
    tensileStrength: 0.12e9,
    fractureStrain: 0.015,
    brittleness: 0.98,
    frictionCoeff: 0.25,
    bulkSoundSpeed: 4080,
    hugoniotSlope: 1.0,
    gruneisenGamma: 0.65,
    vaporGamma: 1.35,
    specificHeat: 840,
    thermalConductivity: 1.05,
    meltingPoint: 1673,
    boilingPoint: 2503,
    latentHeatFusion: 1.5e5,
    latentHeatVaporization: 8.5e6,
    taylorQuinney: 0.8,
  },
  {
    id: 'concrete',
    name: '高強土木混凝土',
    category: 'ceramic_brittle',
    color: '#a8a29e',
    isBuiltIn: true,
    description: '高抗壓、極低抗拉，用於建築牆體、橋墩與土木結構耐衝擊模擬。',
    density: 2400,
    youngsModulus: 35e9,
    poissonsRatio: 0.2,
    yieldStrength: 65e6,
    hardeningModulus: 20e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.015,
    thermalSofteningExp: 1.0,
    tensileStrength: 6e6,
    fractureStrain: 0.025,
    brittleness: 0.92,
    frictionCoeff: 0.55,
    bulkSoundSpeed: 2850,
    hugoniotSlope: 1.25,
    gruneisenGamma: 0.85,
    vaporGamma: 1.35,
    specificHeat: 880,
    thermalConductivity: 1.7,
    meltingPoint: 1550,
    boilingPoint: 2800,
    latentHeatFusion: 2.0e5,
    latentHeatVaporization: 6.0e6,
    taylorQuinney: 0.8,
  },

  // ==================== 4. 地質與行星科學材料（1 種）====================
  {
    id: 'granite_rock',
    name: '花崗岩／矽酸鹽岩石',
    category: 'geological',
    color: '#78716c',
    isBuiltIn: true,
    description: '行星科學與小天體超高速撞擊隕石坑模擬之典型地殼矽酸鹽岩材。',
    density: 2680,
    youngsModulus: 55e9,
    poissonsRatio: 0.25,
    yieldStrength: 160e6,
    hardeningModulus: 40e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.012,
    thermalSofteningExp: 1.0,
    tensileStrength: 15e6,
    fractureStrain: 0.02,
    brittleness: 0.94,
    frictionCoeff: 0.6,
    bulkSoundSpeed: 3700,
    hugoniotSlope: 1.35,
    gruneisenGamma: 0.9,
    vaporGamma: 1.33,
    specificHeat: 820,
    thermalConductivity: 2.8,
    meltingPoint: 1523,
    boilingPoint: 3100,
    latentHeatFusion: 4.0e5,
    latentHeatVaporization: 1.05e7,
    taylorQuinney: 0.85,
  },

  // ==================== 5. 低速緩衝與吸能材料（2 種）====================
  {
    id: 'rubber',
    name: '高彈性橡膠',
    category: 'cushion',
    color: '#334155',
    isBuiltIn: true,
    description: '大彈性形變與高回彈，用於工業防撞緩衝墊與彈性減震夾層。',
    density: 1150,
    youngsModulus: 8e6,
    poissonsRatio: 0.44,
    yieldStrength: 12e6,
    hardeningModulus: 5e6,
    hardeningExponent: 0.8,
    strainRateCoeff: 0.01,
    thermalSofteningExp: 1.0,
    tensileStrength: 18e6,
    fractureStrain: 2.5,
    brittleness: 0.05,
    frictionCoeff: 0.7,
    bulkSoundSpeed: 140,
    hugoniotSlope: 1.6,
    gruneisenGamma: 0.9,
    vaporGamma: 1.3,
    specificHeat: 1900,
    thermalConductivity: 0.16,
    meltingPoint: 520,
    boilingPoint: 750,
    latentHeatFusion: 1.2e5,
    latentHeatVaporization: 1.8e6,
    taylorQuinney: 0.85,
  },
  {
    id: 'crush_foam',
    name: '吸能發泡材／輕木',
    category: 'cushion',
    color: '#d97706',
    isBuiltIn: true,
    description: '低密度、低壓潰門檻，適合重力落體撞擊壓潰吸能緩衝實驗。',
    density: 350,
    youngsModulus: 220e6,
    poissonsRatio: 0.25,
    yieldStrength: 1.8e6,
    hardeningModulus: 1.2e6,
    hardeningExponent: 0.6,
    strainRateCoeff: 0.015,
    thermalSofteningExp: 1.0,
    tensileStrength: 1.2e6,
    fractureStrain: 0.75,
    brittleness: 0.25,
    frictionCoeff: 0.5,
    bulkSoundSpeed: 650,
    hugoniotSlope: 1.1,
    gruneisenGamma: 0.5,
    vaporGamma: 1.3,
    specificHeat: 1500,
    thermalConductivity: 0.05,
    meltingPoint: 550,
    boilingPoint: 800,
    latentHeatFusion: 1.5e5,
    latentHeatVaporization: 2.2e6,
    taylorQuinney: 0.85,
  },
];

export const BUILT_IN_MATERIAL_MAP: ReadonlyMap<string, MaterialDef> = new Map(
  BUILT_IN_MATERIALS.map((m) => [m.id, m]),
);

/** 合併內建材質與自訂材質 */
export function resolveMaterials(customMaterials: readonly MaterialDef[] = []): MaterialDef[] {
  const map = new Map<string, MaterialDef>();
  for (const m of BUILT_IN_MATERIALS) {
    map.set(m.id, m);
  }
  for (const m of customMaterials) {
    map.set(m.id, m);
  }
  return Array.from(map.values());
}

/** 檢核材質物理參數合理性，回傳錯誤訊息陣列（空陣列即通過） */
export function validateMaterialDef(mat: MaterialDef): string[] {
  const errors: string[] = [];
  if (!mat.id || typeof mat.id !== 'string') errors.push('材質缺少有效 id');
  if (!mat.name || typeof mat.name !== 'string') errors.push(`材質 ${mat.id} 缺少名稱`);
  if (!(mat.density > 0 && Number.isFinite(mat.density))) errors.push(`${mat.id}: 密度必須 > 0`);
  if (!(mat.youngsModulus > 0 && Number.isFinite(mat.youngsModulus))) {
    errors.push(`${mat.id}: 楊氏模數必須 > 0`);
  }
  if (!(mat.poissonsRatio >= 0 && mat.poissonsRatio < 0.495)) {
    errors.push(`${mat.id}: 蒲松比必須介於 [0, 0.495)`);
  }
  if (!(mat.yieldStrength >= 0 && Number.isFinite(mat.yieldStrength))) {
    errors.push(`${mat.id}: 降伏強度不可為負`);
  }
  if (!(mat.hardeningExponent > 0)) errors.push(`${mat.id}: 硬化指數必須 > 0`);
  if (!(mat.thermalSofteningExp > 0)) errors.push(`${mat.id}: 熱軟化指數必須 > 0`);
  if (!(mat.tensileStrength >= 0)) errors.push(`${mat.id}: 抗拉斷裂強度不可為負`);
  if (!(mat.fractureStrain > 0)) errors.push(`${mat.id}: 斷裂應變必須 > 0`);
  if (!(mat.brittleness >= 0 && mat.brittleness <= 1)) {
    errors.push(`${mat.id}: 脆性指標必須介於 [0, 1]`);
  }
  if (!(mat.frictionCoeff >= 0)) errors.push(`${mat.id}: 摩擦係數不可為負`);
  if (!(mat.bulkSoundSpeed > 0)) errors.push(`${mat.id}: 體積聲速必須 > 0`);
  if (!(mat.hugoniotSlope >= 0)) errors.push(`${mat.id}: Hugoniot 斜率不可為負`);
  if (!(mat.gruneisenGamma >= 0)) errors.push(`${mat.id}: Grüneisen 參數不可為負`);
  if (!(mat.vaporGamma > 1)) errors.push(`${mat.id}: 氣態絕熱指數必須 > 1`);
  if (!(mat.specificHeat > 0)) errors.push(`${mat.id}: 比熱必須 > 0`);
  if (!(mat.thermalConductivity >= 0)) errors.push(`${mat.id}: 熱傳導係數不可為負`);
  if (!(mat.meltingPoint > AMBIENT_TEMPERATURE_DEFAULT)) {
    errors.push(`${mat.id}: 熔點必須高於室溫 (${AMBIENT_TEMPERATURE_DEFAULT} K)`);
  }
  if (!(mat.boilingPoint > mat.meltingPoint)) {
    errors.push(`${mat.id}: 沸點必須高於熔點`);
  }
  if (!(mat.latentHeatFusion >= 0 && mat.latentHeatVaporization >= 0)) {
    errors.push(`${mat.id}: 熔化與汽化潛熱不可為負`);
  }
  if (!(mat.taylorQuinney >= 0 && mat.taylorQuinney <= 1)) {
    errors.push(`${mat.id}: Taylor-Quinney 係數必須介於 [0, 1]`);
  }
  return errors;
}

/** 計算線性彈性拉梅常數與剪切／體積模數（供引擎與測試共用） */
export function computeElasticModuli(mat: MaterialDef): {
  shearModulus: number;
  bulkModulus: number;
  lameLambda: number;
  pWaveSpeed: number;
} {
  const mu = mat.youngsModulus / (2 * (1 + mat.poissonsRatio));
  const K = mat.youngsModulus / (3 * (1 - 2 * mat.poissonsRatio));
  const lambda = K - (2 / 3) * mu;
  const pWaveSpeed = Math.sqrt((K + (4 / 3) * mu) / mat.density);
  return { shearModulus: mu, bulkModulus: K, lameLambda: lambda, pWaveSpeed };
}
