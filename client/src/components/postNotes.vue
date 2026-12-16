<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch, type CSSProperties } from 'vue'
import { useEventListener, useResizeObserver, useTimeoutFn } from '@vueuse/core'
import type { Note } from 'zen-bridge'
import type { Board } from '@/modules/boards'
import type { NotePost } from '@/modules/safebooru'
import { ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { noteMarkup } from '@/modules/noteMarkup'
import { cardEnter, placeFor, pushes } from '@/modules/floatingCard'
import FloatingCard from './floatingCard.vue'

const props = defineProps<{
  board: Board
  post: NotePost
  frame: CSSProperties
  visible: boolean
  size?: { width: number; height: number }
}>()
const emit = defineEmits<{ hold: [held: boolean]; reveal: [] }>()
const open = ref(false)
const loading = ref(false)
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
onMounted(() => emit('reveal'))

async function start() {
  open.value = true
  emit('reveal')
  if (notes.value || loading.value) return
  loading.value = true
  try {
    const rows = await props.board.notes(props.post.id)
    notes.value = rows.filter(n => n.active && n.postId === props.post.id && n.content.trim() &&
      n.dimensions.width > 0 && n.dimensions.height > 0)
      .map(n => ({ ...n, ...noteMarkup(n.content, props.board.base) }))
      .sort((a, b) => a.position.y - b.position.y || b.position.x - a.position.x)
    emit('reveal')
  } catch {
    notes.value = undefined
  } finally {
    loading.value = false
  }
}
let pinned = false
useEventListener(document, 'pointerdown', event => {
  if (!current.value || !(event.target instanceof Node)) return
  if (!card.value?.contains(event.target) && !layer.value?.contains(event.target)) clear()
}, { capture: true })
function clear() {
  pinned = false
  selected.value = -1
}
function close() {
  clear()
  open.value = false
}
function flip() {
  if (open.value) close()
  else void start()
}
useShortcuts({
  'post-notes': event => { if (!event.repeat) flip() },
  close: { when: () => open.value, run: close }
})

// Keep the non-modal card attached through pinch, animated zoom and pan.
function place() {
  const box = card.value
  const anchor = layer.value?.children[selected.value]
  if (!box || !anchor) return
  const pos = placeFor(anchor.getBoundingClientRect(), box.offsetWidth, box.offsetHeight, 'beside')
  box.style.left = Math.round(pos.x) + 'px'
  box.style.top = Math.round(pos.y) + 'px'
  box.style.transformOrigin = pos.originX + 'px ' + pos.originY + 'px'
  return pos.side
}
watch(current, (note, _, cleanup) => {
  const box = card.value
  if (!note || !box) return
  box.showPopover()
  const side = place()
  if (side) {
    const [x, y] = pushes[side]
    cardEnter(box, x * 12 + 'px ' + y * 12 + 'px')
  }
  cleanup(() => { if (box.matches(':popover-open')) box.hidePopover() })
}, { flush: 'post' })
useEventListener(window, 'resize', place)
useEventListener(window, 'scroll', place, { passive: true })
useEventListener(() => layer.value?.parentElement, 'transitionend', place)
watch(() => props.frame.transform, () => { if (current.value) place() }, { flush: 'post' })
const dismiss = useTimeoutFn(() => { if (!pinned) clear() }, 200, { immediate: false })
function hover(i: number, event: PointerEvent) {
  if (event.pointerType !== 'mouse' || pinned || embedded.value) return
  dismiss.stop()
  selected.value = i
}
function choose(i: number) {
  if (pinned && selected.value === i) return clear()
  pinned = true
  selected.value = i
}
function step(delta: number) {
  const count = notes.value!.length
  choose((selected.value + delta + count) % count)
}

// Account for letterboxing if the CDN rounded the sample dimensions.
const bounds = computed(() => {
  const { width, height } = props.post.dimensions
  const ratio = props.size ? props.size.width / props.size.height * height! / width! : 1
  return { width: Math.min(1, ratio) * 100 + '%', height: Math.min(1, 1 / ratio) * 100 + '%' }
})
function region(n: Region) {
  const { width, height } = props.post.dimensions
  return {
    left: n.position.x / width! * 100 + '%', top: n.position.y / height! * 100 + '%',
    width: n.dimensions.width / width! * 100 + '%', height: n.dimensions.height / height! * 100 + '%',
    ...(embedded.value ? n.box : {})
  }
}
</script>

<template>
  <div v-if="open && notes?.length" class="note-frame" :style="frame">
    <div ref="layer" class="note-bounds" :class="{ embedded, reveal: visible }" :style="bounds">
      <div v-for="(n, i) in notes" :key="n.id" class="region" :data-near="embedded ? undefined : ''" :style="region(n)"
        role="button" tabindex="0" :aria-label="'Note ' + (i + 1)" :aria-expanded="selected === i"
        @pointerenter="hover(i, $event)" @pointerleave="dismiss.start()"
        @keydown.enter.prevent.self="choose(i)" @keydown.space.prevent.self="choose(i)"
        @click="choose(i)">
        <div v-if="embedded" class="ink" :style="{ transform: 'scale(' + scale + ')', width: 100 / scale + '%', height: 100 / scale + '%' }">
          <component :is="n.render" />
        </div>
      </div>
    </div>
  </div>
  <button type="button" class="button glass button-s notes-toggle"
    :class="{ visible }" :aria-expanded="open" data-shortcut="post-notes" :aria-keyshortcuts="ariaKeys('post-notes')"
    @pointerenter="$event.pointerType === 'mouse' && emit('hold', true)" @pointerleave="emit('hold', false)"
    @focus="($event.target as Element).matches(':focus-visible') && emit('hold', true)" @blur="emit('hold', false)" @click="flip">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d="M8 18 4 22v-6a8 8 0 0 1-2-5C2 6 6 3 12 3s10 3 10 8-4 8-10 8zM8 9h8m-8 4h5"/>
    </svg>
    {{ open ? 'Hide notes' : 'Notes' }}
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
  <div v-if="open && !notes?.length && (visible || loading || !notes)" class="status glass glass-rim" role="status">
    <button v-if="!loading && !notes" type="button" class="button button-quiet" @click="start">Couldn’t load notes. Retry</button>
    <span v-else>{{ loading ? 'Loading notes…' : 'No notes on this post.' }}</span>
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
  opacity: var(--near, 0);
  background: radial-gradient(ellipse at center, hsl(var(--neutral-light) / 28%), hsl(var(--primary-light) / 12%));
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light)), inset 0 0 0 2px hsl(var(--accent));
  transition: opacity var(--dur-glide) var(--ease-out-soft);
}
.note-bounds:not(.embedded) .region:is(:hover, :focus-visible, [aria-expanded=true]) { opacity: 1; }
@media (any-pointer: coarse) {
  .note-bounds.reveal:not(.embedded) .region { opacity: 1; }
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
.notes-toggle svg { color: hsl(var(--link)); }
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
