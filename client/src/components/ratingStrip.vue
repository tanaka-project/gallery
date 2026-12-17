<script setup lang="ts">
import { computed, ref } from 'vue'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'

// Ratings as four icon toggles and one caption under them, in the search
// and the gallery appearance. The caption names the rating under the pointer
// or focus, and otherwise sums up the strip, so long names never have to fit
// inside a toggle and no list needs to fold out.
// - include: the search keeps or leaves out a rating; one always stays in.
// - blur: previews of a rating are blurred, its icon blurred as in the
//   appearance pill; `revealed` sharpens them while B shows everything.
const props = defineProps<{ kind: 'include' | 'blur'; labelledby?: string; note?: string; revealed?: boolean }>()
// include: the ratings in the search. blur: the blurred ratings.
const model = defineModel<SearchRating[]>({ required: true })

const words = computed(() => props.kind === 'include'
  ? { on: 'Included', off: 'Excluded' }
  : { on: 'Blurred', off: 'Shown' })
const marked = (rating: SearchRating) => model.value.includes(rating)
const locked = (rating: SearchRating) => props.kind === 'include' && model.value.length === 1 && marked(rating)
const nameOf = (rating: SearchRating) => ratingOptions.find(option => option.value === rating)!.label
const stateOf = (rating: SearchRating) => marked(rating) ? words.value.on : words.value.off

function toggle(rating: SearchRating) {
  if (locked(rating)) return
  model.value = marked(rating) ? model.value.filter(value => value !== rating) : [...model.value, rating]
}

function list(ratings: SearchRating[]) {
  return ratings.map(nameOf).join(', ')
}

// The caption changes like a ticker: from the summary to a rating it slides
// down (and back up), from one rating to the next it slides the way the
// pointer went, and a changed state only cross-fades.
type Tick = 'down' | 'up' | 'left' | 'right' | 'fade'
const pointed = ref<SearchRating>()
const tick = ref<Tick>('fade')
const order = ratingOptions.map(option => option.value)
function point(rating: SearchRating | undefined) {
  if (rating === pointed.value) return
  if (!pointed.value) tick.value = 'down'
  else if (!rating) tick.value = 'up'
  else tick.value = order.indexOf(rating) > order.indexOf(pointed.value) ? 'left' : 'right'
  pointed.value = rating
}
// Tabbing between toggles stays on the ratings instead of passing the summary.
function leave(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (!next || !(event.currentTarget as HTMLElement).parentElement?.contains(next)) point(undefined)
}
function press(rating: SearchRating) {
  tick.value = 'fade'
  toggle(rating)
}

const caption = computed(() => {
  if (pointed.value) {
    const rating = pointed.value
    if (locked(rating)) return { name: nameOf(rating), state: 'One rating stays in the search' }
    return { name: nameOf(rating), state: stateOf(rating) }
  }
  if (props.note) return { name: '', state: props.note }
  if (props.kind === 'include') {
    const out = ratingOptions.map(option => option.value).filter(value => !marked(value))
    return { name: '', state: out.length ? `Excluding ${list(out)}` : 'Every rating' }
  }
  return { name: '', state: model.value.length ? `Blurring ${list(ratingOptions.map(o => o.value).filter(marked))}` : 'Nothing blurred' }
})
const captionKey = computed(() => `${caption.value.name}|${caption.value.state}`)
</script>

<template>
  <div class="rating-strip" :class="[`strip-${kind}`, { 'is-revealed': revealed }]">
    <div class="strip-track" role="group" :aria-labelledby="labelledby" @pointerleave="point(undefined)">
      <button
        v-for="option in ratingOptions"
        :key="option.value"
        type="button"
        class="button button-quiet strip-toggle"
        :class="[`rating-${option.value}`, { 'is-marked': marked(option.value) }]"
        :aria-pressed="marked(option.value)"
        :aria-label="`${option.label}: ${stateOf(option.value).toLowerCase()}`"
        :aria-disabled="locked(option.value) || undefined"
        @pointerenter="point(option.value)"
        @focus="point(option.value)"
        @blur="leave"
        @click="press(option.value)"
      >
        <span class="strip-glyph">
          <Icon :name="`rating-${option.value}`" size="1.5rem" />
          <svg v-if="kind === 'include'" class="strip-strike" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M3.5 3.5 20.5 20.5" /></svg>
        </span>
      </button>
    </div>
    <p class="strip-caption" aria-hidden="true">
      <Transition :name="`tick-${tick}`" @after-enter="tick = 'fade'">
        <span :key="captionKey" class="strip-line">
          <b v-if="caption.name">{{ caption.name }}</b>
          <span>{{ caption.state }}</span>
        </span>
      </Transition>
    </p>
  </div>
</template>

<style scoped>
.rating-strip {
  display: grid;
  gap: 0.4rem;
}

.strip-track {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.125rem;
  padding: 0.25rem;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
}

.strip-toggle {
  display: grid;
  place-items: center;
  min-height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
}

.strip-toggle:focus-visible { outline-offset: -2px; }

/* The shared pressed fill would hide the rating's colour: here the icon
   alone carries the state. */
.strip-toggle[aria-pressed='true'] {
  --_fill: transparent;
  --_hi: transparent;
  --_lip: transparent;
  --_drop: transparent;
}

.rating-safe { --tint: var(--rating-safe); }
.rating-sensitive { --tint: var(--rating-sensitive); }
.rating-questionable { --tint: var(--rating-questionable); }
.rating-explicit { --tint: var(--rating-explicit); }

.strip-glyph {
  position: relative;
  display: grid;
  color: hsl(var(--tint));
  transition: filter var(--dur-glide) var(--ease-out-soft), opacity var(--dur-glide) var(--ease-out-soft), color var(--dur-glide);
}

/* Include: a left-out rating fades and is struck through. */
.strip-include .strip-toggle:not(.is-marked) .strip-glyph {
  color: hsl(var(--neutral-light) / 40%);
}

.strip-strike {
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

.strip-include .strip-toggle:not(.is-marked) .strip-strike { stroke-dashoffset: 0; }

/* Blur: the icon itself blurs, as in the header pill, a little less so it
   stays recognisable at this size. */
.strip-blur .is-marked .strip-glyph {
  color: hsl(var(--neutral-light));
  filter: blur(1.3px);
  opacity: 0.8;
}

.strip-caption {
  display: grid;
  min-height: 1.2em;
  margin: 0;
  padding-inline: var(--inset-m);
  overflow: clip;
  overflow-clip-margin: 0.2em;
  color: hsl(var(--neutral-light) / 70%);
  font-size: var(--type-meta);
}

/* Both lines share one cell while they pass, so nothing jumps. */
.strip-line {
  grid-area: 1 / 1;
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.35rem;
}

.strip-line:is([class*='-enter-active'], [class*='-leave-active']) {
  transition: opacity 180ms var(--ease-out-soft), translate 180ms var(--ease-out-soft);
}

.strip-line[class*='-enter-from'],
.strip-line[class*='-leave-to'] {
  opacity: 0;
}

.tick-down-enter-from { translate: 0 -0.6em; }
.tick-down-leave-to { translate: 0 0.6em; }
.tick-up-enter-from { translate: 0 0.6em; }
.tick-up-leave-to { translate: 0 -0.6em; }
.tick-left-enter-from { translate: 0.8em 0; }
.tick-left-leave-to { translate: -0.8em 0; }
.tick-right-enter-from { translate: -0.8em 0; }
.tick-right-leave-to { translate: 0.8em 0; }

html.reduce-motion .strip-line { translate: none !important; }

.strip-caption b {
  color: hsl(var(--neutral-light));
}

/* Revealed: everything shows for now, so the icons sharpen too and keep
   only the white of a blurred rating. */
.strip-blur.is-revealed .is-marked .strip-glyph {
  filter: none;
  opacity: 1;
}

html.reduce-motion .strip-glyph,
html.reduce-motion .strip-strike { transition: none; }
</style>
