<script setup lang="ts" generic="T extends { id: string; visible?: boolean }">
const props = defineProps<{ items: T[]; labels: Record<string, string> }>()
const emit = defineEmits<{ change: [items: T[]] }>()

function move(from: number, step: number) {
  const next = [...props.items]
  next.splice(from + step, 0, ...next.splice(from, 1))
  emit('change', next)
}

function toggle(item: T) {
  emit('change', props.items.map(row => row === item ? { ...row, visible: !row.visible } : row))
}
</script>

<template>
  <ol>
    <li v-for="(item, i) in items" :key="item.id">
      <label v-if="item.visible !== undefined" class="check">
        <input type="checkbox" :checked="item.visible" @change="toggle(item)">
        {{ labels[item.id] }}
      </label>
      <span v-else :class="'tag-' + item.id">{{ labels[item.id] }}</span>
<span class="button-group">
        <button v-for="step in [-1, 1]" :key="step" class="button button-quiet button-icon"
          :disabled="!items[i + step]" :aria-label="'Move ' + labels[item.id] + (step < 0 ? ' up' : ' down')"
          @click="move(i, step)">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path :d="step < 0 ? 'M4 11l5-5 5 5' : 'M4 7l5 5 5-5'" />
          </svg>
        </button>
      </span>
    </li>
  </ol>
</template>

<style scoped>
ol { margin: 0; padding: 0; }
li { display: flex; align-items: center; min-height: 2.85rem; font-weight: 700; font-size: var(--type-control-l); }
li + li { border-top: 1px solid hsl(var(--line)); }
li > :first-child { flex: 1; }
label { min-height: 2.75rem; cursor: pointer; }
</style>
