<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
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

// One tooltip for the pill, in the top layer so the scrolling search panel
// cannot clip it. Hover (mouse) and keyboard focus show it; a tap shows the
// new state for a moment, since touch has no hover.
const tip = ref<HTMLElement>()
const tipFor = ref<SearchRating>()
const tipText = computed(() => tipFor.value ? stateLabel(tipFor.value) : '')
let anchor: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined

const tipOpen = () => Boolean(tip.value?.matches(':popover-open'))

function place() {
  if (!tip.value || !anchor || !tipOpen()) return
  const target = anchor.getBoundingClientRect()
  const box = tip.value.getBoundingClientRect()
  const gap = 6
  const above = target.top - box.height - gap
  const top = above >= 4 ? above : target.bottom + gap
  const left = Math.min(Math.max(4, target.left + target.width / 2 - box.width / 2), window.innerWidth - box.width - 4)
  tip.value.style.top = `${top}px`
  tip.value.style.left = `${left}px`
}

function showTip(rating: SearchRating, element: HTMLElement, linger = false) {
  clearTimeout(timer)
  tipFor.value = rating
  anchor = element
  if (!tip.value || !('showPopover' in tip.value)) return
  if (!tipOpen()) tip.value.showPopover()
  void nextTick(place)
  if (linger) timer = setTimeout(hideTip, 1400)
}

function hideTip() {
  clearTimeout(timer)
  if (tipOpen()) tip.value!.hidePopover()
  anchor = undefined
}

function onEnter(event: PointerEvent, rating: SearchRating) {
  if (event.pointerType !== 'mouse') return
  const element = event.currentTarget as HTMLElement
  clearTimeout(timer)
  // The first tooltip waits a moment; moving along the pill switches at once.
  if (tipOpen()) showTip(rating, element)
  else timer = setTimeout(() => showTip(rating, element), 350)
}

function onLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse') hideTip()
}

function onFocus(event: FocusEvent, rating: SearchRating) {
  const element = event.currentTarget as HTMLElement
  if (element.matches(':focus-visible')) showTip(rating, element)
}

function onClick(event: MouseEvent, rating: SearchRating) {
  let mode = nextMode[modeOf(rating)]
  if (mode === 'off' && isLast(rating)) mode = nextMode[mode]
  setMode(rating, mode)
  const pointer = (event as PointerEvent).pointerType
  showTip(rating, event.currentTarget as HTMLElement, pointer === 'touch' || pointer === 'pen')
}

watch(tipText, () => nextTick(place))
useEventListener(window, 'scroll', hideTip, { capture: true, passive: true })
useEventListener(window, 'resize', hideTip, { passive: true })
onBeforeUnmount(hideTip)
</script>

<template>
  <div class="rating-picker">
    <div class="rating-pill" role="group" :aria-labelledby="labelledby" @keydown.esc="hideTip">
      <button
        v-for="option in ratingOptions"
        :key="option.value"
        type="button"
        class="rating-toggle"
        :class="`is-${modeOf(option.value)}`"
        :aria-label="stateLabel(option.value)"
        @pointerenter="onEnter($event, option.value)"
        @pointerleave="onLeave"
        @focus="onFocus($event, option.value)"
        @blur="hideTip"
        @click="onClick($event, option.value)"
      >
        <Icon :name="`rating-${option.value}`" size="1.5rem" />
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

    <div ref="tip" popover="manual" class="rating-tip" aria-hidden="true">{{ tipText }}</div>

    <div v-show="open" :id="`${id}-list`" class="rating-options" role="group" :aria-labelledby="labelledby">
      <div v-for="option in ratingOptions" :key="option.value" class="rating-row" :class="`is-${modeOf(option.value)}`">
        <span :id="`${id}-${option.value}`" class="rating-label">
          <Icon :name="`rating-${option.value}`" size="1.5rem" />
          {{ option.label }}
        </span>
        <div v-thumb class="segmented segmented-small" role="radiogroup" :aria-labelledby="`${id}-${option.value}`">
          <button
            v-for="mode in modes"
            :key="mode.value"
            type="button"
            role="radio"
            :aria-checked="modeOf(option.value) === mode.value"
            :disabled="mode.value === 'off' && isLast(option.value)"
            @click="setMode(option.value, mode.value)"
          >
            <RatingStateIcon :state="mode.value" />
            {{ mode.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rating-picker {
  display: grid;
  gap: 0.5rem;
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
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 160ms var(--gallery-ease), background-color 160ms var(--gallery-ease);
}

.rating-toggle {
  flex: 1;
  color: hsl(var(--neutral-light) / 40%);
}

/* State colours: on in the primary colour, blurred in white, off faded. */
.is-on { --rating-ink: hsl(var(--primary-light)); }
.is-blur { --rating-ink: hsl(var(--neutral-light)); }
.is-off { --rating-ink: hsl(var(--neutral-light) / 40%); }

.rating-toggle,
.rating-label .icon {
  color: var(--rating-ink);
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
  transition: rotate 200ms var(--gallery-ease);
}

.rating-expand[aria-expanded='true'] svg {
  rotate: 180deg;
}

@media (hover: hover) {
  .rating-toggle:hover,
  .rating-expand:hover {
    background: hsl(var(--neutral-light) / 10%);
  }
}

.rating-toggle:active,
.rating-expand:active {
  background: hsl(var(--neutral-light) / 16%);
}

.rating-toggle:focus-visible,
.rating-expand:focus-visible {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

.rating-tip {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 0.3rem 0.65rem;
  border: 0;
  border-radius: 999px;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light));
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease, display 120ms allow-discrete, overlay 120ms allow-discrete;
}

.rating-tip:popover-open {
  opacity: 1;
}

@starting-style {
  .rating-tip:popover-open {
    opacity: 0;
  }
}

.rating-options {
  display: grid;
  gap: 0.3rem;
}

.rating-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.rating-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  font-size: 0.78rem;
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .rating-toggle,
  .rating-expand,
  .rating-expand svg,
  .rating-tip {
    transition: none;
  }
}
</style>
