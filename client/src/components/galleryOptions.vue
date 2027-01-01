<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { useTimelineMode, timelineHeight, timelineHeightRange, timelineSquare } from '@/modules/timeline'
import { liveColumns, useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings, revealBlurred } from '@/modules/preferences'
import { ratingOptions } from '@/modules/searchQuery'
import { keyCaps, shortcut } from '@/modules/shortcuts'
import { useUiStore } from '@/stores/ui'

// The one appearance control for every post grid. On the desktop it is a
// pill in the header, as tall as the account chip: the tiles in a row (their
// count in their shape), then the four ratings, blurred ones blurred. While
// B shows everything, the ratings give way to the key that blurs them again,
// so the pill keeps its width. On the phone a corner button shows the tiles,
// an eye while everything shows, and a chevron toward its popout.
const { square, columns, range, setColumns, mobile } = useGalleryLayout()
const timeline = useTimelineMode()
const shownColumns = computed(() => Math.max(1, Math.round(liveColumns.value ?? columns.value)))
const uiState = useUiStore()
const route = useRoute()
const open = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()

const revealCaps = computed(() => {
  const key = shortcut('reveal').keys[0]
  return key ? keyCaps(key) : []
})
const blurOrder = ratingOptions.map((option) => option.value)
const blurLevel = computed(() => {
  for (let i = 0; i < blurOrder.length; i++) {
    if (blurredRatings.value.includes(blurOrder[i])) return blurOrder.length - i
  }
  return 0
})
const label = computed(() => {
  const blurred = blurredRatings.value.length
  const blur = revealBlurred.value && blurred ? 'showing everything for now'
    : blurred ? `${blurred} blurred ${blurred === 1 ? 'rating' : 'ratings'}` : 'nothing blurred'
  if (timeline.value) return `Timeline appearance: ${timelineSquare.value ? 'square' : 'justified'} previews, ${blur}`
  return `Gallery appearance: ${shownColumns.value} per row, ${square.value ? 'square' : 'original'} previews, ${blur}`
})
const revealing = computed(() => revealBlurred.value && blurredRatings.value.length > 0)

// The wheel over the pill steps the column count, as − and + do.
let wheel = 0
function onWheel(event: WheelEvent) {
  if (timeline.value) {
    const { min, max } = timelineHeightRange
    timelineHeight.value = Math.max(min, Math.min(max, timelineHeight.value - event.deltaY / 4))
    return
  }
  wheel += event.deltaY
  if (Math.abs(wheel) < 40) return
  const next = columns.value + (wheel > 0 ? 1 : -1)
  wheel = 0
  if (next >= range.value.min && next <= range.value.max) setColumns(next)
}

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.focus()
}
onClickOutside(root, () => close())
watch(() => route.fullPath, () => close())
watch(() => uiState.isOpen, (sheet) => { if (sheet) close() })
</script>

<template>
  <div ref="root" class="gallery-options" :class="{ 'gallery-options-corner': mobile }" @keydown.esc.stop="close(true)">
    <PopTransition :origin="mobile ? '0% 100%' : '100% 0%'">
      <div v-if="open" class="options-popout glass-rim" role="group" aria-label="Gallery appearance">
        <GalleryAppearance />
      </div>
    </PopTransition>
    <button
      v-if="mobile"
      ref="trigger"
      type="button"
      class="trigger glass options-corner"
      :class="{ 'is-revealing': revealing }"
      :aria-expanded="open"
      :aria-label="label"
      @click="open = !open"
    >
      <span v-if="timeline" class="options-shape" :class="timelineSquare ? 'options-shape-square' : 'options-shape-landscape'" aria-hidden="true" />
      <span v-else class="options-shape" :class="{ 'options-shape-square': square, 'options-shape-wide': shownColumns > 9 }" aria-hidden="true">{{ shownColumns }}</span>
      <span class="options-eye" aria-hidden="true"><span><RatingStateIcon state="on" /></span></span>
      <!-- Points up to the popout above; the shared rule turns it while open. -->
      <Icon name="ui-chevron-down" class="chevron options-chevron" />
    </button>
    <button
      v-else
      ref="trigger"
      type="button"
      class="trigger trigger-large glass options-pill"
      :class="{ 'is-revealing': revealing }"
      :aria-expanded="open"
      :aria-label="label"
      :data-tip="label"
      @click="open = !open"
      @wheel.prevent="onWheel"
    >
      <span v-if="timeline" class="options-shape" :class="timelineSquare ? 'options-shape-square' : 'options-shape-landscape'" aria-hidden="true" />
      <span v-else class="options-shape" :class="{ 'options-shape-square': square, 'options-shape-wide': shownColumns > 9 }" aria-hidden="true">{{ shownColumns }}</span>
      <span class="options-divider" aria-hidden="true" />
      <!-- Both states share one cell, so the pill keeps its width. -->
      <span class="options-status" aria-hidden="true">
        <span class="options-ratings" :class="{ 'has-curtain': blurLevel > 0 }" :style="{ '--curtain': blurLevel / blurOrder.length }">
          <span
            v-for="(option, index) in ratingOptions"
            :key="option.value"
            class="options-rating"
            :class="{ 'is-covered': blurOrder.length - index <= blurLevel }"
          ><Icon :name="`rating-${option.value}`" size="1.2rem" /></span>
          <span class="options-curtain" aria-hidden="true"><span class="options-curtain-dots" /></span>
        </span>
        <span class="options-again">
          <kbd v-for="cap in revealCaps" :key="cap">{{ cap }}</kbd>
          {{ revealCaps.length ? 'Blur again' : 'Unblurred' }}
        </span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.gallery-options {
  position: relative;
}

/* The tiles in a row: the count drawn inside a tall tile for original
   previews, or inside a square. */
.options-shape {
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

.options-shape-landscape { width: 1.4rem; height: 1.05rem; }
.options-shape-square {
  width: 1.25rem;
  height: 1.25rem;
}

/* Two digits widen both shapes just enough to sit inside the border; the
   tall one keeps its height over width so the shapes still read apart. */
.options-shape-wide {
  width: 1.3rem;
  height: 1.55rem;
  font-size: 0.64rem;
  letter-spacing: -0.04em;
}

.options-shape-wide.options-shape-square {
  width: 1.45rem;
  height: 1.45rem;
}

/* Desktop pill */
.options-pill {
  gap: 0.6rem;
  padding-inline: 0.85rem 0.95rem;
}

.options-divider {
  width: 1px;
  align-self: stretch;
  margin-block: 0.7rem;
  background: hsl(var(--neutral-light) / 20%);
}

.options-status {
  display: grid;
  align-items: center;
  justify-items: center;
}

.options-status > * {
  grid-area: 1 / 1;
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--dur-snap) var(--ease-out-soft);
}

.options-ratings {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, 1.5rem);
  align-items: center;
  height: 1.5rem;
  border-radius: 999px;
}

.options-rating {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  color: hsl(var(--neutral-light));
  opacity: 0.72;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

.options-rating.is-covered {
  opacity: 0.92;
}

/* Miniature frosted curtain over the covered ratings, matching BlurCurtain. */
.options-curtain {
  position: absolute;
  z-index: 1;
  top: 0;
  bottom: 0;
  right: 0;
  width: calc(100% * var(--curtain, 0));
  border-radius: 999px;
  overflow: hidden;
  pointer-events: none;
  background: hsl(var(--neutral-light) / 10%);
  -webkit-backdrop-filter: blur(1.8px);
  backdrop-filter: blur(1.8px);
  box-shadow: inset 0 0 0 1px hsl(var(--neutral-light) / 24%);
  opacity: 0;
  transition: width var(--dur-glide) var(--ease-out-soft), opacity var(--dur-snap) var(--ease-out-soft);
}

.options-ratings.has-curtain .options-curtain {
  opacity: 1;
}

.options-curtain-dots {
  position: absolute;
  inset: 1.5px;
  border-radius: 999px;
  background-image: radial-gradient(hsl(var(--neutral-light) / 36%) 0.85px, transparent 1.15px);
  background-size: 4px 4px;
}

html.reduce-motion .options-curtain { transition: none; }

/* While everything shows, the way back takes the ratings' place, in salmon. */
.options-again {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
  font-size: var(--type-control-s);
  color: hsl(var(--primary-light));
  opacity: 0;
  translate: 0 0.3rem;
}

.options-again kbd {
  background: hsl(var(--primary-light) / 16%);
  box-shadow: inset 0 -1px hsl(var(--primary-light) / 30%);
}

.is-revealing .options-ratings {
  opacity: 0;
  translate: 0 -0.3rem;
}

.is-revealing .options-again {
  opacity: 1;
  translate: none;
}

html.reduce-motion .options-status > * { transition: none; }

/* Phone corner button, beside the dock */
.gallery-options-corner {
  position: fixed;
  z-index: 980;
  left: max(1.375rem, env(safe-area-inset-left));
  bottom: calc(var(--mobile-dock-gap) + (var(--mobile-dock-height) - var(--size-l)) / 2);
}

.options-corner {
  justify-content: center;
  gap: 0.4rem;
  min-height: var(--size-l);
  padding-inline: 0.95rem 0.8rem;
}

/* The eye takes no room until everything shows, then opens its column. Its
   gap sits inside it, so the closed button keeps its spacing. */
.options-eye {
  display: grid;
  grid-template-columns: 0fr;
  margin-inline-start: -0.4rem;
  color: hsl(var(--primary-light));
  opacity: 0;
  transition: grid-template-columns var(--dur-glide) var(--ease-out-soft), opacity var(--dur-snap) var(--ease-out-soft);
}

.options-eye > span {
  display: grid;
  min-width: 0;
  overflow: hidden;
  padding-inline-start: 0.4rem;
  font-size: 1.2rem;
}

.is-revealing .options-eye {
  grid-template-columns: 1fr;
  opacity: 1;
}

html.reduce-motion .options-eye { transition: none; }

/* Popout */
.options-popout {
  position: absolute;
  z-index: 40;
  top: calc(100% + 0.5rem);
  right: 0;
  box-sizing: border-box;
  width: min(20rem, calc(100vw - 2rem));
  max-height: calc(100dvh - var(--safe-top, 0px) - 7rem);
  overflow-y: auto;
  padding: 1.1rem;
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
}

.gallery-options-corner .options-popout {
  top: auto;
  right: auto;
  left: 0;
  bottom: calc(100% + 0.6rem);
  width: min(20rem, calc(100vw - 2.75rem));
  max-height: calc(100dvh - var(--safe-bottom) - var(--safe-top, 0px) - 7rem);
  overflow-y: auto;
}
.options-chevron { rotate: 180deg; }
[aria-expanded='true'] > .options-chevron { rotate: 0deg; }
</style>
