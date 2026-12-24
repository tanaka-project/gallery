<script setup lang="ts">
import { computed, useId } from 'vue'
import { recording } from '@/modules/activity'

const cutout = useId()

// Leave 2.25 units between the ink edges, including the 0.75-radius
// microwave caps. The lens sets the left cut and its handle the bottom cut.
const cuts = {
  'no-post': { leftY: 11, bottomX: 12.87 },
  'no-search': { leftY: 9.14, bottomX: 9.65 },
  paused: { leftY: 10.97, bottomX: 9.5 },
  off: { leftY: 12.4, bottomX: 9.1 }
}
const cut = computed(() => {
  const { status } = recording.value
  return status === 'on' ? null : cuts[status]
})
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
    <clipPath v-if="cut" :id="cutout">
      <path :d="`M0 0H24V24H${cut.bottomX}V19Q${cut.bottomX} ${cut.leftY} 2.5 ${cut.leftY}H0Z`" />
      <!-- Round the cut ends of the microwave’s 1.5-unit stroke. -->
      <circle cx="2" :cy="cut.leftY" r=".75" />
      <circle :cx="cut.bottomX" cy="20" r=".75" />
    </clipPath>
    <g :clip-path="cut ? `url(#${cutout})` : undefined">
      <use href="#icon-page-recents" />
      <g class="charge" opacity="0">
        <rect x="3" y="5" width="12" height="14" rx="2" fill="currentColor" opacity=".45" />
        <path d="M10 6L6 12H10L6 18" stroke="currentColor" stroke-linejoin="round" />
      </g>
    </g>
    <g v-if="cut" transform="translate(2.5 19)" stroke-linecap="round">
      <g class="filament" stroke="currentColor" stroke-width="2">
        <path v-if="recording.status === 'paused'" d="M-2.5 -4V4M2.5 -4V4" stroke-width="3" />
        <rect v-else-if="recording.status === 'off'" x="-3.6" y="-3.6" width="7.2" height="7.2" rx="1" fill="currentColor" stroke="none" />
        <template v-else-if="recording.status === 'no-search'">
          <circle cx="-2" cy="-2" r="4" />
          <path d="M1 1L5 5" stroke-width="2.7" />
        </template>
        <path v-else stroke-linejoin="round" d="M-6.5 0Q0 -8 6.5 0Q0 8 -6.5 0Z" />
      </g>
      <path v-if="recording.status === 'no-search' || recording.status === 'no-post'"
        d="M-5 5L5 -5" stroke="currentColor" stroke-width="2" />
    </g>
  </svg>
</template>

<style scoped>
svg { overflow: visible; }
.charge { color: hsl(146 95% 78%); filter: drop-shadow(0 0 3px currentColor); }
.filament { color: hsl(var(--lux)); }
html:not(.no-lighting) .filament { filter: drop-shadow(0 0 var(--space-1) currentColor); }
</style>
