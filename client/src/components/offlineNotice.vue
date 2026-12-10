<script setup lang="ts">
// A page that needs the server while the device is offline. Being offline is
// not an error, so this is a calm notice with the offline glyph, not an alert.
withDefaults(defineProps<{ state?: 'offline' | 'unreachable' }>(), { state: 'offline' })
</script>

<template>
  <div class="notice offline-notice" :data-sync="state" role="status">
    <SyncGlyph class="offline-notice-glyph" :state="state" />
    <p><slot /></p>
    <div v-if="$slots.actions" class="offline-notice-actions"><slot name="actions" /></div>
  </div>
</template>

<style scoped>
.offline-notice {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  padding-block: var(--space-5);
}

.offline-notice-glyph {
  width: 2.25rem;
  height: 2.25rem;
  color: var(--sync-tone);
}

.offline-notice p {
  max-width: 26rem;
  margin: 0;
  text-wrap: balance;
}

.offline-notice-actions {
  display: flex;
  gap: var(--space-2);
  margin-block-start: var(--space-1);
}
</style>
