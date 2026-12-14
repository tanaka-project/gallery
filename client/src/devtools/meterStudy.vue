<script setup lang="ts">
import { onMounted, ref } from 'vue'
import DivergenceMeter from '@/components/divergenceMeter.vue'
import RecentsLabel from '@/components/recentsLabel.vue'

const meter = ref<InstanceType<typeof RecentsLabel>>()
onMounted(() => {
  if (location.hash === '#spec-N3') document.getElementById('spec-N3')?.scrollIntoView({ block: 'center' })
})
</script>

<template>
  <div class="study">
    <button type="button" class="button button-quiet sample" aria-label="Recents" data-m @click="meter?.random()">
      <RecentsLabel ref="meter" />
    </button>
    <div class="actions">
      <button type="button" class="button button-s" @click="meter?.replay()">Replay 1.048596</button>
      <button type="button" class="button button-s" @click="meter?.random()">Random</button>
    </div>
    <span class="visually-hidden" aria-live="polite">{{ meter?.result[0] }}.{{ meter?.result.slice(1) }}</span>
    <details>
      <summary>Compare displays</summary>
      <div class="pair">
        <div v-for="bare in [false, true]" :key="String(bare)">
          {{ bare ? 'Bare digits' : 'Glass tubes' }}
          <DivergenceMeter v-if="meter" :bare :value="meter.value" :previous="meter.previous" />
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.study, .pair > div { display: grid; justify-items: center; gap: var(--space-2); }
.study { gap: var(--space-4); max-width: 100%; }
.sample { width: 7.0625rem; height: 2.375rem; min-height: 0; padding: 0; font-size: 1rem; font-weight: 700; }
.pair, .actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
.pair { margin-top: var(--space-3); column-gap: var(--space-5); }
details { font-size: var(--type-meta); color: hsl(var(--text-muted)); text-align: center; }
summary { cursor: pointer; }
</style>
