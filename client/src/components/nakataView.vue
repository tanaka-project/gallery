<script setup lang="ts">
import type { Placement } from '@/modules/nakataReview'
import type { Reference } from '@/modules/nakataSurface'
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { maskPaths, perspective, type Eyes, type Mode, type MaskData } from '@/modules/nakata'

const props = defineProps<{ result: MaskData; mode: Mode; adjusted?: Eyes; guides?: boolean; wire?: boolean; target?: Reference; placement?: Placement }>()
const frame = ref<HTMLElement>()
const { width } = useElementSize(frame)
const eyes = computed(() => props.adjusted ?? (props.result.reason ? undefined : props.result.eyes))
const showMask = computed(() => props.mode !== 'Points' && props.mode !== 'Image')
const paths = computed(() => {
  if (!eyes.value || !width.value || !showMask.value) return
  return maskPaths(eyes.value, props.mode === 'Flat' ? 0 : perspective(props.result), width.value, props.mode, props.result, props.wire, props.target, props.placement)
})
</script>

<template>
  <span ref="frame" class="nakata-view">
    <img v-if="result.image" :src="result.image" alt="" draggable="false">
    <svg v-if="paths" viewBox="0 0 24 24" stroke-linejoin="round" aria-hidden="true">
      <g v-if="'grid' in paths && paths.grid" fill="none" stroke="hsl(var(--aer))">
        <path :d="paths.grid" stroke-width=".054" />
        <path :d="paths.fill" stroke="white" stroke-width=".11" />
      </g>
      <g v-else>
        <path :d="paths.outline" fill="none" stroke="#151726" stroke-opacity=".72" :stroke-width="paths.stroke * 1.65" />
        <path :d="paths.fill" fill="#141626" fill-rule="evenodd" />
        <path :d="paths.outline" fill="none" stroke="#fff9f2" :stroke-width="paths.stroke" />
        <path v-if="paths.star" :d="paths.star" fill="#ffb571" stroke="#141626" :stroke-width="paths.stroke * .46" />
      </g>
    </svg>
    <Icon v-else-if="!eyes && showMask" name="mode-disguise" style="transform: rotate(-9deg)" />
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
