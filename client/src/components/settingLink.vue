<script setup lang="ts">
import { settingsLink } from '@/modules/settingsNavigation'

defineProps<{ section: string; panel: string; setting: string; label: string; value: string }>()
</script>

<template>
  <div class="setting-link">
    <RouterLink v-slot="{ href, navigate }" custom :to="settingsLink(section, panel, setting)">
      <a :href="href" @click="navigate">{{ label }} <span>{{ value }}</span></a>
    </RouterLink>
  </div>
</template>

<style scoped>
/* Supplemental cross-references read as inline links in the host card. */
.setting-link a {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--type-meta);
  font-weight: 600;
}
.setting-link span { color: hsl(var(--text-muted)); }
</style>
