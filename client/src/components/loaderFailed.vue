<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Loader from '@/components/loader.vue'

// The loader in its failure state. When failed turns true it plays the fall
// and then holds the settled heap until failed turns false or the component is
// removed. The failure module loads on first use, so the loader's own bundle is
// unchanged.
const props = withDefaults(defineProps<{ size?: string; failed?: boolean }>(), { failed: true })

const mark = ref<{ $el: SVGSVGElement }>()
let stop: (() => void) | undefined
let run = 0

async function play() {
  const id = ++run
  stop?.()
  stop = undefined
  if (!mark.value) return
  const { playLoaderFailure } = await import('@/components/loaderFailure')
  if (id !== run || !mark.value) return
  stop = playLoaderFailure(mark.value.$el)
}

function reset() {
  run++
  stop?.()
  stop = undefined
}

onMounted(() => {
  if (props.failed) play()
})

watch(() => props.failed, (failed) => (failed ? play() : reset()))

onBeforeUnmount(reset)
</script>

<template>
  <Loader
    ref="mark"
    :size="size"
  />
</template>
