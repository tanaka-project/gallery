<script setup lang="ts">
import SpineDate from './SpineDate.vue'

defineProps<{ position: number; visible: boolean; text: string; date?: number }>()
</script>

<template>
  <span class="readout" :class="{ visible, above: position > 50 }"
    :style="{ top: position + 'dvh' }" aria-hidden="true">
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
  transform: translateY(var(--space-7));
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
.above { transform: translateY(calc(-100% - var(--space-7))); }
.visible { opacity: 1; transition-duration: var(--dur-snap); }
</style>
