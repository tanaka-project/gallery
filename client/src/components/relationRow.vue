<script setup lang="ts">
// One sideways-scrolling row of related posts for the compact view. It fades
// out at an edge by as much as it has scrolled away from it, and brings the
// current post (the item marked `data-current`) into view when the row's
// content changes.
import { computed, nextTick, ref, watch } from 'vue'
import { useResizeObserver, useScroll } from '@vueuse/core'

const props = defineProps<{ label: string; signature: string }>()

const row = ref<HTMLElement>()
const scroll = useScroll(row)
const measured = ref(0)
useResizeObserver(row, () => { measured.value++ })

const fadeLength = 28
const fade = computed(() => {
  void measured.value
  const element = row.value
  const x = scroll.x.value
  const room = element ? element.scrollWidth - element.clientWidth - x : 0
  return {
    '--fs': `${Math.min(Math.max(x, 0), fadeLength)}px`,
    '--fe': `${Math.min(Math.max(room, 0), fadeLength)}px`
  }
})

watch(() => props.signature, async () => {
  await nextTick()
  scroll.measure()
  measured.value++
  const element = row.value
  const current = element?.querySelector<HTMLElement>('[data-current]')
  if (!element || !current) return
  const left = current.offsetLeft - element.offsetLeft
  const right = left + current.offsetWidth
  if (left >= element.scrollLeft && right <= element.scrollLeft + element.clientWidth) return
  element.scrollLeft = left - (element.clientWidth - current.offsetWidth) / 2
}, { immediate: true, flush: 'post' })
</script>

<template>
  <div ref="row" class="cx-scroll" :style="fade">
    <ul class="cx-track" :aria-label="label"><slot /></ul>
  </div>
</template>

<style scoped>
/* Room around the tiles for the current post's frame, which reaches past its tile.
   On the left it is only as much as the frame reaches past the tile's footprint,
   and the row is pulled out by the same, so the first tile lines up with the text. */
.cx-scroll {
  --fs: 0px;
  --fe: 0px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  padding: 0.45rem 0.45rem 0.45rem 0.25rem;
  margin-inline-start: -0.25rem;
  mask-image: linear-gradient(to right, transparent, #000 var(--fs), #000 calc(100% - var(--fe)), transparent);
}
.cx-scroll::-webkit-scrollbar { display: none; }
.cx-track {
  display: flex;
  gap: var(--space-3);
  width: max-content;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
