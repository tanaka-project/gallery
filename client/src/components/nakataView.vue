<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { placement, perspective, type Eyes, type Mode, type Preview } from '@/modules/nakata'

const props = defineProps<{ result: Preview; mode: Mode; adjusted?: Eyes; guides?: boolean }>()
const frame = ref<HTMLElement>()
const { width } = useElementSize(frame)
const eyes = computed(() => props.adjusted ?? (props.result.reason ? undefined : props.result.eyes))
const transform = computed(() => {
  if (!eyes.value || !width.value) return 'rotate(-9deg)'
  return placement(eyes.value, props.mode === 'Perspective' ? perspective(props.result) : 0, width.value)
})
</script>

<template>
  <span ref="frame" class="nakata-view">
    <img :src="result.image" alt="" draggable="false">
    <Icon v-if="mode === 'Flat' || mode === 'Perspective'" :name="eyes ? 'mode-nakata' : 'mode-disguise'" :style="{ transform }" />
    <svg v-if="mode === 'Points' || guides" viewBox="0 0 256 256" aria-hidden="true">
      <g fill="none" stroke-width="1.25">
        <rect v-for="([x,y,u,v], i) in result.faces" :key="i" :x="256*x" :y="256*y" :width="256*(u-x)" :height="256*(v-y)" :stroke="i === 0 && result.crop ? 'hsl(var(--lux))' : 'white'" :stroke-dasharray="i === 0 && result.crop ? undefined : '2 3'" />
        <rect v-if="result.crop" :x="256*result.crop[0]" :y="256*result.crop[1]" :width="256*(result.crop[2]-result.crop[0])" :height="256*(result.crop[3]-result.crop[1])" stroke="hsl(var(--aer))" stroke-dasharray="6 3" />
      </g>
      <g stroke="hsl(var(--surface-sunken))" stroke-width="1">
        <circle v-for="([x,y],i) in result.points" :key="i" :cx="256*x" :cy="256*y" r="2.6"
          :fill="(result.peaks?.[i] ?? 0) < .5 ? 'hsl(var(--lux))' : i >= 11 && i < 23 ? 'hsl(var(--aer))' : 'white'" />
        <circle v-for="([x,y],i) in result.eyes" :key="'eye'+i" :cx="256*x" :cy="256*y" r="4" fill="hsl(var(--primary-light))" />
      </g>
    </svg>
  </span>
</template>

<style scoped>
.nakata-view { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.nakata-view > * { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
