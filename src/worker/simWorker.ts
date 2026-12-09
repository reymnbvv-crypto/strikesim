/// <reference lib="webworker" />
import { createSimulationEngine } from '../engine';
import type {
  FrameData,
  RecordProgress,
  WorkerRequest,
  WorkerResponse,
} from '../shared';

declare const self: DedicatedWorkerGlobalScope;

const engine = createSimulationEngine();
let cancelRecordFlag = false;
let activeRecordToken = 0;

function collectFrameTransferables(frame: FrameData): Transferable[] {
  return [
    frame.positions.buffer,
    frame.velocities.buffer,
    frame.temperatures.buffer,
    frame.vonMisesStress.buffer,
    frame.pressures.buffer,
    frame.damages.buffer,
    frame.phases.buffer,
    frame.materialIndices.buffer,
    frame.objectIndices.buffer,
    frame.activeMask.buffer,
  ];
}

function postResp(msg: WorkerResponse, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

async function runChunkedRecord(
  requestId: number,
  payload: Extract<WorkerRequest, { type: 'record' }>['payload'],
  maxFrames: number,
  maxSubstepsPerFrame: number,
): Promise<void> {
  const token = ++activeRecordToken;
  cancelRecordFlag = false;

  try {
    const info = engine.init(payload);
    const totalDuration = Math.max(0, payload.scene.simulation.totalDuration);
    const frameInterval = Math.max(1e-10, payload.scene.simulation.frameInterval);
    const estimatedSteps = totalDuration > 0 ? Math.ceil(totalDuration / frameInterval) : 0;
    const estimatedTotalFrames = Math.min(maxFrames, estimatedSteps + 1);

    const frame0 = engine.getFrameSnapshot(0);
    const transfer0 = collectFrameTransferables(frame0);
    const initClone = engine.getFrameSnapshot(0);
    postResp(
      { type: 'inited', requestId, info, initialFrame: initClone },
      collectFrameTransferables(initClone),
    );
    postResp(
      {
        type: 'record_frame',
        requestId,
        frame: frame0,
        progress: {
          recordedFrames: 1,
          estimatedTotalFrames,
          simTime: 0,
          totalDuration,
          progress: totalDuration > 0 ? 0 : 1,
          lastDt: frame0.lastDt,
        },
      },
      transfer0,
    );

    let recorded = 1;
    let frameIndex = 1;

    while (recorded < maxFrames && engine.getTime() < totalDuration - 1e-15) {
      // 讓出事件迴圈使 cancel_record 訊息能即時生效
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelRecordFlag || token !== activeRecordToken) {
        postResp({ type: 'record_done', requestId, totalFrames: recorded, cancelled: true });
        return;
      }

      const targetTime = Math.min(totalDuration, frameIndex * frameInterval);
      const delta = targetTime - engine.getTime();
      if (delta <= 1e-15) break;

      const adv = engine.advanceBy(delta, maxSubstepsPerFrame);
      const snap = engine.getFrameSnapshot(frameIndex);
      recorded += 1;
      frameIndex += 1;

      const progress: RecordProgress = {
        recordedFrames: recorded,
        estimatedTotalFrames,
        simTime: snap.time,
        totalDuration,
        progress: totalDuration > 0 ? Math.min(1, snap.time / totalDuration) : 1,
        lastDt: adv.lastDt,
      };
      postResp({ type: 'record_frame', requestId, frame: snap, progress }, collectFrameTransferables(snap));

      if (adv.advancedTime <= 0) break;
    }

    if (token === activeRecordToken) {
      postResp({ type: 'record_done', requestId, totalFrames: recorded, cancelled: false });
    }
  } catch (err) {
    postResp({
      type: 'error',
      requestId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'cancel_record':
        cancelRecordFlag = true;
        break;

      case 'init': {
        cancelRecordFlag = true;
        const info = engine.init(req.payload);
        const initialFrame = engine.getFrameSnapshot(0);
        postResp(
          { type: 'inited', requestId: req.requestId, info, initialFrame },
          collectFrameTransferables(initialFrame),
        );
        break;
      }

      case 'reset': {
        cancelRecordFlag = true;
        const info = engine.reset();
        const initialFrame = engine.getFrameSnapshot(0);
        postResp(
          { type: 'inited', requestId: req.requestId, info, initialFrame },
          collectFrameTransferables(initialFrame),
        );
        break;
      }

      case 'step': {
        const adv = engine.advanceBy(req.deltaTime, req.maxSubsteps ?? 4000);
        const frame = engine.getFrameSnapshot(req.frameIndex);
        postResp(
          {
            type: 'frame',
            requestId: req.requestId,
            frame,
            hitSubstepLimit: adv.hitSubstepLimit,
          },
          collectFrameTransferables(frame),
        );
        break;
      }

      case 'record': {
        void runChunkedRecord(
          req.requestId,
          req.payload,
          req.maxFrames ?? 300,
          req.maxSubstepsPerFrame ?? 4000,
        );
        break;
      }
    }
  } catch (err) {
    postResp({
      type: 'error',
      requestId: 'requestId' in req ? req.requestId : undefined,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
