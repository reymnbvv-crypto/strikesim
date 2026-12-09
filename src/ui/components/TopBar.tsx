import { useRef, useState } from 'react';
import {
  Beaker,
  Download,
  FlaskConical,
  FolderOpen,
  Layers,
  Save,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { PRESET_SCENES, type SceneConfig } from '../../shared';
import type { SavedSceneEntry } from '../store/storage';

export type WorkspaceMode = 'arena' | 'studio';

interface TopBarProps {
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  activeScene: SceneConfig;
  savedScenes: SavedSceneEntry[];
  onLoadPreset: (presetId: string) => void;
  onSaveLocalScene: () => void;
  onLoadLocalScene: (entry: SavedSceneEntry) => void;
  onDeleteLocalScene: (id: string) => void;
  onExportScene: () => void;
  onImportSceneText: (text: string) => void;
  onOpenMaterials: () => void;
}

export function TopBar({
  mode,
  onModeChange,
  activeScene,
  savedScenes,
  onLoadPreset,
  onSaveLocalScene,
  onLoadLocalScene,
  onDeleteLocalScene,
  onExportScene,
  onImportSceneText,
  onOpenMaterials,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const handleFileChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportSceneText(reader.result);
      }
    };
    reader.readAsText(file);
    ev.target.value = '';
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <div className="brand-mark">SS</div>
          <div>
            <h1 className="brand-title">StrikeSim</h1>
            <div className="brand-sub">2D Continuum Lab</div>
          </div>
        </div>

        <div className="segmented" role="tablist" aria-label="工作模式切換">
          <button
            id="tab-arena-mode"
            type="button"
            className={`segmented-btn ${mode === 'arena' ? 'active' : ''}`}
            onClick={() => onModeChange('arena')}
          >
            <FlaskConical size={14} />
            試驗場 Arena
          </button>
          <button
            id="tab-studio-mode"
            type="button"
            className={`segmented-btn ${mode === 'studio' ? 'active' : ''}`}
            onClick={() => onModeChange('studio')}
          >
            <Wrench size={14} />
            物件工坊 Studio
          </button>
        </div>
      </div>

      <div className="topbar-center">
        <label className="field-label" htmlFor="preset-select" style={{ marginRight: 2 }}>
          <Beaker size={13} style={{ marginRight: 4, color: '#38bdf8' }} />
          預設實驗
        </label>
        <select
          id="preset-select"
          className="select"
          style={{ width: 290 }}
          value={PRESET_SCENES.some((p) => p.id === activeScene.id) ? activeScene.id : '__custom__'}
          onChange={(e) => {
            if (e.target.value !== '__custom__') onLoadPreset(e.target.value);
          }}
        >
          {!PRESET_SCENES.some((p) => p.id === activeScene.id) && (
            <option value="__custom__">自訂場景：{activeScene.name}</option>
          )}
          {PRESET_SCENES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="topbar-right" style={{ position: 'relative' }}>
        <button id="btn-open-materials" type="button" className="btn" onClick={onOpenMaterials}>
          <Layers size={14} />
          材質庫 (SI)
        </button>

        <button
          id="btn-save-local-scene"
          type="button"
          className="btn"
          title="儲存目前場景至瀏覽器本地場景庫"
          onClick={onSaveLocalScene}
        >
          <Save size={14} />
          存至本地
        </button>

        <button
          id="btn-scene-library"
          type="button"
          className="btn"
          onClick={() => setLibraryOpen((v) => !v)}
        >
          <FolderOpen size={14} />
          場景庫 ({savedScenes.length})
        </button>

        <button
          id="btn-export-scene"
          type="button"
          className="btn"
          title="匯出全局場景檔 (.strikesim-scene.json)"
          onClick={onExportScene}
        >
          <Download size={14} />
          匯出場景
        </button>

        <button
          id="btn-import-scene"
          type="button"
          className="btn"
          title="匯入全局場景檔 (.strikesim-scene.json)"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} />
          匯入場景
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.strikesim-scene.json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        {libraryOpen && (
          <div
            style={{
              position: 'absolute',
              top: 40,
              right: 0,
              width: 310,
              maxHeight: 340,
              overflowY: 'auto',
              background: '#141c26',
              border: '1px solid #2e3d52',
              borderRadius: 6,
              padding: 10,
              zIndex: 50,
              boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div className="section-header">
              <span className="section-title">本地已存全局場景</span>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setLibraryOpen(false)}
              >
                關閉
              </button>
            </div>
            {savedScenes.length === 0 ? (
              <div style={{ fontSize: 12, color: '#64748b', padding: '12px 4px' }}>
                尚無本地存檔。點擊「存至本地」即可保存目前試驗場配置。
              </div>
            ) : (
              savedScenes.map((entry) => (
                <div key={entry.id} className="list-item">
                  <div
                    className="list-item-main"
                    onClick={() => {
                      onLoadLocalScene(entry);
                      setLibraryOpen(false);
                    }}
                  >
                    <span className="list-item-title">{entry.name}</span>
                    <span className="list-item-meta">
                      {new Date(entry.savedAt).toLocaleString('zh-TW')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    title="刪除此本地存檔"
                    onClick={() => onDeleteLocalScene(entry.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </header>
  );
}
