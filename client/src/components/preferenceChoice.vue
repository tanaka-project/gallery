<script setup lang="ts" generic="T extends string | boolean">
const props = defineProps<{ label: string; options: readonly T[] }>()
const model = defineModel<T>({ required: true })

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
  <div v-thumb class="segmented" role="radiogroup" :aria-label="label" @keydown="navigate">
    <button v-for="value in options" :key="String(value)" role="radio" :aria-checked="model === value"
      :tabindex="model === value ? 0 : -1" @click="model = value">
      {{ typeof value === 'boolean' ? (value ? 'On' : 'Off') : value }}
    </button>
  </div>
</template>

<style scoped>
button { text-transform: capitalize; min-width: 4rem; }
@media (max-width: 600px) {
  .segmented { flex: 1 1 100%; }
  .segmented button { min-width: 0; padding-inline: 0.15rem; font-size: var(--type-control-s); }
}
</style>
