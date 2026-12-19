<script setup lang="ts">
import { preferences } from '@/modules/interfaceSettings'

const switches = ['off', 'system', 'on'] as const
const motionOptions = ['none', 'reduced', 'system', 'full'] as const
const gridMotions = ['none', 'gifs', 'all'] as const
const gridMotionLabels = { gifs: 'GIFs', all: 'All' }
const motions = {
  system: undefined,
  full: 'Show transitions, springs and animated effects.',
  reduced: 'Keeps short fades. Removes sliding and spring effects.',
  none: 'Dragging and swiping still work.'
}
const effects = [
  { key: 'lighting', label: 'Lighting', help: 'Turn off to keep a fixed edge highlight.' },
  { key: 'grain', label: 'Background grain', help: undefined }
] as const
</script>

<template>
  <section class="interface">
    <h2 class="section-title">Interface</h2>
    <h3>Gallery</h3>
    <div class="card">
      <div class="setting">
        <div>
          <strong>Moving thumbnails</strong>
          <p>Videos play muted.</p>
        </div>
        <PreferenceChoice v-model="preferences.gridMotion" label="Moving thumbnails" :options="gridMotions" :labels="gridMotionLabels" />
      </div>
      <div v-if="preferences.gridMotion !== 'none'" class="setting">
        <div>
          <strong>Play on hover or hold</strong>
          <p>On touchscreens, hold a thumbnail to play it.</p>
        </div>
        <PreferenceChoice v-model="preferences.motionOnRest" label="Play on hover or hold" :options="[false, true]" />
      </div>
    </div>
    <h3>Visual effects</h3>
    <div class="card">
      <div class="setting">
        <div>
          <strong>Transparency</strong>
          <p>Turn off for solid surfaces.</p>
        </div>
        <PreferenceChoice v-model="preferences.transparency" label="Transparency" :options="switches" />
      </div>
      <div v-for="effect in effects" :key="effect.key" class="setting">
        <div>
          <strong>{{ effect.label }}</strong>
          <p v-if="effect.help">{{ effect.help }}</p>
        </div>
        <PreferenceChoice v-model="preferences[effect.key]" :label="effect.label" :options="[false, true]" />
      </div>
    </div>
    <h3>Motion</h3>
    <div class="card">
      <PreferenceChoice v-model="preferences.motion" label="Motion" :options="motionOptions" />
      <p v-if="motions[preferences.motion]" aria-live="polite">{{ motions[preferences.motion] }}</p>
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
.setting { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-5); }
.setting > :first-child { flex: 1 1 17rem; }
.setting + .setting { margin-top: var(--space-5); }
p { color: hsl(var(--text-muted)); font-size: var(--type-meta); margin: 0.4rem 0 0; }
.segmented + p { margin-top: 0.85rem; }
@media (max-width: 600px) {
  .card { padding: 1rem; }
}
</style>
