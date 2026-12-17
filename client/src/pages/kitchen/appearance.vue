<route>
name: kitchenappearance
meta:
  title: Appearance kitchen
</route>

<script setup lang="ts">
// Prototype of one gallery appearance control for every grid: a pill in the
// desktop header beside the account chip, and a corner button on mobile.
// Columns, shape and blur are local here, so trying it leaves the real
// preferences alone. Revealing is the real session state: B works as usual.
import { computed, ref, useId } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { revealBlurred } from '@/modules/preferences'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'
import { keyCaps, shortcut } from '@/modules/shortcuts'
import { controls } from '@/modules/controls'
import RatingStrip from '@/devtools/ratingStrip.vue'

const id = useId()

// The reveal key as bound, shown only where keys work: a single key needs
// single-key shortcuts on.
const revealCaps = computed(() => {
  const key = shortcut('reveal').keys[0]
  if (!key || !controls.value.keyboard || (!controls.value.singleKeys && !key.includes('+'))) return []
  return keyCaps(key)
})

const range = { min: 2, max: 12 }
const columns = ref(5)
const mobileColumns = ref(3)
const square = ref(false)
const peek = ref(true)
const blurred = ref<SearchRating[]>(['questionable', 'explicit'])
const searchRatings = ref<SearchRating[]>(ratingOptions.map(option => option.value))

const allRatings = ratingOptions.map(option => option.value)
const isBlurred = (rating: SearchRating) => blurred.value.includes(rating)
const isHidden = (rating: SearchRating) => isBlurred(rating) && !revealBlurred.value

const summary = computed(() => {
  const hidden = allRatings.filter(isBlurred)
  const blur = revealBlurred.value ? 'showing everything for now'
    : hidden.length ? `${hidden.length} blurred ${hidden.length === 1 ? 'rating' : 'ratings'}` : 'nothing blurred'
  return `Gallery appearance: ${columns.value} per row, ${square.value ? 'square' : 'original'} previews, ${blur}`
})

// The wheel over the pill steps the column count, as - and = do.
let wheel = 0
function onWheel(event: WheelEvent, mobile = false) {
  const target = mobile ? mobileColumns : columns
  wheel += event.deltaY
  if (Math.abs(wheel) < 40) return
  const step = wheel > 0 ? 1 : -1
  wheel = 0
  target.value = Math.min(range.max, Math.max(range.min, target.value + step))
}

// The slider runs from small to large previews, so it counts columns down.
const desktopSlider = computed({
  get: () => range.max - columns.value,
  set: (next: number) => { columns.value = range.max - next }
})
const mobileSlider = computed({
  get: () => 4 - mobileColumns.value,
  set: (next: number) => { mobileColumns.value = 4 - next }
})

const shapes = [{ value: 'original', label: 'Original' }, { value: 'square', label: 'Square' }] as const
const onOff = [{ value: false, label: 'Off' }, { value: true, label: 'On' }]

const open = ref(false)
const mobileOpen = ref(false)
const popRoot = ref<HTMLElement>()
const mobileRoot = ref<HTMLElement>()
onClickOutside(popRoot, () => { open.value = false })
onClickOutside(mobileRoot, () => { mobileOpen.value = false })

// A stand-in grid: fixed heights and ratings, so every view looks the same.
const tiles = Array.from({ length: 36 }, (_, index) => ({
  key: index,
  hue: (index * 47) % 360,
  ratio: [1.45, 1, 1.3, 0.75, 1.6, 1.15, 0.9][index % 7],
  rating: allRatings[[0, 1, 0, 2, 3, 0, 1, 2, 0][index % 9]]
}))
function columnsOf(count: number) {
  const lists: typeof tiles[] = Array.from({ length: count }, () => [])
  const heights = Array<number>(count).fill(0)
  for (const tile of tiles) {
    const shortest = heights.indexOf(Math.min(...heights))
    lists[shortest].push(tile)
    heights[shortest] += square.value ? 1 : tile.ratio
  }
  return lists
}
</script>

<template>
  <main class="ak">
    <h1 class="page-title">Gallery appearance</h1>


    <!-- Desktop: the header's end, then the search column and the grid. -->
    <section class="ak-desktop" aria-label="Desktop">
      <div class="ak-header">
        <div ref="popRoot" class="ak-pop-root" @keydown.esc.stop="open = false">
          <button
            type="button"
            class="trigger trigger-large glass ak-pill"
            :class="{ 'is-revealing': revealBlurred }"
            :aria-expanded="open"
            :aria-label="summary"
            :data-tip="summary"
            @click="open = !open"
            @wheel.prevent="onWheel($event)"
          >
            <span class="ak-shape" :class="{ 'is-square': square, 'is-wide': columns > 9 }" aria-hidden="true">{{ columns }}</span>
            <span class="ak-divider" aria-hidden="true" />
            <!-- Both states share one cell, so the pill keeps its width. -->
            <span class="ak-status" aria-hidden="true">
              <span class="ak-ratings">
                <span
                  v-for="option in ratingOptions"
                  :key="option.value"
                  class="ak-rating"
                  :class="[`rating-${option.value}`, { 'is-blurred': isBlurred(option.value) }]"
                ><Icon :name="`rating-${option.value}`" size="1.2rem" /></span>
              </span>
              <span class="ak-again">
                <kbd v-for="cap in revealCaps" :key="cap">{{ cap }}</kbd>
                {{ revealCaps.length ? 'Blur again' : 'Unblurred' }}
              </span>
            </span>
          </button>
          <PopTransition origin="100% 0%">
            <div v-if="open" class="ak-popout glass-rim" role="group" aria-label="Gallery appearance">
              <div class="ak-panel">
                <div class="ak-size">
                  <div class="ak-head">
                    <span :id="`${id}-size`" class="ak-title">Thumbnails</span>
                    <span class="ak-count">{{ columns }} per row</span>
                  </div>
                  <RangeSlider v-model="desktopSlider" :max="range.max - range.min" dots :labelledby="`${id}-size`" :value-text="`${columns} per row`" />
                </div>
                <div class="ak-row">
                  <span :id="`${id}-shape`" class="ak-title">Shape</span>
                  <StateSwitch :model-value="square ? 'square' : 'original'" :options="shapes" :labelledby="`${id}-shape`"
                    @update:model-value="square = $event === 'square'">
                    <template #icon="{ value: shape }">
                      <span class="ak-shape-glyph" :class="{ 'is-square': shape === 'square' }" aria-hidden="true" />
                    </template>
                  </StateSwitch>
                </div>
                <div class="ak-blur">
                  <span :id="`${id}-blur`" class="ak-title">Blur</span>
                  <RatingStrip v-model="blurred" kind="blur" :revealed="revealBlurred" :labelledby="`${id}-blur`"
                    :note="revealBlurred && blurred.length ? 'Showing everything for now' : undefined" />
                  <button type="button" class="button button-quiet button-s ak-reveal"
                    :disabled="!blurred.length" @click="revealBlurred = !revealBlurred">
                    {{ revealBlurred ? 'Blur again' : 'Unblur all for now' }}
                    <kbd v-for="cap in revealCaps" :key="cap">{{ cap }}</kbd>
                  </button>
                </div>
                <div class="ak-row">
                  <span :id="`${id}-peek`" class="ak-title">Details on hover</span>
                  <StateSwitch v-model="peek" :options="onOff" :labelledby="`${id}-peek`" />
                </div>
              </div>
            </div>
          </PopTransition>
        </div>
        <span class="ak-sync" aria-hidden="true" />
        <span class="trigger trigger-large glass ak-account" aria-hidden="true">
          <span class="ak-avatar" />
          tanaka
        </span>
      </div>

      <div class="ak-body">
        <aside class="ak-search">
          <span class="ak-field" />
          <span class="ak-lines" />
          <span :id="`${id}-rating`" class="ak-title">Rating</span>
          <!-- Without blur the search's picker only filters: in or out. -->
          <RatingStrip v-model="searchRatings" kind="include" :labelledby="`${id}-rating`" />
        </aside>
        <div class="ak-grid" :style="{ '--gap': '0.5rem' }">
          <div v-for="(list, index) in columnsOf(columns)" :key="index" class="ak-column">
            <span
              v-for="tile in list"
              :key="tile.key"
              class="ak-tile"
              :class="{ 'is-hidden': isHidden(tile.rating) }"
              :style="{ '--hue': tile.hue, aspectRatio: square ? '1' : `1 / ${tile.ratio}` }"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- Mobile: the corner button opens the same controls above it. -->
    <section class="ak-phone" aria-label="Mobile">
      <div class="ak-grid ak-phone-grid" :style="{ '--gap': '2px' }">
        <div v-for="(list, index) in columnsOf(mobileColumns)" :key="index" class="ak-column">
          <span
            v-for="tile in list"
            :key="tile.key"
            class="ak-tile"
            :class="{ 'is-hidden': isHidden(tile.rating) }"
            :style="{ '--hue': tile.hue, aspectRatio: square ? '1' : `1 / ${tile.ratio}` }"
          />
        </div>
      </div>
      <span class="ak-dock" aria-hidden="true"><span /><span /></span>
      <div ref="mobileRoot" class="ak-corner">
        <PopTransition origin="0% 100%">
          <div v-if="mobileOpen" class="ak-popout ak-popout-mobile glass-rim" role="group" aria-label="Gallery appearance">
            <div class="ak-panel">
              <div class="ak-size">
                <div class="ak-head">
                  <span :id="`${id}-msize`" class="ak-title">Thumbnails</span>
                  <span class="ak-count">{{ mobileColumns }} per row</span>
                </div>
                <RangeSlider v-model="mobileSlider" :max="3" dots :labelledby="`${id}-msize`" :value-text="`${mobileColumns} per row`" />
              </div>
              <div class="ak-row">
                <span :id="`${id}-mshape`" class="ak-title">Shape</span>
                <StateSwitch :model-value="square ? 'square' : 'original'" :options="shapes" :labelledby="`${id}-mshape`"
                  @update:model-value="square = $event === 'square'">
                  <template #icon="{ value: shape }">
                    <span class="ak-shape-glyph" :class="{ 'is-square': shape === 'square' }" aria-hidden="true" />
                  </template>
                </StateSwitch>
              </div>
              <div class="ak-blur">
                <span :id="`${id}-mblur`" class="ak-title">Blur</span>
                <RatingStrip v-model="blurred" kind="blur" :revealed="revealBlurred" :labelledby="`${id}-mblur`"
                  :note="revealBlurred && blurred.length ? 'Showing everything for now' : undefined" />
                <button type="button" class="button button-quiet button-s ak-reveal" :disabled="!blurred.length" @click="revealBlurred = !revealBlurred">
                  {{ revealBlurred ? 'Blur again' : 'Unblur all for now' }}
                </button>
              </div>
            </div>
          </div>
        </PopTransition>
        <button
          type="button"
          class="trigger glass ak-corner-button"
          :aria-expanded="mobileOpen"
          :class="{ 'is-revealing': revealBlurred }"
          :aria-label="`Gallery appearance: ${mobileColumns} per row, ${square ? 'square' : 'original'} previews${revealBlurred ? ', showing everything for now' : ''}`"
          @click="mobileOpen = !mobileOpen"
        >
          <span class="ak-shape" :class="{ 'is-square': square }" aria-hidden="true">{{ mobileColumns }}</span>
          <!-- Revealing: an open eye in salmon slides out beside the tiles. -->
          <span class="ak-corner-eye" aria-hidden="true"><span><RatingStateIcon state="on" /></span></span>
          <!-- Points up to the popout above; the shared rule turns it while open. -->
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.ak {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-4) 6rem;
  max-width: 72rem;
  margin-inline: auto;
}

.ak-bench {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.ak-label,
.ak-title {
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

/* Desktop stand-in */
.ak-desktop {
  overflow: hidden;
  border-radius: var(--radius-m);
  background: hsl(var(--compl-background) / 40%);
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light) / 10%);
}

.ak-header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  height: 5em;
  padding-inline: 1.25rem;
  background: linear-gradient(hsl(var(--compl-background) / 70%), hsl(var(--compl-background) / 0%));
}

.ak-pop-root {
  position: relative;
}

/* The pill: as tall as the account chip, a fixed width in every state. */
.ak-pill {
  gap: 0.6rem;
  padding-inline: 0.85rem 0.95rem;
}

.ak-divider {
  width: 1px;
  align-self: stretch;
  margin-block: 0.7rem;
  background: hsl(var(--neutral-light) / 20%);
}

/* The tiles in a row, as in the current indicator, one step larger for the
   taller pill. */
.ak-shape {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 1.05rem;
  height: 1.4rem;
  border: 2px solid currentColor;
  border-radius: calc(var(--radius-xs) * 0.7);
  font-size: 0.68rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  transition: width var(--dur-snap) var(--ease-out-soft), height var(--dur-snap) var(--ease-out-soft);
}

.ak-shape.is-square {
  width: 1.25rem;
  height: 1.25rem;
}

.ak-shape.is-wide {
  width: 1.3rem;
  height: 1.55rem;
  font-size: 0.64rem;
  letter-spacing: -0.04em;
}

.ak-shape.is-wide.is-square {
  width: 1.45rem;
  height: 1.45rem;
}

.ak-ratings {
  display: flex;
  align-items: center;
  gap: 0.2rem;
}

.rating-safe { --tint: var(--rating-safe); }
.rating-sensitive { --tint: var(--rating-sensitive); }
.rating-questionable { --tint: var(--rating-questionable); }
.rating-explicit { --tint: var(--rating-explicit); }

.ak-rating {
  display: grid;
  place-items: center;
  color: hsl(var(--tint));
  transition: filter var(--dur-glide) var(--ease-out-soft), opacity var(--dur-glide) var(--ease-out-soft), background-color var(--dur-glide);
}

/* A blurred rating's icon is itself blurred. */
.ak-rating.is-blurred {
  filter: blur(1.6px);
  opacity: 0.75;
  color: hsl(var(--neutral-light));
}

/* Revealing swaps the icons for the way back, in the same cell. */
.ak-status {
  display: grid;
  align-items: center;
  justify-items: center;
}

.ak-status > * {
  grid-area: 1 / 1;
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--dur-snap) var(--ease-out-soft);
}

.ak-again {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
  font-size: var(--type-control-s);
  color: hsl(var(--primary-light));
  opacity: 0;
  translate: 0 0.3rem;
}

.ak-again kbd {
  background: hsl(var(--primary-light) / 16%);
  box-shadow: inset 0 -1px hsl(var(--primary-light) / 30%);
}

.is-revealing .ak-ratings {
  opacity: 0;
  translate: 0 -0.3rem;
}

.is-revealing .ak-again {
  opacity: 1;
  translate: none;
}

html.reduce-motion .ak-status > * { transition: none; }

.ak-sync {
  width: 0.55rem;
  height: 0.55rem;
  margin-inline: 0.4rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 35%);
}

/* The account chip, for height: a 36px avatar 4px inside the 44px chip. */
.ak-account {
  padding: 0.25rem 1rem 0.25rem 0.25rem;
  pointer-events: none;
}

.ak-avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background: linear-gradient(135deg, hsl(var(--primary-light)), hsl(var(--rating-questionable)));
}

/* Popout */
.ak-popout {
  position: absolute;
  z-index: 40;
  top: calc(100% + 0.5rem);
  right: 0;
  box-sizing: border-box;
  width: min(20rem, calc(100vw - 2rem));
  padding: 1.1rem;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
}

.ak-panel {
  display: grid;
  gap: var(--space-4);
}

.ak-size,
.ak-blur {
  display: grid;
  gap: var(--space-2);
}

.ak-head,
.ak-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.ak-count {
  font-size: var(--type-control-m);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.ak-shape-glyph {
  width: 0.55rem;
  height: 0.8rem;
  border: 2px solid currentColor;
  border-radius: calc(var(--radius-xs) / 2);
}

.ak-shape-glyph.is-square {
  width: 0.7rem;
  height: 0.7rem;
}

.ak-reveal {
  justify-self: start;
  gap: 0.4rem;
}

/* Body: search column and grid */
.ak-body {
  display: grid;
  grid-template-columns: 17rem 1fr;
  gap: 1rem;
  padding: 0 1.25rem 1.25rem;
}

.ak-search {
  display: grid;
  align-content: start;
  gap: var(--space-3);
  padding: 1rem;
  border-radius: var(--radius-m);
  background: hsl(var(--neutral-light) / 5%);
}

.ak-field {
  height: var(--size-l);
  border-radius: calc(var(--size-l) / 2);
  background: hsl(var(--neutral-light) / 90%);
}

.ak-lines {
  height: 12rem;
  border-radius: var(--radius-s, 0.9rem);
  background: repeating-linear-gradient(hsl(var(--neutral-light) / 8%) 0 0.9rem, transparent 0.9rem 1.6rem);
}

.ak-grid {
  display: flex;
  gap: var(--gap);
  max-height: 34rem;
  overflow: hidden;
  align-items: flex-start;
}

.ak-column {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: var(--gap);
}

.ak-tile {
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-xs);
  background: linear-gradient(160deg, hsl(var(--hue) 60% 62%), hsl(calc(var(--hue) + 40) 55% 38%));
}

.ak-tile::before {
  content: '';
  position: absolute;
  inset: 22% 30% 30% 22%;
  border-radius: 50%;
  background: hsl(calc(var(--hue) + 180) 70% 75% / 70%);
  transition: filter var(--dur-glide) var(--ease-out-soft);
}

.ak-tile.is-hidden::before {
  filter: blur(14px);
}

.ak-tile::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(hsl(var(--compl-background) / 55%) 1.1px, transparent 1.5px);
  background-size: 5px 5px;
  mix-blend-mode: overlay;
  opacity: 0;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

.ak-tile.is-hidden::after {
  opacity: 1;
}

/* Phone stand-in */
.ak-phone {
  position: relative;
  justify-self: center;
  width: 390px;
  height: 720px;
  overflow: hidden;
  border-radius: 2.5rem;
  background: hsl(var(--compl-background) / 50%);
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light) / 12%);
}

.ak-phone-grid {
  max-height: none;
  height: 100%;
}

.ak-dock {
  position: absolute;
  left: 50%;
  bottom: 2.625rem;
  display: flex;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-radius: 999px;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  transform: translateX(-50%);
}

.ak-dock span {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 30%);
}

.ak-corner {
  position: absolute;
  left: 1.375rem;
  bottom: 2.625rem;
}

.ak-corner-button {
  justify-content: center;
  min-height: var(--size-l);
  gap: 0.4rem;
  padding-inline: 0.95rem 0.8rem;
}

/* The eye takes no room until revealing, then opens its column. Its gap sits
   inside it, so the closed pill keeps its spacing. */
.ak-corner-eye {
  display: grid;
  grid-template-columns: 0fr;
  margin-inline-start: -0.4rem;
  color: hsl(var(--primary-light));
  opacity: 0;
  transition: grid-template-columns var(--dur-glide) var(--ease-out-soft), opacity var(--dur-snap) var(--ease-out-soft);
}

.ak-corner-eye > span {
  display: grid;
  min-width: 0;
  overflow: hidden;
  padding-inline-start: 0.4rem;
  font-size: 1.2rem;
}

.is-revealing .ak-corner-eye {
  grid-template-columns: 1fr;
  opacity: 1;
}

html.reduce-motion .ak-corner-eye { transition: none; }

.ak-popout-mobile {
  top: auto;
  right: auto;
  left: 0;
  bottom: calc(100% + 0.6rem);
  width: calc(390px - 2.75rem);
}
</style>
