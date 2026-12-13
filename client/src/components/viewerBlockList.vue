<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import { useEventListener } from '@vueuse/core'
import { infoBlocks, visibleInfoBlocks, type InfoBlockId } from '@/modules/postViewer'
import { announce } from '@/modules/shortcuts'

const props = defineProps<{ labels: Record<InfoBlockId, string>; selected?: string }>()
const emit = defineEmits<{ edit: [id: InfoBlockId] }>()
const list = ref<HTMLElement>()
const blocks = visibleInfoBlocks
const hidden = computed(() => infoBlocks.value.filter(block => !block.visible))
const drag = ref<{ pointer: number; from: number; to: number; offset: number; y: number; dy: number; gap: number }>()
let frame = 0

function reorder(from: number, to: number) {
  if (from === to || !blocks.value[to]) return
  const order = [...blocks.value]
  const [item] = order.splice(from, 1)
  order.splice(to, 0, item)
  let index = 0
  infoBlocks.value = infoBlocks.value.map(block => block.visible ? order[index++] : block)
  announce(props.labels[item.id] + ', ' + (to + 1) + ' of ' + order.length)
}

function start(event: PointerEvent, from: number) {
  if (event.button !== 0 || drag.value || blocks.value.length < 2) return
  const handle = event.currentTarget as HTMLElement
  const row = handle.parentElement!
  handle.setPointerCapture(event.pointerId)
  drag.value = { pointer: event.pointerId, from, to: from, y: event.clientY,
    offset: event.clientY - row.getBoundingClientRect().top, dy: 0,
    gap: row.offsetHeight + parseFloat(getComputedStyle(list.value!).rowGap) }
  frame = requestAnimationFrame(update)
}

// Keep the DOM order stable during pointer capture. Translate the neighbours
// across the gap and persist only the final drop, so cancelling costs no write.
function update() {
  const d = drag.value
  const root = list.value
  if (!d || !root) return
  const top = root.getBoundingClientRect().top
  const rows = Array.from(root.children) as HTMLElement[]
  const row = rows[d.from]
  if (!row) return cancel()
  const y = d.y - top - d.offset
  d.dy = y - row.offsetTop
  d.to = rows.filter((other, i) => i !== d.from &&
    other.offsetTop + other.offsetHeight / 2 < y + (i > d.from ? row.offsetHeight : 0)).length
  if (d.y < 80 || d.y > innerHeight - 80) window.scrollBy(0, d.y < 80 ? -9 : 9)
  frame = requestAnimationFrame(update)
}

function shift(index: number) {
  const d = drag.value
  if (!d) return
  if (index === d.from) return d.dy
  if (index > d.from && index <= d.to) return -d.gap
  if (index < d.from && index >= d.to) return d.gap
  return 0
}

function cancel() {
  cancelAnimationFrame(frame)
  drag.value = undefined
}
function drop(event: PointerEvent) {
  const d = drag.value
  if (!d || event.pointerId !== d.pointer) return
  d.y = event.clientY
  cancelAnimationFrame(frame)
  update()
  cancel()
  reorder(d.from, d.to)
}
useEventListener(window, 'keydown', event => {
  if (drag.value && event.key === 'Escape') {
    event.stopImmediatePropagation()
    cancel()
  }
}, true)
useEventListener(window, 'blur', cancel)
onBeforeUnmount(cancel)
</script>

<template>
  <div class="column">
    <div ref="list" class="blocks" :class="{ dragging: drag }">
      <div v-for="({ id }, i) in blocks" :key="id" class="block" :data-block="id" :class="{ lifted: drag?.from === i, selected: selected === id }"
        :style="{ translate: '0 ' + (shift(i) || 0) + 'px' }">
        <button class="edit" :aria-label="'Edit ' + labels[id]" @click="emit('edit', id)">
          <span class="caption"><span :class="{ 'grad-type': !['actions', 'navigation'].includes(id) }">{{ id === 'relations' ? 'Related posts' : labels[id] }}</span> <Icon name="page-preferences" size="1rem" /></span>
        </button>
        <ViewerBlockSample :id="id" />
        <button v-if="blocks.length > 1" class="grip" :aria-label="'Move ' + labels[id]"
          data-tip="Drag or use the up and down arrows"
          @pointerdown="start($event, i)" @pointermove="drag && drag.pointer === $event.pointerId && (drag.y = $event.clientY)"
          @pointerup="drop" @lostpointercapture="cancel" @pointercancel="cancel"
          @keydown.up.stop.prevent="reorder(i, i - 1)" @keydown.down.stop.prevent="reorder(i, i + 1)">
          <svg width="16" height="22" viewBox="0 0 16 22" fill="currentColor">
            <g v-for="y in [5,11,17]" :key="y"><circle cx="5" :cy="y" r="1.6"/><circle cx="11" :cy="y" r="1.6"/></g>
          </svg>
        </button>
      </div>
    </div>
    <div v-if="hidden.length" class="restore">
      Hidden
      <button v-for="item in hidden" :key="item.id" class="button button-m"
        @click="infoBlocks = infoBlocks.map(b => b.id === item.id ? { ...b, visible: true } : b)">
        + {{ labels[item.id] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.column { min-width: 0; }
.blocks { display: grid; position: relative; gap: var(--space-2); }
.block { position: relative; border-radius: var(--radius-s); padding: var(--space-4); background: hsl(var(--surface) / 35%); }
.dragging .block:not(.lifted) { transition: translate var(--dur-snap) var(--ease-out-soft); }
.lifted { z-index: 2; box-shadow: var(--shadow-float); }
.edit, .grip {
  display: grid; background: none; border: 0; color: inherit; border-radius: inherit;
}
.edit { width: 100%; padding: 0; text-align: left; margin-bottom: var(--space-3); }
.edit::after { content: ""; position: absolute; inset: 0; z-index: 1; }
.caption { display: flex; align-items: center; gap: var(--space-2); font-size: var(--type-meta); font-weight: 700; color: hsl(var(--text-muted)); }
.caption .grad-type { font-size: var(--type-title); }
.grip { z-index: 2; position: absolute; right: 0; top: 0; width: 2.75rem; height: 2.75rem; place-items: center; touch-action: none; cursor: grab; }
.grip:active { cursor: grabbing; }
.block:is(:hover,:focus-within,.lifted,.selected) { outline: 2px solid hsl(var(--primary-light)); }
.block:is(:hover,:focus-within,.lifted,.selected) .edit::after { content: ""; position: absolute; inset: 0; z-index: 1; }
.caption { color: hsl(var(--link)); }
.restore { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); font-size: var(--type-meta); }
</style>
