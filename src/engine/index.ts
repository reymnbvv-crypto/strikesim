import type {
  EngineInitPayload,
  ISimulationEngine,
  RecordOptions,
  RecordResult,
  SimulationEngineModule,
} from '../shared';
import { recordSimulation as runRecordSimulation } from './recorder';
import { MlsMpmSimulationEngine } from './solver';

export function createSimulationEngine(): ISimulationEngine {
  return new MlsMpmSimulationEngine();
}

export function recordSimulation(
  payload: EngineInitPayload,
  options?: RecordOptions,
): RecordResult {
  return runRecordSimulation(payload, options);
}

// 編譯期確認匯出簽名 100% 符合鎖定契約 SimulationEngineModule
const _contractCheck: SimulationEngineModule = {
  createSimulationEngine,
  recordSimulation,
};
void _contractCheck;

export { computeEnthalpyThresholds, evaluateThermalState, computeArtificialViscosity } from './thermal';
export { evaluateEos } from './eos';
export { rasterizeScene } from './rasterizer';
