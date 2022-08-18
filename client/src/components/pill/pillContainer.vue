<script setup lang="ts">
import { ref, provide, watch, computed, onMounted } from 'vue'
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

const activeIndex = () =>
  Math.max(0, Math.min(props.active, items.value.length - 1))

const activeBackground = computed(() => {
  const index = activeIndex()
  if (index < items.value.length) {
    return items.value[index].background
  }
  return undefined
})

function updatePill() {
  const duration = props.resizeDuration
  const easing = 'easeInOutCubic'
  const index = activeIndex()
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

  const bg = activeBackground.value || ''
  const transitionEl = wrapper.value?.querySelector<HTMLElement>(
    '.pill-bg-transition'
  )
  const wrap = wrapper.value
  if (!transitionEl || !wrap) return
  //
  transitionEl.style.background = bg
  anime({
    targets: transitionEl,
    opacity: [0, 1],
    duration,
    easing,
    complete() {
      wrap.style.background = bg
      transitionEl.style.opacity = '0'
    }
  })
}

onMounted(updatePill)

watch(() => props.active, updatePill)
</script>

<template>
  <div
    ref="wrapper"
    class="tanaka-floating-pill pill-container-wrapper"
  >
    <div
      class="pill-bg-transition"
      aria-hidden="true"
    />
    <div
      ref="inner"
      class="tanaka-floating-pill-flex-layout pill-container-inner"
    >
      <slot />
    </div>
  </div>
</template>

<style>
.pill-container-wrapper {
  width: 0;
  will-change: width;
}

.pill-bg-transition {
  background: var(--default-bg);
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  pointer-events: none;
}
</style>