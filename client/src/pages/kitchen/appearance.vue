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

type Indicator = 'blur' | 'dots'
type CornerKind = 'round' | 'pill'

const id = useId()
const indicator = ref<Indicator>('blur')
const indicators = [{ value: 'blur', label: 'Blurred icons' }, { value: 'dots', label: 'Screentone' }] as const
const corner = ref<CornerKind>('pill')
const corners = [{ value: 'round', label: 'Round' }, { value: 'pill', label: 'Pill + chevron' }] as const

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
function toggleBlur(rating: SearchRating) {
  blurred.value = isBlurred(rating) ? blurred.value.filter(value => value !== rating) : [...blurred.value, rating]
}
function ratingLabel(rating: SearchRating) {
  const label = ratingOptions.find(option => option.value === rating)!.label
  return `${label}: ${isBlurred(rating) ? 'blurred' : 'shown'}`
}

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

    <div class="ak-bench" role="group" aria-label="Prototype options">
      <span :id="`${id}-indicator`" class="ak-label">Blur in the pill</span>
      <StateSwitch v-model="indicator" :options="indicators" :labelledby="`${id}-indicator`" />
      <button type="button" class="button button-s" data-shortcut="reveal" @click="revealBlurred = !revealBlurred">
        {{ revealBlurred ? 'Resume hiding' : 'Reveal (B)' }}
      </button>
    </div>

    <!-- Desktop: the header's end, then the search column and the grid. -->
    <section class="ak-desktop" aria-label="Desktop">
      <div class="ak-header">
        <div ref="popRoot" class="ak-pop-root" @keydown.esc.stop="open = false">
          <button
            type="button"
            class="trigger trigger-large glass ak-pill"
            :class="[`ak-indicator-${indicator}`, { 'is-revealing': revealBlurred }]"
            :aria-expanded="open"
            :aria-label="summary"
            :data-tip="summary"
            @click="open = !open"
            @wheel.prevent="onWheel($event)"
          >
            <span class="ak-shape" :class="{ 'is-square': square, 'is-wide': columns > 9 }" aria-hidden="true">{{ columns }}</span>
            <span class="ak-divider" aria-hidden="true" />
            <span class="ak-ratings" aria-hidden="true">
              <span
                v-for="option in ratingOptions"
                :key="option.value"
                class="ak-rating"
                :class="[`rating-${option.value}`, { 'is-blurred': isHidden(option.value) }]"
              ><Icon :name="`rating-${option.value}`" size="1.2rem" /></span>
            </span>
            <svg v-if="revealBlurred" class="ak-kira" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10Z" />
            </svg>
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
                  <div class="ak-track" role="group" :aria-labelledby="`${id}-blur`">
                    <button
                      v-for="option in ratingOptions"
                      :key="option.value"
                      type="button"
                      class="button button-quiet ak-toggle"
                      :class="[`rating-${option.value}`, { 'is-blurred': isBlurred(option.value) }]"
                      :aria-pressed="isBlurred(option.value)"
                      :aria-label="ratingLabel(option.value)"
                      :data-tip="ratingLabel(option.value)"
                      data-tip-feedback
                      @click="toggleBlur(option.value)"
                    >
                      <Icon :name="`rating-${option.value}`" size="1.4rem" />
                      <span class="ak-toggle-name">{{ option.label }}</span>
                    </button>
                  </div>
                  <button type="button" class="button button-xs ak-reveal" data-shortcut="reveal"
                    :disabled="!blurred.length" @click="revealBlurred = !revealBlurred">
                    {{ revealBlurred ? 'Showing all · Resume hiding' : 'Show all for now' }}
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
          <!-- Without blur the search's picker only filters: on or off. -->
          <RatingPicker v-model="searchRatings" visibility-only :labelledby="`${id}-rating`" />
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
    <div class="ak-bench" role="group" aria-label="Mobile options">
      <span :id="`${id}-corner`" class="ak-label">Mobile corner button</span>
      <StateSwitch v-model="corner" :options="corners" :labelledby="`${id}-corner`" />
    </div>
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
                <div class="ak-track" role="group" :aria-labelledby="`${id}-mblur`">
                  <button
                    v-for="option in ratingOptions"
                    :key="option.value"
                    type="button"
                    class="button button-quiet ak-toggle"
                    :class="[`rating-${option.value}`, { 'is-blurred': isBlurred(option.value) }]"
                    :aria-pressed="isBlurred(option.value)"
                    :aria-label="ratingLabel(option.value)"
                    @click="toggleBlur(option.value)"
                  >
                    <Icon :name="`rating-${option.value}`" size="1.4rem" />
                    <span class="ak-toggle-name">{{ option.label }}</span>
                  </button>
                </div>
                <button type="button" class="button button-xs ak-reveal" :disabled="!blurred.length" @click="revealBlurred = !revealBlurred">
                  {{ revealBlurred ? 'Showing all · Resume hiding' : 'Show all for now' }}
                </button>
              </div>
            </div>
          </div>
        </PopTransition>
        <button
          type="button"
          class="trigger glass ak-corner-button"
          :class="[`ak-corner-${corner}`, { 'is-revealing': revealBlurred }]"
          :aria-expanded="mobileOpen"
          :aria-label="`Gallery appearance: ${mobileColumns} per row, ${square ? 'square' : 'original'} previews`"
          @click="mobileOpen = !mobileOpen"
        >
          <span class="ak-shape" :class="{ 'is-square': square }" aria-hidden="true">{{ mobileColumns }}</span>
          <svg v-if="corner === 'pill'" class="chevron" :class="{ 'is-open': mobileOpen }" viewBox="0 0 24 24" aria-hidden="true">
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

/* A: a blurred rating's icon is itself blurred. */
.ak-indicator-blur .ak-rating.is-blurred {
  filter: blur(1.6px);
  opacity: 0.75;
  color: hsl(var(--neutral-light));
}

/* B: a blurred rating sits on the screentone of blurred previews, in white,
   as in the search's picker. The circle stays inside the pill's even inset. */
.ak-indicator-dots .ak-ratings {
  gap: 0;
}

.ak-indicator-dots .ak-rating {
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 50%;
}

.ak-indicator-dots .ak-rating.is-blurred {
  color: hsl(var(--neutral-light));
  background-image: radial-gradient(hsl(var(--neutral-light) / 34%) 0.75px, transparent 1.15px);
  background-size: 4px 4px;
  background-position: center;
}

.ak-indicator-dots {
  padding-inline-end: 0.5rem;
}

/* Revealing: every rating sharp and a sparkle that says it is temporary. */
.ak-kira {
  position: absolute;
  top: -0.25rem;
  right: -0.15rem;
  width: 0.95rem;
  height: 0.95rem;
  fill: hsl(var(--primary-light));
  filter: drop-shadow(0 0 4px hsl(var(--primary-light) / 70%));
  animation: ak-twinkle 1.6s var(--ease-out-soft) infinite;
}

.is-revealing {
  --_halo: hsl(var(--primary-light) / 30%);
}

@keyframes ak-twinkle {
  0%, 100% { transform: scale(0.8) rotate(0deg); opacity: 0.7; }
  50% { transform: scale(1.1) rotate(45deg); opacity: 1; }
}

html.reduce-motion .ak-kira { animation: none; }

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

/* The blur track: the search picker's pill, with names under the icons so
   the order in the header pill can be learned here. */
.ak-track {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.125rem;
  padding: 0.25rem;
  border-radius: var(--radius-s, 0.9rem);
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.ak-toggle {
  display: grid;
  justify-items: center;
  gap: 0.2rem;
  padding: 0.45rem 0.1rem 0.35rem;
  border: 0;
  border-radius: calc(var(--radius-s, 0.9rem) - 0.25rem);
  color: hsl(var(--tint));
}

.ak-toggle.is-blurred {
  color: hsl(var(--neutral-light));
  background-image: radial-gradient(hsl(var(--neutral-light) / 26%) 0.75px, transparent 1.15px);
  background-size: 4px 4px;
  background-position: center;
}

.ak-toggle-name {
  font-size: 0.66rem;
  font-weight: 700;
  color: hsl(var(--neutral-light) / 80%);
}

.ak-reveal {
  justify-self: start;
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
}

.ak-corner-round {
  width: var(--size-l);
  padding: 0;
}

.ak-corner-pill {
  padding-inline: 0.95rem 0.8rem;
}

.ak-corner-button .chevron {
  transition: transform var(--dur-glide) var(--ease-out-soft);
}

.ak-corner-button .chevron.is-open {
  transform: rotate(180deg);
}

.ak-popout-mobile {
  top: auto;
  right: auto;
  left: 0;
  bottom: calc(100% + 0.6rem);
  width: calc(390px - 2.75rem);
}
</style>
