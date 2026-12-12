<script setup lang="ts">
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
const budgetIndex = ref(1)
const originals = ref(false)

const modes: { value: MediaMode; label: string; detail: string }[] = [
  { value: 'off', label: 'Off', detail: 'Keep nothing extra. The browser keeps what it chooses.' },
  { value: 'recent', label: 'Recent images', detail: 'Keep thumbnails, samples and originals you open. The least recently used are removed first.' },
  { value: 'favorites', label: 'Recent images and favorite copies', detail: 'As above, plus the preview and sample of every favorite until you remove it. Copies are pinned, so they are not removed to make room.' }
]

onMounted(async () => {
  const settings = await readMediaSettings()
  mode.value = settings.mode
  budget.value = settings.budget
  budgetIndex.value = Math.max(0, budgetOptions.findIndex((option) => option.bytes === settings.budget))
  originals.value = settings.originals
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
    announce('Saved images removed')
  } finally {
    clearing.value = false
  }
}
</script>

<template>
  <section id="offline" aria-labelledby="offline-title">
    <h2 id="offline-title" class="section-title">Offline</h2>
    <fieldset class="offline-modes">
      <legend class="page-subtitle">What to keep on this device</legend>
      <label v-for="option in modes" :key="option.value" class="offline-mode">
        <input type="radio" name="offline-mode" :value="option.value" :checked="mode === option.value" @change="chooseMode(option.value)">
        <span>
          <strong>{{ option.label }}</strong>
          <span class="page-subtitle">{{ option.detail }}</span>
        </span>
      </label>
    </fieldset>

    <label v-if="mode === 'favorites'" class="offline-mode">
      <input type="checkbox" :checked="originals" @change="chooseOriginals(($event.target as HTMLInputElement).checked)">
      <span>
        <strong>Also keep full-size originals</strong>
        <span class="page-subtitle">Much larger than previews and samples. They are copied for every favorite, and the storage limit applies to them too.</span>
      </span>
    </label>

    <label class="offline-budget">
      <span>Storage limit</span>
      <span class="trigger select">
        <select :value="budgetIndex" :disabled="mode === 'off'" @change="chooseBudget(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(option, index) in budgetOptions" :key="option.label" :value="index">{{ option.label }}</option>
        </select>
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </label>
    <p class="page-subtitle">
      Using {{ formatBytes(offlineStatus.media.used) }} for {{ offlineStatus.media.entries }} images.
      When the limit is reached, the least recently used images are removed first. Favorite copies are never removed for this; if they alone fill the limit, other images are not kept.
    </p>
    <p v-if="mode === 'favorites'" class="page-subtitle">
      Copying favorites: {{ offlineStatus.prefetch.done }} of {{ offlineStatus.prefetch.total }}
      <span v-if="!offlineStatus.online">(paused while offline)</span>
    </p>
    <button type="button" class="button button-quiet button-danger button-hang" :disabled="clearing" @click="clearAll">
      Remove saved images
    </button>
  </section>
</template>

<style scoped>
.offline-modes {
  display: grid;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  border: 0;
}

.offline-mode {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.75rem;
  align-items: start;
}

.offline-mode > span {
  display: grid;
  gap: 0.2rem;
}

.offline-budget {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin: 0 0 0.75rem;
}
.offline-budget .select { flex: 1; }
</style>
