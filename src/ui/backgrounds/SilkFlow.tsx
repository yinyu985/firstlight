import { createFrameGate } from "./frameBudget";
import { useEffect, useLayoutEffect, useRef, type ReactElement } from "react";
import { saveSilkPoster } from "../silkPoster";
import { SILK_DEFAULT_COLORS } from "../../shared/dynamicEffects";
import { boundedCanvasSize } from "./canvasSizing";

// Adapted from React Bits Silk by David Haz.
// See THIRD_PARTY_NOTICES.md for the applicable license and restriction.

export interface SilkFlowParameters {
  scale?: number;
  noiseIntensity?: number;
  rotation?: number;
}

export interface SilkFlowSettings {
  scale: number;
  noiseIntensity: number;
  rotation: number;
  speed: number;
}

export interface SilkFlowProps {
  className?: string;
  from?: string;
  to?: string;
  speed?: number;
  parameters?: SilkFlowParameters;
  rememberPoster?: boolean;
}

interface SilkFlowRuntime extends SilkFlowSettings {
  from: [number, number, number];
  to: [number, number, number];
}

interface Renderer {
  buffer: WebGLBuffer;
  gl: WebGLRenderingContext;
  position: number;
  program: WebGLProgram;
  uniforms: {
    from: WebGLUniformLocation | null;
    to: WebGLUniformLocation | null;
    noiseIntensity: WebGLUniformLocation | null;
    rotation: WebGLUniformLocation | null;
    scale: WebGLUniformLocation | null;
    aspect: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };
}

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 vUv;

void main() {
  vUv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;
uniform float uTime;
uniform vec3 uFrom;
uniform vec3 uTo;
uniform vec2 uAspect;
uniform float uScale;
uniform float uRotation;
uniform float uNoiseIntensity;

float grain(vec2 pixel) {
  vec3 p = fract(pixel.xyx * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z) - 0.5;
}

vec2 rotateUvs(vec2 uv, float angle) {
  float cosine = cos(angle);
  float sine = sin(angle);
  mat2 rotation = mat2(cosine, -sine, sine, cosine);
  return rotation * uv;
}

void main() {
  // Work in cloth coordinates: x follows the weave, y crosses the folds.
  vec2 p = rotateUvs((vUv - 0.5) * uAspect, uRotation - 0.66) * uScale;
  float sweep = p.y + 0.30 * sin(1.75 * p.x + 2.1 * p.y + 0.43 * uTime)
                    + 0.12 * sin(3.4 * p.x - 2.25 * p.y - 0.31 * uTime);
  float fold = 10.5 * sweep + 1.6 * sin(3.7 * sweep + p.x - 0.48 * uTime);
  float tension = 0.5 + 0.5 * cos(2.8 * p.x - 2.1 * sweep + 0.58 * uTime);
  fold += (0.12 + 0.32 * tension) * sin(1.83 * fold + 1.4 * p.x - 0.83 * uTime);

  // Broad shaded valleys, with a narrower highlight on the facing slope.
  float face = 0.5 + 0.5 * sin(fold);
  float sheen = pow(0.5 + 0.5 * sin(fold + 0.78), 9.0) * (0.42 + 0.58 * tension);
  float drape = 0.78 + 0.22 * cos(2.0 * sweep - p.x + 0.25 * uTime);
  // Both dyes travel with the fabric. Blend their light before applying the
  // fold shading so either color can appear in both highlights and shadows.
  float dyePhase = 1.35 * p.x + 2.35 * sweep - 0.34 * uTime + 0.4 * sin(fold + 0.35);
  float blend = smoothstep(-0.78, 0.78, sin(dyePhase));
  vec3 dye = sqrt(mix(uFrom * uFrom, uTo * uTo, blend));
  vec3 color = dye * ((0.16 + 0.62 * face) * drape + 0.46 * sheen);
  color += uNoiseIntensity * grain(gl_FragCoord.xy) * 0.025;
  gl_FragColor = vec4(color, 1.0);
}
`;

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function numericValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function resolveSilkFlowSettings(speed = 9, parameters: SilkFlowParameters = {}): SilkFlowSettings {
  return {
    speed: clampValue(numericValue(speed, 9), 0, 20),
    scale: clampValue(numericValue(parameters.scale, 2), 0.1, 5),
    noiseIntensity: clampValue(numericValue(parameters.noiseIntensity, 1.2), 0, 5),
    rotation: clampValue(numericValue(parameters.rotation, 0), 0, 6.28)
  };
}

export function silkFlowColor(hex: string, fallback: string = SILK_DEFAULT_COLORS.from): [number, number, number] {
  const valid = /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
  const resolved = /^#[0-9a-f]{6}$/i.test(valid) ? valid : SILK_DEFAULT_COLORS.from;
  return [Number.parseInt(resolved.slice(1, 3), 16) / 255, Number.parseInt(resolved.slice(3, 5), 16) / 255, Number.parseInt(resolved.slice(5, 7), 16) / 255];
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.error("[SilkFlow] shader compilation failed:", gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function createRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    stencil: false
  });
  if (!gl) return null;
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("[SilkFlow] shader link failed:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  const position = gl.getAttribLocation(program, "a_position");
  const buffer = gl.createBuffer();
  if (position < 0 || !buffer) {
    if (buffer) gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.clearColor(0, 0, 0, 1);
  return {
    buffer,
    gl,
    position,
    program,
    uniforms: {
      from: gl.getUniformLocation(program, "uFrom"),
      to: gl.getUniformLocation(program, "uTo"),
      noiseIntensity: gl.getUniformLocation(program, "uNoiseIntensity"),
      rotation: gl.getUniformLocation(program, "uRotation"),
      scale: gl.getUniformLocation(program, "uScale"),
      aspect: gl.getUniformLocation(program, "uAspect"),
      time: gl.getUniformLocation(program, "uTime")
    }
  };
}

function destroyRenderer(renderer: Renderer | null): void {
  if (!renderer) return;
  renderer.gl.deleteBuffer(renderer.buffer);
  renderer.gl.deleteProgram(renderer.program);
}

export function SilkFlow({
  className = "dynamic-background",
  from = SILK_DEFAULT_COLORS.from,
  to = SILK_DEFAULT_COLORS.to,
  speed = 9,
  parameters,
  rememberPoster
}: SilkFlowProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const resolved = resolveSilkFlowSettings(speed, parameters);
  const signature = `satin2:${JSON.stringify([from, to, resolved.scale, resolved.noiseIntensity, resolved.rotation])}`;
  const poster = useRef({ signature, pending: true });
  const runtime = { ...resolved, from: silkFlowColor(from), to: silkFlowColor(to, SILK_DEFAULT_COLORS.to) };
  const runtimeRef = useRef<SilkFlowRuntime>(runtime);
  runtimeRef.current = runtime;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.style.visibility = "hidden";
    poster.current.pending = true;
    let renderer = createRenderer(canvas);
    let animationFrame: number | null = null;
    let elapsed = 0;
    let lastFrame: number | null = null;
    let disposed = false;
    const canDraw = createFrameGate();

    const resize = () => {
      if (disposed || !renderer) return;
      const bounds = canvas.getBoundingClientRect();
      const cssWidth = Math.max(1, bounds.width || canvas.clientWidth || window.innerWidth);
      const cssHeight = Math.max(1, bounds.height || canvas.clientHeight || window.innerHeight);
      const bounded = boundedCanvasSize(cssWidth, cssHeight);
      if (canvas.width !== bounded.width || canvas.height !== bounded.height) {
        canvas.width = bounded.width;
        canvas.height = bounded.height;
      }
      renderer.gl.viewport(0, 0, bounded.width, bounded.height);
      invalidateRef.current?.();
    };

    const schedule = () => {
      if (!disposed && renderer && animationFrame === null && document.visibilityState !== "hidden") {
        animationFrame = window.requestAnimationFrame(draw);
      }
    };

    const draw = (timestamp: number) => {
      animationFrame = null;
      if (disposed || !renderer || document.visibilityState === "hidden") return;
      if (!canDraw(timestamp)) {
        schedule();
        return;
      }
      const delta = lastFrame === null ? 0 : Math.min((timestamp - lastFrame) / 1000, 0.05);
      const settings = runtimeRef.current;
      lastFrame = settings.speed === 0 ? null : timestamp;
      elapsed += delta * 0.1 * settings.speed;
      const { gl, position, program, uniforms } = renderer;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(uniforms.time, elapsed);
      gl.uniform3f(uniforms.from, ...settings.from);
      gl.uniform3f(uniforms.to, ...settings.to);
      const aspect = Math.sqrt(canvas.width / canvas.height);
      gl.uniform2f(uniforms.aspect, aspect, 1 / aspect);
      gl.uniform1f(uniforms.scale, settings.scale);
      gl.uniform1f(uniforms.rotation, settings.rotation);
      gl.uniform1f(uniforms.noiseIntensity, settings.noiseIntensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (canvas.style.visibility === "hidden") canvas.style.visibility = "visible";
      if (poster.current.pending && rememberPoster !== undefined) {
        poster.current.pending = false;
        saveSilkPoster(canvas, poster.current.signature, rememberPoster);
      }
      if (settings.speed !== 0) schedule();
    };

    const handleVisibility = () => {
      lastFrame = null;
      if (document.visibilityState === "hidden" && animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame);
        animationFrame = null;
      } else schedule();
    };
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      canvas.style.visibility = "hidden";
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      animationFrame = null;
      destroyRenderer(renderer);
      renderer = null;
    };
    const handleContextRestored = () => {
      if (disposed) return;
      renderer = createRenderer(canvas);
      lastFrame = null;
      resize();
      schedule();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    document.addEventListener("visibilitychange", handleVisibility);
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
    resize();
    invalidateRef.current = schedule;
    draw(performance.now());
    return () => {
      disposed = true;
      invalidateRef.current = null;
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      destroyRenderer(renderer);
      renderer = null;
    };
  }, [rememberPoster]);

  useEffect(() => {
    invalidateRef.current?.();
  }, [from, to, speed, parameters]);

  useEffect(() => {
    if (rememberPoster === undefined || poster.current.signature === signature) return;
    // Never read back the GPU for every slider event.
    const timer = window.setTimeout(() => {
      poster.current = { signature, pending: true };
      invalidateRef.current?.();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [signature, rememberPoster]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}

export default SilkFlow;
