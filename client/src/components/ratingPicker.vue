<script setup lang="ts">
import { ref, useId } from 'vue'
import { blurredRatings, setRatingBlur } from '@/modules/preferences'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'

// Ratings in the search. Each rating is on (shown), blurred, or off (left out
// of the search). Off applies on submit; blur and on are a display preference
// and apply at once. The pill shows every rating's state by colour and a
// click cycles it; the chevron opens the list with names and all three states.
type RatingMode = 'off' | 'blur' | 'on'

const ratings = defineModel<SearchRating[]>({ required: true })
defineProps<{ labelledby?: string }>()

const id = useId()
const open = ref(false)
const allRatings = ratingOptions.map((option) => option.value)
const modes: { value: RatingMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'blur', label: 'Blur' },
  { value: 'on', label: 'On' }
]
// The selected state is as wide as the longest name, so the control keeps
// one width whichever state is selected.
const labelChars = Math.max(...modes.map((mode) => mode.label.length))
const modeNames: Record<RatingMode, string> = { off: 'off', blur: 'blurred', on: 'shown' }
const nextMode: Record<RatingMode, RatingMode> = { on: 'blur', blur: 'off', off: 'on' }

function modeOf(rating: SearchRating): RatingMode {
  if (!ratings.value.includes(rating)) return 'off'
  return blurredRatings.value.includes(rating) ? 'blur' : 'on'
}
// At least one rating stays in the search.
function isLast(rating: SearchRating) {
  return ratings.value.length === 1 && ratings.value[0] === rating
}
function setMode(rating: SearchRating, mode: RatingMode) {
  if (mode === 'off' && isLast(rating)) return
  ratings.value = allRatings.filter((value) => value === rating ? mode !== 'off' : ratings.value.includes(value))
  if (mode !== 'off') setRatingBlur(rating, mode === 'blur')
}
function stateLabel(rating: SearchRating) {
  const option = ratingOptions.find((item) => item.value === rating)!
  return `${option.label}: ${modeNames[modeOf(rating)]}`
}

function onClick(rating: SearchRating) {
  let mode = nextMode[modeOf(rating)]
  if (mode === 'off' && isLast(rating)) mode = nextMode[mode]
  setMode(rating, mode)
}
</script>

<template>
  <div class="rating-picker">
    <div class="rating-pill" role="group" :aria-labelledby="labelledby">
      <button
        v-for="option in ratingOptions"
        :key="option.value"
        type="button"
        class="rating-toggle"
        :class="[`is-${modeOf(option.value)}`, `rating-${option.value}`]"
        :aria-label="stateLabel(option.value)"
        :data-tip="stateLabel(option.value)"
        data-tip-feedback
        @click="onClick(option.value)"
      >
        <span class="rating-glyph">
          <Icon :name="`rating-${option.value}`" size="1.5rem" />
          <svg class="rating-strike" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M3.5 3.5 20.5 20.5" /></svg>
        </span>
      </button>
      <button
        type="button"
        class="rating-expand"
        :aria-expanded="open"
        :aria-controls="`${id}-list`"
        aria-label="All rating options"
        @click="open = !open"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </div>


    <div class="rating-detail" :class="{ 'is-open': open }" :inert="!open">
    <div class="rating-clip">
    <div :id="`${id}-list`" class="rating-options" role="group" :aria-labelledby="labelledby" :style="{ '--mode-chars': labelChars }">
      <div v-for="option in ratingOptions" :key="option.value" class="rating-row" :class="`is-${modeOf(option.value)}`">
        <span :id="`${id}-${option.value}`" class="rating-label">{{ option.label }}</span>
        <div
          class="segmented segmented-small has-thumb rating-modes"
          role="radiogroup"
          :aria-labelledby="`${id}-${option.value}`"
          :style="{ '--mode-index': modes.findIndex((mode) => mode.value === modeOf(option.value)) }"
        >
          <span class="seg-thumb is-placed rating-thumb" aria-hidden="true" />
          <button
            v-for="mode in modes"
            :key="mode.value"
            type="button"
            role="radio"
            :aria-checked="modeOf(option.value) === mode.value"
            :aria-label="mode.label"
            :disabled="mode.value === 'off' && isLast(option.value)"
            @click="setMode(option.value, mode.value)"
          >
            <RatingStateIcon :state="mode.value" />
            <span class="mode-label" aria-hidden="true">{{ mode.label }}</span>
          </button>
        </div>
      </div>
    </div>
    </div>
    </div>
  </div>
</template>

<style scoped>
.rating-picker {
  display: grid;
}

.rating-pill {
  display: flex;
  align-items: center;
  gap: 0.125rem;
  padding: 0.25rem;
  border-radius: 999px;
  background: var(--fill-track);
}

.rating-toggle,
.rating-expand {
  display: grid;
  place-items: center;
  min-height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background-color: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color var(--dur-snap) var(--ease-out-soft), background-color var(--dur-snap) var(--ease-out-soft);
}

.rating-toggle {
  flex: 1;
  color: hsl(var(--neutral-light) / 40%);
}

/* State colours: on in the rating's own tint, blurred in white, off faded. */
.rating-safe { --tint: var(--rating-safe); }
.rating-sensitive { --tint: var(--rating-sensitive); }
.rating-questionable { --tint: var(--rating-questionable); }
.rating-explicit { --tint: var(--rating-explicit); }
.is-on { --rating-ink: hsl(var(--tint, var(--primary-light))); }
.is-blur { --rating-ink: hsl(var(--neutral-light)); }
.is-off { --rating-ink: hsl(var(--neutral-light) / 40%); }

.rating-toggle {
  color: var(--rating-ink);
}

/* Blurred: a faint version of the screentone over blurred previews
   (post.vue) fills the toggle behind the icon. */
.rating-toggle.is-blur {
  background-image: radial-gradient(hsl(var(--neutral-light) / 26%) 0.75px, transparent 1.15px);
  background-size: 4px 4px;
  background-position: center;
}

/* Off: a diagonal strike, a little brighter than the faded icon. The icon is
   masked away on both sides of the line with a soft edge, so the line never
   touches it and reads as if it casts a shadow. */
@property --strike {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

.rating-glyph {
  --strike: 0;
  --strike-gap: calc(1.8px * var(--strike));
  --strike-cut: rgb(0 0 0 / calc(1 - var(--strike)));
  position: relative;
  display: grid;
  flex: none;
  transition: --strike var(--dur-glide) var(--ease-out-soft);
}

.rating-glyph .icon {
  -webkit-mask-image: linear-gradient(45deg,
    #000 calc(50% - 4px),
    var(--strike-cut) calc(50% - var(--strike-gap)),
    var(--strike-cut) calc(50% + var(--strike-gap)),
    #000 calc(50% + 4px));
  mask-image: linear-gradient(45deg,
    #000 calc(50% - 4px),
    var(--strike-cut) calc(50% - var(--strike-gap)),
    var(--strike-cut) calc(50% + var(--strike-gap)),
    #000 calc(50% + 4px));
}

.is-off .rating-glyph {
  --strike: 1;
}

.rating-strike {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: hsl(var(--neutral-light) / 75%);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset var(--dur-glide) var(--ease-out-soft);
}

.is-off .rating-strike {
  stroke-dashoffset: 0;
}

.rating-expand {
  position: relative;
  flex: none;
  width: 2.25rem;
  margin-left: 0.25rem;
  color: hsl(var(--neutral-light));
}

.rating-expand::before {
  content: '';
  position: absolute;
  left: -0.2rem;
  top: 25%;
  bottom: 25%;
  width: 1px;
  background: hsl(var(--neutral-light) / 14%);
}

.rating-expand svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: rotate var(--dur-snap) var(--ease-out-soft);
}

.rating-expand[aria-expanded='true'] svg {
  rotate: 180deg;
}

@media (hover: hover) {
  .rating-toggle:hover,
  .rating-expand:hover {
    background-color: hsl(var(--neutral-light) / 10%);
  }
}

.rating-toggle:active,
.rating-expand:active {
  background-color: hsl(var(--neutral-light) / 16%);
}

.rating-toggle:focus-visible,
.rating-expand:focus-visible {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

/* The list opens like the post page's information card: the height grows as a
   grid row, the gap above it sits inside the clip so it grows with it, and the
   rows fade and rise a beat after the space opens and fade out first. */
.rating-detail {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows var(--dur-glide) var(--ease-out-soft);
}

.rating-detail.is-open {
  grid-template-rows: 1fr;
}

.rating-clip {
  min-height: 0;
  overflow: hidden;
  contain: layout;
}

.rating-options {
  display: grid;
  gap: 0.3rem;
  padding-block-start: 0.5rem;
  opacity: 0;
  transform: translateY(-0.3rem);
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft);
}

.rating-detail.is-open .rating-options {
  opacity: 1;
  transform: none;
  transition: opacity var(--dur-glide) var(--ease-out-soft) 60ms, transform var(--dur-glide) var(--ease-out-soft) 60ms;
}

html.reduce-motion .rating-detail,
html.reduce-motion .rating-options,
html.reduce-motion .rating-detail.is-open .rating-options {
  transition: none;
}

.rating-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.rating-label {
  min-width: 0;
  font-size: var(--type-control-m);
  font-weight: 700;
}

/* Only the selected state carries its name. Every state is an icon-wide
   button; the selected one widens by the longest name, so the control keeps
   one width. The selection slides by whole icon widths while the buttons
   resize with the same spring, which keeps their sum and the icons in
   step, and the name fades in under it like under a lens. */
.rating-modes {
  --mode-narrow: var(--size-s);
  --mode-gap: 0.2rem;
  --mode-icon: 1.05em;
  --mode-wide: calc(var(--mode-narrow) + 0.3rem + var(--mode-chars) * 1ch);
  gap: var(--mode-gap);
  font-size: var(--type-control-s);
}

.rating-modes > .rating-thumb {
  top: 0.2rem;
  left: 0.2rem;
  width: var(--mode-wide);
  height: var(--mode-narrow);
  transform: translateX(calc(var(--mode-index) * (var(--mode-narrow) + var(--mode-gap))));
}

.rating-modes > :not(.seg-thumb) {
  flex: none;
  justify-content: center;
  gap: 0;
  width: var(--mode-narrow);
  min-width: 0;
  min-height: var(--mode-narrow);
  padding: 0;
  font-size: inherit;
  transition: width var(--dur-spring) var(--ease-spring), color var(--dur-snap) var(--ease-out-soft);
}

.rating-modes > [aria-checked='true'] {
  width: var(--mode-wide);
}

.rating-modes .rating-state-icon {
  flex: none;
  width: var(--mode-icon);
  height: var(--mode-icon);
}

/* The name opens from nothing to at most the longest name with the same
   spring as its button, so the icon and the name stay centred together:
   the icon alone in a narrow button, both in the selection. */
.mode-label {
  flex: none;
  max-width: 0;
  margin-left: 0;
  overflow: hidden;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition:
    max-width var(--dur-spring) var(--ease-spring),
    margin-left var(--dur-spring) var(--ease-spring),
    opacity var(--dur-snap) var(--ease-out-soft);
}

.rating-modes > [aria-checked='true'] .mode-label {
  max-width: calc(var(--mode-chars) * 1ch);
  margin-left: 0.3rem;
  opacity: 1;
  transition-duration: var(--dur-spring), var(--dur-spring), var(--dur-glide);
  transition-delay: 0s, 0s, 120ms;
}

html.reduce-motion .rating-toggle,
html.reduce-motion .rating-expand,
html.reduce-motion .rating-expand svg,
html.reduce-motion .rating-glyph,
html.reduce-motion .rating-strike {
  transition: none;
}

html.reduce-motion .rating-modes > :not(.seg-thumb),
html.reduce-motion .rating-modes > .rating-thumb,
html.reduce-motion .mode-label {
  transition: none;
}
</style>
