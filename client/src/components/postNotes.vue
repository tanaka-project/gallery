<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch, type CSSProperties } from 'vue'
import { useEventListener, useResizeObserver, useTimeoutFn } from '@vueuse/core'
import type { Note } from 'zen-bridge'
import { needsSignInToRead, type Board } from '@/modules/boards'
import type { NotePost } from '@/modules/safebooru'
import { ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { notesVisible as open } from '@/modules/postViewer'
import { notePan, type usePinchZoom } from '@/modules/pinchZoom'
import { loadNoteFonts, noteMarkup, noteSearchText } from '@/modules/noteMarkup'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'
import { easeInQuad, easeOutExpo } from '@/modules/motion'
import { cardEnter, placeFor, pushes } from '@/modules/floatingCard'
import FloatingCard from './floatingCard.vue'
import languageIcon from '@/assets/gallery/language.svg'
import chevronIcon from '@/assets/gallery/chevron.svg'
import closeIcon from '@/assets/search/clear.svg'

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
const searching = ref(false)
const cue = ref(true)
const shown = computed(() => open.value || searching.value)
const busy = computed(() => shown.value && loading.value)
const toolbar = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const findButton = ref<HTMLButtonElement>()
const query = ref('')
const term = computed(() => noteSearchText(query.value))
type Region = Note & ReturnType<typeof noteMarkup>
const notes = shallowRef<Region[]>()
const selected = ref(-1)
const current = computed(() => notes.value?.[selected.value])
// Keep original indices so filtering never moves or recreates regions.
const order = computed(() => (notes.value ?? []).flatMap((note, i) =>
  !searching.value || (term.value && note.text.includes(term.value)) ? [i] : []))
const matches = computed(() => new Set(order.value))
const position = computed(() => order.value.indexOf(selected.value))
const showSteps = computed(() => !searching.value && order.value.length > 1)
const layer = ref<HTMLElement>()
const surface = ref<InstanceType<typeof FloatingCard>>()
const card = computed(() => surface.value?.peekElement)
const embedded = computed(() => props.post.embeddedNotes)
// Danbooru sizes note type against its 850px sample, or the original when smaller.
const sampleWidth = computed(() => props.post.dimensions.sampleWidth || Math.min(850, props.post.dimensions.width!))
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
  else {
    searching.value = false
    query.value = ''
  }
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
    loadNoteFonts(notes.value.flatMap(n => n.fonts))
    if (firstPending && notes.value.length) choose(0, 1)
    if (available.value && shown.value) emit('reveal')
  } catch (reason) {
    if (props.post.hasNotes === true && !needsSignInToRead(reason)) failed.value = true
  } finally {
    firstPending = false
    loading.value = false
  }
}
const pinned = ref(false)
useEventListener(document, 'pointerdown', event => {
  if (!current.value || !(event.target instanceof Node)) return
  if (!toolbar.value?.contains(event.target) && !card.value?.contains(event.target) && !layer.value?.contains(event.target)) clear()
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
watch([shown, () => props.post.hasNotes], ([visible, hasNotes]) => {
  if (!visible || hasNotes === false) {
    cue.value = true
    firstPending = false
    clear()
  }
  if (hasNotes === undefined || (hasNotes && visible)) void loadNotes()
}, { immediate: true })
async function find() {
  firstPending = false
  clear()
  cue.value = false
  searching.value = true
  await nextTick()
  input.value?.focus({ preventScroll: true })
  input.value?.select()
}
function endFind() {
  clear()
  searching.value = false
  query.value = ''
  emit('hold', false)
  void nextTick(() => findButton.value?.focus({ preventScroll: true }))
}
watch(query, () => { if (current.value) clear() })
function findKey(event: KeyboardEvent) {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'Escape') endFind()
  else if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    step(event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1)
  } else return
  event.preventDefault()
}
function close() {
  open.value = false
}
function flip() {
  open.value = !open.value
}
useShortcuts({
  'post-find-notes': find,
  'post-notes': event => {
    if (searching.value) return endFind()
    if (event.repeat) return
    if (!open.value) open.value = true
    else if (pinned.value || firstPending) close()
    else if (loading.value) firstPending = true
    else if (notes.value?.length) choose(0, 1)
    else close()
  },
  close: {
    when: () => searching.value || (Boolean(current.value) && !exit),
    run: () => searching.value ? endFind() : clear()
  }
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
      const index = order.value[position.value + distance * direction]
      if (index === undefined) break
      const next = layer.value?.children[index]
      if (!next) break
      regions.push(next.getBoundingClientRect())
    }
  }
  const below = searching.value ? toolbar.value?.getBoundingClientRect().bottom : undefined
  const { regions: [target, upcoming], moved } = props.projectRegions(frame.getBoundingClientRect(), regions, reveal, below)
  if (reveal && !reduceMotion()) {
    anchor.animate([
      { outlineColor: 'hsl(var(--neutral-light))', outlineOffset: '4px' },
      { outlineColor: 'hsl(var(--primary-light))', outlineOffset: '0px' }
    ], { delay: moved ? notePan.duration - 100 : 180, duration: 360, easing: easeOutExpo })
  }
  reveal = false
  const pos = placeFor(target, box.offsetWidth, box.offsetHeight, 'beside', 10, upcoming, below)
  box.style.left = Math.round(pos.x) + 'px'
  box.style.top = Math.round(pos.y) + 'px'
  box.style.transformOrigin = pos.originX + 'px ' + pos.originY + 'px'
  return { side: pos.side, moved }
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
        placement?.moved ? notePan : { duration: 300, easing: easeOutExpo })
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
  if (searching.value || event.pointerType !== 'mouse' || pinned.value || embedded.value) return
  dismiss.stop()
  direction = 0
  attach(i)
}
function choose(i: number, travel = 0) {
  if (pinned.value && selected.value === i && !travel) return clear()
  pinned.value = true
  direction = travel
  reveal = travel !== 0
  const same = selected.value === i
  attach(i)
  if (same && reveal) place()
}
function step(delta: number) {
  const count = order.value.length
  if (!count) return
  const from = pinned.value ? position.value : (delta > 0 ? -1 : 0)
  choose(order.value[(from + delta + count) % count], delta)
}

// Only borrow the viewer's directional keys. Letter shortcuts still step posts.
function handleArrow(event: KeyboardEvent) {
  if (!pinned.value && !searching.value) return false
  const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
  if (!delta) return false
  step(delta)
  return true
}
defineExpose({ handleArrow, searching })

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
    ...(embedded.value ? { ...n.box, zIndex: n.level } : { animationDelay: index * cueStep.value + 'ms' })
  }
}
</script>

<template>
  <div v-if="shown && available && notes?.length" class="note-frame" :style="frame">
    <div ref="layer" class="note-bounds" :inert="searching" :class="{ embedded, searching, cue: cue && !searching }" :style="{ ...bounds, '--note-scale': scale }">
      <div v-for="(n, i) in notes" :key="n.id" class="region" :class="{ pinned: pinned && selected === i, match: searching && matches.has(i), dim: searching && term && !matches.has(i) }" :style="region(n, i)"
        role="button" tabindex="0" :aria-label="'Note ' + (i + 1)" :aria-expanded="selected === i" :aria-pressed="pinned && selected === i"
        @pointerenter="hover(i, $event)" @pointerleave="dismiss.start()"
        @keydown.enter.prevent.self="choose(i)" @keydown.space.prevent.self="choose(i)"
        @click="choose(i)">
        <div v-if="embedded" class="ink" :style="{ transform: 'scale(' + scale + ')', width: 100 / scale + '%', height: 100 / scale + '%', ...n.align }">
          <div class="note-content"><component :is="n.render" /></div>
        </div>
      </div>
    </div>
  </div>
  <div v-if="available" ref="toolbar" class="notes-tools glass glass-rim stage-pill"
    :class="{ visible: visible || busy || searching, finding: searching }" @touchstart.stop
    @pointerenter="$event.pointerType === 'mouse' && emit('hold', true)" @pointerleave="emit('hold', false)"
    @focusin="($event.target as Element).matches(':focus-visible') && emit('hold', true)" @focusout="emit('hold', false)">
    <template v-if="!searching">
      <button type="button" class="button button-quiet button-s notes-toggle"
        :aria-busy="busy" :aria-expanded="open" data-shortcut="post-notes" :aria-keyshortcuts="ariaKeys('post-notes')" @click="flip">
        <Loader v-if="busy" size="1.25em" />
        <img v-else :src="languageIcon" alt="">
        {{ busy ? 'Loading notes' : open ? 'Hide notes' : 'Notes' }}
      </button>
      <button ref="findButton" type="button" class="button button-quiet button-icon button-s find-notes"
        aria-label="Find in notes" data-tip="Find in notes" data-shortcut="post-find-notes" :aria-keyshortcuts="ariaKeys('post-find-notes')" @click="find">
        <Icon name="mode-search" />
      </button>
    </template>
    <template v-else>
      <input ref="input" class="field-inner" v-model="query" aria-label="Find in notes" placeholder="Find in notes" enterkeyhint="search"
        autocomplete="off" autocapitalize="off" spellcheck="false" @keydown="findKey">
      <Loader v-if="busy" size="1.25em" />
      <output v-else-if="term" aria-live="polite">{{ pinned && position >= 0 ? (position + 1) + ' / ' : '' }}{{ order.length }}</output>
      <div class="button-group">
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Previous match" :disabled="!order.length" @click="step(-1)">
          <img class="up" :src="chevronIcon" alt="">
        </button>
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Next match" :disabled="!order.length" @click="step(1)">
          <img class="down" :src="chevronIcon" alt="">
        </button>
      </div>
      <button type="button" class="button button-quiet button-icon button-s" aria-label="Close note search" @click="endFind">
        <img :src="closeIcon" alt="">
      </button>
    </template>
  </div>
  <FloatingCard v-if="current" ref="surface" peek interactive class="translation"
    :class="{ 'text-only': !showSteps && !current.formatted }"
    @pointerenter="dismiss.stop()" @pointerleave="dismiss.start()" @touchstart.stop>
    <div class="paper" :class="{ formatted: current.formatted, 'note-content': current.formatted }" aria-live="polite" :key="current.id"><component :is="current.render" /></div>
    <div class="note-actions">
      <template v-if="showSteps">
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Previous note" @click="step(-1)">
          <img :src="chevronIcon" alt="">
        </button>
        <span>{{ selected + 1 }} / {{ order.length }}</span>
        <button type="button" class="button button-quiet button-icon button-s" aria-label="Next note" @click="step(1)">
          <img class="next" :src="chevronIcon" alt="">
        </button>
      </template>
      <button type="button" class="button button-quiet button-icon button-s" aria-label="Close note" @click="clear">
        <img :src="closeIcon" alt="">
      </button>
    </div>
  </FloatingCard>
  <div v-if="failed && post.hasNotes === true && (shown || visible)" class="status glass glass-rim" role="status">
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
html:not(.reduce-motion) .note-bounds.cue:not(.embedded) .region {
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
.note-bounds.embedded { isolation: isolate; }
/* Danbooru’s default note box. Box-level em units follow the scaled type. */
.embedded .region {
  background: #ffffee;
  color: black;
  border-radius: 0;
  font-size: calc(14px * var(--note-scale));
}
.paper {
  overflow-wrap: anywhere;
  font-size: var(--type-body);
}
/* Authored layouts use Danbooru’s 14px reference type and light canvas. */
.ink, .paper.formatted {
  font: 14px/1.25 Verdana, Helvetica, sans-serif;
}
/* Centre like Danbooru: oversized content overflows evenly on both sides. */
.ink {
  position: absolute;
  inset: 0 auto auto 0;
  transform-origin: 0 0;
  display: flex;
  justify-content: center;
  align-items: center;
  text-align: center;
  pointer-events: none;
}
/* Mirror Danbooru’s note stylesheet instead of Tanaka’s global type. */
.note-content { position: relative; cursor: text; }
.note-content :deep(*) {
  font-family: inherit;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
.note-content :deep(:is(h1, h2, h3, h4, h5, h6, a, span, div, blockquote, p, ul, li, ol, em, strong, small, big, b, i, font, u, s, code, center)) {
  line-height: 1.25;
}
.note-content :deep(:is(h1, h2, h3, h4, h5, h6)) { font-family: Tahoma, Verdana, Helvetica, sans-serif; font-weight: bold; font-size: 1em; }
.note-content :deep(h1) { font-size: 2em; }
.note-content :deep(h2) { font-size: calc(16em / 14); }
.note-content :deep(:is(b, strong)) { font-weight: bold; }
.note-content :deep(:is(i, em)) { font-style: italic; }
.note-content :deep(small) { font-size: 0.8em; }
.note-content :deep(:is(code, pre)) { font-family: monospace; }
.note-content :deep(:is(sub, sup)) { font-size: 0.75em; line-height: 0; }
.note-content :deep(ruby rt) { font-size: 0.8em; }
.note-content :deep(p) { margin-bottom: 1em; }
.note-content :deep(:is(ul, ol)) { list-style: none; }
.note-content :deep(ul) { margin: 0 0 1em 1em; }
.note-content :deep(ul ul) { margin-bottom: 0; }
.note-content :deep(ul li) { list-style-type: disc; }
.note-content :deep(ul li + br) { display: none; }
.note-content :deep(hr) { margin: 0.5em 0; border: 0; }
.note-content :deep(:is(tn, .tn)) { font-size: 0.8em; color: #9192a7; }
.note-content :deep(tn) { display: block; margin-bottom: 1em; }
.note-content > :deep(:last-child) { margin-bottom: 0; }
.notes-tools, .status {
  position: absolute;
  z-index: 1;
  left: max(var(--space-3), env(safe-area-inset-left));
  top: max(var(--space-3), calc(var(--safe-top) + var(--space-2)));
}
.notes-tools { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.notes-tools:not(.visible, :has(:focus-visible)) { opacity: 0; pointer-events: none; }
/* The search button takes the gap on its left for touch. The label keeps
   its entire visible width and extends only toward the outside edge. */
.notes-toggle::before { inset-inline-end: 0; }
.notes-tools .button::before, .note-actions .button::before { border-radius: 0; }
.note-actions {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.up { rotate: 90deg; }
.down { rotate: -90deg; }
.next { rotate: 180deg; }
.finding:has(input:focus-visible) { outline: 2px solid hsl(var(--primary-light)); }
.finding {
  box-sizing: border-box;
  width: min(22rem, 100% - var(--space-5));
  padding-inline-start: var(--field-inset);
}
.finding input {
  min-height: var(--size-s);
  flex: 1;
}
.finding output, .note-actions span {
  font-size: var(--type-control-s);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.note-bounds.searching .region { pointer-events: none; animation: none; }
.note-bounds.searching .region.dim { opacity: 0.14; }
.note-bounds.searching .region.match {
  opacity: 1;
  box-shadow: inset 0 0 0 2px hsl(var(--primary-light)), 0 0 0 1px hsl(var(--accent));
}
.note-bounds.searching .region.match:not(.pinned) { outline: 1px solid hsl(var(--primary-light)); }
.status {
  top: calc(var(--space-7) + var(--safe-top));
  border-radius: calc(var(--size-l) / 2 + var(--space-1));
  padding: var(--space-1);
}
.translation {
  position: fixed;
  inset: auto;
  width: max-content;
  max-width: min(94vw, 28rem);
  --inset: var(--space-2);
  padding: var(--inset);
  border-start-start-radius: calc(var(--radius-s) + var(--inset));
  border-start-end-radius: calc(var(--radius-s) + var(--inset));
  border-end-start-radius: calc(var(--size-s) / 2 + var(--inset));
  border-end-end-radius: calc(var(--size-s) / 2 + var(--inset));
}
.paper {
  max-height: 55svh;
  overflow: auto;
  overscroll-behavior: contain;
  border-radius: var(--radius-s);
  padding: var(--radius-s);
}
.paper.formatted {
  background: white;
  color: black;
}
/* Short labels have only Close. Keep that corner centred on its button
   and leave authored layouts their full width above the action row. */
.translation.text-only:popover-open {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  border-radius: calc(var(--size-s) / 2 + var(--inset));
}
.text-only .paper {
  min-width: 0;
  box-sizing: border-box;
  line-height: calc(var(--size-s) - 2 * var(--space-1));
  padding: var(--space-1) var(--space-1) var(--space-1) calc(var(--size-s) / 2);
}
.note-actions { margin-top: var(--space-2); }
.text-only .note-actions { margin-top: 0; }
.note-actions span { flex: 1; text-align: center; }
.note-actions .button:last-child { margin-inline-start: auto; }
:global(.post-stage:is(.is-sliding, .is-pulling) .note-frame) { visibility: hidden; }
</style>
