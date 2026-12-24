<script setup lang="ts">
import type { Placement } from '@/modules/nakataReview'
import type { Reference } from '@/modules/nakataSurface'
import { computed, ref, useId, watch } from 'vue'
import { shell } from '@/modules/nakataShell'
import { choosePalette, palettes, styleMask, type Palette } from '@/modules/nakataStyle'
import { lightingEnabled } from '@/modules/interfaceSettings'
import { useElementSize } from '@vueuse/core'
import { maskPaths, perspective, type Eyes, type Mode, type MaskData } from '@/modules/nakata'

const props = defineProps<{ result: MaskData; mode: Mode; photo?: HTMLImageElement; adjusted?: Eyes; guides?: boolean; wire?: boolean; target?: Reference; placement?: Placement }>()
const emit = defineEmits<{ spark: [star: SVGPathElement] }>()
const id = useId()
const preview = ref<HTMLImageElement>()
const palette = ref<Palette>('Midnight')
const colors = computed(() => palettes[palette.value])
const frame = ref<HTMLElement>()
const { width } = useElementSize(frame)
const eyes = computed(() => props.adjusted ?? (props.result.reason ? undefined : props.result.eyes))
const showMask = computed(() => props.mode !== 'Points' && props.mode !== 'Image')
const paths = computed(() => {
  if (!eyes.value || !width.value || !showMask.value) return
  if (props.mode === 'Lids') return shell(props.result,'Lids',width.value)
  return maskPaths(eyes.value, props.mode === 'Flat' ? 0 : perspective(props.result), width.value, props.mode, props.result, props.wire, props.target, props.placement)
})
const finish = computed(() => {
  const mask = paths.value
  const { points, eyes } = props.result
  if (!mask || !('yaw' in mask) || !points || !eyes) return
  return styleMask({mask,points,eyes,yaw:mask.yaw})
})
const weight = computed(() => finish.value?.weight ?? paths.value?.stroke ?? 0)
watch([() => props.photo ?? preview.value, () => finish.value && paths.value?.outline, () => props.result], ([photo,outline],_,cleanup) => {
  palette.value = 'Midnight'
  if (!photo || !outline) return
  const sample = () => {
    try {
      palette.value = choosePalette(photo,outline)
    } catch {
      // Canvas reads can fail for cross-origin images. Keep the default palette.
    }
  }
  if (photo.complete && photo.naturalWidth) sample()
  else {
    photo.addEventListener('load',sample,{once:true})
    cleanup(() => photo.removeEventListener('load',sample))
  }
}, { flush: 'post', immediate: true })
</script>

<template>
  <span ref="frame" class="nakata-view">
    <img v-if="result.image" ref="preview" :src="result.image" alt="" draggable="false">
    <svg v-if="paths" viewBox="0 0 24 24" stroke-linejoin="round" aria-hidden="true">
      <g v-if="'grid' in paths && paths.grid" fill="none" stroke="hsl(var(--aer))">
        <path :d="paths.grid" stroke-width=".054" />
        <path :d="paths.fill" stroke="white" stroke-width=".11" />
      </g>
      <g v-else>
        <defs v-if="finish">
          <clipPath :id="id"><path :d="finish.clip" /></clipPath>
          <linearGradient :id="id+'-gloss'" :x1="finish.side < 0 ? '100%' : '0%'" :x2="finish.side < 0 ? '0%' : '100%'" y1="100%" y2="0%">
            <stop stop-color="#151021" stop-opacity=".36" />
            <stop offset=".55" stop-color="#fff" stop-opacity="0" />
            <stop offset="1" stop-color="#fff5ec" stop-opacity=".24" />
          </linearGradient>
        </defs>
        <path v-if="finish" :d="finish.shadow" :clip-path="'url(#'+id+')'" fill="#351936" opacity=".43" fill-rule="evenodd" style="mix-blend-mode: multiply" />
        <path :d="paths.outline" fill="none" stroke="#151726" stroke-opacity=".72" :stroke-width="weight * 1.65" />
        <path :d="finish?.fill ?? paths.fill" :fill="colors[0]" fill-rule="evenodd" />
        <path v-if="finish && lightingEnabled()" :d="finish.fill" :fill="'url(#'+id+'-gloss)'" fill-rule="evenodd" />
        <path :d="paths.outline" fill="none" :stroke="colors[1]" :stroke-width="weight" />
        <path v-if="finish || paths.star" :d="finish?.spark ?? paths.star" :fill="colors[2]" stroke="#141626" :stroke-width="weight * .46"
          style="transform-box: fill-box; transform-origin: center" @vue:mounted="emit('spark', $event.el as SVGPathElement)" />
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
