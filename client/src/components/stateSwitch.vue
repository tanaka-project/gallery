<script setup lang="ts" generic="T extends string | boolean">
import { computed } from 'vue'

// The state of one thing (docs/design-system.md, State switch). Every option
// is an icon; the selected one widens into the sunset pill and reveals its
// name. It can hold more than two states. Boolean options get the On and Off
// icons; other values pass their icon through the `icon` slot.
export interface StateOption<V> {
  value: V
  label: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  options: readonly StateOption<T>[]
  label?: string
  labelledby?: string
  size?: 's' | 'm'
}>(), { size: 's' })
const model = defineModel<T>({ required: true })

const index = computed(() => Math.max(0, props.options.findIndex((option) => option.value === model.value)))
// The selection is as wide as the longest name, so the switch keeps one
// width whichever state is selected.
const chars = computed(() => Math.max(...props.options.map((option) => option.label.length)))

// With two states a tap anywhere flips it, the selected half and track gap included.
function choose(option: StateOption<T>) {
  if (option.disabled) return
  const other = props.options.length === 2 && option.value === model.value
    ? props.options.find((item) => item.value !== option.value && !item.disabled)
    : undefined
  model.value = (other ?? option).value
}

function flipTrack(event: MouseEvent) {
  if (props.options.length !== 2) return
  if ((event.target as Element | null)?.closest('button')) return
  const other = props.options.find((item) => item.value !== model.value && !item.disabled)
  if (!other) return
  model.value = other.value
}

function navigate(event: KeyboardEvent) {
  const count = props.options.length
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
  let next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : step === undefined ? -1 : index.value
  if (next < 0) return
  event.preventDefault()
  event.stopPropagation()
  if (step !== undefined) {
    for (let tries = 0; tries < count; tries++) {
      next = (next + step + count) % count
      if (!props.options[next].disabled) break
    }
  }
  if (props.options[next].disabled) return
  model.value = props.options[next].value
  const group = event.currentTarget as HTMLElement
  group.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
}
</script>

<template>
  <div
    class="segmented has-thumb state-switch"
    :class="`state-switch-${size}`"
    role="radiogroup"
    :aria-label="label"
    :aria-labelledby="labelledby"
    :style="{ '--state-index': index, '--state-chars': chars, '--state-count': options.length }"
    @click="flipTrack"
    @keydown="navigate"
  >
    <span class="seg-thumb is-placed state-thumb" aria-hidden="true" />
    <button
      v-for="(option, position) in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      :aria-checked="position === index"
      :aria-label="option.label"
      :tabindex="position === index ? 0 : -1"
      :disabled="option.disabled"
      @click="choose(option)"
    >
      <slot name="icon" :value="option.value">
        <svg class="state-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle v-if="option.value === true" cx="12" cy="12" r="6.5" fill="currentColor" />
          <circle v-else cx="12" cy="12" r="6.5" />
        </svg>
      </slot>
      <span class="state-label" aria-hidden="true">{{ option.label }}</span>
    </button>
  </div>
</template>

<style scoped>
/* Every state is an icon-wide button; the selected one widens by the longest
   name. The selection slides by whole icon widths while the buttons resize
   with the same spring, which keeps their sum and the icons in step, and the
   name fades in under it like under a lens. */
.state-switch {
  --state-narrow: var(--size-s);
  --state-gap: var(--space-1);
  --state-wide: calc(var(--state-narrow) + 0.3rem + var(--state-chars) * 1ch);
  flex: none;
  /* The track's width is fixed by the count, not summed from the resizing
     buttons: Safari does not always step the growing and the shrinking
     button in the same frame, and the track would twitch with them. */
  box-sizing: border-box;
  width: calc(var(--state-count) * var(--state-narrow) + var(--state-wide) - var(--state-narrow) + (var(--state-count) + 1) * var(--state-gap));
  gap: var(--state-gap);
  padding: var(--state-gap);
  font-size: var(--type-control-s);
  /* The buttons' weight, so 1ch is one width for the track, the thumb and
     the buttons alike. */
  font-weight: 700;
}

.state-switch-m {
  --state-narrow: var(--size-m);
  --state-gap: var(--space-1);
  font-size: var(--type-control-m);
}

.state-thumb {
  top: var(--state-gap);
  left: var(--state-gap);
  width: var(--state-wide);
  height: var(--state-narrow);
  transform: translateX(calc(var(--state-index) * (var(--state-narrow) + var(--state-gap))));
}

.state-switch > button {
  flex: none;
  justify-content: start;
  gap: 0;
  width: var(--state-narrow);
  min-width: 0;
  min-height: var(--state-narrow);
  padding: 0;
  font-size: inherit;
  transition: width var(--dur-spring) var(--ease-spring), color var(--dur-snap) var(--ease-out-soft);
}

/* The hit area of the small size still reaches the 44px touch target. */
.state-switch-s > button::before {
  content: '';
  position: absolute;
  inset: calc((var(--size-l) - var(--size-s)) / -2) 0;
}

.state-switch > [aria-checked='true'] {
  width: var(--state-wide);
}

/* A glyph from the slot never shrinks with its button, whatever it is drawn
   with (an svg, a bordered span), so it slides instead of squeezing. */
.state-switch > button > :deep(*) {
  flex: none;
}

/* Centred by auto margins, not justify-content: when a narrowing button is
   for a moment narrower than its glyph and name (Safari steps the width and
   the name apart), the overflow goes to the end, inside the track, instead
   of half of it spilling out before the start. */
.state-switch > button > :deep(:first-child) {
  margin-inline-start: auto;
}

.state-switch > button > .state-label {
  margin-inline-end: auto;
}

.state-switch :deep(svg) {
  flex: none;
  width: 1.05em;
  height: 1.05em;
}

.state-icon {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}

/* The name opens from nothing to at most the longest name with the same
   spring as its button, so the icon and the name stay centred together. */
.state-label {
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

.state-switch > [aria-checked='true'] .state-label {
  max-width: calc(var(--state-chars) * 1ch);
  margin-left: 0.3rem;
  opacity: 1;
  transition-duration: var(--dur-spring), var(--dur-spring), var(--dur-glide);
  transition-delay: 0s, 0s, 120ms;
}

html.reduce-motion .state-switch > button,
html.reduce-motion .state-thumb,
html.reduce-motion .state-label {
  transition: none;
}
</style>
