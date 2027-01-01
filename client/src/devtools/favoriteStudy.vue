<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { heartPath } from '@/modules/favoriteMotion/zing'
import FavoriteStar from '@/components/favoriteStar.vue'
import { reduceMotion } from '@/modules/interfaceSettings'
import { infoWidth } from '@/modules/postViewer'
import { ignite } from '@/modules/ignite'
import { activate } from '@/modules/favoriteMotion'
import { forcedRank, forcedRanks, forceRank, rarities, type Variant } from '@/modules/favoriteMotion/variants'

const samples = ref<HTMLElement>()
function buttons(name: Variant) {
  return samples.value!.querySelectorAll<HTMLElement>(`[data-variant="${name}"]`)
}
const pressed = ref(new Set<Variant>())
const formats = ['Square', 'Narrow', 'Default'] as const
const format = ref<typeof formats[number]>('Default')
const showWide = ref(false)
const showNames = ref(true)
// Every real favorite on this device draws this rank until it is set back to Random.
const draws = ref(forcedRank())
watch(draws, forceRank)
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
      <PreferenceChoice v-model="format" class="segmented-s" label="Action tile size" :options="formats" />
      <label class="check"><input v-model="showWide" type="checkbox">Wide tiles</label>
      <label class="check"><input v-model="showNames" type="checkbox">Names</label>
      <PreferenceChoice v-model="draws" class="segmented-s" label="Favorites draw" :options="forcedRanks" />
    </div>
    <div ref="samples" class="samples" data-spotlight
      :style="{ '--column': (format === 'Narrow' ? infoWidth.min : infoWidth.default) + 'rem' }">
      <section v-for="{ rank, rate, names } in rarities" :key="rank" class="tier" :data-rank="rank" :aria-label="rank">
        <header class="rank"><strong>{{ rank }}</strong><span>{{ rate }}</span></header>
        <div class="tiles">
          <div v-for="name in names" :key="name" class="cell">
            <div class="row">
              <button v-for="size in showWide ? [format, 'Wide'] : [format]" :key="size" type="button"
                class="tile-action" :class="size.toLowerCase()" :data-variant="name"
                :aria-label="name + ' ' + size"
                :aria-pressed="pressed.has(name)" @click="toggle(name)">
                <FavoriteStar :heart="name === 'ZING!' && pressed.has(name) ? heartPath : undefined" />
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
.study { width: min(100%, 53rem); container-type: inline-size; }
.options { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-4); }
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
.row { display: flex; flex-wrap: wrap; justify-content: center; align-items: start; gap: var(--space-2); }
/* Same three tracks and inline padding as the viewer. In the narrow row
   Add to Album needs two lines, so its neighbouring tiles grow with it. */
.narrow, .default {
  width: calc((var(--column) - 2.5rem - 2 * var(--space-2)) / 3);
  justify-content: flex-start;
  padding-block: 0.95rem 0.65rem;
}
.narrow { min-height: calc(3.1rem + var(--space-2) + 2lh); }
.wide { min-width: calc(var(--size-tile) * 2 + var(--space-2)); }
/* The caption wraps to the tile's width instead of stretching the cell. */
.name { width: 0; min-width: 100%; font-size: var(--type-meta); color: hsl(var(--text-muted)); text-align: center; overflow-wrap: anywhere; }
.actions { display: flex; justify-content: center; gap: var(--space-2); margin-top: var(--space-4); }
</style>
