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
const showWide = ref(false)
const showNames = ref(true)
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
    <div class="options">
      <label class="check"><input v-model="showWide" type="checkbox">Wide tiles</label>
      <label class="check"><input v-model="showNames" type="checkbox">Names</label>
    </div>
    <div ref="samples" class="samples" data-spotlight>
      <section v-for="{ rank, rate, names } in rarities" :key="rank" class="tier" :data-rank="rank" :aria-label="rank">
        <header class="rank"><strong>{{ rank }}</strong><span>{{ rate }}</span></header>
        <div class="tiles">
          <div v-for="name in names" :key="name" class="cell">
            <div class="row">
              <button v-for="format in showWide ? ['square', 'wide'] : ['square']" :key="format" type="button"
                class="tile-action" :class="format" :data-variant="name"
                :aria-label="showNames ? undefined : name + ' ' + format"
                :aria-pressed="pressed.has(name)" @click="toggle(name)">
                <svg v-if="name === 'ZING!'" class="favorite-star zing" viewBox="4 0 20 20" fill="none"
                  stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path v-if="pressed.has(name)" :d="heartPath" transform="translate(4 0) scale(.6265664)"
                    stroke-width="2.66" fill="url(#tanaka-sunset-fill)" />
                  <use v-else class="star-turn" href="#favorite-shape" />
                </svg>
                <FavoriteStar v-else />
                <span>Favorite</span>
              </button>
            </div>
            <span v-if="showNames" class="name">{{ name }}</span>
          </div>
          <span v-if="!names.length" class="empty">Unassigned</span>
        </div>
      </section>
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
.options { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-4); }
.samples { scroll-margin-top: calc(var(--kc-bar-top) + 7rem); display: grid; gap: var(--space-4); }
/* Each rarity is its own sunken panel; the radius is the tile's plus the panel padding. */
.tier {
  --pad: var(--space-3);
  display: grid;
  gap: var(--space-3);
  padding: var(--pad);
  border-radius: calc(var(--radius-s) + var(--pad));
  background: hsl(var(--surface-sunken));
  text-align: left;
}
.rank { display: flex; align-items: baseline; gap: var(--space-2); padding-bottom: var(--space-2); border-bottom: 1px solid hsl(var(--line)); }
.rank strong { font-size: var(--type-body); }
.rank span, .empty { font-size: var(--type-meta); color: hsl(var(--text-muted)); }
.tiles { display: flex; flex-wrap: wrap; gap: var(--space-4) var(--space-3); }
.cell { display: grid; gap: var(--space-1); justify-items: center; align-content: start; }
.row { display: flex; gap: var(--space-2); }
.wide { min-width: calc(var(--size-tile) * 2 + var(--space-2)); }
/* The caption wraps to the tile's width instead of stretching the cell. */
.name { width: 0; min-width: 100%; font-size: var(--type-meta); color: hsl(var(--text-muted)); text-align: center; overflow-wrap: anywhere; }
.samples .tile-action[aria-pressed='true'] {
  --favorite-fade: 460ms ease-in-out var(--tint-delay, 140ms);
}
.actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-4); }
</style>
