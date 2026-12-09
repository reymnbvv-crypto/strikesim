import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Maximize2 } from 'lucide-react';
import {
  HYPERVELOCITY_WARNING_SPEED,
  computeAimVelocity,
  evaluateBlueprintAtPoint,
  worldToLocal,
  type EngineInfo,
  type FrameData,
  type MaterialDef,
  type ObjectBlueprint,
  type SceneConfig,
  type SceneObjectInstance,
  type VisualizationMode,
} from '../../shared';
import { VISUALIZATION_LABELS } from '../../renderer/colorMaps';
import {
  getVelocityHandleScreenPos,
  renderArenaOverlay,
  screenToWorld,
} from '../../renderer/overlayRenderer';
import { ParticleRenderer, type CameraTransform } from '../../renderer/particleRenderer';
import { formatPressureSI, formatSpeedSI, formatTempSI, formatTimeSI } from '../store/formatters';

interface ArenaCanvasProps {
  scene: SceneConfig;
  blueprints: ObjectBlueprint[];
  materials: MaterialDef[];
  engineInfo: EngineInfo | null;
  currentFrame: FrameData | null;
  isAtInitialTime: boolean;
  vizMode: VisualizationMode;
  onVizModeChange: (mode: VisualizationMode) => void;
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  aimPickActive: boolean;
  onFinishAimPick: () => void;
  onUpdateObject: (id: string, patch: Partial<SceneObjectInstance>) => void;
  onSwitchToHyperMode: () => void;
  scaleHints: { maxStress: number; maxSpeed: number; maxTemp: number };
}

type DragState =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; origOffsetX: number; origOffsetY: number }
  | { kind: 'move_obj'; objectId: string; offsetWorldX: number; offsetWorldY: number }
  | { kind: 'vel_handle'; objectId: string };

const VIZ_MODES: VisualizationMode[] = [
  'material',
  'temperature',
  'stress',
  'velocity',
  'phase_damage',
];

export function ArenaCanvas({
  scene,
  blueprints,
  materials,
  engineInfo,
  currentFrame,
  isAtInitialTime,
  vizMode,
  onVizModeChange,
  selectedObjectId,
  onSelectObject,
  aimPickActive,
  onFinishAimPick,
  onUpdateObject,
  onSwitchToHyperMode,
  scaleHints,
}: ArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ParticleRenderer | null>(null);
  const dragRef = useRef<DragState>({ kind: 'none' });

  const [size, setSize] = useState({ width: 800, height: 500 });
  const [camera, setCamera] = useState<CameraTransform>({ offsetX: 60, offsetY: 440, scale: 360 });
  const [isWebGL2, setIsWebGL2] = useState(true);

  const fitCamera = useCallback(
    (w = size.width, h = size.height) => {
      const padX = 58;
      const padTop = 54;
      const padBottom = 72;
      const availW = Math.max(100, w - padX * 2);
      const availH = Math.max(100, h - padTop - padBottom);
      const scale = Math.min(availW / scene.domain.width, availH / scene.domain.height);
      const arenaPxW = scene.domain.width * scale;
      const arenaPxH = scene.domain.height * scale;
      const offsetX = (w - arenaPxW) * 0.5;
      const offsetY = padTop + (availH + arenaPxH) * 0.5;
      setCamera({ offsetX, offsetY, scale });
    },
    [scene.domain.width, scene.domain.height, size.width, size.height],
  );

  // 初始化 WebGL2 粒子渲染器
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    const renderer = new ParticleRenderer(glCanvas);
    rendererRef.current = renderer;
    setIsWebGL2(renderer.isWebGL2());
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // 響應式畫布尺寸追蹤
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      setSize({ width: w, height: h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 場地尺寸或畫布初次載入時自動適配視野
  const lastDomainKeyRef = useRef('');
  useEffect(() => {
    const key = `${scene.id}:${scene.domain.width}x${scene.domain.height}`;
    if (size.width > 200 && lastDomainKeyRef.current !== key) {
      lastDomainKeyRef.current = key;
      fitCamera(size.width, size.height);
    }
  }, [scene.id, scene.domain.width, scene.domain.height, size.width, size.height, fitCamera]);

  // 同步雙畫布實體像素解析度並繪製粒子層與向量 HUD 層
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!glCanvas || !hudCanvas) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.floor(size.width * dpr);
    const ph = Math.floor(size.height * dpr);

    if (glCanvas.width !== pw || glCanvas.height !== ph) {
      glCanvas.width = pw;
      glCanvas.height = ph;
    }
    if (hudCanvas.width !== pw || hudCanvas.height !== ph) {
      hudCanvas.width = pw;
      hudCanvas.height = ph;
    }

    const palette = engineInfo?.materialPalette ?? materials;
    const cellSize = engineInfo?.cellSize ?? Math.max(scene.domain.width, scene.domain.height) / 160;

    rendererRef.current?.render(
      currentFrame,
      palette,
      cellSize,
      scene.simulation.particlesPerCell,
      vizMode,
      camera,
      dpr,
      scene.simulation.ambientTemperature,
      scaleHints,
    );

    const ctx = hudCanvas.getContext('2d');
    if (ctx) {
      renderArenaOverlay(ctx, {
        scene,
        blueprints,
        materials,
        camera,
        widthCss: size.width,
        heightCss: size.height,
        dpr,
        selectedObjectId,
        showBlueprintEditorOverlay: isAtInitialTime,
        aimPickActive,
      });
    }
  }, [
    size,
    camera,
    currentFrame,
    engineInfo,
    scene,
    blueprints,
    materials,
    vizMode,
    selectedObjectId,
    isAtInitialTime,
    aimPickActive,
    scaleHints,
  ]);

  const getPointerCss = (ev: React.PointerEvent | React.WheelEvent) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };

  const hitTestObject = (worldPt: { x: number; y: number }): SceneObjectInstance | null => {
    const bpMap = new Map(blueprints.map((b) => [b.id, b]));
    // 反向遍歷讓後加入的物件優先被點選
    for (let i = scene.objects.length - 1; i >= 0; i--) {
      const obj = scene.objects[i];
      const bp = bpMap.get(obj.blueprintId);
      if (!bp) continue;
      const local = worldToLocal(worldPt, obj.position, obj.rotation);
      if (evaluateBlueprintAtPoint(local.x, local.y, bp) !== null) {
        return obj;
      }
    }
    return null;
  };

  const handlePointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getPointerCss(ev);
    const worldPt = screenToWorld(pt, camera);

    // 中鍵或 Alt+左鍵平移畫布
    if (ev.button === 1 || (ev.button === 0 && ev.altKey)) {
      dragRef.current = {
        kind: 'pan',
        startX: pt.x,
        startY: pt.y,
        origOffsetX: camera.offsetX,
        origOffsetY: camera.offsetY,
      };
      ev.currentTarget.setPointerCapture(ev.pointerId);
      return;
    }

    if (ev.button !== 0) return;

    // 瞄準點選模式：點擊畫布任一處直接讓選取物件指向目標
    if (aimPickActive && selectedObjectId) {
      const src = scene.objects.find((o) => o.id === selectedObjectId);
      if (src) {
        const hitObj = hitTestObject(worldPt);
        const targetPt = hitObj && hitObj.id !== src.id ? hitObj.position : worldPt;
        const curSpd = Math.hypot(src.velocity.x, src.velocity.y);
        const spd = curSpd > 1 ? curSpd : 1000;
        const aim = computeAimVelocity(src.position, targetPt, spd, scene.gravity, false);
        onUpdateObject(src.id, {
          velocity: aim.velocity,
          rotation: src.alignToVelocity ? aim.angleRad : src.rotation,
          aimTarget:
            hitObj && hitObj.id !== src.id
              ? { mode: 'object', targetInstanceId: hitObj.id }
              : { mode: 'point', point: targetPt },
        });
      }
      onFinishAimPick();
      return;
    }

    // 編輯模式 (t=0)：優先偵測選取物件的速度箭頭控制點
    if (isAtInitialTime && selectedObjectId) {
      const sel = scene.objects.find((o) => o.id === selectedObjectId);
      if (sel) {
        const tip = getVelocityHandleScreenPos(sel, camera);
        if (tip && Math.hypot(pt.x - tip.x, pt.y - tip.y) <= 14) {
          dragRef.current = { kind: 'vel_handle', objectId: sel.id };
          ev.currentTarget.setPointerCapture(ev.pointerId);
          return;
        }
      }
    }

    // 偵測點選物件
    if (isAtInitialTime) {
      const hitObj = hitTestObject(worldPt);
      if (hitObj) {
        onSelectObject(hitObj.id);
        dragRef.current = {
          kind: 'move_obj',
          objectId: hitObj.id,
          offsetWorldX: hitObj.position.x - worldPt.x,
          offsetWorldY: hitObj.position.y - worldPt.y,
        };
        ev.currentTarget.setPointerCapture(ev.pointerId);
        return;
      }
    }

    // 拖曳空白背景平移視野
    dragRef.current = {
      kind: 'pan',
      startX: pt.x,
      startY: pt.y,
      origOffsetX: camera.offsetX,
      origOffsetY: camera.offsetY,
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.kind === 'none') return;
    const pt = getPointerCss(ev);

    if (drag.kind === 'pan') {
      setCamera((c) => ({
        ...c,
        offsetX: drag.origOffsetX + (pt.x - drag.startX),
        offsetY: drag.origOffsetY + (pt.y - drag.startY),
      }));
      return;
    }

    const worldPt = screenToWorld(pt, camera);
    if (drag.kind === 'move_obj') {
      const nx = Math.max(0.01, Math.min(scene.domain.width - 0.01, worldPt.x + drag.offsetWorldX));
      const ny = Math.max(0.01, Math.min(scene.domain.height - 0.01, worldPt.y + drag.offsetWorldY));
      onUpdateObject(drag.objectId, { position: { x: nx, y: ny } });
      return;
    }

    if (drag.kind === 'vel_handle') {
      const obj = scene.objects.find((o) => o.id === drag.objectId);
      if (!obj) return;
      const dx = worldPt.x - obj.position.x;
      const dy = worldPt.y - obj.position.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) return;
      // 拖曳速度箭頭時保留現有速度量級，僅直覺調整瞄準方向（精確數值由右側調整）
      const curSpd = Math.max(10, Math.hypot(obj.velocity.x, obj.velocity.y));
      const angle = Math.atan2(dy, dx);
      onUpdateObject(obj.id, {
        velocity: { x: curSpd * Math.cos(angle), y: curSpd * Math.sin(angle) },
        rotation: obj.alignToVelocity ? angle : obj.rotation,
        aimTarget: { mode: 'point', point: worldPt },
      });
    }
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.kind !== 'none') {
      dragRef.current = { kind: 'none' };
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleWheel = (ev: React.WheelEvent<HTMLCanvasElement>) => {
    ev.preventDefault();
    const pt = getPointerCss(ev);
    const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
    setCamera((c) => {
      const nextScale = Math.max(8, Math.min(12000, c.scale * factor));
      const ratio = nextScale / c.scale;
      return {
        scale: nextScale,
        offsetX: pt.x - (pt.x - c.offsetX) * ratio,
        offsetY: pt.y - (pt.y - c.offsetY) * ratio,
      };
    });
  };

  // 偵測是否超出 5 km/s 但仍處一般模式
  const maxObjInitSpeed = scene.objects.reduce(
    (m, o) => Math.max(m, Math.hypot(o.velocity.x, o.velocity.y)),
    0,
  );
  const showHyperSuggestion =
    scene.timeMode === 'standard' && maxObjInitSpeed >= HYPERVELOCITY_WARNING_SPEED;

  return (
    <div
      ref={containerRef}
      className="viewport-stage"
      style={{ cursor: aimPickActive ? 'crosshair' : 'default' }}
    >
      <canvas ref={glCanvasRef} className="viewport-canvas" />
      <canvas
        ref={hudCanvasRef}
        id="arena-interactive-canvas"
        className="viewport-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      />

      {/* 頂部懸浮視圖切換與即時狀態列 */}
      <div className="viewport-hud-top">
        <div className="hud-bar" role="group" aria-label="科學視覺化模式">
          {VIZ_MODES.map((m) => (
            <button
              key={m}
              id={`viz-btn-${m}`}
              type="button"
              className={`segmented-btn ${vizMode === m ? 'active' : ''}`}
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => onVizModeChange(m)}
            >
              {VISUALIZATION_LABELS[m]}
            </button>
          ))}
        </div>

        <div className="hud-status">
          <span>
            粒子 <strong>{(currentFrame?.particleCount ?? engineInfo?.particleCount ?? 0).toLocaleString()}</strong>
          </span>
          <span>
            t = <strong>{formatTimeSI(currentFrame?.time ?? 0)}</strong>
          </span>
          <span>
            dt = <strong>{formatTimeSI(currentFrame?.lastDt ?? engineInfo?.estimatedInitialDt ?? 0)}</strong>
          </span>
          <span className="badge badge-emerald">{isWebGL2 ? 'WebGL2' : '2D'}</span>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ width: 22, height: 22 }}
            title="視野重設適配試驗場"
            onClick={() => fitCamera()}
          >
            <Maximize2 size={12} />
          </button>
        </div>
      </div>

      {/* 超高速防呆切換提示 */}
      {showHyperSuggestion && (
        <div className="hyper-banner">
          <AlertTriangle size={15} />
          <span>
            偵測到超高速物件（{formatSpeedSI(maxObjInitSpeed)} ≥ 5 km/s），建議切換至超級微秒模式以精細捕捉衝擊汽化瞬間。
          </span>
          <button
            type="button"
            className="btn btn-amber btn-xs"
            onClick={onSwitchToHyperMode}
          >
            立即切換 µs 模式
          </button>
        </div>
      )}

      {/* 瞄準點選提示 */}
      {aimPickActive && (
        <div className="hyper-banner">
          <span>點擊畫布上任意位置或目標物件，即可讓選取物件直接瞄準該方向（Esc 取消）。</span>
          <button type="button" className="btn btn-xs" onClick={onFinishAimPick}>
            取消
          </button>
        </div>
      )}

      {/* 右下角科學色階圖例 */}
      {vizMode !== 'material' && (
        <div className="legend-bar">
          <div style={{ color: '#cbd5e1', fontWeight: 600 }}>{VISUALIZATION_LABELS[vizMode]}</div>
          {vizMode === 'temperature' && (
            <>
              <div
                className="legend-gradient"
                style={{
                  background:
                    'linear-gradient(90deg, #121f38 0%, #b82614 40%, #f77317 65%, #fce057 82%, #ebfcff 100%)',
                }}
              />
              <div className="legend-labels">
                <span>{formatTempSI(scene.simulation.ambientTemperature)}</span>
                <span>{formatTempSI(scaleHints.maxTemp)}</span>
              </div>
            </>
          )}
          {vizMode === 'stress' && (
            <>
              <div
                className="legend-gradient"
                style={{
                  background:
                    'linear-gradient(90deg, #142436 0%, #0f7a9e 35%, #24c28f 60%, #f5b824 82%, #f03838 100%)',
                }}
              />
              <div className="legend-labels">
                <span>0 Pa</span>
                <span>{formatPressureSI(scaleHints.maxStress)}</span>
              </div>
            </>
          )}
          {vizMode === 'velocity' && (
            <>
              <div
                className="legend-gradient"
                style={{
                  background:
                    'linear-gradient(90deg, #14243d 0%, #0d85c7 40%, #2ed1b8 72%, #fae047 100%)',
                }}
              />
              <div className="legend-labels">
                <span>0 m/s</span>
                <span>{formatSpeedSI(scaleHints.maxSpeed)}</span>
              </div>
            </>
          )}
          {vizMode === 'phase_damage' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: 220 }}>
              <span style={{ color: '#6485a8' }}>● 固態</span>
              <span style={{ color: '#ef4444' }}>● 斷裂損傷</span>
              <span style={{ color: '#facc15' }}>● 熔化中</span>
              <span style={{ color: '#fb7185' }}>● 液態</span>
              <span style={{ color: '#7dd3fc' }}>● 汽化氣雲</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
