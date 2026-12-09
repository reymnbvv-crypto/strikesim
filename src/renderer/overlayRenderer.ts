import {
  computeImpactAngleDeg,
  getShapeOutlineVertices,
  localToWorld,
  type MaterialDef,
  type ObjectBlueprint,
  type SceneConfig,
  type SceneObjectInstance,
  type Vec2,
} from '../shared';
import type { CameraTransform } from './particleRenderer';

/** 世界座標 (m, Y-up) 轉畫布 CSS 座標 (px, Y-down) */
export function worldToScreen(pt: Vec2, cam: CameraTransform): Vec2 {
  return {
    x: cam.offsetX + pt.x * cam.scale,
    y: cam.offsetY - pt.y * cam.scale,
  };
}

/** 畫布 CSS 座標轉世界座標 */
export function screenToWorld(pt: Vec2, cam: CameraTransform): Vec2 {
  return {
    x: (pt.x - cam.offsetX) / cam.scale,
    y: (cam.offsetY - pt.y) / cam.scale,
  };
}

/** 計算適當的工程比例尺間距（1 / 2 / 5 × 10^n 公尺） */
export function chooseNiceGridStep(metersPerPixel: number, minPixelSpacing = 70): number {
  const target = metersPerPixel * minPixelSpacing;
  if (target <= 0 || !Number.isFinite(target)) return 0.1;
  const exp = Math.floor(Math.log10(target));
  const base = Math.pow(10, exp);
  const norm = target / base;
  if (norm <= 1) return base;
  if (norm <= 2) return 2 * base;
  if (norm <= 5) return 5 * base;
  return 10 * base;
}

export function formatMetersShort(m: number): string {
  const abs = Math.abs(m);
  if (abs === 0) return '0';
  if (abs < 0.01) return `${(m * 1000).toFixed(1)} mm`;
  if (abs < 1) return `${(m * 1000).toFixed(0)} mm`;
  return `${m.toFixed(abs < 10 ? 2 : 1)} m`;
}

/** 計算射線或拋物線與場景中其他目標多邊形邊界之最近交點與法向量 */
interface TrajectoryHit {
  point: Vec2;
  normal: Vec2;
  velocityAtHit: Vec2;
  impactAngleDeg: number;
}

function segmentIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): { t: number; point: Vec2 } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-12) return null;
  const qpx = c.x - a.x;
  const qpy = c.y - a.y;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, point: { x: a.x + t * rX, y: a.y + t * rY } };
  }
  return null;
}

function predictTrajectoryAndHit(
  source: SceneObjectInstance,
  scene: SceneConfig,
  blueprintMap: ReadonlyMap<string, ObjectBlueprint>,
): { points: Vec2[]; hit: TrajectoryHit | null } {
  const speed = Math.hypot(source.velocity.x, source.velocity.y);
  if (speed < 1e-3) return { points: [], hit: null };

  // 收集其他物件的實體多邊形邊段
  const targetEdges: Array<{ a: Vec2; b: Vec2; nx: number; ny: number }> = [];
  for (const obj of scene.objects) {
    if (obj.id === source.id) continue;
    const bp = blueprintMap.get(obj.blueprintId);
    if (!bp) continue;
    for (const shape of bp.shapes) {
      if (shape.operation !== 'add') continue;
      const localVerts = getShapeOutlineVertices(shape, 20);
      const worldVerts = localVerts.map((v) => localToWorld(v, obj.position, obj.rotation));
      for (let i = 0; i < worldVerts.length; i++) {
        const p1 = worldVerts[i];
        const p2 = worldVerts[(i + 1) % worldVerts.length];
        const ex = p2.x - p1.x;
        const ey = p2.y - p1.y;
        const len = Math.hypot(ex, ey);
        if (len < 1e-9) continue;
        targetEdges.push({ a: p1, b: p2, nx: ey / len, ny: -ex / len });
      }
    }
  }

  const maxDist = Math.hypot(scene.domain.width, scene.domain.height) * 1.15;
  const tMax = Math.min(scene.simulation.totalDuration * 1.5, maxDist / speed);
  const steps = 64;
  const dt = tMax / steps;
  const gx = scene.gravity.enabled ? scene.gravity.x : 0;
  const gy = scene.gravity.enabled ? scene.gravity.y : 0;

  const points: Vec2[] = [{ x: source.position.x, y: source.position.y }];
  let prev = { x: source.position.x, y: source.position.y };

  for (let i = 1; i <= steps; i++) {
    const t = i * dt;
    const cur = {
      x: source.position.x + source.velocity.x * t + 0.5 * gx * t * t,
      y: source.position.y + source.velocity.y * t + 0.5 * gy * t * t,
    };

    let bestHit: { t: number; point: Vec2; nx: number; ny: number } | null = null;
    for (let e = 0; e < targetEdges.length; e++) {
      const edge = targetEdges[e];
      const inter = segmentIntersect(prev, cur, edge.a, edge.b);
      if (inter && (!bestHit || inter.t < bestHit.t)) {
        bestHit = { t: inter.t, point: inter.point, nx: edge.nx, ny: edge.ny };
      }
    }

    if (bestHit) {
      const hitT = (i - 1 + bestHit.t) * dt;
      const vxHit = source.velocity.x + gx * hitT;
      const vyHit = source.velocity.y + gy * hitT;
      points.push(bestHit.point);
      const angle = computeImpactAngleDeg({ x: vxHit, y: vyHit }, { x: bestHit.nx, y: bestHit.ny });
      return {
        points,
        hit: {
          point: bestHit.point,
          normal: { x: bestHit.nx, y: bestHit.ny },
          velocityAtHit: { x: vxHit, y: vyHit },
          impactAngleDeg: angle,
        },
      };
    }

    points.push(cur);
    prev = cur;
    if (cur.x < 0 || cur.x > scene.domain.width || cur.y < 0 || cur.y > scene.domain.height) {
      break;
    }
  }

  return { points, hit: null };
}

export interface OverlayRenderOptions {
  scene: SceneConfig;
  blueprints: readonly ObjectBlueprint[];
  materials: readonly MaterialDef[];
  camera: CameraTransform;
  widthCss: number;
  heightCss: number;
  dpr: number;
  selectedObjectId: string | null;
  /** 是否處於 t = 0 編輯佈置階段（顯示向量外框、旋轉控制點、瞄準箭頭與軌跡預測） */
  showBlueprintEditorOverlay: boolean;
  /** 是否正處於「點擊畫布鎖定瞄準點」模式 */
  aimPickActive: boolean;
  /** 速度箭頭在畫布上顯示長度對應係數 */
  velocityArrowPxLen?: (speed: number) => number;
}

export function defaultVelocityArrowPx(speed: number): number {
  if (speed <= 0) return 0;
  // 對數平滑映射：10 m/s -> 48px, 1600 m/s -> 110px, 100 km/s -> 165px
  return Math.max(36, Math.min(180, 22 + Math.log10(1 + speed) * 28));
}

export function getVelocityHandleScreenPos(
  obj: SceneObjectInstance,
  cam: CameraTransform,
): Vec2 | null {
  const speed = Math.hypot(obj.velocity.x, obj.velocity.y);
  if (speed < 1e-3) return null;
  const origin = worldToScreen(obj.position, cam);
  const len = defaultVelocityArrowPx(speed);
  const ux = obj.velocity.x / speed;
  const uy = obj.velocity.y / speed;
  return {
    x: origin.x + ux * len,
    y: origin.y - uy * len,
  };
}

export function renderArenaOverlay(ctx: CanvasRenderingContext2D, opts: OverlayRenderOptions): void {
  const { scene, blueprints, materials, camera, widthCss, heightCss, dpr } = opts;
  const blueprintMap = new Map(blueprints.map((b) => [b.id, b]));
  const materialMap = new Map(materials.map((m) => [m.id, m]));

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, widthCss, heightCss);

  // 1. 試驗場世界邊界框與真實比例尺格線（僅在場地內部繪製細工程格線，保持深邃焦點）
  const pMin = worldToScreen({ x: 0, y: scene.domain.height }, camera);
  const pMax = worldToScreen({ x: scene.domain.width, y: 0 }, camera);
  const arenaW = pMax.x - pMin.x;
  const arenaH = pMax.y - pMin.y;

  ctx.fillStyle = 'rgba(13, 19, 27, 0.55)';
  ctx.fillRect(pMin.x, pMin.y, arenaW, arenaH);

  // 格線
  const stepM = chooseNiceGridStep(1 / camera.scale, 75);
  ctx.save();
  ctx.beginPath();
  ctx.rect(pMin.x, pMin.y, arenaW, arenaH);
  ctx.clip();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = stepM; x < scene.domain.width; x += stepM) {
    const sx = Math.round(camera.offsetX + x * camera.scale) + 0.5;
    ctx.moveTo(sx, pMin.y);
    ctx.lineTo(sx, pMax.y);
  }
  for (let y = stepM; y < scene.domain.height; y += stepM) {
    const sy = Math.round(camera.offsetY - y * camera.scale) + 0.5;
    ctx.moveTo(pMin.x, sy);
    ctx.lineTo(pMax.x, sy);
  }
  ctx.stroke();
  ctx.restore();

  // 2. 邊界樣式（floor 地面斜線 / wall 剛性牆框 / open 虛線框）
  ctx.save();
  if (scene.boundaryCondition === 'open') {
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(pMin.x, pMin.y, arenaW, arenaH);
  } else if (scene.boundaryCondition === 'wall') {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pMin.x, pMin.y, arenaW, arenaH);
  } else {
    // floor：三側開放虛線 + 底面實體鋼地基線
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.4)';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1;
    ctx.strokeRect(pMin.x, pMin.y, arenaW, arenaH);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pMin.x, pMax.y);
    ctx.lineTo(pMax.x, pMax.y);
    ctx.stroke();

    // 地面斜影線
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let sx = pMin.x; sx < pMax.x; sx += 12) {
      ctx.moveTo(sx, pMax.y);
      ctx.lineTo(sx - 7, pMax.y + 8);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 3. 邊緣刻度尺標籤
  ctx.fillStyle = '#64748b';
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let x = 0; x <= scene.domain.width + 1e-6; x += stepM) {
    const sx = camera.offsetX + x * camera.scale;
    if (sx < 16 || sx > widthCss - 16) continue;
    ctx.fillText(formatMetersShort(x), sx, pMax.y + 8);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let y = 0; y <= scene.domain.height + 1e-6; y += stepM) {
    const sy = camera.offsetY - y * camera.scale;
    if (sy < 12 || sy > heightCss - 12) continue;
    ctx.fillText(formatMetersShort(y), pMin.x - 8, sy);
  }

  // 4. 向量藍圖外框、選取高亮、瞄準箭頭與彈道預測（於 t=0 佈置階段顯示）
  if (opts.showBlueprintEditorOverlay) {
    for (const obj of scene.objects) {
      const bp = blueprintMap.get(obj.blueprintId);
      if (!bp) continue;
      const isSelected = obj.id === opts.selectedObjectId;
      const sorted = [...bp.shapes].sort((a, b) => a.zIndex - b.zIndex);

      for (const shape of sorted) {
        const localVerts = getShapeOutlineVertices(shape, 28);
        if (localVerts.length < 3) continue;
        const screenVerts = localVerts.map((lv) =>
          worldToScreen(localToWorld(lv, obj.position, obj.rotation), camera),
        );

        ctx.beginPath();
        ctx.moveTo(screenVerts[0].x, screenVerts[0].y);
        for (let i = 1; i < screenVerts.length; i++) {
          ctx.lineTo(screenVerts[i].x, screenVerts[i].y);
        }
        ctx.closePath();

        if (shape.operation === 'subtract') {
          ctx.fillStyle = 'rgba(10, 14, 19, 0.85)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.7)';
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          const mat = materialMap.get(shape.materialId);
          ctx.fillStyle = mat ? `${mat.color}40` : 'rgba(148, 163, 184, 0.25)';
          ctx.fill();
          ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(203, 213, 225, 0.55)';
          ctx.lineWidth = isSelected ? 1.8 : 1;
          ctx.stroke();
        }
      }

      // 中心錨點與位於物件頂部外緣的清晰標籤（避免與中央軌跡及入射角重疊）
      const center = worldToScreen(obj.position, camera);
      let minScreenY = center.y;
      for (const shape of sorted) {
        if (shape.operation !== 'add') continue;
        const lv = getShapeOutlineVertices(shape, 12);
        for (let i = 0; i < lv.length; i++) {
          const sy = worldToScreen(localToWorld(lv[i], obj.position, obj.rotation), camera).y;
          if (sy < minScreenY) minScreenY = sy;
        }
      }
      ctx.fillStyle = isSelected ? '#38bdf8' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(center.x, center.y, isSelected ? 4 : 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 11px "Inter", "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const anchorBadge = obj.anchorMode !== 'none' ? ' [支撐]' : '';
      ctx.fillStyle = isSelected ? '#e0f2fe' : '#cbd5e1';
      ctx.fillText(`${obj.label}${anchorBadge}`, center.x, minScreenY - 8);

      // 5. 運動軌跡預測虛線 + 預計撞擊點與入射夾角標註
      const speed = Math.hypot(obj.velocity.x, obj.velocity.y);
      if (speed > 1e-3) {
        const pred = predictTrajectoryAndHit(obj, scene, blueprintMap);
        if (pred.points.length >= 2) {
          ctx.save();
          ctx.strokeStyle = isSelected ? 'rgba(56, 189, 248, 0.75)' : 'rgba(245, 158, 11, 0.45)';
          ctx.lineWidth = isSelected ? 1.6 : 1.1;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          const p0 = worldToScreen(pred.points[0], camera);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < pred.points.length; i++) {
            const sp = worldToScreen(pred.points[i], camera);
            ctx.lineTo(sp.x, sp.y);
          }
          ctx.stroke();
          ctx.restore();
        }

        if (pred.hit) {
          const hp = worldToScreen(pred.hit.point, camera);
          ctx.save();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 5, 0, Math.PI * 2);
          ctx.moveTo(hp.x - 9, hp.y);
          ctx.lineTo(hp.x + 9, hp.y);
          ctx.moveTo(hp.x, hp.y - 9);
          ctx.lineTo(hp.x, hp.y + 9);
          ctx.stroke();

          // 入射角工程標註牌（置於撞擊點右下避免擋住頂部標籤與速度文字）
          const tag = `入射角 ${pred.hit.impactAngleDeg.toFixed(1)}°`;
          ctx.font = '600 10px "JetBrains Mono", "Noto Sans TC", sans-serif';
          const tw = ctx.measureText(tag).width + 10;
          ctx.fillStyle = 'rgba(15, 23, 34, 0.92)';
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = 1;
          ctx.fillRect(hp.x + 10, hp.y + 10, tw, 18);
          ctx.strokeRect(hp.x + 10, hp.y + 10, tw, 18);
          ctx.fillStyle = '#fbbf24';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, hp.x + 15, hp.y + 19);
          ctx.restore();
        }

        // 速度箭頭與拖曳控制頭
        const tip = getVelocityHandleScreenPos(obj, camera);
        if (tip) {
          ctx.save();
          ctx.strokeStyle = isSelected ? '#38bdf8' : '#f59e0b';
          ctx.fillStyle = isSelected ? '#38bdf8' : '#f59e0b';
          ctx.lineWidth = isSelected ? 2.4 : 1.6;
          ctx.beginPath();
          ctx.moveTo(center.x, center.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();

          const ang = Math.atan2(tip.y - center.y, tip.x - center.x);
          const head = 9;
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(tip.x - head * Math.cos(ang - 0.42), tip.y - head * Math.sin(ang - 0.42));
          ctx.lineTo(tip.x - head * Math.cos(ang + 0.42), tip.y - head * Math.sin(ang + 0.42));
          ctx.closePath();
          ctx.fill();

          if (isSelected) {
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 6, 0, Math.PI * 2);
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          const speedLabel = speed >= 1000 ? `${(speed / 1000).toFixed(2)} km/s` : `${speed.toFixed(0)} m/s`;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isSelected ? '#7dd3fc' : '#fcd34d';
          ctx.fillText(speedLabel, (center.x + tip.x) * 0.5, Math.max(center.y, tip.y) + 8);
          ctx.restore();
        }
      }
    }
  }

  // 6. 左下角實體工程比例尺條（附半透明深色底框避免與軸刻度重疊）
  const barPx = stepM * camera.scale;
  if (barPx >= 35 && barPx <= 220) {
    const bx = 14;
    const by = heightCss - 12;
    ctx.fillStyle = 'rgba(10, 14, 19, 0.82)';
    ctx.fillRect(bx - 6, by - 22, barPx + 12, 26);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx, by - 5);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + barPx, by);
    ctx.lineTo(bx + barPx, by - 5);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(formatMetersShort(stepM), bx + barPx * 0.5, by - 5);
  }

  // 7. 瞄準點選模式提示框線
  if (opts.aimPickActive) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, widthCss - 4, heightCss - 4);
  }

  ctx.restore();
}
