<script setup lang="ts">
import { springEnter, springLeave, stopMotion } from '@/modules/motion'

// Wraps a single popout. origin is the point it grows from, usually its trigger.
const props = withDefaults(defineProps<{ origin?: string }>(), { origin: '50% 0%' })

function enter(el: Element, done: () => void) {
  (el as HTMLElement).style.transformOrigin = props.origin
  springEnter(el, done)
}
</script>

<template>
  <Transition :css="false" @enter="enter" @leave="springLeave" @enter-cancelled="stopMotion" @leave-cancelled="stopMotion">
    <slot />
  </Transition>
</template>
