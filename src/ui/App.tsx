import { BUILT_IN_MATERIALS, PRESET_SCENES } from '../shared';

/**
 * Phase 0 基礎預覽介面（確保主線建置與部署正常；Phase 2 將替換為完整深色彈道實驗室 UI 與物件工坊）
 */
export function App() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0b0f14',
        color: '#e2e8f0',
        padding: '32px',
        boxSizing: 'border-box',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <header style={{ maxWidth: 960, margin: '0 auto 28px', borderBottom: '1px solid #1e293b', paddingBottom: 16 }}>
        <div style={{ fontSize: 12, letterSpacing: '0.12em', color: '#38bdf8', fontWeight: 700 }}>
          STRIKESIM // CONTINUUM IMPACT &amp; THERMOMECHANICS LAB
        </div>
        <h1 style={{ margin: '6px 0 8px', fontSize: 28 }}>
          StrikeSim 2D 連續介質撞擊物理模擬器
        </h1>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: 14 }}>
          Phase 0 基礎架構與鎖定物理契約已完成，等待 Phase 1 熱力耦合 MLS-MPM 物理核心合併與 Phase 2 完整實驗室介面實裝。
        </p>
      </header>

      <main style={{ maxWidth: 960, margin: '0 auto', display: 'grid', gap: 20 }}>
        <section style={{ background: '#131a22', border: '1px solid #1e293b', borderRadius: 8, padding: 20 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16, color: '#f8fafc' }}>
            已鎖定開箱預設實驗範本（{PRESET_SCENES.length} 組）
          </h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: '#cbd5e1', fontSize: 14, lineHeight: 1.8 }}>
            {PRESET_SCENES.map((scene) => (
              <li key={scene.id}>
                <strong>{scene.name}</strong> — {scene.description}
              </li>
            ))}
          </ul>
        </section>

        <section style={{ background: '#131a22', border: '1px solid #1e293b', borderRadius: 8, padding: 20 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16, color: '#f8fafc' }}>
            已鎖定 SI 物理材質庫（{BUILT_IN_MATERIALS.length} 種）
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {BUILT_IN_MATERIALS.map((mat) => (
              <div
                key={mat.id}
                style={{
                  background: '#0f151d',
                  border: '1px solid #1e293b',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: mat.color,
                      display: 'inline-block',
                    }}
                  />
                  <span>{mat.name}</span>
                </div>
                <div style={{ marginTop: 4, color: '#94a3b8', fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
                  ρ = {mat.density.toLocaleString()} kg/m³ · Tm = {mat.meltingPoint} K
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
