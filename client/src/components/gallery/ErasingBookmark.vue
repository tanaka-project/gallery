<script setup lang="ts">
import { useId } from 'vue'
import MarginInk from './MarginInk.vue'
import eraser from './cursor-eraser.svg'

defineProps<{ seed: number }>()
const mask = useId()
// One path drives both the rubber's bottom edge and the ink it removes.
const sweep = 'M1 9L40 5L2 22L39 18L4 36L38 32L5 49L36 47L6 64L38 61'
</script>

<template>
  <svg class="rub" viewBox="0 0 42 70" aria-hidden="true">
    <defs>
      <mask :id="mask" maskUnits="userSpaceOnUse" x="-4" y="-4" width="50" height="78">
        <rect x="-4" y="-4" width="50" height="78" fill="white" />
        <path :d="sweep" fill="none" stroke="black" stroke-width="24" stroke-linecap="round"
          stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">
          <animate attributeName="stroke-dashoffset" from="1" to="0" dur="480ms" fill="freeze" />
        </path>
      </mask>
    </defs>
    <g :mask="'url(#' + mask + ')'">
      <MarginInk class="copy" motif="bookmark" :seed="seed" />
    </g>
    <g class="crumbs" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none">
      <path d="M4 23l-4 3M35 10q5 1 4 4M14 43l3 2M29 56l5-3M5 61l-2 2" />
    </g>
    <image :href="eraser" x="-21" y="-55" width="63" height="63">
      <animateMotion :path="sweep" dur="480ms" fill="freeze" />
    </image>
  </svg>
</template>

<style scoped>
.rub {
  width: var(--margin);
  overflow: visible;
  z-index: 3;
  color: hsl(var(--aer));
}
.copy { --margin: 42px; height: 70px; }
image { animation: lift 120ms 460ms ease-out both; }
.crumbs { animation: scatter 560ms 110ms ease-out both; }
@keyframes lift { to { opacity: 0; translate: 6px -9px; } }
@keyframes scatter {
  0% { opacity: 0; }
  35% { opacity: .8; }
  100% { opacity: 0; translate: -4px 16px; }
}
</style>
