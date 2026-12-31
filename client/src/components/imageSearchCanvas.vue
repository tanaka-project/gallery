<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { reduceMotion } from '@/modules/interfaceSettings'

export type ScanEffectMode = 'screentone' | 'prism' | 'constellation' | 'combo'

const props = withDefaults(defineProps<{
  src: string
  active: boolean
  mode?: ScanEffectMode
  intensity?: number
  speed?: number
  dotSize?: number
  waveCurve?: number
  waveWidth?: number
  refraction?: number
  edges?: number
  dotContrast?: number
  waterDamping?: number
  waterSpeed?: number
  waterForce?: number
  waterBrush?: number
  waterRefract?: number
  waterViscosity?: number
  waterDots?: number
}>(), {
  mode: 'combo',
  intensity: 1,
  speed: 1.5,
  dotSize: 9,
  waveCurve: 0.035,
  waveWidth: 0.65,
  refraction: 1.5,
  edges: 1,
  dotContrast: 1.25,
  waterDamping: 0.98,
  waterSpeed: 0.25,
  waterForce: 1.15,
  waterBrush: 1.4,
  waterRefract: 1.4,
  waterViscosity: 1,
  waterDots: 0.85
})

const canvasEl = ref<HTMLCanvasElement>()
const imgEl = ref<HTMLImageElement>()
const canvasVisible = ref(props.active)

// Decoded source image + extracted feature points for constellation mode.
interface FeaturePoint {
  x: number
  y: number
  strength: number
  phase: number
  hue: 'lux' | 'primary' | 'rim'
}

// 2D heightfield water simulation with an invisible absorbing sponge border so
// waves leave the frame cleanly as if the surface were infinite (no edge bounce).
const SIM_VIS = 96
const SIM_PAD = 12
const SIM_SIZE = SIM_VIS + SIM_PAD * 2
const SIM_LEN = SIM_SIZE * SIM_SIZE
const SIM_VIS_LEN = SIM_VIS * SIM_VIS
const SIM_FIXED_DT = 1 / 60

// Precompute per-cell sponge factor (1 inside the visible image, quadratic drop in the invisible margin).
const simSpongeMap = new Float32Array(SIM_LEN)
for (let y = 0; y < SIM_SIZE; y++) {
  const dy = y < SIM_PAD ? (SIM_PAD - y) / SIM_PAD : y >= SIM_SIZE - SIM_PAD ? (y - (SIM_SIZE - SIM_PAD - 1)) / SIM_PAD : 0
  for (let x = 0; x < SIM_SIZE; x++) {
    const dx = x < SIM_PAD ? (SIM_PAD - x) / SIM_PAD : x >= SIM_SIZE - SIM_PAD ? (x - (SIM_SIZE - SIM_PAD - 1)) / SIM_PAD : 0
    const edge = Math.max(dx, dy)
    simSpongeMap[y * SIM_SIZE + x] = 1 - 0.42 * edge * edge
  }
}

let decodedImg: HTMLImageElement | null = null
let featurePoints: FeaturePoint[] = []
let rafId = 0
let lastFrameTime = 0
let simAccum = 0
let simScaleX = 1
let simScaleY = 1
let elapsed = 0
let mix = 0
let flash = 0
let prevActive = false
let lastPointerX = -1
let lastPointerY = -1
let lastPointerTime = 0
let wavePrev = new Float32Array(SIM_LEN)
let waveCurr = new Float32Array(SIM_LEN)
let waveNext = new Float32Array(SIM_LEN)
let waveTmp = new Float32Array(SIM_LEN)
const wavePixels = new Uint8Array(SIM_VIS_LEN * 4)
let waveEnergy = 0
let waveDirty = false
let glState: WebGLState | null = null

interface WebGLState {
  gl: WebGLRenderingContext
  program: WebGLProgram
  texture: WebGLTexture
  waveTexture: WebGLTexture
  buffer: WebGLBuffer
  uniforms: {
    tex: WebGLUniformLocation | null
    waveTex: WebGLUniformLocation | null
    res: WebGLUniformLocation | null
    time: WebGLUniformLocation | null
    mix: WebGLUniformLocation | null
    flash: WebGLUniformLocation | null
    intensity: WebGLUniformLocation | null
    mode: WebGLUniformLocation | null
    dotSize: WebGLUniformLocation | null
    waveCurve: WebGLUniformLocation | null
    waveWidth: WebGLUniformLocation | null
    refraction: WebGLUniformLocation | null
    edges: WebGLUniformLocation | null
    dotContrast: WebGLUniformLocation | null
    waveActive: WebGLUniformLocation | null
    waterRefract: WebGLUniformLocation | null
    waterDots: WebGLUniformLocation | null
  }
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform sampler2D u_waveTex;
uniform vec2 u_res;
uniform float u_time;
uniform float u_mix;
uniform float u_flash;
uniform float u_intensity;
uniform float u_mode;
uniform float u_dotSize;
uniform float u_waveCurve;
uniform float u_waveWidth;
uniform float u_refraction;
uniform float u_edges;
uniform float u_dotContrast;
uniform float u_waveActive;
uniform float u_waterRefract;
uniform float u_waterDots;
varying vec2 v_uv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// 3x3 Sobel edge magnitude in pixel space.
float sobelEdge(vec2 uv, vec2 px) {
  float tl = luma(texture2D(u_tex, clamp(uv + vec2(-px.x, -px.y), 0.0, 1.0)).rgb);
  float t  = luma(texture2D(u_tex, clamp(uv + vec2( 0.0,  -px.y), 0.0, 1.0)).rgb);
  float tr = luma(texture2D(u_tex, clamp(uv + vec2( px.x, -px.y), 0.0, 1.0)).rgb);
  float l  = luma(texture2D(u_tex, clamp(uv + vec2(-px.x,  0.0 ), 0.0, 1.0)).rgb);
  float r  = luma(texture2D(u_tex, clamp(uv + vec2( px.x,  0.0 ), 0.0, 1.0)).rgb);
  float bl = luma(texture2D(u_tex, clamp(uv + vec2(-px.x,  px.y), 0.0, 1.0)).rgb);
  float b  = luma(texture2D(u_tex, clamp(uv + vec2( 0.0,   px.y), 0.0, 1.0)).rgb);
  float br = luma(texture2D(u_tex, clamp(uv + vec2( px.x,  px.y), 0.0, 1.0)).rgb);
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  return clamp(length(vec2(gx, gy)), 0.0, 1.0);
}

// Tanaka manga screentone dot pattern driven by real cell luminance.
vec3 screentoneColor(vec2 fragPx, vec2 uv, vec3 baseCol, float wave) {
  // Scale dot cell proportionally to the shorter rendered edge so density stays
  // consistent across sidebar tiles, large previews, and 1x/2x displays.
  float cellSize = clamp(min(u_res.x, u_res.y) * (u_dotSize / 520.0), 3.0, 22.0);
  // 45-degree manga screen rotation.
  mat2 rot = mat2(0.7071, -0.7071, 0.7071, 0.7071);
  mat2 invRot = mat2(0.7071, 0.7071, -0.7071, 0.7071);
  vec2 rPx = rot * fragPx;
  vec2 cell = floor(rPx / cellSize) + 0.5;
  vec2 cellCenterPx = invRot * (cell * cellSize);
  vec2 cellUv = clamp(cellCenterPx / u_res, 0.001, 0.999);
  vec3 cellCol = texture2D(u_tex, cellUv).rgb;
  float cellLum = luma(cellCol);

  vec2 local = fract(rPx / cellSize) - 0.5;
  float dist = length(local);

  // Dot radius responds to actual pixel brightness + subtle wave pulse.
  float targetR = mix(0.14, 0.48, pow(cellLum, 0.85));
  float aa = 1.2 / cellSize;
  float dotMask = 1.0 - smoothstep(targetR - aa, targetR + aa, dist);

  vec3 indigoInk = vec3(0.10, 0.12, 0.20);
  vec3 sunset = vec3(0.96, 0.59, 0.54);
  vec3 lux = vec3(1.00, 0.88, 0.74);

  // Keep the artwork's true hues inside the lit halftone dots, dark indigo between them.
  vec3 dotFill = mix(cellCol * 1.15, mix(sunset, lux, cellLum), 0.26 * u_intensity);
  vec3 paperBg = mix(baseCol * 0.42, indigoInk, 0.58);
  vec3 halftone = mix(paperBg, dotFill, dotMask);

  // Warm sunset rim along the crest of the wave.
  float crest = exp(-pow((wave - 0.82) * 5.0, 2.0));
  halftone += mix(sunset, lux, 0.55) * crest * 0.28 * u_intensity;
  return halftone;
}

void main() {
  vec2 px = 1.0 / max(u_res, vec2(1.0));
  vec2 fragPx = v_uv * u_res;
  vec3 orig = texture2D(u_tex, v_uv).rgb;
  float wScale = max(0.2, u_waveWidth);

  // Sample 2D heightfield water simulation (R = height, GB = surface normal gradient).
  vec3 waveSample = u_waveActive > 0.5 ? (texture2D(u_waveTex, v_uv).rgb * 2.0 - 1.0) : vec3(0.0);
  float wh = waveSample.r;
  vec2 wGrad = waveSample.gb;
  float wSlope = length(wGrad);
  float wEnergy = max(abs(wh) * 0.95, wSlope * 1.25);

  if (u_mix <= 0.001 && u_flash <= 0.001 && wEnergy <= 0.008) {
    gl_FragColor = vec4(orig, 1.0);
    return;
  }

  // Palette tokens in linear-ish sRGB.
  vec3 sunset = vec3(0.96, 0.59, 0.54);   // --primary-light
  vec3 lux    = vec3(1.00, 0.90, 0.76);   // --lux
  vec3 rimBlue = vec3(0.56, 0.70, 0.96);  // --rim-blue

  // Diagonal scan coordinate (-0.35 .. 1.35) looping smoothly.
  float diag = v_uv.x * 0.42 + v_uv.y * 0.86;
  float sweepPos = fract(u_time * 0.34) * 1.75 - 0.38;
  // Organic curve across the scan front controlled by u_waveCurve.
  float curve = sin(v_uv.x * 5.0 - u_time * 2.2) * u_waveCurve;
  float d = diag + curve - sweepPos;

  vec3 col = orig;

  if (u_mode < 0.5) {
    // Mode 0: Living Screentone Wave
    float trail = smoothstep(0.10 * wScale, -0.02 * wScale, d) * smoothstep(-0.62 * wScale, -0.06 * wScale, d);
    float ambientDots = 0.16 * (0.5 + 0.5 * sin(u_time * 1.6 + diag * 4.0));
    float strength = clamp((trail * 0.92 + ambientDots) * u_intensity * u_dotContrast, 0.0, 1.0);
    vec3 ht = screentoneColor(fragPx, v_uv, orig, trail);
    col = mix(orig, ht, strength);
  } else if (u_mode < 1.5) {
    // Mode 1: Kaleid Prism / Glass Refraction + Sobel Edges
    float band = exp(-pow(d / (0.14 * wScale), 2.0));
    float sharpCrest = exp(-pow(d / (0.032 * wScale), 2.0));
    vec2 normalDir = normalize(vec2(0.42, 0.86));

    // Glass barrel/refraction warp inside the optical band.
    float refractAmt = sin(d * 24.0) * band * 0.011 * u_intensity * u_refraction;
    vec2 warpedUv = clamp(v_uv + normalDir * refractAmt, 0.001, 0.999);

    // Chromatic aberration (salmon vs ice-blue) along the glass band.
    float ca = band * 0.009 * u_intensity * u_refraction;
    float rCh = texture2D(u_tex, clamp(warpedUv + normalDir * ca, 0.001, 0.999)).r;
    float gCh = texture2D(u_tex, warpedUv).g;
    float bCh = texture2D(u_tex, clamp(warpedUv - normalDir * ca, 0.001, 0.999)).b;
    vec3 refracted = vec3(rCh, gCh, bCh);

    // Sobel edges on real pixels highlighted in sunset/lux inside the lens.
    float edge = sobelEdge(warpedUv, px * 1.25);
    float edgeLit = smoothstep(0.14, 0.58, edge) * band;
    vec3 edgeColor = mix(sunset, lux, smoothstep(0.25, 0.75, edge));

    // Subtle glass specular tint on the lens crest.
    col = refracted + edgeColor * edgeLit * 0.85 * u_intensity * u_edges;
    col += mix(rimBlue, lux, 0.55) * sharpCrest * 0.24 * u_intensity;
  } else {
    // Mode 2: Combo — Glass Edge Sweep + Halftone Trail
    float frontBand = exp(-pow(d / (0.095 * wScale), 2.0));
    float sharpCrest = exp(-pow(d / (0.025 * wScale), 2.0));
    float trail = smoothstep(0.03 * wScale, -0.05 * wScale, d) * smoothstep(-0.52 * wScale, -0.08 * wScale, d);
    vec2 normalDir = normalize(vec2(0.42, 0.86));

    float refractAmt = sin(d * 26.0) * frontBand * 0.009 * u_intensity * u_refraction;
    vec2 warpedUv = clamp(v_uv + normalDir * refractAmt, 0.001, 0.999);
    float ca = frontBand * 0.007 * u_intensity * u_refraction;
    vec3 refracted = vec3(
      texture2D(u_tex, clamp(warpedUv + normalDir * ca, 0.001, 0.999)).r,
      texture2D(u_tex, warpedUv).g,
      texture2D(u_tex, clamp(warpedUv - normalDir * ca, 0.001, 0.999)).b
    );

    vec3 ht = screentoneColor(fragPx, warpedUv, refracted, trail);
    col = mix(refracted, ht, clamp(trail * 0.78 * u_intensity * u_dotContrast, 0.0, 0.95));

    float edge = sobelEdge(warpedUv, px * 1.25);
    float edgeLit = smoothstep(0.15, 0.55, edge) * frontBand;
    col += mix(sunset, lux, smoothstep(0.25, 0.75, edge)) * edgeLit * 0.8 * u_intensity * u_edges;
    col += mix(rimBlue, lux, 0.65) * sharpCrest * 0.22 * u_intensity;
  }

  vec3 finalCol = mix(orig, col, u_mix);

  // Layer the 2D heightfield water simulation with Tanaka optical refraction + Sobel edges + screentone.
  if (wEnergy > 0.008) {
    vec2 aspectInv = vec2(max(u_res.y, 1.0) / max(u_res.x, 1.0), 1.0);
    vec2 refrUv = clamp(v_uv + wGrad * aspectInv * 0.013 * u_intensity * u_refraction * u_waterRefract, 0.001, 0.999);
    vec2 caShift = wGrad * aspectInv * 0.008 * u_intensity * u_refraction * u_waterRefract;
    vec3 wBase = vec3(
      texture2D(u_tex, clamp(refrUv + caShift, 0.001, 0.999)).r,
      texture2D(u_tex, refrUv).g,
      texture2D(u_tex, clamp(refrUv - caShift, 0.001, 0.999)).b
    );

    vec3 wCol = wBase;
    float crestMask = smoothstep(0.14, 0.62, abs(wh));
    float slopeMask = smoothstep(0.08, 0.68, wSlope);

    if (u_mode < 0.5 || u_mode >= 1.5) {
      vec3 wHt = screentoneColor(fragPx, refrUv, wBase, crestMask);
      float htAmt = clamp(crestMask * (u_mode < 0.5 ? 0.88 : 0.68) * u_intensity * u_dotContrast * u_waterDots, 0.0, 0.88);
      wCol = mix(wCol, wHt, htAmt);
    }
    if (u_mode >= 0.5) {
      float wEdge = sobelEdge(refrUv, px * 1.25);
      float wEdgeLit = smoothstep(0.15, 0.55, wEdge) * slopeMask;
      wCol += mix(sunset, lux, smoothstep(0.25, 0.75, wEdge)) * wEdgeLit * 0.82 * u_intensity * u_edges;
      // Subtle glass specular highlight on steep water slopes.
      float spec = smoothstep(0.20, 0.85, wSlope);
      wCol += mix(rimBlue, lux, 0.6) * spec * 0.18 * u_intensity;
    }

    float blend = smoothstep(0.008, 0.16, wEnergy);
    finalCol = mix(finalCol, wCol, blend);
  }

  // Brief completion glint when search finishes.
  if (u_flash > 0.001) {
    float flashPos = (1.0 - u_flash) * 1.5 - 0.25;
    float glint = exp(-pow((diag - flashPos) / 0.12, 2.0)) * sin(u_flash * 3.14159);
    finalCol += mix(sunset, lux, 0.7) * glint * 0.42;
  }

  gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
`

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function initWebGL(canvas: HTMLCanvasElement): WebGLState | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: false })
  if (!gl) return null
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
  if (!vs || !fs) return null

  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }

  const buffer = gl.createBuffer()
  const texture = gl.createTexture()
  const waveTexture = gl.createTexture()
  if (!buffer || !texture || !waveTexture) {
    gl.deleteProgram(program)
    return null
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

  for (const tex of [texture, waveTexture]) {
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  }

  // Initialize neutral heightfield texture (0.5 = zero height & zero gradient).
  wavePixels.fill(128)
  for (let i = 3; i < wavePixels.length; i += 4) wavePixels[i] = 255
  gl.bindTexture(gl.TEXTURE_2D, waveTexture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIM_VIS, SIM_VIS, 0, gl.RGBA, gl.UNSIGNED_BYTE, wavePixels)

  return {
    gl,
    program,
    texture,
    waveTexture,
    buffer,
    uniforms: {
      tex: gl.getUniformLocation(program, 'u_tex'),
      waveTex: gl.getUniformLocation(program, 'u_waveTex'),
      res: gl.getUniformLocation(program, 'u_res'),
      time: gl.getUniformLocation(program, 'u_time'),
      mix: gl.getUniformLocation(program, 'u_mix'),
      flash: gl.getUniformLocation(program, 'u_flash'),
      intensity: gl.getUniformLocation(program, 'u_intensity'),
      mode: gl.getUniformLocation(program, 'u_mode'),
      dotSize: gl.getUniformLocation(program, 'u_dotSize'),
      waveCurve: gl.getUniformLocation(program, 'u_waveCurve'),
      waveWidth: gl.getUniformLocation(program, 'u_waveWidth'),
      refraction: gl.getUniformLocation(program, 'u_refraction'),
      edges: gl.getUniformLocation(program, 'u_edges'),
      dotContrast: gl.getUniformLocation(program, 'u_dotContrast'),
      waveActive: gl.getUniformLocation(program, 'u_waveActive'),
      waterRefract: gl.getUniformLocation(program, 'u_waterRefract'),
      waterDots: gl.getUniformLocation(program, 'u_waterDots')
    }
  }
}

function disposeWebGL() {
  if (!glState) return
  const { gl, program, texture, waveTexture, buffer } = glState
  gl.deleteTexture(texture)
  gl.deleteTexture(waveTexture)
  gl.deleteBuffer(buffer)
  gl.deleteProgram(program)
  glState = null
}

function uploadTexture(img: HTMLImageElement) {
  if (!glState) return
  const { gl, texture } = glState
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
}

/** Extract real high-contrast feature points (eyes, hair tips, silhouette corners) from image pixels. */
function extractFeatures(img: HTMLImageElement): FeaturePoint[] {
  const maxDim = 128
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1))
  const w = Math.max(16, Math.round(img.naturalWidth * scale))
  const h = Math.max(16, Math.round(img.naturalHeight * scale))
  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const ctx = off.getContext('2d')
  if (!ctx) return []
  ctx.drawImage(img, 0, 0, w, h)
  let pixels: Uint8ClampedArray
  try {
    pixels = ctx.getImageData(0, 0, w, h).data
  } catch {
    return []
  }

  const lum = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    lum[i] = (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) / 255
  }

  // Compute local corner/edge score with 2-pixel step, avoiding outer border.
  const candidates: Array<{ x: number; y: number; score: number }> = []
  const margin = Math.max(3, Math.floor(Math.min(w, h) * 0.06))
  for (let y = margin; y < h - margin; y += 2) {
    for (let x = margin; x < w - margin; x += 2) {
      const c = lum[y * w + x]
      const dx = Math.abs(lum[y * w + (x + 1)] - lum[y * w + (x - 1)])
      const dy = Math.abs(lum[(y + 1) * w + x] - lum[(y - 1) * w + x])
      const diag1 = Math.abs(lum[(y + 1) * w + (x + 1)] - lum[(y - 1) * w + (x - 1)])
      const diag2 = Math.abs(lum[(y + 1) * w + (x - 1)] - lum[(y - 1) * w + (x + 1)])
      // Cornerness favors strong gradients in both axes (eyes, line junctions).
      const score = Math.min(dx, dy) * 2.2 + (dx + dy) * 0.45 + Math.min(diag1, diag2) * 1.1 + c * 0.04
      if (score > 0.18) {
        candidates.push({ x: x / w, y: y / h, score })
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score)

  // Non-maximum suppression in normalized image space so points spread across the artwork.
  const picked: FeaturePoint[] = []
  const minDist = 0.095
  const hues: Array<'lux' | 'primary' | 'rim'> = ['lux', 'primary', 'lux', 'rim']
  for (const cand of candidates) {
    if (picked.length >= 26) break
    if (picked.some((p) => Math.hypot(p.x - cand.x, p.y - cand.y) < minDist)) continue
    picked.push({
      x: cand.x,
      y: cand.y,
      strength: Math.min(1, cand.score / 1.1),
      phase: (picked.length * 0.47 + cand.x * 1.9 + cand.y * 1.3) % (Math.PI * 2),
      hue: hues[picked.length % hues.length]
    })
  }
  return picked
}

function sizeCanvas(): { width: number; height: number; dpr: number } | null {
  const canvas = canvasEl.value
  const img = imgEl.value
  if (!canvas || !img) return null
  const rect = img.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return null
  const minSide = Math.min(rect.width, rect.height)
  simScaleX = minSide / rect.width
  simScaleY = minSide / rect.height
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(2, Math.round(rect.width * dpr))
  const height = Math.max(2, Math.round(rect.height * dpr))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  return { width, height, dpr }
}

/** Advance the 2D heightfield wave equation with aspect-corrected speed and absorbing sponge border. */
function stepWaveSim() {
  const N = SIM_SIZE
  // Scale X and Y Laplacian weights by (minSide / axisLen)^2 so waves expand
  // as true screen-space circles on any portrait, landscape, or clipped image.
  const c2 = Math.max(0.08, Math.min(0.49, props.waterSpeed))
  const damping = Math.max(0.8, Math.min(0.99, props.waterDamping))
  const visc = Math.max(0, Math.min(1, props.waterViscosity))
  const cx = c2 * simScaleX * simScaleX
  const cy = c2 * simScaleY * simScaleY
  let maxAbs = 0
  for (let y = 1; y < N - 1; y++) {
    const row = y * N
    const rowUp = (y - 1) * N
    const rowDn = (y + 1) * N
    for (let x = 1; x < N - 1; x++) {
      const idx = row + x
      const c = waveCurr[idx]
      const lap = cx * (waveCurr[idx - 1] + waveCurr[idx + 1] - 2 * c) +
        cy * (waveCurr[rowUp + x] + waveCurr[rowDn + x] - 2 * c)
      let val = (2 * c - wavePrev[idx] + lap) * damping * simSpongeMap[idx]
      if (val > 1.1) val = 1.1
      else if (val < -1.1) val = -1.1
      waveNext[idx] = val
    }
  }

  // Unconditionally stable viscosity filter: strictly convex 5-point kernel
  // (k <= 0.5 guarantees all eigenvalues stay in [0, 1] -> zero checkerboard artifacts).
  if (visc > 0.001) {
    const passes = visc > 0.5 ? 2 : 1
    const k = visc > 0.5 ? visc * 0.5 : visc
    const centerW = 1 - k
    const sideW = k * 0.25
    for (let p = 0; p < passes; p++) {
      for (let y = 1; y < N - 1; y++) {
        const row = y * N
        const rowUp = (y - 1) * N
        const rowDn = (y + 1) * N
        for (let x = 1; x < N - 1; x++) {
          const idx = row + x
          waveTmp[idx] = waveNext[idx] * centerW +
            (waveNext[idx - 1] + waveNext[idx + 1] + waveNext[rowUp + x] + waveNext[rowDn + x]) * sideW
        }
      }
      const swap = waveNext
      waveNext = waveTmp
      waveTmp = swap
    }
  }

  for (let i = 0; i < SIM_LEN; i++) {
    const a = Math.abs(waveNext[i])
    if (a > maxAbs) maxAbs = a
  }
  const tmp = wavePrev
  wavePrev = waveCurr
  waveCurr = waveNext
  waveNext = tmp
  waveEnergy = maxAbs
  waveDirty = true
}

/** Pack the visible inner region (height + aspect-corrected 2D surface gradient) into an RGBA8 texture. */
function packWaveTexture() {
  const N = SIM_SIZE
  const V = SIM_VIS
  const gxScale = 2.0 * simScaleX
  const gyScale = 2.0 * simScaleY
  for (let vy = 0; vy < V; vy++) {
    const y = vy + SIM_PAD
    const row = y * N
    const rowUp = (y - 1) * N
    const rowDn = (y + 1) * N
    const outRow = vy * V
    for (let vx = 0; vx < V; vx++) {
      const x = vx + SIM_PAD
      const idx = row + x
      const h = waveCurr[idx]
      const gx = (waveCurr[idx + 1] - waveCurr[idx - 1]) * gxScale
      const gy = (waveCurr[rowDn + x] - waveCurr[rowUp + x]) * gyScale
      const o = (outRow + vx) * 4
      wavePixels[o] = Math.max(0, Math.min(255, Math.round((h * 0.5 + 0.5) * 255)))
      wavePixels[o + 1] = Math.max(0, Math.min(255, Math.round((gx * 0.5 + 0.5) * 255)))
      wavePixels[o + 2] = Math.max(0, Math.min(255, Math.round((gy * 0.5 + 0.5) * 255)))
      wavePixels[o + 3] = 255
    }
  }
  if (glState) {
    const { gl, waveTexture } = glState
    gl.bindTexture(gl.TEXTURE_2D, waveTexture)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RGBA, gl.UNSIGNED_BYTE, wavePixels)
  }
  waveDirty = false
}

/**
 * Inject a screen-circular Gaussian impulse into the heightfield.
 * Blends smoothly toward `target` rather than blindly stacking so rapid back-and-forth
 * cursor motion stays calm and cohesive instead of exploding into chaotic sloshing.
 */
function splatWave(nx: number, ny: number, radiusCells: number, target: number, blend = 0.45) {
  const N = SIM_SIZE
  const cx = SIM_PAD + nx * (SIM_VIS - 1)
  const cy = SIM_PAD + ny * (SIM_VIS - 1)
  const rx = Math.max(1.4, radiusCells * simScaleX)
  const ry = Math.max(1.4, radiusCells * simScaleY)
  const x0 = Math.max(1, Math.floor(cx - rx))
  const x1 = Math.min(N - 2, Math.ceil(cx + rx))
  const y0 = Math.max(1, Math.floor(cy - ry))
  const y1 = Math.min(N - 2, Math.ceil(cy + ry))
  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ry
    const row = y * N
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx
      const d2 = dx * dx + dy * dy
      if (d2 >= 1) continue
      const falloff = Math.exp(-d2 / 0.42)
      const idx = row + x
      const k = blend * falloff
      waveCurr[idx] = waveCurr[idx] * (1 - k) + target * k
    }
  }
  waveEnergy = Math.max(waveEnergy, Math.abs(target) * blend)
  waveDirty = true
}

function drawConstellation2D(width: number, height: number, dpr: number) {
  const canvas = canvasEl.value
  if (!canvas || !decodedImg) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(decodedImg, 0, 0, width, height)
  const waveLive = waveEnergy > 0.004
  if (mix <= 0.001 && flash <= 0.001 && !waveLive) return

  const intensity = props.intensity
  const sweepY = ((elapsed * 0.36) % 1.45 - 0.22) * height
  const sweepX = (0.5 + 0.35 * Math.sin(elapsed * 0.9)) * width

  ctx.save()
  if (mix > 0.001) {
    ctx.fillStyle = `rgba(18, 22, 38, ${0.26 * mix * intensity})`
    ctx.fillRect(0, 0, width, height)
  }

  // Screentone dots lit by the scan beam AND by live water heightfield ripples.
  const step = Math.max(3, Math.min(22, Math.min(width, height) * (props.dotSize / 520)))
  const beamRadius = Math.max(width, height) * 0.32 * props.waveWidth
  for (let y = step * 0.5; y < height; y += step) {
    const sy = SIM_PAD + Math.min(SIM_VIS - 1, Math.floor((y / height) * SIM_VIS))
    for (let x = step * 0.5; x < width; x += step) {
      let lit = 0
      if (mix > 0.001) {
        const dist = Math.hypot(x - sweepX, y - sweepY)
        if (dist < beamRadius) lit = (1 - dist / beamRadius) * mix
      }
      if (waveLive) {
        const sx = SIM_PAD + Math.min(SIM_VIS - 1, Math.floor((x / width) * SIM_VIS))
        lit = Math.max(lit, Math.min(1, Math.abs(waveCurr[sy * SIM_SIZE + sx]) * 2.1))
      }
      if (lit > 0.08) {
        const r = (step * 0.25) * lit
        ctx.fillStyle = `rgba(246, 152, 138, ${Math.min(0.85, lit * 0.45 * intensity * props.dotContrast)})`
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // Real feature points woken by scan beam OR water waves passing over them.
  const activePts = featurePoints.map((pt) => {
    const px = pt.x * width
    const py = pt.y * height
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.1 + pt.phase)
    let beamProximity = mix > 0.001 ? Math.exp(-Math.pow((py - sweepY) / (height * 0.28), 2)) * mix : 0
    if (waveLive) {
      const sx = SIM_PAD + Math.min(SIM_VIS - 1, Math.floor(pt.x * SIM_VIS))
      const sy = SIM_PAD + Math.min(SIM_VIS - 1, Math.floor(pt.y * SIM_VIS))
      beamProximity = Math.max(beamProximity, Math.min(1, Math.abs(waveCurr[sy * SIM_SIZE + sx]) * 2.5))
    }
    const alpha = Math.min(1, (0.24 * mix + 0.44 * pulse * mix + 0.85 * beamProximity) * intensity)
    return { ...pt, px, py, alpha, beamProximity }
  })

  // Connect nearby illuminated feature points.
  const maxLinkDist = Math.min(width, height) * 0.34
  ctx.lineWidth = 1.05 * dpr
  for (let i = 0; i < activePts.length; i++) {
    const a = activePts[i]
    if (a.alpha < 0.25) continue
    let links = 0
    for (let j = i + 1; j < activePts.length && links < 3; j++) {
      const b = activePts[j]
      if (b.alpha < 0.25) continue
      const dist = Math.hypot(a.px - b.px, a.py - b.py)
      if (dist > maxLinkDist) continue
      const edgeAlpha = (1 - dist / maxLinkDist) * Math.min(a.alpha, b.alpha) * 0.55
      ctx.strokeStyle = a.hue === 'rim'
        ? `rgba(143, 179, 245, ${edgeAlpha})`
        : `rgba(255, 224, 186, ${edgeAlpha})`
      ctx.beginPath()
      ctx.moveTo(a.px, a.py)
      ctx.lineTo(b.px, b.py)
      ctx.stroke()
      links++
    }
  }

  // Draw glowing feature dots with concentric rings on the sharpest hits.
  for (const pt of activePts) {
    const r = (2.1 + pt.strength * 1.6 + pt.beamProximity * 1.2) * dpr
    const color = pt.hue === 'lux'
      ? `rgba(255, 232, 198, ${pt.alpha})`
      : pt.hue === 'primary'
        ? `rgba(246, 152, 138, ${pt.alpha})`
        : `rgba(148, 186, 250, ${pt.alpha})`
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(pt.px, pt.py, r, 0, Math.PI * 2)
    ctx.fill()

    if (pt.beamProximity > 0.45) {
      ctx.strokeStyle = color
      ctx.lineWidth = 1 * dpr
      ctx.beginPath()
      ctx.arc(pt.px, pt.py, r + (3.2 + (1 - pt.beamProximity) * 4) * dpr, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  // Completion lock-on pulse.
  if (flash > 0.001) {
    const glow = Math.sin(flash * Math.PI) * 0.32
    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, `rgba(246, 152, 138, 0)`)
    grad.addColorStop(Math.max(0, Math.min(1, 1 - flash)), `rgba(255, 232, 198, ${glow})`)
    grad.addColorStop(1, `rgba(246, 152, 138, 0)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
  }
  ctx.restore()
}

function drawWebGL(width: number, height: number) {
  if (!glState || !decodedImg) return
  const { gl, program, texture, waveTexture, buffer, uniforms } = glState
  if (waveDirty) packWaveTexture()

  gl.viewport(0, 0, width, height)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const posLoc = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.uniform1i(uniforms.tex, 0)

  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, waveTexture)
  gl.uniform1i(uniforms.waveTex, 1)

  gl.uniform2f(uniforms.res, width, height)
  gl.uniform1f(uniforms.time, elapsed)
  gl.uniform1f(uniforms.mix, mix)
  gl.uniform1f(uniforms.flash, flash)
  gl.uniform1f(uniforms.intensity, props.intensity)
  gl.uniform1f(uniforms.mode, props.mode === 'screentone' ? 0 : props.mode === 'prism' ? 1 : 2)
  gl.uniform1f(uniforms.dotSize, props.dotSize)
  gl.uniform1f(uniforms.waveCurve, props.waveCurve)
  gl.uniform1f(uniforms.waveWidth, props.waveWidth)
  gl.uniform1f(uniforms.refraction, props.refraction)
  gl.uniform1f(uniforms.edges, props.edges)
  gl.uniform1f(uniforms.dotContrast, props.dotContrast)
  gl.uniform1f(uniforms.waveActive, waveEnergy > 0.003 ? 1 : 0)
  gl.uniform1f(uniforms.waterRefract, props.waterRefract)
  gl.uniform1f(uniforms.waterDots, props.waterDots)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
}

function isWebGLMode(mode: ScanEffectMode) {
  return mode === 'screentone' || mode === 'prism' || mode === 'combo'
}

function step(now: number) {
  rafId = 0
  const dt = lastFrameTime ? Math.min(0.05, (now - lastFrameTime) / 1000) : 0.016
  lastFrameTime = now

  const reduced = reduceMotion()
  if (props.active) {
    mix = Math.min(1, mix + dt * (reduced ? 6 : 3.6))
    if (!reduced) elapsed += dt * props.speed
  } else {
    if (prevActive && !reduced) flash = 1
    mix = Math.max(0, mix - dt * 3.0)
    if (flash > 0) flash = Math.max(0, flash - dt * 2.1)
    if (!reduced && mix > 0.001) elapsed += dt * props.speed * 0.45
  }
  prevActive = props.active

  // Step the 2D water simulation at fixed 60 Hz steps (capped to avoid catch-up spikes).
  if (!reduced && waveEnergy > 0.003) {
    simAccum = Math.min(simAccum + dt, SIM_FIXED_DT * 3)
    while (simAccum >= SIM_FIXED_DT) {
      stepWaveSim()
      simAccum -= SIM_FIXED_DT
    }
    if (waveEnergy <= 0.003) {
      wavePrev.fill(0)
      waveCurr.fill(0)
      waveEnergy = 0
      waveDirty = true
    }
  }

  const sized = sizeCanvas()
  if (sized && decodedImg) {
    if (isWebGLMode(props.mode) && glState) {
      drawWebGL(sized.width, sized.height)
    } else if (!isWebGLMode(props.mode)) {
      drawConstellation2D(sized.width, sized.height, sized.dpr)
    }
  }

  const waveLive = !reduced && waveEnergy > 0.003
  const keepRunning = props.active || mix > 0.001 || flash > 0.001 || waveLive
  canvasVisible.value = keepRunning && (!isWebGLMode(props.mode) || Boolean(glState))
  if (keepRunning && !(reduced && props.active && mix >= 1)) {
    rafId = requestAnimationFrame(step)
  } else {
    lastFrameTime = 0
    simAccum = 0
  }
}

function pointerCoords(event: PointerEvent): { x: number; y: number } | null {
  const img = imgEl.value
  if (!img) return null
  const rect = img.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return null
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  }
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch' || reduceMotion()) return
  const pt = pointerCoords(event)
  if (!pt) return
  const now = performance.now()
  if (lastPointerX < 0) {
    lastPointerX = pt.x
    lastPointerY = pt.y
    lastPointerTime = now
    splatWave(pt.x, pt.y, 3.2, 0.35)
    kick()
    return
  }

  const dt = Math.max(0.008, (now - lastPointerTime) / 1000)
  const dx = pt.x - lastPointerX
  const dy = pt.y - lastPointerY
  const dist = Math.hypot(dx, dy)
  if (dist < 0.0005) return

  const speed = dist / dt
  // Interpolate continuously along the cursor segment so even slow glides make a smooth V-wake
  // and fast flicks never leave dotted gaps, without stacking into chaotic interference.
  const steps = Math.max(1, Math.min(14, Math.ceil(dist * SIM_VIS * 0.85)))
  const target = Math.min(1.0, (0.24 + speed * 0.22) * props.waterForce)
  const blend = Math.min(0.65, (0.22 / Math.sqrt(steps) + speed * 0.08) * Math.max(0.5, props.waterForce))
  const radius = Math.min(12, (3.0 + speed * 0.4) * props.waterBrush)

  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    splatWave(lastPointerX + dx * t, lastPointerY + dy * t, radius, target, blend)
  }

  lastPointerX = pt.x
  lastPointerY = pt.y
  lastPointerTime = now
  kick()
}

function onPointerDown(event: PointerEvent) {
  if (reduceMotion()) return
  const pt = pointerCoords(event)
  if (!pt) return
  lastPointerX = pt.x
  lastPointerY = pt.y
  lastPointerTime = performance.now()
  splatWave(pt.x, pt.y, Math.min(14, 4.8 * props.waterBrush), Math.min(1.05, 0.9 * props.waterForce), 0.75)
  kick()
}

function onPointerLeave() {
  lastPointerX = -1
  lastPointerY = -1
}

function kick() {
  if (!rafId) rafId = requestAnimationFrame(step)
}

function setupRenderer() {
  const canvas = canvasEl.value
  if (!canvas) return
  if (isWebGLMode(props.mode)) {
    if (!glState) glState = initWebGL(canvas)
    if (glState && decodedImg) uploadTexture(decodedImg)
  } else {
    disposeWebGL()
  }
  kick()
}

function loadSource(url: string) {
  if (!url) return
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    decodedImg = img
    featurePoints = extractFeatures(img)
    if (glState) uploadTexture(img)
    kick()
  }
  img.src = url
}

onMounted(() => {
  prevActive = props.active
  if (props.active) mix = 1
  setupRenderer()
  loadSource(props.src)
})

watch(() => props.src, (url) => loadSource(url))
watch(() => props.active, () => kick())
watch(() => [props.intensity, props.speed, props.dotSize, props.waveCurve, props.waveWidth, props.refraction, props.edges, props.dotContrast], () => kick())
watch(() => props.mode, () => {
  // Switching between WebGL and 2D context on the same canvas element isn't allowed
  // by the browser spec, so we rely on :key="mode" or re-creating canvas in template.
  setupRenderer()
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  disposeWebGL()
})
</script>

<template>
  <div
    class="scan-stage"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <img
      ref="imgEl"
      :src="src"
      alt="Searched image"
      class="scan-base"
    >
    <canvas
      :key="mode === 'constellation' ? '2d' : 'gl'"
      ref="canvasEl"
      class="scan-canvas"
      :class="{ 'is-visible': canvasVisible }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.scan-stage {
  position: relative;
  display: block;
  width: 100%;
  line-height: 0;
  overflow: hidden;
  border-radius: inherit;
}

.scan-base {
  display: block;
  width: 100%;
  height: auto;
}

.scan-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms ease;
}

.scan-canvas.is-visible {
  opacity: 1;
}
</style>
