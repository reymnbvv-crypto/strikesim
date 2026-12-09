import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_BLUEPRINTS,
  BUILT_IN_BLUEPRINT_MAP,
  BUILT_IN_MATERIALS,
  PRESET_SCENES,
  ParticlePhase,
  computeAimVelocity,
  computeElasticModuli,
  computeImpactAngleDeg,
  computeInstanceWorldBounds,
  evaluateBlueprintAtPoint,
  evalTaperedHalfWidth,
  parseObjectSaveFile,
  parseSceneSaveFile,
  resolveMaterials,
  serializeObjectSaveFile,
  serializeSceneSaveFile,
  validateMaterialDef,
  type MaterialDef,
  type ObjectBlueprint,
} from '../index';

describe('StrikeSim 共用工程材質庫 (13 種 SI 材質)', () => {
  it('內建 13 種材質且 ID 唯一、全部通過物理合理性檢核，相態常數可跨檔存取', () => {
    expect(BUILT_IN_MATERIALS).toHaveLength(13);
    expect(ParticlePhase.SOLID).toBe(0);
    expect(ParticlePhase.MELTING).toBe(2);
    expect(ParticlePhase.LIQUID).toBe(3);
    expect(ParticlePhase.VAPOR).toBe(4);
    const ids = new Set(BUILT_IN_MATERIALS.map((m) => m.id));
    expect(ids.size).toBe(13);

    for (const mat of BUILT_IN_MATERIALS) {
      expect(validateMaterialDef(mat)).toEqual([]);
      const moduli = computeElasticModuli(mat);
      expect(moduli.bulkModulus).toBeGreaterThan(0);
      expect(moduli.shearModulus).toBeGreaterThan(0);
      expect(moduli.pWaveSpeed).toBeGreaterThan(0);
    }
  });

  it('涵蓋結構金屬、航太鋁合金、工程陶瓷、花崗岩與低速緩衝材', () => {
    const ids = new Set(BUILT_IN_MATERIALS.map((m) => m.id));
    expect(ids.has('structural_steel')).toBe(true);
    expect(ids.has('al_6061')).toBe(true);
    expect(ids.has('sic_ceramic')).toBe(true);
    expect(ids.has('granite_rock')).toBe(true);
    expect(ids.has('rubber')).toBe(true);
    expect(ids.has('crush_foam')).toBe(true);
  });
});

describe('向量幾何數學與瞄準工具', () => {
  it('漸縮柱體超橢圓曲線正確涵蓋尖錐、流線曲面與鈍頭', () => {
    expect(evalTaperedHalfWidth(0, 0.05, 0)).toBeCloseTo(0.05, 10);
    expect(evalTaperedHalfWidth(1, 0.05, 0)).toBe(0);
    expect(evalTaperedHalfWidth(0.5, 0.05, 0)).toBeCloseTo(0.025, 10);
    expect(evalTaperedHalfWidth(0.5, 0.05, 1)).toBeGreaterThan(evalTaperedHalfWidth(0.5, 0.05, 0));
  });

  it('evaluateBlueprintAtPoint 正確處理圖層覆蓋與 subtract 布林挖空', () => {
    const bp: ObjectBlueprint = {
      id: 'bp_hollow',
      name: '空腔複合塊',
      shapes: [
        {
          id: 'outer',
          kind: 'rect',
          materialId: 'structural_steel',
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          width: 0.2,
          height: 0.2,
        },
        {
          id: 'cavity',
          kind: 'circle',
          materialId: 'structural_steel',
          operation: 'subtract',
          bonding: 'contact',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 1,
          radiusX: 0.04,
          radiusY: 0.04,
        },
        {
          id: 'core',
          kind: 'rect',
          materialId: 'sic_ceramic',
          operation: 'add',
          bonding: 'adhesive',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 2,
          width: 0.02,
          height: 0.02,
        },
      ],
    };

    expect(evaluateBlueprintAtPoint(0, 0, bp)?.id).toBe('core');
    expect(evaluateBlueprintAtPoint(0.025, 0, bp)).toBeNull();
    expect(evaluateBlueprintAtPoint(0.08, 0, bp)?.id).toBe('outer');
    expect(evaluateBlueprintAtPoint(0.2, 0, bp)).toBeNull();
  });

  it('瞄準速度計算與入射夾角準確', () => {
    const aim = computeAimVelocity({ x: 0, y: 0 }, { x: 3, y: 4 }, 1000);
    expect(aim.velocity.x).toBeCloseTo(600, 6);
    expect(aim.velocity.y).toBeCloseTo(800, 6);

    expect(computeImpactAngleDeg({ x: 1, y: 0 }, { x: -1, y: 0 })).toBeCloseTo(0, 6);
    expect(
      computeImpactAngleDeg({ x: 1, y: 0 }, { x: -Math.cos(Math.PI / 3), y: Math.sin(Math.PI / 3) }),
    ).toBeCloseTo(60, 6);
  });
});

describe('雙層存檔序列化與預設場景完整性', () => {
  it('單物件存檔（含自訂材質）可完整往返解析並拒絕非法格式', () => {
    const customMat: MaterialDef = {
      ...BUILT_IN_MATERIALS[0],
      id: 'custom_alloy_test',
      name: '自訂測試合金',
      category: 'custom',
      isBuiltIn: false,
      density: 12000,
    };
    const bp: ObjectBlueprint = {
      id: 'bp_custom_test',
      name: '測試幾何體',
      shapes: [
        {
          id: 's1',
          kind: 'polygon',
          materialId: customMat.id,
          operation: 'add',
          bonding: 'fused',
          x: 0,
          y: 0,
          rotation: 0,
          zIndex: 0,
          sides: 6,
          radius: 0.05,
        },
      ],
    };

    const json = serializeObjectSaveFile(bp, resolveMaterials([customMat]));
    const parsed = parseObjectSaveFile(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.blueprint.id).toBe(bp.id);
      expect(parsed.data.customMaterials).toHaveLength(1);
      expect(parsed.data.customMaterials[0].id).toBe(customMat.id);
    }

    const bad = parseObjectSaveFile('{"format":"wrong","schemaVersion":1}');
    expect(bad.ok).toBe(false);
  });

  it('全部 4 個預設實驗場景物件皆落於場地邊界內、初始不重疊且可完整存檔往返', () => {
    expect(PRESET_SCENES).toHaveLength(4);

    for (const scene of PRESET_SCENES) {
      const json = serializeSceneSaveFile(scene, BUILT_IN_BLUEPRINTS, BUILT_IN_MATERIALS);
      const parsed = parseSceneSaveFile(json);
      expect(parsed.ok).toBe(true);

      const boundsList = scene.objects.map((inst) => {
        const bp = BUILT_IN_BLUEPRINT_MAP.get(inst.blueprintId);
        expect(bp).toBeDefined();
        const b = computeInstanceWorldBounds(inst, bp!);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(scene.domain.width);
        expect(b.maxY).toBeLessThanOrEqual(scene.domain.height);
        return { label: inst.label, b };
      });

      for (let i = 0; i < boundsList.length; i++) {
        for (let j = i + 1; j < boundsList.length; j++) {
          const a = boundsList[i].b;
          const c = boundsList[j].b;
          const overlaps =
            a.minX < c.maxX && a.maxX > c.minX && a.minY < c.maxY && a.maxY > c.minY;
          expect(overlaps, `${scene.id}: ${boundsList[i].label} 與 ${boundsList[j].label} 重疊`).toBe(
            false,
          );
        }
      }
    }
  });
});
