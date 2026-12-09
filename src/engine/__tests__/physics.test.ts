import { describe, expect, it } from 'vitest';
import {
  AMBIENT_TEMPERATURE_DEFAULT,
  BUILT_IN_BLUEPRINTS,
  BUILT_IN_MATERIALS,
  BUILT_IN_MATERIAL_MAP,
  PRESET_SCENES,
  ParticlePhase,
  type EngineInitPayload,
  type ObjectBlueprint,
  type SceneConfig,
} from '../../shared';
import {
  computeEnthalpyThresholds,
  createSimulationEngine,
  evaluateThermalState,
  rasterizeScene,
  recordSimulation,
} from '../index';

function buildPayload(scene: SceneConfig, extraBlueprints: ObjectBlueprint[] = []): EngineInitPayload {
  return {
    scene,
    blueprints: [...BUILT_IN_BLUEPRINTS, ...extraBlueprints],
    materials: [...BUILT_IN_MATERIALS],
  };
}

function assertAllFiniteFrame(frame: ReturnType<ReturnType<typeof createSimulationEngine>['getFrameSnapshot']>) {
  for (let i = 0; i < frame.positions.length; i++) {
    expect(Number.isFinite(frame.positions[i])).toBe(true);
    expect(Number.isFinite(frame.velocities[i])).toBe(true);
  }
  for (let i = 0; i < frame.particleCount; i++) {
    expect(Number.isFinite(frame.temperatures[i])).toBe(true);
    expect(Number.isFinite(frame.pressures[i])).toBe(true);
    expect(Number.isFinite(frame.vonMisesStress[i])).toBe(true);
    expect(Number.isFinite(frame.damages[i])).toBe(true);
    expect(frame.temperatures[i]).toBeGreaterThan(0);
    expect(frame.damages[i]).toBeGreaterThanOrEqual(0);
    expect(frame.damages[i]).toBeLessThanOrEqual(1);
  }
}

describe('1. 向量幾何離散化與固定支撐遮罩', () => {
  it('支援 5 種幾何形狀、zIndex 覆蓋與 subtract 挖空，離散質量符合解析值且 edges 僅固定兩端', () => {
    const bpMulti: ObjectBlueprint = {
      id: 'bp_test_all_shapes',
      name: '全幾何驗證藍圖',
      shapes: [
        {
          id: 'rect_base',
          kind: 'rect',
          materialId: 'structural_steel',
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          width: 0.4,
          height: 0.2,
        },
        {
          id: 'hole_sub',
          kind: 'circle',
          materialId: 'structural_steel',
          operation: 'subtract',
          bonding: 'contact',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 1,
          radiusX: 0.05,
          radiusY: 0.05,
        },
      ],
    };

    const bpOtherShapes: ObjectBlueprint = {
      id: 'bp_test_extra',
      name: '多邊形、漸縮桿與自由形狀',
      shapes: [
        {
          id: 'poly',
          kind: 'polygon',
          materialId: 'al_6061',
          operation: 'add',
          bonding: 'contact',
          x: -0.2,
          y: 0,
          rotation: 0,
          zIndex: 0,
          sides: 6,
          radius: 0.06,
        },
        {
          id: 'rod',
          kind: 'tapered_rod',
          materialId: 'tungsten_alloy',
          operation: 'add',
          bonding: 'contact',
          x: 0.05,
          y: 0,
          rotation: 0,
          zIndex: 1,
          length: 0.2,
          diameter: 0.05,
          noseRatio: 0.4,
          bluntness: 0.5,
        },
        {
          id: 'free',
          kind: 'freeform',
          materialId: 'copper_c110',
          operation: 'add',
          bonding: 'contact',
          x: 0.25,
          y: 0,
          rotation: 0,
          zIndex: 2,
          vertices: [
            { x: -0.05, y: -0.05 },
            { x: 0.06, y: -0.04 },
            { x: 0.02, y: 0.06 },
          ],
        },
      ],
    };

    const scene: SceneConfig = {
      id: 'sc_rast',
      name: '光柵化驗證',
      domain: { width: 1.2, height: 0.8 },
      boundaryCondition: 'open',
      gravity: { enabled: false, x: 0, y: 0 },
      timeMode: 'standard',
      simulation: {
        resolution: 'medium',
        particlesPerCell: 4,
        cflNumber: 0.25,
        totalDuration: 0.001,
        frameInterval: 0.0001,
        ambientTemperature: AMBIENT_TEMPERATURE_DEFAULT,
        enableThermalConduction: false,
        enableRadiationCooling: false,
        sectionThickness: 0.1,
      },
      objects: [
        {
          id: 'inst_hole',
          blueprintId: bpMulti.id,
          label: '挖空鋼板',
          role: 'target',
          position: { x: 0.35, y: 0.4 },
          rotation: 0,
          velocity: { x: 0, y: 0 },
          angularVelocity: 0,
          anchorMode: 'edges',
          alignToVelocity: false,
        },
        {
          id: 'inst_extra',
          blueprintId: bpOtherShapes.id,
          label: '多形狀組',
          role: 'neutral',
          position: { x: 0.85, y: 0.4 },
          rotation: 0,
          velocity: { x: 0, y: 0 },
          angularVelocity: 0,
          anchorMode: 'none',
          alignToVelocity: false,
        },
      ],
    };

    const rast = rasterizeScene(buildPayload(scene, [bpMulti, bpOtherShapes]));
    expect(rast.count).toBeGreaterThan(200);

    // 計算第一個物件（0.4x0.2 減去 r=0.05 圓孔）的總質量與解析值比對
    const steel = BUILT_IN_MATERIAL_MAP.get('structural_steel')!;
    const analyticArea = 0.4 * 0.2 - Math.PI * 0.05 * 0.05;
    const analyticMass = analyticArea * 0.1 * steel.density;

    let obj0Mass = 0;
    let obj0PinnedCount = 0;
    let obj0CenterPinned = 0;
    let obj0Count = 0;
    let holeParticleCount = 0;

    for (let i = 0; i < rast.count; i++) {
      if (rast.objectIndices[i] === 0) {
        obj0Count++;
        obj0Mass += rast.mass[i];
        if (rast.pinned[i] === 1) obj0PinnedCount++;
        const dx = rast.posX[i] - 0.35;
        const dy = rast.posY[i] - 0.4;
        if (Math.hypot(dx, dy) < 0.045) holeParticleCount++;
        if (Math.abs(dx) < 0.08 && rast.pinned[i] === 1) obj0CenterPinned++;
      }
    }

    // 挖空圓孔內絕無粒子
    expect(holeParticleCount).toBe(0);
    // 質量誤差 < 5%
    expect(Math.abs(obj0Mass - analyticMass) / analyticMass).toBeLessThan(0.05);
    // edges 支撐：僅兩端被固定，中央區完全自由
    expect(obj0PinnedCount).toBeGreaterThan(0);
    expect(obj0PinnedCount).toBeLessThan(obj0Count * 0.45);
    expect(obj0CenterPinned).toBe(0);
  });
});

describe('2. 動量／能量守恆與重力開關驗證', () => {
  function makeFreeBlockScene(gravityEnabled: boolean, vx: number, vy: number): SceneConfig {
    return {
      id: 'sc_cons',
      name: '守恆驗證',
      domain: { width: 2.0, height: 2.0 },
      boundaryCondition: 'open',
      gravity: { enabled: gravityEnabled, x: 0, y: -9.81 },
      timeMode: 'standard',
      simulation: {
        resolution: 'custom',
        gridCellsX: 56,
        particlesPerCell: 4,
        cflNumber: 0.25,
        totalDuration: 0.01,
        frameInterval: 0.002,
        ambientTemperature: AMBIENT_TEMPERATURE_DEFAULT,
        enableThermalConduction: false,
        enableRadiationCooling: false,
        sectionThickness: 0.1,
      },
      objects: [
        {
          id: 'blk',
          blueprintId: 'bp_steel_drop_block',
          label: '孤立鋼塊',
          role: 'impactor',
          position: { x: 0.6, y: 1.2 },
          rotation: 0,
          velocity: { x: vx, y: vy },
          angularVelocity: 0,
          anchorMode: 'none',
          alignToVelocity: false,
        },
      ],
    };
  }

  it('無重力下孤立飛體動量與動能守恆誤差 < 1%', () => {
    const engine = createSimulationEngine();
    engine.init(buildPayload(makeFreeBlockScene(false, 120, 35)));
    const t0 = engine.getTelemetry();

    engine.advanceBy(0.003, 5000);
    const t1 = engine.getTelemetry();

    const p0 = Math.hypot(t0.totalMomentumX, t0.totalMomentumY);
    const p1 = Math.hypot(t1.totalMomentumX, t1.totalMomentumY);
    expect(Math.abs(p1 - p0) / p0).toBeLessThan(0.01);
    expect(Math.abs(t1.totalKineticEnergy - t0.totalKineticEnergy) / t0.totalKineticEnergy).toBeLessThan(0.01);
  });

  it('開啟地球重力 (y = -9.81 m/s²) 自由落體質心速度符合解析公式誤差 < 3%', () => {
    const engine = createSimulationEngine();
    const v0y = -2.0;
    engine.init(buildPayload(makeFreeBlockScene(true, 0, v0y)));

    const dtTotal = 0.006;
    engine.advanceBy(dtTotal, 10000);
    const snap = engine.getFrameSnapshot(1);

    let sumVy = 0;
    for (let i = 0; i < snap.particleCount; i++) {
      sumVy += snap.velocities[i * 2 + 1];
    }
    const meanVy = sumVy / snap.particleCount;
    const expectedVy = v0y - 9.81 * snap.time;
    const deltaVy = meanVy - v0y;
    const expectedDeltaVy = -9.81 * snap.time;
    expect(Math.abs(meanVy - expectedVy) / Math.abs(expectedVy)).toBeLessThan(0.03);
    expect(Math.abs(deltaVy - expectedDeltaVy) / Math.abs(expectedDeltaVy)).toBeLessThan(0.03);
  });
});

describe('3. 焓法潛熱相變平台與熱力守恆驗證', () => {
  it('鋁合金比內能跨過熔化潛熱 Lf 與汽化潛熱 Lv 區間時溫度精準持平於 Tm 與 Tb', () => {
    const al = BUILT_IN_MATERIAL_MAP.get('al_6061')!;
    const tAmb = AMBIENT_TEMPERATURE_DEFAULT;
    const th = computeEnthalpyThresholds(al, tAmb);

    // 固態室溫
    const s0 = evaluateThermalState(0, al, th, tAmb, 0);
    expect(s0.phase).toBe(ParticlePhase.SOLID);
    expect(s0.temperature).toBeCloseTo(tAmb, 6);

    // 固態升溫中段
    const sSolidMid = evaluateThermalState(th.e1 * 0.5, al, th, tAmb, 0);
    expect(sSolidMid.phase).toBe(ParticlePhase.SOLID);
    expect(sSolidMid.temperature).toBeCloseTo(tAmb + (al.meltingPoint - tAmb) * 0.5, 4);

    // 熔化潛熱平台起、中、末：溫度必須精準持平於 Tm
    const sMelt1 = evaluateThermalState(th.e1 + al.latentHeatFusion * 0.1, al, th, tAmb, 0);
    const sMelt2 = evaluateThermalState(th.e1 + al.latentHeatFusion * 0.9, al, th, tAmb, 0);
    expect(sMelt1.phase).toBe(ParticlePhase.MELTING);
    expect(sMelt2.phase).toBe(ParticlePhase.MELTING);
    expect(sMelt1.temperature).toBeCloseTo(al.meltingPoint, 8);
    expect(sMelt2.temperature).toBeCloseTo(al.meltingPoint, 8);
    expect(sMelt2.meltFraction).toBeGreaterThan(sMelt1.meltFraction);

    // 液態升溫
    const sLiquid = evaluateThermalState((th.e2 + th.e3) * 0.5, al, th, tAmb, 0);
    expect(sLiquid.phase).toBe(ParticlePhase.LIQUID);
    expect(sLiquid.temperature).toBeGreaterThan(al.meltingPoint);
    expect(sLiquid.temperature).toBeLessThan(al.boilingPoint);

    // 汽化潛熱平台：溫度必須精準持平於 Tb，且氣化分率單調上升並轉為 VAPOR
    const sBoil1 = evaluateThermalState(th.e3 + al.latentHeatVaporization * 0.2, al, th, tAmb, 0);
    const sBoil2 = evaluateThermalState(th.e3 + al.latentHeatVaporization * 0.8, al, th, tAmb, 0);
    expect(sBoil1.temperature).toBeCloseTo(al.boilingPoint, 8);
    expect(sBoil2.temperature).toBeCloseTo(al.boilingPoint, 8);
    expect(sBoil2.vaporFraction).toBeGreaterThan(sBoil1.vaporFraction);
    expect(sBoil2.phase).toBe(ParticlePhase.VAPOR);

    // 超沸點完全氣態
    const excessE = 2e6;
    const sVapor = evaluateThermalState(th.e4 + excessE, al, th, tAmb, 0);
    expect(sVapor.phase).toBe(ParticlePhase.VAPOR);
    expect(sVapor.temperature).toBeCloseTo(al.boilingPoint + excessE / al.specificHeat, 4);
  });
});

describe('4. 脆性斷裂、抗拉截斷與多體斜向接觸防沾黏驗證', () => {
  it('高速鋼球撞擊強化玻璃板產生實質脆性損傷與抗拉截斷', () => {
    const bpGlassPlate: ObjectBlueprint = {
      id: 'bp_glass_plate',
      name: '強化玻璃測試板',
      shapes: [
        {
          id: 'g1',
          kind: 'rect',
          materialId: 'tempered_glass',
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          width: 0.06,
          height: 0.4,
        },
      ],
    };
    const bpBall: ObjectBlueprint = {
      id: 'bp_steel_ball',
      name: '測試鋼球',
      shapes: [
        {
          id: 'b1',
          kind: 'circle',
          materialId: 'structural_steel',
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          radiusX: 0.035,
          radiusY: 0.035,
        },
      ],
    };

    const scene: SceneConfig = {
      id: 'sc_brittle',
      name: '脆性斷裂測試',
      domain: { width: 0.8, height: 0.5 },
      boundaryCondition: 'open',
      gravity: { enabled: false, x: 0, y: 0 },
      timeMode: 'standard',
      simulation: {
        resolution: 'custom',
        gridCellsX: 72,
        particlesPerCell: 4,
        cflNumber: 0.25,
        totalDuration: 0.0005,
        frameInterval: 0.00005,
        ambientTemperature: AMBIENT_TEMPERATURE_DEFAULT,
        enableThermalConduction: true,
        enableRadiationCooling: false,
        sectionThickness: 0.05,
      },
      objects: [
        {
          id: 'imp',
          blueprintId: bpBall.id,
          label: '鋼球',
          role: 'impactor',
          position: { x: 0.25, y: 0.25 },
          rotation: 0,
          velocity: { x: 600, y: 0 },
          angularVelocity: 0,
          anchorMode: 'none',
          alignToVelocity: false,
        },
        {
          id: 'tgt',
          blueprintId: bpGlassPlate.id,
          label: '玻璃板',
          role: 'target',
          position: { x: 0.42, y: 0.25 },
          rotation: 0,
          velocity: { x: 0, y: 0 },
          angularVelocity: 0,
          anchorMode: 'edges',
          alignToVelocity: false,
        },
      ],
    };

    const res = recordSimulation(buildPayload(scene, [bpGlassPlate, bpBall]));
    const last = res.frames[res.frames.length - 1];
    assertAllFiniteFrame(last);
    expect(last.telemetry.damagedFraction).toBeGreaterThan(0.05);

    // 確認所有玻璃粒子承受之拉應力（負壓力）未超過抗拉上限
    const glass = BUILT_IN_MATERIAL_MAP.get('tempered_glass')!;
    const glassIdx = res.info.materialPalette.findIndex((m) => m.id === 'tempered_glass');
    for (let i = 0; i < last.particleCount; i++) {
      if (last.materialIndices[i] === glassIdx) {
        expect(last.pressures[i]).toBeGreaterThanOrEqual(-glass.tensileStrength * 1.01);
      }
    }
  });

  it('60° 傾斜鋼板低中速撞擊呈現明顯斜向偏折與分離（無虛假沾黏）', () => {
    const bpBall: ObjectBlueprint = {
      id: 'bp_oblique_ball',
      name: '斜向鋼球',
      shapes: [
        {
          id: 'ob1',
          kind: 'circle',
          materialId: 'structural_steel',
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          radiusX: 0.04,
          radiusY: 0.04,
        },
      ],
    };

    const scene: SceneConfig = {
      id: 'sc_oblique',
      name: '斜向偏折測試',
      domain: { width: 1.2, height: 0.8 },
      boundaryCondition: 'open',
      gravity: { enabled: false, x: 0, y: 0 },
      timeMode: 'standard',
      simulation: {
        resolution: 'custom',
        gridCellsX: 72,
        particlesPerCell: 4,
        cflNumber: 0.25,
        totalDuration: 0.0012,
        frameInterval: 0.0001,
        ambientTemperature: AMBIENT_TEMPERATURE_DEFAULT,
        enableThermalConduction: false,
        enableRadiationCooling: false,
        sectionThickness: 0.05,
      },
      objects: [
        {
          id: 'imp',
          blueprintId: bpBall.id,
          label: '測試球',
          role: 'impactor',
          position: { x: 0.35, y: 0.4 },
          rotation: 0,
          velocity: { x: 450, y: 0 },
          angularVelocity: 0,
          anchorMode: 'none',
          alignToVelocity: false,
        },
        {
          id: 'plate',
          blueprintId: 'bp_steel_plate',
          label: '60° 傾斜結構鋼板',
          role: 'target',
          position: { x: 0.72, y: 0.4 },
          rotation: Math.PI / 3,
          velocity: { x: 0, y: 0 },
          angularVelocity: 0,
          anchorMode: 'fixed_all',
          alignToVelocity: false,
        },
      ],
    };

    const res = recordSimulation(buildPayload(scene, [bpBall]));
    const maxDeflection = Math.max(...res.frames.map((f) => f.telemetry.deflectionAngleDeg));
    const last = res.frames[res.frames.length - 1];
    assertAllFiniteFrame(last);
    // 撞擊斜板後應出現顯著偏折角且仍保有切向滑動動能（未被黏死）
    expect(maxDeflection).toBeGreaterThan(15);
    expect(last.telemetry.impactorCurrentSpeed).toBeGreaterThan(50);
  });
});

describe('5. 超高速 (100 km/s) Whipple 太空防盾衝擊汽化與超級微秒模式', () => {
  it('真實執行 PRESET_SCENES[1] (100 km/s)：奈秒級 CFL 穩定、突破沸點並產生汽化氣團', () => {
    const presetWhipple = PRESET_SCENES[1];
    const testScene: SceneConfig = {
      ...presetWhipple,
      simulation: {
        ...presetWhipple.simulation,
        resolution: 'custom',
        gridCellsX: 80,
      },
    };

    const res = recordSimulation(buildPayload(testScene));
    expect(res.cancelled).toBe(false);
    expect(res.info.recommendedTimeMode).toBe('hyper_us');
    expect(res.frames.length).toBeGreaterThan(20);

    const al = BUILT_IN_MATERIAL_MAP.get('al_6061')!;
    let minDt = Infinity;
    let peakTemp = 0;
    let peakVaporFrac = 0;

    for (const f of res.frames) {
      assertAllFiniteFrame(f);
      if (f.lastDt < minDt) minDt = f.lastDt;
      if (f.telemetry.maxTemperature > peakTemp) peakTemp = f.telemetry.maxTemperature;
      if (f.telemetry.vaporizedFraction > peakVaporFrac) {
        peakVaporFrac = f.telemetry.vaporizedFraction;
      }
    }

    // 100 km/s 下 CFL 步長自動降至亞微秒／奈秒級
    expect(minDt).toBeLessThan(1e-6);
    // 衝擊加熱必須突破鋁沸點並產生真實汽化相態
    expect(peakTemp).toBeGreaterThan(al.boilingPoint);
    expect(peakVaporFrac).toBeGreaterThan(0.01);
  });
});

describe('6. 全部 4 組預設場景端對端錄製、獨立快照、重置決定性與中止控制', () => {
  it.each(PRESET_SCENES)('實跑預設場景 $id：全程無 NaN、時間遞增、快照緩衝區隔離且物理反應合理', (baseScene) => {
    const scene: SceneConfig = {
      ...baseScene,
      simulation: {
        ...baseScene.simulation,
        resolution: 'custom',
        gridCellsX: 56,
        frameInterval: baseScene.simulation.totalDuration / 14,
      },
    };

    const res = recordSimulation(buildPayload(scene), { maxFrames: 25, maxSubstepsPerFrame: 8000 });
    expect(res.cancelled).toBe(false);
    expect(res.frames.length).toBeGreaterThanOrEqual(8);

    for (let i = 0; i < res.frames.length; i++) {
      const f = res.frames[i];
      assertAllFiniteFrame(f);
      if (i > 0) {
        expect(f.time).toBeGreaterThan(res.frames[i - 1].time);
      }
    }

    // 確認 FrameData TypedArray 皆為獨立複本（改寫第 0 幀不可影響第 1 幀）
    const savedX = res.frames[1].positions[0];
    res.frames[0].positions[0] = -99999;
    expect(res.frames[1].positions[0]).toBe(savedX);

    const peakTransfer = Math.max(...res.frames.map((f) => f.telemetry.energyTransferRatio));
    const peakTemp = Math.max(...res.frames.map((f) => f.telemetry.maxTemperature));
    const peakDamage = Math.max(...res.frames.map((f) => f.telemetry.damagedFraction));
    const peakMeltOrVapor = Math.max(
      ...res.frames.map((f) => f.telemetry.meltedFraction + f.telemetry.vaporizedFraction),
    );

    expect(peakTransfer, `${scene.id} 應發生實質撞擊能量傳遞`).toBeGreaterThan(0.02);

    if (scene.id === 'preset_rod_composite_60') {
      expect(peakDamage).toBeGreaterThan(0.01);
      expect(peakTemp).toBeGreaterThan(AMBIENT_TEMPERATURE_DEFAULT + 20);
    } else if (scene.id === 'preset_whipple_100kms') {
      expect(peakTemp).toBeGreaterThan(2743);
      expect(peakMeltOrVapor).toBeGreaterThan(0.01);
    } else if (scene.id === 'preset_gravity_drop') {
      const last = res.frames[res.frames.length - 1];
      for (let p = 0; p < last.particleCount; p++) {
        if (last.activeMask[p] === 1) {
          expect(last.positions[p * 2 + 1]).toBeGreaterThanOrEqual(0);
        }
      }
    } else if (scene.id === 'preset_hyper_crater_20kms') {
      const copper = BUILT_IN_MATERIAL_MAP.get('copper_c110')!;
      expect(peakTemp).toBeGreaterThan(copper.meltingPoint);
      expect(peakMeltOrVapor).toBeGreaterThan(0.005);
      expect(peakDamage).toBeGreaterThan(0.01);
    }
  });

  it('engine.reset() 具決定性可重現，且 recordSimulation 的 shouldCancel 可即時安全中止', () => {
    const baseScene: SceneConfig = {
      ...PRESET_SCENES[0],
      simulation: {
        ...PRESET_SCENES[0].simulation,
        resolution: 'custom',
        gridCellsX: 48,
      },
    };
    const payload = buildPayload(baseScene);

    const engine = createSimulationEngine();
    engine.init(payload);
    engine.advanceBy(0.0001, 2000);
    const run1 = engine.getFrameSnapshot(1);

    engine.reset();
    expect(engine.getTime()).toBe(0);
    engine.advanceBy(0.0001, 2000);
    const run2 = engine.getFrameSnapshot(1);

    expect(run2.time).toBe(run1.time);
    expect(run2.positions[0]).toBe(run1.positions[0]);
    expect(run2.telemetry.totalKineticEnergy).toBe(run1.telemetry.totalKineticEnergy);

    // 驗證中途取消控制
    let seen = 0;
    const cancelledRes = recordSimulation(payload, {
      onFrame: () => {
        seen++;
      },
      shouldCancel: () => seen >= 3,
    });
    expect(cancelledRes.cancelled).toBe(true);
    expect(cancelledRes.frames.length).toBe(3);
  });
});
