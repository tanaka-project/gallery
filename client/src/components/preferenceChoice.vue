<script setup lang="ts" generic="T extends string | boolean">
import { computed } from 'vue'

const props = defineProps<{ label: string; options: readonly T[]; labels?: Record<string, string> }>()
const captions: Record<string, string> = {
  on: 'On', off: 'Off', system: 'System', none: 'None', reduced: 'Reduced', full: 'Full',
  short: 'Short', normal: 'Normal', long: 'Long', nothing: 'Nothing', zoom: 'Zoom',
  'full size': 'Full size', scroll: 'Scroll', auto: 'Auto', favorite: 'Favorite',
  preview: 'Preview', 'system menu': 'System menu'
}
function caption(value: string | boolean) {
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  return props.labels?.[value] ?? captions[value] ?? value
}

const model = defineModel<T>({ required: true })

// A setting that is only on or off is a state switch with On and Off icons;
// a choice between named options stays a segmented selector.
const onOff = computed(() => props.options.every((option) => typeof option === 'boolean')
  ? props.options.map((option) => ({ value: option, label: option ? 'On' : 'Off' }))
  : undefined)

function navigate(event: KeyboardEvent) {
  const count = props.options.length
  const current = props.options.indexOf(model.value)
  const next = {
    ArrowLeft: (current + count - 1) % count,
    ArrowUp: (current + count - 1) % count,
    ArrowRight: (current + 1) % count,
    ArrowDown: (current + 1) % count,
    Home: 0,
    End: count - 1
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  event.stopPropagation()
  model.value = props.options[next]
  const group = event.currentTarget as HTMLElement
  group.querySelectorAll('button')[next]?.focus()
}
</script>

<template>
  <StateSwitch v-if="onOff" v-model="model" :options="onOff" :label="label" size="m" />
  <div v-else v-thumb class="segmented" role="radiogroup" :aria-label="label" @keydown="navigate">
    <button v-for="value in options" type="button" :key="String(value)" role="radio" :aria-checked="model === value"
      :tabindex="model === value ? 0 : -1" @click="model = value">
      {{ caption(value) }}
    </button>
  </div>
</template>

<style scoped>
button { min-width: calc(4 * var(--space-4)); }
@media (max-width: 600px) {
  .segmented:not(.state-switch) { flex: 1 1 100%; }
  .segmented button { min-width: 0; padding-inline: var(--space-1); font-size: var(--type-control-s); }
}
</style>
