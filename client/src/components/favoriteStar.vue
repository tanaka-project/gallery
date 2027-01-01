<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ menu?: boolean; heart?: string }>()
const maskId = useId()
const fillId = useId()
</script>

<template>
  <svg class="favorite-star" :class="{ expanded: !menu }" :viewBox="menu ? '0 0 24 24' : '-16 -20 60 60'" fill="none" stroke-width="1.5" aria-hidden="true">
    <template v-if="menu">
      <mask :id="maskId" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="white" />
        <use class="star-turn" href="#favorite-shape" fill="black" stroke="black" />
      </mask>
      <rect x="2" y="7" width="15" height="15" rx="5.25" fill="currentColor" fill-opacity=".4"
        stroke="currentColor" :mask="`url(#${maskId})`" />
    </template>
    <path v-if="heart" :d="heart" transform="translate(4 0) scale(.6265664)"
      stroke="currentColor" stroke-width="2.66" fill="url(#tanaka-sunset-fill)" />
    <!-- Rotate the silhouette while the sunset stays vertical. Paint the full stroke last. -->
    <clipPath :id="fillId">
      <use class="star-turn" href="#favorite-shape" />
    </clipPath>
    <rect v-show="!heart" class="star-fill" x="2" y="-1" width="24" height="24" fill="url(#tanaka-sunset-fill)"
      :clip-path="`url(#${fillId})`" />
    <use v-show="!heart" class="star-turn" href="#favorite-shape" stroke="currentColor" />
    <g transform="translate(14 10.82)">
      <path v-for="i in 6" :key="i" class="star-spark" opacity="0" stroke="none"
        :fill="i % 2 ? 'var(--g-top)' : 'var(--g-bot)'"
        d="M0 -2.5L.65 -.65 2.5 0 .65 .65 0 2.5 -.65 .65 -2.5 0 -.65 -.65Z" />
    </g>
  </svg>
</template>

<style scoped>
.favorite-star { overflow: visible; }
/* Reserve drawing room inside the SVG even when WebKit clips a filtered layer.
   A 5-point star carries less visual mass than a square or circle, so it draws
   slightly larger than the 1.5rem layout box while keeping the label aligned. */
.glass .favorite-star { --star-size: 1.15rem; --star-box: 1.15rem; }
.favorite-star.expanded {
  --drawing-size: var(--star-size, 1.75rem);
  --layout-size: var(--star-box, 1.5rem);
  width: calc(3 * var(--drawing-size));
  height: calc(3 * var(--drawing-size));
  margin: calc((var(--layout-size) - 3 * var(--drawing-size)) / 2);
  flex: none;
  pointer-events: none;
}
.star-turn { transform-origin: 14px 10.82px; }
.star-fill { opacity: 0; }
[aria-pressed="true"] > .favorite-star .star-fill { opacity: 1; }
</style>
