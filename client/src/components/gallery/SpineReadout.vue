<script setup lang="ts">
import SpineDate from './SpineDate.vue'

defineProps<{ visible: boolean; text: string; date?: number }>()
</script>

<template>
  <span class="readout" :class="{ visible, dated: date !== undefined }" aria-hidden="true">
    <SpineDate v-if="date !== undefined && Number.isFinite(date)" :value="date" clock />
    <template v-else>{{ text }}</template>
  </span>
</template>

<style scoped>
.readout {
  position: fixed;
  right: var(--space-4);
  writing-mode: vertical-rl;
  box-sizing: border-box;
  block-size: var(--space-5);
  text-align: center;
  top: var(--position, calc(35dvh + var(--space-7)));
  transform: translateY(var(--readout-shift, 0%));
  pointer-events: none;
  padding: var(--space-2) var(--space-1);
  border-radius: var(--radius-xs) 0 0 var(--radius-xs);
  color: hsl(var(--neutral-light));
  background: hsl(var(--surface-sunken) / 80%);
  font-size: var(--type-label);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  opacity: 0;
  transition: opacity calc(var(--dur-spring) + var(--dur-glide)) var(--ease-out-soft);
}
.dated { color: hsl(var(--primary-text)); }
.visible { opacity: calc(1 - var(--caption, 0)); transition-duration: var(--dur-snap); }
</style>
