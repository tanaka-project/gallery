<script setup lang="ts">
withDefaults(defineProps<{ label: string; size?: 'm' | 's' }>(), { size: 'm' })
defineEmits<{ step: [direction: number] }>()
</script>

<template>
  <button type="button" :class="`button button-quiet button-icon button-${size} grip`"
    :aria-label="'Move ' + label" data-tip="Drag or use the up and down arrows"
    @keydown.up.stop.prevent="$emit('step', -1)" @keydown.down.stop.prevent="$emit('step', 1)">
    <svg viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">
      <g v-for="y in [4, 11, 18]" :key="y">
        <circle cx="7" :cy="y" r="2" /><circle cx="15" :cy="y" r="2" />
      </g>
    </svg>
  </button>
</template>

<style scoped>
.grip { touch-action: none; }
</style>
