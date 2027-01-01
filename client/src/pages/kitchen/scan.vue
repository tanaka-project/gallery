<route>
name: kitchenscan
meta:
  title: Image search scan
  requiresAuth: false
</route>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import ImageSearchCanvas, { type ScanEffectMode } from '@/components/imageSearchCanvas.vue'
import { boards } from '@/modules/boards'
import { SUPPORTED_IMAGE_ACCEPT } from '@/modules/imagePrep'

const modes: Array<{ id: ScanEffectMode; title: string; summary: string }> = [
  {
    id: 'screentone',
    title: '1. Living screentone wave',
    summary: 'Real pixel luminance drives 45° manga halftone dots inside a warm sunset sweep.'
  },
  {
    id: 'prism',
    title: '2. Kaleid prism & edges',
    summary: 'Optical glass refraction, salmon/ice-blue chromatic split, and Sobel lineart highlights.'
  },
  {
    id: 'constellation',
    title: '3. Feature constellation',
    summary: 'Detects real high-contrast points from the pixels and links them over a screentone veil.'
  },
  {
    id: 'combo',
    title: '4. Combo: glass edge + halftone trail',
    summary: 'Refractive prism + Sobel lineart on the leading edge, breathing screentone dots in the wake.'
  }
]

const onOffOptions = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' }
] as const

const scanning = ref(true)
const intensity = ref(100)
const speed = ref(150)
const dotSize = ref(9)
const waveCurve = ref(35)
const waveWidth = ref(65)
const refraction = ref(150)
const edges = ref(100)
const dotContrast = ref(125)
const waterDamping = ref(98)
const waterSpeed = ref(25)
const waterForce = ref(115)
const waterBrush = ref(140)
const waterRefract = ref(140)
const waterViscosity = ref(100)
const waterDots = ref(85)
const large = ref(false)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

function resetParams() {
  intensity.value = 100
  speed.value = 150
  dotSize.value = 9
  waveCurve.value = 35
  waveWidth.value = 65
  refraction.value = 150
  edges.value = 100
  dotContrast.value = 125
  waterDamping.value = 98
  waterSpeed.value = 25
  waterForce.value = 115
  waterBrush.value = 140
  waterRefract.value = 140
  waterViscosity.value = 100
  waterDots.value = 85
}

async function copyParams() {
  const text = `intensity=${intensity.value}%, speed=${speed.value}%, dotSize=${dotSize.value}px, waveCurve=${waveCurve.value}, waveWidth=${waveWidth.value}%, refraction=${refraction.value}%, edges=${edges.value}%, dotContrast=${dotContrast.value}% | waterDamping=${waterDamping.value}%, waterSpeed=${waterSpeed.value}, waterForce=${waterForce.value}%, waterBrush=${waterBrush.value}%, waterRefract=${waterRefract.value}%, waterViscosity=${waterViscosity.value}%, waterDots=${waterDots.value}%`
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = false }, 1800)
  } catch {
    // Ignore clipboard failure.
  }
}
const sampleUrl = ref('')
const sampleLabel = ref('Procedural sample')
const loadingSample = ref(false)
const fileInput = ref<HTMLInputElement>()
let ownedObjectUrl: string | undefined
let simTimer: ReturnType<typeof setTimeout> | undefined

function setSample(url: string, label: string, owned = false) {
  if (ownedObjectUrl) {
    URL.revokeObjectURL(ownedObjectUrl)
    ownedObjectUrl = undefined
  }
  if (owned) ownedObjectUrl = url
  sampleUrl.value = url
  sampleLabel.value = label
}

/** Crisp procedural fallback so the playground works immediately even offline. */
function makeProceduralSample(): string {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 840
  const ctx = c.getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, 0, c.height)
  sky.addColorStop(0, '#1c2444')
  sky.addColorStop(0.55, '#59335c')
  sky.addColorStop(1, '#f4988a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, c.width, c.height)

  // Glowing sunset sun
  const sun = ctx.createRadialGradient(450, 260, 12, 450, 260, 180)
  sun.addColorStop(0, '#fff4dc')
  sun.addColorStop(0.45, '#f6a08e')
  sun.addColorStop(1, 'rgba(246,160,142,0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, c.width, c.height)

  // Stylized geometric anime silhouette & crisp linework for edge/feature testing
  ctx.strokeStyle = '#fff5e8'
  ctx.lineWidth = 4
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.arc(320, 440, 90 + i * 36, Math.PI * 0.15, Math.PI * 1.45)
    ctx.stroke()
  }
  ctx.fillStyle = '#181e36'
  ctx.beginPath()
  ctx.moveTo(140, 840)
  ctx.quadraticCurveTo(210, 520, 320, 470)
  ctx.quadraticCurveTo(430, 520, 500, 840)
  ctx.closePath()
  ctx.fill()

  ctx.beginPath()
  ctx.arc(320, 385, 76, 0, Math.PI * 2)
  ctx.fillStyle = '#fdece2'
  ctx.fill()
  ctx.strokeStyle = '#242b47'
  ctx.lineWidth = 5
  ctx.stroke()

  // Eyes / highlights for real corner detection
  for (const ex of [292, 348]) {
    ctx.fillStyle = '#25325c'
    ctx.beginPath()
    ctx.ellipse(ex, 392, 12, 16, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff7e8'
    ctx.beginPath()
    ctx.arc(ex - 4, 386, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  return c.toDataURL('image/png')
}

async function loadRandomBoardSample() {
  const board = boards.value.find((b) => !b.aggregate)
  if (!board) return
  loadingSample.value = true
  try {
    const posts = await board.posts(['rating:general', 'order:random'], 6)
    for (const post of posts) {
      const candidate = post.files.sample || post.files.preview
      if (!candidate) continue
      const res = await fetch(candidate, { mode: 'cors' })
      if (!res.ok) continue
      const blob = await res.blob()
      if (blob.size > 0) {
        setSample(URL.createObjectURL(blob), `${board.label} #${post.id}`, true)
        return
      }
    }
  } catch {
    // Keep current sample if offline or CORS blocked.
  } finally {
    loadingSample.value = false
  }
}

function onPickFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  setSample(URL.createObjectURL(file), file.name || 'Local image', true)
}

function simulateSearch() {
  clearTimeout(simTimer)
  scanning.value = true
  simTimer = setTimeout(() => {
    scanning.value = false
  }, 2400)
}

// Intercept clipboard image paste on this kitchen page so testing never triggers real IQDB search.
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  const items = Array.from(event.clipboardData?.items ?? [])
  const imgItem = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'))
  const file = imgItem?.getAsFile()
  if (!file) return
  event.preventDefault()
  event.stopImmediatePropagation()
  setSample(URL.createObjectURL(file), 'Pasted image', true)
}, { capture: true })

onMounted(() => {
  setSample(makeProceduralSample(), 'Procedural sample')
  void loadRandomBoardSample()
})

onBeforeUnmount(() => {
  clearTimeout(simTimer)
  clearTimeout(copiedTimer)
  if (ownedObjectUrl) URL.revokeObjectURL(ownedObjectUrl)
})
</script>

<template>
  <article class="page scan-kitchen">
    <header class="page-header">
      <h1 class="page-title grad-type">Image search scan</h1>
      <div class="scan-actions">
        <button type="button" class="button button-tonal button-m" @click="simulateSearch">Simulate 2.4s search</button>
        <button type="button" class="button button-quiet button-m" :disabled="loadingSample" @click="loadRandomBoardSample">
          {{ loadingSample ? 'Loading…' : 'Random board post' }}
        </button>
        <button type="button" class="button button-quiet button-m" @click="fileInput?.click()">Pick image</button>
        <input ref="fileInput" type="file" :accept="SUPPORTED_IMAGE_ACCEPT" class="visually-hidden" @change="onPickFile">
      </div>
    </header>

    <p class="scan-note">
      Paste any image from clipboard (⌘V) or pick one to compare all four shaders locally without calling IQDB.
      Current image: <strong>{{ sampleLabel }}</strong>.
    </p>

    <div class="scan-controls">
      <div class="scan-control-row">
        <label class="scan-toggle">
          <span>Scanning</span>
          <StateSwitch v-model="scanning" :options="onOffOptions" size="s" />
        </label>
        <label class="scan-toggle">
          <span>Large tiles</span>
          <StateSwitch v-model="large" :options="onOffOptions" size="s" />
        </label>
        <div class="scan-control-actions">
          <button type="button" class="button button-quiet button-s" @click="copyParams">
            {{ copied ? 'Copied' : 'Copy numbers' }}
          </button>
          <button type="button" class="button button-quiet button-s" @click="resetParams">Reset</button>
        </div>
      </div>
      <div class="scan-sliders">
        <div class="scan-slider">
          <span>Intensity ({{ intensity }}%)</span>
          <RangeSlider v-model="intensity" :min="20" :max="180" :step="5" />
        </div>
        <div class="scan-slider">
          <span>Speed ({{ speed }}%)</span>
          <RangeSlider v-model="speed" :min="30" :max="220" :step="10" />
        </div>
        <div class="scan-slider">
          <span>Dot size ({{ dotSize.toFixed(1) }} px)</span>
          <RangeSlider v-model="dotSize" :min="3" :max="16" :step="0.5" />
        </div>
        <div class="scan-slider">
          <span>Dot contrast ({{ dotContrast }}%)</span>
          <RangeSlider v-model="dotContrast" :min="0" :max="200" :step="5" />
        </div>
        <div class="scan-slider">
          <span>Wave curve ({{ waveCurve }})</span>
          <RangeSlider v-model="waveCurve" :min="0" :max="100" :step="1" />
        </div>
        <div class="scan-slider">
          <span>Wave width ({{ waveWidth }}%)</span>
          <RangeSlider v-model="waveWidth" :min="25" :max="180" :step="5" />
        </div>
        <div class="scan-slider">
          <span>Refraction &amp; prism ({{ refraction }}%)</span>
          <RangeSlider v-model="refraction" :min="0" :max="250" :step="10" />
        </div>
        <div class="scan-slider">
          <span>Edge glow ({{ edges }}%)</span>
          <RangeSlider v-model="edges" :min="0" :max="250" :step="10" />
        </div>
        <div class="scan-slider">
          <span>Water damping ({{ waterDamping.toFixed(1) }}%)</span>
          <RangeSlider v-model="waterDamping" :min="84" :max="98.5" :step="0.5" />
        </div>
        <div class="scan-slider">
          <span>Water speed ({{ waterSpeed }})</span>
          <RangeSlider v-model="waterSpeed" :min="12" :max="49" :step="1" />
        </div>
        <div class="scan-slider">
          <span>Water force ({{ waterForce }}%)</span>
          <RangeSlider v-model="waterForce" :min="20" :max="200" :step="5" />
        </div>
        <div class="scan-slider">
          <span>Water brush ({{ waterBrush }}%)</span>
          <RangeSlider v-model="waterBrush" :min="40" :max="240" :step="10" />
        </div>
        <div class="scan-slider">
          <span>Water refraction ({{ waterRefract }}%)</span>
          <RangeSlider v-model="waterRefract" :min="0" :max="250" :step="10" />
        </div>
        <div class="scan-slider">
          <span>Water viscosity ({{ waterViscosity }}%)</span>
          <RangeSlider v-model="waterViscosity" :min="0" :max="100" :step="5" />
        </div>
        <div class="scan-slider">
          <span>Water screentone ({{ waterDots }}%)</span>
          <RangeSlider v-model="waterDots" :min="0" :max="150" :step="5" />
        </div>
      </div>
    </div>

    <div class="scan-grid" :class="{ 'is-large': large }">
      <section v-for="item in modes" :key="item.id" class="scan-card">
        <div class="scan-tile">
          <ImageSearchCanvas
            v-if="sampleUrl"
            :src="sampleUrl"
            :active="scanning"
            :mode="item.id"
            :intensity="intensity / 100"
            :speed="speed / 100"
            :dot-size="dotSize"
            :wave-curve="waveCurve / 1000"
            :wave-width="waveWidth / 100"
            :refraction="refraction / 100"
            :edges="edges / 100"
            :dot-contrast="dotContrast / 100"
            :water-damping="waterDamping / 100"
            :water-speed="waterSpeed / 100"
            :water-force="waterForce / 100"
            :water-brush="waterBrush / 100"
            :water-refract="waterRefract / 100"
            :water-viscosity="waterViscosity / 100"
            :water-dots="waterDots / 100"
          />
        </div>
        <div class="scan-copy">
          <h2>{{ item.title }}</h2>
          <p>{{ item.summary }}</p>
        </div>
      </section>
    </div>
  </article>
</template>

<style scoped>
.scan-kitchen {
  display: grid;
  gap: var(--space-4);
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.scan-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.scan-note {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.scan-note strong {
  color: hsl(var(--neutral-light));
}

.scan-controls {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-m);
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.scan-control-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
}

.scan-control-actions {
  display: flex;
  gap: var(--space-1);
  margin-inline-start: auto;
}

.scan-sliders {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--space-3) var(--space-4);
}

.scan-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--type-control-m);
  font-weight: 700;
  color: hsl(var(--neutral-light));
}

.scan-slider {
  display: grid;
  gap: var(--space-1);
  min-width: 11rem;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--text-muted));
}

.scan-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.scan-grid.is-large {
  grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr));
}

.scan-card {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-m);
  background: hsl(var(--surface) / 60%);
  box-shadow: var(--glass-edge);
}

.scan-tile {
  position: relative;
  width: 100%;
  max-height: 22rem;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: var(--fill-track);
  box-shadow: var(--glass-edge);
}

.scan-grid.is-large .scan-tile {
  max-height: 30rem;
}

.scan-copy {
  display: grid;
  gap: var(--space-1);
}

.scan-copy h2 {
  margin: 0;
  font-size: var(--type-control-l);
  font-weight: 700;
  color: hsl(var(--neutral-light));
}

.scan-copy p {
  margin: 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
</style>
