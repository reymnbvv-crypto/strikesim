import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Download,
  Hexagon,
  MinusSquare,
  PenTool,
  PlayCircle,
  Save,
  Square,
  Trash2,
  Triangle,
  Upload,
} from 'lucide-react';
import {
  computeBlueprintBounds,
  getShapeOutlineVertices,
  isPointInShape,
  type BlueprintCategory,
  type BondingMode,
  type MaterialDef,
  type ObjectBlueprint,
  type ShapeOperation,
  type Vec2,
  type VectorShape,
} from '../../shared';
import { chooseNiceGridStep, formatMetersShort } from '../../renderer/overlayRenderer';

interface ObjectStudioProps {
  initialBlueprint: ObjectBlueprint;
  materials: MaterialDef[];
  onSaveBlueprint: (bp: ObjectBlueprint, saveAsNew: boolean) => void;
  onExportBlueprint: (bp: ObjectBlueprint) => void;
  onImportBlueprintText: (text: string) => void;
  onSendToArena: (bp: ObjectBlueprint) => void;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ObjectStudio({
  initialBlueprint,
  materials,
  onSaveBlueprint,
  onExportBlueprint,
  onImportBlueprintText,
  onSendToArena,
}: ObjectStudioProps) {
  const [bp, setBp] = useState<ObjectBlueprint>(() => structuredClone(initialBlueprint));
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(
    initialBlueprint.shapes[0]?.id ?? null,
  );
  const [snapMm, setSnapMm] = useState<number>(5);
  const [scale, setScale] = useState<number>(900); // px / m
  const [pan, setPan] = useState<Vec2>({ x: 0, y: 0 });
  const [drawingFreeform, setDrawingFreeform] = useState<Vec2[] | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<
    | { kind: 'none' }
    | { kind: 'pan'; startX: number; startY: number; origPan: Vec2 }
    | { kind: 'move_shape'; shapeId: string; offsetLocal: Vec2 }
  >({ kind: 'none' });
  const [canvasSize, setCanvasSize] = useState({ width: 700, height: 500 });

  useEffect(() => {
    setBp(structuredClone(initialBlueprint));
    setSelectedShapeId(initialBlueprint.shapes[0]?.id ?? null);
    setDrawingFreeform(null);
    const bounds = computeBlueprintBounds(initialBlueprint);
    const span = Math.max(0.08, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
    setScale(Math.max(120, Math.min(4000, 320 / span)));
    setPan({ x: 0, y: 0 });
  }, [initialBlueprint]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setCanvasSize({ width: Math.max(200, Math.floor(r.width)), height: Math.max(200, Math.floor(r.height)) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const selectedShape = bp.shapes.find((s) => s.id === selectedShapeId) ?? null;

  const toScreen = (pt: Vec2): Vec2 => ({
    x: canvasSize.width * 0.5 + pan.x + pt.x * scale,
    y: canvasSize.height * 0.5 + pan.y - pt.y * scale,
  });

  const toLocal = (pt: Vec2): Vec2 => ({
    x: (pt.x - canvasSize.width * 0.5 - pan.x) / scale,
    y: (canvasSize.height * 0.5 + pan.y - pt.y) / scale,
  });

  const snapVal = (m: number): number => {
    if (snapMm <= 0) return m;
    const step = snapMm / 1000;
    return Math.round(m / step) * step;
  };

  // 繪製向量工坊畫布
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);

    const origin = toScreen({ x: 0, y: 0 });
    const stepM = chooseNiceGridStep(1 / scale, 64);

    // 工程格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const minWorldX = -((canvasSize.width * 0.5 + pan.x) / scale);
    const maxWorldX = (canvasSize.width * 0.5 - pan.x) / scale;
    const minWorldY = -((canvasSize.height * 0.5 - pan.y) / scale);
    const maxWorldY = (canvasSize.height * 0.5 + pan.y) / scale;

    for (let x = Math.floor(minWorldX / stepM) * stepM; x <= maxWorldX; x += stepM) {
      const sx = Math.round(origin.x + x * scale) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, canvasSize.height);
    }
    for (let y = Math.floor(minWorldY / stepM) * stepM; y <= maxWorldY; y += stepM) {
      const sy = Math.round(origin.y - y * scale) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(canvasSize.width, sy);
    }
    ctx.stroke();

    // 中心 X / Y 軸線
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, Math.round(origin.y) + 0.5);
    ctx.lineTo(canvasSize.width, Math.round(origin.y) + 0.5);
    ctx.moveTo(Math.round(origin.x) + 0.5, 0);
    ctx.lineTo(Math.round(origin.x) + 0.5, canvasSize.height);
    ctx.stroke();

    // 依 zIndex 繪製全部圖元
    const matMap = new Map(materials.map((m) => [m.id, m]));
    const sorted = [...bp.shapes].sort((a, b) => a.zIndex - b.zIndex);

    for (const shape of sorted) {
      const verts = getShapeOutlineVertices(shape, 36);
      if (verts.length < 3) continue;
      const isSel = shape.id === selectedShapeId;

      ctx.beginPath();
      const s0 = toScreen(verts[0]);
      ctx.moveTo(s0.x, s0.y);
      for (let i = 1; i < verts.length; i++) {
        const sp = toScreen(verts[i]);
        ctx.lineTo(sp.x, sp.y);
      }
      ctx.closePath();

      if (shape.operation === 'subtract') {
        ctx.fillStyle = 'rgba(9, 13, 18, 0.92)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = isSel ? '#f87171' : 'rgba(239, 68, 68, 0.65)';
        ctx.lineWidth = isSel ? 2.2 : 1.3;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const mat = matMap.get(shape.materialId);
        ctx.fillStyle = mat ? `${mat.color}99` : 'rgba(148, 163, 184, 0.5)';
        ctx.fill();
        ctx.strokeStyle = isSel ? '#38bdf8' : '#cbd5e1';
        ctx.lineWidth = isSel ? 2.2 : 1.1;
        ctx.stroke();
      }
    }

    // 整體包圍盒尺寸標註
    const bounds = computeBlueprintBounds(bp);
    const spanW = bounds.maxX - bounds.minX;
    const spanH = bounds.maxY - bounds.minY;
    if (spanW > 1e-6 && spanH > 1e-6) {
      const tl = toScreen({ x: bounds.minX, y: bounds.maxY });
      const br = toScreen({ x: bounds.maxX, y: bounds.minY });
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.setLineDash([3, 4]);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`W = ${formatMetersShort(spanW)}`, (tl.x + br.x) * 0.5, tl.y - 8);
      ctx.textAlign = 'left';
      ctx.fillText(`H = ${formatMetersShort(spanH)}`, br.x + 8, (tl.y + br.y) * 0.5 + 4);
      ctx.restore();
    }

    // 自由多邊形繪製草稿
    if (drawingFreeform && drawingFreeform.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const p0 = toScreen(drawingFreeform[0]);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < drawingFreeform.length; i++) {
        const p = toScreen(drawingFreeform[i]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      for (const v of drawingFreeform) {
        const sv = toScreen(v);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sv.x, sv.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 比例尺條
    const barPx = stepM * scale;
    if (barPx >= 35 && barPx <= 220) {
      const bx = 16;
      const by = canvasSize.height - 16;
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
      ctx.fillText(formatMetersShort(stepM), bx + barPx * 0.5, by - 6);
    }

    ctx.restore();
  }, [bp, materials, selectedShapeId, scale, pan, canvasSize, drawingFreeform]);

  const addShape = (kind: VectorShape['kind'], operation: ShapeOperation = 'add') => {
    const maxZ = bp.shapes.reduce((m, s) => Math.max(m, s.zIndex), -1);
    const defaultMat = materials[0]?.id ?? 'structural_steel';
    const base = {
      id: uid('shape'),
      materialId: defaultMat,
      operation,
      bonding: (operation === 'subtract' ? 'contact' : 'fused') as BondingMode,
      x: 0,
      y: 0,
      rotation: 0,
      zIndex: maxZ + 1,
    };

    let shape: VectorShape;
    if (kind === 'rect') {
      shape = {
        ...base,
        name: operation === 'subtract' ? '矩形挖空' : '矩形板件',
        kind: 'rect',
        width: operation === 'subtract' ? 0.04 : 0.08,
        height: operation === 'subtract' ? 0.08 : 0.24,
      };
    } else if (kind === 'circle') {
      shape = {
        ...base,
        name: operation === 'subtract' ? '圓形空腔' : '圓／橢圓體',
        kind: 'circle',
        radiusX: 0.04,
        radiusY: 0.04,
      };
    } else if (kind === 'polygon') {
      shape = {
        ...base,
        name: '正多邊形',
        kind: 'polygon',
        sides: 6,
        radius: 0.05,
      };
    } else if (kind === 'tapered_rod') {
      shape = {
        ...base,
        name: '漸縮流線柱體',
        kind: 'tapered_rod',
        length: 0.26,
        diameter: 0.036,
        noseRatio: 0.35,
        bluntness: 0.25,
      };
    } else {
      shape = {
        ...base,
        name: '自由多邊形',
        kind: 'freeform',
        vertices: [
          { x: -0.06, y: -0.04 },
          { x: 0.07, y: -0.02 },
          { x: 0.02, y: 0.06 },
        ],
      };
    }

    setBp((prev) => ({ ...prev, shapes: [...prev.shapes, shape] }));
    setSelectedShapeId(shape.id);
  };

  const updateShape = (id: string, patch: Partial<VectorShape>) => {
    setBp((prev) => ({
      ...prev,
      shapes: prev.shapes.map((s) => (s.id === id ? ({ ...s, ...patch } as VectorShape) : s)),
    }));
  };

  const deleteShape = (id: string) => {
    setBp((prev) => {
      const next = prev.shapes.filter((s) => s.id !== id);
      if (selectedShapeId === id) setSelectedShapeId(next[0]?.id ?? null);
      return { ...prev, shapes: next };
    });
  };

  const duplicateShape = (id: string) => {
    const src = bp.shapes.find((s) => s.id === id);
    if (!src) return;
    const maxZ = bp.shapes.reduce((m, s) => Math.max(m, s.zIndex), 0);
    const copy: VectorShape = {
      ...structuredClone(src),
      id: uid('shape'),
      name: `${src.name || src.kind} 複本`,
      x: src.x + 0.02,
      zIndex: maxZ + 1,
    };
    setBp((prev) => ({ ...prev, shapes: [...prev.shapes, copy] }));
    setSelectedShapeId(copy.id);
  };

  const reorderShape = (id: string, dir: -1 | 1) => {
    const sorted = [...bp.shapes].sort((a, b) => a.zIndex - b.zIndex);
    const idx = sorted.findIndex((s) => s.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= sorted.length) return;
    [sorted[idx], sorted[target]] = [sorted[target], sorted[idx]];
    const normalized = sorted.map((s, i) => ({ ...s, zIndex: i }));
    setBp((prev) => ({ ...prev, shapes: normalized }));
  };

  const finishFreeform = () => {
    if (!drawingFreeform || drawingFreeform.length < 3) {
      setDrawingFreeform(null);
      return;
    }
    const cx = drawingFreeform.reduce((a, p) => a + p.x, 0) / drawingFreeform.length;
    const cy = drawingFreeform.reduce((a, p) => a + p.y, 0) / drawingFreeform.length;
    const maxZ = bp.shapes.reduce((m, s) => Math.max(m, s.zIndex), -1);
    const shape: VectorShape = {
      id: uid('shape'),
      name: '自繪自由多邊形',
      kind: 'freeform',
      materialId: materials[0]?.id ?? 'structural_steel',
      operation: 'add',
      bonding: 'fused',
      x: cx,
      y: cy,
      rotation: 0,
      zIndex: maxZ + 1,
      vertices: drawingFreeform.map((p) => ({ x: p.x - cx, y: p.y - cy })),
    };
    setBp((prev) => ({ ...prev, shapes: [...prev.shapes, shape] }));
    setSelectedShapeId(shape.id);
    setDrawingFreeform(null);
  };

  const handleCanvasPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const pt = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    const localPt = toLocal(pt);

    if (ev.button === 1 || (ev.button === 0 && ev.altKey)) {
      dragRef.current = { kind: 'pan', startX: pt.x, startY: pt.y, origPan: { ...pan } };
      ev.currentTarget.setPointerCapture(ev.pointerId);
      return;
    }
    if (ev.button !== 0) return;

    if (drawingFreeform !== null) {
      const snapped = { x: snapVal(localPt.x), y: snapVal(localPt.y) };
      if (drawingFreeform.length >= 3) {
        const firstScreen = toScreen(drawingFreeform[0]);
        if (Math.hypot(pt.x - firstScreen.x, pt.y - firstScreen.y) < 12) {
          finishFreeform();
          return;
        }
      }
      setDrawingFreeform([...drawingFreeform, snapped]);
      return;
    }

    // 反向 zIndex 點選形狀
    const desc = [...bp.shapes].sort((a, b) => b.zIndex - a.zIndex);
    for (const s of desc) {
      if (isPointInShape(localPt.x, localPt.y, s)) {
        setSelectedShapeId(s.id);
        dragRef.current = {
          kind: 'move_shape',
          shapeId: s.id,
          offsetLocal: { x: s.x - localPt.x, y: s.y - localPt.y },
        };
        ev.currentTarget.setPointerCapture(ev.pointerId);
        return;
      }
    }

    dragRef.current = { kind: 'pan', startX: pt.x, startY: pt.y, origPan: { ...pan } };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleCanvasPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.kind === 'none') return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const pt = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };

    if (d.kind === 'pan') {
      setPan({ x: d.origPan.x + (pt.x - d.startX), y: d.origPan.y + (pt.y - d.startY) });
    } else if (d.kind === 'move_shape') {
      const lp = toLocal(pt);
      updateShape(d.shapeId, {
        x: snapVal(lp.x + d.offsetLocal.x),
        y: snapVal(lp.y + d.offsetLocal.y),
      });
    }
  };

  const handleCanvasPointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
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
    const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
    setScale((s) => Math.max(40, Math.min(12000, s * factor)));
  };

  const sortedLayers = [...bp.shapes].sort((a, b) => b.zIndex - a.zIndex);

  return (
    <div className="workspace-studio">
      {/* 左側：新增圖元與圖層堆疊 */}
      <aside className="sidebar-left">
        <div className="panel-scroll">
          <section className="panel-section">
            <div className="section-header">
              <span className="section-title">新增向量幾何元素</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button type="button" className="btn" onClick={() => addShape('rect', 'add')}>
                <Square size={13} /> 矩形板件
              </button>
              <button type="button" className="btn" onClick={() => addShape('circle', 'add')}>
                <Circle size={13} /> 圓／橢圓
              </button>
              <button type="button" className="btn" onClick={() => addShape('polygon', 'add')}>
                <Hexagon size={13} /> 正多邊形
              </button>
              <button type="button" className="btn" onClick={() => addShape('tapered_rod', 'add')}>
                <Triangle size={13} /> 漸縮圓桿
              </button>
              <button
                type="button"
                className={`btn ${drawingFreeform !== null ? 'btn-amber' : ''}`}
                onClick={() => setDrawingFreeform(drawingFreeform ? null : [])}
              >
                <PenTool size={13} /> 手繪多邊形
              </button>
              <button type="button" className="btn btn-danger" onClick={() => addShape('rect', 'subtract')}>
                <MinusSquare size={13} /> 布林挖空
              </button>
            </div>
            {drawingFreeform !== null && (
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  style={{ flex: 1 }}
                  disabled={drawingFreeform.length < 3}
                  onClick={finishFreeform}
                >
                  閉合多邊形 ({drawingFreeform.length} 點)
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setDrawingFreeform(null)}
                >
                  取消
                </button>
              </div>
            )}
          </section>

          <section className="panel-section">
            <div className="section-header">
              <span className="section-title">圖層堆疊 (zIndex 由上而下)</span>
            </div>
            <div className="item-list">
              {sortedLayers.map((s) => {
                const mat = materials.find((m) => m.id === s.materialId);
                return (
                  <div
                    key={s.id}
                    className={`list-item ${s.id === selectedShapeId ? 'selected' : ''}`}
                    onClick={() => setSelectedShapeId(s.id)}
                  >
                    <span
                      className="swatch"
                      style={{
                        background: s.operation === 'subtract' ? '#ef4444' : mat?.color ?? '#64748b',
                      }}
                    />
                    <div className="list-item-main">
                      <span className="list-item-title">
                        {s.operation === 'subtract' ? '[挖空] ' : ''}
                        {s.name || s.kind}
                      </span>
                      <span className="list-item-meta">
                        z={s.zIndex} · {s.operation === 'subtract' ? 'subtract' : mat?.name ?? s.materialId} ·{' '}
                        {s.bonding}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 1 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        title="上移圖層"
                        onClick={() => reorderShape(s.id, 1)}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        title="下移圖層"
                        onClick={() => reorderShape(s.id, -1)}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        title="複製"
                        onClick={() => duplicateShape(s.id)}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        title="刪除"
                        onClick={() => deleteShape(s.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </aside>

      {/* 中央：向量繪圖編輯畫布 */}
      <div
        ref={stageRef}
        className="viewport-stage"
        style={{ cursor: drawingFreeform !== null ? 'crosshair' : 'default' }}
      >
        <canvas
          ref={canvasRef}
          id="studio-vector-canvas"
          className="viewport-canvas"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onWheel={handleWheel}
        />

        <div className="viewport-hud-top">
          <div className="hud-bar">
            <span className="mono" style={{ fontSize: 11, color: '#94a3b8', padding: '0 6px' }}>
              格線吸附
            </span>
            {[0, 1, 5, 10, 25].map((mm) => (
              <button
                key={mm}
                type="button"
                className={`segmented-btn ${snapMm === mm ? 'active' : ''}`}
                style={{ padding: '3px 7px', fontSize: 11 }}
                onClick={() => setSnapMm(mm)}
              >
                {mm === 0 ? '關' : `${mm}mm`}
              </button>
            ))}
          </div>

          <div className="hud-status">
            <span>滾輪縮放 · 拖曳元素調整位置 · 拖曳背景平移</span>
          </div>
        </div>
      </div>

      {/* 右側：藍圖資訊、單元素尺寸材質接合設定與單物件存檔 */}
      <aside className="sidebar-right">
        <div className="panel-scroll">
          <section className="panel-section">
            <div className="section-header">
              <span className="section-title">單物件藍圖與存檔</span>
            </div>

            <div className="field">
              <label className="field-label">物件名稱</label>
              <input
                className="input"
                style={{ fontFamily: 'var(--font-sans)' }}
                value={bp.name}
                onChange={(e) => setBp({ ...bp, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label className="field-label">分類</label>
              <select
                className="select"
                value={bp.category ?? 'custom'}
                onChange={(e) => setBp({ ...bp, category: e.target.value as BlueprintCategory })}
              >
                <option value="impactor">撞擊體 (Impactor)</option>
                <option value="barrier">複合防護板 (Barrier)</option>
                <option value="structure">結構試件 (Structure)</option>
                <option value="custom">自訂元件 (Custom)</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                id="btn-studio-save"
                type="button"
                className="btn btn-primary"
                onClick={() => onSaveBlueprint(bp, false)}
              >
                <Save size={13} /> 儲存至元件庫
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onSaveBlueprint({ ...bp, id: uid('bp_custom') }, true)}
              >
                <Copy size={13} /> 另存新藍圖
              </button>
              <button
                id="btn-studio-export-obj"
                type="button"
                className="btn"
                onClick={() => onExportBlueprint(bp)}
              >
                <Download size={13} /> 匯出單物件檔
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={13} /> 匯入單物件檔
              </button>
            </div>

            <button
              id="btn-studio-send-arena"
              type="button"
              className="btn btn-amber"
              style={{ width: '100%' }}
              onClick={() => onSendToArena(bp)}
            >
              <PlayCircle size={14} /> 儲存並直接放入試驗場測試
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".json,.strikesim-obj.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const r = new FileReader();
                r.onload = () => {
                  if (typeof r.result === 'string') onImportBlueprintText(r.result);
                };
                r.readAsText(f);
                e.target.value = '';
              }}
            />
          </section>

          {selectedShape && (
            <section className="panel-section">
              <div className="section-header">
                <span className="section-title" style={{ color: '#38bdf8' }}>
                  選取元素屬性 (mm / °)
                </span>
              </div>

              <div className="field">
                <label className="field-label">元素標籤</label>
                <input
                  className="input"
                  style={{ fontFamily: 'var(--font-sans)' }}
                  value={selectedShape.name ?? ''}
                  onChange={(e) => updateShape(selectedShape.id, { name: e.target.value })}
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field-label">布林運算</label>
                  <select
                    className="select"
                    value={selectedShape.operation}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { operation: e.target.value as ShapeOperation })
                    }
                  >
                    <option value="add">實體疊加 (add)</option>
                    <option value="subtract">挖空空腔 (subtract)</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">相鄰接合模式</label>
                  <select
                    className="select"
                    value={selectedShape.bonding}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { bonding: e.target.value as BondingMode })
                    }
                  >
                    <option value="fused">一體融合 (fused)</option>
                    <option value="adhesive">膠合弱介面 (adhesive)</option>
                    <option value="contact">純接觸獨立層 (contact)</option>
                  </select>
                </div>
              </div>

              {selectedShape.operation === 'add' && (
                <div className="field">
                  <label className="field-label">元素材質 (SI)</label>
                  <select
                    className="select"
                    value={selectedShape.materialId}
                    onChange={(e) => updateShape(selectedShape.id, { materialId: e.target.value })}
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.density} kg/m³)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedShape.bonding === 'adhesive' && (
                <div className="field">
                  <label className="field-label">
                    <span>膠合介面強度比</span>
                    <span className="mono">{((selectedShape.adhesiveStrengthRatio ?? 0.25) * 100).toFixed(0)}%</span>
                  </label>
                  <input
                    type="range"
                    min="0.05"
                    max="0.95"
                    step="0.05"
                    value={selectedShape.adhesiveStrengthRatio ?? 0.25}
                    onChange={(e) =>
                      updateShape(selectedShape.id, {
                        adhesiveStrengthRatio: Number(e.target.value),
                      })
                    }
                  />
                </div>
              )}

              <div className="field-row">
                <div className="field">
                  <label className="field-label">局部 X (mm)</label>
                  <input
                    type="number"
                    step="1"
                    className="input"
                    value={Number((selectedShape.x * 1000).toFixed(1))}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { x: (Number(e.target.value) || 0) / 1000 })
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">局部 Y (mm)</label>
                  <input
                    type="number"
                    step="1"
                    className="input"
                    value={Number((selectedShape.y * 1000).toFixed(1))}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { y: (Number(e.target.value) || 0) / 1000 })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label">局部旋轉 (°)</label>
                <input
                  type="number"
                  step="1"
                  className="input"
                  value={Number(((selectedShape.rotation * 180) / Math.PI).toFixed(1))}
                  onChange={(e) =>
                    updateShape(selectedShape.id, {
                      rotation: ((Number(e.target.value) || 0) * Math.PI) / 180,
                    })
                  }
                />
              </div>

              {/* 依形狀類型顯示精確尺寸欄位 */}
              {selectedShape.kind === 'rect' && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label">寬度 (mm)</label>
                    <input
                      type="number"
                      min="1"
                      step="2"
                      className="input"
                      value={Number((selectedShape.width * 1000).toFixed(1))}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          width: Math.max(0.001, (Number(e.target.value) || 10) / 1000),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">高度 (mm)</label>
                    <input
                      type="number"
                      min="1"
                      step="2"
                      className="input"
                      value={Number((selectedShape.height * 1000).toFixed(1))}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          height: Math.max(0.001, (Number(e.target.value) || 10) / 1000),
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {selectedShape.kind === 'circle' && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label">X 半徑 (mm)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="input"
                      value={Number((selectedShape.radiusX * 1000).toFixed(1))}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          radiusX: Math.max(0.001, (Number(e.target.value) || 5) / 1000),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">Y 半徑 (mm)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="input"
                      value={Number((selectedShape.radiusY * 1000).toFixed(1))}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          radiusY: Math.max(0.001, (Number(e.target.value) || 5) / 1000),
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {selectedShape.kind === 'polygon' && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label">邊數</label>
                    <input
                      type="number"
                      min="3"
                      max="24"
                      className="input"
                      value={selectedShape.sides}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          sides: Math.max(3, Math.min(24, Math.round(Number(e.target.value) || 6))),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">外接半徑 (mm)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="input"
                      value={Number((selectedShape.radius * 1000).toFixed(1))}
                      onChange={(e) =>
                        updateShape(selectedShape.id, {
                          radius: Math.max(0.001, (Number(e.target.value) || 10) / 1000),
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {selectedShape.kind === 'tapered_rod' && (
                <>
                  <div className="field-row">
                    <div className="field">
                      <label className="field-label">總長 (mm)</label>
                      <input
                        type="number"
                        min="2"
                        step="5"
                        className="input"
                        value={Number((selectedShape.length * 1000).toFixed(1))}
                        onChange={(e) =>
                          updateShape(selectedShape.id, {
                            length: Math.max(0.002, (Number(e.target.value) || 100) / 1000),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label className="field-label">直徑 (mm)</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        className="input"
                        value={Number((selectedShape.diameter * 1000).toFixed(1))}
                        onChange={(e) =>
                          updateShape(selectedShape.id, {
                            diameter: Math.max(0.001, (Number(e.target.value) || 20) / 1000),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label className="field-label">漸縮段比 ({selectedShape.noseRatio.toFixed(2)})</label>
                      <input
                        type="range"
                        min="0.1"
                        max="0.9"
                        step="0.05"
                        value={selectedShape.noseRatio}
                        onChange={(e) =>
                          updateShape(selectedShape.id, { noseRatio: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="field">
                      <label className="field-label">前端鈍度 ({selectedShape.bluntness.toFixed(2)})</label>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={selectedShape.bluntness}
                        onChange={(e) =>
                          updateShape(selectedShape.id, { bluntness: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
