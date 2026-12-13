<script setup lang="ts">
import { settingsLink } from '@/modules/settingsNavigation'

defineProps<{ section: string; panel: string; setting: string; label: string; value: string }>()
</script>

<template>
  <RouterLink class="nav-link setting-link" :to="settingsLink(section, panel, setting)">
    {{ label }}
    <span>{{ value }}</span>
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  </RouterLink>
</template>

<style scoped>
.setting-link {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-inline: 0.65rem;
  border-radius: var(--radius-s);
  min-height: var(--size-l);
  font-weight: 700;
  font-size: var(--type-control-l);
  --_fill: var(--fill-tonal);
}
.setting-link:focus-visible { outline-offset: -2px; }
span { margin-left: auto; color: hsl(var(--link)); text-transform: capitalize; }
</style>
