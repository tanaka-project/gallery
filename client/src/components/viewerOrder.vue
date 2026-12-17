<script setup lang="ts" generic="T extends { id: string; visible?: boolean }">
import { useReorder } from '@/modules/reorder'

const props = defineProps<{ items: T[]; labels: Record<string, string> }>()
const emit = defineEmits<{ change: [items: T[]] }>()

const { list, drag, shift, handle } = useReorder(move)

function move(from: number, to: number) {
  if (from === to || !props.items[to]) return
  const next = [...props.items]
  next.splice(to, 0, ...next.splice(from, 1))
  emit('change', next)
}

function toggle(item: T) {
  emit('change', props.items.map(row => row === item ? { ...row, visible: !row.visible } : row))
}
</script>

<template>
  <ol ref="list" class="list" :class="{ dragging: drag }" data-spotlight>
    <li v-for="(item, i) in items" :key="item.id" class="list-row"
      :class="{ lifted: drag?.from === i }" :style="{ translate: '0 ' + (shift(i) || 0) + 'px' }">
      <label v-if="item.visible !== undefined" class="name check">
        <input type="checkbox" :checked="item.visible" @change="toggle(item)">
        {{ labels[item.id] }}
      </label>
      <span v-else class="name" :class="'tag-' + item.id">{{ labels[item.id] }}</span>
      <span class="button-group">
        <button v-for="step in [-1, 1]" :key="step" class="button button-quiet button-icon button-s"
          :disabled="!items[i + step]" :aria-label="'Move ' + labels[item.id] + (step < 0 ? ' up' : ' down')"
          @click="move(i, i + step)">
          <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path :d="step < 0 ? 'M4 11l5-5 5 5' : 'M4 7l5 5 5-5'" />
          </svg>
        </button>
      </span>
      <ReorderHandle v-bind="handle(i)" size="s" :label="labels[item.id]" @step="move(i, i + $event)" />
    </li>
  </ol>
</template>

<style scoped>
/* The floating card already supplies the list surface. */
.list { position: relative; background: none; padding: 0; }
/* The controls are a size below the row, so the handle sits evenly inset at
   its end and takes the row's corner less that inset. */
.list-row { --row-inset: calc((var(--size-m) - var(--size-s)) / 2); padding-inline: var(--inset-m) var(--row-inset); gap: var(--space-2); }
/* A checkbox at the start sits evenly inset, as the handle does at the end. */
.list-row:has(> .check) { padding-inline-start: calc((var(--size-m) - var(--size-xs)) / 2); }
.list-row > .grip { border-radius: calc(var(--row-radius) - var(--row-inset)); }
.name { flex: 1; min-width: 0; min-height: var(--size-m); display: flex; align-items: center; font-size: var(--type-control-m); font-weight: 700; }
.dragging .list-row:not(.lifted) { transition: translate var(--dur-glide) var(--ease-out-soft); }
.lifted { z-index: 1; background: hsl(var(--surface)); box-shadow: var(--shadow-float); }
</style>
