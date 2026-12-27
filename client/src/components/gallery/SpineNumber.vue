<script setup lang="ts">
defineProps<{ text: string; reserve: string }>()
</script>

<template>
  <span class="number" :class="{ count: text.includes('/') }" :data-reserve="reserve"><span>{{ text }}</span></span>
</template>

<style scoped>
/* Size against real glyphs in either writing direction, including the
   prefix and sign. Keep the slash still as the current rank gains digits. */
.number {
  display: inline-grid;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  line-height: 1;
}
.number::before, .number > span { grid-area: 1 / 1; }
.number::before { content: attr(data-reserve); visibility: hidden; }
.number > span { text-align: center; }
.number.count > span { text-align: end; }
</style>
