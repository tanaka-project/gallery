<script setup lang="ts">
import { computed } from 'vue'
import { alternates, arrows, sketches, strokes } from './marginSketches'
import { lettering } from './marginLettering'

const props = defineProps<{ motif?: keyof typeof sketches | 'bookmark'; label?: string; seed: number }>()
const writing = computed(() => lettering(props.label ?? '', props.seed))
const length = computed(() => Math.min(98, writing.value?.width ?? 96))
const angle = computed(() => props.label ? props.seed % 5 - 2 : props.seed % 17 - 8)
</script>

<template>
  <svg v-if="label" class="ink chapter" :style="{ rotate: angle + 'deg' }"
    :viewBox="'0 0 16 ' + (15 + length)" aria-hidden="true">
    <path :d="strokes[seed % strokes.length]" />
    <g v-if="writing" :transform="'translate(2.5 ' + (14 + length) + ') rotate(-90) scale(' + length / writing.width + ' 1)'">
      <path v-for="letter in writing.letters" :key="letter.x" :d="letter.path"
        :transform="'translate(' + letter.x + ' 0) rotate(' + letter.tilt + ' 3 5)'" />
    </g>
    <text v-else transform="translate(12 110) rotate(-90)" fill="currentColor" stroke="none" font-size="11">{{ label }}</text>
  </svg>
  <svg v-else-if="motif === 'bookmark'" class="ink bookmark" viewBox="0 0 42 24" aria-hidden="true">
    <path :d="arrows[seed % arrows.length]" />
  </svg>
  <svg v-else-if="motif" class="ink" :class="motif" :style="{ rotate: angle + 'deg' }"
    aria-hidden="true" viewBox="0 0 16 32">
    <path :d="(seed % 2 ? alternates : sketches)[motif]" pathLength="1" />
  </svg>
</template>

<style scoped>
.ink {
  display: block;
  opacity: .62;
  width: var(--margin, var(--space-4));
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  color: hsl(var(--text-muted));
}
.chapter { transform-origin: top center; }
.bookmark { opacity: .8; stroke-width: 2.5; color: hsl(var(--aer)); rotate: -4deg; }
.heart, .hearts, .love { color: hsl(var(--primary-light)); }
.star, .crown { color: hsl(var(--lux)); }
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) :is(.heart, .hearts, .love) path {
    stroke-dasharray: 1;
    animation: draw-heart var(--dur-spring) var(--ease-out-soft);
  }
}
@keyframes draw-heart { from { stroke-dashoffset: 1; } }
</style>
