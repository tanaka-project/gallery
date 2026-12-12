<script setup lang="ts">
import { preferences } from '@/modules/interfaceSettings'

const switches = ['off', 'system', 'on'] as const
const motionOptions = ['none', 'reduced', 'system', 'full'] as const
const motions = {
  system: 'Follow the motion preference on this device.',
  full: 'Show transitions, springs and animated effects.',
  reduced: 'Keep short fades and skip sliding and spring effects.',
  none: 'Switch instantly. Dragging and swiping still work.'
}
const effects = [
  { key: 'lighting', label: 'Lighting', help: 'Add glow and pointer lighting. Turn off to keep a fixed highlight along the top edge.' },
  { key: 'grain', label: 'Background grain', help: 'Add a fine texture to the app background.' }
] as const
</script>

<template>
  <section class="interface">
    <h2 class="section-title">Interface</h2>
    <h3>Visual effects</h3>
    <div class="card">
      <div class="setting">
        <div>
          <strong>Transparency</strong>
          <p>Blur the content behind translucent panels and controls. Turn off for solid surfaces.</p>
        </div>
        <PreferenceChoice v-model="preferences.transparency" label="Transparency" :options="switches" />
      </div>
      <div v-for="effect in effects" :key="effect.key" class="setting">
        <div>
          <strong>{{ effect.label }}</strong>
          <p>{{ effect.help }}</p>
        </div>
        <PreferenceChoice v-model="preferences[effect.key]" :label="effect.label" :options="[false, true]" />
      </div>
    </div>
    <h3>Motion</h3>
    <div class="card">
      <PreferenceChoice v-model="preferences.motion" label="Motion" :options="motionOptions" />
      <p aria-live="polite">{{ motions[preferences.motion] }}</p>
    </div>
    <h3>Accessibility</h3>
    <div class="card setting">
      <div>
        <strong>Increase contrast</strong>
        <p>Make secondary text, dividers and control outlines easier to see.</p>
      </div>
      <PreferenceChoice v-model="preferences.contrast" label="Increase contrast" :options="switches" />
    </div>
  </section>
</template>

<style scoped>
.interface { max-width: 44rem; }
h3 { font-size: var(--type-heading); margin: 1.6rem 0 0.8rem; }
.setting { display: flex; flex-wrap: wrap; align-items: center; gap: 0.85rem 1.5rem; }
.setting > :first-child { flex: 1 1 17rem; }
.setting + .setting { border-top: 1px solid hsl(var(--line)); margin-top: 1rem; padding-top: 1rem; }
p { color: hsl(var(--text-muted)); font-size: var(--type-meta); margin: 0.4rem 0 0; }
.segmented + p { margin-top: 0.85rem; }
@media (max-width: 600px) {
  .card { padding: 1rem; }
}
</style>
