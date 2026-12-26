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
    <span>{{ part('day') }}</span>
    <span class="month">{{ part('month')?.slice(0, 3) }}</span>
    <span>{{ part('year') }}</span>
    <template v-if="clock">
      <i aria-hidden="true" />
      <span>{{ part('hour') }}:{{ part('minute') }}</span>
    </template>
  </span>
</template>

<style scoped>
.segments {
  display: inline-flex;
  align-items: center;
  gap: .28em;
  line-height: 1;
  text-align: center;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.month { inline-size: 2em; }
.segments i {
  inline-size: .24em;
  block-size: .24em;
  border-radius: 50%;
  margin-inline: .12em;
  background: currentColor;
}
</style>
