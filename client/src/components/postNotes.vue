<script setup lang="ts">
import { computed, ref, type CSSProperties } from 'vue'
import type { Note } from 'zen-bridge'
import type { Board } from '@/modules/boards'
import type { Post } from '@/modules/safebooru'
import { useShortcuts } from '@/modules/shortcuts'

const props = defineProps<{
  board: Board
  post: Post
  frame: CSSProperties
  size?: { width: number; height: number }
}>()
const open = ref(false)
const loading = ref(false)
const notes = ref<Note[]>()
const selected = ref(-1)
const toggle = ref<HTMLButtonElement>()
const current = computed(() => notes.value?.[selected.value])
const above = computed(() => {
  const note = current.value
  return note && note.position.y + note.dimensions.height / 2 > props.post.dimensions.height! / 2
})

// Read board markup as inert text. Never mount nodes from the board.
function plain(body: string) {
  const template = document.createElement('template')
  template.innerHTML = body.replace(/<br\s*\/?>|<\/p>/gi, '\n')
  template.content.querySelectorAll('style,script').forEach(node => node.remove())
  return template.content.textContent?.trim() ?? ''
}

async function start() {
  open.value = true
  if (notes.value || loading.value) return
  loading.value = true
  try {
    const rows = await props.board.notes(props.post.id)
    notes.value = rows.filter(n => n.active && n.postId === props.post.id &&
      n.dimensions.width > 0 && n.dimensions.height > 0)
      .map(n => ({ ...n, content: plain(n.content) })).filter(n => n.content)
      .sort((a, b) => a.position.y - b.position.y || b.position.x - a.position.x)
  } catch {
    notes.value = undefined
  } finally {
    loading.value = false
  }
}
function close() {
  open.value = false
  selected.value = -1
  toggle.value?.focus({ preventScroll: true })
}
useShortcuts({ close: { when: () => open.value, run: close } })

// Account for letterboxing if the CDN rounded the sample dimensions.
const bounds = computed(() => {
  const { width, height } = props.post.dimensions
  const ratio = props.size ? props.size.width / props.size.height * height! / width! : 1
  return { width: Math.min(1, ratio) * 100 + '%', height: Math.min(1, 1 / ratio) * 100 + '%' }
})
function region(n: Note) {
  const { width, height } = props.post.dimensions
  return {
    left: n.position.x / width! * 100 + '%', top: n.position.y / height! * 100 + '%',
    width: n.dimensions.width / width! * 100 + '%', height: n.dimensions.height / height! * 100 + '%'
  }
}
function step(delta: number) {
  const count = notes.value!.length
  selected.value = selected.value < 0 ? (delta > 0 ? 0 : count - 1) : (selected.value + delta + count) % count
}
</script>

<template>
  <div v-if="open && notes?.length" class="note-frame" :style="frame">
    <div class="note-bounds" :style="bounds">
      <button v-for="(n, i) in notes" :key="n.id" type="button" class="region"
        :style="region(n)" :aria-label="'Note ' + (i + 1)" :aria-pressed="selected === i"
        @click="selected = selected === i ? -1 : i" />
    </div>
  </div>
  <button ref="toggle" type="button" class="button glass button-s notes-toggle"
    :aria-expanded="open" @click="open ? close() : start()">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d="M8 18 4 22v-6a8 8 0 0 1-2-5C2 6 6 3 12 3s10 3 10 8-4 8-10 8zM8 9h8m-8 4h5"/>
    </svg>
    {{ open ? 'Hide notes' : 'Notes' }}
  </button>
  <div v-if="open" class="reader glass glass-rim" :class="{ above }" @touchstart.stop>
    <div v-if="notes?.length" class="button-group">
      <button v-if="notes.length > 1" type="button" class="button button-quiet button-icon" aria-label="Previous note" @click="step(-1)">←</button>
      <button type="button" class="button button-quiet" :aria-label="current ? 'Show all regions' : undefined" @click="selected = current ? -1 : 0">
        {{ current ? (selected + 1) + ' / ' + notes.length : 'Read ' + notes.length + (notes.length === 1 ? ' note' : ' notes') }}
      </button>
      <button v-if="notes.length > 1" type="button" class="button button-quiet button-icon" aria-label="Next note" @click="step(1)">→</button>
    </div>
    <button v-else-if="!loading && !notes" type="button" class="button button-quiet" @click="start">Couldn’t load notes. Retry</button>
    <div aria-live="polite">
      <div v-if="current" :key="current.id" class="translation">{{ current.content }}</div>
      <div v-else-if="loading || notes?.length === 0" class="translation">{{ loading ? 'Loading notes…' : 'No notes on this post.' }}</div>
    </div>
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
.note-bounds { position: relative; overflow: hidden; }
.region {
  position: absolute;
  pointer-events: auto;
  padding: 0;
  border: none;
  cursor: pointer;
  border-radius: var(--radius-xs);
  background: hsl(var(--primary-light) / 14%);
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light)), inset 0 0 0 2px hsl(var(--accent));
}
.region:hover, .region:focus-visible, .region[aria-pressed=true] {
  background: hsl(var(--primary-light) / 38%);
  box-shadow: inset 0 0 0 2px hsl(var(--primary-light)), inset 0 0 0 3px hsl(var(--accent));
}
.notes-toggle, .reader {
  position: absolute;
  z-index: 1;
  left: max(var(--space-3), env(safe-area-inset-left));
  top: max(var(--space-3), calc(var(--safe-top) + var(--space-2)));
}
.notes-toggle svg { color: hsl(var(--link)); }
.reader {
  top: auto;
  bottom: calc(var(--space-7) + var(--space-6) + env(safe-area-inset-bottom));
  justify-self: center;
  left: auto;
  max-width: min(36rem, 94%);
  border-radius: var(--radius-m);
  padding: var(--space-1);
  background: var(--fill-glass);
  text-align: center;
}
.reader.above {
  top: calc(var(--space-7) + var(--safe-top));
  bottom: auto;
}
.button-group { justify-content: center; }
.button-group > .button:not(.button-icon) { color: hsl(var(--link)); }
.translation {
  max-height: 24svh;
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--space-2) var(--space-4);
  text-align: start;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
:global(.post-stage:is(.is-sliding, .is-pulling)) .note-frame { visibility: hidden; }
</style>
