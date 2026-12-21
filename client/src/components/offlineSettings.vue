<script setup lang="ts">
import { dataSaver, nearby, copiesPaused } from '@/modules/browsing'
import { onMounted, ref } from 'vue'
import { budgetOptions, clearMediaCache, readMediaSettings, refreshMediaUsage, writeMediaSettings, type MediaMode } from '@/modules/mediaCache'
import { offlineStatus } from '@/modules/offlineStatus'
import { formatBytes } from '@/modules/updates'
import { announce } from '@/modules/shortcuts'

// The user decides how much of the gallery stays on this device. Nothing is
// kept beyond the browser's own cache when the mode is off.

const mode = ref<MediaMode>('recent')
const budget = ref<number | null>(2 * 1024 ** 3)
const clearing = ref(false)
const confirming = ref(false)
const ready = ref(false)
const budgetIndex = ref(1)
const originals = ref(false)

const modes: { value: MediaMode; label: string; detail: string }[] = [
  { value: 'off', label: 'Off', detail: 'Keep nothing extra. The browser keeps what it chooses.' },
  { value: 'recent', label: 'Recent images', detail: 'Keep thumbnails, samples and originals you open. The least recently used are removed first.' },
  { value: 'favorites', label: 'Recent images and favorites', detail: 'Automatically download previews and samples of favorites. Pinned copies take priority over recent images.' }
]

onMounted(async () => {
  const settings = await readMediaSettings()
  mode.value = settings.mode
  budget.value = settings.budget
  budgetIndex.value = Math.max(0, budgetOptions.findIndex((option) => option.bytes === settings.budget))
  originals.value = settings.originals
  ready.value = true
  await refreshMediaUsage()
})

async function chooseMode(next: MediaMode) {
  mode.value = next
  await writeMediaSettings({ mode: next })
}

async function chooseOriginals(on: boolean) {
  originals.value = on
  await writeMediaSettings({ originals: on })
}

async function chooseBudget(index: number) {
  budgetIndex.value = index
  budget.value = budgetOptions[index].bytes
  await writeMediaSettings({ budget: budget.value })
}

async function clearAll() {
  clearing.value = true
  try {
    await clearMediaCache()
    confirming.value = false
    announce('Saved images removed')
  } finally {
    clearing.value = false
  }
}
</script>

<template>
  <section id="offline" aria-labelledby="offline-title">
    <h2 id="offline-title" class="section-title">Data &amp; storage</h2>
    <PreferencePanel title="Network">
      <SettingRow name="saver" icon="mode-saver" label="Data saver" help="On all networks, use still previews in the grid, open samples first and pause preloading and favorite downloads.">
        <PreferenceChoice v-model="dataSaver" label="Data saver" :options="[false, true]" />
      </SettingRow>
      <SettingRow name="preload" label="Preload nearby posts" :help="dataSaver ? 'Paused by Data saver.' : 'Posts on each side in the swipe viewer.'">
        <PreferenceChoice v-model="nearby" label="Preload nearby posts" :options="['0', '1', '2', '3']" :labels="{ '0': 'Off' }" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Offline media" :inert="!ready">
      <div class="inset">
        <RadioList :model-value="mode" :options="modes.map(({ value, label, detail }) => ({ value, label, description: detail }))"
          labelledby="offline-title" @update:model-value="chooseMode" />
      </div>
      <SettingRow v-if="mode === 'favorites'" name="originals" label="Download full-size favorites"
        :help="copiesPaused ? 'Favorite downloads paused' : offlineStatus.online ? 'Copied ' + offlineStatus.prefetch.done + ' of ' + offlineStatus.prefetch.total : 'Paused while offline'">
        <PreferenceChoice :model-value="originals" label="Download full-size favorites" :options="[false, true]" @update:model-value="chooseOriginals" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Media cache" :inert="!ready">
      <SettingRow name="limit" label="Storage limit" :help="formatBytes(offlineStatus.media.used) + ' used · ' + offlineStatus.media.entries + ' images'">
        <span class="trigger select">
          <select aria-label="Storage limit" :value="budgetIndex" :disabled="mode === 'off'" @change="chooseBudget(Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(option, index) in budgetOptions" :key="option.label" :value="index">{{ option.label }}</option>
          </select>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </SettingRow>
      <div class="row inset">
        <button v-if="!confirming" class="button button-m button-quiet button-danger button-hang" @click="confirming = true">Remove saved images</button>
        <template v-else>
          <button class="button button-m" :disabled="clearing" @click="confirming = false">Cancel</button>
          <button class="button button-m button-danger" :disabled="clearing" @click="clearAll">Remove saved images</button>
        </template>
      </div>
    </PreferencePanel>
  </section>
</template>
