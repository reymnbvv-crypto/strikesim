import type {
  EngineInitPayload,
  FrameData,
  RecordOptions,
  RecordProgress,
  RecordResult,
} from '../shared';
import { MlsMpmSimulationEngine } from './solver';

/**
 * 雙模式（一般毫秒級 / 超級微秒級 0.1 µs）高精度錄製驅動器
 */
export function recordSimulation(
  payload: EngineInitPayload,
  options: RecordOptions = {},
): RecordResult {
  const engine = new MlsMpmSimulationEngine();
  const info = engine.init(payload);

  const totalDuration = Math.max(0, payload.scene.simulation.totalDuration);
  const frameInterval = Math.max(1e-10, payload.scene.simulation.frameInterval);
  const maxFrames = Math.max(1, Math.floor(options.maxFrames ?? 400));
  const maxSubstepsPerFrame = Math.max(1, Math.floor(options.maxSubstepsPerFrame ?? 4000));

  const estimatedSteps = totalDuration > 0 ? Math.ceil(totalDuration / frameInterval) : 0;
  const estimatedTotalFrames = Math.min(maxFrames, estimatedSteps + 1);

  const frames: FrameData[] = [];
  let cancelled = false;

  // 第 0 幀：t = 0 初始狀態快照
  const frame0 = engine.getFrameSnapshot(0);
  frames.push(frame0);
  if (options.onFrame) {
    const prog0: RecordProgress = {
      recordedFrames: 1,
      estimatedTotalFrames,
      simTime: 0,
      totalDuration,
      progress: totalDuration > 0 ? 0 : 1,
      lastDt: frame0.lastDt,
    };
    options.onFrame(frame0, prog0);
  }

  let frameIndex = 1;
  while (frames.length < maxFrames && engine.getTime() < totalDuration - 1e-15) {
    if (options.shouldCancel?.()) {
      cancelled = true;
      break;
    }

    const targetTime = Math.min(totalDuration, frameIndex * frameInterval);
    const delta = targetTime - engine.getTime();
    if (delta <= 1e-15) break;

    const adv = engine.advanceBy(delta, maxSubstepsPerFrame);
    const snap = engine.getFrameSnapshot(frameIndex);
    frames.push(snap);

    if (options.onFrame) {
      const progress: RecordProgress = {
        recordedFrames: frames.length,
        estimatedTotalFrames,
        simTime: snap.time,
        totalDuration,
        progress: totalDuration > 0 ? Math.min(1, snap.time / totalDuration) : 1,
        lastDt: adv.lastDt,
      };
      options.onFrame(snap, progress);
    }

    frameIndex += 1;
    // 防護：若某一步因極端條件無法前進時間，跳出避免無限迴圈
    if (adv.advancedTime <= 0) break;
  }

  return {
    info,
    frames,
    cancelled,
  };
}
