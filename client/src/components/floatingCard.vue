<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { easeInQuad } from '@/modules/motion'
import { bounds, cardEnter, glide, placeFor, pushes, type Side } from '@/modules/floatingCard'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'
import { suspended } from '@/modules/shortcuts'

const props = defineProps<{ peek?: boolean; interactive?: boolean }>()
const emit = defineEmits<{ dismissed: [] }>()
const element = ref<HTMLDialogElement>()
const peekElement = ref<HTMLElement>()
const floating = useMediaQuery('(min-width: 1025px)')
const side = ref<Side>('left')
let anchor: HTMLElement | undefined
let avoid: Element | null | undefined
let active = false
let closing = false

function place() {
  const box = element.value
  if (!box?.open) return
  if (!floating.value) {
    for (const key of ['top', 'left', 'max-width', 'max-height', 'transform-origin']) box.style.removeProperty(key)
    return
  }
  const area = bounds()
  const gap = 14
  const mark = anchor?.isConnected ? anchor.getBoundingClientRect() : new DOMRect(innerWidth / 2, innerHeight / 2)
  const column = avoid?.getBoundingClientRect()
  const rect = column ? new DOMRect(column.left, mark.top, column.width, mark.height) : mark
  // Narrow a side card first. If neither side has room, constrain it vertically.
  const horizontal = Math.max(rect.left - area.left, area.right - rect.right) - gap
  const vertical = Math.max(rect.top - area.top, area.bottom - rect.bottom) - gap
  box.style.maxWidth = Math.max(280, horizontal) + 'px'
  box.style.maxHeight = Math.min(area.bottom - area.top, horizontal < 280 ? Math.max(150, vertical) : Infinity) + 'px'
  const pos = placeFor(rect, box.offsetWidth, box.offsetHeight, 'beside', gap)
  side.value = pos.side
  box.style.left = Math.round(pos.x) + 'px'
  box.style.top = Math.round(pos.y) + 'px'
  box.style.transformOrigin = pos.originX + 'px ' + pos.originY + 'px'
}

// The backdrop dims slowly behind the card and clears quicker than it came.
function fadeBackdrop(element: HTMLElement, show: boolean) {
  return element.animate({ opacity: show ? [0, 1] : [1, 0] }, {
    duration: reduceMotion() ? 120 : show ? 420 : 180,
    easing: show ? 'cubic-bezier(0.25, 0.1, 0.25, 1)' : easeInQuad,
    fill: show ? 'none' : 'forwards',
    pseudoElement: '::backdrop'
  })
}

function show(from?: HTMLElement, avoidColumn?: Element | null) {
  const el = element.value
  if (!el) return
  anchor = from
  avoid = avoidColumn
  if (active) return place()
  active = true
  suspended.value++
  el.showModal()
  place()
  if (noMotion()) return
  fadeBackdrop(el, true)
  if (floating.value) {
    const [x, y] = pushes[side.value]
    cardEnter(el, x * 28 + 'px ' + y * 28 + 'px')
  } else if (reduceMotion()) el.animate({ opacity: [0, 1] }, { duration: 140 })
  else el.animate({ translate: ['0px 100%', '0px 0px'] }, glide)
}

async function close() {
  const el = element.value
  if (!el?.open || closing) return
  closing = true
  el.getAnimations().forEach(animation => animation.cancel())
  const motions = noMotion() ? [] : [fadeBackdrop(el, false)]
  if (!reduceMotion()) {
    const [x, y] = pushes[side.value]
    const keyframes = floating.value
      ? { opacity: [1, 0], translate: ['0px 0px', x * 18 + 'px ' + y * 18 + 'px'], scale: [1, 0.8] }
      : { translate: ['0px 0px', '0px 100%'] }
    motions.push(el.animate(keyframes, { duration: floating.value ? 170 : 220, easing: easeInQuad, fill: 'forwards' }))
  }
  await Promise.allSettled(motions.map(motion => motion.finished))
  if (closing) el.close()
}

function release() {
  closing = false
  if (!active) return
  active = false
  anchor = undefined
  avoid = undefined
  suspended.value--
  element.value?.getAnimations().forEach(animation => animation.cancel())
  emit('dismissed')
}
function backdrop(event: MouseEvent) {
  const el = element.value
  if (!el || event.target !== el || 'closedBy' in HTMLDialogElement.prototype) return
  const r = el.getBoundingClientRect()
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) void close()
}
if (!props.peek) {
  useEventListener(window, 'resize', place, { passive: true })
  useEventListener(window, 'scroll', place, { passive: true })
}
onBeforeUnmount(() => { if (active) suspended.value-- })
defineExpose({ element, peekElement, show, close, place, floating, closing: () => closing })
</script>

<template>
  <div v-if="peek" ref="peekElement" class="floating-card glass-rim" popover="manual" :aria-hidden="interactive ? undefined : true"><slot /></div>
  <dialog v-else ref="element" class="floating-card glass-rim" :class="floating && ['is-floating', 'from-' + side]"
    closedby="any" @cancel.prevent="close" @close="release" @click="backdrop"><slot /></dialog>
</template>

<style scoped>
.floating-card {
  box-sizing: border-box;
  max-width: none;
  margin: 0;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  overflow: hidden;
  overscroll-behavior: contain;
  isolation: isolate;
}
.floating-card[open] { display: flex; flex-direction: column; }
dialog.floating-card::backdrop {
  background: hsl(var(--compl-background) / var(--card-dim, 58%));
  overflow: hidden;
  overscroll-behavior: contain;
}

dialog.floating-card { padding: 0; }
dialog.floating-card:not(.is-floating) {
  width: min(40rem, 100vw);
  max-height: var(--sheet-height, 88svh);
  margin: auto auto 0;
  border-radius: var(--radius-m) var(--radius-m) 0 0;
}
dialog.floating-card.is-floating {
  position: fixed;
  inset: auto;
  width: var(--card-width, 30rem);
  margin: 0;
  border-radius: var(--radius-m);
  will-change: translate, scale, opacity;
}
.floating-card.is-floating::backdrop { background: hsl(var(--compl-background) / var(--card-dim, 42%)); }

/* Light runs once along the glass as the card lands, from the side facing
   the picture: the light of the hour, not a line. */
.floating-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: linear-gradient(var(--sheen-angle, 180deg), hsl(var(--lux) / 0%) 30%, hsl(var(--lux) / 16%) 48%, hsl(var(--primary-light) / 10%) 54%, hsl(var(--lux) / 0%) 70%) no-repeat;
  background-size: 100% 260%;
  background-position: 50% 100%;
  opacity: 0;
  pointer-events: none;
}
.floating-card.from-above { --sheen-angle: 0deg; }
.floating-card.from-right { --sheen-angle: 90deg; }
.floating-card.from-left { --sheen-angle: 270deg; }
.floating-card.from-right::before, .floating-card.from-left::before { background-size: 260% 100%; background-position: 100% 50%; }
/* The band travels away from the picture and starts and ends wholly outside
   the card (at 260 %, 120 % and -20 % put it past either edge); the fade at
   both ends hides any rest. */
.floating-card { --sheen-from: 50% 120%; --sheen-to: 50% -20%; }
.floating-card.from-above { --sheen-from: 50% -20%; --sheen-to: 50% 120%; }
.floating-card.from-right { --sheen-from: 120% 50%; --sheen-to: -20% 50%; }
.floating-card.from-left { --sheen-from: -20% 50%; --sheen-to: 120% 50%; }
.floating-card.is-lit::before { animation: card-sheen 900ms var(--ease-out-soft) 80ms; }

@keyframes card-sheen {
  0% { opacity: 0; background-position: var(--sheen-from); }
  12% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; background-position: var(--sheen-to); }
}

html.reduce-motion .floating-card.is-lit::before { animation: none; }
</style>
