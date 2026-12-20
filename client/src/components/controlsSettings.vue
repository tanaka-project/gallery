<script setup lang="ts">
import { computed, defineAsyncComponent, h } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { controls, holdTimes, hoverDelay, sequenceTimes } from '@/modules/controls'
import { swipeNavigation, wheelZoom } from '@/modules/postViewer'
import { settingsLink, useSettingsPath } from '@/modules/settingsNavigation'

const ShortcutEditor = defineAsyncComponent({
  loader: () => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.serviceWorker.controller) {
      void navigator.serviceWorker.ready.then(worker => worker.active?.postMessage('cache-shortcut-editor'))
    }
    return import('@/components/shortcutEditor.vue')
  },
  errorComponent: () => h('div', { class: 'notice', role: 'alert' }, [
    h('p', 'Keyboard shortcuts are unavailable. Connect and reload to download the editor for offline use.'),
    h('button', { class: 'button button-m', onClick: () => location.reload() }, 'Reload')
  ])
})

const compact = useMediaQuery('(max-width: 1024px)')
const tabs = { keyboard: 'Keyboard', mouse: 'Mouse & trackpad', touch: 'Touch' }
const { panel } = useSettingsPath()
const active = computed(() => Object.hasOwn(tabs, panel.value) ? panel.value : compact.value ? 'touch' : 'keyboard')
const toggle = [false, true] as const
const durations = ['short', 'normal', 'long'] as const
const holdLabels = Object.fromEntries(durations.map(key => [key, holdTimes[key] + ' ms']))
const sequenceLabels = Object.fromEntries(durations.map(key => [key, sequenceTimes[key] / 1000 + ' s']))
const imageModes = ['nothing', 'zoom', 'full size'] as const
const wheel = computed({
  get: () => ({ off: 'scroll', auto: 'auto', on: 'zoom' } as const)[wheelZoom.value],
  set: (mode: 'scroll' | 'auto' | 'zoom') => { wheelZoom.value = ({ scroll: 'off', auto: 'auto', zoom: 'on' } as const)[mode] }
})
</script>

<template>
  <section class="controls">
    <h2 class="section-title">Controls</h2>
    <nav v-thumb="'[aria-current=location]'" class="segmented" aria-label="Control type">
      <RouterLink v-for="(label, key) in tabs" :key="key" :to="settingsLink('controls', key)"
        :aria-current="active === key ? 'location' : undefined">{{ label }}</RouterLink>
    </nav>
    <template v-if="active === 'keyboard'">
      <div class="card">
        <SettingRow name="shortcuts" label="Keyboard shortcuts" help="Standard navigation and form controls stay available.">
          <PreferenceChoice v-model="controls.keyboard" label="Keyboard shortcuts" :options="toggle" />
        </SettingRow>
        <SettingRow name="single" label="Single-key shortcuts" help="Also applies to shortcuts that start with a single letter.">
          <PreferenceChoice v-model="controls.singleKeys" label="Single-key shortcuts" :options="toggle" />
        </SettingRow>
        <SettingRow name="hints" label="Shortcut hints" help="Show keys in tooltips and suggestions while typing a sequence.">
          <PreferenceChoice v-model="controls.hints" label="Shortcut hints" :options="toggle" />
        </SettingRow>
        <SettingRow name="timeout" label="Sequence timeout">
          <PreferenceChoice v-model="controls.timeout" label="Sequence timeout" :options="durations" :labels="sequenceLabels" />
        </SettingRow>
      </div>
      <ShortcutEditor />
    </template>
    <div v-else-if="active === 'mouse'" class="card">
      <SettingRow name="hover" label="Hover delay" :help="'Wait ' + hoverDelay + ' ms before showing details or revealing thumbnails on hover.'">
        <PreferenceChoice v-model="controls.hover" label="Hover delay" :options="durations" />
      </SettingRow>
      <SettingRow name="trackpad" label="Trackpad pinch in gallery" help="Hold Shift to change the shape of thumbnails.">
        <PreferenceChoice v-model="controls.trackpad" label="Trackpad pinch in gallery" :options="toggle" />
      </SettingRow>
      <SettingRow name="click" label="Click image" help="Zoom cycles through original size, magnification and fit. Full size toggles between original size and fit.">
        <PreferenceChoice v-model="controls.click" label="Click image" :options="imageModes" />
      </SettingRow>
      <SettingRow name="wheel" label="Mouse wheel" :help="wheel === 'zoom'
        ? 'The wheel always zooms over the image. Move outside it to scroll the page.'
        : 'Auto zooms with a side column and scrolls with information below. Ctrl or ⌘ + wheel always zooms.'">
        <PreferenceChoice v-model="wheel" label="Mouse wheel" :options="['scroll', 'auto', 'zoom'] as const" />
      </SettingRow>
      <SettingRow name="sensitivity" label="Wheel zoom sensitivity">
        <div class="sensitivity">
          <RangeSlider
            v-model="controls.sensitivity"
            :min="50"
            :max="200"
            :step="10"
            label="Wheel zoom sensitivity"
            :value-text="`${controls.sensitivity}%`"
          />
          <span aria-hidden="true">{{ controls.sensitivity }}%</span>
        </div>
      </SettingRow>
    </div>
    <template v-else>
      <h3>Gallery</h3>
      <div class="card">
        <SettingRow name="hold" label="Long press thumbnail" :help="controls.hold === 'system menu' ? 'Use the browser’s link menu where available.' : undefined">
          <PreferenceChoice v-model="controls.hold" label="Long press thumbnail" :options="['nothing', 'preview', 'context menu', 'system menu'] as const" />
        </SettingRow>
        <SettingRow v-if="controls.hold === 'preview' || controls.hold === 'context menu'" name="duration" label="Long press duration">
          <PreferenceChoice v-model="controls.holdTime" label="Long press duration" :options="durations" :labels="holdLabels" />
        </SettingRow>
        <SettingRow v-if="controls.hold === 'preview'" name="reveal" label="Reveal blurred thumbnails on hold">
          <PreferenceChoice v-model="controls.reveal" label="Reveal blurred thumbnails on hold" :options="toggle" />
        </SettingRow>
        <SettingRow name="resize" label="Pinch to resize grid">
          <PreferenceChoice v-model="controls.resize" label="Pinch to resize grid" :options="toggle" />
        </SettingRow>
        <SettingRow name="reshape" label="Vertical pinch to change shape">
          <PreferenceChoice v-model="controls.reshape" label="Vertical pinch to change shape" :options="toggle" />
        </SettingRow>
      </div>
      <h3>Post viewer</h3>
      <div class="card">
        <SettingRow name="swipe" label="Swipe between posts" help="When off, swiping right still goes back.">
          <PreferenceChoice v-model="swipeNavigation" label="Swipe between posts" :options="toggle" />
        </SettingRow>
        <SettingRow name="pull" label="Pull down to close">
          <PreferenceChoice v-model="controls.pull" label="Pull down to close" :options="toggle" />
        </SettingRow>
        <SettingRow name="double-tap" label="Double tap image" :help="controls.doubleTap === 'favorite' ? 'Double-tapping again won’t remove the favorite.' : undefined">
          <PreferenceChoice v-model="controls.doubleTap" label="Double tap image" :options="[...imageModes, 'favorite'] as const" />
        </SettingRow>
      </div>
    </template>
  </section>
</template>

<style scoped>
.controls { max-width: 48rem; }
nav { margin-bottom: 1.25rem; }
nav.segmented > a { padding-inline: 0.3rem; }
.card { padding: 0.5rem; border-radius: calc(var(--radius-s) + 0.5rem); }
.sensitivity > .range-slider { flex: 1; }
.sensitivity { display: flex; align-items: center; gap: var(--space-4); min-width: min(100%, 16rem); font-size: var(--type-meta); font-variant-numeric: tabular-nums; }
input { accent-color: hsl(var(--primary-light)); }
h3 { font-size: var(--type-heading); margin: 1.5rem 0 0.75rem; }
@media (max-width: 600px) {
  nav.segmented > a { font-size: var(--type-control-s); white-space: normal; }
  nav.segmented > a:nth-of-type(2) { flex: 1.7; }
  .card :deep(.setting-row) { padding: 0.85rem 0.5rem; }
}
</style>
