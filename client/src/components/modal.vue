<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import anime from 'animejs'

const props = withDefaults(
  defineProps<{
    dock: [number, number]
    active: boolean
  }>(),
  {
    dock: () => [50, 50],
    active: false
  }
)

const position = computed(() => {
  const [x, y] = props.dock
  return {
    'inset-inline-start': `${x}%`,
    'inset-block-start': `${y}%`,
    'transform': `translate(-${x}%, -${y}%)`,
    'transform-origin': `${x}% ${y}%`
  }
})

const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

function enterTransition(el: HTMLElement, done: () => void) {
  anime({
    targets: el,
    opacity: { value: [0, 1], easing: 'easeOutExpo', duration: 400 },
    scale: { value: [0.5, 1], easing: 'spring(1, 100, 60, 20)' },
    complete: done
  })
}

function leaveTransition(el: HTMLElement, done: () => void) {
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
        :style="{ ...position }"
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
  margin: 1em;
  padding: 1em;
  border-radius: 1em;
  background: hsl(var(--compl-dark));
}
</style>