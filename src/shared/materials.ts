import { AMBIENT_TEMPERATURE_DEFAULT, type MaterialDef } from './types';

/**
 * StrikeSim 第一版內建 13 種真實 SI 物理材質庫（角色 A 維護，角色 B 唯讀）
 *
 * 數值參考公開工程／彈道文獻（Johnson-Cook、LASL Shock Hugoniot、NIST 熱物理數據），
 * 並確保體積模數、聲速、熔沸點與潛熱在全速域（10 m/s ~ 150 km/s）下具備熱力學一致性。
 */
export const BUILT_IN_MATERIALS: readonly MaterialDef[] = [
  // ==================== 1. 裝甲與結構金屬（4 種）====================
  {
    id: 'rha_steel',
    name: '滾壓均質裝甲鋼 (RHA)',
    category: 'armor_metal',
    color: '#64748b',
    isBuiltIn: true,
    description: '坦克主裝甲標準基準材料，強度與延展性均衡。',
    density: 7850,
    youngsModulus: 210e9,
    poissonsRatio: 0.29,
    yieldStrength: 792e6,
    hardeningModulus: 510e6,
    hardeningExponent: 0.26,
    strainRateCoeff: 0.014,
    thermalSofteningExp: 1.03,
    spallStrength: 2.2e9,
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
    id: 'hha_steel',
    name: '高硬度裝甲鋼 (HHA)',
    category: 'armor_metal',
    color: '#475569',
    isBuiltIn: true,
    description: '硬度與降伏門檻高於 RHA，但韌性較低、高速受擊較易產生背面崩落破片。',
    density: 7850,
    youngsModulus: 212e9,
    poissonsRatio: 0.29,
    yieldStrength: 1450e6,
    hardeningModulus: 420e6,
    hardeningExponent: 0.22,
    strainRateCoeff: 0.012,
    thermalSofteningExp: 1.0,
    spallStrength: 1.6e9,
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
    category: 'armor_metal',
    color: '#cbd5e1',
    isBuiltIn: true,
    description: '輕量化裝甲與太空 Whipple 防盾主力，低熔點使極高速撞擊易迅速汽化。',
    density: 2700,
    youngsModulus: 69e9,
    poissonsRatio: 0.33,
    yieldStrength: 324e6,
    hardeningModulus: 114e6,
    hardeningExponent: 0.42,
    strainRateCoeff: 0.002,
    thermalSofteningExp: 1.34,
    spallStrength: 0.95e9,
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
    name: '鈦合金 (Ti-6Al-4V)',
    category: 'armor_metal',
    color: '#94a3b8',
    isBuiltIn: true,
    description: '高比強度、高熔點航太與輕量化耐溫裝甲材料。',
    density: 4430,
    youngsModulus: 114e9,
    poissonsRatio: 0.34,
    yieldStrength: 1098e6,
    hardeningModulus: 1092e6,
    hardeningExponent: 0.93,
    strainRateCoeff: 0.014,
    thermalSofteningExp: 1.1,
    spallStrength: 2.4e9,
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

  // ==================== 2. 高密度穿甲彈芯（2 種）====================
  {
    id: 'tungsten_alloy',
    name: '鎢合金 (WHA)',
    category: 'penetrator',
    color: '#f59e0b',
    isBuiltIn: true,
    description: '極高密度（17,600 kg/m³）與超高熔點，現代 APFSDS 穿甲彈芯主力。',
    density: 17600,
    youngsModulus: 350e9,
    poissonsRatio: 0.28,
    yieldStrength: 1506e6,
    hardeningModulus: 177e6,
    hardeningExponent: 0.12,
    strainRateCoeff: 0.016,
    thermalSofteningExp: 1.0,
    spallStrength: 2.6e9,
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
    id: 'depleted_uranium',
    name: '貧鈾合金 (DU)',
    category: 'penetrator',
    color: '#84cc16',
    isBuiltIn: true,
    description: '極高密度與低熱軟化門檻，高速貫穿時具絕熱剪切自銳效應。',
    density: 19050,
    youngsModulus: 175e9,
    poissonsRatio: 0.23,
    yieldStrength: 1079e6,
    hardeningModulus: 1120e6,
    hardeningExponent: 0.25,
    strainRateCoeff: 0.007,
    thermalSofteningExp: 0.72,
    spallStrength: 1.8e9,
    fractureStrain: 0.4,
    brittleness: 0.3,
    frictionCoeff: 0.22,
    bulkSoundSpeed: 2487,
    hugoniotSlope: 1.5,
    gruneisenGamma: 2.0,
    vaporGamma: 1.4,
    specificHeat: 117,
    thermalConductivity: 27.5,
    meltingPoint: 1405,
    boilingPoint: 4404,
    latentHeatFusion: 3.84e4,
    latentHeatVaporization: 1.75e6,
    taylorQuinney: 0.92,
  },

  // ==================== 3. 陶瓷、脆性與防崩落複合層（4 種）====================
  {
    id: 'sic_ceramic',
    name: '碳化矽陶瓷 (SiC)',
    category: 'ceramic_brittle',
    color: '#38bdf8',
    isBuiltIn: true,
    description: '超高抗壓與硬度、低抗拉易脆裂，用於複合裝甲夾層磨耗與震碎彈芯。',
    density: 3150,
    youngsModulus: 410e9,
    poissonsRatio: 0.16,
    yieldStrength: 3500e6,
    hardeningModulus: 150e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.009,
    thermalSofteningExp: 1.0,
    spallStrength: 0.35e9,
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
    id: 'kevlar',
    name: '凱夫勒防彈纖維 (Kevlar)',
    category: 'ceramic_brittle',
    color: '#eab308',
    isBuiltIn: true,
    description: '輕量、高抗拉韌性，適合裝甲內側作為防崩落內襯 (Spall Liner) 捕捉破片。',
    density: 1440,
    youngsModulus: 18e9,
    poissonsRatio: 0.34,
    yieldStrength: 650e6,
    hardeningModulus: 300e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.02,
    thermalSofteningExp: 1.0,
    spallStrength: 1.8e9,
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
    description: '高抗壓、極低抗拉的經典脆性對照材，呈現明顯碎裂與破片飛散。',
    density: 2500,
    youngsModulus: 70e9,
    poissonsRatio: 0.22,
    yieldStrength: 900e6,
    hardeningModulus: 0,
    hardeningExponent: 1.0,
    strainRateCoeff: 0.005,
    thermalSofteningExp: 1.0,
    spallStrength: 0.12e9,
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
    name: '高強混凝土',
    category: 'ceramic_brittle',
    color: '#a8a29e',
    isBuiltIn: true,
    description: '高抗壓、極低抗拉，用於碉堡工事與建築結構牆體靶材。',
    density: 2400,
    youngsModulus: 35e9,
    poissonsRatio: 0.2,
    yieldStrength: 65e6,
    hardeningModulus: 20e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.015,
    thermalSofteningExp: 1.0,
    spallStrength: 6e6,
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

  // ==================== 4. 低速緩衝與吸能材料（2 種）====================
  {
    id: 'rubber',
    name: '高彈性橡膠',
    category: 'cushion',
    color: '#334155',
    isBuiltIn: true,
    description: '大彈性形變與高回彈，用於低速緩衝結構與 NERA 非爆炸反應裝甲夾層。',
    density: 1150,
    youngsModulus: 8e6,
    poissonsRatio: 0.44,
    yieldStrength: 12e6,
    hardeningModulus: 5e6,
    hardeningExponent: 0.8,
    strainRateCoeff: 0.01,
    thermalSofteningExp: 1.0,
    spallStrength: 18e6,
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
    spallStrength: 1.2e6,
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

  // ==================== 5. 含能爆炸材料（1 種，V1 首版內建）====================
  {
    id: 'c4_explosive',
    name: '軍用高爆炸藥 (C-4/RDX)',
    category: 'energetic',
    color: '#ef4444',
    isBuiltIn: true,
    description: '受高壓衝擊或高溫觸發起爆並釋放化學能轉為高壓膨脹氣雲（ERA／HE 核心）。',
    density: 1600,
    youngsModulus: 4.5e9,
    poissonsRatio: 0.35,
    yieldStrength: 25e6,
    hardeningModulus: 10e6,
    hardeningExponent: 0.5,
    strainRateCoeff: 0.01,
    thermalSofteningExp: 1.0,
    spallStrength: 12e6,
    fractureStrain: 0.4,
    brittleness: 0.2,
    frictionCoeff: 0.35,
    bulkSoundSpeed: 1770,
    hugoniotSlope: 1.8,
    gruneisenGamma: 0.9,
    vaporGamma: 1.4,
    specificHeat: 1250,
    thermalConductivity: 0.25,
    meltingPoint: 478,
    boilingPoint: 650,
    latentHeatFusion: 1.6e5,
    latentHeatVaporization: 1.2e6,
    taylorQuinney: 0.9,
    energetic: {
      detonationPressure: 1.5e9,
      detonationTemp: 550,
      specificEnergy: 5.8e6,
      detonationVelocity: 8090,
      gasGamma: 1.4,
      burnTime: 2e-6,
    },
  },
];

export const BUILT_IN_MATERIAL_MAP: ReadonlyMap<string, MaterialDef> = new Map(
  BUILT_IN_MATERIALS.map((m) => [m.id, m]),
);

/** 合併內建材質與自訂材質（自訂材質不可覆寫內建 ID，若同 ID 則以客製覆寫副檔為準） */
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
  if (!(mat.spallStrength >= 0)) errors.push(`${mat.id}: 崩落抗拉強度不可為負`);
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
  if (mat.energetic) {
    const e = mat.energetic;
    if (!(e.detonationPressure > 0)) errors.push(`${mat.id}: 起爆壓力門檻必須 > 0`);
    if (!(e.detonationTemp > AMBIENT_TEMPERATURE_DEFAULT)) {
      errors.push(`${mat.id}: 起爆溫度門檻必須高於室溫`);
    }
    if (!(e.specificEnergy > 0)) errors.push(`${mat.id}: 爆炸釋能必須 > 0`);
    if (!(e.detonationVelocity > 0)) errors.push(`${mat.id}: 爆轟波速必須 > 0`);
    if (!(e.gasGamma > 1)) errors.push(`${mat.id}: 爆轟氣體絕熱指數必須 > 1`);
    if (!(e.burnTime > 0)) errors.push(`${mat.id}: 燃燒釋能時間必須 > 0`);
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
