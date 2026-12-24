<script setup lang="ts">
import { useId } from 'vue'
import { recording } from '@/modules/activity'

const cutout = useId()
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
    <clipPath :id="cutout">
      <path d="M0 0H24V24H13V19A10.5 9 0 0 0 2.5 10H0Z" />
      <!-- Round the cut ends of the microwave’s 1.5-unit stroke. -->
      <circle cx="2" cy="10" r=".75" />
      <circle cx="13" cy="20" r=".75" />
    </clipPath>
    <g :clip-path="recording.status === 'on' ? undefined : `url(#${cutout})`">
      <use href="#icon-page-recents" />
      <g class="charge" opacity="0">
        <rect x="3" y="5" width="12" height="14" rx="2" fill="currentColor" opacity=".45" />
        <path d="M10 6L6 12H10L6 18" stroke="currentColor" stroke-linejoin="round" />
      </g>
    </g>
    <g v-if="recording.status !== 'on'" transform="translate(2.5 19)" stroke-linecap="round">
      <g class="filament" stroke="currentColor" stroke-width="2">
        <path v-if="recording.status === 'paused'" d="M-2.5 -4V4M2.5 -4V4" stroke-width="3" />
        <rect v-else-if="recording.status === 'off'" x="-3.6" y="-3.6" width="7.2" height="7.2" rx="1" fill="currentColor" stroke="none" />
        <template v-else-if="recording.status === 'no-search'">
          <circle cx="-2" cy="-2" r="4" />
          <path d="M1 1L5 5" stroke-width="2.7" />
        </template>
        <path v-else d="M-6.5 0Q0 -8 6.5 0Q0 8 -6.5 0Z" />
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
