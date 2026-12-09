import { useState } from 'react';
import { Copy, Save, Trash2, X } from 'lucide-react';
import { validateMaterialDef, type MaterialDef } from '../../shared';
import { MATERIAL_CATEGORY_LABELS } from '../store/formatters';
import { isBuiltInMaterialId } from '../store/storage';

interface MaterialModalProps {
  materials: MaterialDef[];
  onClose: () => void;
  onSaveCustomMaterial: (mat: MaterialDef) => void;
  onDeleteCustomMaterial: (id: string) => void;
}

export function MaterialModal({
  materials,
  onClose,
  onSaveCustomMaterial,
  onDeleteCustomMaterial,
}: MaterialModalProps) {
  const [selectedId, setSelectedId] = useState<string>(materials[0]?.id ?? 'structural_steel');
  const current = materials.find((m) => m.id === selectedId) ?? materials[0];
  const [draft, setDraft] = useState<MaterialDef>(() => structuredClone(current));

  const selectMaterial = (mat: MaterialDef) => {
    setSelectedId(mat.id);
    setDraft(structuredClone(mat));
  };

  const isBuiltIn = isBuiltInMaterialId(draft.id);
  const errors = validateMaterialDef(draft);

  const handleCloneAsCustom = () => {
    const newMat: MaterialDef = {
      ...structuredClone(draft),
      id: `custom_${Date.now().toString(36)}`,
      name: `${draft.name} (自訂)`,
      category: 'custom',
      isBuiltIn: false,
    };
    onSaveCustomMaterial(newMat);
    setSelectedId(newMat.id);
    setDraft(newMat);
  };

  const numField = (
    label: string,
    key: keyof MaterialDef,
    scale = 1,
    step = 'any',
  ) => (
    <div className="field">
      <label className="field-label">{label}</label>
      <input
        type="number"
        step={step}
        className="input"
        disabled={isBuiltIn}
        value={Number(((draft[key] as number) / scale).toPrecision(6))}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) {
            setDraft((prev) => ({ ...prev, [key]: v * scale }));
          }
        }}
      />
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>SI 物理材質庫與自訂材質編輯器</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              內建 13 種真實 SI 工程與航太材質（唯讀基準）；點擊「複製為自訂材質」可自由調校任何力學、EOS 與相變參數。
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body-split">
          <div className="sidebar-left" style={{ borderRight: '1px solid #1f2a38' }}>
            <div className="panel-scroll" style={{ gap: 6 }}>
              {materials.map((m) => (
                <div
                  key={m.id}
                  className={`list-item ${m.id === selectedId ? 'selected' : ''}`}
                  onClick={() => selectMaterial(m)}
                >
                  <span className="swatch" style={{ background: m.color }} />
                  <div className="list-item-main">
                    <span className="list-item-title">{m.name}</span>
                    <span className="list-item-meta">
                      {MATERIAL_CATEGORY_LABELS[m.category]} · ρ={m.density}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-scroll">
            <div className="section-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="color"
                  disabled={isBuiltIn}
                  value={draft.color}
                  onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                  style={{ width: 28, height: 28, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
                <input
                  className="input"
                  disabled={isBuiltIn}
                  style={{ width: 280, fontFamily: 'var(--font-sans)', fontWeight: 600 }}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <span className={`badge ${isBuiltIn ? 'badge-cyan' : 'badge-amber'}`}>
                  {isBuiltIn ? '內建基準 (唯讀)' : '自訂材質'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-amber btn-xs" onClick={handleCloneAsCustom}>
                  <Copy size={12} /> 複製為自訂材質
                </button>
                {!isBuiltIn && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={errors.length > 0}
                      onClick={() => onSaveCustomMaterial(draft)}
                    >
                      <Save size={12} /> 儲存變更
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      onClick={() => {
                        onDeleteCustomMaterial(draft.id);
                        selectMaterial(materials[0]);
                      }}
                    >
                      <Trash2 size={12} /> 刪除
                    </button>
                  </>
                )}
              </div>
            </div>

            {errors.length > 0 && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 4,
                  background: 'rgba(239,68,68,0.14)',
                  border: '1px solid rgba(239,68,68,0.5)',
                  color: '#fca5a5',
                  fontSize: 12,
                }}
              >
                {errors.join('；')}
              </div>
            )}

            <section className="panel-section">
              <span className="section-title">彈性、Johnson–Cook 塑性與斷裂參數</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {numField('密度 ρ₀ (kg/m³)', 'density', 1, '10')}
                {numField('楊氏模數 E (GPa)', 'youngsModulus', 1e9, '1')}
                {numField('蒲松比 ν', 'poissonsRatio', 1, '0.01')}
                {numField('初始降伏強度 A (MPa)', 'yieldStrength', 1e6, '10')}
                {numField('硬化係數 B (MPa)', 'hardeningModulus', 1e6, '10')}
                {numField('硬化指數 n', 'hardeningExponent', 1, '0.05')}
                {numField('抗拉斷裂強度 σ_t (MPa)', 'tensileStrength', 1e6, '10')}
                {numField('斷裂應變 ε_f', 'fractureStrain', 1, '0.05')}
                {numField('脆性指標 (0~1)', 'brittleness', 1, '0.05')}
                {numField('熱軟化指數 m', 'thermalSofteningExp', 1, '0.05')}
                {numField('應變率強化係數 C', 'strainRateCoeff', 1, '0.002')}
                {numField('庫倫摩擦係數 μ', 'frictionCoeff', 1, '0.05')}
              </div>
            </section>

            <section className="panel-section">
              <span className="section-title">Mie–Grüneisen 衝擊狀態方程式與氣態 EOS</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {numField('體積聲速 c₀ (m/s)', 'bulkSoundSpeed', 1, '50')}
                {numField('Hugoniot 斜率 s', 'hugoniotSlope', 1, '0.05')}
                {numField('Grüneisen Γ₀', 'gruneisenGamma', 1, '0.05')}
                {numField('氣態絕熱指數 γ', 'vaporGamma', 1, '0.05')}
              </div>
            </section>

            <section className="panel-section">
              <span className="section-title">熱力學與固／液／氣潛熱相變</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {numField('比熱 cp (J/kg·K)', 'specificHeat', 1, '10')}
                {numField('導熱係數 k (W/m·K)', 'thermalConductivity', 1, '1')}
                {numField('Taylor-Quinney β', 'taylorQuinney', 1, '0.05')}
                {numField('熔點 Tm (K)', 'meltingPoint', 1, '10')}
                {numField('沸點 Tb (K)', 'boilingPoint', 1, '10')}
                {numField('熔化潛熱 Lf (kJ/kg)', 'latentHeatFusion', 1e3, '10')}
                {numField('汽化潛熱 Lv (MJ/kg)', 'latentHeatVaporization', 1e6, '0.1')}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
