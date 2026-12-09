import { ParticlePhase, clamp, type MaterialDef, type VisualizationMode } from '../shared';

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) / 255,
      parseInt(clean[1] + clean[1], 16) / 255,
      parseInt(clean[2] + clean[2], 16) / 255,
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [0.58, 0.64, 0.72];
}

function lerp3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  out: Float32Array,
  offset: number,
  alpha: number,
): void {
  out[offset] = a[0] + (b[0] - a[0]) * t;
  out[offset + 1] = a[1] + (b[1] - a[1]) * t;
  out[offset + 2] = a[2] + (b[2] - a[2]) * t;
  out[offset + 3] = alpha;
}

/** 黑體輻射色溫對應表（深藍冷端 -> 暗紅 -> 亮橘 -> 熾黃 -> 電漿白藍） */
const BLACKBODY_STOPS: ReadonlyArray<readonly [number, number, number]> = [
  [0.07, 0.12, 0.22], // 0.00: 室溫 293 K
  [0.24, 0.09, 0.14], // 0.20: ~600 K
  [0.72, 0.15, 0.08], // 0.40: ~1100 K 暗紅
  [0.97, 0.45, 0.09], // 0.60: ~2000 K 亮橘
  [0.99, 0.88, 0.34], // 0.80: ~4000 K 熾黃
  [0.92, 0.98, 1.0],  // 1.00: >10000 K 電漿白藍
];

/** 應力雲圖色帶（深石板 -> 藍綠 -> 翡翠 -> 琥珀 -> 緋紅，零紫色） */
const STRESS_STOPS: ReadonlyArray<readonly [number, number, number]> = [
  [0.08, 0.14, 0.21],
  [0.06, 0.48, 0.62],
  [0.14, 0.76, 0.56],
  [0.96, 0.72, 0.14],
  [0.94, 0.22, 0.22],
];

/** 速度場色帶（深海藍 -> 青藍 -> 嫩綠 -> 亮黃） */
const VELOCITY_STOPS: ReadonlyArray<readonly [number, number, number]> = [
  [0.08, 0.14, 0.24],
  [0.05, 0.52, 0.78],
  [0.18, 0.82, 0.72],
  [0.98, 0.88, 0.28],
];

function sampleRamp(
  stops: ReadonlyArray<readonly [number, number, number]>,
  t: number,
  out: Float32Array,
  offset: number,
  alpha: number,
): void {
  const u = clamp(t, 0, 1) * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(u));
  const frac = u - idx;
  lerp3(stops[idx], stops[idx + 1], frac, out, offset, alpha);
}

/**
 * 依據所選科學視覺化視圖，批次計算所有粒子之 RGBA (0..1) 渲染顏色（零 GC 熱路徑）
 */
export function computeParticleColors(
  mode: VisualizationMode,
  particleCount: number,
  palette: readonly MaterialDef[],
  materialIndices: Uint16Array,
  temperatures: Float32Array,
  vonMisesStress: Float32Array,
  velocities: Float32Array,
  damages: Float32Array,
  phases: Uint8Array,
  activeMask: Uint8Array,
  scaleMaxStress: number,
  scaleMaxSpeed: number,
  scaleMaxTemp: number,
  ambientTemp: number,
  outRgba: Float32Array,
): void {
  const paletteRgb = palette.map((m) => hexToRgbNorm(m.color));
  const safeMaxStress = Math.max(1e6, scaleMaxStress);
  const safeMaxSpeed = Math.max(10, scaleMaxSpeed);
  const logTempSpan = Math.log1p(Math.max(500, scaleMaxTemp - ambientTemp));

  for (let i = 0; i < particleCount; i++) {
    const o4 = i * 4;
    if (activeMask[i] === 0) {
      outRgba[o4] = 0;
      outRgba[o4 + 1] = 0;
      outRgba[o4 + 2] = 0;
      outRgba[o4 + 3] = 0;
      continue;
    }

    const phase = phases[i];
    const dmg = damages[i];
    const temp = temperatures[i];

    if (mode === 'material') {
      const mIdx = materialIndices[i];
      const base = paletteRgb[mIdx] ?? [0.6, 0.65, 0.72];

      if (phase === ParticlePhase.VAPOR) {
        // 汽化高溫電漿氣雲：熾熱白藍＋高明度半透明光暈
        const hotT = clamp((temp - 1500) / 8000, 0, 1);
        outRgba[o4] = 0.72 + 0.28 * hotT;
        outRgba[o4 + 1] = 0.88 + 0.12 * hotT;
        outRgba[o4 + 2] = 1.0;
        outRgba[o4 + 3] = 0.82;
      } else {
        // 固態／受損／液態：原色受損傷暗化，並於 > 750 K 疊加真實黑體白熾發光
        const crackDarken = 1 - 0.42 * dmg;
        let r = base[0] * crackDarken;
        let g = base[1] * crackDarken;
        let b = base[2] * crackDarken;

        if (temp > 750 || phase === ParticlePhase.MELTING || phase === ParticlePhase.LIQUID) {
          const glow = clamp((temp - 700) / 2800, 0, 1);
          const glowR = Math.min(1, glow * 1.9);
          const glowG = clamp((glow - 0.22) * 1.5, 0, 1);
          const glowB = clamp((glow - 0.62) * 2.2, 0, 1);
          r = r * (1 - glow * 0.7) + glowR * 0.95;
          g = g * (1 - glow * 0.7) + glowG * 0.9;
          b = b * (1 - glow * 0.7) + glowB * 0.95;
        }

        outRgba[o4] = clamp(r, 0, 1);
        outRgba[o4 + 1] = clamp(g, 0, 1);
        outRgba[o4 + 2] = clamp(b, 0, 1);
        outRgba[o4 + 3] = 1.0;
      }
    } else if (mode === 'temperature') {
      const dt = Math.max(0, temp - ambientTemp);
      const tNorm = Math.log1p(dt) / logTempSpan;
      sampleRamp(BLACKBODY_STOPS, tNorm, outRgba, o4, phase === ParticlePhase.VAPOR ? 0.88 : 1.0);
    } else if (mode === 'stress') {
      const sNorm = Math.sqrt(clamp(vonMisesStress[i] / safeMaxStress, 0, 1));
      sampleRamp(STRESS_STOPS, sNorm, outRgba, o4, phase === ParticlePhase.VAPOR ? 0.55 : 1.0);
    } else if (mode === 'velocity') {
      const vx = velocities[i * 2];
      const vy = velocities[i * 2 + 1];
      const spd = Math.sqrt(vx * vx + vy * vy);
      const vNorm = clamp(spd / safeMaxSpeed, 0, 1);
      sampleRamp(VELOCITY_STOPS, vNorm, outRgba, o4, phase === ParticlePhase.VAPOR ? 0.85 : 1.0);
    } else {
      // 'phase_damage'：五態與損傷清晰分類
      if (phase === ParticlePhase.VAPOR) {
        outRgba[o4] = 0.52;
        outRgba[o4 + 1] = 0.89;
        outRgba[o4 + 2] = 0.99;
        outRgba[o4 + 3] = 0.85;
      } else if (phase === ParticlePhase.LIQUID) {
        outRgba[o4] = 0.98;
        outRgba[o4 + 1] = 0.44;
        outRgba[o4 + 2] = 0.52;
        outRgba[o4 + 3] = 1.0;
      } else if (phase === ParticlePhase.MELTING) {
        outRgba[o4] = 0.98;
        outRgba[o4 + 1] = 0.8;
        outRgba[o4 + 2] = 0.08;
        outRgba[o4 + 3] = 1.0;
      } else if (phase === ParticlePhase.DAMAGED || dmg >= 0.85) {
        outRgba[o4] = 0.94;
        outRgba[o4 + 1] = 0.27;
        outRgba[o4 + 2] = 0.27;
        outRgba[o4 + 3] = 1.0;
      } else if (dmg > 0.08) {
        // 局部累積損傷（由冷鋼青漸變至警戒琥珀）
        const k = clamp(dmg / 0.85, 0, 1);
        outRgba[o4] = 0.28 + 0.68 * k;
        outRgba[o4 + 1] = 0.42 + 0.22 * k;
        outRgba[o4 + 2] = 0.56 * (1 - k) + 0.08 * k;
        outRgba[o4 + 3] = 1.0;
      } else {
        // 完整無損固態
        outRgba[o4] = 0.28;
        outRgba[o4 + 1] = 0.42;
        outRgba[o4 + 2] = 0.56;
        outRgba[o4 + 3] = 1.0;
      }
    }
  }
}

export const VISUALIZATION_LABELS: Readonly<Record<VisualizationMode, string>> = {
  material: '材質與高溫發光',
  temperature: '溫度黑體輻射',
  stress: 'von Mises 應力波',
  velocity: '速度場熱圖',
  phase_damage: '相態與損傷裂紋',
};
