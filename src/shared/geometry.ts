import type {
  AABB,
  GravityConfig,
  ObjectBlueprint,
  SceneObjectInstance,
  Vec2,
  VectorShape,
} from './types';

/**
 * StrikeSim 鎖定共用幾何數學模組（角色 A 與角色 B 共用，確保前端向量渲染與後端 MPM 粒子離散 100% 一致）
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 局部座標轉世界座標（先逆時針旋轉 rotation，再平移 position） */
export function localToWorld(local: Vec2, position: Vec2, rotation: number): Vec2 {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    x: position.x + local.x * c - local.y * s,
    y: position.y + local.x * s + local.y * c,
  };
}

/** 世界座標轉局部座標 */
export function worldToLocal(world: Vec2, position: Vec2, rotation: number): Vec2 {
  const dx = world.x - position.x;
  const dy = world.y - position.y;
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    x: dx * c + dy * s,
    y: -dx * s + dy * c,
  };
}

/**
 * 計算彈頭錐段（ogive_warhead）於正規化軸向位置 u ∈ [0, 1]（0=彈肩、1=彈尖）之半寬：
 * 採用超橢圓曲線 r(u) = R * (1 - u^q)^(1/q)，q = 1 + clamp(bluntness, 0, 1)。
 * - bluntness = 0 -> 直線尖錐（APFSDS）
 * - bluntness = 0.5 -> 流線型弧形彈頭（Ogive）
 * - bluntness = 1 -> 橢圓／半圓鈍頭
 */
export function evalOgiveHalfWidth(u: number, halfDiameter: number, bluntness: number): number {
  if (u <= 0) return halfDiameter;
  if (u >= 1) return 0;
  const q = 1 + clamp(bluntness, 0, 1);
  const inner = Math.max(0, 1 - Math.pow(u, q));
  return halfDiameter * Math.pow(inner, 1 / q);
}

/** 射線法判斷點是否落於任意簡單多邊形內部（含邊界容差） */
export function isPointInPolygon(px: number, py: number, vertices: readonly Vec2[]): boolean {
  const n = vertices.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-30) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 取得正多邊形於形狀局部空間之頂點 */
export function getRegularPolygonVertices(sides: number, radius: number): Vec2[] {
  const count = Math.max(3, Math.floor(sides));
  const verts: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const theta = (2 * Math.PI * i) / count;
    verts.push({ x: radius * Math.cos(theta), y: radius * Math.sin(theta) });
  }
  return verts;
}

/** 判斷點（已轉換至形狀自身局部座標）是否位於該向量圖元內 */
export function isPointInShapeLocal(lx: number, ly: number, shape: VectorShape): boolean {
  switch (shape.kind) {
    case 'rect':
      return Math.abs(lx) <= shape.width * 0.5 && Math.abs(ly) <= shape.height * 0.5;
    case 'circle': {
      if (shape.radiusX <= 0 || shape.radiusY <= 0) return false;
      const nx = lx / shape.radiusX;
      const ny = ly / shape.radiusY;
      return nx * nx + ny * ny <= 1;
    }
    case 'polygon': {
      const verts = getRegularPolygonVertices(shape.sides, shape.radius);
      return isPointInPolygon(lx, ly, verts);
    }
    case 'ogive_warhead': {
      const halfLen = shape.length * 0.5;
      const halfDia = shape.diameter * 0.5;
      if (lx < -halfLen || lx > halfLen || Math.abs(ly) > halfDia) return false;
      const noseRatio = clamp(shape.noseRatio, 0.05, 0.95);
      const noseLen = shape.length * noseRatio;
      const shoulderX = halfLen - noseLen;
      if (lx <= shoulderX) {
        return Math.abs(ly) <= halfDia;
      }
      const u = (lx - shoulderX) / Math.max(noseLen, 1e-12);
      const r = evalOgiveHalfWidth(u, halfDia, shape.bluntness);
      return Math.abs(ly) <= r;
    }
    case 'freeform':
      return isPointInPolygon(lx, ly, shape.vertices);
  }
}

/** 判斷藍圖局部座標點 (px, py) 是否落於單一圖元內 */
export function isPointInShape(px: number, py: number, shape: VectorShape): boolean {
  const local = worldToLocal({ x: px, y: py }, { x: shape.x, y: shape.y }, shape.rotation);
  return isPointInShapeLocal(local.x, local.y, shape);
}

/**
 * 依 zIndex 遞增規則評估藍圖局部點 (px, py) 所屬圖元：
 * - operation='add' 寫入（覆蓋較低 zIndex）
 * - operation='subtract' 挖除較低 zIndex 所建立之實體
 * 回傳最終生效的 add 圖元；若為空腔或外部則回傳 null。
 */
export function evaluateBlueprintAtPoint(
  px: number,
  py: number,
  blueprint: ObjectBlueprint,
  sortedShapes?: readonly VectorShape[],
): VectorShape | null {
  const ordered = sortedShapes ?? [...blueprint.shapes].sort((a, b) => a.zIndex - b.zIndex);
  let winner: VectorShape | null = null;
  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    if (!isPointInShape(px, py, s)) continue;
    if (s.operation === 'subtract') {
      winner = null;
    } else {
      winner = s;
    }
  }
  return winner;
}

/** 取得向量圖元於藍圖局部空間的輪廓多邊形（供前端繪圖與精確包圍盒計算） */
export function getShapeOutlineVertices(shape: VectorShape, curveSegments = 28): Vec2[] {
  let localVerts: Vec2[];
  switch (shape.kind) {
    case 'rect': {
      const hw = shape.width * 0.5;
      const hh = shape.height * 0.5;
      localVerts = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
      break;
    }
    case 'circle': {
      const segs = Math.max(12, curveSegments);
      localVerts = [];
      for (let i = 0; i < segs; i++) {
        const theta = (2 * Math.PI * i) / segs;
        localVerts.push({
          x: shape.radiusX * Math.cos(theta),
          y: shape.radiusY * Math.sin(theta),
        });
      }
      break;
    }
    case 'polygon':
      localVerts = getRegularPolygonVertices(shape.sides, shape.radius);
      break;
    case 'ogive_warhead': {
      const halfLen = shape.length * 0.5;
      const halfDia = shape.diameter * 0.5;
      const noseRatio = clamp(shape.noseRatio, 0.05, 0.95);
      const noseLen = shape.length * noseRatio;
      const shoulderX = halfLen - noseLen;
      const steps = Math.max(8, Math.floor(curveSegments * 0.5));
      localVerts = [{ x: -halfLen, y: -halfDia }];
      // 下緣至彈肩
      localVerts.push({ x: shoulderX, y: -halfDia });
      // 下弧至彈尖
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const x = shoulderX + u * noseLen;
        const r = evalOgiveHalfWidth(u, halfDia, shape.bluntness);
        localVerts.push({ x, y: -r });
      }
      // 上弧由彈尖回彈肩
      for (let i = steps - 1; i >= 0; i--) {
        const u = i / steps;
        const x = shoulderX + u * noseLen;
        const r = evalOgiveHalfWidth(u, halfDia, shape.bluntness);
        localVerts.push({ x, y: r });
      }
      // 上緣回尾端
      localVerts.push({ x: -halfLen, y: halfDia });
      break;
    }
    case 'freeform':
      localVerts = shape.vertices.map((v) => ({ x: v.x, y: v.y }));
      break;
  }

  return localVerts.map((v) => localToWorld(v, { x: shape.x, y: shape.y }, shape.rotation));
}

/** 計算物件藍圖在局部空間的軸對齊包圍盒（僅計入 operation='add'） */
export function computeBlueprintBounds(blueprint: ObjectBlueprint): AABB {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const shape of blueprint.shapes) {
    if (shape.operation !== 'add') continue;
    const verts = getShapeOutlineVertices(shape, 24);
    for (const v of verts) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

/** 計算場景物件實例在世界座標中的包圍盒 */
export function computeInstanceWorldBounds(
  instance: SceneObjectInstance,
  blueprint: ObjectBlueprint,
): AABB {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const shape of blueprint.shapes) {
    if (shape.operation !== 'add') continue;
    const localVerts = getShapeOutlineVertices(shape, 24);
    for (const lv of localVerts) {
      const wv = localToWorld(lv, instance.position, instance.rotation);
      if (wv.x < minX) minX = wv.x;
      if (wv.y < minY) minY = wv.y;
      if (wv.x > maxX) maxX = wv.x;
      if (wv.y > maxY) maxY = wv.y;
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: instance.position.x,
      minY: instance.position.y,
      maxX: instance.position.x,
      maxY: instance.position.y,
    };
  }
  return { minX, minY, maxX, maxY };
}

/**
 * 計算直接瞄準目標點的初速度向量：
 * - 無重力或直線瞄準：直接沿 (target - source) 單位向量乘以 speed。
 * - 若開啟重力補償（compensateGravity=true）且存在解析低彈道解，回傳精確命中目標之拋射初速。
 */
export function computeAimVelocity(
  sourcePos: Vec2,
  targetPos: Vec2,
  speed: number,
  gravity?: GravityConfig,
  compensateGravity = false,
): { velocity: Vec2; angleRad: number } {
  const dx = targetPos.x - sourcePos.x;
  const dy = targetPos.y - sourcePos.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-12 || speed <= 0) {
    return { velocity: { x: speed, y: 0 }, angleRad: 0 };
  }

  if (compensateGravity && gravity?.enabled && Math.abs(gravity.y) > 1e-6 && Math.abs(gravity.x) < 1e-6) {
    const g = -gravity.y; // downward positive magnitude when gravity.y < 0
    if (g > 0 && Math.abs(dx) > 1e-9) {
      const v2 = speed * speed;
      const v4 = v2 * v2;
      const ax = Math.abs(dx);
      const disc = v4 - g * (g * ax * ax + 2 * dy * v2);
      if (disc >= 0) {
        const tanTheta = (v2 - Math.sqrt(disc)) / (g * ax);
        const theta = Math.atan(tanTheta);
        const dirX = dx >= 0 ? 1 : -1;
        const vx = dirX * speed * Math.cos(theta);
        const vy = speed * Math.sin(theta);
        return { velocity: { x: vx, y: vy }, angleRad: Math.atan2(vy, vx) };
      }
    }
  }

  const vx = (dx / dist) * speed;
  const vy = (dy / dist) * speed;
  return { velocity: { x: vx, y: vy }, angleRad: Math.atan2(vy, vx) };
}

/** 計算速度向量與裝甲表面法向量之間的入射夾角（0° = 正面垂直撞擊，90° = 掠過切線） */
export function computeImpactAngleDeg(velocity: Vec2, surfaceNormal: Vec2): number {
  const vMag = Math.hypot(velocity.x, velocity.y);
  const nMag = Math.hypot(surfaceNormal.x, surfaceNormal.y);
  if (vMag < 1e-12 || nMag < 1e-12) return 0;
  const cosTheta = clamp(
    Math.abs((velocity.x * surfaceNormal.x + velocity.y * surfaceNormal.y) / (vMag * nMag)),
    0,
    1,
  );
  return (Math.acos(cosTheta) * 180) / Math.PI;
}
