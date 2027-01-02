<script setup lang="ts">
withDefaults(defineProps<{ label: string; size?: 'm' | 's' }>(), { size: 'm' })
defineEmits<{ step: [direction: number] }>()
</script>

<template>
  <button type="button" :class="`button button-quiet button-icon button-${size} grip`"
    :aria-label="'Move ' + label" data-tip="Drag or use the up and down arrows"
    @keydown.up.stop.prevent="$emit('step', -1)" @keydown.down.stop.prevent="$emit('step', 1)">
    <Icon name="ui-grip-vertical" />
  </button>
</template>

<style scoped>
.grip {
  touch-action: none;
  color: hsl(var(--text-muted));
  opacity: 0.65;
}

.grip:hover,
.grip:focus-visible {
  color: hsl(var(--neutral-light));
  opacity: 1;
}
</style>
