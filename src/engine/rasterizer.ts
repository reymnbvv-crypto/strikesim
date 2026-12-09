import {
  HYPERVELOCITY_WARNING_SPEED,
  ParticlePhase,
  computeBlueprintBounds,
  computeElasticModuli,
  computeInstanceWorldBounds,
  evaluateBlueprintAtPoint,
  resolveGridCellsLongestAxis,
  worldToLocal,
  type EngineInfo,
  type EngineInitPayload,
  type MaterialDef,
  type ObjectBlueprint,
  type VectorShape,
} from '../shared';

/** 網格邊界緩衝格數（確保貼近世界邊界的粒子仍具完整 3x3 二次 B-spline 模板） */
export const GRID_PADDING = 2;

export interface RasterizedParticles {
  count: number;
  cellSize: number;
  domainGridWidth: number;
  domainGridHeight: number;
  allocGridWidth: number;
  allocGridHeight: number;
  materialPalette: MaterialDef[];
  materialModuli: Array<{
    shearModulus: number;
    bulkModulus: number;
    lameLambda: number;
    pWaveSpeed: number;
  }>;
  /** SoA 初始粒子屬性 */
  posX: Float64Array;
  posY: Float64Array;
  initPosX: Float64Array;
  initPosY: Float64Array;
  velX: Float64Array;
  velY: Float64Array;
  mass: Float64Array;
  volume0: Float64Array;
  materialIndices: Uint16Array;
  objectIndices: Uint16Array;
  contactGroupIds: Uint16Array;
  pinned: Uint8Array;
  /** 介面強度折減係數（實體內部為 1.0，adhesive 接縫處為 adhesiveStrengthRatio） */
  strengthScale: Float32Array;
  info: EngineInfo;
}

/**
 * 將場景內所有向量幾何藍圖離散為 2D 均勻 MPM 物質點（SoA 結構化陣列）：
 * - 嚴格共用 src/shared/geometry.ts 之 evaluateBlueprintAtPoint（含 zIndex 與 subtract 挖空）
 * - 處理 anchorMode 固定支撐遮罩（edges 僅固定長軸兩端、保留中央變形能力）
 * - 依 bonding 分配接觸群組 ID 與 adhesive 介面強度折減係數
 */
export function rasterizeScene(payload: EngineInitPayload): RasterizedParticles {
  const { scene, blueprints, materials } = payload;
  const { width, height } = scene.domain;
  const longestAxis = Math.max(width, height);
  const longestCells = resolveGridCellsLongestAxis(
    scene.simulation.resolution,
    scene.simulation.gridCellsX,
  );
  const cellSize = longestAxis / longestCells;

  const domainGridWidth = Math.max(4, Math.ceil(width / cellSize));
  const domainGridHeight = Math.max(4, Math.ceil(height / cellSize));
  const allocGridWidth = domainGridWidth + GRID_PADDING * 2 + 2;
  const allocGridHeight = domainGridHeight + GRID_PADDING * 2 + 2;

  const sub = Math.max(1, Math.min(3, Math.round(Math.sqrt(scene.simulation.particlesPerCell))));
  const actualPpc = sub * sub;
  const sampleStep = cellSize / sub;
  const volume0PerParticle = ((cellSize * cellSize) / actualPpc) * scene.simulation.sectionThickness;

  const blueprintMap = new Map<string, ObjectBlueprint>(blueprints.map((b) => [b.id, b]));
  const materialMap = new Map<string, MaterialDef>(materials.map((m) => [m.id, m]));

  // 動態建立本次模擬實際用到的精簡材質調色盤
  const palette: MaterialDef[] = [];
  const paletteIndexMap = new Map<string, number>();
  const getOrAddPaletteIndex = (matId: string): number => {
    const existing = paletteIndexMap.get(matId);
    if (existing !== undefined) return existing;
    const mat = materialMap.get(matId);
    if (!mat) {
      throw new Error(`找不到材質定義 "${matId}"`);
    }
    const idx = palette.length;
    palette.push(mat);
    paletteIndexMap.set(matId, idx);
    return idx;
  };

  // 暫存陣列（僅於 init 時執行一次）
  const pxList: number[] = [];
  const pyList: number[] = [];
  const vxList: number[] = [];
  const vyList: number[] = [];
  const massList: number[] = [];
  const matIdxList: number[] = [];
  const objIdxList: number[] = [];
  const groupList: number[] = [];
  const pinnedList: number[] = [];
  const strengthList: number[] = [];

  let nextContactGroupId = 1;
  let maxInitialSpeed = 0;

  for (let objIdx = 0; objIdx < scene.objects.length; objIdx++) {
    const inst = scene.objects[objIdx];
    const bp = blueprintMap.get(inst.blueprintId);
    if (!bp) {
      throw new Error(`場景物件 "${inst.label}" 參照了不存在的藍圖 "${inst.blueprintId}"`);
    }

    const sortedShapes: VectorShape[] = [...bp.shapes].sort((a, b) => a.zIndex - b.zIndex);
    const bpBounds = computeBlueprintBounds(bp);
    const worldBounds = computeInstanceWorldBounds(inst, bp);

    // 分配本物件之基礎接觸群組與獨立 contact 形狀群組
    const baseGroupId = nextContactGroupId++;
    const shapeGroupMap = new Map<string, number>();
    for (const s of sortedShapes) {
      if (s.operation !== 'add') continue;
      if (s.bonding === 'contact') {
        shapeGroupMap.set(s.id, nextContactGroupId++);
      } else {
        shapeGroupMap.set(s.id, baseGroupId);
      }
    }

    const spanX = bpBounds.maxX - bpBounds.minX;
    const spanY = bpBounds.maxY - bpBounds.minY;

    const minIx = Math.max(0, Math.floor(Math.max(0, worldBounds.minX) / sampleStep));
    const maxIx = Math.min(
      Math.ceil(width / sampleStep) - 1,
      Math.ceil(Math.min(width, worldBounds.maxX) / sampleStep),
    );
    const minIy = Math.max(0, Math.floor(Math.max(0, worldBounds.minY) / sampleStep));
    const maxIy = Math.min(
      Math.ceil(height / sampleStep) - 1,
      Math.ceil(Math.min(height, worldBounds.maxY) / sampleStep),
    );

    const seamProbe = sampleStep * 1.15;

    for (let iy = minIy; iy <= maxIy; iy++) {
      const wy = (iy + 0.5) * sampleStep;
      if (wy < 0 || wy > height) continue;

      for (let ix = minIx; ix <= maxIx; ix++) {
        const wx = (ix + 0.5) * sampleStep;
        if (wx < 0 || wx > width) continue;

        const local = worldToLocal({ x: wx, y: wy }, inst.position, inst.rotation);
        const shape = evaluateBlueprintAtPoint(local.x, local.y, bp, sortedShapes);
        if (!shape) continue;

        const matIdx = getOrAddPaletteIndex(shape.materialId);
        const mat = palette[matIdx];

        const vx = inst.velocity.x - inst.angularVelocity * (wy - inst.position.y);
        const vy = inst.velocity.y + inst.angularVelocity * (wx - inst.position.x);
        const spd = Math.hypot(vx, vy);
        if (spd > maxInitialSpeed) maxInitialSpeed = spd;

        // 判斷固定支撐遮罩
        let isPinned = 0;
        if (inst.anchorMode === 'fixed_all') {
          isPinned = 1;
        } else if (inst.anchorMode === 'bottom') {
          const band = Math.min(spanY * 0.3, Math.max(spanY * 0.12, 1.5 * cellSize));
          if (local.y <= bpBounds.minY + band) isPinned = 1;
        } else if (inst.anchorMode === 'edges') {
          if (spanY >= spanX) {
            const band = Math.min(spanY * 0.18, Math.max(spanY * 0.1, 1.5 * cellSize));
            if (local.y <= bpBounds.minY + band || local.y >= bpBounds.maxY - band) {
              isPinned = 1;
            }
          } else {
            const band = Math.min(spanX * 0.18, Math.max(spanX * 0.1, 1.5 * cellSize));
            if (local.x <= bpBounds.minX + band || local.x >= bpBounds.maxX - band) {
              isPinned = 1;
            }
          }
        }

        // 偵測 adhesive 接縫：若相鄰採樣點屬於同物件的不同形狀，則套用介面強度折減係數
        let strengthScale = 1.0;
        if (sortedShapes.length > 1 && shape.bonding !== 'contact') {
          const nbLeft = evaluateBlueprintAtPoint(local.x - seamProbe, local.y, bp, sortedShapes);
          const nbRight = evaluateBlueprintAtPoint(local.x + seamProbe, local.y, bp, sortedShapes);
          const nbDown = evaluateBlueprintAtPoint(local.x, local.y - seamProbe, bp, sortedShapes);
          const nbUp = evaluateBlueprintAtPoint(local.x, local.y + seamProbe, bp, sortedShapes);
          const neighbors = [nbLeft, nbRight, nbDown, nbUp];
          for (let k = 0; k < neighbors.length; k++) {
            const nb = neighbors[k];
            if (!nb || nb.id === shape.id) continue;
            if (shape.bonding === 'adhesive' || nb.bonding === 'adhesive') {
              const rA = shape.bonding === 'adhesive' ? (shape.adhesiveStrengthRatio ?? 0.25) : 1.0;
              const rB = nb.bonding === 'adhesive' ? (nb.adhesiveStrengthRatio ?? 0.25) : 1.0;
              strengthScale = Math.min(strengthScale, rA, rB);
            }
          }
        }

        pxList.push(wx);
        pyList.push(wy);
        vxList.push(vx);
        vyList.push(vy);
        massList.push(mat.density * volume0PerParticle);
        matIdxList.push(matIdx);
        objIdxList.push(objIdx);
        groupList.push(shapeGroupMap.get(shape.id) ?? baseGroupId);
        pinnedList.push(isPinned);
        strengthList.push(strengthScale);
      }
    }
  }

  const count = pxList.length;
  const posX = Float64Array.from(pxList);
  const posY = Float64Array.from(pyList);
  const initPosX = Float64Array.from(pxList);
  const initPosY = Float64Array.from(pyList);
  const velX = Float64Array.from(vxList);
  const velY = Float64Array.from(vyList);
  const mass = Float64Array.from(massList);
  const volume0 = new Float64Array(count);
  volume0.fill(volume0PerParticle);
  const materialIndices = Uint16Array.from(matIdxList);
  const objectIndices = Uint16Array.from(objIdxList);
  const contactGroupIds = Uint16Array.from(groupList);
  const pinned = Uint8Array.from(pinnedList);
  const strengthScale = Float32Array.from(strengthList);

  const materialModuli = palette.map((m) => computeElasticModuli(m));
  let maxWaveSpeed = 10;
  for (let i = 0; i < palette.length; i++) {
    maxWaveSpeed = Math.max(maxWaveSpeed, palette[i].bulkSoundSpeed, materialModuli[i].pWaveSpeed);
  }
  const cfl = Math.max(0.05, Math.min(0.45, scene.simulation.cflNumber));
  const estimatedInitialDt = (cfl * cellSize) / Math.max(1, maxWaveSpeed + maxInitialSpeed);

  const info: EngineInfo = {
    particleCount: count,
    gridWidth: domainGridWidth,
    gridHeight: domainGridHeight,
    cellSize,
    materialPalette: palette,
    estimatedInitialDt,
    recommendedTimeMode: maxInitialSpeed >= HYPERVELOCITY_WARNING_SPEED ? 'hyper_us' : 'standard',
  };

  // 引用 ParticlePhase 確認型別一致性（實際初始化相態於 solver 執行）
  void ParticlePhase.SOLID;

  return {
    count,
    cellSize,
    domainGridWidth,
    domainGridHeight,
    allocGridWidth,
    allocGridHeight,
    materialPalette: palette,
    materialModuli,
    posX,
    posY,
    initPosX,
    initPosY,
    velX,
    velY,
    mass,
    volume0,
    materialIndices,
    objectIndices,
    contactGroupIds,
    pinned,
    strengthScale,
    info,
  };
}
