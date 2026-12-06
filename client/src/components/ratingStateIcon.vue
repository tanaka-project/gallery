<script setup lang="ts">
// Rating states in the search and gallery controls: an open eye shows posts,
// a dashed eye blurs them, and a crossed eye leaves them out of the search.
// Drawn in the akar-icons style; replace the paths to restyle them.
defineProps<{ state: 'off' | 'blur' | 'on' }>()
</script>

<template>
  <svg class="rating-state-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"
      :stroke-dasharray="state === 'blur' ? '2.2 2.8' : undefined"
    />
    <circle cx="12" cy="12" r="3" :fill="state === 'blur' ? 'currentColor' : 'none'" />
    <path v-if="state === 'off'" d="M3.5 3.5l17 17" />
  </svg>
</template>

<style scoped>
.rating-state-icon {
  width: 1.05em;
  height: 1.05em;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
