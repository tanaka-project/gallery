<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'

const props = defineProps<{
  open: boolean
  board: string
  postId: number
  imageUrl: string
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

// Natural dimensions of the loaded preview image.
const natW = ref(0)
const natH = ref(0)
const loaded = ref(false)
const loadError = ref('')

// Crop state in normalized image space:
// cx, cy = center of the circle in [0, 1] relative to (natW, natH)
// zoom = 1 means the circle fills min(natW, natH); maxZoom = 6.
const minZoom = 1
const maxZoom = 6
const cx = ref(0.5)
const cy = ref(0.5)
const zoom = ref(1)

const interacting = ref(false)
const saving = ref(false)
const error = ref('')

// Pointer tracking for drag + two-finger pinch.
const pointers = new Map<number, { x: number; y: number }>()
let pinchStartDist = 0
let pinchStartZoom = 1
let lastTap = 0
let pressedOutside = false

const stageSize = ref(280)
let resizeObserver: ResizeObserver | undefined

function measureStage() {
  if (!stage.value) return
  const rect = stage.value.getBoundingClientRect()
  if (rect.width > 0) stageSize.value = rect.width
}

// Circle diameter inside the square stage (leaves a breathing ring around the circle).
const circleRatio = 0.84
const circleDiameter = computed(() => stageSize.value * circleRatio)

// Rendered image size at current zoom so that at zoom=1, min(imgW, imgH) === circleDiameter.
const baseScale = computed(() => {
  if (!natW.value || !natH.value) return 1
  return circleDiameter.value / Math.min(natW.value, natH.value)
})

const renderedW = computed(() => natW.value * baseScale.value * zoom.value)
const renderedH = computed(() => natH.value * baseScale.value * zoom.value)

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
  applyInitialCrop()
}

function onImageError() {
  loaded.value = false
  loadError.value = 'Could not load this post preview.'
}

// Compute CSS transform for the stage image so (cx, cy) sits dead-center in the stage.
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

// Live mini preview CSS for any circular box of diameter `px`.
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
  if (pointers.size === 0) interacting.value = false
}

function onWheel(event: WheelEvent) {
  if (!loaded.value || saving.value) return
  event.preventDefault()
  const factor = Math.exp(-event.deltaY * 0.0025)
  setZoom(zoom.value * factor)
}

function onStageKeydown(event: KeyboardEvent) {
  if (!loaded.value || saving.value) return
  const step = event.shiftKey ? 0.01 : 0.04
  switch (event.key) {
    case 'ArrowLeft':
      event.preventDefault()
      cx.value -= step / zoom.value
      clampCenter()
      break
    case 'ArrowRight':
      event.preventDefault()
      cx.value += step / zoom.value
      clampCenter()
      break
    case 'ArrowUp':
      event.preventDefault()
      cy.value -= step / zoom.value
      clampCenter()
      break
    case 'ArrowDown':
      event.preventDefault()
      cy.value += step / zoom.value
      clampCenter()
      break
    case '+':
    case '=':
      event.preventDefault()
      setZoom(zoom.value * 1.15)
      break
    case '-':
    case '_':
      event.preventDefault()
      setZoom(zoom.value / 1.15)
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
    await nextTick()
    if (dialog.value && !dialog.value.open) dialog.value.showModal()
    measureStage()
    if (stage.value && !resizeObserver) {
      resizeObserver = new ResizeObserver(measureStage)
      resizeObserver.observe(stage.value)
    }
  } else {
    if (dialog.value?.open) dialog.value.close()
    resizeObserver?.disconnect()
    resizeObserver = undefined
    mounted.value = false
  }
}, { immediate: true })

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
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
        <h2 class="dialog-title">Profile picture</h2>
        <button type="button" class="button button-quiet button-s" :disabled="saving" @click="emit('close')">Cancel</button>
      </header>

      <div
        ref="stage"
        class="crop-stage"
        :class="{ 'is-dragging': interacting, 'is-loaded': loaded }"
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
          v-if="imageUrl"
          class="crop-image"
          :src="imageUrl"
          alt=""
          draggable="false"
          :style="stageImageStyle"
          @load="onImageLoad"
          @error="onImageError"
        >
        <div v-if="!loaded && !loadError" class="crop-loading">
          <Loader size="1.5rem" />
        </div>
        <div class="crop-ring" :style="{ width: `${circleRatio * 100}%`, height: `${circleRatio * 100}%` }" aria-hidden="true">
          <span class="crop-grid" />
        </div>
      </div>

      <p v-if="loadError" class="notice notice-error" role="alert">{{ loadError }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <div class="crop-controls">
        <div class="zoom-row">
          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom out"
            :disabled="!loaded || saving || zoom <= minZoom + 0.01"
            @click="setZoom(zoom / 1.2)"
          >−</button>
          <input
            class="zoom-slider"
            type="range"
            :min="minZoom"
            :max="maxZoom"
            step="0.01"
            :value="zoom"
            aria-label="Zoom"
            :disabled="!loaded || saving"
            @input="setZoom(Number(($event.target as HTMLInputElement).value))"
          >
          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom in"
            :disabled="!loaded || saving || zoom >= maxZoom - 0.01"
            @click="setZoom(zoom * 1.2)"
          >+</button>
        </div>

        <div class="preview-bar">
          <div class="preview-samples" aria-hidden="true">
            <span class="preview-dot preview-dot-l">
              <img v-if="loaded" :src="imageUrl" alt="" :style="previewStyle(44)">
            </span>
            <span class="preview-dot preview-dot-m">
              <img v-if="loaded" :src="imageUrl" alt="" :style="previewStyle(28)">
            </span>
            <span class="preview-name">{{ auth.username }}</span>
          </div>
          <button
            type="button"
            class="button button-quiet button-s"
            :disabled="!loaded || saving || (zoom === 1 && Math.abs(cx - 0.5) < 0.002 && Math.abs(cy - 0.5) < 0.002)"
            @click="resetCrop"
          >
            Reset
          </button>
        </div>
      </div>

      <footer class="dialog-actions">
        <button
          type="button"
          class="button button-primary button-l save-button"
          :disabled="!loaded || saving"
          @click="save"
        >
          <Loader v-if="saving" size="1rem" />
          <span>{{ saving ? 'Saving…' : 'Save profile picture' }}</span>
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.avatar-crop-dialog {
  width: min(24rem, calc(100vw - 2 * var(--space-4)));
  max-height: calc(100dvh - 2 * var(--space-4));
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-l);
  color: hsl(var(--neutral-light));
  overflow: auto;
}

.avatar-crop-dialog::backdrop {
  background: hsl(var(--background) / 68%);
  backdrop-filter: blur(8px);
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

.dialog-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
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
  pointer-events: none;
  box-shadow:
    0 0 0 9999px hsl(var(--background) / 72%),
    inset 0 0 0 1.5px hsl(var(--primary-light) / 75%);
  transition: box-shadow 180ms ease;
}

.crop-stage.is-dragging .crop-ring {
  box-shadow:
    0 0 0 9999px hsl(var(--background) / 62%),
    inset 0 0 0 2px hsl(var(--primary-light));
}

/* Subtle rule-of-thirds guides that fade in only while positioning. */
.crop-grid {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  opacity: 0;
  transition: opacity 160ms ease;
  background-image:
    linear-gradient(to right, transparent 33.2%, hsl(var(--neutral-light) / 28%) 33.3%, transparent 33.8%, transparent 66.2%, hsl(var(--neutral-light) / 28%) 66.7%, transparent 67.2%),
    linear-gradient(to bottom, transparent 33.2%, hsl(var(--neutral-light) / 28%) 33.3%, transparent 33.8%, transparent 66.2%, hsl(var(--neutral-light) / 28%) 66.7%, transparent 67.2%);
}

.crop-stage.is-dragging .crop-grid {
  opacity: 1;
}

.crop-controls {
  display: grid;
  gap: var(--space-3);
}

.zoom-row {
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

.zoom-slider {
  flex: 1;
  min-width: 0;
  accent-color: hsl(var(--primary-light));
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

.save-button {
  width: 100%;
  justify-content: center;
  gap: var(--space-2);
}

@media (prefers-reduced-motion: reduce) {
  .crop-image,
  .crop-ring,
  .crop-grid {
    transition: none;
  }
}
</style>
