<script setup lang="ts">
import { recording } from '@/modules/activity'
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5" aria-hidden="true">
    <use href="#icon-page-recents" />
    <g class="charge" opacity="0">
      <rect x="3" y="5" width="12" height="14" rx="2" fill="currentColor" opacity=".45" />
      <path d="M10 6L6 12H10L6 18" stroke="currentColor" stroke-linejoin="round" />
    </g>
    <g v-if="recording.status !== 'on'" class="indicator" transform="translate(19 17)" stroke-linecap="round">
      <circle r="8.5" fill="hsl(var(--surface-sunken))" />
      <g class="filament" stroke="currentColor" stroke-width="2">
        <path v-if="recording.status === 'paused'" d="M-2.5 -4V4M2.5 -4V4" stroke-width="3" />
        <rect v-else-if="recording.status === 'off'" x="-3.6" y="-3.6" width="7.2" height="7.2" rx="1" fill="currentColor" stroke="none" />
        <template v-else-if="recording.status === 'no-search'">
          <circle cx="-2" cy="-2" r="4" />
          <path d="M1 1L5 5" stroke-width="2.7" />
        </template>
        <path v-else d="M-6.5 0Q0 -8 6.5 0Q0 8 -6.5 0ZM-4 -5L4 5" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
svg { overflow: visible; }
.charge { color: hsl(146 95% 78%); filter: drop-shadow(0 0 3px currentColor); }
.indicator { color: hsl(var(--lux)); }
html:not(.no-lighting) .filament { filter: drop-shadow(0 0 var(--space-1) currentColor); }
</style>
