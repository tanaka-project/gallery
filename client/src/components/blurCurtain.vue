<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'

// Threshold blur control (docs/design-system.md, Blur curtain). Four
// monochrome rating icons and a fifth off detent sit inside a sunken pill
// track; a right-anchored frosted curtain with the blurred-post screentone
// pattern rests rolled up on the fifth detent at Off and drags or clicks left
// to cover a threshold of ratings across the app.
const props = defineProps<{
  labelledby?: string
  label?: string
  note?: string
  revealed?: boolean
  disabled?: boolean
}>()
const model = defineModel<SearchRating[]>({ default: () => [] })

const order = ratingOptions.map((option) => option.value)

function levelFrom(ratings: SearchRating[]): number {
  for (let i = 0; i < order.length; i++) {
    if (ratings.includes(order[i])) return order.length - i
  }
  return 0
}

function ratingsFor(level: number): SearchRating[] {
  const clamped = Math.max(0, Math.min(order.length, Math.round(level)))
  return clamped === 0 ? [] : order.slice(order.length - clamped)
}

const level = computed(() => levelFrom(model.value))
const track = ref<HTMLElement>()
const dots = ref<HTMLElement>()
const shown = ref(level.value)
const dragging = ref(false)
let frame = 0
let velocity = 0
let lastTime = 0
let startX = 0
let moved = false
let activePointer = -1

watch(level, (next) => {
  if (!dragging.value && !frame) shown.value = next
})

function stillMotion() {
  const root = document.documentElement.classList
  return root.contains('reduce-motion') || root.contains('no-motion')
}

function stop() {
  cancelAnimationFrame(frame)
  frame = 0
}

function settle(target: number) {
  stop()
  if (stillMotion()) {
    shown.value = target
    return
  }
  lastTime = performance.now()
  const tick = (now: number) => {
    let dt = Math.min(0.05, (now - lastTime) / 1000)
    lastTime = now
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240)
      const force = 300 * (target - shown.value) - 26 * velocity
      velocity += force * h
      shown.value += velocity * h
      dt -= h
    }
    if (Math.abs(target - shown.value) < 0.002 && Math.abs(velocity) < 0.02) {
      shown.value = target
      velocity = 0
      frame = 0
      return
    }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

function innerBounds() {
  const rect = track.value!.getBoundingClientRect()
  const pad = parseFloat(getComputedStyle(track.value!).paddingLeft) || 4
  const left = rect.left + pad
  const width = Math.max(1, rect.width - pad * 2)
  return { left, width }
}

const slots = order.length + 1

function rawLevelAt(clientX: number) {
  const { left, width } = innerBounds()
  const step = width / slots
  const raw = (left + width - step / 2 - clientX) / step
  return Math.max(0, Math.min(order.length, raw))
}

function slotAt(clientX: number) {
  const { left, width } = innerBounds()
  return Math.min(slots - 1, Math.max(0, Math.floor(((clientX - left) / width) * slots)))
}

function applyLevel(next: number) {
  const clamped = Math.max(0, Math.min(order.length, Math.round(next)))
  const nextRatings = ratingsFor(clamped)
  const same = nextRatings.length === model.value.length && nextRatings.every((value) => model.value.includes(value))
  if (!same) model.value = nextRatings
  return clamped
}

function commit(next: number) {
  settle(applyLevel(next))
}

function updateLight(event: PointerEvent) {
  const el = dots.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${Math.round(event.clientX - rect.left)}px`)
  el.style.setProperty('--my', `${Math.round(event.clientY - rect.top)}px`)
}

function onPointerDown(event: PointerEvent) {
  if (props.disabled || event.button !== 0) return
  stop()
  activePointer = event.pointerId
  startX = event.clientX
  moved = false
  velocity = 0
  lastTime = performance.now()
  updateLight(event)
  try { track.value!.setPointerCapture(event.pointerId) } catch { /* synthetic pointer */ }
  track.value!.focus({ preventScroll: true })
}

function onPointerMove(event: PointerEvent) {
  if (!props.disabled) updateLight(event)
  if (activePointer === event.pointerId) {
    if (!moved && Math.abs(event.clientX - startX) > 4) {
      moved = true
      dragging.value = true
      pointed.value = undefined
    }
    if (dragging.value) {
      const now = performance.now()
      const raw = rawLevelAt(event.clientX)
      const nearest = Math.round(raw)
      const next = raw + (nearest - raw) * 0.25
      const dt = Math.max(1, now - lastTime) / 1000
      velocity = (next - shown.value) / dt
      lastTime = now
      shown.value = next
      applyLevel(nearest)
    }
    return
  }
  if (!props.disabled && event.pointerType === 'mouse') {
    const slot = slotAt(event.clientX)
    point(slot < order.length ? order[slot] : 'off')
  }
}

function onPointerUp(event: PointerEvent) {
  if (activePointer !== event.pointerId) return
  activePointer = -1
  try { track.value!.releasePointerCapture(event.pointerId) } catch { /* synthetic pointer */ }
  if (dragging.value) {
    dragging.value = false
    commit(Math.round(rawLevelAt(event.clientX)))
    return
  }
  const slot = slotAt(event.clientX)
  tick.value = 'fade'
  commit(order.length - slot)
}

function onPointerCancel(event: PointerEvent) {
  if (activePointer !== event.pointerId) return
  activePointer = -1
  dragging.value = false
  settle(level.value)
}

function onKeydown(event: KeyboardEvent) {
  if (props.disabled) return
  let next: number | undefined
  if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = level.value + 1
  else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = level.value - 1
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = order.length
  else return
  event.preventDefault()
  pointed.value = undefined
  tick.value = 'fade'
  commit(next)
}

onBeforeUnmount(stop)

// --- Caption ----------------------------------------------------------------

const activeLevel = computed(() => Math.max(0, Math.min(order.length, Math.round(shown.value))))

function summaryFor(n: number) {
  if (n <= 0) return 'Nothing blurred'
  if (n === 1) return 'Blurring Explicit'
  if (n === 2) return 'Questionable & Explicit'
  if (n === 3) return 'Except General'
  return 'All ratings blurred'
}

const valueText = computed(() => summaryFor(level.value))
const isBlurredAt = (rating: SearchRating) => order.length - order.indexOf(rating) <= activeLevel.value

type HoverTarget = SearchRating | 'off'
type Tick = 'down' | 'up' | 'left' | 'right' | 'fade'
const pointed = ref<HoverTarget>()
const tick = ref<Tick>('fade')
const hoverOrder: HoverTarget[] = [...order, 'off']

function point(target: HoverTarget | undefined) {
  if (target === pointed.value) return
  if (!pointed.value) tick.value = 'down'
  else if (!target) tick.value = 'up'
  else tick.value = hoverOrder.indexOf(target) > hoverOrder.indexOf(pointed.value) ? 'left' : 'right'
  pointed.value = target
}

function actionFor(target: HoverTarget) {
  if (target === 'off') return { name: 'Blur', state: 'nothing' }
  if (target === 'explicit') return { name: 'Blur', state: 'Explicit' }
  if (target === 'questionable') return { name: 'Blur', state: 'Questionable & Explicit' }
  if (target === 'sensitive') return { name: 'Blur', state: 'except General' }
  return { name: 'Blur', state: 'all ratings' }
}

const caption = computed(() => {
  if (!dragging.value && pointed.value) return actionFor(pointed.value)
  if (!dragging.value && props.note) return { name: '', state: props.note }
  return { name: '', state: summaryFor(activeLevel.value) }
})
const captionKey = computed(() => `${caption.value.name}|${caption.value.state}`)

const curtainFraction = computed(() => Math.max(1 / slots, Math.min(1, (shown.value + 1) / slots)))
</script>

<template>
  <div class="blur-curtain" :class="{ 'is-revealed': revealed && level > 0, 'is-dragging': dragging, 'is-off': activeLevel === 0 }">
    <div
      ref="track"
      class="curtain-track"
      role="slider"
      :tabindex="disabled ? -1 : 0"
      :aria-valuemin="0"
      :aria-valuemax="order.length"
      :aria-valuenow="level"
      :aria-valuetext="valueText"
      :aria-labelledby="labelledby"
      :aria-label="label"
      :aria-disabled="disabled || undefined"
      :style="{ '--curtain': curtainFraction }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @pointerleave="point(undefined)"
      @keydown="onKeydown"
    >
      <span
        v-for="option in ratingOptions"
        :key="option.value"
        class="curtain-slot"
        :class="{ 'is-covered': isBlurredAt(option.value) }"
        aria-hidden="true"
      >
        <Icon :name="`rating-${option.value}`" size="1.5rem" />
      </span>
      <span class="curtain-slot curtain-off" aria-hidden="true">
        <span class="curtain-dot" />
      </span>
      <span class="curtain-fill" aria-hidden="true">
        <span ref="dots" class="curtain-dots" />
      </span>
    </div>
    <p class="curtain-caption" aria-hidden="true">
      <Transition :name="`tick-${tick}`" @after-enter="tick = 'fade'">
        <span :key="captionKey" class="curtain-line">
          <b v-if="caption.name">{{ caption.name }}</b>
          <span>{{ caption.state }}</span>
        </span>
      </Transition>
    </p>
  </div>
</template>

<style scoped>
.blur-curtain {
  display: grid;
  gap: 0.4rem;
}

.curtain-track {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 0.125rem;
  padding: 0.25rem;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  touch-action: none;
  cursor: grab;
  -webkit-user-select: none;
  user-select: none;
}

.is-dragging .curtain-track { cursor: grabbing; }
.curtain-track[aria-disabled='true'] { opacity: 0.45; cursor: default; }

.curtain-slot {
  display: grid;
  place-items: center;
  min-height: 2.25rem;
  color: hsl(var(--neutral-light));
  opacity: 0.76;
  transition: opacity var(--dur-snap) var(--ease-out-soft), filter var(--dur-snap) var(--ease-out-soft);
}

/* Blur covered icons directly rather than through a nested backdrop-filter
   inside a glass popout, which paints a sharp ghost copy in Chromium. */
.curtain-slot.is-covered {
  opacity: 0.65;
  filter: blur(2.2px);
}

.is-revealed .curtain-slot.is-covered {
  opacity: 0.85;
  filter: none;
}

.curtain-off {
  position: relative;
  z-index: 2;
}

.curtain-dot {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 85%);
  box-shadow: 0 0 0 1px hsl(var(--compl-background) / 35%);
}

/* The frosted curtain: always visible, resting rolled up over the fifth
   detent at Off and expanding leftward over the covered icons with the same
   screentone dots used on censored post previews. */
.curtain-fill {
  position: absolute;
  z-index: 1;
  top: 0.25rem;
  bottom: 0.25rem;
  right: 0.25rem;
  width: calc((100% - 0.5rem) * var(--curtain, 0.2));
  border-radius: 999px;
  overflow: hidden;
  pointer-events: none;
  background: hsl(var(--neutral-light) / 10%);
  box-shadow:
    inset 0 0 0 1px hsl(var(--neutral-light) / 22%),
    -1px 0 6px hsl(var(--compl-background) / 35%);
  transition:
    background var(--dur-snap) var(--ease-out-soft),
    box-shadow var(--dur-snap) var(--ease-out-soft);
}

.curtain-dots {
  position: absolute;
  inset: 2px;
  border-radius: 999px;
  background: hsl(var(--neutral-light) / 24%);
  -webkit-mask-image: radial-gradient(#000 1.05px, transparent 1.45px);
  mask-image: radial-gradient(#000 1.05px, transparent 1.45px);
  -webkit-mask-size: 5px 5px;
  mask-size: 5px 5px;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

.curtain-dots::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle 3.5rem at var(--mx, -100vmax) var(--my, -100vmax),
    hsl(var(--neutral-light)),
    transparent 70%
  );
  opacity: 0;
  transition: opacity 500ms var(--ease-out-soft);
}

@media (hover: hover) {
  html:not(.no-lighting) .curtain-track:hover .curtain-dots::after {
    opacity: 1;
    transition-duration: var(--dur-snap);
  }
}

html:not(.no-lighting) .is-dragging .curtain-dots::after {
  opacity: 1;
  transition-duration: var(--dur-snap);
}

/* While B reveals everything for now, the curtain clears and keeps a salmon
   outline so its saved threshold stays visible. */
.is-revealed .curtain-fill {
  background: hsl(var(--primary-light) / 10%);
  box-shadow: inset 0 0 0 1.5px hsl(var(--primary-light) / 55%);
}

.is-revealed .curtain-dots {
  opacity: 0;
}

.curtain-caption {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  line-height: 1.4;
  height: 1.4em;
  margin: 0;
  padding-inline: var(--inset-m);
  overflow: clip;
  overflow-clip-margin: 0.2em;
  color: hsl(var(--neutral-light) / 70%);
  font-size: var(--type-meta);
  -webkit-user-select: none;
  user-select: none;
}

.curtain-line {
  grid-area: 1 / 1;
  display: flex;
  white-space: nowrap;
  column-gap: 0.35rem;
}

.curtain-line > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.curtain-line:is([class*='-enter-active'], [class*='-leave-active']) {
  transition: opacity 180ms var(--ease-out-soft), translate 180ms var(--ease-out-soft);
}

.curtain-line[class*='-enter-from'],
.curtain-line[class*='-leave-to'] {
  opacity: 0;
}

.tick-down-enter-from { translate: 0 -0.6em; }
.tick-down-leave-to { translate: 0 0.6em; }
.tick-up-enter-from { translate: 0 0.6em; }
.tick-up-leave-to { translate: 0 -0.6em; }
.tick-left-enter-from { translate: 0.8em 0; }
.tick-left-leave-to { translate: -0.8em 0; }
.tick-right-enter-from { translate: -0.8em 0; }
.tick-right-leave-to { translate: 0.8em 0; }

.curtain-caption b {
  color: hsl(var(--neutral-light));
}

html.reduce-motion .curtain-line { translate: none !important; }
html.reduce-motion .curtain-fill,
html.reduce-motion .curtain-dots,
html.reduce-motion .curtain-slot { transition: none; }
</style>
