<script setup lang="ts">
import { ref, watch } from 'vue'
import { shiftFrame, type MeterShift } from '@/modules/divergence'
import { reduceMotion } from '@/modules/interfaceSettings'

const props = defineProps<{ shift: MeterShift }>()
const value = ref('')
const previous = ref('')
watch(() => props.shift, (shift, _, onCleanup) => {
  previous.value = ''
  value.value = shift.to
  if (reduceMotion()) return
  const start = performance.now()
  let raf: number
  let last = -1
  function roll() {
    const tick = Math.min(12, Math.floor((performance.now() - start) / 90))
    if (tick !== last) {
      previous.value = last < 0 ? '' : value.value
      value.value = shiftFrame(shift, tick)
      last = tick
    }
    if (tick < 12) raf = requestAnimationFrame(roll)
  }
  roll()
  onCleanup(() => cancelAnimationFrame(raf))
}, { immediate: true })
</script>

<template>
  <DivergenceMeter :value :previous />
</template>
