import { useState } from 'react';
import { Crosshair, Flame, Globe, Sliders, Zap } from 'lucide-react';
import {
  computeAimVelocity,
  type AnchorMode,
  type BoundaryCondition,
  type ObjectRole,
  type ResolutionPreset,
  type SceneConfig,
  type SceneObjectInstance,
  type TimeMode,
} from '../../shared';

interface ArenaInspectorProps {
  scene: SceneConfig;
  selectedObject: SceneObjectInstance | null;
  aimPickActive: boolean;
  onToggleAimPick: () => void;
  onUpdateObject: (id: string, patch: Partial<SceneObjectInstance>) => void;
  onUpdateScene: (patch: Partial<SceneConfig>) => void;
  onSwitchTimeMode: (mode: TimeMode) => void;
}

export function ArenaInspector({
  scene,
  selectedObject,
  aimPickActive,
  onToggleAimPick,
  onUpdateObject,
  onUpdateScene,
  onSwitchTimeMode,
}: ArenaInspectorProps) {
  const [speedUnit, setSpeedUnit] = useState<'mps' | 'kmps'>('mps');
  const [compensateGravity, setCompensateGravity] = useState(false);

  const selectedSpeed = selectedObject
    ? Math.hypot(selectedObject.velocity.x, selectedObject.velocity.y)
    : 0;
  const selectedVelAngleDeg = selectedObject
    ? (Math.atan2(selectedObject.velocity.y, selectedObject.velocity.x) * 180) / Math.PI
    : 0;

  const setObjectSpeedAndAngle = (speedMps: number, angleDeg: number) => {
    if (!selectedObject) return;
    const rad = (angleDeg * Math.PI) / 180;
    const vx = speedMps * Math.cos(rad);
    const vy = speedMps * Math.sin(rad);
    onUpdateObject(selectedObject.id, {
      velocity: { x: vx, y: vy },
      rotation: selectedObject.alignToVelocity && speedMps > 1e-4 ? rad : selectedObject.rotation,
    });
  };

  const handleAimAtObject = (targetId: string) => {
    if (!selectedObject) return;
    if (targetId === '') {
      onUpdateObject(selectedObject.id, { aimTarget: { mode: 'none' } });
      return;
    }
    const target = scene.objects.find((o) => o.id === targetId);
    if (!target) return;
    const spd = Math.max(10, selectedSpeed);
    const aim = computeAimVelocity(
      selectedObject.position,
      target.position,
      spd,
      scene.gravity,
      compensateGravity,
    );
    onUpdateObject(selectedObject.id, {
      velocity: aim.velocity,
      rotation: selectedObject.alignToVelocity ? aim.angleRad : selectedObject.rotation,
      aimTarget: { mode: 'object', targetInstanceId: targetId },
    });
  };

  const isHyper = scene.timeMode === 'hyper_us';
  const timeScaleFactor = isHyper ? 1e6 : 1e3; // µs or ms
  const timeUnitLabel = isHyper ? 'µs' : 'ms';

  return (
    <aside className="sidebar-right">
      <div className="panel-scroll">
        {/* 選取物件屬性檢查器 */}
        {selectedObject && (
          <section className="panel-section">
            <div className="section-header">
              <span className="section-title" style={{ color: '#38bdf8' }}>
                <Sliders size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                物件屬性與發射瞄準
              </span>
              <span className="badge badge-cyan">{selectedObject.role}</span>
            </div>

            <div className="field">
              <label className="field-label">物件名稱</label>
              <input
                className="input"
                style={{ fontFamily: 'var(--font-sans)' }}
                value={selectedObject.label}
                onChange={(e) => onUpdateObject(selectedObject.id, { label: e.target.value })}
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label">角色定位</label>
                <select
                  className="select"
                  value={selectedObject.role}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, { role: e.target.value as ObjectRole })
                  }
                >
                  <option value="impactor">撞擊體 (Impactor)</option>
                  <option value="target">受試目標 (Target)</option>
                  <option value="neutral">中性元件</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label">固定支撐模式</label>
                <select
                  className="select"
                  value={selectedObject.anchorMode}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, { anchorMode: e.target.value as AnchorMode })
                  }
                >
                  <option value="none">自由無約束</option>
                  <option value="edges">兩端夾持 (板件推薦)</option>
                  <option value="bottom">底部固定 (基座)</option>
                  <option value="fixed_all">全域剛性固定</option>
                </select>
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label">位置 X (m)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  value={Number(selectedObject.position.x.toFixed(4))}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      position: { ...selectedObject.position, x: Number(e.target.value) || 0 },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label">位置 Y (m)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  value={Number(selectedObject.position.y.toFixed(4))}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      position: { ...selectedObject.position, y: Number(e.target.value) || 0 },
                    })
                  }
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label">姿態旋轉 (°)</label>
                <input
                  type="number"
                  step="1"
                  className="input"
                  value={Number(((selectedObject.rotation * 180) / Math.PI).toFixed(1))}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      rotation: ((Number(e.target.value) || 0) * Math.PI) / 180,
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label">角速度 (rad/s)</label>
                <input
                  type="number"
                  step="1"
                  className="input"
                  value={Number(selectedObject.angularVelocity.toFixed(2))}
                  onChange={(e) =>
                    onUpdateObject(selectedObject.id, {
                      angularVelocity: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
            </div>

            {/* 速度與直接瞄準目標控制 */}
            <div className="field">
              <div className="field-label">
                <span>初速大小</span>
                <div className="segmented" style={{ padding: 1 }}>
                  <button
                    type="button"
                    className={`segmented-btn ${speedUnit === 'mps' ? 'active' : ''}`}
                    style={{ padding: '1px 6px', fontSize: 10 }}
                    onClick={() => setSpeedUnit('mps')}
                  >
                    m/s
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${speedUnit === 'kmps' ? 'active-amber' : ''}`}
                    style={{ padding: '1px 6px', fontSize: 10 }}
                    onClick={() => setSpeedUnit('kmps')}
                  >
                    km/s
                  </button>
                </div>
              </div>
              <input
                id="input-object-speed"
                type="number"
                min="0"
                step={speedUnit === 'kmps' ? '1' : '50'}
                className="input"
                value={
                  speedUnit === 'kmps'
                    ? Number((selectedSpeed / 1000).toFixed(3))
                    : Number(selectedSpeed.toFixed(1))
                }
                onChange={(e) => {
                  const raw = Math.max(0, Number(e.target.value) || 0);
                  const mps = speedUnit === 'kmps' ? raw * 1000 : raw;
                  setObjectSpeedAndAngle(mps, selectedVelAngleDeg);
                }}
              />
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                {[
                  { label: '0', v: 0 },
                  { label: '25 m/s', v: 25 },
                  { label: '1.6 km/s', v: 1600 },
                  { label: '20 km/s', v: 20000 },
                  { label: '100 km/s', v: 100000 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setObjectSpeedAndAngle(q.v, selectedVelAngleDeg)}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label">
                <span>速度方向角 (°)</span>
                <span className="mono">{selectedVelAngleDeg.toFixed(1)}°</span>
              </label>
              <input
                type="range"
                min="-180"
                max="180"
                step="0.5"
                value={selectedVelAngleDeg}
                onChange={(e) => setObjectSpeedAndAngle(selectedSpeed, Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label className="field-label">直接瞄準被撞擊物</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="select"
                  value={
                    selectedObject.aimTarget?.mode === 'object'
                      ? selectedObject.aimTarget.targetInstanceId
                      : ''
                  }
                  onChange={(e) => handleAimAtObject(e.target.value)}
                >
                  <option value="">選擇鎖定目標物件...</option>
                  {scene.objects
                    .filter((o) => o.id !== selectedObject.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        指向：{o.label}
                      </option>
                    ))}
                </select>
                <button
                  id="btn-aim-pick-canvas"
                  type="button"
                  className={`btn btn-xs ${aimPickActive ? 'btn-amber' : ''}`}
                  title="在畫布上點擊任意目標點直接瞄準"
                  onClick={onToggleAimPick}
                >
                  <Crosshair size={13} />
                  點選瞄準
                </button>
              </div>
            </div>

            <label className="checkbox-row">
              <span>姿態自動對齊飛行方向</span>
              <input
                type="checkbox"
                checked={selectedObject.alignToVelocity}
                onChange={(e) =>
                  onUpdateObject(selectedObject.id, { alignToVelocity: e.target.checked })
                }
              />
            </label>

            {scene.gravity.enabled && (
              <label className="checkbox-row">
                <span>瞄準目標時自動重力拋物線補償</span>
                <input
                  type="checkbox"
                  checked={compensateGravity}
                  onChange={(e) => setCompensateGravity(e.target.checked)}
                />
              </label>
            )}
          </section>
        )}

        {/* 時間模式：一般毫秒級 vs 超級微秒模式 */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <Zap size={11} style={{ marginRight: 4, verticalAlign: -1, color: '#f59e0b' }} />
              時間尺度模式
            </span>
            <span className={`badge ${isHyper ? 'badge-amber' : 'badge-cyan'}`}>
              {isHyper ? '超級微秒 µs' : '一般毫秒 ms'}
            </span>
          </div>

          <div className="segmented" style={{ width: '100%' }}>
            <button
              id="btn-mode-standard"
              type="button"
              className={`segmented-btn ${!isHyper ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => onSwitchTimeMode('standard')}
            >
              一般模式 (ms)
            </button>
            <button
              id="btn-mode-hyper"
              type="button"
              className={`segmented-btn ${isHyper ? 'active-amber' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => onSwitchTimeMode('hyper_us')}
            >
              超級模式 (µs)
            </button>
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">錄製總時長 ({timeUnitLabel})</label>
              <input
                type="number"
                min={isHyper ? '0.5' : '0.05'}
                step={isHyper ? '1' : '0.2'}
                className="input"
                value={Number((scene.simulation.totalDuration * timeScaleFactor).toFixed(3))}
                onChange={(e) => {
                  const val = Math.max(1e-4, Number(e.target.value) || 1);
                  onUpdateScene({
                    simulation: { ...scene.simulation, totalDuration: val / timeScaleFactor },
                  });
                }}
              />
            </div>
            <div className="field">
              <label className="field-label">幀取樣間隔 ({timeUnitLabel})</label>
              <input
                type="number"
                min={isHyper ? '0.1' : '0.005'}
                step={isHyper ? '0.05' : '0.01'}
                className="input"
                value={Number((scene.simulation.frameInterval * timeScaleFactor).toFixed(4))}
                onChange={(e) => {
                  const minUnit = isHyper ? 0.1 : 0.005;
                  const val = Math.max(minUnit, Number(e.target.value) || minUnit);
                  onUpdateScene({
                    simulation: { ...scene.simulation, frameInterval: val / timeScaleFactor },
                  });
                }}
              />
            </div>
          </div>
        </section>

        {/* 重力與場地環境 */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <Globe size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
              試驗場環境與重力
            </span>
          </div>

          <div className="field">
            <label className="field-label">場景名稱</label>
            <input
              className="input"
              style={{ fontFamily: 'var(--font-sans)' }}
              value={scene.name}
              onChange={(e) => onUpdateScene({ name: e.target.value })}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">場地寬度 (m)</label>
              <input
                type="number"
                min="0.05"
                max="50"
                step="0.1"
                className="input"
                value={scene.domain.width}
                onChange={(e) =>
                  onUpdateScene({
                    domain: {
                      ...scene.domain,
                      width: Math.max(0.05, Math.min(50, Number(e.target.value) || 0.5)),
                    },
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">場地高度 (m)</label>
              <input
                type="number"
                min="0.05"
                max="50"
                step="0.1"
                className="input"
                value={scene.domain.height}
                onChange={(e) =>
                  onUpdateScene({
                    domain: {
                      ...scene.domain,
                      height: Math.max(0.05, Math.min(50, Number(e.target.value) || 0.5)),
                    },
                  })
                }
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label">邊界條件</label>
            <select
              className="select"
              value={scene.boundaryCondition}
              onChange={(e) =>
                onUpdateScene({ boundaryCondition: e.target.value as BoundaryCondition })
              }
            >
              <option value="open">開放邊界 (飛離即移出)</option>
              <option value="floor">底面剛性地面 + 三側開放</option>
              <option value="wall">四側剛性封閉牆壁</option>
            </select>
          </div>

          <label className="checkbox-row">
            <span>啟用重力場 (Gravity)</span>
            <input
              id="toggle-gravity"
              type="checkbox"
              checked={scene.gravity.enabled}
              onChange={(e) =>
                onUpdateScene({
                  gravity: {
                    ...scene.gravity,
                    enabled: e.target.checked,
                    y: e.target.checked && scene.gravity.y === 0 ? -9.81 : scene.gravity.y,
                  },
                })
              }
            />
          </label>

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`btn btn-xs ${!scene.gravity.enabled ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onUpdateScene({ gravity: { enabled: false, x: 0, y: 0 } })}
            >
              0g 太空
            </button>
            <button
              type="button"
              className={`btn btn-xs ${
                scene.gravity.enabled && Math.abs(scene.gravity.y + 9.81) < 0.05 ? 'btn-primary' : ''
              }`}
              style={{ flex: 1 }}
              onClick={() => onUpdateScene({ gravity: { enabled: true, x: 0, y: -9.81 } })}
            >
              地球 9.81
            </button>
            <button
              type="button"
              className={`btn btn-xs ${
                scene.gravity.enabled && Math.abs(scene.gravity.y + 1.62) < 0.05 ? 'btn-primary' : ''
              }`}
              style={{ flex: 1 }}
              onClick={() => onUpdateScene({ gravity: { enabled: true, x: 0, y: -1.62 } })}
            >
              月球 1.62
            </button>
          </div>

          {scene.gravity.enabled && (
            <div className="field-row">
              <div className="field">
                <label className="field-label">gx (m/s²)</label>
                <input
                  type="number"
                  step="0.5"
                  className="input"
                  value={scene.gravity.x}
                  onChange={(e) =>
                    onUpdateScene({
                      gravity: { ...scene.gravity, x: Number(e.target.value) || 0 },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="field-label">gy (m/s²)</label>
                <input
                  type="number"
                  step="0.5"
                  className="input"
                  value={scene.gravity.y}
                  onChange={(e) =>
                    onUpdateScene({
                      gravity: { ...scene.gravity, y: Number(e.target.value) || 0 },
                    })
                  }
                />
              </div>
            </div>
          )}
        </section>

        {/* 數值精度與熱力學選項 */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <Flame size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
              網格精度與熱力學
            </span>
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label">網格解析度</label>
              <select
                className="select"
                value={scene.simulation.resolution}
                onChange={(e) => {
                  const nextRes = e.target.value as ResolutionPreset;
                  onUpdateScene({
                    simulation: {
                      ...scene.simulation,
                      resolution: nextRes,
                      gridCellsX: nextRes === 'custom' ? (scene.simulation.gridCellsX ?? 96) : scene.simulation.gridCellsX,
                    },
                  });
                }}
              >
                <option value="low">輕量即時 (96 格)</option>
                <option value="medium">標準平衡 (160 格)</option>
                <option value="high">高精錄製 (240 格)</option>
                <option value="custom">自訂格數 ({scene.simulation.gridCellsX ?? 96} 格)</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label">每格粒子數</label>
              <select
                className="select"
                value={scene.simulation.particlesPerCell}
                onChange={(e) =>
                  onUpdateScene({
                    simulation: {
                      ...scene.simulation,
                      particlesPerCell: Number(e.target.value),
                    },
                  })
                }
              >
                <option value={1}>1 (1×1 極速)</option>
                <option value={4}>4 (2×2 推薦)</option>
                <option value={9}>9 (3×3 細緻)</option>
              </select>
            </div>
          </div>

          {scene.simulation.resolution === 'custom' && (
            <div className="field">
              <label className="field-label">
                <span>自訂主軸網格數 (40–320)</span>
                <span className="mono">{scene.simulation.gridCellsX ?? 96}</span>
              </label>
              <input
                type="number"
                min="40"
                max="320"
                step="8"
                className="input"
                value={scene.simulation.gridCellsX ?? 96}
                onChange={(e) =>
                  onUpdateScene({
                    simulation: {
                      ...scene.simulation,
                      gridCellsX: Math.max(40, Math.min(320, Math.round(Number(e.target.value) || 96))),
                    },
                  })
                }
              />
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label className="field-label">CFL 係數</label>
              <input
                type="number"
                min="0.08"
                max="0.4"
                step="0.02"
                className="input"
                value={scene.simulation.cflNumber}
                onChange={(e) =>
                  onUpdateScene({
                    simulation: {
                      ...scene.simulation,
                      cflNumber: Math.max(0.05, Math.min(0.45, Number(e.target.value) || 0.25)),
                    },
                  })
                }
              />
            </div>
            <div className="field">
              <label className="field-label">剖面厚度 (m)</label>
              <input
                type="number"
                min="0.005"
                max="2"
                step="0.01"
                className="input"
                value={scene.simulation.sectionThickness}
                onChange={(e) =>
                  onUpdateScene({
                    simulation: {
                      ...scene.simulation,
                      sectionThickness: Math.max(0.001, Number(e.target.value) || 0.05),
                    },
                  })
                }
              />
            </div>
          </div>

          <label className="checkbox-row">
            <span>啟用網格熱傳導擴散</span>
            <input
              type="checkbox"
              checked={scene.simulation.enableThermalConduction}
              onChange={(e) =>
                onUpdateScene({
                  simulation: {
                    ...scene.simulation,
                    enableThermalConduction: e.target.checked,
                  },
                })
              }
            />
          </label>

          <label className="checkbox-row">
            <span>啟用高溫黑體輻射散熱</span>
            <input
              type="checkbox"
              checked={scene.simulation.enableRadiationCooling}
              onChange={(e) =>
                onUpdateScene({
                  simulation: {
                    ...scene.simulation,
                    enableRadiationCooling: e.target.checked,
                  },
                })
              }
            />
          </label>
        </section>
      </div>
    </aside>
  );
}
