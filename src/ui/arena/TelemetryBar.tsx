import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CircleDot,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipForward,
  Square,
} from 'lucide-react';
import type { FrameData, RecordProgress } from '../../shared';
import {
  IMPACT_STATE_LABELS,
  formatEnergySI,
  formatLengthSI,
  formatPercent,
  formatPressureSI,
  formatSpeedSI,
  formatTempSI,
  formatTimeSI,
} from '../store/formatters';

interface TelemetryBarProps {
  frames: FrameData[];
  currentFrameIndex: number;
  currentFrame: FrameData | null;
  isLiveRunning: boolean;
  isRecording: boolean;
  recordProgress: RecordProgress | null;
  isReplaying: boolean;
  replayLoop: boolean;
  replaySpeed: number;
  onToggleLive: () => void;
  onStepOnce: () => void;
  onReset: () => void;
  onStartRecord: () => void;
  onCancelRecord: () => void;
  onToggleReplay: () => void;
  onToggleLoop: () => void;
  onReplaySpeedChange: (rate: number) => void;
  onScrubFrame: (index: number) => void;
}

export function TelemetryBar({
  frames,
  currentFrameIndex,
  currentFrame,
  isLiveRunning,
  isRecording,
  recordProgress,
  isReplaying,
  replayLoop,
  replaySpeed,
  onToggleLive,
  onStepOnce,
  onReset,
  onStartRecord,
  onCancelRecord,
  onToggleReplay,
  onToggleLoop,
  onReplaySpeedChange,
  onScrubFrame,
}: TelemetryBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const tel = currentFrame?.telemetry;
  const maxFrameIdx = Math.max(0, frames.length - 1);

  // 構建即時 SVG 曲線資料（速度與最高溫度正規化雙曲線）
  const chartW = 360;
  const chartH = 92;
  const padL = 6;
  const padR = 6;
  const padT = 10;
  const padB = 10;

  let speedPath = '';
  let tempPath = '';
  let kePath = '';
  let playheadX = padL;

  if (frames.length >= 2) {
    const maxSpd = Math.max(1, ...frames.map((f) => f.telemetry.impactorInitialSpeed || f.telemetry.maxSpeed));
    const maxT = Math.max(400, ...frames.map((f) => f.telemetry.maxTemperature));
    const minT = 290;
    const maxKE = Math.max(1, ...frames.map((f) => f.telemetry.totalKineticEnergy));
    const usableW = chartW - padL - padR;
    const usableH = chartH - padT - padB;

    const toX = (i: number) => padL + (i / (frames.length - 1)) * usableW;
    const toY = (norm: number) => padT + (1 - Math.max(0, Math.min(1, norm))) * usableH;

    speedPath = frames
      .map((f, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(f.telemetry.impactorCurrentSpeed / maxSpd).toFixed(1)}`)
      .join(' ');
    tempPath = frames
      .map(
        (f, i) =>
          `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(
            (f.telemetry.maxTemperature - minT) / Math.max(1, maxT - minT),
          ).toFixed(1)}`,
      )
      .join(' ');
    kePath = frames
      .map((f, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(f.telemetry.totalKineticEnergy / maxKE).toFixed(1)}`)
      .join(' ');

    playheadX = toX(Math.min(frames.length - 1, currentFrameIndex));
  }

  return (
    <section className="bottom-deck">
      {/* 傳輸控制與時間軸列 */}
      <div className="transport-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            id="btn-live-play"
            type="button"
            className={`btn ${isLiveRunning ? 'btn-amber' : 'btn-primary'}`}
            disabled={isRecording}
            title="即時互動慢動作推演"
            onClick={onToggleLive}
          >
            {isLiveRunning ? <Pause size={13} /> : <Play size={13} />}
            {isLiveRunning ? '暫停即時' : '即時模擬'}
          </button>

          <button
            id="btn-step-once"
            type="button"
            className="btn btn-icon"
            disabled={isRecording || isLiveRunning}
            title="單幀步進"
            onClick={onStepOnce}
          >
            <SkipForward size={13} />
          </button>

          <button
            id="btn-reset-sim"
            type="button"
            className="btn btn-icon"
            disabled={isRecording}
            title="重置回 t = 0 初始佈置"
            onClick={onReset}
          >
            <RotateCcw size={13} />
          </button>

          <div style={{ width: 1, height: 22, background: '#1f2a38', margin: '0 2px' }} />

          {!isRecording ? (
            <button
              id="btn-start-record"
              type="button"
              className="btn btn-amber"
              disabled={isLiveRunning}
              title="背景高精度錄製完整時間窗，完成後支援 60fps 絲滑時間軸回放"
              onClick={onStartRecord}
            >
              <CircleDot size={13} />
              高精度錄製
            </button>
          ) : (
            <button
              id="btn-cancel-record"
              type="button"
              className="btn btn-danger"
              onClick={onCancelRecord}
            >
              <Square size={12} />
              中止錄製
            </button>
          )}
        </div>

        {/* 錄製進度條或時間軸滑桿 */}
        <div className="timeline-track">
          {isRecording && recordProgress ? (
            <>
              <span className="mono" style={{ fontSize: 11, color: '#fbbf24', whiteSpace: 'nowrap' }}>
                錄製中 {recordProgress.recordedFrames}/{recordProgress.estimatedTotalFrames} 幀 (
                {(recordProgress.progress * 100).toFixed(0)}%)
              </span>
              <div className="record-progress">
                <div
                  className="record-progress-fill"
                  style={{ width: `${Math.min(100, recordProgress.progress * 100)}%` }}
                />
              </div>
              <span className="mono" style={{ fontSize: 11, color: '#94a3b8' }}>
                dt={formatTimeSI(recordProgress.lastDt)}
              </span>
            </>
          ) : (
            <>
              <button
                id="btn-replay-toggle"
                type="button"
                className={`btn btn-xs ${isReplaying ? 'btn-primary' : ''}`}
                disabled={frames.length < 2 || isLiveRunning}
                title="以已錄製影格重播"
                onClick={onToggleReplay}
              >
                {isReplaying ? <Pause size={11} /> : <Play size={11} />}
                回放
              </button>

              <button
                type="button"
                className={`btn btn-icon ${replayLoop ? 'btn-primary' : 'btn-ghost'}`}
                title="循環重播"
                onClick={onToggleLoop}
              >
                <Repeat size={12} />
              </button>

              <select
                className="select"
                style={{ width: 68, height: 24, fontSize: 11 }}
                value={replaySpeed}
                onChange={(e) => onReplaySpeedChange(Number(e.target.value))}
              >
                <option value={0.1}>0.1×</option>
                <option value={0.25}>0.25×</option>
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
              </select>

              <input
                id="timeline-scrubber"
                type="range"
                min={0}
                max={maxFrameIdx}
                value={Math.min(maxFrameIdx, currentFrameIndex)}
                disabled={frames.length < 2 || isLiveRunning}
                onChange={(e) => onScrubFrame(Number(e.target.value))}
              />

              <span className="mono" style={{ fontSize: 11, color: '#cbd5e1', whiteSpace: 'nowrap' }}>
                幀 {currentFrameIndex}/{maxFrameIdx} ·{' '}
                <strong style={{ color: '#38bdf8' }}>
                  {formatTimeSI(currentFrame?.time ?? 0)}
                </strong>
              </span>
            </>
          )}
        </div>

        <button
          id="btn-toggle-telemetry"
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() => setDrawerOpen((v) => !v)}
        >
          遙測數據
          {drawerOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>
      </div>

      {/* 可收合遙測數據與即時曲線 */}
      {drawerOpen && (
        <div className="telemetry-drawer">
          <div className="kpi-grid">
            <div className="kpi-cell">
              <span className="kpi-label">撞擊體現速 / 初速</span>
              <span className="kpi-value accent">
                {tel ? `${formatSpeedSI(tel.impactorCurrentSpeed)} / ${formatSpeedSI(tel.impactorInitialSpeed)}` : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">動能傳遞吸收率</span>
              <span className="kpi-value">{tel ? formatPercent(tel.energyTransferRatio) : '—'}</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">最高溫度 (K / °C)</span>
              <span className={`kpi-value ${(tel?.maxTemperature ?? 0) > 900 ? 'warn' : ''}`}>
                {tel
                  ? `${formatTempSI(tel.maxTemperature)} (${(tel.maxTemperature - 273.15).toFixed(0)}°C)`
                  : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">峰值壓力 / 應力</span>
              <span className="kpi-value">
                {tel ? `${formatPressureSI(tel.maxPressure)} / ${formatPressureSI(tel.maxVonMisesStress)}` : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">相態：損傷 / 熔化 / 汽化</span>
              <span className="kpi-value">
                {tel
                  ? `${formatPercent(tel.damagedFraction)} · ${formatPercent(tel.meltedFraction)} · ${formatPercent(tel.vaporizedFraction)}`
                  : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">偏折角 / 最大嵌入深度</span>
              <span className="kpi-value">
                {tel
                  ? `${tel.deflectionAngleDeg.toFixed(1)}° · ${formatLengthSI(tel.maxDisplacementIntoTarget)}`
                  : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">系統總動能 / 總熱能</span>
              <span className="kpi-value">
                {tel
                  ? `${formatEnergySI(tel.totalKineticEnergy)} / ${formatEnergySI(tel.totalThermalEnergy)}`
                  : '—'}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">運動交互狀態 / 剝離粒子</span>
              <span className="kpi-value accent">
                {tel
                  ? `${IMPACT_STATE_LABELS[tel.impactState]} (${tel.detachedTargetParticleCount})`
                  : '就緒'}
              </span>
            </div>
          </div>

          <div className="chart-box">
            <div className="section-header">
              <span className="section-title">時序物理曲線（正規化）</span>
              <div style={{ display: 'flex', gap: 10, fontSize: 10 }} className="mono">
                <span style={{ color: '#38bdf8' }}>■ 撞擊體速度</span>
                <span style={{ color: '#f59e0b' }}>■ 最高溫度</span>
                <span style={{ color: '#10b981' }}>■ 總動能</span>
              </div>
            </div>
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              style={{ width: '100%', height: 92, display: 'block' }}
              aria-label="物理遙測時間曲線圖"
            >
              <line x1={padL} y1={chartH - padB} x2={chartW - padR} y2={chartH - padB} stroke="#1f2a38" />
              <line x1={padL} y1={padT + (chartH - padT - padB) * 0.5} x2={chartW - padR} y2={padT + (chartH - padT - padB) * 0.5} stroke="#1a2431" strokeDasharray="3 3" />
              {kePath && <path d={kePath} fill="none" stroke="#10b981" strokeWidth="1.5" opacity="0.85" />}
              {tempPath && <path d={tempPath} fill="none" stroke="#f59e0b" strokeWidth="1.6" />}
              {speedPath && <path d={speedPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />}
              {frames.length >= 2 && (
                <line
                  x1={playheadX}
                  y1={padT}
                  x2={playheadX}
                  y2={chartH - padB}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              )}
              {frames.length < 2 && (
                <text
                  x={chartW / 2}
                  y={chartH / 2 + 4}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="11"
                >
                  執行即時模擬或高精度錄製後顯示時序曲線
                </text>
              )}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
}
