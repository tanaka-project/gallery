<script setup lang="ts">
defineProps<{ title: string; planned?: boolean }>()
</script>

<template>
  <div class="panel">
    <h3 class="row">{{ title }} <small v-if="planned">Planned</small></h3>
    <div class="card"><slot /></div>
  </div>
</template>

<style scoped>
.panel { margin-block-start: var(--space-5); }
h3 { font-size: var(--type-heading); margin: 0 0 var(--space-3); }
small { font-size: var(--type-meta); color: hsl(var(--text-muted)); font-weight: 600; }
.card { padding: var(--space-2); border-radius: calc(var(--radius-s) + var(--space-2)); }
.card :deep(.inset) { padding: var(--space-4); }
@media (max-width: 600px) {
  .card :deep(.setting-row:has(.state-switch) > div:first-child) { flex-basis: 8rem; }
  .card :deep(.setting-row), .card :deep(.inset) { padding-inline: var(--space-2); }
}
</style>
