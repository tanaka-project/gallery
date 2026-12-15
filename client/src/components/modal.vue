<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { springEnter, springLeave } from '@/modules/motion'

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

</script>

<template>
  <teleport
    v-if="mounted"
    to=".modal-mount"
  >
    <transition
      :css="false"
      @enter="springEnter"
      @leave="springLeave"
    >
      <div
        v-show="active"
        :style="{ ...position, '--modal-width': props.width }"
        class="modal glass-rim"
      >
        <div class="modal-scroll">
          <slot />
        </div>
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
/* The panel itself never scrolls, so the glass rim stays on its edge; the
   inner box scrolls instead. */
.modal {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: min(var(--modal-width, 26rem), calc(100vw - 2rem));
  max-height: calc(100dvh - var(--header-bottom) - 2rem);
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  text-align: center;
  pointer-events: all;
}

.modal-scroll {
  box-sizing: border-box;
  min-height: 0;
  overflow: auto;
  padding: 1.5rem;
  border-radius: inherit;
}
</style>