<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useAuthStore, type AvatarCrop } from '@/stores/auth'
import { devMode } from '@/modules/devMode'
import { inspection, type Preview, type Mode } from '@/modules/nakata'
import { tanakaRequest } from '@/modules/tanakaApi'
import { createWheelDetector } from '@/modules/imageWheel'
import { reduceMotion } from '@/modules/interfaceSettings'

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
const closing = ref(false)
const waking = ref(false)
let closeTimer: ReturnType<typeof setTimeout> | undefined
let wakeTimer: ReturnType<typeof setTimeout> | undefined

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

// Glided log2(zoom) for the glowing optical scale & rotating aperture ring (like ZoomDial).
const shownLog = ref(0)
let glideFrame = 0
let glideLast = 0

function stepGlide(time: number) {
  const target = Math.log2(zoom.value)
  const dt = glideLast ? time - glideLast : 16
  glideLast = time
  shownLog.value += (target - shownLog.value) * (1 - Math.exp(-dt / 65))
  if (Math.abs(target - shownLog.value) > 0.0015) {
    glideFrame = requestAnimationFrame(stepGlide)
  } else {
    shownLog.value = target
    glideFrame = 0
    glideLast = 0
  }
}

watch(zoom, (val) => {
  if (reduceMotion()) {
    shownLog.value = Math.log2(val)
    return
  }
  if (!glideFrame) glideFrame = requestAnimationFrame(stepGlide)
})

const interacting = ref(false)
const afLocked = ref(false)
const shutterFlash = ref(false)
const saving = ref(false)
const error = ref('')

// Subtle optical viewfinder parallax & glass lens sheen (purely visual; never moves crop coords).
const lookX = ref(0)
const lookY = ref(0)
const hoveringStage = ref(false)
const lensSheenStyle = computed(() => {
  const gx = 50 - lookX.value * 28
  const gy = 50 - lookY.value * 28
  return {
    background: `radial-gradient(circle at ${gx}% ${gy}%, hsl(var(--lux) / 14%), hsl(var(--primary-light) / 4%) 32%, transparent 62%)`
  }
})
const hudParallaxStyle = computed(() => {
  if (reduceMotion()) return {}
  return {
    transform: `translate3d(${(lookX.value * 3.5).toFixed(2)}px, ${(lookY.value * 3.5).toFixed(2)}px, 0)`
  }
})

function onStageHover(event: PointerEvent) {
  if (reduceMotion() || event.pointerType === 'touch' || !stage.value) return
  const rect = stage.value.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  hoveringStage.value = true
  const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1
  const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1
  lookX.value = Math.max(-1, Math.min(1, nx))
  lookY.value = Math.max(-1, Math.min(1, ny))
}

function onStageLeave() {
  hoveringStage.value = false
  lookX.value = 0
  lookY.value = 0
}

let afTimer: ReturnType<typeof setTimeout> | undefined
let flashTimer: ReturnType<typeof setTimeout> | undefined
let fullPreloader: HTMLImageElement | undefined
let hasAppliedInitial = false

// Stage pointer tracking for drag + two-finger pinch.
const pointers = new Map<number, { x: number; y: number }>()
let pinchStartDist = 0
let pinchStartZoom = 1
type Tap = { x: number; y: number; time: number }
let tapStart: Tap | undefined
let lastTap: Tap | undefined
let pressedOutside = false

// Optical zoom ring drag state.
let dialPointerId: number | null = null
let dialStartX = 0
let dialStartZoom = 1

const stageSize = ref(320)
let resizeObserver: ResizeObserver | undefined

function measureStage() {
  if (!stage.value) return
  const rect = stage.value.getBoundingClientRect()
  if (rect.width > 0) stageSize.value = rect.width
}

// Crop circle covers 80% of the square viewfinder (radius = 120 in a 300×300 viewBox).
const circleRatio = 0.8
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

// Zoom at which the cropped square equals 256×256 native pixels (1:1 avatar output).
const nativeZoom = computed(() => {
  if (!natW.value || !natH.value) return undefined
  const z = Math.min(natW.value, natH.value) / 256
  return z > 1.05 && z <= maxZoom ? z : undefined
})

const isNearNative = computed(() => {
  const n = nativeZoom.value
  return Boolean(n && Math.abs(Math.log2(zoom.value / n)) < 0.06)
})

const zoomLabel = computed(() => `${zoom.value.toFixed(1)}×`)
const focalLabel = computed(() => `${Math.round(35 * zoom.value)}mm`)

const afStatus = computed(() => {
  if (saving.value) return 'SNAP'
  if (interacting.value) return 'TRACK'
  if (afLocked.value) return 'LOCK'
  return 'AF-S'
})

const isDefaultFrame = computed(() =>
  zoom.value <= minZoom + 0.005 && Math.abs(cx.value - 0.5) < 0.002 && Math.abs(cy.value - 0.5) < 0.002
)

// Rotating aperture bevel ticks: turn smoothly like a manual lens barrel as you zoom.
const ringTicks = Array.from({ length: 36 }, (_, i) => ({
  deg: i * 10,
  major: i % 9 === 0,
  mid: i % 3 === 0 && i % 9 !== 0
}))
const bevelRotation = computed(() => shownLog.value * 32)

// Glowing ZoomDial-style logarithmic scale below the viewfinder.
const dialWidth = 240
const dialCenterX = dialWidth / 2
const pxPerOctave = 84

interface DialMark {
  scale: number
  major: boolean
  label?: string
  kind?: 'fit' | 'native'
}

const dialMarks = computed<DialMark[]>(() => {
  const list: DialMark[] = []
  const closeTo = (a: number, b: number) => Math.abs(Math.log2(a / b)) < 0.05
  const add = (scale: number, major: boolean, label?: string, kind?: 'fit' | 'native') => {
    if (scale < minZoom - 1e-6 || scale > maxZoom + 1e-6) return
    if (list.some((m) => closeTo(m.scale, scale))) return
    const crowded = list.some((m) => m.label && Math.abs(Math.log2(m.scale / scale)) < 0.34)
    list.push({ scale, major, label: crowded ? undefined : label, kind })
  }
  const nat = nativeZoom.value
  if (nat) add(nat, true, '1:1', 'native')
  add(1, true, 'Fit', 'fit')
  for (let k = 1; k <= 12; k++) {
    const scale = 2 ** (k / 4)
    if (scale > maxZoom + 1e-6) break
    const major = k % 2 === 0
    const label = major ? `${Number(scale.toFixed(1))}×` : undefined
    add(scale, major, label)
  }
  add(6, true, '6×')
  return list
})

const dialTicks = computed(() => {
  return dialMarks.value.flatMap((mark) => {
    const dx = (Math.log2(mark.scale) - shownLog.value) * pxPerOctave
    const x = dialCenterX + dx
    const dist = Math.abs(dx) / (dialWidth * 0.48)
    const opacity = Math.max(0, 1 - dist ** 3)
    if (opacity <= 0.01) return []
    return [{ ...mark, x, opacity }]
  })
})

const dialTrackBounds = computed(() => {
  const x0 = Math.max(8, dialCenterX + (Math.log2(minZoom) - shownLog.value) * pxPerOctave)
  const x1 = Math.min(dialWidth - 8, dialCenterX + (Math.log2(maxZoom) - shownLog.value) * pxPerOctave)
  return x1 > x0 ? { x0, x1 } : null
})

const diamondPath = (cx: number, cy: number, r = 3.2) =>
  `M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`

const id = useId().replace(/[^\w-]/g, '')
const glowId = `vf-glow-${id}`
const sunsetId = `vf-sunset-${id}`
const clipId = `vf-clip-${id}`
const dialGlowId = `vf-dglow-${id}`
const dialSunsetId = `vf-dsunset-${id}`

function triggerAfLock() {
  clearTimeout(afTimer)
  afLocked.value = true
  afTimer = setTimeout(() => {
    afLocked.value = false
  }, 560)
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
  shownLog.value = Math.log2(zoom.value)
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

  tapStart = pointers.size === 1
    ? { x: event.clientX, y: event.clientY, time: event.timeStamp }
    : undefined
  if (!tapStart) lastTap = undefined
  if (pointers.size === 2) {
    const pts = Array.from(pointers.values())
    pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1
    pinchStartZoom = zoom.value
  }
}

function panImage(dx: number, dy: number) {
  if (renderedW.value <= 0 || renderedH.value <= 0) return
  cx.value -= dx / renderedW.value
  cy.value -= dy / renderedH.value
  clampCenter()
}

function onPointerMove(event: PointerEvent) {
  onStageHover(event)
  if (!pointers.has(event.pointerId) || !loaded.value) return
  const prev = pointers.get(event.pointerId)!
  const curr = { x: event.clientX, y: event.clientY }
  pointers.set(event.pointerId, curr)

  if (pointers.size === 1) {
    if (tapStart && Math.hypot(curr.x - tapStart.x, curr.y - tapStart.y) > 6) {
      tapStart = lastTap = undefined
    }
    panImage(curr.x - prev.x, curr.y - prev.y)
  } else if (pointers.size === 2) {
    const pts = Array.from(pointers.values())
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
    if (pinchStartDist > 0) {
      setZoom(pinchStartZoom * (dist / pinchStartDist))
    }
  }
}

function onPointerUp(event: PointerEvent) {
  if (!pointers.delete(event.pointerId)) return
  if (tapStart && event.type === 'pointerup' && event.timeStamp - tapStart.time < 280 &&
      Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) <= 6) {
    if (lastTap && tapStart.time - lastTap.time < 280 &&
        Math.hypot(tapStart.x - lastTap.x, tapStart.y - lastTap.y) < 24) {
      resetCrop()
      lastTap = undefined
    } else {
      lastTap = tapStart
    }
  } else {
    lastTap = undefined
  }
  tapStart = undefined
  if (pointers.size < 2) pinchStartDist = 0
  if (pointers.size === 0) {
    interacting.value = false
    triggerAfLock()
  }
}

const isMouseWheel = createWheelDetector()
function onWheel(event: WheelEvent) {
  if (!loaded.value || saving.value) return
  event.preventDefault()
  const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 100 : 1
  const dy = event.deltaY * unit
  if (event.currentTarget !== stage.value || event.ctrlKey || event.metaKey) {
    setZoom(zoom.value * Math.exp(-dy * 0.0025))
  } else if (isMouseWheel(event)) {
    const step = Math.sign(dy) * Math.min(150, Math.max(50, Math.abs(dy)))
    setZoom(zoom.value * Math.exp(-step * 0.0025))
  } else {
    panImage(-event.deltaX * unit, -dy)
  }
  triggerAfLock()
}

// Glowing optical zoom dial interactions.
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
  // Dragging left turns larger zoom values under the center chevron (like turning a camera ring).
  setZoom(dialStartZoom * Math.pow(2, -dx / pxPerOctave))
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

// Keep the comparison outermost so Vue can inline this boolean and drop the lab UI from builds.
const previewEnabled = (import.meta.env.DEV && import.meta.env.VITE_NAKATA) === '1'
const maskMode = ref<Mode>('Lids')
const mask = ref<Preview>()
const testing = ref(false)
let revision = 0

function clearMask() {
  revision++
  mask.value = undefined
}
if (previewEnabled) {
  watch([cx, cy, zoom, () => props.open, () => props.board, () => props.postId], clearMask, { flush: 'sync' })
  onBeforeUnmount(clearMask)
}

async function tryMask() {
  if (mask.value) return clearMask()
  if (!loaded.value || testing.value || saving.value) return
  const ticket = revision
  const body = { board: props.board, postId: props.postId, crop: currentCropPayload() }
  testing.value = true
  error.value = ''
  try {
    await auth.ensureSession()
    if (!auth.csrfToken) await auth.readAccount()
    if (ticket !== revision) return
    const result = await tanakaRequest<Preview>('/account/avatar/preview', 'POST', body, auth.csrfToken)
    if (ticket === revision) mask.value = result
  } catch (reason) {
    if (ticket === revision) error.value = (reason as Error).message || 'Mask preview failed.'
  } finally {
    testing.value = false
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
  }, 260)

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
    clearTimeout(closeTimer)
    clearTimeout(wakeTimer)
    closing.value = false
    mounted.value = true
    waking.value = !reduceMotion()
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
    if (waking.value) {
      wakeTimer = setTimeout(() => {
        waking.value = false
      }, 360)
    }
  } else {
    clearTimeout(wakeTimer)
    waking.value = false
    resizeObserver?.disconnect()
    resizeObserver = undefined
    if (fullPreloader) {
      fullPreloader.onload = null
      fullPreloader.onerror = null
      fullPreloader = undefined
    }
    cancelAnimationFrame(glideFrame)
    glideFrame = 0
    clearTimeout(afTimer)
    clearTimeout(flashTimer)
    if (dialog.value?.open && !reduceMotion()) {
      closing.value = true
      closeTimer = setTimeout(() => {
        closing.value = false
        if (dialog.value?.open) dialog.value.close()
        mounted.value = false
      }, 170)
    } else {
      closing.value = false
      if (dialog.value?.open) dialog.value.close()
      mounted.value = false
    }
  }
}, { immediate: true })

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  cancelAnimationFrame(glideFrame)
  clearTimeout(afTimer)
  clearTimeout(flashTimer)
  clearTimeout(closeTimer)
  clearTimeout(wakeTimer)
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
    :class="{ 'is-closing': closing, 'is-waking': waking }"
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
          'is-native': isNearNative,
          'is-saving': saving,
          'is-loaded': loaded
        }"
        tabindex="0"
        role="application"
        aria-label="Drag or use two fingers to pan, pinch or use the mouse wheel to zoom, arrow keys to nudge"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="onStageLeave"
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

        <!-- Frosted focusing-screen surround: keeps the circular crop 100% sharp while
             softly blurring and dimming the outer margin -->
        <div class="vf-frosted-surround" aria-hidden="true" />

        <!-- Subtle optical glass sheen inside the circular lens -->
        <div class="vf-lens-sheen" :style="lensSheenStyle" aria-hidden="true" />

        <!-- Precision luminous SVG viewfinder inspired by ZoomDial's bloom HUD -->
        <svg class="vf-optics" viewBox="0 0 300 300" aria-hidden="true">
          <defs>
            <!-- Two-pass bloom identical to ZoomDial: lit HUD strokes -->
            <filter :id="glowId" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="wide" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="0.8" result="near" />
              <feMerge>
                <feMergeNode in="wide" />
                <feMergeNode in="near" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient :id="sunsetId" gradientUnits="userSpaceOnUse" x1="30" y1="270" x2="270" y2="30">
              <stop offset="0" class="sun-top" />
              <stop offset="0.48" class="sun-mid" />
              <stop offset="1" class="sun-low" />
            </linearGradient>
            <radialGradient :id="`${id}-flash`" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stop-color="hsl(var(--lux))" stop-opacity="0.9" />
              <stop offset="55%" stop-color="hsl(var(--primary-light))" stop-opacity="0.45" />
              <stop offset="100%" stop-color="hsl(var(--primary-dark))" stop-opacity="0" />
            </radialGradient>
            <clipPath :id="clipId">
              <circle cx="150" cy="150" r="120" />
            </clipPath>
          </defs>

          <!-- Rule-of-thirds guides clipped cleanly to the active circle -->
          <g class="vf-guides" :clip-path="`url(#${clipId})`">
            <line x1="110" y1="30" x2="110" y2="270" />
            <line x1="190" y1="30" x2="190" y2="270" />
            <line x1="30" y1="110" x2="270" y2="110" />
            <line x1="30" y1="190" x2="270" y2="190" />
          </g>

          <!-- Faint dashed 1:1 crop box while framing -->
          <rect class="vf-crop-box" x="30" y="30" width="240" height="240" rx="2" />

          <!-- Glowing sunset HUD optics layer -->
          <g class="vf-lit" :filter="`url(#${glowId})`" :stroke="`url(#${sunsetId})`" :fill="`url(#${sunsetId})`">
            <!-- Rotating optical barrel ticks around the circular aperture -->
            <g class="vf-ring-ticks" :transform="`rotate(${bevelRotation} 150 150)`">
              <line
                v-for="tick in ringTicks"
                :key="tick.deg"
                x1="150"
                :y1="tick.major ? 20.5 : tick.mid ? 24 : 26.5"
                x2="150"
                y2="29.5"
                :class="{ 'is-major': tick.major, 'is-mid': tick.mid }"
                :transform="`rotate(${tick.deg} 150 150)`"
              />
            </g>

            <!-- Luminous circular crop aperture ring (fixed to exact crop boundary) -->
            <circle class="vf-aperture-ring" cx="150" cy="150" r="120" />

            <!-- Four glowing ZoomDial-style cardinal gems anchored on the rim -->
            <g class="vf-gems">
              <path :d="diamondPath(150, 30, 3.2)" />
              <path :d="diamondPath(270, 150, 3.2)" />
              <path :d="diamondPath(150, 270, 3.2)" />
              <path :d="diamondPath(30, 150, 3.2)" />
            </g>
          </g>

          <!-- Night-friendly warm camera flash + luminous aperture pulse -->
          <g class="vf-flash-group" :class="{ 'is-snapping': shutterFlash }">
            <circle class="vf-shutter-flash" cx="150" cy="150" r="120" :fill="`url(#${id}-flash)`" />
            <circle class="vf-shutter-ring" cx="150" cy="150" r="120" :filter="`url(#${glowId})`" />
          </g>
        </svg>

        <!-- Separate GPU-composited SVG layer for reticle & AF brackets so parallax
             moves at 120fps without re-rasterizing the aperture bloom filter -->
        <svg
          class="vf-optics vf-parallax-plane"
          :class="{ 'is-tracking': hoveringStage }"
          :style="hudParallaxStyle"
          viewBox="0 0 300 300"
          aria-hidden="true"
        >
          <g class="vf-lit vf-parallax-glow" :stroke="`url(#${sunsetId})`" :fill="`url(#${sunsetId})`">
            <g v-if="!previewEnabled || !mask" class="vf-reticle">
              <circle cx="150" cy="150" r="11" />
              <path class="vf-reticle-gem" :d="diamondPath(150, 150, 2.3)" />
              <line x1="129" y1="150" x2="139" y2="150" />
              <line x1="161" y1="150" x2="171" y2="150" />
              <line x1="150" y1="129" x2="150" y2="139" />
              <line x1="150" y1="161" x2="150" y2="171" />
            </g>

            <g class="vf-brackets">
              <path class="vf-b-tl" d="M30 48 V32 Q30 30 32 30 H48" />
              <path class="vf-b-tr" d="M252 30 H268 Q270 30 270 32 V48" />
              <path class="vf-b-bl" d="M30 252 V268 Q30 270 32 270 H48" />
              <path class="vf-b-br" d="M252 270 H268 Q270 270 270 268 V252" />
            </g>
          </g>
        </svg>

        <div v-if="previewEnabled && mask" class="mask-window" :class="{ square: maskMode === 'Points' }" aria-hidden="true">
          <NakataView :result="mask" :mode="maskMode" />
        </div>

        <!-- Lit rangefinder HUD readouts tucked in the dimmed outer margins -->
        <div class="vf-hud" aria-hidden="true">
          <div class="vf-row vf-top">
            <span class="vf-chip vf-chip-glow">
              <span class="vf-dot" :class="{ 'is-lit': usingFull }" />
              <span>{{ afStatus }}</span>
            </span>
            <span class="vf-chip vf-chip-glow vf-num">{{ focalLabel }} · {{ zoomLabel }}</span>
          </div>

          <div class="vf-row vf-bottom">
            <span v-if="cropPixels" class="vf-chip vf-num" :class="{ 'is-gold': isNearNative }">
              {{ cropPixels }} × {{ cropPixels }}
            </span>
            <span class="vf-chip">{{ usingFull ? 'Full' : 'Sample' }}</span>
          </div>
        </div>
      </div>

      <p v-if="loadError" class="notice notice-error" role="alert">{{ loadError }}</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

      <!-- Glowing ZoomDial-inspired logarithmic optical scale -->
      <div class="crop-controls">
        <PreferenceChoice v-if="previewEnabled && mask" v-model="maskMode" label="Mask preview" :options="['Image', 'Points', 'Tailored', 'Pose', 'Lids']" />
        <div v-else class="lens-bar">
          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom out"
            :disabled="!loaded || saving || zoom <= minZoom + 0.01"
            @click="setZoom(zoom / 1.25); triggerAfLock()"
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
            <svg class="lens-svg" :viewBox="`0 0 ${dialWidth} 44`" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <defs>
                <filter :id="dialGlowId" x="-20%" y="-40%" width="140%" height="180%">
                  <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="wide" />
                  <feGaussianBlur in="SourceGraphic" stdDeviation="0.7" result="near" />
                  <feMerge>
                    <feMergeNode in="wide" />
                    <feMergeNode in="near" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <linearGradient :id="dialSunsetId" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="6">
                  <stop offset="0" class="sun-top" />
                  <stop offset="0.5" class="sun-mid" />
                  <stop offset="1" class="sun-low" />
                </linearGradient>
              </defs>

              <g :filter="`url(#${dialGlowId})`" :stroke="`url(#${dialSunsetId})`" :fill="`url(#${dialSunsetId})`">
                <line
                  v-if="dialTrackBounds"
                  class="dial-track"
                  :x1="dialTrackBounds.x0"
                  y1="19"
                  :x2="dialTrackBounds.x1"
                  y2="19"
                />
                <g
                  v-for="tick in dialTicks"
                  :key="tick.scale"
                  :opacity="tick.opacity"
                  :class="tick.kind && `dial-${tick.kind}`"
                >
                  <line
                    class="dial-tick"
                    :class="{ 'is-major': tick.major }"
                    :x1="tick.x"
                    :y1="tick.kind ? 9 : tick.major ? 11.5 : 14.5"
                    :x2="tick.x"
                    y2="19"
                  />
                  <path v-if="tick.kind === 'native'" class="dial-gem" :d="diamondPath(tick.x, 5.2, 2.6)" />
                  <text v-if="tick.label" class="dial-label" :x="tick.x" y="30">{{ tick.label }}</text>
                </g>

                <!-- Fixed glowing chevron pointer at center (from ZoomDial) -->
                <line class="dial-mark" :x1="dialCenterX" y1="15" :x2="dialCenterX" y2="23" />
                <path class="dial-chevron" :d="`M ${dialCenterX - 4.5} 40 L ${dialCenterX} 34.5 L ${dialCenterX + 4.5} 40`" />
              </g>
            </svg>
          </div>

          <button
            type="button"
            class="button button-quiet button-s zoom-step"
            aria-label="Zoom in"
            :disabled="!loaded || saving || zoom >= maxZoom - 0.01"
            @click="setZoom(zoom * 1.25); triggerAfLock()"
          >+</button>
        </div>

        <div class="preview-bar">
          <div class="preview-samples" aria-hidden="true">
            <span class="preview-dot preview-dot-l">
              <img v-if="loaded" :src="activeSrc" alt="" :style="previewStyle(44)">
              <NakataView v-if="previewEnabled && mask" :result="mask" :mode="maskMode" />
            </span>
            <span class="preview-dot preview-dot-m">
              <img v-if="loaded" :src="activeSrc" alt="" :style="previewStyle(28)">
              <NakataView v-if="previewEnabled && mask" :result="mask" :mode="maskMode" />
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

      <footer class="dialog-actions" :class="{ experimental: previewEnabled }">
        <button v-if="previewEnabled" type="button" class="button button-quiet button-m"
          :disabled="!loaded || saving || testing" @click="tryMask">
          <Loader v-if="testing" size="1rem" />
          <Icon v-else name="mode-mask" />
          {{ testing ? 'Fitting…' : mask ? 'Hide mask' : 'Try mask' }}
        </button>
        <div v-if="previewEnabled && mask" class="mask-stats" role="status">
          <strong>{{ mask.reason ? 'Default · ' + mask.reason : 'Fitted' }}</strong>
          <span>{{ mask.ms }} ms inference</span>
          <RouterLink v-if="devMode" to="/kitchen/nakata" @click="inspection = mask; emit('close')">Inspect in Kitchen</RouterLink>
        </div>
        <button v-else
          type="button"
          class="button button-primary button-l shutter-button"
          :disabled="!loaded || saving || testing"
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
  box-sizing: border-box;
  width: min(25rem, calc(100vw - 2 * var(--space-4)));
  max-height: calc(100dvh - 2 * var(--space-5));
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  overflow: hidden;
  opacity: 0;
  transform: translateY(8px) scale(0.95);
  transition:
    opacity 190ms var(--ease-out-soft),
    transform 230ms var(--ease-out-soft);
}

.avatar-crop-dialog[open] {
  display: flex;
  flex-direction: column;
  opacity: 1;
  transform: translateY(0) scale(1);
}

@starting-style {
  .avatar-crop-dialog[open] {
    opacity: 0;
    transform: translateY(8px) scale(0.95);
  }
  .avatar-crop-dialog[open]::backdrop {
    opacity: 0;
  }
}

.avatar-crop-dialog.is-closing {
  opacity: 0;
  transform: translateY(6px) scale(0.96);
  transition:
    opacity 150ms ease-in,
    transform 150ms ease-in;
}

.avatar-crop-dialog::backdrop {
  background: hsl(var(--compl-background) / 62%);
  backdrop-filter: blur(8px);
  opacity: 1;
  transition: opacity 190ms var(--ease-out-soft);
}

.avatar-crop-dialog.is-closing::backdrop {
  opacity: 0;
  transition: opacity 150ms ease-in;
}

/* Viewfinder HUD wake-up on open (ZoomDial-style lens power-on) */
.is-waking .vf-lit {
  transform-origin: 150px 150px;
  animation: vf-ring-wake 300ms var(--ease-out-soft) 50ms both;
}

.is-waking .vf-parallax-glow {
  transform-origin: 150px 150px;
  animation: vf-brackets-wake 280ms var(--ease-out-soft) 75ms both;
}

.is-waking .vf-hud {
  animation: vf-hud-wake 240ms var(--ease-out-soft) 95ms both;
}

@keyframes vf-ring-wake {
  from {
    opacity: 0;
    transform: scale(1.06);
  }
  to {
    opacity: 0.86;
    transform: scale(1);
  }
}

@keyframes vf-brackets-wake {
  from {
    opacity: 0;
    transform: scale(1.09);
  }
  to {
    opacity: 0.86;
    transform: scale(1);
  }
}

@keyframes vf-hud-wake {
  from { opacity: 0; }
  to { opacity: 1; }
}

.dialog-body {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
  overflow-y: auto;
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
  border-radius: var(--radius-s);
  overflow: hidden;
  background: hsl(var(--compl-background));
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

/* Frosted focusing-screen surround outside the circular crop */
.vf-frosted-surround {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: hsl(var(--compl-background) / 62%);
  -webkit-backdrop-filter: blur(3.5px);
  backdrop-filter: blur(3.5px);
  -webkit-mask-image: radial-gradient(circle closest-side, transparent 79.8%, black 80.2%);
  mask-image: radial-gradient(circle closest-side, transparent 79.8%, black 80.2%);
  transition: background 180ms ease;
}

.crop-stage.is-dragging .vf-frosted-surround {
  background: hsl(var(--compl-background) / 42%);
}

/* Subtle optical glass sheen inside the circular lens */
.vf-lens-sheen {
  position: absolute;
  inset: 10%;
  border-radius: 50%;
  pointer-events: none;
  mix-blend-mode: screen;
  opacity: 0.75;
}

/* Luminous ZoomDial-inspired viewfinder optics */
.vf-optics {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.sun-top { stop-color: hsl(var(--lux)); }
.sun-mid { stop-color: hsl(var(--primary-light)); }
.sun-low { stop-color: hsl(var(--primary-dark)); }

.vf-parallax-plane {
  will-change: transform;
  transition: transform 240ms var(--ease-out-soft);
}

.vf-parallax-plane.is-tracking {
  transition: none;
}

.vf-parallax-glow {
  filter: drop-shadow(0 0 3px hsl(var(--primary-dark) / 85%)) drop-shadow(0 0 1px hsl(var(--lux) / 70%));
}

.vf-guides line {
  stroke: hsl(var(--lux) / 38%);
  stroke-width: 0.9;
  opacity: 0;
  transition: opacity 160ms ease;
}

.crop-stage.is-dragging .vf-guides line {
  opacity: 1;
}

.vf-crop-box {
  fill: none;
  stroke: hsl(var(--primary-light) / 28%);
  stroke-width: 0.9;
  stroke-dasharray: 4 4;
  opacity: 0;
  transition: opacity 160ms ease;
}

.crop-stage.is-dragging .vf-crop-box {
  opacity: 1;
}

.vf-lit {
  opacity: 0.86;
  transition: opacity 180ms ease;
}

.crop-stage.is-dragging .vf-lit,
.crop-stage.is-locked .vf-lit {
  opacity: 1;
}

.vf-ring-ticks line {
  stroke-width: 1;
  stroke-linecap: round;
  opacity: 0.38;
}

.vf-ring-ticks line.is-mid {
  stroke-width: 1.25;
  opacity: 0.65;
}

.vf-ring-ticks line.is-major {
  stroke-width: 1.7;
  opacity: 0.95;
}

.vf-aperture-ring {
  fill: none;
  stroke-width: 1.5;
  opacity: 0.85;
  transition: stroke-width 160ms ease, opacity 160ms ease;
}

.crop-stage.is-dragging .vf-aperture-ring {
  stroke-width: 1.9;
  opacity: 1;
}

.crop-stage.is-locked .vf-aperture-ring {
  stroke-width: 2.3;
  opacity: 1;
}

.crop-stage.is-native .vf-aperture-ring {
  stroke: hsl(48deg 100% 88%);
}

.vf-gems path {
  stroke: none;
  opacity: 0.8;
  transition: opacity 160ms ease;
}

.crop-stage.is-locked .vf-gems path,
.crop-stage.is-native .vf-gems path {
  fill: hsl(48deg 100% 88%);
  opacity: 1;
}

.vf-reticle {
  transform-origin: 150px 150px;
  fill: none;
  stroke-width: 1.2;
  opacity: 0.55;
  transition: opacity 160ms ease, transform 180ms var(--ease-out-soft);
}

.vf-reticle-gem {
  stroke: none;
}

.crop-stage.is-dragging .vf-reticle {
  opacity: 0.95;
  transform: scale(1.12);
}

.crop-stage.is-locked .vf-reticle {
  opacity: 1;
  transform: scale(0.88);
}

.vf-brackets path {
  fill: none;
  stroke-width: 1.8;
  stroke-linecap: round;
  opacity: 0.85;
  transition: transform 180ms var(--ease-out-soft), opacity 160ms ease;
}

.crop-stage.is-dragging .vf-brackets path,
.crop-stage.is-locked .vf-brackets path {
  opacity: 1;
}

.crop-stage.is-locked .vf-b-tl { transform: translate(3px, 3px); }
.crop-stage.is-locked .vf-b-tr { transform: translate(-3px, 3px); }
.crop-stage.is-locked .vf-b-bl { transform: translate(3px, -3px); }
.crop-stage.is-locked .vf-b-br { transform: translate(-3px, -3px); }

/* Night-friendly warm camera flash + glowing ring pulse */
.vf-flash-group {
  pointer-events: none;
}

.vf-shutter-flash {
  opacity: 0;
}

.vf-shutter-ring {
  fill: none;
  stroke: hsl(var(--lux));
  stroke-width: 2.4;
  transform-origin: 150px 150px;
  opacity: 0;
}

.vf-flash-group.is-snapping .vf-shutter-flash {
  animation: shutter-flash 260ms ease-out forwards;
}

.vf-flash-group.is-snapping .vf-shutter-ring {
  animation: shutter-ring 260ms var(--ease-out-soft) forwards;
}

@keyframes shutter-flash {
  0% { opacity: 0; }
  14% { opacity: 0.42; }
  100% { opacity: 0; }
}

@keyframes shutter-ring {
  0% {
    opacity: 0.9;
    transform: scale(0.985);
    stroke-width: 3;
  }
  100% {
    opacity: 0;
    transform: scale(1.06);
    stroke-width: 0.8;
  }
}

/* Lit rangefinder HUD readouts */
.vf-hud {
  position: absolute;
  inset: var(--space-1) var(--space-2);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.vf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.vf-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--neutral-light) / 86%);
  text-shadow: 0 1px 4px hsl(var(--compl-background) / 92%);
}

.vf-chip-glow {
  color: hsl(var(--lux));
  text-shadow:
    0 0 0.55rem hsl(var(--primary-dark) / 85%),
    0 1px 3px hsl(var(--compl-background) / 92%);
}

.vf-chip.is-gold {
  color: hsl(48deg 100% 88%);
  text-shadow: 0 0 0.55rem hsl(48deg 100% 72% / 75%);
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
  box-shadow: 0 0 0.5rem hsl(var(--primary-light) / 90%);
}

/* Glowing ZoomDial-inspired optical zoom bar */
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
  height: 2.75rem;
  border-radius: var(--radius-s);
  background: var(--fill-track);
  overflow: hidden;
  touch-action: none;
  user-select: none;
  cursor: grab;
  outline: none;
}

.lens-dial:active {
  cursor: grabbing;
}

.lens-dial:focus-visible {
  box-shadow: inset 0 0 0 1.5px hsl(var(--primary-light));
}

.lens-svg {
  display: block;
  width: 100%;
  height: 100%;
  font-family: inherit;
}

.dial-track {
  fill: none;
  stroke-width: 1.2;
  opacity: 0.55;
}

.dial-tick {
  fill: none;
  stroke-width: 1.3;
  stroke-linecap: round;
  opacity: 0.88;
}

.dial-tick.is-major {
  stroke-width: 1.9;
  opacity: 1;
}

.dial-label {
  stroke: none;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-anchor: middle;
  dominant-baseline: central;
  font-variant-numeric: tabular-nums;
}

.dial-fit .dial-label {
  opacity: 0.72;
}

.dial-native .dial-tick {
  stroke: hsl(48deg 100% 88%);
  stroke-width: 2;
}

.dial-native .dial-label,
.dial-native .dial-gem {
  fill: hsl(48deg 100% 88%);
  stroke: none;
}

.dial-mark {
  stroke-width: 1.6;
  stroke-linecap: round;
}

.dial-chevron {
  fill: none;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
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
  background: hsl(var(--compl-background));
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

.dialog-actions.experimental {
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: var(--space-2);
}
.mask-stats {
  display: grid;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
.mask-window {
  position: absolute;
  inset: 10%;
  border-radius: 50%;
  overflow: hidden;
  pointer-events: none;
}
.mask-window.square { border-radius: 0; }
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
  .avatar-crop-dialog,
  .avatar-crop-dialog::backdrop,
  .crop-image,
  .vf-frosted-surround,
  .vf-parallax-plane,
  .vf-guides line,
  .vf-crop-box,
  .vf-lit,
  .vf-aperture-ring,
  .vf-gems path,
  .vf-reticle,
  .vf-brackets path {
    transition: none;
  }

  .is-waking .vf-lit,
  .is-waking .vf-parallax-glow,
  .is-waking .vf-hud,
  .vf-flash-group.is-snapping .vf-shutter-flash,
  .vf-flash-group.is-snapping .vf-shutter-ring {
    animation: none;
  }
}
</style>
