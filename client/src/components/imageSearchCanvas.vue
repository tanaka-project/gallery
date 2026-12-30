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
}>(), {
  mode: 'combo',
  intensity: 1,
  speed: 1.5,
  dotSize: 9,
  waveCurve: 0.035,
  waveWidth: 0.65,
  refraction: 1.5,
  edges: 1,
  dotContrast: 1.25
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

let decodedImg: HTMLImageElement | null = null
let featurePoints: FeaturePoint[] = []
let rafId = 0
let lastFrameTime = 0
let elapsed = 0
let mix = 0
let flash = 0
let prevActive = false
let hovering = false
let hoverMix = 0
let pointerTargetX = 0.5
let pointerTargetY = 0.5
let pointerX = 0.5
let pointerY = 0.5
let glState: WebGLState | null = null

interface WebGLState {
  gl: WebGLRenderingContext
  program: WebGLProgram
  texture: WebGLTexture
  buffer: WebGLBuffer
  uniforms: {
    tex: WebGLUniformLocation | null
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
    hover: WebGLUniformLocation | null
    pointer: WebGLUniformLocation | null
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
uniform float u_hover;
uniform vec2 u_pointer;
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

  if (u_mix <= 0.001 && u_flash <= 0.001 && u_hover <= 0.001) {
    gl_FragColor = vec4(orig, 1.0);
    return;
  }

  // Palette tokens in linear-ish sRGB.
  vec3 sunset = vec3(0.96, 0.59, 0.54);   // --primary-light
  vec3 lux    = vec3(1.00, 0.90, 0.76);   // --lux
  vec3 rimBlue = vec3(0.56, 0.70, 0.96);  // --rim-blue

  float wScale = max(0.2, u_waveWidth);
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

  // Interactive cursor optical lens (works even after scanning finishes).
  if (u_hover > 0.001) {
    vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
    vec2 delta = (v_uv - u_pointer) * aspect;
    float r = length(delta);
    float lensRadius = 0.24 * clamp(wScale, 0.55, 1.45);
    float inside = exp(-pow(r / lensRadius, 2.0));
    float ring = exp(-pow((r - lensRadius * 0.78) / (lensRadius * 0.26), 2.0));
    vec2 radialDir = r > 0.0005 ? normalize(delta) / aspect : vec2(0.0);

    // Subtle glass dome refraction + chromatic split radiating from the cursor.
    float dome = sin(clamp(r / lensRadius, 0.0, 1.0) * 3.14159) * inside * 0.010 * u_intensity * u_refraction;
    vec2 lensUv = clamp(v_uv - radialDir * dome, 0.001, 0.999);
    float lensCa = ring * 0.0065 * u_intensity * u_refraction;
    vec3 lensSample = vec3(
      texture2D(u_tex, clamp(lensUv + radialDir * lensCa, 0.001, 0.999)).r,
      texture2D(u_tex, lensUv).g,
      texture2D(u_tex, clamp(lensUv - radialDir * lensCa, 0.001, 0.999)).b
    );

    vec3 lensCol = lensSample;
    if (u_mode < 0.5 || u_mode >= 1.5) {
      // Halftone screentone ring / wake around the cursor lens.
      vec3 lensHt = screentoneColor(fragPx, lensUv, lensSample, ring);
      float htAmt = clamp((u_mode < 0.5 ? inside * 0.85 : ring * 0.62) * u_intensity * u_dotContrast, 0.0, 0.9);
      lensCol = mix(lensCol, lensHt, htAmt);
    }
    if (u_mode >= 0.5) {
      // Highlight real lineart edges under the glass lens.
      float lensEdge = sobelEdge(lensUv, px * 1.25);
      float lensEdgeLit = smoothstep(0.14, 0.56, lensEdge) * inside;
      lensCol += mix(sunset, lux, smoothstep(0.25, 0.75, lensEdge)) * lensEdgeLit * 0.78 * u_intensity * u_edges;
      lensCol += mix(rimBlue, lux, 0.65) * ring * 0.18 * u_intensity;
    }

    finalCol = mix(finalCol, lensCol, clamp(inside * 1.25, 0.0, 1.0) * u_hover);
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
  if (!buffer || !texture) {
    gl.deleteProgram(program)
    return null
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

  return {
    gl,
    program,
    texture,
    buffer,
    uniforms: {
      tex: gl.getUniformLocation(program, 'u_tex'),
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
      hover: gl.getUniformLocation(program, 'u_hover'),
      pointer: gl.getUniformLocation(program, 'u_pointer')
    }
  }
}

function disposeWebGL() {
  if (!glState) return
  const { gl, program, texture, buffer } = glState
  gl.deleteTexture(texture)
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
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(2, Math.round(rect.width * dpr))
  const height = Math.max(2, Math.round(rect.height * dpr))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  return { width, height, dpr }
}

function drawConstellation2D(width: number, height: number, dpr: number) {
  const canvas = canvasEl.value
  if (!canvas || !decodedImg) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(decodedImg, 0, 0, width, height)
  const effectMix = Math.max(mix, hoverMix)
  if (effectMix <= 0.001 && flash <= 0.001) return

  const intensity = props.intensity
  // Subtle indigo veil + traveling screentone spotlight (or cursor spotlight when hovering).
  const autoY = ((elapsed * 0.36) % 1.45 - 0.22) * height
  const autoX = (0.5 + 0.35 * Math.sin(elapsed * 0.9)) * width
  const sweepX = autoX * (1 - hoverMix) + pointerX * width * hoverMix
  const sweepY = autoY * (1 - hoverMix) + pointerY * height * hoverMix

  ctx.save()
  ctx.fillStyle = `rgba(18, 22, 38, ${0.26 * effectMix * intensity})`
  ctx.fillRect(0, 0, width, height)

  // Screentone dot grid lit near the scanning beam (scaled proportionally to tile size).
  const step = Math.max(3, Math.min(22, Math.min(width, height) * (props.dotSize / 520)))
  const beamRadius = Math.max(width, height) * 0.32 * props.waveWidth
  ctx.fillStyle = `rgba(246, 152, 138, ${Math.min(0.85, 0.26 * effectMix * intensity * props.dotContrast)})`
  for (let y = step * 0.5; y < height; y += step) {
    const dy = Math.abs(y - sweepY)
    if (dy > beamRadius) continue
    const rowFade = 1 - dy / beamRadius
    for (let x = step * 0.5; x < width; x += step) {
      const dist = Math.hypot(x - sweepX, y - sweepY)
      if (dist > beamRadius) continue
      const r = (step * 0.22) * (1 - dist / beamRadius) * rowFade
      if (r > 0.25) {
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // Real feature points + dynamic constellation edges.
  const activePts = featurePoints.map((pt) => {
    const px = pt.x * width
    const py = pt.y * height
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.1 + pt.phase)
    const beamProximity = hoverMix > 0.01
      ? Math.exp(-Math.pow(Math.hypot(px - sweepX, py - sweepY) / (beamRadius * 0.9), 2))
      : Math.exp(-Math.pow((py - sweepY) / (height * 0.28), 2))
    const alpha = Math.min(1, (0.22 * mix + 0.48 * pulse * mix + 0.78 * beamProximity * effectMix) * intensity)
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
  const { gl, program, texture, buffer, uniforms } = glState
  gl.viewport(0, 0, width, height)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const posLoc = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.uniform1i(uniforms.tex, 0)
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
  gl.uniform1f(uniforms.hover, hoverMix)
  gl.uniform2f(uniforms.pointer, pointerX, pointerY)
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

  if (hovering && !reduced) {
    hoverMix = Math.min(1, hoverMix + dt * 6.5)
    const follow = 1 - Math.exp(-dt * 16)
    pointerX += (pointerTargetX - pointerX) * follow
    pointerY += (pointerTargetY - pointerY) * follow
  } else {
    hoverMix = Math.max(0, hoverMix - dt * 4.5)
  }

  const sized = sizeCanvas()
  if (sized && decodedImg) {
    if (isWebGLMode(props.mode) && glState) {
      drawWebGL(sized.width, sized.height)
    } else if (!isWebGLMode(props.mode)) {
      drawConstellation2D(sized.width, sized.height, sized.dpr)
    }
  }

  const keepRunning = props.active || mix > 0.001 || flash > 0.001 || hoverMix > 0.001
  canvasVisible.value = keepRunning
  if (keepRunning && !(reduced && props.active && mix >= 1 && hoverMix <= 0.001)) {
    rafId = requestAnimationFrame(step)
  } else {
    lastFrameTime = 0
  }
}

function updatePointer(event: PointerEvent) {
  if (event.pointerType === 'touch' || reduceMotion()) return
  const img = imgEl.value
  if (!img) return
  const rect = img.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return
  const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
  const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  if (!hovering) {
    pointerX = nx
    pointerY = ny
  }
  pointerTargetX = nx
  pointerTargetY = ny
  hovering = true
  kick()
}

function leavePointer() {
  if (!hovering) return
  hovering = false
  kick()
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
    @pointerenter="updatePointer"
    @pointermove="updatePointer"
    @pointerleave="leavePointer"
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
