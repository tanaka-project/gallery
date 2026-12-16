<script setup lang="ts">
import { inject, onDeactivated, ref, watch } from 'vue'
import { useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'
import layoutIcon from '@/assets/gallery/layout.svg'

defineProps<{ label?: string }>()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
const settings = ref(false)
const layoutButton = ref<HTMLButtonElement>()

function closeSettings(restoreFocus = false) {
  settings.value = false
  if (restoreFocus) layoutButton.value?.focus()
}

watch(() => uiState.isOpen, (open) => {
  if (open) closeSettings()
})

onDeactivated(() => closeSettings())
</script>

<template>
  <button
    v-if="mobile"
    ref="layoutButton"
    type="button"
    class="trigger glass button-icon layout-toggle"
    :aria-label="label ?? 'Gallery layout'"
    aria-controls="gallery-settings"
    :aria-expanded="settings"
    @click="settings = !settings"
    @keydown.esc.stop="closeSettings(true)"
  ><img :src="layoutIcon" alt=""></button>
  <PopTransition origin="0% 100%">
    <aside
      v-show="!mobile || settings"
      id="gallery-settings"
      class="gallery-settings glass-rim"
      aria-label="Gallery settings"
      @keydown.esc.stop="closeSettings(true)"
    >
      <slot />
    </aside>
  </PopTransition>
  <div v-if="mobile && settings" class="layout-dismiss" aria-hidden="true" @click="closeSettings()" />
</template>

<style scoped>
.layout-toggle {
  position: fixed;
  z-index: 980;
  left: max(1.375rem, env(safe-area-inset-left));
  bottom: calc(var(--safe-bottom) + 2.625rem);
  justify-content: center;
  min-height: var(--size-l);
  padding: 0;
}
.layout-dismiss { position: fixed; inset: 0; z-index: 970; }
@media (max-width: 1024px) {
  .gallery-settings {
    position: fixed;
    z-index: 980;
    left: max(1.375rem, env(safe-area-inset-left));
    bottom: calc(var(--safe-bottom) + 6rem);
    box-sizing: border-box;
    width: min(18rem, calc(100vw - 2.75rem));
    max-height: calc(100dvh - var(--safe-bottom) - var(--safe-top, 0px) - 7rem);
    overflow-y: auto;
    padding: 1.1rem;
    border-radius: var(--radius-m);
    background: var(--fill-glass);
    -webkit-backdrop-filter: var(--popout-filter);
    backdrop-filter: var(--popout-filter);
    box-shadow: var(--popout-shadow);
  }
}
</style>
