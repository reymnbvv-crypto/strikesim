import {
  BUILT_IN_BLUEPRINTS,
  BUILT_IN_MATERIALS,
  parseObjectSaveFile,
  parseSceneSaveFile,
  resolveMaterials,
  serializeObjectSaveFile,
  serializeSceneSaveFile,
  type MaterialDef,
  type ObjectBlueprint,
  type SceneConfig,
  type SceneSaveFile,
} from '../../shared';

const KEY_BLUEPRINTS = 'strikesim_custom_blueprints_v1';
const KEY_MATERIALS = 'strikesim_custom_materials_v1';
const KEY_SAVED_SCENES = 'strikesim_saved_scenes_v1';

export interface SavedSceneEntry {
  id: string;
  name: string;
  savedAt: string;
  json: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 忽略隱私模式或配額上限錯誤
  }
}

export function loadCustomBlueprints(): ObjectBlueprint[] {
  return readJson<ObjectBlueprint[]>(KEY_BLUEPRINTS, []);
}

export function saveCustomBlueprints(list: ObjectBlueprint[]): void {
  writeJson(KEY_BLUEPRINTS, list);
}

export function loadCustomMaterials(): MaterialDef[] {
  return readJson<MaterialDef[]>(KEY_MATERIALS, []);
}

export function saveCustomMaterials(list: MaterialDef[]): void {
  writeJson(KEY_MATERIALS, list);
}

export function loadSavedScenes(): SavedSceneEntry[] {
  return readJson<SavedSceneEntry[]>(KEY_SAVED_SCENES, []);
}

export function saveSceneToLocalLibrary(
  scene: SceneConfig,
  allBlueprints: readonly ObjectBlueprint[],
  allMaterials: readonly MaterialDef[],
): SavedSceneEntry[] {
  const json = serializeSceneSaveFile(scene, allBlueprints, allMaterials);
  const existing = loadSavedScenes();
  const entry: SavedSceneEntry = {
    id: scene.id,
    name: scene.name,
    savedAt: new Date().toISOString(),
    json,
  };
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 30);
  writeJson(KEY_SAVED_SCENES, next);
  return next;
}

export function deleteSavedSceneFromLibrary(id: string): SavedSceneEntry[] {
  const next = loadSavedScenes().filter((e) => e.id !== id);
  writeJson(KEY_SAVED_SCENES, next);
  return next;
}

export function mergeAllBlueprints(customBlueprints: readonly ObjectBlueprint[]): ObjectBlueprint[] {
  const map = new Map<string, ObjectBlueprint>();
  for (const bp of BUILT_IN_BLUEPRINTS) map.set(bp.id, bp);
  for (const bp of customBlueprints) map.set(bp.id, bp);
  return Array.from(map.values());
}

export function mergeAllMaterials(customMaterials: readonly MaterialDef[]): MaterialDef[] {
  return resolveMaterials(customMaterials);
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportBlueprintJson(
  blueprint: ObjectBlueprint,
  allMaterials: readonly MaterialDef[],
): void {
  const json = serializeObjectSaveFile(blueprint, allMaterials);
  const safeName = blueprint.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 48) || blueprint.id;
  downloadTextFile(`${safeName}.strikesim-obj.json`, json);
}

export function exportSceneJson(
  scene: SceneConfig,
  allBlueprints: readonly ObjectBlueprint[],
  allMaterials: readonly MaterialDef[],
): void {
  const json = serializeSceneSaveFile(scene, allBlueprints, allMaterials);
  const safeName = scene.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 48) || scene.id;
  downloadTextFile(`${safeName}.strikesim-scene.json`, json);
}

export function importObjectJsonText(text: string):
  | { ok: true; blueprint: ObjectBlueprint; customMaterials: MaterialDef[] }
  | { ok: false; errors: string[] } {
  const res = parseObjectSaveFile(text);
  if (!res.ok) return res;
  return {
    ok: true,
    blueprint: res.data.blueprint,
    customMaterials: res.data.customMaterials,
  };
}

export function importSceneJsonText(text: string):
  | { ok: true; save: SceneSaveFile }
  | { ok: false; errors: string[] } {
  const res = parseSceneSaveFile(text);
  if (!res.ok) return res;
  return { ok: true, save: res.data };
}

export function isBuiltInMaterialId(id: string): boolean {
  return BUILT_IN_MATERIALS.some((m) => m.id === id);
}

export function isBuiltInBlueprintId(id: string): boolean {
  return BUILT_IN_BLUEPRINTS.some((b) => b.id === id);
}
