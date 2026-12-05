<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import anime from 'animejs'

const props = withDefaults(
  defineProps<{
    dock: [number, number]
    active: boolean
    width?: string
  }>(),
  {
    dock: () => [50, 50],
    active: false
  }
)

const position = computed(() => {
  const [x, y] = props.dock
  const insetKeyInline = x > 50 ? 'inset-inline-end' : 'inset-inline-start'
  const insetKeyBlock = y > 50 ? 'inset-block-end' : 'inset-block-start'
  const [dx, dy] = [x, y].map((v) => (v > 50 ? 100 - v : v))
  const [mx, my] = [x, y].map((v) => Math.abs(v - 50) / 50)
  const [tx, ty] = [x, y].map((v) => (v > 50 ? 100 - v : -v))
  return {
    [insetKeyInline]: `${dx}%`,
    [insetKeyBlock]: `${dy}%`,
    'margin': `${my}em ${mx}em`,
    'transform': `translate(${tx}%, ${ty}%)`,
    'transform-origin': `${x}% ${y}%`
  }
})

const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

function enterTransition(el: Element, done: () => void) {
  anime({
    targets: el,
    opacity: { value: [0, 1], easing: 'easeOutExpo', duration: 400 },
    scale: { value: [0.5, 1], easing: 'spring(1, 100, 60, 20)' },
    complete: done
  })
}

function leaveTransition(el: Element, done: () => void) {
  anime({
    targets: el,
    opacity: [1, 0],
    scale: [1, 0.5],
    easing: 'easeInQuad',
    duration: 200,
    complete: done
  })
}
</script>

<template>
  <teleport
    v-if="mounted"
    to=".modal-mount"
  >
    <transition
      :css="false"
      @enter="enterTransition"
      @leave="leaveTransition"
    >
      <div
        v-show="active"
        :style="{ ...position, '--modal-width': props.width }"
        class="modal"
      >
        <slot />
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
.modal {
  position: absolute;
  box-sizing: border-box;
  width: min(var(--modal-width, 26rem), calc(100vw - 2rem));
  max-height: calc(100dvh - var(--header-height) - 2rem);
  overflow: auto;
  padding: 1.5rem;
  border: 1px solid hsl(var(--line));
  border-radius: var(--radius-m);
  background: hsl(var(--compl-dark));
  box-shadow: var(--shadow-float);
  text-align: center;
  pointer-events: all;
}
</style>