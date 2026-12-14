<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import FavoriteStar from '@/components/favoriteStar.vue'
import { reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'
import { variants, activate } from './favoriteMotion'

const samples = ref<HTMLElement>()
const pressed = ref(variants.map(() => false))
onMounted(() => {
  if (location.hash === '#spec-A2') samples.value?.scrollIntoView({ block: 'center' })
})

let replay: number | undefined
onBeforeUnmount(() => window.clearTimeout(replay))

function toggle(button: HTMLElement, i: number) {
  window.clearTimeout(replay)
  pressed.value[i] = !pressed.value[i]
  if (pressed.value[i]) activate(button, variants[i])
  else ignite(button, false)
}

function reset() {
  window.clearTimeout(replay)
  samples.value?.querySelectorAll('button').forEach((button, i) => {
    if (pressed.value[i]) toggle(button, i)
  })
}

function replayAll() {
  if (!pressed.value.some(Boolean) || reduceMotion()) return playAll()
  reset()
  replay = window.setTimeout(playAll, 350)
}

function playAll() {
  samples.value?.querySelectorAll('button').forEach((button, i) => {
    pressed.value[i] = true
    activate(button, variants[i])
  })
}
</script>

<template>
  <div class="study">
    <div ref="samples" class="samples" data-spotlight>
      <button v-for="(name, i) in variants" :key="name" type="button" class="tile-action"
        :aria-pressed="pressed[i]" @click="toggle($event.currentTarget as HTMLElement, i)">
        <FavoriteStar />
        {{ name }}
      </button>
    </div>
    <div class="actions">
      <button type="button" class="button button-s" @click="replayAll">Replay all</button>
      <button type="button" class="button button-s" :disabled="!pressed.some(Boolean)"
        @click="reset">Reset</button>
    </div>
  </div>
</template>

<style scoped>
.study { width: 100%; container-type: inline-size; }
.samples { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-2); }
@container (min-width: 26rem) { .samples { grid-template-columns: repeat(4, 1fr); } }
@container (min-width: 52rem) { .samples { grid-template-columns: repeat(8, 1fr); } }
.samples .tile-action[aria-pressed='true'] {
  --favorite-fade: 460ms ease-in-out var(--tint-delay, 140ms);
}
.actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-4); }
</style>
