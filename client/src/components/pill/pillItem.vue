<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import type { IPillItem } from '@/types/common'

const props = defineProps<{ mode: number; background?: string }>()
const items = inject<Ref<IPillItem[]>>('pill-items')
const activeElement = inject<Ref<HTMLElement | undefined>>('pill-active')
const self = ref<HTMLDivElement>()
const active = computed(() => !activeElement || Boolean(self.value && self.value === activeElement.value))

onMounted(() => {
  if (self.value) items?.value.push({ el: self.value, mode: props.mode })
})
onBeforeUnmount(() => {
  const index = items?.value.findIndex((item) => item.el === self.value) ?? -1
  if (index >= 0) items?.value.splice(index, 1)
})
</script>

<template>
  <div
    ref="self"
    class="pill-item"
    :class="{ 'is-active': active }"
    :style="{ '--pill-background': props.background }"
    :inert="!active"
    :aria-hidden="!active"
  >
    <slot />
  </div>
</template>

<style>
.pill-item {
  grid-area: 1 / 1;
  justify-self: center;
  position: relative;
  width: max-content;
  padding: 0.5em 1em;
  opacity: 0;
  visibility: hidden;
  transform: translateX(0.35rem);
  pointer-events: none;
  transition:
    opacity calc(var(--pill-duration, var(--dur-glide)) * 0.55) var(--ease-out-soft),
    transform var(--pill-duration, var(--dur-glide)) var(--ease-out-soft),
    visibility 0s linear var(--pill-duration, var(--dur-glide));
}

.pill-item::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: -2rem -10rem;
  background: var(--pill-background, transparent);
}

.pill-item.is-active {
  opacity: 1;
  visibility: visible;
  transform: none;
  z-index: 1;
  pointer-events: auto;
  transition-delay: 0s;
}

html.reduce-motion .pill-item { transition: none; }
</style>
