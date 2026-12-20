<script setup lang="ts">
import { computed } from 'vue'
import { assigned, defaults, keyCaps, shortcut } from '@/modules/shortcuts'

// Live keycaps from the user's current shortcut mapping (or the default when
// keyboard shortcuts are turned off, so Help still explains what the key is).
const props = defineProps<{
  id: string
  /** Optional explicit index when an entry has multiple bindings. */
  index?: number
}>()

const caps = computed(() => {
  const active = shortcut(props.id).keys
  const fallback = assigned(defaults.find((entry) => entry.id === props.id)!)
  const key = (active.length ? active : fallback)[props.index ?? 0]
  return key ? keyCaps(key) : []
})
</script>

<template>
  <span v-if="caps.length" class="help-key">
    <kbd v-for="(cap, i) in caps" :key="`${cap}-${i}`">{{ cap }}</kbd>
  </span>
</template>

<style scoped>
.help-key {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  vertical-align: baseline;
}
</style>
