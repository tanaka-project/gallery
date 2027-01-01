<script setup lang="ts">
import { settingsLink } from '@/modules/settingsNavigation'

defineProps<{ section: string; panel: string; setting: string; label: string; value: string }>()
</script>

<template>
  <RouterLink class="setting-link" :to="settingsLink(section, panel, setting)">
    <span class="destination">
      <span>{{ label }}</span>
      <Icon name="ui-arrow-up-right" />
    </span>
    <span class="value">{{ value }}</span>
  </RouterLink>
</template>

<style scoped>
.setting-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-block: var(--space-1);
  font-size: var(--type-meta);
  font-weight: 600;
  text-decoration: none;
}
.destination { display: inline-flex; align-items: center; gap: var(--space-2); }
.destination svg { width: 1.25em; height: 1.25em; flex: none; }
.setting-link:is(:hover, :focus-visible) .destination span { text-decoration: underline; }
.value { color: hsl(var(--text-muted)); }
</style>
