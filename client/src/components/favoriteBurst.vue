<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { celebrate } from '@/modules/favoriteMotion'
import { heartPath } from '@/modules/favoriteMotion/zing'
import { reduceMotion } from '@/modules/interfaceSettings'

// A favorite changed from the grid plays over its tile, on the glass star the
// post page floats on a phone, drawn from the same pool. The star appears for
// the scene and leaves once every part of it has finished.
const props = defineProps<{ wanted: boolean }>()
const emit = defineEmits<{ done: [] }>()
const control = ref<HTMLElement>()
const heart = ref(false)
const longest = 6_000
let gone = false

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

onMounted(async () => {
  const button = control.value
  if (!button) return emit('done')
  const still = reduceMotion()
  const appear = still ? undefined : button.animate(
    [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }],
    { duration: 180, easing: 'cubic-bezier(.2, .9, .3, 1.3)' })
  heart.value = celebrate(button, props.wanted, true)
  await new Promise(requestAnimationFrame)
  const scene = button.getAnimations({ subtree: true })
    .filter((animation) => animation !== appear && !(animation instanceof CSSTransition))
  await Promise.race([Promise.allSettled(scene.map((animation) => animation.finished)), wait(longest)])
  await wait(still ? 700 : 250)
  if (gone) return
  if (!still) await button.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.85)' }],
    { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})
  if (!gone) emit('done')
})

onUnmounted(() => { gone = true })
</script>

<template>
  <div class="favorite-burst" aria-hidden="true">
    <span ref="control" class="button glass button-icon" :aria-pressed="wanted">
      <FavoriteStar :heart="heart ? heartPath : undefined" />
    </span>
  </div>
</template>

<style scoped>
.favorite-burst {
  display: grid;
  place-items: center;
  pointer-events: none;
}

.favorite-burst > .button {
  pointer-events: none;
}
</style>
