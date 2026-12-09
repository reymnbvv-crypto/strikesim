import {
  AMBIENT_TEMPERATURE_DEFAULT,
  ParticlePhase,
  clamp,
  type AdvanceResult,
  type EngineInfo,
  type EngineInitPayload,
  type FrameData,
  type ImpactKinematicState,
  type ISimulationEngine,
  type MaterialDef,
  type TelemetrySnapshot,
} from '../shared';
import { updateConstitutiveInto, type ConstitutiveUpdateResult } from './constitutive';
import { evaluateEosInto, type EosEvaluation } from './eos';
import { GRID_PADDING, rasterizeScene } from './rasterizer';
import {
  computeArtificialViscosity,
  computeEnthalpyThresholds,
  computeRadiationCoolingDeltaE,
  evaluateThermalStateInto,
  type MaterialEnthalpyThresholds,
  type ThermalStateResult,
} from './thermal';

/** 單一背景網格節點允許同時接觸之最大群組槽數（絕大多數節點僅佔 1 槽，走無開銷快路徑） */
const CONTACT_SLOTS = 4;

/**
 * StrikeSim 2D 熱力耦合 MLS-MPM（APIC + 多體滑動摩擦接觸 + 焓法潛熱相變）主求解器
 */
export class MlsMpmSimulationEngine implements ISimulationEngine {
  private initialized = false;
  private lastPayload: EngineInitPayload | null = null;
  private info: EngineInfo | null = null;

  // --- 場景與網格參數 ---
  private domainWidth = 1;
  private domainHeight = 1;
  private cellSize = 0.01;
  private invCellSize = 100;
  private allocGridW = 0;
  private allocGridH = 0;
  private gridNodeCount = 0;
  private boundaryCondition: 'open' | 'wall' | 'floor' = 'open';
  private gravityEnabled = false;
  private gravityX = 0;
  private gravityY = 0;
  private cflNumber = 0.25;
  private ambientTemp = AMBIENT_TEMPERATURE_DEFAULT;
  private enableConduction = true;
  private enableRadiation = true;

  // --- 時間與步數 ---
  private simTime = 0;
  private totalSubsteps = 0;
  private lastDt = 0;
  private cachedMaxSignalSpeed = 10;
  private hasThermalGradient = false;

  // --- 零配置熱迴圈暫存物件 ---
  private readonly wxArr = new Float64Array(3);
  private readonly wyArr = new Float64Array(3);
  private readonly thermalScratch: ThermalStateResult = {
    temperature: AMBIENT_TEMPERATURE_DEFAULT,
    meltFraction: 0,
    vaporFraction: 0,
    phase: ParticlePhase.SOLID,
    sensibleEnergy: 0,
    gasEnergy: 0,
  };
  private readonly eosScratch: EosEvaluation = {
    pressure: 0,
    effectiveSoundSpeed: 1000,
    tensileOverloadRatio: 0,
  };
  private readonly consScratch: ConstitutiveUpdateResult = {
    sxx: 0,
    syy: 0,
    sxy: 0,
    szz: 0,
    vonMises: 0,
    deltaEpsP: 0,
    deltaDamage: 0,
    plasticHeatDeltaE: 0,
  };

  // --- 材質快取 ---
  private palette: MaterialDef[] = [];
  private moduli: Array<{
    shearModulus: number;
    bulkModulus: number;
    lameLambda: number;
    pWaveSpeed: number;
  }> = [];
  private enthalpyThresholds: MaterialEnthalpyThresholds[] = [];

  // --- 粒子 SoA 緩衝區 ---
  private count = 0;
  private posX: Float64Array = new Float64Array(0);
  private posY: Float64Array = new Float64Array(0);
  private initPosX: Float64Array = new Float64Array(0);
  private initPosY: Float64Array = new Float64Array(0);
  private velX: Float64Array = new Float64Array(0);
  private velY: Float64Array = new Float64Array(0);
  // APIC 仿射速度梯度矩陣 C = [[c00, c01], [c10, c11]] (亦等於 ∇v)
  private c00: Float64Array = new Float64Array(0);
  private c01: Float64Array = new Float64Array(0);
  private c10: Float64Array = new Float64Array(0);
  private c11: Float64Array = new Float64Array(0);
  private mass: Float64Array = new Float64Array(0);
  private volume0: Float64Array = new Float64Array(0);
  private volJ: Float64Array = new Float64Array(0);
  // 2D 平面應變偏應力張量
  private sxx: Float64Array = new Float64Array(0);
  private syy: Float64Array = new Float64Array(0);
  private sxy: Float64Array = new Float64Array(0);
  private szz: Float64Array = new Float64Array(0);
  private pressure: Float64Array = new Float64Array(0);
  private artificialVisc: Float64Array = new Float64Array(0);
  private vonMises: Float64Array = new Float64Array(0);
  private epsP: Float64Array = new Float64Array(0);
  private damage: Float32Array = new Float32Array(0);
  private specificEnergy: Float64Array = new Float64Array(0);
  private temperature: Float64Array = new Float64Array(0);
  private soundSpeed: Float64Array = new Float64Array(0);
  private meltFrac: Float32Array = new Float32Array(0);
  private vaporFrac: Float32Array = new Float32Array(0);
  private phase: Uint8Array = new Uint8Array(0);
  private materialIndices: Uint16Array = new Uint16Array(0);
  private objectIndices: Uint16Array = new Uint16Array(0);
  private contactGroupIds: Uint16Array = new Uint16Array(0);
  private pinned: Uint8Array = new Uint8Array(0);
  private strengthScale: Float32Array = new Float32Array(0);
  private activeMask: Uint8Array = new Uint8Array(0);

  // --- 背景網格（4 槽多體接觸 SoA）---
  private nodeSlotCount = new Uint8Array(0);
  private slotGroup = new Uint16Array(0);
  private slotMass = new Float64Array(0);
  private slotMomX = new Float64Array(0);
  private slotMomY = new Float64Array(0);
  private slotGradMX = new Float64Array(0);
  private slotGradMY = new Float64Array(0);
  private slotFriction = new Float64Array(0);
  private slotPinned = new Uint8Array(0);
  private slotVx = new Float64Array(0);
  private slotVy = new Float64Array(0);
  // 網格熱傳導緩衝
  private nodeTotalMass = new Float64Array(0);
  private nodeTempWeighted = new Float64Array(0);
  private nodeAlphaWeighted = new Float64Array(0);
  private nodeTemp = new Float64Array(0);
  private nodeDeltaTemp = new Float64Array(0);
  private activeNodeList = new Int32Array(0);
  private activeNodeCount = 0;

  // --- 撞擊體與靶體遙測參考基準 ---
  private objectRoles: Array<'impactor' | 'target' | 'neutral'> = [];
  private impactorInitSpeed = 0;
  private impactorInitVx = 0;
  private impactorInitVy = 0;
  private impactorInitKE = 0;
  private impactDirX = 1;
  private impactDirY = 0;
  private hasTarget = false;
  private targetMinProj = Infinity;
  private targetMaxProj = -Infinity;
  private targetInitMinX = Infinity;
  private targetInitMaxX = -Infinity;
  private targetInitMinY = Infinity;
  private targetInitMaxY = -Infinity;
  private peakDisplacementIntoTarget = 0;

  public init(payload: EngineInitPayload): EngineInfo {
    this.lastPayload = payload;
    const { scene } = payload;
    const rast = rasterizeScene(payload);

    this.domainWidth = scene.domain.width;
    this.domainHeight = scene.domain.height;
    this.cellSize = rast.cellSize;
    this.invCellSize = 1 / rast.cellSize;
    this.allocGridW = rast.allocGridWidth;
    this.allocGridH = rast.allocGridHeight;
    this.gridNodeCount = this.allocGridW * this.allocGridH;

    this.boundaryCondition = scene.boundaryCondition;
    this.gravityEnabled = scene.gravity.enabled;
    this.gravityX = scene.gravity.enabled ? scene.gravity.x : 0;
    this.gravityY = scene.gravity.enabled ? scene.gravity.y : 0;
    this.cflNumber = clamp(scene.simulation.cflNumber, 0.05, 0.45);
    this.ambientTemp = scene.simulation.ambientTemperature;
    this.enableConduction = scene.simulation.enableThermalConduction;
    this.enableRadiation = scene.simulation.enableRadiationCooling;

    this.palette = rast.materialPalette;
    this.moduli = rast.materialModuli;
    this.enthalpyThresholds = this.palette.map((m) =>
      computeEnthalpyThresholds(m, this.ambientTemp),
    );

    this.count = rast.count;
    this.posX = rast.posX;
    this.posY = rast.posY;
    this.initPosX = rast.initPosX;
    this.initPosY = rast.initPosY;
    this.velX = rast.velX;
    this.velY = rast.velY;
    this.mass = rast.mass;
    this.volume0 = rast.volume0;
    this.materialIndices = rast.materialIndices;
    this.objectIndices = rast.objectIndices;
    this.contactGroupIds = rast.contactGroupIds;
    this.pinned = rast.pinned;
    this.strengthScale = rast.strengthScale;

    this.c00 = new Float64Array(this.count);
    this.c01 = new Float64Array(this.count);
    this.c10 = new Float64Array(this.count);
    this.c11 = new Float64Array(this.count);
    this.volJ = new Float64Array(this.count);
    this.volJ.fill(1.0);
    this.sxx = new Float64Array(this.count);
    this.syy = new Float64Array(this.count);
    this.sxy = new Float64Array(this.count);
    this.szz = new Float64Array(this.count);
    this.pressure = new Float64Array(this.count);
    this.artificialVisc = new Float64Array(this.count);
    this.vonMises = new Float64Array(this.count);
    this.epsP = new Float64Array(this.count);
    this.damage = new Float32Array(this.count);
    this.specificEnergy = new Float64Array(this.count);
    this.temperature = new Float64Array(this.count);
    this.temperature.fill(this.ambientTemp);
    this.soundSpeed = new Float64Array(this.count);
    this.meltFrac = new Float32Array(this.count);
    this.vaporFrac = new Float32Array(this.count);
    this.phase = new Uint8Array(this.count);
    this.phase.fill(ParticlePhase.SOLID);
    this.activeMask = new Uint8Array(this.count);
    this.activeMask.fill(1);

    let maxSig = 10;
    for (let p = 0; p < this.count; p++) {
      const mIdx = this.materialIndices[p];
      const cs = Math.max(this.palette[mIdx].bulkSoundSpeed, this.moduli[mIdx].pWaveSpeed);
      this.soundSpeed[p] = cs;
      if (this.pinned[p] === 1) {
        this.velX[p] = 0;
        this.velY[p] = 0;
      }
      const sig = Math.sqrt(this.velX[p] * this.velX[p] + this.velY[p] * this.velY[p]) + cs;
      if (sig > maxSig) maxSig = sig;
    }
    this.cachedMaxSignalSpeed = maxSig;
    this.hasThermalGradient = false;

    // 預先配置背景網格緩衝（後續子步零配置）
    const totalSlots = this.gridNodeCount * CONTACT_SLOTS;
    this.nodeSlotCount = new Uint8Array(this.gridNodeCount);
    this.slotGroup = new Uint16Array(totalSlots);
    this.slotMass = new Float64Array(totalSlots);
    this.slotMomX = new Float64Array(totalSlots);
    this.slotMomY = new Float64Array(totalSlots);
    this.slotGradMX = new Float64Array(totalSlots);
    this.slotGradMY = new Float64Array(totalSlots);
    this.slotFriction = new Float64Array(totalSlots);
    this.slotPinned = new Uint8Array(totalSlots);
    this.slotVx = new Float64Array(totalSlots);
    this.slotVy = new Float64Array(totalSlots);

    this.nodeTotalMass = new Float64Array(this.gridNodeCount);
    this.nodeTempWeighted = new Float64Array(this.gridNodeCount);
    this.nodeAlphaWeighted = new Float64Array(this.gridNodeCount);
    this.nodeTemp = new Float64Array(this.gridNodeCount);
    this.nodeDeltaTemp = new Float64Array(this.gridNodeCount);
    this.activeNodeList = new Int32Array(this.gridNodeCount);
    this.activeNodeCount = 0;

    // 紀錄撞擊體與靶體初始遙測基準
    this.objectRoles = scene.objects.map((o) => o.role);
    this.initTelemetryBaselines();

    this.simTime = 0;
    this.totalSubsteps = 0;
    this.lastDt = rast.info.estimatedInitialDt;
    this.info = rast.info;
    this.initialized = true;

    return { ...rast.info, materialPalette: [...rast.info.materialPalette] };
  }

  private initTelemetryBaselines(): void {
    let impMass = 0;
    let impPx = 0;
    let impPy = 0;
    let impKE = 0;

    for (let p = 0; p < this.count; p++) {
      const role = this.objectRoles[this.objectIndices[p]];
      if (role === 'impactor') {
        const m = this.mass[p];
        const vx = this.velX[p];
        const vy = this.velY[p];
        impMass += m;
        impPx += m * vx;
        impPy += m * vy;
        impKE += 0.5 * m * (vx * vx + vy * vy);
      }
    }

    if (impMass > 0) {
      this.impactorInitVx = impPx / impMass;
      this.impactorInitVy = impPy / impMass;
      this.impactorInitSpeed = Math.sqrt(
        this.impactorInitVx * this.impactorInitVx + this.impactorInitVy * this.impactorInitVy,
      );
      this.impactorInitKE = impKE;
      if (this.impactorInitSpeed > 1e-9) {
        this.impactDirX = this.impactorInitVx / this.impactorInitSpeed;
        this.impactDirY = this.impactorInitVy / this.impactorInitSpeed;
      } else {
        this.impactDirX = 0;
        this.impactDirY = -1;
      }
    } else {
      this.impactorInitVx = 0;
      this.impactorInitVy = 0;
      this.impactorInitSpeed = 0;
      this.impactorInitKE = 0;
      this.impactDirX = 1;
      this.impactDirY = 0;
    }

    this.hasTarget = false;
    this.targetMinProj = Infinity;
    this.targetMaxProj = -Infinity;
    this.targetInitMinX = Infinity;
    this.targetInitMaxX = -Infinity;
    this.targetInitMinY = Infinity;
    this.targetInitMaxY = -Infinity;
    this.peakDisplacementIntoTarget = 0;

    for (let p = 0; p < this.count; p++) {
      const role = this.objectRoles[this.objectIndices[p]];
      if (role !== 'target') continue;
      this.hasTarget = true;
      const x = this.posX[p];
      const y = this.posY[p];
      if (x < this.targetInitMinX) this.targetInitMinX = x;
      if (x > this.targetInitMaxX) this.targetInitMaxX = x;
      if (y < this.targetInitMinY) this.targetInitMinY = y;
      if (y > this.targetInitMaxY) this.targetInitMaxY = y;

      const proj = x * this.impactDirX + y * this.impactDirY;
      if (proj < this.targetMinProj) this.targetMinProj = proj;
      if (proj > this.targetMaxProj) this.targetMaxProj = proj;
    }
  }

  public reset(): EngineInfo {
    if (!this.lastPayload) {
      throw new Error('引擎尚未初始化，無法 reset');
    }
    return this.init(this.lastPayload);
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getTime(): number {
    return this.simTime;
  }

  public getInfo(): EngineInfo {
    if (!this.info) {
      throw new Error('引擎尚未初始化');
    }
    return { ...this.info, materialPalette: [...this.info.materialPalette] };
  }

  /** 依據快取之全場最大訊號速度計算自適應 CFL 時間步長（O(1) 無額外迴圈） */
  private computeCflDt(maxDt?: number): number {
    let dt = (this.cflNumber * this.cellSize) / Math.max(10, this.cachedMaxSignalSpeed);
    dt = clamp(dt, 1e-11, 1e-2);
    if (maxDt !== undefined && maxDt > 0 && dt > maxDt) {
      dt = maxDt;
    }
    return dt;
  }

  public stepSubstep(maxDt?: number): number {
    if (!this.initialized) {
      throw new Error('引擎尚未初始化，請先呼叫 init()');
    }
    const dt = this.computeCflDt(maxDt);
    if (this.count === 0) {
      this.simTime += dt;
      this.lastDt = dt;
      this.totalSubsteps += 1;
      return dt;
    }

    this.clearActiveGridNodes();
    this.p2g(dt);
    this.updateGridAndContact(dt);
    if (this.enableConduction && this.hasThermalGradient) {
      this.solveGridThermalConduction(dt);
    }
    this.g2pAndConstitutive(dt);

    this.simTime += dt;
    this.lastDt = dt;
    this.totalSubsteps += 1;
    return dt;
  }

  public advanceBy(deltaTime: number, maxSubsteps = 4000): AdvanceResult {
    if (!this.initialized) {
      throw new Error('引擎尚未初始化，請先呼叫 init()');
    }
    if (!(deltaTime > 0)) {
      return { advancedTime: 0, substeps: 0, lastDt: this.lastDt, hitSubstepLimit: false };
    }

    let remaining = deltaTime;
    let substeps = 0;
    let lastStepDt = this.lastDt;

    while (remaining > 1e-15 && substeps < maxSubsteps) {
      lastStepDt = this.stepSubstep(remaining);
      remaining -= lastStepDt;
      substeps += 1;
    }

    return {
      advancedTime: deltaTime - Math.max(0, remaining),
      substeps,
      lastDt: lastStepDt,
      hitSubstepLimit: remaining > 1e-12 && substeps >= maxSubsteps,
    };
  }

  /** 僅清除上一步實際使用過的活躍網格節點（大幅加速空曠場地） */
  private clearActiveGridNodes(): void {
    const nActive = this.activeNodeCount;
    for (let i = 0; i < nActive; i++) {
      const g = this.activeNodeList[i];
      const slots = this.nodeSlotCount[g];
      const base = g * CONTACT_SLOTS;
      for (let s = 0; s < slots; s++) {
        const idx = base + s;
        this.slotGroup[idx] = 0;
        this.slotMass[idx] = 0;
        this.slotMomX[idx] = 0;
        this.slotMomY[idx] = 0;
        this.slotGradMX[idx] = 0;
        this.slotGradMY[idx] = 0;
        this.slotFriction[idx] = 0;
        this.slotPinned[idx] = 0;
        this.slotVx[idx] = 0;
        this.slotVy[idx] = 0;
      }
      this.nodeSlotCount[g] = 0;
      this.nodeTotalMass[g] = 0;
      this.nodeTempWeighted[g] = 0;
      this.nodeAlphaWeighted[g] = 0;
      this.nodeTemp[g] = 0;
      this.nodeDeltaTemp[g] = 0;
    }
    this.activeNodeCount = 0;
  }

  /** 查詢或配置某網格節點上對應接觸群組之槽位索引 */
  private getOrCreateSlot(g: number, groupId: number): number {
    const count = this.nodeSlotCount[g];
    const base = g * CONTACT_SLOTS;
    if (count === 0) {
      this.activeNodeList[this.activeNodeCount++] = g;
      this.nodeSlotCount[g] = 1;
      this.slotGroup[base] = groupId;
      return base;
    }
    for (let s = 0; s < count; s++) {
      if (this.slotGroup[base + s] === groupId) {
        return base + s;
      }
    }
    if (count < CONTACT_SLOTS) {
      const idx = base + count;
      this.nodeSlotCount[g] = count + 1;
      this.slotGroup[idx] = groupId;
      return idx;
    }
    // 極端情形超過 4 組群組同點重疊時併入最後一槽
    return base + CONTACT_SLOTS - 1;
  }

  /** 步驟 1：P2G（二次 B-spline APIC 動量 + Cauchy 應力衝量 + 質量梯度法向 + 熱場） */
  private p2g(dt: number): void {
    const dx = this.cellSize;
    const invDx = this.invCellSize;
    const invD = 4 * invDx * invDx;
    const gridW = this.allocGridW;
    const gridH = this.allocGridH;
    const doCond = this.enableConduction && this.hasThermalGradient;

    const wxArr = this.wxArr;
    const wyArr = this.wyArr;

    for (let p = 0; p < this.count; p++) {
      if (this.activeMask[p] === 0) continue;

      const xGrid = this.posX[p] * invDx + GRID_PADDING;
      const yGrid = this.posY[p] * invDx + GRID_PADDING;
      const baseX = Math.floor(xGrid - 0.5);
      const baseY = Math.floor(yGrid - 0.5);

      if (baseX < 0 || baseY < 0 || baseX + 2 >= gridW || baseY + 2 >= gridH) {
        this.activeMask[p] = 0;
        continue;
      }

      const fx = xGrid - baseX;
      const fy = yGrid - baseY;
      wxArr[0] = 0.5 * (1.5 - fx) * (1.5 - fx);
      wxArr[1] = 0.75 - (fx - 1.0) * (fx - 1.0);
      wxArr[2] = 0.5 * (fx - 0.5) * (fx - 0.5);
      wyArr[0] = 0.5 * (1.5 - fy) * (1.5 - fy);
      wyArr[1] = 0.75 - (fy - 1.0) * (fy - 1.0);
      wyArr[2] = 0.5 * (fy - 0.5) * (fy - 0.5);

      const m = this.mass[p];
      const vx = this.velX[p];
      const vy = this.velY[p];
      const pPinned = this.pinned[p];
      const groupId = this.contactGroupIds[p];
      const matIdx = this.materialIndices[p];
      const mat = this.palette[matIdx];

      const vp = this.volume0[p] * this.volJ[p];
      const pTot = this.pressure[p] + this.artificialVisc[p];
      const sigXX = this.sxx[p] - pTot;
      const sigYY = this.syy[p] - pTot;
      const sigXY = this.sxy[p];

      const stressScale = -dt * invD * vp;
      const a00 = m * this.c00[p] + stressScale * sigXX;
      const a01 = m * this.c01[p] + stressScale * sigXY;
      const a10 = m * this.c10[p] + stressScale * sigXY;
      const a11 = m * this.c11[p] + stressScale * sigYY;

      const mvx = m * vx;
      const mvy = m * vy;
      const muFric = mat.frictionCoeff;

      const tempP = doCond ? this.temperature[p] : 0;
      const alphaP = doCond
        ? mat.thermalConductivity / Math.max(1, (mat.density / Math.max(0.25, this.volJ[p])) * mat.specificHeat)
        : 0;

      for (let oy = 0; oy < 3; oy++) {
        const wy = wyArr[oy];
        const dPosY = (oy - fy) * dx;
        const rowOffset = (baseY + oy) * gridW + baseX;
        for (let ox = 0; ox < 3; ox++) {
          const w = wxArr[ox] * wy;
          if (w <= 0) continue;
          const dPosX = (ox - fx) * dx;
          const g = rowOffset + ox;
          const slotIdx = this.getOrCreateSlot(g, groupId);

          const wm = w * m;
          this.slotMass[slotIdx] += wm;
          this.slotMomX[slotIdx] += w * (mvx + a00 * dPosX + a01 * dPosY);
          this.slotMomY[slotIdx] += w * (mvy + a10 * dPosX + a11 * dPosY);
          this.slotGradMX[slotIdx] += wm * dPosX;
          this.slotGradMY[slotIdx] += wm * dPosY;
          this.slotFriction[slotIdx] += wm * muFric;
          if (pPinned === 1) this.slotPinned[slotIdx] = 1;

          if (doCond) {
            this.nodeTotalMass[g] += wm;
            this.nodeTempWeighted[g] += wm * tempP;
            this.nodeAlphaWeighted[g] += wm * alphaP;
          }
        }
      }
    }
  }

  /** 步驟 2：網格重力積分、多體滑動摩擦防沾黏接觸解算與邊界條件 */
  private updateGridAndContact(dt: number): void {
    const gxAcc = this.gravityEnabled ? this.gravityX * dt : 0;
    const gyAcc = this.gravityEnabled ? this.gravityY * dt : 0;
    const gridW = this.allocGridW;
    const bc = this.boundaryCondition;
    const maxWallX = GRID_PADDING + this.domainWidth * this.invCellSize;
    const maxWallY = GRID_PADDING + this.domainHeight * this.invCellSize;
    const nActive = this.activeNodeCount;

    for (let i = 0; i < nActive; i++) {
      const g = this.activeNodeList[i];
      const sc = this.nodeSlotCount[g];
      const base = g * CONTACT_SLOTS;

      for (let s = 0; s < sc; s++) {
        const idx = base + s;
        const m = this.slotMass[idx];
        if (m <= 1e-24) {
          this.slotVx[idx] = 0;
          this.slotVy[idx] = 0;
          continue;
        }
        if (this.slotPinned[idx] === 1) {
          this.slotVx[idx] = 0;
          this.slotVy[idx] = 0;
        } else {
          const invM = 1 / m;
          this.slotVx[idx] = this.slotMomX[idx] * invM + gxAcc;
          this.slotVy[idx] = this.slotMomY[idx] * invM + gyAcc;
        }
      }

      if (sc >= 2) {
        for (let a = 0; a < sc; a++) {
          const idxA = base + a;
          const mA = this.slotMass[idxA];
          if (mA <= 1e-24) continue;
          const pinA = this.slotPinned[idxA] === 1;

          for (let b = a + 1; b < sc; b++) {
            const idxB = base + b;
            const mB = this.slotMass[idxB];
            if (mB <= 1e-24) continue;
            const pinB = this.slotPinned[idxB] === 1;
            if (pinA && pinB) continue;

            let nx = this.slotGradMX[idxA] / mA - this.slotGradMX[idxB] / mB;
            let ny = this.slotGradMY[idxA] / mA - this.slotGradMY[idxB] / mB;
            const nLen = Math.sqrt(nx * nx + ny * ny);
            if (nLen < 1e-12) {
              const rvx0 = this.slotVx[idxA] - this.slotVx[idxB];
              const rvy0 = this.slotVy[idxA] - this.slotVy[idxB];
              const rLen = Math.sqrt(rvx0 * rvx0 + rvy0 * rvy0);
              if (rLen < 1e-12) continue;
              nx = rvx0 / rLen;
              ny = rvy0 / rLen;
            } else {
              nx /= nLen;
              ny /= nLen;
            }

            const rvx = this.slotVx[idxA] - this.slotVx[idxB];
            const rvy = this.slotVy[idxA] - this.slotVy[idxB];
            const vn = rvx * nx + rvy * ny;
            if (vn <= 0) continue;

            const invMA = pinA ? 0 : 1 / mA;
            const invMB = pinB ? 0 : 1 / mB;
            const mEff = 1 / (invMA + invMB);
            const jn = mEff * vn;

            const vtx = rvx - vn * nx;
            const vty = rvy - vn * ny;
            const vtMag = Math.sqrt(vtx * vtx + vty * vty);

            let jtx = 0;
            let jty = 0;
            if (vtMag > 1e-12) {
              const muA = this.slotFriction[idxA] / mA;
              const muB = this.slotFriction[idxB] / mB;
              const muEff = 0.5 * (muA + muB);
              const jtMag = Math.min(mEff * vtMag, muEff * jn);
              jtx = (jtMag * vtx) / vtMag;
              jty = (jtMag * vty) / vtMag;
            }

            const impX = jn * nx + jtx;
            const impY = jn * ny + jty;

            if (!pinA) {
              this.slotVx[idxA] -= impX * invMA;
              this.slotVy[idxA] -= impY * invMA;
            }
            if (!pinB) {
              this.slotVx[idxB] += impX * invMB;
              this.slotVy[idxB] += impY * invMB;
            }
          }
        }
      }

      if (bc !== 'open') {
        const ix = g % gridW;
        const iy = (g - ix) / gridW;
        for (let s = 0; s < sc; s++) {
          const idx = base + s;
          if (this.slotPinned[idx] === 1) continue;
          const m = this.slotMass[idx];
          const muWall = m > 1e-24 ? this.slotFriction[idx] / m : 0.3;

          if (iy <= GRID_PADDING && this.slotVy[idx] < 0) {
            const vnAbs = -this.slotVy[idx];
            this.slotVy[idx] = 0;
            const vx = this.slotVx[idx];
            const dvx = Math.min(Math.abs(vx), muWall * vnAbs);
            this.slotVx[idx] = vx >= 0 ? vx - dvx : vx + dvx;
          }

          if (bc === 'wall') {
            if (iy >= maxWallY && this.slotVy[idx] > 0) this.slotVy[idx] = 0;
            if (ix <= GRID_PADDING && this.slotVx[idx] < 0) this.slotVx[idx] = 0;
            if (ix >= maxWallX && this.slotVx[idx] > 0) this.slotVx[idx] = 0;
          }
        }
      }
    }
  }

  /** 步驟 2.5：守恆型背景網格熱傳導擴散（受顯式 Fourier 穩定界限保護） */
  private solveGridThermalConduction(dt: number): void {
    const nActive = this.activeNodeCount;
    const gridW = this.allocGridW;
    const invDx2 = this.invCellSize * this.invCellSize;

    for (let i = 0; i < nActive; i++) {
      const g = this.activeNodeList[i];
      const m = this.nodeTotalMass[g];
      if (m > 1e-24) {
        this.nodeTemp[g] = this.nodeTempWeighted[g] / m;
      }
    }

    for (let i = 0; i < nActive; i++) {
      const g = this.activeNodeList[i];
      const mA = this.nodeTotalMass[g];
      if (mA <= 1e-24) continue;
      const tA = this.nodeTemp[g];
      const alphaA = this.nodeAlphaWeighted[g] / mA;

      const gRight = g + 1;
      if (gRight < this.gridNodeCount && this.nodeTotalMass[gRight] > 1e-24) {
        const mB = this.nodeTotalMass[gRight];
        const alphaB = this.nodeAlphaWeighted[gRight] / mB;
        const alphaEff = alphaA < alphaB ? alphaA : alphaB;
        const fo = Math.min(0.18, alphaEff * dt * invDx2);
        const dT = this.nodeTemp[gRight] - tA;
        const mHarm = (2 * mA * mB) / (mA + mB);
        const flux = fo * dT * mHarm * 0.5;
        this.nodeDeltaTemp[g] += flux / mA;
        this.nodeDeltaTemp[gRight] -= flux / mB;
      }

      const gUp = g + gridW;
      if (gUp < this.gridNodeCount && this.nodeTotalMass[gUp] > 1e-24) {
        const mB = this.nodeTotalMass[gUp];
        const alphaB = this.nodeAlphaWeighted[gUp] / mB;
        const alphaEff = alphaA < alphaB ? alphaA : alphaB;
        const fo = Math.min(0.18, alphaEff * dt * invDx2);
        const dT = this.nodeTemp[gUp] - tA;
        const mHarm = (2 * mA * mB) / (mA + mB);
        const flux = fo * dT * mHarm * 0.5;
        this.nodeDeltaTemp[g] += flux / mA;
        this.nodeDeltaTemp[gUp] -= flux / mB;
      }
    }
  }

  /** 步驟 3：G2P、位置平流、EOS、Johnson–Cook 彈塑性損傷與焓法熱相變（零堆疊配置） */
  private g2pAndConstitutive(dt: number): void {
    const dx = this.cellSize;
    const invDx = this.invCellSize;
    const invD = 4 * invDx * invDx;
    const gridW = this.allocGridW;
    const width = this.domainWidth;
    const height = this.domainHeight;
    const bc = this.boundaryCondition;
    const doCond = this.enableConduction && this.hasThermalGradient;
    const doRad = this.enableRadiation;
    const ambTemp = this.ambientTemp;

    const wxArr = this.wxArr;
    const wyArr = this.wyArr;
    const thOut = this.thermalScratch;
    const eosOut = this.eosScratch;
    const consOut = this.consScratch;

    let maxSignalSpeed = 10;
    let nextThermalGradient = this.hasThermalGradient;

    for (let p = 0; p < this.count; p++) {
      if (this.activeMask[p] === 0) continue;

      const xGrid = this.posX[p] * invDx + GRID_PADDING;
      const yGrid = this.posY[p] * invDx + GRID_PADDING;
      const baseX = Math.floor(xGrid - 0.5);
      const baseY = Math.floor(yGrid - 0.5);

      const fx = xGrid - baseX;
      const fy = yGrid - baseY;
      wxArr[0] = 0.5 * (1.5 - fx) * (1.5 - fx);
      wxArr[1] = 0.75 - (fx - 1.0) * (fx - 1.0);
      wxArr[2] = 0.5 * (fx - 0.5) * (fx - 0.5);
      wyArr[0] = 0.5 * (1.5 - fy) * (1.5 - fy);
      wyArr[1] = 0.75 - (fy - 1.0) * (fy - 1.0);
      wyArr[2] = 0.5 * (fy - 0.5) * (fy - 0.5);

      const groupId = this.contactGroupIds[p];
      let newVx = 0;
      let newVy = 0;
      let b00 = 0;
      let b01 = 0;
      let b10 = 0;
      let b11 = 0;
      let condDeltaT = 0;

      for (let oy = 0; oy < 3; oy++) {
        const wy = wyArr[oy];
        const dPosY = (oy - fy) * dx;
        const rowOffset = (baseY + oy) * gridW + baseX;
        for (let ox = 0; ox < 3; ox++) {
          const w = wxArr[ox] * wy;
          if (w <= 0) continue;
          const dPosX = (ox - fx) * dx;
          const g = rowOffset + ox;

          const sc = this.nodeSlotCount[g];
          const base = g * CONTACT_SLOTS;
          let slotIdx = base;
          if (sc > 1) {
            for (let s = 0; s < sc; s++) {
              if (this.slotGroup[base + s] === groupId) {
                slotIdx = base + s;
                break;
              }
            }
          }

          const gvx = this.slotVx[slotIdx];
          const gvy = this.slotVy[slotIdx];
          newVx += w * gvx;
          newVy += w * gvy;
          b00 += w * gvx * dPosX;
          b01 += w * gvx * dPosY;
          b10 += w * gvy * dPosX;
          b11 += w * gvy * dPosY;

          if (doCond) {
            condDeltaT += w * this.nodeDeltaTemp[g];
          }
        }
      }

      if (this.pinned[p] === 1) {
        this.velX[p] = 0;
        this.velY[p] = 0;
        this.c00[p] = 0;
        this.c01[p] = 0;
        this.c10[p] = 0;
        this.c11[p] = 0;
        const csPin = this.soundSpeed[p];
        if (csPin > maxSignalSpeed) maxSignalSpeed = csPin;
        continue;
      }

      if (!Number.isFinite(newVx) || !Number.isFinite(newVy)) {
        newVx = 0;
        newVy = 0;
      }

      this.velX[p] = newVx;
      this.velY[p] = newVy;

      const l00 = b00 * invD;
      const l01 = b01 * invD;
      const l10 = b10 * invD;
      const l11 = b11 * invD;
      this.c00[p] = l00;
      this.c01[p] = l01;
      this.c10[p] = l10;
      this.c11[p] = l11;

      let nx = this.posX[p] + dt * newVx;
      let ny = this.posY[p] + dt * newVy;

      if (bc === 'open') {
        if (nx < 0 || nx > width || ny < 0 || ny > height) {
          this.posX[p] = nx;
          this.posY[p] = ny;
          this.activeMask[p] = 0;
          continue;
        }
      } else if (bc === 'floor') {
        if (ny < 0.001 * dx) {
          ny = 0.001 * dx;
          if (this.velY[p] < 0) this.velY[p] = 0;
        }
        if (nx < 0 || nx > width || ny > height) {
          this.posX[p] = nx;
          this.posY[p] = ny;
          this.activeMask[p] = 0;
          continue;
        }
      } else {
        const eps = 0.001 * dx;
        if (nx < eps) {
          nx = eps;
          if (this.velX[p] < 0) this.velX[p] = 0;
        } else if (nx > width - eps) {
          nx = width - eps;
          if (this.velX[p] > 0) this.velX[p] = 0;
        }
        if (ny < eps) {
          ny = eps;
          if (this.velY[p] < 0) this.velY[p] = 0;
        } else if (ny > height - eps) {
          ny = height - eps;
          if (this.velY[p] > 0) this.velY[p] = 0;
        }
      }

      this.posX[p] = nx;
      this.posY[p] = ny;

      const divV = l00 + l11;
      const matIdx = this.materialIndices[p];
      const mat = this.palette[matIdx];
      const mod = this.moduli[matIdx];
      const thresholds = this.enthalpyThresholds[matIdx];

      const maxJ = this.vaporFrac[p] > 0.25 ? 50.0 : 4.0;
      const dtDiv = dt * divV;
      const clampedDtDiv = dtDiv < -0.35 ? -0.35 : dtDiv > 0.35 ? 0.35 : dtDiv;
      const newJ = clamp(this.volJ[p] * Math.exp(clampedDtDiv), 0.28, maxJ);
      this.volJ[p] = newJ;
      const rho = mat.density / newJ;

      let e = this.specificEnergy[p];
      if (doCond && condDeltaT !== 0) {
        e += mat.specificHeat * condDeltaT;
      }
      if (doRad && this.temperature[p] > ambTemp + 1) {
        const radDrop = computeRadiationCoolingDeltaE(this.temperature[p], ambTemp, rho, dx, dt);
        e = e > radDrop ? e - radDrop : 0;
      }

      // 以局部速度與聲速計算與 dt 無關之物理壓縮率上限，避免邊緣節點產生 1/dt 步長塌縮回饋
      const spdLocal = Math.sqrt(this.velX[p] * this.velX[p] + this.velY[p] * this.velY[p]);
      const maxPhysicalDiv = 2.5 * (spdLocal + this.soundSpeed[p]) * invDx;
      const safeDivV = divV < -maxPhysicalDiv ? -maxPhysicalDiv : divV;
      const qVisc = computeArtificialViscosity(safeDivV, rho, this.soundSpeed[p], dx);
      this.artificialVisc[p] = qVisc;
      if (qVisc > 0 && safeDivV < 0) {
        const shockHeat = (qVisc * -safeDivV * dt) / rho;
        if (Number.isFinite(shockHeat) && shockHeat > 0) {
          e += shockHeat;
        }
      }

      const curDamage = this.damage[p];
      evaluateThermalStateInto(e, mat, thresholds, ambTemp, curDamage, thOut);

      evaluateEosInto(
        newJ,
        mat,
        mod.bulkModulus,
        thOut.sensibleEnergy,
        thOut.gasEnergy,
        thOut.meltFraction,
        thOut.vaporFraction,
        curDamage,
        this.strengthScale[p],
        eosOut,
      );
      this.pressure[p] = eosOut.pressure;

      updateConstitutiveInto(
        this.sxx[p],
        this.syy[p],
        this.sxy[p],
        this.szz[p],
        l00,
        l01,
        l10,
        l11,
        dt,
        rho,
        mat,
        mod.shearModulus,
        this.epsP[p],
        curDamage,
        thOut.temperature,
        ambTemp,
        thOut.meltFraction,
        thOut.vaporFraction,
        eosOut.tensileOverloadRatio,
        this.strengthScale[p],
        eosOut.pressure,
        consOut,
      );

      this.sxx[p] = consOut.sxx;
      this.syy[p] = consOut.syy;
      this.sxy[p] = consOut.sxy;
      this.szz[p] = consOut.szz;
      this.vonMises[p] = consOut.vonMises;
      this.epsP[p] += consOut.deltaEpsP;
      const newDamage = clamp(curDamage + consOut.deltaDamage, 0, 1);
      this.damage[p] = newDamage;

      if (consOut.plasticHeatDeltaE > 0 && Number.isFinite(consOut.plasticHeatDeltaE)) {
        e += consOut.plasticHeatDeltaE;
      }

      const minE = -mat.specificHeat * (ambTemp - 1);
      if (!Number.isFinite(e) || e < minE) e = minE;
      this.specificEnergy[p] = e;
      if (e > 10) nextThermalGradient = true;

      evaluateThermalStateInto(e, mat, thresholds, ambTemp, newDamage, thOut);
      this.temperature[p] = thOut.temperature;
      this.meltFrac[p] = thOut.meltFraction;
      this.vaporFrac[p] = thOut.vaporFraction;
      this.phase[p] = thOut.phase;

      const shearEff = mod.shearModulus * (1 - newDamage) * (1 - thOut.meltFraction);
      const pWaveBoost = Math.sqrt(
        Math.max(1, eosOut.effectiveSoundSpeed * eosOut.effectiveSoundSpeed + (4 / 3) * (shearEff / rho)),
      );
      const finalCs = pWaveBoost > 10 ? pWaveBoost : 10;
      this.soundSpeed[p] = finalCs;

      const viscWave =
        qVisc > 0 ? Math.min(spdLocal + finalCs, Math.sqrt(qVisc / rho)) : 0;
      const sig = spdLocal + finalCs + viscWave;
      if (sig > maxSignalSpeed) maxSignalSpeed = sig;
    }

    this.cachedMaxSignalSpeed = maxSignalSpeed;
    this.hasThermalGradient = nextThermalGradient;
  }

  public getTelemetry(): TelemetrySnapshot {
    let totalKE = 0;
    let totalThermal = 0;
    let totalElastic = 0;
    let momX = 0;
    let momY = 0;
    let maxTemp = this.ambientTemp;
    let maxSpeed = 0;
    let maxPressure = 0;
    let maxVM = 0;

    let meltedCount = 0;
    let vaporizedCount = 0;
    let damagedCount = 0;

    let impMass = 0;
    let impPx = 0;
    let impPy = 0;
    let impKE = 0;
    let impTotalCount = 0;
    let impVaporCount = 0;
    let impProjSum = 0;

    let detachedTargetCount = 0;
    const detachDistSq = (2 * this.cellSize) * (2 * this.cellSize);

    for (let p = 0; p < this.count; p++) {
      const ph = this.phase[p];
      if (ph === ParticlePhase.MELTING || ph === ParticlePhase.LIQUID) meltedCount++;
      if (ph === ParticlePhase.VAPOR) vaporizedCount++;
      if (this.damage[p] >= 0.85) damagedCount++;

      const role = this.objectRoles[this.objectIndices[p]];
      if (role === 'impactor') {
        impTotalCount++;
        if (ph === ParticlePhase.VAPOR) impVaporCount++;
      }

      if (this.activeMask[p] === 0) continue;

      const m = this.mass[p];
      const vx = this.velX[p];
      const vy = this.velY[p];
      const v2 = vx * vx + vy * vy;
      const spd = Math.sqrt(v2);

      totalKE += 0.5 * m * v2;
      totalThermal += m * Math.max(0, this.specificEnergy[p]);
      momX += m * vx;
      momY += m * vy;

      const matIdx = this.materialIndices[p];
      const mod = this.moduli[matIdx];
      if (ph === ParticlePhase.SOLID || ph === ParticlePhase.DAMAGED) {
        const lnJ = Math.log(Math.max(0.25, this.volJ[p]));
        const volEnergy = 0.5 * mod.bulkModulus * lnJ * lnJ;
        const devNormSq =
          this.sxx[p] * this.sxx[p] +
          this.syy[p] * this.syy[p] +
          this.szz[p] * this.szz[p] +
          2 * this.sxy[p] * this.sxy[p];
        const devEnergy = mod.shearModulus > 0 ? devNormSq / (4 * mod.shearModulus) : 0;
        totalElastic += this.volume0[p] * (volEnergy + devEnergy);
      }

      if (this.temperature[p] > maxTemp) maxTemp = this.temperature[p];
      if (spd > maxSpeed) maxSpeed = spd;
      if (this.pressure[p] > maxPressure) maxPressure = this.pressure[p];
      if (this.vonMises[p] > maxVM) maxVM = this.vonMises[p];

      if (role === 'impactor') {
        impMass += m;
        impPx += m * vx;
        impPy += m * vy;
        impKE += 0.5 * m * v2;
        const proj = this.posX[p] * this.impactDirX + this.posY[p] * this.impactDirY;
        impProjSum += m * proj;
        if (this.hasTarget) {
          const depth = proj - this.targetMinProj;
          if (depth > this.peakDisplacementIntoTarget) {
            this.peakDisplacementIntoTarget = depth;
          }
        }
      } else if (role === 'target' && this.damage[p] >= 0.85) {
        const dx0 = this.posX[p] - this.initPosX[p];
        const dy0 = this.posY[p] - this.initPosY[p];
        const outsideInitBox =
          this.posX[p] < this.targetInitMinX - this.cellSize ||
          this.posX[p] > this.targetInitMaxX + this.cellSize ||
          this.posY[p] < this.targetInitMinY - this.cellSize ||
          this.posY[p] > this.targetInitMaxY + this.cellSize;
        if (dx0 * dx0 + dy0 * dy0 > detachDistSq || outsideInitBox) {
          detachedTargetCount++;
        }
      }
    }

    const invN = this.count > 0 ? 1 / this.count : 0;
    const impCurVx = impMass > 0 ? impPx / impMass : 0;
    const impCurVy = impMass > 0 ? impPy / impMass : 0;
    const impCurSpeed = Math.hypot(impCurVx, impCurVy);
    const impMeanProj = impMass > 0 ? impProjSum / impMass : 0;

    const energyTransferRatio =
      this.impactorInitKE > 1e-12
        ? clamp((this.impactorInitKE - impKE) / this.impactorInitKE, 0, 1)
        : 0;

    let deflectionAngleDeg = 0;
    if (this.impactorInitSpeed > 1e-6 && impCurSpeed > 1e-6) {
      const cosAng = clamp(
        (impCurVx * this.impactDirX + impCurVy * this.impactDirY) / impCurSpeed,
        -1,
        1,
      );
      deflectionAngleDeg = (Math.acos(cosAng) * 180) / Math.PI;
    }

    const impVaporFrac = impTotalCount > 0 ? impVaporCount / impTotalCount : 0;
    const forwardSpeed = impCurVx * this.impactDirX + impCurVy * this.impactDirY;

    let impactState: ImpactKinematicState = 'interacting';
    if (impVaporFrac >= 0.12 && vaporizedCount * invN > 0.01) {
      impactState = 'vaporized';
    } else if (
      this.peakDisplacementIntoTarget <= 0 &&
      energyTransferRatio < 0.02 &&
      deflectionAngleDeg < 2
    ) {
      impactState = 'approaching';
    } else if (this.hasTarget && impMass > 0 && impMeanProj > this.targetMaxProj) {
      impactState = 'passed_through';
    } else if (
      (this.impactorInitSpeed > 1e-6 && forwardSpeed < -0.05 * this.impactorInitSpeed) ||
      deflectionAngleDeg > 25
    ) {
      impactState = 'rebounded';
    } else if (this.impactorInitSpeed > 1e-6 && impCurSpeed < 0.1 * this.impactorInitSpeed) {
      impactState = 'arrested';
    }

    return {
      time: this.simTime,
      totalKineticEnergy: totalKE,
      totalThermalEnergy: totalThermal,
      totalElasticEnergy: totalElastic,
      totalMomentumX: momX,
      totalMomentumY: momY,
      maxTemperature: maxTemp,
      maxSpeed,
      maxPressure,
      maxVonMisesStress: maxVM,
      meltedFraction: meltedCount * invN,
      vaporizedFraction: vaporizedCount * invN,
      damagedFraction: damagedCount * invN,
      impactorInitialSpeed: this.impactorInitSpeed,
      impactorCurrentSpeed: impCurSpeed,
      impactorInitialKE: this.impactorInitKE,
      impactorCurrentKE: impKE,
      energyTransferRatio,
      maxDisplacementIntoTarget: this.peakDisplacementIntoTarget,
      detachedTargetParticleCount: detachedTargetCount,
      deflectionAngleDeg,
      impactState,
    };
  }

  public getFrameSnapshot(frameIndex = 0): FrameData {
    const n = this.count;
    const positions = new Float32Array(n * 2);
    const velocities = new Float32Array(n * 2);
    const temperatures = new Float32Array(n);
    const vonMisesStress = new Float32Array(n);
    const pressures = new Float32Array(n);
    const damages = new Float32Array(n);
    const phases = new Uint8Array(n);
    const materialIndices = new Uint16Array(n);
    const objectIndices = new Uint16Array(n);
    const activeMask = new Uint8Array(n);

    for (let p = 0; p < n; p++) {
      const i2 = p * 2;
      positions[i2] = this.posX[p];
      positions[i2 + 1] = this.posY[p];
      velocities[i2] = this.velX[p];
      velocities[i2 + 1] = this.velY[p];
      temperatures[p] = this.temperature[p];
      vonMisesStress[p] = this.vonMises[p];
      pressures[p] = this.pressure[p];
      damages[p] = this.damage[p];
      phases[p] = this.phase[p];
      materialIndices[p] = this.materialIndices[p];
      objectIndices[p] = this.objectIndices[p];
      activeMask[p] = this.activeMask[p];
    }

    return {
      frameIndex,
      time: this.simTime,
      substepsExecuted: this.totalSubsteps,
      lastDt: this.lastDt,
      particleCount: n,
      positions,
      velocities,
      temperatures,
      vonMisesStress,
      pressures,
      damages,
      phases,
      materialIndices,
      objectIndices,
      activeMask,
      telemetry: this.getTelemetry(),
    };
  }
}
