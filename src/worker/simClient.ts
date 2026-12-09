import { createSimulationEngine } from '../engine';
import type {
  EngineInfo,
  EngineInitPayload,
  FrameData,
  ISimulationEngine,
  RecordProgress,
  WorkerRequest,
  WorkerResponse,
} from '../shared';

export interface SimClientCallbacks {
  onInited?: (info: EngineInfo, initialFrame: FrameData) => void;
  onFrame?: (frame: FrameData, hitSubstepLimit?: boolean) => void;
  onRecordFrame?: (frame: FrameData, progress: RecordProgress) => void;
  onRecordDone?: (totalFrames: number, cancelled: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * 主執行緒 Web Worker 客戶端（支援自動降級主執行緒備援，確保任何環境皆可運行）
 */
export class SimulationWorkerClient {
  private worker: Worker | null = null;
  private fallbackEngine: ISimulationEngine | null = null;
  private fallbackCancel = false;
  private reqCounter = 0;
  private callbacks: SimClientCallbacks;
  private stepInFlight = false;

  constructor(callbacks: SimClientCallbacks) {
    this.callbacks = callbacks;
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./simWorker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
          this.handleResponse(ev.data);
        };
        this.worker.onerror = (ev) => {
          this.stepInFlight = false;
          this.callbacks.onError?.(ev.message || 'Web Worker 運算錯誤');
        };
      } catch {
        this.worker = null;
        this.fallbackEngine = createSimulationEngine();
      }
    } else {
      this.fallbackEngine = createSimulationEngine();
    }
  }

  public isStepBusy(): boolean {
    return this.stepInFlight;
  }

  private handleResponse(resp: WorkerResponse): void {
    switch (resp.type) {
      case 'inited':
        this.stepInFlight = false;
        this.callbacks.onInited?.(resp.info, resp.initialFrame);
        break;
      case 'frame':
        this.stepInFlight = false;
        this.callbacks.onFrame?.(resp.frame, resp.hitSubstepLimit);
        break;
      case 'record_frame':
        this.callbacks.onRecordFrame?.(resp.frame, resp.progress);
        break;
      case 'record_done':
        this.stepInFlight = false;
        this.callbacks.onRecordDone?.(resp.totalFrames, resp.cancelled);
        break;
      case 'error':
        this.stepInFlight = false;
        this.callbacks.onError?.(resp.message);
        break;
    }
  }

  private post(req: WorkerRequest): void {
    this.worker?.postMessage(req);
  }

  public init(payload: EngineInitPayload): void {
    const requestId = ++this.reqCounter;
    this.stepInFlight = true;
    if (this.worker) {
      this.post({ type: 'init', requestId, payload });
      return;
    }
    try {
      const eng = this.fallbackEngine ?? (this.fallbackEngine = createSimulationEngine());
      const info = eng.init(payload);
      const snap = eng.getFrameSnapshot(0);
      this.stepInFlight = false;
      this.callbacks.onInited?.(info, snap);
    } catch (err) {
      this.stepInFlight = false;
      this.callbacks.onError?.(err instanceof Error ? err.message : String(err));
    }
  }

  public reset(): void {
    const requestId = ++this.reqCounter;
    this.stepInFlight = true;
    if (this.worker) {
      this.post({ type: 'reset', requestId });
      return;
    }
    try {
      const eng = this.fallbackEngine;
      if (!eng || !eng.isInitialized()) return;
      const info = eng.reset();
      const snap = eng.getFrameSnapshot(0);
      this.stepInFlight = false;
      this.callbacks.onInited?.(info, snap);
    } catch (err) {
      this.stepInFlight = false;
      this.callbacks.onError?.(err instanceof Error ? err.message : String(err));
    }
  }

  public step(deltaTime: number, frameIndex: number, maxSubsteps = 2500): boolean {
    if (this.stepInFlight) return false;
    const requestId = ++this.reqCounter;
    this.stepInFlight = true;
    if (this.worker) {
      this.post({ type: 'step', requestId, deltaTime, frameIndex, maxSubsteps });
      return true;
    }
    try {
      const eng = this.fallbackEngine;
      if (!eng || !eng.isInitialized()) {
        this.stepInFlight = false;
        return false;
      }
      const adv = eng.advanceBy(deltaTime, maxSubsteps);
      const snap = eng.getFrameSnapshot(frameIndex);
      this.stepInFlight = false;
      this.callbacks.onFrame?.(snap, adv.hitSubstepLimit);
      return true;
    } catch (err) {
      this.stepInFlight = false;
      this.callbacks.onError?.(err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  public record(payload: EngineInitPayload, maxFrames = 240, maxSubstepsPerFrame = 4000): void {
    const requestId = ++this.reqCounter;
    this.stepInFlight = true;
    if (this.worker) {
      this.post({ type: 'record', requestId, payload, maxFrames, maxSubstepsPerFrame });
      return;
    }
    this.fallbackCancel = false;
    void this.runFallbackRecord(payload, maxFrames, maxSubstepsPerFrame);
  }

  private async runFallbackRecord(
    payload: EngineInitPayload,
    maxFrames: number,
    maxSubstepsPerFrame: number,
  ): Promise<void> {
    try {
      const eng = this.fallbackEngine ?? (this.fallbackEngine = createSimulationEngine());
      const info = eng.init(payload);
      const totalDuration = Math.max(0, payload.scene.simulation.totalDuration);
      const frameInterval = Math.max(1e-10, payload.scene.simulation.frameInterval);
      const estimatedTotalFrames = Math.min(
        maxFrames,
        (totalDuration > 0 ? Math.ceil(totalDuration / frameInterval) : 0) + 1,
      );
      const f0 = eng.getFrameSnapshot(0);
      this.callbacks.onInited?.(info, f0);
      this.callbacks.onRecordFrame?.(eng.getFrameSnapshot(0), {
        recordedFrames: 1,
        estimatedTotalFrames,
        simTime: 0,
        totalDuration,
        progress: 0,
        lastDt: f0.lastDt,
      });

      let recorded = 1;
      let idx = 1;
      while (recorded < maxFrames && eng.getTime() < totalDuration - 1e-15) {
        await new Promise<void>((r) => setTimeout(r, 0));
        if (this.fallbackCancel) {
          this.stepInFlight = false;
          this.callbacks.onRecordDone?.(recorded, true);
          return;
        }
        const delta = Math.min(totalDuration, idx * frameInterval) - eng.getTime();
        if (delta <= 1e-15) break;
        const adv = eng.advanceBy(delta, maxSubstepsPerFrame);
        const snap = eng.getFrameSnapshot(idx++);
        recorded++;
        this.callbacks.onRecordFrame?.(snap, {
          recordedFrames: recorded,
          estimatedTotalFrames,
          simTime: snap.time,
          totalDuration,
          progress: totalDuration > 0 ? Math.min(1, snap.time / totalDuration) : 1,
          lastDt: adv.lastDt,
        });
        if (adv.advancedTime <= 0) break;
      }
      this.stepInFlight = false;
      this.callbacks.onRecordDone?.(recorded, false);
    } catch (err) {
      this.stepInFlight = false;
      this.callbacks.onError?.(err instanceof Error ? err.message : String(err));
    }
  }

  public cancelRecord(): void {
    this.fallbackCancel = true;
    this.post({ type: 'cancel_record' });
  }

  public dispose(): void {
    this.fallbackCancel = true;
    this.worker?.terminate();
    this.worker = null;
  }
}
