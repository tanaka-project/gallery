<script setup lang="ts">
import SpineDate from './SpineDate.vue'
import SpineNumber from './SpineNumber.vue'

defineProps<{ visible: boolean; text: string; reserve: string; date?: number; datedCount: boolean }>()
</script>

<template>
  <span class="readout" :class="{ visible, dated: date !== undefined }" aria-hidden="true">
    <SpineDate v-if="date !== undefined && Number.isFinite(date)" :value="date" :clock="!datedCount" />
    <i v-if="datedCount" />
    <SpineNumber v-if="text" :text="text" :reserve="reserve" />
  </span>
</template>

<style scoped>
.readout {
  position: fixed;
  right: calc(var(--rest-length, var(--space-4)) + var(--space-1));
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .35em;
  writing-mode: vertical-rl;
  box-sizing: border-box;
  block-size: var(--space-5);
  text-align: center;
  top: var(--position, calc(35dvh + var(--space-7)));
  transform: translateY(var(--readout-shift, 0%));
  pointer-events: none;
  padding: var(--space-2) var(--space-1);
  border-radius: 999px;
  color: hsl(var(--neutral-light));
  background: hsl(var(--surface-sunken) / 80%);
  font-size: var(--type-label);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  opacity: 0;
  transition: opacity calc(var(--dur-spring) + var(--dur-glide)) var(--ease-out-soft);
}
.readout i {
  inline-size: .24em;
  block-size: .24em;
  border-radius: 50%;
  background: currentColor;
}
.dated { color: hsl(var(--primary-text)); }
.visible { opacity: calc(1 - var(--caption, 0)); transition-duration: var(--dur-snap); }
</style>
