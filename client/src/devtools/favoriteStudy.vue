<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { heartPath } from './zing'
import FavoriteStar from '@/components/favoriteStar.vue'
import { reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'
import { rarities, activate, type Variant } from './favoriteMotion'

const samples = ref<HTMLElement>()
function buttons(name: Variant) {
  return samples.value!.querySelectorAll<HTMLElement>(`[data-variant="${name}"]`)
}
const pressed = ref(new Set<Variant>())
onMounted(() => {
  if (location.hash === '#spec-A2') requestAnimationFrame(() => samples.value?.scrollIntoView({ block: 'start' }))
})

let replay: number | undefined
onBeforeUnmount(() => window.clearTimeout(replay))

function toggle(name: Variant) {
  window.clearTimeout(replay)
  if (pressed.value.delete(name)) buttons(name).forEach(button => ignite(button, false))
  else {
    pressed.value.add(name)
    buttons(name).forEach(button => activate(button, name))
  }
}

function reset() {
  window.clearTimeout(replay)
  pressed.value.forEach(name => buttons(name).forEach(button => ignite(button, false)))
  pressed.value.clear()
}

function replayAll() {
  if (!pressed.value.size || reduceMotion()) return playAll()
  reset()
  replay = window.setTimeout(playAll, 350)
}

function playAll() {
  rarities.forEach(tier => tier.names.forEach(toggle))
}
</script>

<template>
  <div class="study">
    <div ref="samples" class="samples" data-spotlight>
      <div v-for="{ rank, rate, names } in rarities" :key="rank" class="tier" role="group" :aria-label="rank">
        <div class="rank"><strong>{{ rank }}</strong><span>{{ rate }}</span></div>
        <div v-if="rank === 'SSR'" class="scenes">
          <div v-for="name in names" :key="name" class="frames">
            <strong>{{ name }}</strong>
            <button v-for="format in ['wide', 'square', 'tall']" :key="format" type="button"
              class="tile-action" :class="format" :data-variant="name" :aria-label="name + ' ' + format"
              :aria-pressed="pressed.has(name)" @click="toggle(name)">
              <FavoriteStar />
              <span>Favorite</span>
            </button>
          </div>
        </div>
        <div v-else class="tiles">
          <button v-for="name in names" :key="name" type="button" class="tile-action"
            :data-variant="name"
            :aria-pressed="pressed.has(name)" @click="toggle(name)">
            <svg v-if="name === 'ZING!'" class="favorite-star zing" viewBox="4 0 20 20" fill="none"
              stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path v-if="pressed.has(name)" :d="heartPath" transform="translate(4 0) scale(.6265664)"
                stroke-width="2.66" fill="url(#tanaka-sunset-fill)" />
              <use v-else class="star-turn" href="#favorite-shape" />
            </svg>
            <FavoriteStar v-else />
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
.zing { width: 2rem; height: 2rem; overflow: visible; }
.zing .star-turn { transform-origin: 14px 10.82px; }
.study { width: min(100%, 53rem); container-type: inline-size; }
.samples { scroll-margin-top: calc(var(--kc-bar-top) + 7rem); display: grid; gap: var(--space-2); }
.tier { display: grid; grid-template-columns: 7rem 1fr; align-items: center; gap: var(--space-2); }
.rank, .tiles { display: grid; gap: var(--space-1); text-align: left; }
.rank strong { font-size: var(--type-body); }
.tier :is(.rank, .tiles) span { font-size: var(--type-meta); color: hsl(var(--text-muted)); }
.tiles { grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: var(--space-2); }
.tiles span { grid-column: 1 / -1; align-self: center; }
@container (max-width: 30rem) {
  .tier { grid-template-columns: 1fr; }
  .rank { display: flex; align-items: baseline; gap: var(--space-2); }
  .tiles { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); }
  .tiles .tile-action:only-child { grid-column: 1 / -1; }
  .samples { gap: var(--space-4); }
}
.scenes { display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); }
.frames {
  display: grid;
  grid-template-columns: minmax(var(--size-tile), 1fr) repeat(2, var(--size-tile));
  align-items: center;
  gap: var(--space-2);
  max-width: 24rem;
}
.frames strong { grid-column: 1 / -1; font-size: var(--type-meta); text-align: left; }
.frames .tall { height: 6rem; }
@container (max-width: 15rem) {
  .frames { grid-template-columns: repeat(2, 1fr); }
  .wide { grid-column: 1 / -1; }
}
.samples .tile-action[aria-pressed='true'] {
  --favorite-fade: 460ms ease-in-out var(--tint-delay, 140ms);
}
.actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-4); }
</style>
