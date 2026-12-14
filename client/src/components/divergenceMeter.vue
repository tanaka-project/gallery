<script setup lang="ts">
defineProps<{ value: string; previous: string; bare?: boolean }>()

const digits = [
  'M0 -6C-4.6 -6 -4.6 6 0 6S4.6 -6 0 -6Z',
  'M-2.7 -3.4L0 -6V6M-2.6 6H2.6',
  'M-3.1 -3C-2.8 -7.5 3.2 -6.9 3.2 -3.2C3.2 -.5 -2.7 2 -3.2 6H3.2',
  'M-3 -5.9H3L-.9 -.9C4.8 -1.6 4.4 6 0 6Q-2.3 6 -3.1 4',
  'M1.5 6V-6L-3.6 2H3.6',
  'M3 -6H-2.6L-3 -.5C4.6 -4.4 5 6 0 6Q-2.1 6 -3.1 4.3',
  'M2.3 -6C-1.6 -4.4 -3.2 -.7 -3.2 2.4C-3.2 7.3 3.2 7.3 3.2 2.4S-3.2 -2.5 -3.2 2.4',
  'M-3.3 -6H3.3Q-1.6 .8 -1.6 6',
  'M0 0C-4.1 -1.5 -3.7 -6 0 -6S4.1 -1.5 0 0C-4.6 1.5 -4.3 6 0 6S4.6 1.5 0 0Z',
  'M-2.3 6C1.6 4.4 3.2 .7 3.2 -2.4C3.2 -7.3 -3.2 -7.3 -3.2 -2.4S3.2 2.5 3.2 -2.4'
]
</script>

<template>
  <svg viewBox="0 0 96 26" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <g v-for="(digit, i) in value" :key="i" :transform="`translate(${6 + i * 13 + (i ? 5 : 0)} 13)`">
      <path v-if="!bare"
        d="M0 -12.25Q.55 -10.25 1.65 -10C4.1 -9.45 5.5 -7.7 5.5 -5V5.5
           a5.5 5.5 0 0 1 -11 0V-5C-5.5 -7.7 -4.1 -9.45 -1.65 -10Q-.55 -10.25 0 -12.25Z"
        fill="currentColor" fill-opacity=".08" stroke-opacity=".35" />
      <path v-if="previous[i] && previous[i] !== digit" :key="'old' + previous[i]" class="ghost" :d="digits[+previous[i]]" />
      <path :key="digit" class="wire" :class="{ lit: previous[i] && previous[i] !== digit }" :d="digits[+digit]" />
    </g>
    <circle class="wire" cx="15" cy="18.5" r="1.1" fill="currentColor" stroke="none" />
  </svg>
</template>

<style scoped>
svg { width: 6rem; height: 1.625rem; color: hsl(27 100% 68%); overflow: visible; }
html:not(.no-lighting) .wire { filter: drop-shadow(0 0 2px hsl(18 100% 52% / 80%)); }
html:not(.no-lighting) .lit { animation: strike 85ms ease-out; }
@keyframes strike { from { stroke: hsl(35 100% 83%); } }
.ghost { opacity: 0; animation: discharge 85ms ease-out; }
@keyframes discharge { from { opacity: .42; } }
</style>
