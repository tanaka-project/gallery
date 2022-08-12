<script setup lang="ts">
import { ref, provide, watch, onMounted } from 'vue'
import { IPillItem } from '@/types/common'
import anime from 'animejs'

const props = withDefaults(
  defineProps<{
    active?: number
    resizeDuration?: number
  }>(),
  {
    active: 0,
    resizeDuration: 300
  }
)

const wrapper = ref<HTMLDivElement>()
const inner = ref<HTMLDivElement>()

const items = ref<IPillItem[]>([])
provide('pill-items', items)

function resizeToFit(activeIndex: number, instant = false) {
  const duration = instant ? 0 : props.resizeDuration
  const easing = 'easeInOutCubic'
  const index = Math.max(0, Math.min(activeIndex, items.value.length - 1))
  const itemWidths = items.value.map(
    (item) => item.el.getBoundingClientRect().width
  )
  const targetWidth = itemWidths[index]
  const targetOffset = itemWidths.slice(0, index).reduce((a, b) => a + b, 0)

  anime({
    targets: wrapper.value,
    width: targetWidth,
    duration,
    easing
  })
  anime({
    targets: inner.value,
    translateX: -targetOffset,
    duration,
    easing
  })
}

onMounted(() => {
  resizeToFit(props.active, true)
})

watch(
  () => props.active,
  (active) => {
    resizeToFit(active)
  }
)
</script>

<template>
  <div
    ref="wrapper"
    class="pill-container-wrapper"
  >
    <div
      ref="inner"
      class="pill-container-inner"
    >
      <slot />
    </div>
  </div>
</template>

<style>
.pill-container-wrapper {
  background: rgb(240, 87, 70);
  overflow: hidden;
  border-radius: 999em;
  width: 0;
  will-change: width;
}

.pill-container-inner {
  display: flex;
  width: max-content;
  align-items: center;
  justify-content: center;
}
</style>