<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ value: number; clock?: boolean }>()
const format = computed(() => new Intl.DateTimeFormat('en-GB', {
  timeZone: props.clock ? undefined : 'UTC',
  day: '2-digit', month: 'short', year: 'numeric',
  ...(props.clock ? { hour: '2-digit', minute: '2-digit' } : {})
}))
const parts = computed(() => format.value.formatToParts(props.value))
function part(type: string) {
  return parts.value.find(p => p.type === type)?.value
}
</script>

<template>
  <span class="segments">
    <span>{{ part('day') }}</span><span>{{ part('month') }}</span><span>{{ part('year') }}</span>
    <span v-if="clock">· {{ part('hour') }}:{{ part('minute') }}</span>
  </span>
</template>

<style scoped>
.segments {
  display: inline-grid;
  grid-template-columns: 2ch 2.8em 4ch;
  column-gap: var(--space-1);
  grid-auto-columns: 7ch;
  grid-auto-flow: column;
  text-align: center;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
