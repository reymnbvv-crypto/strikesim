import { BUILT_IN_MATERIAL_MAP, resolveMaterials, validateMaterialDef } from './materials';
import {
  STRIKESIM_SCHEMA_VERSION,
  type MaterialDef,
  type ObjectBlueprint,
  type ObjectSaveFile,
  type SceneConfig,
  type SceneObjectInstance,
  type SceneSaveFile,
  type VectorShape,
} from './types';

/**
 * StrikeSim 雙層自包含存檔序列化與驗證工具（角色 A 維護，角色 B 唯讀）
 * - 單物件藍圖檔：.strikesim-obj.json
 * - 全局模擬場景檔：.strikesim-scene.json
 */

export interface ParseResult<T> {
  ok: true;
  data: T;
}

export interface ParseError {
  ok: false;
  errors: string[];
}

export type ValidationOutcome<T> = ParseResult<T> | ParseError;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateVec2(v: unknown, label: string, errors: string[]): void {
  if (!isRecord(v) || !isFiniteNumber(v.x) || !isFiniteNumber(v.y)) {
    errors.push(`${label} 必須為有效 2D 數值向量 { x, y }`);
  }
}

export function validateVectorShape(shape: unknown, index: number): string[] {
  const errors: string[] = [];
  const prefix = `形狀[${index}]`;
  if (!isRecord(shape)) return [`${prefix} 必須為物件`];

  if (typeof shape.id !== 'string' || !shape.id) errors.push(`${prefix} 缺少有效 id`);
  if (typeof shape.materialId !== 'string') errors.push(`${prefix} 缺少 materialId`);
  if (shape.operation !== 'add' && shape.operation !== 'subtract') {
    errors.push(`${prefix} operation 必須為 'add' 或 'subtract'`);
  }
  if (shape.bonding !== 'fused' && shape.bonding !== 'adhesive' && shape.bonding !== 'contact') {
    errors.push(`${prefix} bonding 必須為 'fused' | 'adhesive' | 'contact'`);
  }
  if (!isFiniteNumber(shape.x) || !isFiniteNumber(shape.y)) {
    errors.push(`${prefix} 座標 x/y 無效`);
  }
  if (!isFiniteNumber(shape.rotation)) errors.push(`${prefix} 旋轉角 rotation 無效`);
  if (!isFiniteNumber(shape.zIndex)) errors.push(`${prefix} 圖層順序 zIndex 無效`);

  switch (shape.kind) {
    case 'rect':
      if (!isFiniteNumber(shape.width) || shape.width <= 0) errors.push(`${prefix} width 必須 > 0`);
      if (!isFiniteNumber(shape.height) || shape.height <= 0) {
        errors.push(`${prefix} height 必須 > 0`);
      }
      break;
    case 'circle':
      if (!isFiniteNumber(shape.radiusX) || shape.radiusX <= 0) {
        errors.push(`${prefix} radiusX 必須 > 0`);
      }
      if (!isFiniteNumber(shape.radiusY) || shape.radiusY <= 0) {
        errors.push(`${prefix} radiusY 必須 > 0`);
      }
      break;
    case 'polygon':
      if (!isFiniteNumber(shape.sides) || shape.sides < 3) errors.push(`${prefix} sides 必須 >= 3`);
      if (!isFiniteNumber(shape.radius) || shape.radius <= 0) {
        errors.push(`${prefix} radius 必須 > 0`);
      }
      break;
    case 'ogive_warhead':
      if (!isFiniteNumber(shape.length) || shape.length <= 0) {
        errors.push(`${prefix} length 必須 > 0`);
      }
      if (!isFiniteNumber(shape.diameter) || shape.diameter <= 0) {
        errors.push(`${prefix} diameter 必須 > 0`);
      }
      if (!isFiniteNumber(shape.noseRatio) || shape.noseRatio <= 0 || shape.noseRatio >= 1) {
        errors.push(`${prefix} noseRatio 必須介於 (0, 1)`);
      }
      if (!isFiniteNumber(shape.bluntness) || shape.bluntness < 0 || shape.bluntness > 1) {
        errors.push(`${prefix} bluntness 必須介於 [0, 1]`);
      }
      break;
    case 'freeform':
      if (!Array.isArray(shape.vertices) || shape.vertices.length < 3) {
        errors.push(`${prefix} freeform 至少需要 3 個頂點`);
      } else {
        shape.vertices.forEach((pt, vi) => validateVec2(pt, `${prefix}.vertices[${vi}]`, errors));
      }
      break;
    default:
      errors.push(`${prefix} 不支援的形狀類型: ${String(shape.kind)}`);
  }

  return errors;
}

export function validateBlueprint(blueprint: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(blueprint)) return ['物件藍圖必須為物件'];
  if (typeof blueprint.id !== 'string' || !blueprint.id) errors.push('藍圖缺少有效 id');
  if (typeof blueprint.name !== 'string' || !blueprint.name) errors.push('藍圖缺少有效名稱');
  if (!Array.isArray(blueprint.shapes) || blueprint.shapes.length === 0) {
    errors.push('藍圖至少必須包含 1 個向量形狀');
  } else {
    const hasAdd = blueprint.shapes.some((s) => isRecord(s) && s.operation === 'add');
    if (!hasAdd) errors.push('藍圖至少必須包含 1 個 operation="add" 的實體形狀');
    blueprint.shapes.forEach((s, idx) => {
      errors.push(...validateVectorShape(s, idx));
    });
  }
  return errors;
}

function validateSceneObjectInstance(inst: unknown, index: number, blueprintIds: Set<string>): string[] {
  const errors: string[] = [];
  const prefix = `場景物件[${index}]`;
  if (!isRecord(inst)) return [`${prefix} 必須為物件`];
  if (typeof inst.id !== 'string' || !inst.id) errors.push(`${prefix} 缺少有效 id`);
  if (typeof inst.blueprintId !== 'string' || !blueprintIds.has(inst.blueprintId)) {
    errors.push(`${prefix} 參照了不存在的藍圖 blueprintId="${String(inst.blueprintId)}"`);
  }
  if (typeof inst.label !== 'string') errors.push(`${prefix} 缺少 label`);
  if (inst.role !== 'projectile' && inst.role !== 'target' && inst.role !== 'neutral') {
    errors.push(`${prefix} role 無效`);
  }
  validateVec2(inst.position, `${prefix}.position`, errors);
  validateVec2(inst.velocity, `${prefix}.velocity`, errors);
  if (!isFiniteNumber(inst.rotation)) errors.push(`${prefix}.rotation 無效`);
  if (!isFiniteNumber(inst.angularVelocity)) errors.push(`${prefix}.angularVelocity 無效`);
  if (
    inst.anchorMode !== 'none' &&
    inst.anchorMode !== 'edges' &&
    inst.anchorMode !== 'bottom' &&
    inst.anchorMode !== 'fixed_all'
  ) {
    errors.push(`${prefix}.anchorMode 無效`);
  }
  return errors;
}

export function validateSceneConfig(scene: unknown, blueprintIds: Set<string>): string[] {
  const errors: string[] = [];
  if (!isRecord(scene)) return ['場景設定必須為物件'];
  if (typeof scene.id !== 'string' || !scene.id) errors.push('場景缺少有效 id');
  if (typeof scene.name !== 'string' || !scene.name) errors.push('場景缺少有效名稱');

  if (
    !isRecord(scene.domain) ||
    !isFiniteNumber(scene.domain.width) ||
    !isFiniteNumber(scene.domain.height) ||
    scene.domain.width < 0.05 ||
    scene.domain.width > 50 ||
    scene.domain.height < 0.05 ||
    scene.domain.height > 50
  ) {
    errors.push('場地寬高 domain.width / domain.height 必須介於 0.05 m ~ 50 m');
  }

  if (
    scene.boundaryCondition !== 'open' &&
    scene.boundaryCondition !== 'wall' &&
    scene.boundaryCondition !== 'floor'
  ) {
    errors.push('boundaryCondition 必須為 open | wall | floor');
  }

  if (
    !isRecord(scene.gravity) ||
    typeof scene.gravity.enabled !== 'boolean' ||
    !isFiniteNumber(scene.gravity.x) ||
    !isFiniteNumber(scene.gravity.y)
  ) {
    errors.push('gravity 設定格式錯誤');
  }

  if (scene.timeMode !== 'standard' && scene.timeMode !== 'hyper_us') {
    errors.push('timeMode 必須為 standard | hyper_us');
  }

  if (!isRecord(scene.simulation)) {
    errors.push('缺少 simulation 模擬參數設定');
  } else {
    const sim = scene.simulation;
    if (!isFiniteNumber(sim.totalDuration) || sim.totalDuration <= 0) {
      errors.push('simulation.totalDuration 必須 > 0');
    }
    if (!isFiniteNumber(sim.frameInterval) || sim.frameInterval <= 0) {
      errors.push('simulation.frameInterval 必須 > 0');
    }
    if (!isFiniteNumber(sim.cflNumber) || sim.cflNumber <= 0 || sim.cflNumber > 0.5) {
      errors.push('simulation.cflNumber 必須介於 (0, 0.5]');
    }
    if (!isFiniteNumber(sim.particlesPerCell) || sim.particlesPerCell < 1) {
      errors.push('simulation.particlesPerCell 必須 >= 1');
    }
    if (!isFiniteNumber(sim.ambientTemperature) || sim.ambientTemperature <= 0) {
      errors.push('simulation.ambientTemperature 必須 > 0 K');
    }
    if (!isFiniteNumber(sim.sectionThickness) || sim.sectionThickness <= 0) {
      errors.push('simulation.sectionThickness 必須 > 0 m');
    }
  }

  if (!Array.isArray(scene.objects)) {
    errors.push('scene.objects 必須為陣列');
  } else {
    scene.objects.forEach((inst, idx) => {
      errors.push(...validateSceneObjectInstance(inst, idx, blueprintIds));
    });
  }

  return errors;
}

/** 擷取單物件藍圖所依賴的自訂材質（用於自包含匯出） */
export function extractBlueprintCustomMaterials(
  blueprint: ObjectBlueprint,
  allMaterials: readonly MaterialDef[],
): MaterialDef[] {
  const matMap = new Map(allMaterials.map((m) => [m.id, m]));
  const used = new Map<string, MaterialDef>();
  for (const shape of blueprint.shapes) {
    if (shape.operation !== 'add') continue;
    const mat = matMap.get(shape.materialId);
    if (mat && !BUILT_IN_MATERIAL_MAP.has(mat.id)) {
      used.set(mat.id, mat);
    }
  }
  return Array.from(used.values());
}

/** 建立自包含單物件存檔 JSON 字串 */
export function serializeObjectSaveFile(
  blueprint: ObjectBlueprint,
  allMaterials: readonly MaterialDef[] = [],
): string {
  const envelope: ObjectSaveFile = {
    format: 'strikesim-object',
    schemaVersion: STRIKESIM_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    blueprint,
    customMaterials: extractBlueprintCustomMaterials(blueprint, allMaterials),
  };
  return JSON.stringify(envelope, null, 2);
}

/** 解析並驗證單物件存檔 JSON */
export function parseObjectSaveFile(jsonText: string): ValidationOutcome<ObjectSaveFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, errors: [`JSON 語法解析失敗：${(err as Error).message}`] };
  }

  if (!isRecord(raw)) return { ok: false, errors: ['檔案根節點必須為 JSON 物件'] };
  const errors: string[] = [];
  if (raw.format !== 'strikesim-object') {
    errors.push(`不符的檔案類型：預期 "strikesim-object"，收到 "${String(raw.format)}"`);
  }
  if (raw.schemaVersion !== STRIKESIM_SCHEMA_VERSION) {
    errors.push(`不支援的存檔版本：${String(raw.schemaVersion)}`);
  }

  const customMaterials: MaterialDef[] = [];
  if (raw.customMaterials !== undefined) {
    if (!Array.isArray(raw.customMaterials)) {
      errors.push('customMaterials 必須為陣列');
    } else {
      for (const m of raw.customMaterials) {
        const mErrs = validateMaterialDef(m as MaterialDef);
        if (mErrs.length > 0) errors.push(...mErrs);
        else customMaterials.push(m as MaterialDef);
      }
    }
  }

  errors.push(...validateBlueprint(raw.blueprint));

  if (errors.length === 0) {
    const knownMatIds = new Set(resolveMaterials(customMaterials).map((m) => m.id));
    const bp = raw.blueprint as ObjectBlueprint;
    bp.shapes.forEach((s: VectorShape, idx: number) => {
      if (s.operation === 'add' && !knownMatIds.has(s.materialId)) {
        errors.push(`形狀[${idx}] 使用了未定義的材質 "${s.materialId}"`);
      }
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      format: 'strikesim-object',
      schemaVersion: STRIKESIM_SCHEMA_VERSION,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
      blueprint: raw.blueprint as ObjectBlueprint,
      customMaterials,
    },
  };
}

/** 建立自包含全局場景存檔 JSON 字串（自動篩選場景實際使用到的藍圖與自訂材質） */
export function serializeSceneSaveFile(
  scene: SceneConfig,
  allBlueprints: readonly ObjectBlueprint[],
  allMaterials: readonly MaterialDef[] = [],
): string {
  const bpMap = new Map(allBlueprints.map((b) => [b.id, b]));
  const usedBlueprints: ObjectBlueprint[] = [];
  const seenBp = new Set<string>();
  const customMatMap = new Map<string, MaterialDef>();

  for (const inst of scene.objects as SceneObjectInstance[]) {
    const bp = bpMap.get(inst.blueprintId);
    if (bp && !seenBp.has(bp.id)) {
      seenBp.add(bp.id);
      usedBlueprints.push(bp);
      for (const cm of extractBlueprintCustomMaterials(bp, allMaterials)) {
        customMatMap.set(cm.id, cm);
      }
    }
  }

  const envelope: SceneSaveFile = {
    format: 'strikesim-scene',
    schemaVersion: STRIKESIM_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    scene,
    blueprints: usedBlueprints,
    customMaterials: Array.from(customMatMap.values()),
  };
  return JSON.stringify(envelope, null, 2);
}

/** 解析並驗證全局場景存檔 JSON */
export function parseSceneSaveFile(jsonText: string): ValidationOutcome<SceneSaveFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, errors: [`JSON 語法解析失敗：${(err as Error).message}`] };
  }

  if (!isRecord(raw)) return { ok: false, errors: ['檔案根節點必須為 JSON 物件'] };
  const errors: string[] = [];
  if (raw.format !== 'strikesim-scene') {
    errors.push(`不符的檔案類型：預期 "strikesim-scene"，收到 "${String(raw.format)}"`);
  }
  if (raw.schemaVersion !== STRIKESIM_SCHEMA_VERSION) {
    errors.push(`不支援的存檔版本：${String(raw.schemaVersion)}`);
  }

  const customMaterials: MaterialDef[] = [];
  if (raw.customMaterials !== undefined) {
    if (!Array.isArray(raw.customMaterials)) {
      errors.push('customMaterials 必須為陣列');
    } else {
      for (const m of raw.customMaterials) {
        const mErrs = validateMaterialDef(m as MaterialDef);
        if (mErrs.length > 0) errors.push(...mErrs);
        else customMaterials.push(m as MaterialDef);
      }
    }
  }

  const blueprintIds = new Set<string>();
  const blueprints: ObjectBlueprint[] = [];
  if (!Array.isArray(raw.blueprints)) {
    errors.push('blueprints 必須為陣列');
  } else {
    raw.blueprints.forEach((bp) => {
      const bpErrs = validateBlueprint(bp);
      if (bpErrs.length > 0) {
        errors.push(...bpErrs);
      } else {
        const typed = bp as ObjectBlueprint;
        blueprintIds.add(typed.id);
        blueprints.push(typed);
      }
    });
  }

  errors.push(...validateSceneConfig(raw.scene, blueprintIds));

  if (errors.length === 0) {
    const knownMatIds = new Set(resolveMaterials(customMaterials).map((m) => m.id));
    for (const bp of blueprints) {
      bp.shapes.forEach((s, idx) => {
        if (s.operation === 'add' && !knownMatIds.has(s.materialId)) {
          errors.push(`藍圖 "${bp.name}" 的形狀[${idx}] 使用了未定義材質 "${s.materialId}"`);
        }
      });
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      format: 'strikesim-scene',
      schemaVersion: STRIKESIM_SCHEMA_VERSION,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
      scene: raw.scene as SceneConfig,
      blueprints,
      customMaterials,
    },
  };
}
