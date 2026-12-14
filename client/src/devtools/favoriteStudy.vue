<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import FavoriteStar from '@/components/favoriteStar.vue'
import { reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'
import { rarities, activate, type Variant } from './favoriteMotion'

const samples = ref<HTMLElement>()
const buttons = new Map<Variant, HTMLElement>()
const pressed = ref(new Set<Variant>())
onMounted(() => {
  if (location.hash === '#spec-A2') requestAnimationFrame(() => samples.value?.scrollIntoView({ block: 'start' }))
})

let replay: number | undefined
onBeforeUnmount(() => window.clearTimeout(replay))

function toggle(name: Variant) {
  window.clearTimeout(replay)
  const button = buttons.get(name)!
  if (pressed.value.delete(name)) ignite(button, false)
  else {
    pressed.value.add(name)
    activate(button, name)
  }
}

function reset() {
  window.clearTimeout(replay)
  pressed.value.forEach(name => ignite(buttons.get(name), false))
  pressed.value.clear()
}

function replayAll() {
  if (!pressed.value.size || reduceMotion()) return playAll()
  reset()
  replay = window.setTimeout(playAll, 350)
}

function playAll() {
  buttons.forEach((button, name) => {
    pressed.value.add(name)
    activate(button, name)
  })
}
</script>

<template>
  <div class="study">
    <div ref="samples" class="samples" data-spotlight>
      <div v-for="{ rank, rate, names } in rarities" :key="rank" class="tier" role="group" :aria-label="rank">
        <div class="rank"><strong>{{ rank }}</strong><span>{{ rate }}</span></div>
        <div class="tiles">
          <button v-for="name in names" :key="name" type="button" class="tile-action"
            :ref="el => { if (el) buttons.set(name, el as HTMLElement) }"
            :aria-pressed="pressed.has(name)" @click="toggle(name)">
            <FavoriteStar />
            {{ name }}
          </button>
          <span v-if="!names.length">Unassigned</span>
        </div>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="button button-s" @click="replayAll">Replay all</button>
      <button type="button" class="button button-s" :disabled="!pressed.size"
        @click="reset">Reset</button>
    </div>
  </div>
</template>

<style scoped>
.study { width: min(100%, 53rem); container-type: inline-size; }
.samples { scroll-margin-top: calc(var(--kc-bar-top) + 7rem); display: grid; gap: var(--space-2); }
.tier { display: grid; grid-template-columns: 7rem 1fr; align-items: center; gap: var(--space-2); }
.rank, .tiles { display: grid; gap: var(--space-1); text-align: left; }
.rank strong { font-size: var(--type-body); }
.tier span { font-size: var(--type-meta); color: hsl(var(--text-muted)); }
.tiles { grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: var(--space-2); }
.tiles span { grid-column: 1 / -1; align-self: center; }
@container (max-width: 30rem) {
  .tier { grid-template-columns: 1fr; }
  .rank { display: flex; align-items: baseline; gap: var(--space-2); }
  .tiles { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); }
  .tiles .tile-action:only-child { grid-column: 1 / -1; }
  .samples { gap: var(--space-4); }
}
.samples .tile-action[aria-pressed='true'] {
  --favorite-fade: 460ms ease-in-out var(--tint-delay, 140ms);
}
.actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-4); }
</style>
