<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'

const props = defineProps<{
  open: boolean
  board: string
  postId: number
  imageUrl: string
  /** Full-resolution image URL; loaded in the background so tight zooms stay razor sharp. */
  fullUrl?: string
  initialCrop?: AvatarCrop | null
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const auth = useAuthStore()
const dialog = ref<HTMLDialogElement>()
const stage = ref<HTMLElement>()
const mounted = ref(false)

// Active displayed URL starts with imageUrl (usually already cached) and upgrades
// seamlessly to fullUrl once the original finishes loading.
const activeSrc = ref('')
const usingFull = ref(false)
const natW = ref(0)
const natH = ref(0)
const loaded = ref(false)
const loadError = ref('')

// Normalized crop state:
// cx, cy = center of the circle in [0, 1] relative to (natW, natH)
// zoom = 1 means the circle fills min(natW, natH); maxZoom = 6.
const minZoom = 1
const maxZoom = 6
const cx = ref(0.5)
const cy = ref(0.5)
const zoom = ref(1)

const interacting = ref(false)
const afLocked = ref(false)
const shutterFlash = ref(false)
const saving = ref(false)
const error = ref('')

let afTimer: ReturnType<typeof setTimeout> | undefined
let flashTimer: ReturnType<typeof setTimeout> | undefined
let fullPreloader: HTMLImageElement | undefined
let hasAppliedInitial = false

// Stage pointer tracking for drag + two-finger pinch.
const pointers = new Map<number, { x: number; y: number }>()
let pinchStartDist = 0
let pinchStartZoom = 1
let lastTap = 0
let pressedOutside = false

// Optical zoom ring drag state.
let dialPointerId: number | null = null
let dialStartX = 0
let dialStartZoom = 1

const stageSize = ref(300)
let resizeObserver: ResizeObserver | undefined

function measureStage() {
  if (!stage.value) return
  const rect = stage.value.getBoundingClientRect()
  if (rect.width > 0) stageSize.value = rect.width
}

const circleRatio = 0.82
const circleDiameter = computed(() => stageSize.value * circleRatio)

const baseScale = computed(() => {
  if (!natW.value || !natH.value) return 1
  return circleDiameter.value / Math.min(natW.value, natH.value)
})

const renderedW = computed(() => natW.value * baseScale.value * zoom.value)
const renderedH = computed(() => natH.value * baseScale.value * zoom.value)

const cropPixels = computed(() => {
  if (!natW.value || !natH.value) return 0
  return Math.max(1, Math.round(Math.min(natW.value, natH.value) / zoom.value))
})

const zoomLabel = computed(() => `${zoom.value.toFixed(1)}×`)

const afStatus = computed(() => {
  if (saving.value) return 'SNAP'
  if (interacting.value) return 'TRACK'
  if (afLocked.value) return 'LOCK'
  return 'AF-S'
})

const isDefaultFrame = computed(() =>
  zoom.value <= minZoom + 0.005 && Math.abs(cx.value - 0.5) < 0.002 && Math.abs(cy.value - 0.5) < 0.002
)

// Logarithmic dial offset so zooming feels evenly weighted from 1× to 6×.
const dialProgress = computed(() => Math.log(zoom.value / minZoom) / Math.log(maxZoom / minZoom))
const dialTrackOffset = computed(() => -dialProgress.value * 240)

function triggerAfLock() {
  clearTimeout(afTimer)
  afLocked.value = true
  afTimer = setTimeout(() => {
    afLocked.value = false
  }, 520)
}

function clampCenter() {
  if (!natW.value || !natH.value) return
  const minDim = Math.min(natW.value, natH.value)
  const side = minDim / zoom.value
  const halfX = (side / 2) / natW.value
  const halfY = (side / 2) / natH.value
  cx.value = Math.min(1 - halfX, Math.max(halfX, cx.value))
  cy.value = Math.min(1 - halfY, Math.max(halfY, cy.value))
}

function applyInitialCrop() {
  if (!natW.value || !natH.value) return
  const initial = props.initialCrop
  if (initial && initial.size >= 0.05 && initial.size <= 1) {
    zoom.value = Math.min(maxZoom, Math.max(minZoom, 1 / initial.size))
    const minDim = Math.min(natW.value, natH.value)
    const side = initial.size * minDim
    cx.value = initial.x + (side / 2) / natW.value
    cy.value = initial.y + (side / 2) / natH.value
  } else {
    zoom.value = 1
    cx.value = 0.5
    cy.value = 0.5
  }
  clampCenter()
}

function resetCrop() {
  zoom.value = 1
  cx.value = 0.5
  cy.value = 0.5
  clampCenter()
  triggerAfLock()
}

function setZoom(next: number) {
  zoom.value = Math.min(maxZoom, Math.max(minZoom, next))
  clampCenter()
}

function onImageLoad(event: Event) {
  const img = event.target as HTMLImageElement
  natW.value = img.naturalWidth
  natH.value = img.naturalHeight
  loaded.value = true
  loadError.value = ''
  measureStage()
  if (!hasAppliedInitial) {
    hasAppliedInitial = true
    applyInitialCrop()
  } else {
    // Upgrading from sample -> full keeps the exact normalized (cx, cy, zoom).
    clampCenter()
  }
}

function onImageError() {
  if (usingFull.value && props.imageUrl && activeSrc.value !== props.imageUrl) {
    usingFull.value = false
    activeSrc.value = props.imageUrl
    return
  }
  loaded.value = false
  loadError.value = 'Could not load this post preview.'
}

function startFullPreload() {
  if (fullPreloader) {
    fullPreloader.onload = null
    fullPreloader.onerror = null
    fullPreloader = undefined
  }
  const targetFull = props.fullUrl?.trim()
  if (!targetFull || targetFull === activeSrc.value) {
    usingFull.value = Boolean(targetFull && targetFull === activeSrc.value)
    return
  }
  const loader = new Image()
  loader.decoding = 'async'
  loader.onload = () => {
    if (!props.open || fullPreloader !== loader) return
    usingFull.value = true
    activeSrc.value = targetFull
  }
  loader.onerror = () => {
    if (fullPreloader === loader) fullPreloader = undefined
  }
  fullPreloader = loader
  loader.src = targetFull
}

const stageImageStyle = computed(() => {
  if (!loaded.value || !natW.value || !natH.value) return {}
  const w = renderedW.value
  const h = renderedH.value
  const tx = stageSize.value / 2 - cx.value * w
  const ty = stageSize.value / 2 - cy.value * h
  return {
    width: `${w}px`,
    height: `${h}px`,
    transform: `translate3d(${tx}px, ${ty}px, 0)`
  }
})

function previewStyle(px: number) {
  if (!loaded.value || !natW.value || !natH.value) return {}
  const scale = (px / Math.min(natW.value, natH.value)) * zoom.value
  const w = natW.value * scale
  const h = natH.value * scale
  const tx = px / 2 - cx.value * w
  const ty = px / 2 - cy.value * h
  return {
    width: `${w}px`,
    height: `${h}px`,
    transform: `translate3d(${tx}px, ${ty}px, 0)`
  }
}

function currentCropPayload(): AvatarCrop {
  const minDim = Math.min(natW.value, natH.value)
  const size = Math.min(1, Math.max(0.05, 1 / zoom.value))
  const side = size * minDim
  const x = Math.min(1, Math.max(0, cx.value - (side / 2) / natW.value))
  const y = Math.min(1, Math.max(0, cy.value - (side / 2) / natH.value))
  return {
    x: Number(x.toFixed(6)),
    y: Number(y.toFixed(6)),
    size: Number(size.toFixed(6))
  }
}

function onPointerDown(event: PointerEvent) {
  if (!loaded.value || saving.value) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  interacting.value = true

  if (pointers.size === 2) {
    const pts = Array.from(pointers.values())
    pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1
    pinchStartZoom = zoom.value
  } else if (pointers.size === 1) {
    const now = Date.now()
    if (now - lastTap < 280) {
      resetCrop()
      lastTap = 0
    } else {
      lastTap = now
    }
  }
}

function onPointerMove(event: PointerEvent) {
  if (!pointers.has(event.pointerId) || !loaded.value) return
  const prev = pointers.get(event.pointerId)!
  const curr = { x: event.clientX, y: event.clientY }
  pointers.set(event.pointerId, curr)

  if (pointers.size === 1) {
    const dx = curr.x - prev.x
    const dy = curr.y - prev.y
    if (renderedW.value > 0 && renderedH.value > 0) {
      cx.value -= dx / renderedW.value
      cy.value -= dy / renderedH.value
      clampCenter()
    }
  } else if (pointers.size === 2) {
    const pts = Array.from(pointers.values())
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
    if (pinchStartDist > 0) {
      setZoom(pinchStartZoom * (dist / pinchStartDist))
    }
  }
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId)
  if (pointers.size < 2) pinchStartDist = 0
  if (pointers.size === 0) {
    interacting.value = false
    triggerAfLock()
  }
}

function onWheel(event: WheelEvent) {
  if (!loaded.value || saving.value) return
  event.preventDefault()
  const factor = Math.exp(-event.deltaY * 0.0025)
  setZoom(zoom.value * factor)
  triggerAfLock()
}

// Knurled lens dial interactions.
function onDialDown(event: PointerEvent) {
  if (!loaded.value || saving.value) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  dialPointerId = event.pointerId
  dialStartX = event.clientX
  dialStartZoom = zoom.value
  interacting.value = true
}

function onDialMove(event: PointerEvent) {
  if (dialPointerId !== event.pointerId) return
  const dx = event.clientX - dialStartX
  // Dragging right zooms in, left zooms out, log-scaled.
  setZoom(dialStartZoom * Math.exp(dx * 0.0085))
}

function onDialUp(event: PointerEvent) {
  if (dialPointerId !== event.pointerId) return
  dialPointerId = null
  interacting.value = false
  triggerAfLock()
}

function onDialKeydown(event: KeyboardEvent) {
  if (!loaded.value || saving.value) return
  const step = event.shiftKey ? 1.05 : 1.18
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault()
    setZoom(zoom.value * step)
    triggerAfLock()
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    event.preventDefault()
    setZoom(zoom.value / step)
    triggerAfLock()
  } else if (event.key === 'Home') {
    event.preventDefault()
    setZoom(minZoom)
    triggerAfLock()
  } else if (event.key === 'End') {
    event.preventDefault()
    setZoom(maxZoom)
    triggerAfLock()
  }
}

function onStageKeydown(event: KeyboardEvent) {
  if (!loaded.value || saving.value) return
  const step = event.shiftKey ? 0.01 : 0.04
  switch (event.key) {
    case 'ArrowLeft':
      event.preventDefault()
      cx.value -= step / zoom.value
      clampCenter()
      triggerAfLock()
      break
    case 'ArrowRight':
      event.preventDefault()
      cx.value += step / zoom.value
      clampCenter()
      triggerAfLock()
      break
    case 'ArrowUp':
      event.preventDefault()
      cy.value -= step / zoom.value
      clampCenter()
      triggerAfLock()
      break
    case 'ArrowDown':
      event.preventDefault()
      cy.value += step / zoom.value
      clampCenter()
      triggerAfLock()
      break
    case '+':
    case '=':
      event.preventDefault()
      setZoom(zoom.value * 1.15)
      triggerAfLock()
      break
    case '-':
    case '_':
      event.preventDefault()
      setZoom(zoom.value / 1.15)
      triggerAfLock()
      break
    case '0':
      event.preventDefault()
      resetCrop()
      break
  }
}

async function save() {
  if (!loaded.value || saving.value) return
  saving.value = true
  error.value = ''
  clearTimeout(flashTimer)
  shutterFlash.value = true
  flashTimer = setTimeout(() => {
    shutterFlash.value = false
  }, 190)

  try {
    await auth.setAvatar(props.board, props.postId, currentCropPayload())
    emit('saved')
    emit('close')
  } catch (reason) {
    error.value = (reason as Error).message || 'Could not save profile picture.'
  } finally {
    saving.value = false
  }
}

function outside(event: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (event.target !== dialog.value || !box) return false
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

function backdropClick(event: MouseEvent) {
  if (pressedOutside && outside(event) && !saving.value) emit('close')
  pressedOutside = false
}

watch(() => props.open, async (isOpen) => {
  if (isOpen) {
    mounted.value = true
    error.value = ''
    loadError.value = ''
    loaded.value = false
    hasAppliedInitial = false
    usingFull.value = Boolean(props.fullUrl && props.fullUrl === props.imageUrl)
    activeSrc.value = props.imageUrl || props.fullUrl || ''
    await nextTick()
    if (dialog.value && !dialog.value.open) dialog.value.showModal()
    measureStage()
    if (stage.value && !resizeObserver) {
      resizeObserver = new ResizeObserver(measureStage)
      resizeObserver.observe(stage.value)
    }
    startFullPreload()
  } else {
    if (dialog.value?.open) dialog.value.close()
    resizeObserver?.disconnect()
    resizeObserver = undefined
    if (fullPreloader) {
      fullPreloader.onload = null
      fullPreloader.onerror = null
      fullPreloader = undefined
    }
    clearTimeout(afTimer)
    clearTimeout(flashTimer)
    mounted.value = false
  }
}, { immediate: true })

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  clearTimeout(afTimer)
  clearTimeout(flashTimer)
  if (fullPreloader) {
    fullPreloader.onload = null
    fullPreloader.onerror = null
  }
})
</script>

<template>
  <dialog
    ref="dialog"
    class="avatar-crop-dialog popover glass-rim"
    aria-label="Frame profile picture"
    @cancel.prevent="!saving && emit('close')"
    @pointerdown="pressedOutside = outside($event)"
    @click="backdropClick"
  >
    <div v-if="mounted" class="dialog-body">
      <header class="dialog-header">
        <div class="dialog-heading">
          <h2 class="dialog-title">Frame avatar</h2>
          <span class="dialog-post-id">#{{ postId }}</span>
        </div>
        <button type="button" class="button button-quiet button-s" :disabled="saving" @click="emit('close')">Cancel</button>
      </header>

      <div
        ref="stage"
        class="crop-stage"
        :class="{
          'is-dragging': interacting,
          'is-locked': afLocked,
          'is-saving': saving,
          'is-loaded': loaded
        }"
        tabindex="0"
        role="application"
        aria-label="Drag to reposition, scroll or pinch to zoom, arrow keys to nudge"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @wheel="onWheel"
        @keydown="onStageKeydown"
      >
        <img
          v-if="activeSrc"
          class="crop-image"
          :src="activeSrc"
          alt=""
          draggable="false"
          :style="stageImageStyle"
          @load="onImageLoad"
          @error="onImageError"
        >
        <div v-if="!loaded && !loadError" class="crop-loading">
          <Loader size="1.5rem" />
        </div>

        <!-- Circular aperture mask + focus reticle -->
        <div class="crop-ring" :style="{ width: `${circleRatio * 100}%`, height: `${circleRatio * 100}%` }" aria-hidden="true">
          <span class="crop-grid" />
          <span class="reticle-cross" />
          <span class="shutter-flash" :class="{ 'is-flashing': shutterFlash }" />
        </div>

        <!-- Camera viewfinder brackets + HUD -->
        <div class="vf-hud" aria-hidden="true">
          <span class="vf-corner vf-tl" />
          <span class="vf-corner vf-tr" />
          <span class="vf-corner vf-bl" />
          <span class="vf-corner vf-br" />

          <div class="vf-row vf-top">
            <span class="vf-chip">
              <span class="vf-dot" :class="{ 'is-lit': usingFull }" />
              <span>{{ afStatus }}</span>
            </span>
            <span class="vf-chip vf-num">{{ zoomLabel }}</span>
          </div>

          <div class="vf-row vf-bottom">
            <span v-if="cropPixels" class="vf-chip vf-num">{{ cropPixels }} × {{ cropPixels }}</span>
            <span class="vf-chip">{{ usingFull ? 'Full' : 'Sample' }}</span>
          </div>
        </div>
      </div>

      <p v-if="loadError" class="notice notice-error" role="alert">{{ loadError }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <!-- Tactile optical lens ring -->
      <div class="crop-controls">
        <div class="lens-bar">
          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom out"
            :disabled="!loaded || saving || zoom <= minZoom + 0.01"
            @click="setZoom(zoom / 1.22); triggerAfLock()"
          >−</button>

          <div
            class="lens-dial"
            role="slider"
            tabindex="0"
            aria-label="Zoom lens"
            :aria-valuemin="minZoom"
            :aria-valuemax="maxZoom"
            :aria-valuenow="Number(zoom.toFixed(2))"
            :aria-valuetext="zoomLabel"
            @pointerdown="onDialDown"
            @pointermove="onDialMove"
            @pointerup="onDialUp"
            @pointercancel="onDialUp"
            @wheel="onWheel"
            @keydown="onDialKeydown"
          >
            <div class="lens-ticks" :style="{ backgroundPosition: `calc(50% + ${dialTrackOffset}px) 50%` }" />
            <span class="lens-needle" aria-hidden="true" />
          </div>

          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom in"
            :disabled="!loaded || saving || zoom >= maxZoom - 0.01"
            @click="setZoom(zoom * 1.22); triggerAfLock()"
          >+</button>
        </div>

        <div class="preview-bar">
          <div class="preview-samples" aria-hidden="true">
            <span class="preview-dot preview-dot-l">
              <img v-if="loaded" :src="activeSrc" alt="" :style="previewStyle(44)">
            </span>
            <span class="preview-dot preview-dot-m">
              <img v-if="loaded" :src="activeSrc" alt="" :style="previewStyle(28)">
            </span>
            <span class="preview-name">{{ auth.username }}</span>
          </div>
          <button
            type="button"
            class="button button-quiet button-s"
            :disabled="!loaded || saving || isDefaultFrame"
            @click="resetCrop"
          >
            Reset
          </button>
        </div>
      </div>

      <footer class="dialog-actions">
        <button
          type="button"
          class="button button-primary button-l shutter-button"
          :disabled="!loaded || saving"
          @click="save"
        >
          <Loader v-if="saving" size="1rem" />
          <svg v-else class="shutter-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3.5" />
            <path d="m14.3 8 3.6 6.2M9.7 8h7.2M7.4 12l3.6-6.2M9.7 16 6.1 9.8M14.3 16H7.1M16.6 12 13 18.2" />
          </svg>
          <span>{{ saving ? 'Developing…' : 'Snap & save' }}</span>
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.avatar-crop-dialog {
  width: min(25rem, calc(100vw - 2 * var(--space-4)));
  max-height: calc(100dvh - 2 * var(--space-4));
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-l);
  color: hsl(var(--neutral-light));
  overflow: auto;
}

.avatar-crop-dialog::backdrop {
  background: hsl(var(--background) / 72%);
  backdrop-filter: blur(10px);
}

.dialog-body {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.dialog-heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.dialog-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.dialog-post-id {
  font-size: var(--type-meta);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--text-muted));
}

.crop-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-m);
  overflow: hidden;
  background: hsl(var(--background));
  touch-action: none;
  user-select: none;
  cursor: grab;
  outline: none;
}

.crop-stage.is-dragging {
  cursor: grabbing;
}

.crop-stage:focus-visible {
  box-shadow: 0 0 0 2px hsl(var(--primary-light));
}

.crop-image {
  position: absolute;
  top: 0;
  left: 0;
  max-width: none;
  max-height: none;
  pointer-events: none;
  will-change: transform;
  opacity: 0;
  transition: opacity 160ms ease;
}

.crop-stage.is-loaded .crop-image {
  opacity: 1;
}

.crop-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.crop-ring {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: 50%;
  overflow: hidden;
  pointer-events: none;
  box-shadow:
    0 0 0 9999px hsl(var(--background) / 74%),
    inset 0 0 0 1.5px hsl(var(--neutral-light) / 42%);
  transition: box-shadow 180ms ease;
}

.crop-stage.is-dragging .crop-ring {
  box-shadow:
    0 0 0 9999px hsl(var(--background) / 60%),
    inset 0 0 0 1.5px hsl(var(--primary-light) / 88%);
}

.crop-stage.is-locked .crop-ring {
  box-shadow:
    0 0 0 9999px hsl(var(--background) / 72%),
    inset 0 0 0 2px hsl(var(--primary-light)),
    0 0 1rem hsl(var(--primary-light) / 35%);
}

.crop-grid {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  opacity: 0;
  transition: opacity 160ms ease;
  background-image:
    linear-gradient(to right, transparent 33.2%, hsl(var(--neutral-light) / 26%) 33.3%, transparent 33.8%, transparent 66.2%, hsl(var(--neutral-light) / 26%) 66.7%, transparent 67.2%),
    linear-gradient(to bottom, transparent 33.2%, hsl(var(--neutral-light) / 26%) 33.3%, transparent 33.8%, transparent 66.2%, hsl(var(--neutral-light) / 26%) 66.7%, transparent 67.2%);
}

.crop-stage.is-dragging .crop-grid {
  opacity: 1;
}

/* Center rangefinder crosshair */
.reticle-cross {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 1.5rem;
  height: 1.5rem;
  opacity: 0.35;
  transition: opacity 160ms ease, transform 160ms ease;
}

.reticle-cross::before,
.reticle-cross::after {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  background: hsl(var(--neutral-light));
}

.reticle-cross::before { width: 100%; height: 1px; }
.reticle-cross::after { width: 1px; height: 100%; }

.crop-stage.is-dragging .reticle-cross {
  opacity: 0.85;
  transform: scale(1.12);
}

.crop-stage.is-locked .reticle-cross {
  opacity: 0.95;
  transform: scale(0.9);
}

.crop-stage.is-locked .reticle-cross::before,
.crop-stage.is-locked .reticle-cross::after {
  background: hsl(var(--primary-light));
}

/* Lick Click shutter flash */
.shutter-flash {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: hsl(var(--neutral-light));
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease-out;
}

.shutter-flash.is-flashing {
  opacity: 0.82;
  transition: none;
}

/* Viewfinder corner brackets & HUD readouts */
.vf-hud {
  position: absolute;
  inset: var(--space-2);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.vf-corner {
  position: absolute;
  width: 0.75rem;
  height: 0.75rem;
  border-color: hsl(var(--neutral-light) / 48%);
  border-style: solid;
  border-width: 0;
  transition: border-color 160ms ease, transform 160ms ease;
}

.vf-tl { top: 0; left: 0; border-top-width: 1.5px; border-left-width: 1.5px; border-top-left-radius: 3px; }
.vf-tr { top: 0; right: 0; border-top-width: 1.5px; border-right-width: 1.5px; border-top-right-radius: 3px; }
.vf-bl { bottom: 0; left: 0; border-bottom-width: 1.5px; border-left-width: 1.5px; border-bottom-left-radius: 3px; }
.vf-br { bottom: 0; right: 0; border-bottom-width: 1.5px; border-right-width: 1.5px; border-bottom-right-radius: 3px; }

.crop-stage.is-dragging .vf-corner,
.crop-stage.is-locked .vf-corner {
  border-color: hsl(var(--primary-light));
}

.crop-stage.is-locked .vf-tl { transform: translate(2px, 2px); }
.crop-stage.is-locked .vf-tr { transform: translate(-2px, 2px); }
.crop-stage.is-locked .vf-bl { transform: translate(2px, -2px); }
.crop-stage.is-locked .vf-br { transform: translate(-2px, -2px); }

.vf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-1) var(--space-2);
}

.vf-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--neutral-light) / 78%);
  text-shadow: 0 1px 4px hsl(var(--background) / 90%);
}

.vf-num {
  font-variant-numeric: tabular-nums;
}

.vf-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.4px hsl(var(--text-muted));
}

.vf-dot.is-lit {
  background: radial-gradient(circle at 50% 35%, hsl(var(--lux)), hsl(var(--primary-dark)));
  box-shadow: 0 0 0.4rem hsl(var(--primary-dark) / 75%);
}

/* Optical zoom lens dial */
.crop-controls {
  display: grid;
  gap: var(--space-3);
}

.lens-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.zoom-step {
  width: var(--size-s);
  padding: 0;
  font-size: 1.05rem;
  flex: none;
}

.lens-dial {
  position: relative;
  flex: 1;
  min-width: 0;
  height: var(--size-m);
  border-radius: var(--radius-s);
  background: var(--fill-track);
  overflow: hidden;
  touch-action: none;
  user-select: none;
  cursor: grab;
  outline: none;
  mask-image: linear-gradient(to right, transparent, black 14%, black 86%, transparent);
}

.lens-dial:active {
  cursor: grabbing;
}

.lens-dial:focus-visible {
  box-shadow: inset 0 0 0 1.5px hsl(var(--primary-light));
}

.lens-ticks {
  position: absolute;
  inset: 0;
  background-image:
    repeating-linear-gradient(
      to right,
      hsl(var(--neutral-light) / 55%) 0 1.5px,
      transparent 1.5px 40px
    ),
    repeating-linear-gradient(
      to right,
      hsl(var(--neutral-light) / 26%) 0 1px,
      transparent 1px 8px
    );
  background-size: 40px 58%, 8px 34%;
  background-repeat: repeat-x;
}

.lens-needle {
  position: absolute;
  top: 0.25rem;
  bottom: 0.25rem;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  border-radius: 1px;
  background: hsl(var(--primary-light));
  box-shadow: 0 0 0.5rem hsl(var(--primary-light) / 70%);
  pointer-events: none;
}

.preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-m);
  background: var(--fill-tonal);
}

.preview-samples {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.preview-dot {
  position: relative;
  display: block;
  border-radius: 50%;
  overflow: hidden;
  background: hsl(var(--background));
  flex: none;
}

.preview-dot-l {
  width: 44px;
  height: 44px;
}

.preview-dot-m {
  width: 28px;
  height: 28px;
}

.preview-dot img {
  position: absolute;
  top: 0;
  left: 0;
  max-width: none;
  max-height: none;
}

.preview-name {
  font-size: var(--type-control-m);
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dialog-actions {
  display: grid;
}

.shutter-button {
  width: 100%;
  justify-content: center;
  gap: var(--space-2);
}

.shutter-icon {
  width: 1.2em;
  height: 1.2em;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@media (prefers-reduced-motion: reduce) {
  .crop-image,
  .crop-ring,
  .crop-grid,
  .reticle-cross,
  .vf-corner,
  .shutter-flash {
    transition: none;
  }

  .shutter-flash.is-flashing {
    opacity: 0;
  }
}
</style>
