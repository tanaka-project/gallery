<script setup lang="ts">
// A thin line along the foot of something that goes away by itself (the
// Undo bar, the shortcut toast): it runs out over the time left, so the
// going is no surprise. The parent is positioned and keys it to restart; it
// sits on the straight part of the parent's foot, `--countdown-inset` from
// each end (the parent's corner radius).
defineProps<{ duration: number }>()
</script>

<template>
  <span class="countdown-line" aria-hidden="true" :style="{ animationDuration: `${duration}ms` }" />
</template>

<style scoped>
.countdown-line {
  position: absolute;
  inset-inline: var(--countdown-inset, var(--radius-m));
  inset-block-end: 0;
  height: 2px;
  border-radius: 1px;
  background: hsl(var(--primary-light) / 45%);
  transform-origin: left center;
  animation: countdown linear forwards;
  pointer-events: none;
}
.countdown-line:dir(rtl) { transform-origin: right center; }
@keyframes countdown {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
</style>
