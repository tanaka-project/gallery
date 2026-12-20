<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGalleryLayout } from '@/modules/galleryLayout'
import { reduceMotion } from '@/modules/interfaceSettings'
import { activeTour, currentStep, endTour, nextStep, prevStep, stepCompleted, stepIndex, type TourContext } from '@/modules/tours'
import { useAuthStore } from '@/stores/auth'
import { isMobileKey } from '@/types/symbols'

// Non-blocking floating guide for opt-in interactive tours. Draws a soft ring
// around the current target element without dimming or blocking clicks, and
// auto-advances when the user performs the step's action.
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const isMobile = inject(isMobileKey)
const { columns, square } = useGalleryLayout()

const domTick = ref(0)
const targetInteracted = ref(false)
const stepReady = ref(false)
const ringGliding = ref(false)
const initialSnapshot = ref<Record<string, unknown>>({})
const ringRect = ref<{ top: number; left: number; width: number; height: number } | null>(null)
const ringEl = ref<HTMLElement>()
const cardEl = ref<HTMLElement>()

function syncPopover(el: HTMLElement | undefined, open: boolean) {
  if (!el || typeof el.showPopover !== 'function') return
  try {
    if (open && !el.matches(':popover-open')) el.showPopover()
    else if (!open && el.matches(':popover-open')) el.hidePopover()
  } catch {
    // Ignore when the element is disconnected during teardown.
  }
}

let observer: MutationObserver | undefined
let advanceTimer: ReturnType<typeof setTimeout> | undefined
let setupTimer: ReturnType<typeof setTimeout> | undefined
let glideTimer: ReturnType<typeof setTimeout> | undefined
let rafId: number | undefined

const ctx = computed<TourContext>(() => {
  // Touch domTick so DOM changes (popouts, dialogs, focus) re-evaluate predicates.
  void domTick.value
  return {
    route,
    mobile: Boolean(isMobile?.value),
    signedIn: auth.isLoggedIn,
    columns: columns.value,
    square: square.value,
    targetInteracted: targetInteracted.value,
    initial: initialSnapshot.value
  }
})

const title = computed(() => currentStep.value?.title ?? '')
const body = computed(() => currentStep.value?.body(ctx.value) ?? '')
const hint = computed(() => currentStep.value?.hint?.(ctx.value))
const isLast = computed(() => Boolean(activeTour.value && stepIndex.value >= activeTour.value.steps.length - 1))

function findTarget(): HTMLElement | null {
  const selector = currentStep.value?.target?.(ctx.value)
  if (!selector) return null
  const nodes = document.querySelectorAll<HTMLElement>(selector)
  let fallback: HTMLElement | null = null
  for (const el of nodes) {
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) continue
    if (!fallback) fallback = el
    // Prefer an element already cleanly inside the viewport (e.g. a visible post tile).
    if (rect.top >= 64 && rect.bottom <= window.innerHeight - 24) return el
  }
  return fallback
}

function isPinnedToViewport(el: HTMLElement): boolean {
  let node: HTMLElement | null = el
  while (node && node !== document.body) {
    const pos = getComputedStyle(node).position
    if (pos === 'fixed' || pos === 'sticky') return true
    node = node.parentElement
  }
  return false
}

/**
 * Returns the element's resting viewport rect even while it is mid-spring
 * (transform: scale(...)), so the highlight ring lands on its final box
 * immediately without waiting or catching the spring overshoot.
 */
function restingRect(el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const w = el.offsetWidth
  const h = el.offsetHeight
  if (w > 0 && h > 0 && (Math.abs(rect.width - w) > 1 || Math.abs(rect.height - h) > 1)) {
    const sx = rect.width / w
    const sy = rect.height / h
    const [oxRaw = '0', oyRaw = '0'] = getComputedStyle(el).transformOrigin.split(' ')
    const ox = parseFloat(oxRaw) || 0
    const oy = parseFloat(oyRaw) || 0
    return {
      top: rect.top - oy * (1 - sy),
      left: rect.left - ox * (1 - sx),
      width: w,
      height: h
    }
  }
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

function measureRing() {
  const el = findTarget()
  if (!el) {
    ringRect.value = null
    return
  }
  const rect = restingRect(el)
  if (rect.top + rect.height < 0 || rect.top > window.innerHeight) {
    ringRect.value = null
    return
  }
  const pad = 6
  ringRect.value = {
    top: rect.top - pad,
    left: rect.left - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2
  }
}

function scheduleMeasure() {
  if (rafId) cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(() => {
    rafId = undefined
    measureRing()
  })
}

function onScroll() {
  ringGliding.value = false
  measureRing()
}

function scrollTargetIntoView() {
  const el = findTarget()
  if (!el || isPinnedToViewport(el)) return
  const rect = restingRect(el)
  const topMargin = isMobile?.value ? 24 : 108
  const bottomMargin = isMobile?.value ? 120 : 48
  const outOfView = rect.top < topMargin || rect.top + rect.height > window.innerHeight - bottomMargin
  if (outOfView) {
    const targetTop = Math.max(0, window.scrollY + rect.top - topMargin - 16)
    window.scrollTo({ top: targetTop, behavior: reduceMotion() ? 'instant' : 'smooth' })
  }
}

function bumpDom() {
  domTick.value += 1
  scheduleMeasure()
}

function onPointerClick(event: MouseEvent) {
  const el = findTarget()
  if (el && event.target instanceof Node && el.contains(event.target)) {
    targetInteracted.value = true
  }
  bumpDom()
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && activeTour.value) {
    event.preventDefault()
    endTour()
  }
}

function onPopState() {
  if (activeTour.value) endTour()
}

function startWatchers() {
  if (observer) return
  observer = new MutationObserver(bumpDom)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-pressed', 'aria-expanded', 'class'] })
  window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  document.addEventListener('scroll', onScroll, { passive: true, capture: true })
  window.addEventListener('resize', scheduleMeasure, { passive: true })
  window.addEventListener('popstate', onPopState)
  document.addEventListener('focusin', bumpDom, true)
  document.addEventListener('click', onPointerClick, true)
  window.addEventListener('keydown', onKeyDown)
}

function stopWatchers() {
  observer?.disconnect()
  observer = undefined
  if (rafId) cancelAnimationFrame(rafId)
  rafId = undefined
  clearTimeout(advanceTimer)
  advanceTimer = undefined
  clearTimeout(setupTimer)
  setupTimer = undefined
  clearTimeout(glideTimer)
  glideTimer = undefined
  ringGliding.value = false
  stepReady.value = false
  window.removeEventListener('scroll', onScroll, true)
  document.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', scheduleMeasure)
  window.removeEventListener('popstate', onPopState)
  document.removeEventListener('focusin', bumpDom, true)
  document.removeEventListener('click', onPointerClick, true)
  window.removeEventListener('keydown', onKeyDown)
  ringRect.value = null
}

watch(activeTour, async (tour) => {
  if (tour) {
    startWatchers()
    await nextTick()
    syncPopover(cardEl.value, true)
  } else {
    syncPopover(ringEl.value, false)
    syncPopover(cardEl.value, false)
    stopWatchers()
  }
}, { immediate: true })

// End the tour if the user navigates away to an unrelated page.
watch(() => route.name, (name) => {
  const tour = activeTour.value
  if (!tour || !stepReady.value) return
  if (typeof name === 'string' && !tour.allowedRoutes.includes(name)) {
    endTour()
  }
})

// Only toggle the ring popover on visibility transitions (not every rect move).
watch(() => Boolean(ringRect.value && activeTour.value), async (visible) => {
  await nextTick()
  syncPopover(ringEl.value, visible)
  if (visible && cardEl.value?.matches(':popover-open')) {
    syncPopover(cardEl.value, false)
    syncPopover(cardEl.value, true)
  }
})

// Capture a fresh baseline snapshot whenever the tour or step changes.
// Keep stepReady false until the snapshot is recorded so predicates never
// fire against an empty or previous step's snapshot.
watch(() => [activeTour.value?.id, stepIndex.value] as const, async ([id]) => {
  clearTimeout(advanceTimer)
  advanceTimer = undefined
  clearTimeout(setupTimer)
  setupTimer = undefined
  stepReady.value = false
  stepCompleted.value = false
  targetInteracted.value = false
  initialSnapshot.value = {}
  if (!id) return
  await nextTick()
  setupTimer = setTimeout(() => {
    setupTimer = undefined
    if (!currentStep.value || !activeTour.value) return
    initialSnapshot.value = currentStep.value.snapshot?.(ctx.value) ?? {}
    stepReady.value = true
    scrollTargetIntoView()
    if (!reduceMotion()) {
      ringGliding.value = true
      clearTimeout(glideTimer)
      glideTimer = setTimeout(() => { ringGliding.value = false }, 320)
    }
    measureRing()
  }, 140)
}, { immediate: true })

// Reactive completion check: when the user performs the step's action,
// show a brief confirmation and advance smoothly.
watch(ctx, (value) => {
  const step = currentStep.value
  if (!stepReady.value || !activeTour.value || !step?.completeWhen || stepCompleted.value) return
  if (step.completeWhen(value)) {
    stepCompleted.value = true
    clearTimeout(advanceTimer)
    advanceTimer = setTimeout(() => {
      nextStep(router)
    }, reduceMotion() ? 220 : 520)
  }
})

onBeforeUnmount(stopWatchers)
</script>

<template>
  <Teleport to="body">
    <div
      ref="ringEl"
      popover="manual"
      class="tour-ring"
      :class="{ 'is-gliding': ringGliding }"
      aria-hidden="true"
      :style="ringRect ? {
        top: `${ringRect.top}px`,
        left: `${ringRect.left}px`,
        width: `${ringRect.width}px`,
        height: `${ringRect.height}px`
      } : undefined"
    />

    <aside
      ref="cardEl"
      popover="manual"
      class="tour-card popover glass-rim"
      :class="{ 'is-mobile': isMobile, 'is-complete': stepCompleted }"
      role="region"
      aria-live="polite"
      :aria-label="activeTour ? `Guided tour: ${activeTour.title}` : 'Guided tour'"
    >
      <template v-if="activeTour && currentStep">
        <div class="tour-bar">
          <span class="tour-kicker">
            {{ activeTour.title }} · {{ stepIndex + 1 }} / {{ activeTour.steps.length }}
          </span>
          <button
            type="button"
            class="button button-quiet button-icon button-xs"
            aria-label="Close tour"
            @click="endTour"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <h2 class="tour-title">{{ title }}</h2>
        <p class="tour-body">{{ body }}</p>

        <p v-if="stepCompleted" class="tour-hint is-done">Nice! Moving on…</p>
        <p v-else-if="hint" class="tour-hint">{{ hint }}</p>

        <div class="tour-actions">
          <button
            type="button"
            class="button button-quiet button-s"
            :disabled="stepIndex === 0"
            @click="prevStep"
          >
            Back
          </button>
          <div class="tour-actions-end">
            <button
              type="button"
              class="button button-quiet button-s"
              @click="endTour"
            >
              Close
            </button>
            <button
              type="button"
              class="button button-tour button-s"
              @click="nextStep(router, ctx)"
            >
              {{ isLast ? 'Done' : 'Next' }}
            </button>
          </div>
        </div>
      </template>
    </aside>
  </Teleport>
</template>

<style scoped>
.tour-ring {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 0;
  background: transparent;
  overflow: visible;
  pointer-events: none;
  box-sizing: border-box;
  border-radius: var(--radius-m);
  border: 2px solid hsl(var(--aer));
  box-shadow: 0 0 0 4px hsl(var(--aqua) / 22%), 0 0 18px hsl(var(--aer) / 28%);
}

.tour-ring.is-gliding {
  transition:
    top var(--dur-glide) var(--ease-out-soft),
    left var(--dur-glide) var(--ease-out-soft),
    width var(--dur-glide) var(--ease-out-soft),
    height var(--dur-glide) var(--ease-out-soft);
}

.tour-ring:not(:popover-open),
.tour-card:not(:popover-open) {
  display: none;
}

@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .tour-ring {
    animation: tour-pulse 2.4s ease-in-out infinite;
  }
}

@keyframes tour-pulse {
  0%, 100% {
    transform: scale(1);
    opacity: 0.92;
  }
  50% {
    transform: scale(1.022);
    opacity: 1;
  }
}

.tour-card {
  position: fixed;
  inset: auto;
  margin: 0;
  border: 0;
  color: hsl(var(--neutral-light));
  background:
    radial-gradient(125% 85% at 50% 115%, hsl(var(--aqua) / 24%), transparent 68%),
    var(--fill-glass);
  box-shadow:
    inset 0 1px 0 hsl(var(--aer) / 24%),
    inset 0 0 0 1px hsl(var(--aer) / 14%),
    var(--shadow-float);
  right: var(--space-4);
  bottom: calc(var(--space-4) + var(--safe-bottom));
  width: min(22.5rem, calc(100vw - 2 * var(--space-4)));
  display: grid;
  gap: var(--space-2);
}

.tour-card.is-mobile {
  left: var(--space-3);
  right: var(--space-3);
  bottom: calc(5.5rem + var(--safe-bottom));
  width: auto;
}

.tour-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.tour-kicker {
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--aer));
}

.tour-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.tour-body {
  margin: 0;
  font-size: var(--type-body);
  color: hsl(var(--text-muted));
  line-height: 1.5;
}

.tour-hint {
  margin: 0;
  font-size: var(--type-meta);
  font-weight: 600;
  color: hsl(var(--aer));
}

.tour-hint.is-done {
  color: hsl(var(--neutral-light));
}

.button-tour {
  --fill: linear-gradient(to bottom, hsl(var(--aer)), hsl(var(--aqua)));
  --ink: hsl(var(--compl-background));
  background: var(--fill);
  color: var(--ink);
  box-shadow:
    inset 0 1px 0 hsl(0deg 0% 100% / 38%),
    inset 0 -1px 0 hsl(173deg 45% 24% / 30%),
    0 0.4rem 1rem -0.35rem hsl(var(--aqua) / 65%);
}

.tour-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.tour-actions-end {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
</style>
