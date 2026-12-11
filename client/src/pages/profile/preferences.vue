<route>
name: profile/preference
meta:
  title: Preferences
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, defineAsyncComponent, h } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useRoute } from 'vue-router'

const InterfaceSettings = defineAsyncComponent(() => import('@/components/interfaceSettings.vue'))
const ViewerSettings = defineAsyncComponent(() => import('@/components/viewerSettings.vue'))
const BoardSettings = defineAsyncComponent(() => import('@/components/boardSettings.vue'))
const OfflineSettings = defineAsyncComponent(() => import('@/components/offlineSettings.vue'))
const ShortcutEditor = defineAsyncComponent({
  loader: () => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.serviceWorker.controller) {
      void navigator.serviceWorker.ready.then(worker => worker.active?.postMessage('cache-shortcut-editor'))
    }
    return import('@/components/shortcutEditor.vue')
  },
  errorComponent: () => h('div', { class: 'notice', role: 'alert' }, [
    h('p', 'Keyboard shortcuts are unavailable. Connect and reload to download the editor for offline use.'),
    h('button', { class: 'button button-small', onClick: () => location.reload() }, 'Reload')
  ])
})

const route = useRoute()
const compact = useMediaQuery('(max-width: 1024px)')
const sections = [
  { hash: '#interface', label: 'Interface', icon: 'preferences-interface' },
  { hash: '#controls', label: 'Controls', icon: 'preferences-controls' },
  { hash: '#viewer', label: 'Post viewer', icon: 'page-posts' },
  { hash: '#boards', label: 'Boards & accounts', icon: 'page-boards' },
  { hash: '#offline', label: 'Offline', icon: 'page-storage' }
]
const selected = computed(() => sections.find(item => item.hash === route.hash))
const current = computed(() => selected.value ?? sections[0])
</script>

<template>
  <article class="page page-wide preferences">
    <header class="page-header">
      <RouterLink v-if="compact && selected" class="back-link" :to="{ name: 'profile/preference' }">
        Preferences
      </RouterLink>
      <h1 v-else class="page-title grad-type">Preferences</h1>
    </header>
    <nav v-if="!compact || !selected" aria-label="Preferences" data-spotlight>
      <RouterLink v-for="item in sections" :key="item.hash" class="nav-link" active-class="" exact-active-class=""
        :to="{ name: 'profile/preference', hash: item.hash }"
        :aria-current="!compact && current === item ? 'location' : undefined">
        <Icon :name="item.icon" thickness="1.6" />
        {{ item.label }}
      </RouterLink>
    </nav>
    <div v-if="!compact || selected" class="content">
      <InterfaceSettings v-if="current.hash === '#interface'" />
      <ShortcutEditor v-else-if="current.hash === '#controls'" />
      <ViewerSettings v-else-if="current.hash === '#viewer'" />
      <BoardSettings v-else-if="current.hash === '#boards'" />
      <OfflineSettings v-else />
    </div>
  </article>
</template>

<style scoped>
.preferences {
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  column-gap: 2rem;
  align-items: start;
}
.page-header { grid-column: 1 / -1; }
nav {
  display: grid;
  gap: 0.3rem;
  position: sticky;
  top: calc(var(--header-height) + 1rem);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding-inline: 0.8rem;
  min-height: var(--size-l);
  font-weight: 700;
  border-radius: 999px;
}
.nav-link[aria-current] { color: hsl(var(--primary-light)); }
.icon { width: 1.4rem; height: 1.4rem; }
.content :deep(section > .section-title:first-child) { margin-top: 0.5rem; }
.content > :is(#boards, #offline) { max-width: 40rem; }
@media (max-width: 1024px) {
  .preferences { grid-template-columns: minmax(0, 1fr); }
  nav { position: static; }
  .nav-link { min-height: 3.25rem; font-size: 1.1rem; }
  .back-link { min-height: 2.75rem; }
}
</style>
