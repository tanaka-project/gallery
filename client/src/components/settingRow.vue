<script setup lang="ts">
import { ref, watchPostEffect } from 'vue'
import { useSettingsPath } from '@/modules/settingsNavigation'

const props = defineProps<{ name: string; label: string; help?: string }>()
const { setting } = useSettingsPath()
const row = ref<HTMLElement>()
watchPostEffect(() => {
  if (setting.value !== props.name || !row.value) return
  row.value.scrollIntoView({ block: 'center' })
  row.value.focus({ preventScroll: true })
})
</script>

<template>
  <div ref="row" class="setting-row" tabindex="-1" role="group" :aria-label="label">
    <div>
      <strong>{{ label }}</strong>
      <p v-if="help" class="page-subtitle">{{ help }}</p>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.setting-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 1rem;
  position: relative;
}
.setting-row:focus { border-radius: var(--radius-s); outline: 2px solid hsl(var(--primary-light)); outline-offset: -2px; }
.setting-row > div:first-child { flex: 1 1 15rem; }
.page-subtitle { margin-top: 0.3rem; font-size: var(--type-meta); }
.setting-row + .setting-row::before {
  content: '';
  position: absolute;
  inset: 0 1rem auto;
  height: 1px;
  background: hsl(var(--line));
}
@media (max-width: 600px) {
  .setting-row > div:first-child { flex-basis: 100%; }
  .setting-row :deep(.segmented) { flex: 1 1 100%; }
  .setting-row :deep(.segmented button) { white-space: normal; }
}
</style>
