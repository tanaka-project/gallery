<script setup lang="ts">
import { growFrom, springEnter, springLeave, stopMotion } from '@/modules/motion'

// Wraps a single popout. It grows from the point that opened it (where the
// pointer pressed, or the focused trigger's middle); origin is the fallback
// when neither is known, usually the trigger's corner.
const props = withDefaults(defineProps<{ origin?: string }>(), { origin: '50% 0%' })

function enter(el: Element, done: () => void) {
  const popout = el as HTMLElement
  const trigger = document.activeElement !== document.body && !popout.contains(document.activeElement) ? document.activeElement : undefined
  if (!growFrom(popout, trigger)) popout.style.transformOrigin = props.origin
  springEnter(el, done)
}
</script>

<template>
  <!-- No enter-cancelled: springLeave stops the entry itself, after reading
       where it had got to. -->
  <Transition :css="false" @enter="enter" @leave="springLeave" @leave-cancelled="stopMotion">
    <slot />
  </Transition>
</template>
