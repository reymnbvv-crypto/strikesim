import { useRef } from 'react';
import {
  Copy,
  Download,
  Edit3,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ObjectBlueprint, SceneObjectInstance } from '../../shared';
import { formatSpeedSI } from '../store/formatters';
import { isBuiltInBlueprintId } from '../store/storage';

interface ArenaSidebarProps {
  objects: SceneObjectInstance[];
  selectedObjectId: string | null;
  blueprints: ObjectBlueprint[];
  onSelectObject: (id: string | null) => void;
  onDuplicateObject: (id: string) => void;
  onDeleteObject: (id: string) => void;
  onAddBlueprintToScene: (bp: ObjectBlueprint) => void;
  onEditBlueprintInStudio: (bp: ObjectBlueprint) => void;
  onCreateNewBlueprint: () => void;
  onExportBlueprint: (bp: ObjectBlueprint) => void;
  onImportBlueprintText: (text: string) => void;
  onDeleteCustomBlueprint: (id: string) => void;
}

const ROLE_COLORS: Record<SceneObjectInstance['role'], string> = {
  impactor: '#f59e0b',
  target: '#38bdf8',
  neutral: '#94a3b8',
};

export function ArenaSidebar({
  objects,
  selectedObjectId,
  blueprints,
  onSelectObject,
  onDuplicateObject,
  onDeleteObject,
  onAddBlueprintToScene,
  onEditBlueprintInStudio,
  onCreateNewBlueprint,
  onExportBlueprint,
  onImportBlueprintText,
  onDeleteCustomBlueprint,
}: ArenaSidebarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onImportBlueprintText(reader.result);
    };
    reader.readAsText(f);
    ev.target.value = '';
  };

  return (
    <aside className="sidebar-left">
      <div className="panel-scroll">
        {/* 場景物件樹 */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">場景物件 ({objects.length})</span>
            {selectedObjectId && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => onSelectObject(null)}
              >
                取消選取
              </button>
            )}
          </div>

          <div className="item-list">
            {objects.length === 0 && (
              <div style={{ fontSize: 12, color: '#64748b', padding: '6px 2px' }}>
                場景為空，請從下方物件庫點擊「+」加入試件。
              </div>
            )}
            {objects.map((obj) => {
              const spd = Math.hypot(obj.velocity.x, obj.velocity.y);
              const selected = obj.id === selectedObjectId;
              return (
                <div
                  key={obj.id}
                  className={`list-item ${selected ? 'selected' : ''}`}
                  onClick={() => onSelectObject(obj.id)}
                >
                  <span className="role-dot" style={{ background: ROLE_COLORS[obj.role] }} />
                  <div className="list-item-main">
                    <span className="list-item-title">{obj.label}</span>
                    <span className="list-item-meta">
                      {spd > 0.01 ? formatSpeedSI(spd) : '靜止'} ·{' '}
                      {obj.anchorMode === 'none' ? '自由' : `支撐:${obj.anchorMode}`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="複製物件"
                      onClick={() => onDuplicateObject(obj.id)}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="從場景移除"
                      onClick={() => onDeleteObject(obj.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 單物件藍圖庫 */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">單物件元件庫 ({blueprints.length})</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                id="btn-import-object"
                type="button"
                className="btn btn-xs"
                title="匯入單物件存檔 (.strikesim-obj.json)"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={11} />
                匯入
              </button>
              <button
                id="btn-new-blueprint"
                type="button"
                className="btn btn-primary btn-xs"
                title="於物件工坊建立全新複合物件"
                onClick={onCreateNewBlueprint}
              >
                <Plus size={11} />
                新建
              </button>
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".json,.strikesim-obj.json"
            style={{ display: 'none' }}
            onChange={handleFile}
          />

          <div className="item-list">
            {blueprints.map((bp) => {
              const builtIn = isBuiltInBlueprintId(bp.id);
              return (
                <div key={bp.id} className="list-item">
                  <div
                    className="list-item-main"
                    title={bp.description || bp.name}
                    onClick={() => onAddBlueprintToScene(bp)}
                  >
                    <span className="list-item-title">{bp.name}</span>
                    <span className="list-item-meta">
                      {bp.shapes.length} 元素 · {builtIn ? '內建' : '自訂'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 2 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="加入至目前試驗場"
                      onClick={() => onAddBlueprintToScene(bp)}
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="於物件工坊編輯"
                      onClick={() => onEditBlueprintInStudio(bp)}
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="匯出單物件存檔 (.strikesim-obj.json)"
                      onClick={() => onExportBlueprint(bp)}
                    >
                      <Download size={12} />
                    </button>
                    {!builtIn && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title="刪除自訂物件"
                        onClick={() => onDeleteCustomBlueprint(bp.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
