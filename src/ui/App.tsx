import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILT_IN_BLUEPRINTS,
  PRESET_SCENES,
  type EngineInfo,
  type FrameData,
  type MaterialDef,
  type ObjectBlueprint,
  type RecordProgress,
  type SceneConfig,
  type SceneObjectInstance,
  type TimeMode,
  type VisualizationMode,
} from '../shared';
import { SimulationWorkerClient } from '../worker/simClient';
import { ArenaCanvas } from './arena/ArenaCanvas';
import { ArenaInspector } from './arena/ArenaInspector';
import { ArenaSidebar } from './arena/ArenaSidebar';
import { TelemetryBar } from './arena/TelemetryBar';
import { TopBar, type WorkspaceMode } from './components/TopBar';
import { MaterialModal } from './modals/MaterialModal';
import {
  deleteSavedSceneFromLibrary,
  exportBlueprintJson,
  exportSceneJson,
  importObjectJsonText,
  importSceneJsonText,
  loadCustomBlueprints,
  loadCustomMaterials,
  loadSavedScenes,
  mergeAllBlueprints,
  mergeAllMaterials,
  saveCustomBlueprints,
  saveCustomMaterials,
  saveSceneToLocalLibrary,
  type SavedSceneEntry,
} from './store/storage';
import { ObjectStudio } from './studio/ObjectStudio';

export function App() {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('arena');
  const [customMaterials, setCustomMaterials] = useState<MaterialDef[]>(() => loadCustomMaterials());
  const [customBlueprints, setCustomBlueprints] = useState<ObjectBlueprint[]>(() =>
    loadCustomBlueprints(),
  );
  const [savedScenes, setSavedScenes] = useState<SavedSceneEntry[]>(() => loadSavedScenes());

  const allMaterials = useMemo(() => mergeAllMaterials(customMaterials), [customMaterials]);
  const allBlueprints = useMemo(() => mergeAllBlueprints(customBlueprints), [customBlueprints]);

  const [scene, setScene] = useState<SceneConfig>(() => structuredClone(PRESET_SCENES[0]));
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(
    PRESET_SCENES[0].objects[0]?.id ?? null,
  );
  const [studioBlueprint, setStudioBlueprint] = useState<ObjectBlueprint>(() =>
    structuredClone(BUILT_IN_BLUEPRINTS[2]),
  );

  const [vizMode, setVizMode] = useState<VisualizationMode>('material');
  const [aimPickActive, setAimPickActive] = useState(false);
  const [materialsModalOpen, setMaterialsModalOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  // --- 模擬引擎與影格狀態 ---
  const [engineInfo, setEngineInfo] = useState<EngineInfo | null>(null);
  const [frames, setFrames] = useState<FrameData[]>([]);
  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [isLiveRunning, setIsLiveRunning] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState<RecordProgress | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayLoop, setReplayLoop] = useState(true);
  const [replaySpeed, setReplaySpeed] = useState(1);

  const clientRef = useRef<SimulationWorkerClient | null>(null);
  const liveRunningRef = useRef(false);
  const recordingRef = useRef(false);
  const frameCounterRef = useRef(0);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // 鍵盤快捷鍵（Esc 退出瞄準、Space 播放／暫停、左右鍵逐幀檢視已錄影格）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAimPickActive(false);
        return;
      }
      if (workspaceMode !== 'arena' || materialsModalOpen || recordingRef.current) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isRangeInput = tag === 'INPUT' && (target as HTMLInputElement).type === 'range';
      if (
        (tag === 'INPUT' && !isRangeInput) ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (frames.length > 1 && !liveRunningRef.current) {
          setCurrentFrameIndex((idx) => (idx >= frames.length - 1 ? 0 : idx));
          setIsReplaying((v) => !v);
        } else {
          setIsReplaying(false);
          setIsLiveRunning((v) => {
            const next = !v;
            liveRunningRef.current = next;
            return next;
          });
        }
      } else if (!isRangeInput && e.key === 'ArrowLeft' && frames.length > 1 && !liveRunningRef.current) {
        e.preventDefault();
        setIsReplaying(false);
        setCurrentFrameIndex((idx) => Math.max(0, idx - 1));
      } else if (!isRangeInput && e.key === 'ArrowRight' && frames.length > 1 && !liveRunningRef.current) {
        e.preventDefault();
        setIsReplaying(false);
        setCurrentFrameIndex((idx) => Math.min(frames.length - 1, idx + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspaceMode, materialsModalOpen, frames.length]);

  // 建立 Web Worker 連線
  useEffect(() => {
    const client = new SimulationWorkerClient({
      onInited: (info, initialFrame) => {
        setEngineInfo(info);
        setFrames([initialFrame]);
        setCurrentFrameIndex(0);
        frameCounterRef.current = 0;
      },
      onFrame: (frame) => {
        frameCounterRef.current = frame.frameIndex;
        setFrames((prev) => {
          const next = prev.length >= 240 ? [...prev.slice(prev.length - 239), frame] : [...prev, frame];
          setCurrentFrameIndex(next.length - 1);
          return next;
        });
      },
      onRecordFrame: (frame, progress) => {
        setRecordProgress(progress);
        setFrames((prev) => {
          const next = frame.frameIndex === 0 ? [frame] : [...prev, frame];
          setCurrentFrameIndex(next.length - 1);
          return next;
        });
      },
      onRecordDone: (totalFrames, cancelled) => {
        recordingRef.current = false;
        setIsRecording(false);
        setRecordProgress(null);
        if (cancelled) {
          notify(`已中止錄製（保留已錄製 ${totalFrames} 幀）`);
        } else {
          notify(`高精度錄製完成：共 ${totalFrames} 幀，可於時間軸自由拖曳回放！`);
          setCurrentFrameIndex(0);
          setIsReplaying(true);
        }
      },
      onError: (msg) => {
        setIsLiveRunning(false);
        liveRunningRef.current = false;
        recordingRef.current = false;
        setIsRecording(false);
        setRecordProgress(null);
        notify(`模擬引擎錯誤：${msg}`, true);
      },
    });

    clientRef.current = client;
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [notify]);

  // 僅於場景／藍圖／材質本身變動時重新離散粒子，錄製完成或暫停即時模擬絕不覆寫已錄影格
  const initPayload = useMemo(
    () => ({
      scene,
      blueprints: allBlueprints,
      materials: allMaterials,
    }),
    [scene, allBlueprints, allMaterials],
  );

  useEffect(() => {
    if (liveRunningRef.current || recordingRef.current) return;
    setIsReplaying(false);
    const timer = window.setTimeout(() => {
      if (!liveRunningRef.current && !recordingRef.current) {
        clientRef.current?.init(initPayload);
      }
    }, 90);
    return () => window.clearTimeout(timer);
  }, [initPayload]);

  // 即時互動推演循環
  useEffect(() => {
    liveRunningRef.current = isLiveRunning;
    if (!isLiveRunning) return;

    let rafId = 0;
    const tick = () => {
      if (!liveRunningRef.current) return;
      const client = clientRef.current;
      if (client && !client.isStepBusy()) {
        const dtFrame = sceneRef.current.simulation.frameInterval;
        client.step(dtFrame, frameCounterRef.current + 1, 2000);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isLiveRunning]);

  // 已錄製影格回放循環
  useEffect(() => {
    if (!isReplaying || frames.length < 2) return;
    let rafId = 0;
    let lastTs = performance.now();
    let acc = 0;
    const baseFps = 24;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      acc += dtSec * baseFps * replaySpeed;
      const stepFrames = Math.floor(acc);
      if (stepFrames >= 1) {
        acc -= stepFrames;
        setCurrentFrameIndex((idx) => {
          const next = idx + stepFrames;
          if (next >= frames.length) {
            if (replayLoop) return 0;
            setIsReplaying(false);
            return frames.length - 1;
          }
          return next;
        });
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isReplaying, frames.length, replayLoop, replaySpeed]);

  const stopMotion = () => {
    setIsLiveRunning(false);
    liveRunningRef.current = false;
    setIsReplaying(false);
    if (recordingRef.current) {
      recordingRef.current = false;
      setIsRecording(false);
      setRecordProgress(null);
      clientRef.current?.cancelRecord();
    }
  };

  // --- 場景與物件編輯回呼 ---
  const handleLoadPreset = (presetId: string) => {
    const found = PRESET_SCENES.find((p) => p.id === presetId);
    if (!found) return;
    stopMotion();
    const cloned = structuredClone(found);
    setScene(cloned);
    setSelectedObjectId(cloned.objects[0]?.id ?? null);
    setAimPickActive(false);
    notify(`已載入預設實驗：${cloned.name}`);
  };

  const handleUpdateScene = (patch: Partial<SceneConfig>) => {
    stopMotion();
    setScene((prev) => ({ ...prev, ...patch }));
  };

  const handleSwitchTimeMode = (mode: TimeMode) => {
    stopMotion();
    setScene((prev) => {
      if (mode === 'hyper_us') {
        return {
          ...prev,
          timeMode: 'hyper_us',
          simulation: {
            ...prev.simulation,
            totalDuration: Math.min(prev.simulation.totalDuration, 0.00002), // 20 µs
            frameInterval: Math.min(prev.simulation.frameInterval, 0.0000005), // 0.5 µs
          },
        };
      }
      return {
        ...prev,
        timeMode: 'standard',
        simulation: {
          ...prev.simulation,
          totalDuration: Math.max(prev.simulation.totalDuration, 0.001), // 1 ms
          frameInterval: Math.max(prev.simulation.frameInterval, 0.00002), // 20 µs
        },
      };
    });
    notify(mode === 'hyper_us' ? '已切換至超級微秒模式 (µs Mode)' : '已切換至一般毫秒模式');
  };

  const handleUpdateObject = (id: string, patch: Partial<SceneObjectInstance>) => {
    stopMotion();
    setScene((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));
  };

  const handleAddBlueprintToScene = (bp: ObjectBlueprint) => {
    stopMotion();
    const newInst: SceneObjectInstance = {
      id: `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      blueprintId: bp.id,
      label: bp.name,
      role: bp.category === 'impactor' ? 'impactor' : 'target',
      position: { x: scene.domain.width * 0.5, y: scene.domain.height * 0.5 },
      rotation: 0,
      velocity: bp.category === 'impactor' ? { x: 800, y: 0 } : { x: 0, y: 0 },
      angularVelocity: 0,
      anchorMode: bp.category === 'barrier' ? 'edges' : bp.category === 'structure' ? 'bottom' : 'none',
      alignToVelocity: bp.category === 'impactor',
    };
    setScene((prev) => ({ ...prev, objects: [...prev.objects, newInst] }));
    setSelectedObjectId(newInst.id);
    notify(`已將「${bp.name}」加入試驗場`);
  };

  const handleDuplicateObject = (id: string) => {
    const src = scene.objects.find((o) => o.id === id);
    if (!src) return;
    stopMotion();
    const copy: SceneObjectInstance = {
      ...structuredClone(src),
      id: `obj_${Date.now().toString(36)}`,
      label: `${src.label} 複本`,
      position: {
        x: Math.min(scene.domain.width * 0.9, src.position.x + scene.domain.width * 0.06),
        y: src.position.y,
      },
    };
    setScene((prev) => ({ ...prev, objects: [...prev.objects, copy] }));
    setSelectedObjectId(copy.id);
  };

  const handleDeleteObject = (id: string) => {
    stopMotion();
    setScene((prev) => ({ ...prev, objects: prev.objects.filter((o) => o.id !== id) }));
    if (selectedObjectId === id) setSelectedObjectId(null);
  };

  // --- 藍圖與材質管理 ---
  const handleSaveBlueprint = (bp: ObjectBlueprint, saveAsNew: boolean) => {
    const isBuiltIn = BUILT_IN_BLUEPRINTS.some((b) => b.id === bp.id);
    const saved: ObjectBlueprint = {
      ...structuredClone(bp),
      id: isBuiltIn || saveAsNew ? `bp_custom_${Date.now().toString(36)}` : bp.id,
      name: isBuiltIn && !saveAsNew ? `${bp.name} (自訂)` : bp.name,
      updatedAt: new Date().toISOString(),
    };
    const next = [...customBlueprints.filter((b) => b.id !== saved.id), saved];
    setCustomBlueprints(next);
    saveCustomBlueprints(next);
    setStudioBlueprint(saved);
    notify(`已儲存單物件藍圖「${saved.name}」至本地元件庫`);
    return saved;
  };

  const handleDeleteCustomBlueprint = (id: string) => {
    const next = customBlueprints.filter((b) => b.id !== id);
    setCustomBlueprints(next);
    saveCustomBlueprints(next);
    notify('已刪除自訂物件藍圖');
  };

  const handleImportBlueprintText = (text: string) => {
    const res = importObjectJsonText(text);
    if (!res.ok) {
      notify(`匯入單物件檔失敗：${res.errors[0]}`, true);
      return;
    }
    if (res.customMaterials.length > 0) {
      const mergedMats = [
        ...customMaterials.filter((m) => !res.customMaterials.some((cm) => cm.id === m.id)),
        ...res.customMaterials,
      ];
      setCustomMaterials(mergedMats);
      saveCustomMaterials(mergedMats);
    }
    const nextBps = [...customBlueprints.filter((b) => b.id !== res.blueprint.id), res.blueprint];
    setCustomBlueprints(nextBps);
    saveCustomBlueprints(nextBps);
    setStudioBlueprint(res.blueprint);
    notify(`已成功匯入單物件「${res.blueprint.name}」`);
  };

  const handleImportSceneText = (text: string) => {
    const res = importSceneJsonText(text);
    if (!res.ok) {
      notify(`匯入全局場景檔失敗：${res.errors[0]}`, true);
      return;
    }
    stopMotion();
    if (res.save.customMaterials.length > 0) {
      const mergedMats = [
        ...customMaterials.filter((m) => !res.save.customMaterials.some((cm) => cm.id === m.id)),
        ...res.save.customMaterials,
      ];
      setCustomMaterials(mergedMats);
      saveCustomMaterials(mergedMats);
    }
    const nonBuiltInBps = res.save.blueprints.filter(
      (b) => !BUILT_IN_BLUEPRINTS.some((bi) => bi.id === b.id),
    );
    if (nonBuiltInBps.length > 0) {
      const mergedBps = [
        ...customBlueprints.filter((b) => !nonBuiltInBps.some((nb) => nb.id === b.id)),
        ...nonBuiltInBps,
      ];
      setCustomBlueprints(mergedBps);
      saveCustomBlueprints(mergedBps);
    }
    setScene(res.save.scene);
    setSelectedObjectId(res.save.scene.objects[0]?.id ?? null);
    setWorkspaceMode('arena');
    notify(`已載入全局場景「${res.save.scene.name}」`);
  };

  const handleSaveCustomMaterial = (mat: MaterialDef) => {
    const next = [...customMaterials.filter((m) => m.id !== mat.id), mat];
    setCustomMaterials(next);
    saveCustomMaterials(next);
    notify(`已儲存自訂材質「${mat.name}」`);
  };

  const handleDeleteCustomMaterial = (id: string) => {
    const next = customMaterials.filter((m) => m.id !== id);
    setCustomMaterials(next);
    saveCustomMaterials(next);
    notify('已刪除自訂材質');
  };

  // --- 動態計算科學熱圖縮放基準（隨錄製全片穩定縮放避免畫面閃爍） ---
  const scaleHints = useMemo(() => {
    let maxStress = 5e8;
    let maxSpeed = 100;
    let maxTemp = 1800;
    for (const f of frames) {
      if (f.telemetry.maxVonMisesStress > maxStress) maxStress = f.telemetry.maxVonMisesStress;
      if (f.telemetry.maxSpeed > maxSpeed) maxSpeed = f.telemetry.maxSpeed;
      if (f.telemetry.maxTemperature > maxTemp) maxTemp = f.telemetry.maxTemperature;
    }
    for (const o of scene.objects) {
      const spd = Math.hypot(o.velocity.x, o.velocity.y);
      if (spd > maxSpeed) maxSpeed = spd;
    }
    return { maxStress, maxSpeed, maxTemp };
  }, [frames, scene.objects]);

  const currentFrame = frames[currentFrameIndex] ?? frames[0] ?? null;
  const selectedObject = scene.objects.find((o) => o.id === selectedObjectId) ?? null;
  const isAtInitialTime = (currentFrame?.time ?? 0) === 0 && !isLiveRunning && !isRecording && !isReplaying;

  return (
    <div className="app-shell">
      <TopBar
        mode={workspaceMode}
        onModeChange={(m) => {
          stopMotion();
          setWorkspaceMode(m);
        }}
        activeScene={scene}
        savedScenes={savedScenes}
        onLoadPreset={handleLoadPreset}
        onSaveLocalScene={() => {
          const next = saveSceneToLocalLibrary(scene, allBlueprints, allMaterials);
          setSavedScenes(next);
          notify(`已將「${scene.name}」存入本地場景庫`);
        }}
        onLoadLocalScene={(entry) => handleImportSceneText(entry.json)}
        onDeleteLocalScene={(id) => {
          setSavedScenes(deleteSavedSceneFromLibrary(id));
          notify('已從本地場景庫移除');
        }}
        onExportScene={() => {
          exportSceneJson(scene, allBlueprints, allMaterials);
          notify('已下載全局場景檔 (.strikesim-scene.json)');
        }}
        onImportSceneText={handleImportSceneText}
        onOpenMaterials={() => setMaterialsModalOpen(true)}
      />

      {workspaceMode === 'arena' ? (
        <div className="workspace-body">
          <div className="workspace-main">
            <ArenaSidebar
              objects={scene.objects}
              selectedObjectId={selectedObjectId}
              blueprints={allBlueprints}
              onSelectObject={setSelectedObjectId}
              onDuplicateObject={handleDuplicateObject}
              onDeleteObject={handleDeleteObject}
              onAddBlueprintToScene={handleAddBlueprintToScene}
              onEditBlueprintInStudio={(bp) => {
                stopMotion();
                setStudioBlueprint(structuredClone(bp));
                setWorkspaceMode('studio');
              }}
              onCreateNewBlueprint={() => {
                stopMotion();
                setStudioBlueprint({
                  id: `bp_custom_${Date.now().toString(36)}`,
                  name: '新建複合物件',
                  category: 'custom',
                  shapes: [
                    {
                      id: `s_${Date.now().toString(36)}`,
                      name: '基底矩形',
                      kind: 'rect',
                      materialId: 'structural_steel',
                      operation: 'add',
                      bonding: 'fused',
                      x: 0,
                      y: 0,
                      rotation: 0,
                      zIndex: 0,
                      width: 0.12,
                      height: 0.3,
                    },
                  ],
                });
                setWorkspaceMode('studio');
              }}
              onExportBlueprint={(bp) => {
                exportBlueprintJson(bp, allMaterials);
                notify(`已匯出單物件檔「${bp.name}.strikesim-obj.json」`);
              }}
              onImportBlueprintText={handleImportBlueprintText}
              onDeleteCustomBlueprint={handleDeleteCustomBlueprint}
            />

            <ArenaCanvas
              scene={scene}
              blueprints={allBlueprints}
              materials={allMaterials}
              engineInfo={engineInfo}
              currentFrame={currentFrame}
              isAtInitialTime={isAtInitialTime}
              vizMode={vizMode}
              onVizModeChange={setVizMode}
              selectedObjectId={selectedObjectId}
              onSelectObject={setSelectedObjectId}
              aimPickActive={aimPickActive}
              onFinishAimPick={() => setAimPickActive(false)}
              onUpdateObject={handleUpdateObject}
              onSwitchToHyperMode={() => handleSwitchTimeMode('hyper_us')}
              scaleHints={scaleHints}
            />

            <ArenaInspector
              scene={scene}
              selectedObject={selectedObject}
              aimPickActive={aimPickActive}
              onToggleAimPick={() => setAimPickActive((v) => !v)}
              onUpdateObject={handleUpdateObject}
              onUpdateScene={handleUpdateScene}
              onSwitchTimeMode={handleSwitchTimeMode}
            />
          </div>

          <TelemetryBar
            frames={frames}
            currentFrameIndex={currentFrameIndex}
            currentFrame={currentFrame}
            isLiveRunning={isLiveRunning}
            isRecording={isRecording}
            recordProgress={recordProgress}
            isReplaying={isReplaying}
            replayLoop={replayLoop}
            replaySpeed={replaySpeed}
            onToggleLive={() => {
              setIsReplaying(false);
              setAimPickActive(false);
              setIsLiveRunning((v) => {
                const next = !v;
                liveRunningRef.current = next;
                return next;
              });
            }}
            onStepOnce={() => {
              setIsReplaying(false);
              clientRef.current?.step(scene.simulation.frameInterval, frameCounterRef.current + 1, 3000);
            }}
            onReset={() => {
              stopMotion();
              recordingRef.current = false;
              setIsRecording(false);
              setRecordProgress(null);
              clientRef.current?.init(initPayload);
            }}
            onStartRecord={() => {
              stopMotion();
              setAimPickActive(false);
              recordingRef.current = true;
              setIsRecording(true);
              setRecordProgress({
                recordedFrames: 0,
                estimatedTotalFrames: Math.ceil(
                  scene.simulation.totalDuration / Math.max(1e-10, scene.simulation.frameInterval),
                ),
                simTime: 0,
                totalDuration: scene.simulation.totalDuration,
                progress: 0,
                lastDt: engineInfo?.estimatedInitialDt ?? 0,
              });
              clientRef.current?.record(initPayload, 240, 4500);
            }}
            onCancelRecord={() => clientRef.current?.cancelRecord()}
            onToggleReplay={() => {
              if (currentFrameIndex >= frames.length - 1) setCurrentFrameIndex(0);
              setIsReplaying((v) => !v);
            }}
            onToggleLoop={() => setReplayLoop((v) => !v)}
            onReplaySpeedChange={setReplaySpeed}
            onScrubFrame={(idx) => {
              setIsReplaying(false);
              setCurrentFrameIndex(idx);
            }}
          />
        </div>
      ) : (
        <ObjectStudio
          initialBlueprint={studioBlueprint}
          materials={allMaterials}
          onSaveBlueprint={(bp, saveAsNew) => {
            handleSaveBlueprint(bp, saveAsNew);
          }}
          onExportBlueprint={(bp) => {
            exportBlueprintJson(bp, allMaterials);
            notify(`已匯出單物件檔「${bp.name}.strikesim-obj.json」`);
          }}
          onImportBlueprintText={handleImportBlueprintText}
          onSendToArena={(bp) => {
            const saved = handleSaveBlueprint(bp, false);
            handleAddBlueprintToScene(saved);
            setWorkspaceMode('arena');
          }}
        />
      )}

      {materialsModalOpen && (
        <MaterialModal
          materials={allMaterials}
          onClose={() => setMaterialsModalOpen(false)}
          onSaveCustomMaterial={handleSaveCustomMaterial}
          onDeleteCustomMaterial={handleDeleteCustomMaterial}
        />
      )}

      {toast && <div className={`toast ${toast.isError ? 'error' : ''}`}>{toast.text}</div>}
    </div>
  );
}
