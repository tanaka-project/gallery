<script setup lang="ts">
import { computed, ref, shallowRef, watch, type CSSProperties } from 'vue'
import { useEventListener, useResizeObserver, useTimeoutFn } from '@vueuse/core'
import type { Note } from 'zen-bridge'
import type { Board } from '@/modules/boards'
import type { NotePost } from '@/modules/safebooru'
import { ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { notesVisible as open } from '@/modules/postViewer'
import { notePanEase, type usePinchZoom } from '@/modules/pinchZoom'
import { noteMarkup } from '@/modules/noteMarkup'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'
import { easeInQuad, easeOutExpo } from '@/modules/motion'
import { cardEnter, placeFor, pushes } from '@/modules/floatingCard'
import FloatingCard from './floatingCard.vue'

const props = defineProps<{
  board: Board
  post: NotePost
  frame: CSSProperties
  projectRegions: ReturnType<typeof usePinchZoom>['projectRegions']
  visible: boolean
  size?: { width: number; height: number }
}>()
const emit = defineEmits<{ hold: [held: boolean]; reveal: []; stopPan: [] }>()
const failed = ref(false)
const loading = ref(false)
const busy = computed(() => open.value && loading.value)
type Region = Note & ReturnType<typeof noteMarkup>
const notes = shallowRef<Region[]>()
const selected = ref(-1)
const current = computed(() => notes.value?.[selected.value])
const layer = ref<HTMLElement>()
const surface = ref<InstanceType<typeof FloatingCard>>()
const card = computed(() => surface.value?.peekElement)
const embedded = computed(() => props.post.embeddedNotes)
const sampleWidth = computed(() => props.post.dimensions.sampleWidth || Math.min(1280, props.post.dimensions.width!))
const scale = ref(1)
function resize() {
  if (layer.value) scale.value = layer.value.clientWidth / sampleWidth.value
}
useResizeObserver(layer, resize)
watch(sampleWidth, resize)
// Boards without a presence flag need one quiet lookup before offering Notes.
const available = computed(() => props.post.hasNotes !== false &&
  (notes.value ? notes.value.length > 0 : props.post.hasNotes === true))
watch(available, show => {
  if (show) emit('reveal')
}, { immediate: true })

let firstPending = false
async function loadNotes() {
  if (notes.value || loading.value) return
  failed.value = false
  loading.value = true
  try {
    const rows = await props.board.notes(props.post.id)
    notes.value = rows.filter(n => n.active && n.postId === props.post.id && n.content.trim() &&
      n.dimensions.width > 0 && n.dimensions.height > 0)
      .map(n => ({ ...n, ...noteMarkup(n.content, props.board.base) }))
      .sort((a, b) => a.position.y - b.position.y || b.position.x - a.position.x)
    if (firstPending && notes.value.length) choose(0, 1)
    if (available.value && open.value) emit('reveal')
  } catch {
    failed.value = true
  } finally {
    firstPending = false
    loading.value = false
  }
}
const pinned = ref(false)
useEventListener(document, 'pointerdown', event => {
  if (!current.value || !(event.target instanceof Node)) return
  if (!card.value?.contains(event.target) && !layer.value?.contains(event.target)) clear()
}, { capture: true })
// Sample the moving card before changing its content or interrupting a flight.
function snapshot(box: HTMLElement) {
  const rect = box.getBoundingClientRect()
  const opacity = getComputedStyle(box).opacity
  box.getAnimations().forEach(animation => animation.cancel())
  return { rect, opacity }
}
function at(box: HTMLElement, rect: DOMRect, opacity: string): Keyframe {
  if (reduceMotion()) return { opacity }
  const base = box.getBoundingClientRect()
  return {
    opacity, transformOrigin: '0 0',
    transform: `translate(${rect.x - base.x}px, ${rect.y - base.y}px) scale(${rect.width / base.width}, ${rect.height / base.height})`
  }
}
let exit: Animation | undefined
function clear() {
  if (pinned.value) emit('stopPan')
  pinned.value = false
  if (exit) return
  const box = card.value
  const anchor = layer.value?.children[selected.value]
  if (!box || !anchor || noMotion()) {
    selected.value = -1
    return
  }
  const from = snapshot(box)
  const target = anchor.getBoundingClientRect()
  const ratio = Math.min(0.65, target.width / box.offsetWidth, target.height / box.offsetHeight)
  const width = box.offsetWidth * ratio
  const height = box.offsetHeight * ratio
  const end = new DOMRect(target.x + (target.width - width) / 2, target.y + (target.height - height) / 2, width, height)
  box.style.pointerEvents = 'none'
  exit = box.animate([at(box, from.rect, from.opacity), at(box, end, '0')],
    { duration: 180, easing: easeInQuad, fill: 'forwards' })
  exit.onfinish = () => {
    exit = undefined
    selected.value = -1
  }
}
watch([open, () => props.post.hasNotes], ([visible, hasNotes]) => {
  if (!visible || hasNotes === false) {
    firstPending = false
    clear()
  }
  if (hasNotes === undefined || (hasNotes && visible)) void loadNotes()
}, { immediate: true })
function close() {
  open.value = false
}
function flip() {
  open.value = !open.value
}
useShortcuts({
  'post-notes': event => {
    if (event.repeat) return
    if (!open.value) open.value = true
    else if (pinned.value || firstPending) close()
    else if (loading.value) firstPending = true
    else if (notes.value?.length) choose(0, 1)
    else close()
  },
  close: { when: () => open.value && available.value, run: () => pinned.value ? clear() : close() }
}, { when: () => available.value })

// Keep the non-modal card attached through pinch, animated zoom and pan.
let direction = 0
let reveal = false
function place() {
  const box = card.value
  const anchor = layer.value?.children[selected.value]
  const frame = layer.value?.parentElement
  if (!box || !anchor || !frame) return
  const regions = [anchor.getBoundingClientRect()]
  if (direction) {
    for (let distance = 1; distance <= 2; distance++) {
      const next = layer.value?.children[selected.value + distance * direction]
      if (!next) break
      regions.push(next.getBoundingClientRect())
    }
  }
  const { regions: [target, upcoming], duration } = props.projectRegions(frame.getBoundingClientRect(), regions, reveal)
  if (reveal && !reduceMotion()) {
    anchor.animate([
      { outlineColor: 'hsl(var(--neutral-light))', outlineOffset: '4px' },
      { outlineColor: 'hsl(var(--primary-light))', outlineOffset: '0px' }
    ], { delay: Math.max(180, duration - 100), duration: 360, easing: easeOutExpo })
  }
  reveal = false
  const pos = placeFor(target, box.offsetWidth, box.offsetHeight, 'beside', 10, upcoming)
  box.style.left = Math.round(pos.x) + 'px'
  box.style.top = Math.round(pos.y) + 'px'
  box.style.transformOrigin = pos.originX + 'px ' + pos.originY + 'px'
  return { side: pos.side, duration }
}
let previous: ReturnType<typeof snapshot> | undefined
function attach(i: number) {
  const box = card.value
  if (box && exit) {
    exit.onfinish = null
    exit = undefined
    box.style.pointerEvents = ''
    if (selected.value === i) {
      const from = snapshot(box)
      box.animate([at(box, from.rect, from.opacity), at(box, box.getBoundingClientRect(), '1')], { duration: 180 })
      return
    }
  }
  if (selected.value === i) return
  previous = box ? snapshot(box) : undefined
  selected.value = i
}
watch(current, (note) => {
  const box = card.value
  if (!note || !box) return
  if (!box.matches(':popover-open')) box.showPopover()
  const placement = place()
  if (previous) {
    if (!reduceMotion() && !noMotion()) {
      box.animate([at(box, previous.rect, previous.opacity), at(box, box.getBoundingClientRect(), '1')],
        placement?.duration ? { duration: placement.duration, easing: notePanEase } : { duration: 300, easing: easeOutExpo })
    }
    previous = undefined
  } else if (placement) {
    const [x, y] = pushes[placement.side]
    cardEnter(box, x * 12 + 'px ' + y * 12 + 'px')
  }
}, { flush: 'post' })
useEventListener(window, 'resize', place)
useEventListener(window, 'scroll', place, { passive: true })
useEventListener(() => layer.value?.parentElement, 'transitionend', place)
watch(() => props.frame.transform, () => { if (current.value) place() }, { flush: 'post' })
const dismiss = useTimeoutFn(() => { if (!pinned.value) clear() }, 200, { immediate: false })
function hover(i: number, event: PointerEvent) {
  if (event.pointerType !== 'mouse' || pinned.value || embedded.value) return
  dismiss.stop()
  direction = 0
  attach(i)
}
function choose(i: number, travel = 0) {
  if (pinned.value && selected.value === i) return clear()
  pinned.value = true
  direction = travel
  reveal = travel !== 0
  const same = selected.value === i
  attach(i)
  if (same && reveal) place()
}
function step(delta: number) {
  const count = notes.value!.length
  choose((selected.value + delta + count) % count, delta)
}

// Only borrow the viewer's directional keys. Letter shortcuts still step posts.
function handleArrow(event: KeyboardEvent) {
  if (!pinned.value) return false
  const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
  if (!delta) return false
  if (notes.value && notes.value.length > 1) step(delta)
  return true
}
defineExpose({ handleArrow })

// Account for letterboxing if the CDN rounded the sample dimensions.
const bounds = computed(() => {
  const { width, height } = props.post.dimensions
  const ratio = props.size ? props.size.width / props.size.height * height! / width! : 1
  return { width: Math.min(1, ratio) * 100 + '%', height: Math.min(1, 1 / ratio) * 100 + '%' }
})
// Keep the last cue within three seconds even on densely annotated pages.
const cueStep = computed(() => Math.min(240, 2800 / Math.max(1, (notes.value?.length ?? 0) - 1)))
function region(n: Region, index: number) {
  const { width, height } = props.post.dimensions
  return {
    left: n.position.x / width! * 100 + '%', top: n.position.y / height! * 100 + '%',
    width: n.dimensions.width / width! * 100 + '%', height: n.dimensions.height / height! * 100 + '%',
    ...(embedded.value ? n.box : { animationDelay: index * cueStep.value + 'ms' })
  }
}
</script>

<template>
  <div v-if="open && available && notes?.length" class="note-frame" :style="frame">
    <div ref="layer" class="note-bounds" :class="{ embedded }" :style="bounds">
      <div v-for="(n, i) in notes" :key="n.id" class="region" :class="{ pinned: pinned && selected === i }" :style="region(n, i)"
        role="button" tabindex="0" :aria-label="'Note ' + (i + 1)" :aria-expanded="selected === i" :aria-pressed="pinned && selected === i"
        @pointerenter="hover(i, $event)" @pointerleave="dismiss.start()"
        @keydown.enter.prevent.self="choose(i)" @keydown.space.prevent.self="choose(i)"
        @click="choose(i)">
        <div v-if="embedded" class="ink" :style="{ transform: 'scale(' + scale + ')', width: 100 / scale + '%', height: 100 / scale + '%' }">
          <component :is="n.render" />
        </div>
      </div>
    </div>
  </div>
  <button v-if="available" type="button" class="button glass button-s notes-toggle"
    :class="{ visible: visible || busy }" :aria-busy="busy" :aria-expanded="open" data-shortcut="post-notes" :aria-keyshortcuts="ariaKeys('post-notes')"
    @pointerenter="$event.pointerType === 'mouse' && emit('hold', true)" @pointerleave="emit('hold', false)"
    @focus="($event.target as Element).matches(':focus-visible') && emit('hold', true)" @blur="emit('hold', false)" @click="flip">
    <Loader v-if="busy" size="0.95rem" />
    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d="M8 18 4 22v-6a8 8 0 0 1-2-5C2 6 6 3 12 3s10 3 10 8-4 8-10 8zM8 9h8m-8 4h5"/>
    </svg>
    {{ busy ? 'Loading notes' : open ? 'Hide notes' : 'Notes' }}
  </button>
  <FloatingCard v-if="current" ref="surface" peek interactive class="translation"
    @pointerenter="dismiss.stop()" @pointerleave="dismiss.start()" @touchstart.stop>
    <div class="paper" :class="{ formatted: current.formatted }" aria-live="polite" :key="current.id"><component :is="current.render" /></div>
    <div class="button-group">
      <template v-if="notes && notes.length > 1">
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Previous note" @click="step(-1)">←</button>
        <span>{{ selected + 1 }} / {{ notes.length }}</span>
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Next note" @click="step(1)">→</button>
      </template>
      <button type="button" class="button button-quiet button-icon button-s" aria-label="Close note" @click="clear">×</button>
    </div>
  </FloatingCard>
  <div v-if="failed && post.hasNotes !== false && (open || visible)" class="status glass glass-rim" role="status">
    <button type="button" class="button button-quiet" @click="loadNotes">Couldn’t load notes. Retry</button>
  </div>
</template>

<style scoped>
.note-frame {
  grid-area: 1 / 1;
  position: relative;
  pointer-events: none;
  display: grid;
  place-items: center;
  transform-origin: 0 0;
  transition: transform var(--dur-glide) var(--ease-out-soft);
}
.note-bounds { position: relative; overflow: clip; }
.region {
  position: absolute;
  pointer-events: auto;
  cursor: pointer;
  border-radius: var(--radius-xs);
}
.note-bounds:not(.embedded) .region {
  opacity: 0.72;
  background: radial-gradient(ellipse at center, hsl(var(--neutral-light) / 28%), hsl(var(--primary-light) / 12%));
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light)), inset 0 0 0 2px hsl(var(--accent));
  transition: opacity var(--dur-glide) var(--ease-out-soft);
}
html:not(.reduce-motion) .note-bounds:not(.embedded) .region {
  animation-name: note-cue;
  animation-duration: calc(2 * (var(--dur-spring) + var(--dur-glide)));
  animation-timing-function: var(--ease-out-soft);
}
@keyframes note-cue {
  0%, 100% { background-color: transparent; }
  9%, 18% { background-color: hsl(var(--primary-dark) / 85%); opacity: 1; }
}
.note-bounds:not(.embedded) .region:is(:hover, :focus-visible, [aria-expanded=true]) { opacity: 1; }
.note-bounds .region.pinned {
  outline: 3px solid hsl(var(--primary-light));
  outline-offset: 0;
  box-shadow: 0 0 0 4px hsl(var(--accent)), 0 0 var(--space-3) hsl(var(--primary-dark) / 75%);
}
.embedded .region { background: white; color: black; }
.ink, .paper {
  white-space: pre-line;
  overflow-wrap: anywhere;
  font-size: var(--type-body);
}
/* Authored layouts use Danbooru’s 14px reference size and light canvas. */
.ink, .paper.formatted {
  font: 14px/1.3 sans-serif;
}
.ink {
  position: absolute;
  inset: 0 auto auto 0;
  transform-origin: 0 0;
  display: grid;
  align-content: center;
  text-align: center;
  pointer-events: none;
}
.notes-toggle, .status {
  position: absolute;
  z-index: 1;
  left: max(var(--space-3), env(safe-area-inset-left));
  top: max(var(--space-3), calc(var(--safe-top) + var(--space-2)));
}
.notes-toggle { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.notes-toggle:not(.visible, :focus-visible) { opacity: 0; pointer-events: none; }
.notes-toggle svg { margin: 0; color: hsl(var(--link)); }
.status {
  top: calc(var(--space-7) + var(--safe-top));
  border-radius: var(--radius-m);
  padding: var(--space-3);
}
.translation {
  position: fixed;
  inset: auto;
  width: max-content;
  max-width: min(94vw, 28rem);
  padding: var(--space-2);
}
.paper {
  max-height: 55svh;
  overflow: auto;
  overscroll-behavior: contain;
  border-radius: var(--radius-s);
  padding: var(--space-2);
}
.paper.formatted {
  background: white;
  color: black;
}
.button-group { justify-content: center; align-items: center; margin-top: var(--space-1); }
:global(.post-stage:is(.is-sliding, .is-pulling)) .note-frame { visibility: hidden; }
</style>
