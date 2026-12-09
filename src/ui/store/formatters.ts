import type { ImpactKinematicState, MaterialCategory } from '../../shared';

/** SI 工程單位精密格式化工具（自動對應 ns/µs/ms/s、mm/cm/m、Pa/MPa/GPa、J/kJ/MJ） */

export function formatTimeSI(seconds: number): string {
  const abs = Math.abs(seconds);
  if (abs === 0) return '0.00 µs';
  if (abs < 1e-6) return `${(seconds * 1e9).toFixed(1)} ns`;
  if (abs < 1e-3) return `${(seconds * 1e6).toFixed(2)} µs`;
  if (abs < 1) return `${(seconds * 1e3).toFixed(3)} ms`;
  return `${seconds.toFixed(3)} s`;
}

export function formatLengthSI(meters: number): string {
  const abs = Math.abs(meters);
  if (abs < 0.001) return `${(meters * 1000).toFixed(2)} mm`;
  if (abs < 1) return `${(meters * 1000).toFixed(1)} mm`;
  return `${meters.toFixed(3)} m`;
}

export function formatSpeedSI(mps: number): string {
  const abs = Math.abs(mps);
  if (abs >= 1000) return `${(mps / 1000).toFixed(2)} km/s`;
  if (abs >= 10) return `${mps.toFixed(1)} m/s`;
  return `${mps.toFixed(2)} m/s`;
}

export function formatPressureSI(pa: number): string {
  const abs = Math.abs(pa);
  if (abs >= 1e9) return `${(pa / 1e9).toFixed(2)} GPa`;
  if (abs >= 1e6) return `${(pa / 1e6).toFixed(1)} MPa`;
  if (abs >= 1e3) return `${(pa / 1e3).toFixed(1)} kPa`;
  return `${pa.toFixed(0)} Pa`;
}

export function formatEnergySI(joules: number): string {
  const abs = Math.abs(joules);
  if (abs >= 1e9) return `${(joules / 1e9).toFixed(2)} GJ`;
  if (abs >= 1e6) return `${(joules / 1e6).toFixed(2)} MJ`;
  if (abs >= 1e3) return `${(joules / 1e3).toFixed(2)} kJ`;
  return `${joules.toFixed(1)} J`;
}

export function formatTempSI(kelvin: number): string {
  if (kelvin >= 10000) return `${(kelvin / 1000).toFixed(1)}k K`;
  return `${kelvin.toFixed(0)} K`;
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export const IMPACT_STATE_LABELS: Readonly<Record<ImpactKinematicState, string>> = {
  approaching: '接近中',
  interacting: '劇烈撞擊交互中',
  rebounded: '斜向偏折／反彈',
  arrested: '受阻減速停止',
  passed_through: '穿透通過試件',
  vaporized: '高溫衝擊汽化',
};

export const MATERIAL_CATEGORY_LABELS: Readonly<Record<MaterialCategory, string>> = {
  structural_metal: '結構與航太金屬',
  high_density_metal: '高密度／高延展金屬',
  ceramic_brittle: '陶瓷、纖維與脆性材',
  geological: '地質與行星岩材',
  cushion: '緩衝與壓潰吸能材',
  custom: '使用者自訂材質',
};
