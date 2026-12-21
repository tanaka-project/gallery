<script setup lang="ts">
import { computed } from 'vue'
import { offlineStatus, visibleAttention, visibleSyncState } from '@/modules/offlineStatus'
import { syncHeadline } from '@/modules/syncText'

// The connection and sync indicator: a bare icon beside the account, shown
// only while something needs attention. Its glyph names the most important
// issue. It opens the account popout, which explains every issue and offers
// the next step, so the parent decides what opening means.

defineOptions({ inheritAttrs: false })
defineProps<{ expanded?: boolean }>()
defineEmits<{ open: [] }>()

const label = computed(() => `Connection and sync: ${syncHeadline(visibleSyncState.value)}`)
</script>

<template>
  <Transition name="sync-indicator">
    <button
      v-if="visibleAttention"
      v-bind="$attrs"
      type="button"
      class="sync-indicator"
      :data-sync="visibleSyncState"
      :aria-expanded="expanded"
      aria-haspopup="dialog"
      :aria-label="label"
      :data-tip="label"
      @click="$emit('open')"
    >
      <SyncGlyph :state="visibleSyncState" :busy="offlineStatus.syncing" />
    </button>
  </Transition>
</template>

<style scoped>
/* No glass: the glyph stands on its own, with a soft shadow that keeps it
   legible over pictures. The hit area is a full control size. */
.sync-indicator {
  display: grid;
  place-items: center;
  width: var(--size-l);
  height: var(--size-l);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--sync-tone);
  -webkit-tap-highlight-color: transparent;
}

.sync-indicator :deep(.sync-glyph) {
  width: 1.6rem;
  height: 1.6rem;
  filter: drop-shadow(0 1px 0.35rem hsl(var(--compl-background) / 85%));
  transition: scale var(--dur-snap) var(--ease-out-soft);
}

@media (hover: hover) {
  .sync-indicator:hover :deep(.sync-glyph) {
    scale: 1.1;
  }
}

.sync-indicator:active :deep(.sync-glyph) {
  scale: 0.92;
}

.sync-indicator-enter-active,
.sync-indicator-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), scale var(--dur-glide) var(--ease-out-soft);
}

.sync-indicator-enter-from,
.sync-indicator-leave-to {
  opacity: 0;
  scale: 0.6;
}

html.reduce-motion .sync-indicator-enter-active,
html.reduce-motion .sync-indicator-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}

html.reduce-motion .sync-indicator-enter-from,
html.reduce-motion .sync-indicator-leave-to {
  scale: 1;
}
</style>
