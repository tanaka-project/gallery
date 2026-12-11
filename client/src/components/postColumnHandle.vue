<script setup lang="ts">
import { ref } from 'vue'
import { clampInfoWidth, infoWidth, type InfoSide } from '@/modules/postViewer'

// The grip between the stage and a side column. Dragging it, or the arrow
// keys, changes the column's width; a double click or Enter brings it back.
const props = defineProps<{ side: Exclude<InfoSide, 'below'>; width: number }>()
const emit = defineEmits<{ 'update:width': [rem: number] }>()

const grip = ref<HTMLElement>()
const dragging = ref(false)
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

function widthAt(clientX: number) {
  const container = grip.value?.parentElement
  if (!container) return props.width
  const box = container.getBoundingClientRect()
  const style = getComputedStyle(container)
  const gap = parseFloat(style.columnGap) || 0
  const edge = props.side === 'right'
    ? box.right - (parseFloat(style.paddingRight) || 0) - clientX
    : clientX - box.left - (parseFloat(style.paddingLeft) || 0)
  return clampInfoWidth((edge - gap / 2) / rem())
}

function down(event: PointerEvent) {
  if (event.button !== 0) return
  grip.value?.setPointerCapture(event.pointerId)
  dragging.value = true
  event.preventDefault()
}
function move(event: PointerEvent) {
  if (dragging.value) emit('update:width', widthAt(event.clientX))
}
function up(event: PointerEvent) {
  dragging.value = false
  grip.value?.releasePointerCapture(event.pointerId)
}
function key(event: KeyboardEvent) {
  // The arrow points the way the column grows: left for a column on the right.
  const grow = props.side === 'right' ? 'ArrowLeft' : 'ArrowRight'
  const shrink = props.side === 'right' ? 'ArrowRight' : 'ArrowLeft'
  const step = event.shiftKey ? 4 : 1
  if (event.key === grow) emit('update:width', clampInfoWidth(props.width + step))
  else if (event.key === shrink) emit('update:width', clampInfoWidth(props.width - step))
  else if (event.key === 'Enter') emit('update:width', infoWidth.default)
  else return
  event.preventDefault()
}
</script>

<template>
  <div
    ref="grip"
    class="column-handle"
    :class="[`is-${side}`, { 'is-dragging': dragging }]"
    role="separator"
    aria-orientation="vertical"
    aria-label="Resize the information column"
    :aria-valuemin="infoWidth.min"
    :aria-valuemax="infoWidth.max"
    :aria-valuenow="Math.round(width)"
    tabindex="0"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @keydown="key"
    @dblclick="emit('update:width', infoWidth.default)"
  />
</template>

<style scoped>
/* Sits in the gap between the columns; the line shows on hover, focus and drag. */
.column-handle {
  --_grip: 1.25rem;
  position: absolute;
  inset-block: 0;
  width: var(--_grip);
  cursor: col-resize;
  touch-action: none;
  outline: none;
}
.column-handle.is-right { right: calc(1rem + var(--info-width) + 0.5rem - var(--_grip) / 2); }
.column-handle.is-left { left: calc(1rem + var(--info-width) + 0.5rem - var(--_grip) / 2); }
.column-handle::after {
  content: '';
  position: absolute;
  inset-block: 0.5rem;
  inset-inline: calc(50% - 1.5px);
  border-radius: 1.5px;
  background: hsl(var(--primary-light) / 70%);
  opacity: 0;
  transition: opacity 150ms;
}
.column-handle:is(:hover, :focus-visible, .is-dragging)::after { opacity: 1; }
@media (hover: none) { .column-handle { display: none; } }
@media (max-width: 1024px) { .column-handle { display: none; } }
</style>
