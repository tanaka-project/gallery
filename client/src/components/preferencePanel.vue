<script setup lang="ts">
defineProps<{ title: string; help?: string; planned?: boolean; empty?: boolean }>()
</script>

<template>
  <div class="panel">
    <div class="panel-head">
      <div class="panel-heading">
        <h3 class="row">{{ title }} <small v-if="planned">Planned</small></h3>
        <p v-if="help" class="panel-help">{{ help }}</p>
      </div>
      <div v-if="$slots.actions" class="panel-actions"><slot name="actions" /></div>
    </div>
    <div v-if="!empty && $slots.default" class="card"><slot /></div>
  </div>
</template>

<style scoped>
.panel { margin-block-start: var(--space-5); }
.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.panel-heading { min-width: 0; }
.panel-actions { flex-shrink: 0; }
h3 { font-size: var(--type-heading); margin: 0; }
.panel-help { margin: 0; font-size: var(--type-meta); font-weight: 600; color: hsl(var(--text-muted)); }
small { font-size: var(--type-meta); color: hsl(var(--text-muted)); font-weight: 600; }
.card { padding: var(--space-2); border-radius: calc(var(--radius-s) + var(--space-2)); }
.card :deep(.inset) { padding: var(--space-4); }
@media (max-width: 600px) {
  .card :deep(.setting-row:has(.state-switch) > div:first-child) { flex-basis: 8rem; }
  .card :deep(.setting-row), .card :deep(.inset) { padding-inline: var(--space-2); }
}
</style>
