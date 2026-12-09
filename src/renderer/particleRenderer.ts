import { ParticlePhase, type FrameData, type MaterialDef, type VisualizationMode } from '../shared';
import { computeParticleColors } from './colorMaps';

export interface CameraTransform {
  /** 世界中心對應之畫布座標（CSS px）與縮放比（px / meter） */
  offsetX: number;
  offsetY: number;
  scale: number; // CSS px per meter
}

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec4 a_color;
in float a_size;
uniform vec2 u_resolution;
uniform vec2 u_offset;
uniform float u_scale;
uniform float u_dpr;
out vec4 v_color;

void main() {
  // 世界座標 (Y-up) 轉畫布 CSS px (Y-down) 再轉 WebGL NDC
  float sx = (u_offset.x + a_pos.x * u_scale) * u_dpr;
  float sy = (u_offset.y - a_pos.y * u_scale) * u_dpr;
  float nx = (sx / u_resolution.x) * 2.0 - 1.0;
  float ny = 1.0 - (sy / u_resolution.y) * 2.0;
  gl_Position = vec4(nx, ny, 0.0, 1.0);
  gl_PointSize = a_size * u_dpr;
  v_color = a_color;
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 outColor;

void main() {
  if (v_color.a <= 0.01) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float edge = 1.0 - smoothstep(0.62, 1.0, r2);
  outColor = vec4(v_color.rgb, v_color.a * edge);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * 高幀率 2D 連續介質粒子渲染器（WebGL2 點精靈，自動無縫降級至 Canvas2D）
 */
export class ParticleRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;

  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private posBuf: WebGLBuffer | null = null;
  private colBuf: WebGLBuffer | null = null;
  private sizeBuf: WebGLBuffer | null = null;

  private uResolution: WebGLUniformLocation | null = null;
  private uOffset: WebGLUniformLocation | null = null;
  private uScale: WebGLUniformLocation | null = null;
  private uDpr: WebGLUniformLocation | null = null;

  private colorScratch = new Float32Array(0);
  private sizeScratch = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
    if (gl && this.initWebGL2(gl)) {
      this.gl = gl;
    } else {
      this.ctx2d = canvas.getContext('2d');
    }
  }

  public isWebGL2(): boolean {
    return this.gl !== null;
  }

  private initWebGL2(gl: WebGL2RenderingContext): boolean {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return false;

    const prog = gl.createProgram();
    if (!prog) return false;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return false;
    }

    this.program = prog;
    this.uResolution = gl.getUniformLocation(prog, 'u_resolution');
    this.uOffset = gl.getUniformLocation(prog, 'u_offset');
    this.uScale = gl.getUniformLocation(prog, 'u_scale');
    this.uDpr = gl.getUniformLocation(prog, 'u_dpr');

    const vao = gl.createVertexArray();
    const posBuf = gl.createBuffer();
    const colBuf = gl.createBuffer();
    const sizeBuf = gl.createBuffer();
    if (!vao || !posBuf || !colBuf || !sizeBuf) return false;

    this.vao = vao;
    this.posBuf = posBuf;
    this.colBuf = colBuf;
    this.sizeBuf = sizeBuf;

    gl.bindVertexArray(vao);

    const locPos = gl.getAttribLocation(prog, 'a_pos');
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

    const locCol = gl.getAttribLocation(prog, 'a_color');
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.enableVertexAttribArray(locCol);
    gl.vertexAttribPointer(locCol, 4, gl.FLOAT, false, 0, 0);

    const locSize = gl.getAttribLocation(prog, 'a_size');
    gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuf);
    gl.enableVertexAttribArray(locSize);
    gl.vertexAttribPointer(locSize, 1, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  public clear(): void {
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    } else if (this.ctx2d) {
      this.ctx2d.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  public render(
    frame: FrameData | null,
    palette: readonly MaterialDef[],
    cellSize: number,
    particlesPerCell: number,
    mode: VisualizationMode,
    camera: CameraTransform,
    dpr: number,
    ambientTemp: number,
    scaleHints: { maxStress: number; maxSpeed: number; maxTemp: number },
  ): void {
    if (!frame || frame.particleCount === 0) {
      this.clear();
      return;
    }

    const n = frame.particleCount;
    if (this.colorScratch.length < n * 4) {
      this.colorScratch = new Float32Array(n * 4);
      this.sizeScratch = new Float32Array(n);
    }

    computeParticleColors(
      mode,
      n,
      palette,
      frame.materialIndices,
      frame.temperatures,
      frame.vonMisesStress,
      frame.velocities,
      frame.damages,
      frame.phases,
      frame.activeMask,
      scaleHints.maxStress,
      scaleHints.maxSpeed,
      scaleHints.maxTemp,
      ambientTemp,
      this.colorScratch,
    );

    const sub = Math.max(1, Math.round(Math.sqrt(particlesPerCell)));
    const baseDiameterPx = Math.max(2.0, Math.min(24, (cellSize / sub) * camera.scale * 1.38));

    for (let i = 0; i < n; i++) {
      if (frame.activeMask[i] === 0) {
        this.sizeScratch[i] = 0;
      } else if (frame.phases[i] === ParticlePhase.VAPOR) {
        // 汽化高溫雲團略為膨脹柔化
        this.sizeScratch[i] = Math.min(34, baseDiameterPx * 1.9);
      } else {
        this.sizeScratch[i] = baseDiameterPx;
      }
    }

    if (this.gl && this.program && this.vao && this.posBuf && this.colBuf && this.sizeBuf) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(this.program);
      gl.uniform2f(this.uResolution, this.canvas.width, this.canvas.height);
      gl.uniform2f(this.uOffset, camera.offsetX, camera.offsetY);
      gl.uniform1f(this.uScale, camera.scale);
      gl.uniform1f(this.uDpr, dpr);

      gl.bindVertexArray(this.vao);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, frame.positions, gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.colBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.colorScratch.subarray(0, n * 4), gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.sizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.sizeScratch.subarray(0, n), gl.DYNAMIC_DRAW);

      gl.drawArrays(gl.POINTS, 0, n);
      gl.bindVertexArray(null);
      return;
    }

    // Canvas2D 自動備援渲染
    if (this.ctx2d) {
      const ctx = this.ctx2d;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width / dpr, this.canvas.height / dpr);

      for (let i = 0; i < n; i++) {
        if (frame.activeMask[i] === 0) continue;
        const o4 = i * 4;
        const a = this.colorScratch[o4 + 3];
        if (a <= 0.01) continue;
        const sx = camera.offsetX + frame.positions[i * 2] * camera.scale;
        const sy = camera.offsetY - frame.positions[i * 2 + 1] * camera.scale;
        const r = this.sizeScratch[i] * 0.5;
        ctx.fillStyle = `rgba(${Math.round(this.colorScratch[o4] * 255)},${Math.round(
          this.colorScratch[o4 + 1] * 255,
        )},${Math.round(this.colorScratch[o4 + 2] * 255)},${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  public dispose(): void {
    if (this.gl) {
      if (this.posBuf) this.gl.deleteBuffer(this.posBuf);
      if (this.colBuf) this.gl.deleteBuffer(this.colBuf);
      if (this.sizeBuf) this.gl.deleteBuffer(this.sizeBuf);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl = null;
    }
  }
}
