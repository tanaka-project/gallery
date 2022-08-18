<script setup lang="ts">
import { computed, provide } from 'vue'
import { isMobileKey } from './types/symbols'
import { useMediaQuery } from '@vueuse/core'
import { useUiStore } from '@/stores/ui'
const uiState = useUiStore()
const isMobileScreen = useMediaQuery('(max-width: 1024px)')

// Only change UI mode if panels are closed
// to prevent data loss ex. on orientation change
let lastMobileState = isMobileScreen.value
const isMobile = computed(() => {
  if (!uiState.isOpen) {
    lastMobileState = isMobileScreen.value
  }
  return lastMobileState
})

provide(isMobileKey, isMobile)
</script>

<template>
  <TheMobileInterface v-if="isMobile" />
  <TheHeader v-else />
  
  <main
    class="safe-area"
    :class="{ 'safe-area-widescreen': !isMobile }"
  >
    <RouterView />
  </main>
  <div class="modal-mount" />
  <div
    class="status-bar-shade"
    aria-hidden="true"
  />
</template>

<style>
main {
  position: relative;
  min-height: 100vh;
}

.safe-area {
  padding-block-start: var(--safe-top);
  padding-block-end: var(--safe-bottom);
}

.safe-area-widescreen {
  padding-block-start: var(--header-height);
  padding-block-start: calc(var(--header-height) + var(--safe-top));
}

.modal-mount {
  pointer-events: none;
  position: fixed;
  inset: 0;
  inset-block-start: var(--header-height);
  inset-block-start: var(--safe-top);
  inset-block-start: calc(var(--header-height) + var(--safe-top));
}

.status-bar-shade {
  pointer-events: none;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: var(--safe-top);
  background: linear-gradient(to bottom, hsl(var(--compl-background)), transparent);
}
</style>