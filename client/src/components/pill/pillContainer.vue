<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import type { IPillItem } from '@/types/common'

const props = withDefaults(defineProps<{ active?: number; resizeDuration?: number }>(), {
  active: 0,
  resizeDuration: 300
})

const items = ref<IPillItem[]>([])
const activeItem = computed(() => items.value.find((item) => item.mode === props.active))
const activeElement = computed(() => activeItem.value?.el)
const width = ref(0)

provide('pill-items', items)
provide('pill-active', activeElement)

function measure() {
  const size = activeElement.value?.getBoundingClientRect().width
  if (size) width.value = size
}

watch(activeElement, measure, { flush: 'post' })
useResizeObserver(activeElement, measure)
</script>

<template>
  <div
    class="tanaka-floating-pill pill-container-wrapper"
    :style="{ width: width + 'px', '--pill-duration': resizeDuration + 'ms' }"
  >
    <slot />
  </div>
</template>

<style>
.pill-container-wrapper {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  transition: width var(--pill-duration) var(--gallery-ease);
  isolation: isolate;
}

@media (prefers-reduced-motion: reduce) {
  .pill-container-wrapper { transition: none; }
}
</style>
