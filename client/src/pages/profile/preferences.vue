<route>
name: profile/preference
meta:
  title: Preferences
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useRoute } from 'vue-router'

const InterfaceSettings = defineAsyncComponent(() => import('@/components/interfaceSettings.vue'))
const ViewerSettings = defineAsyncComponent(() => import('@/components/viewerSettings.vue'))
const ContentSettings = defineAsyncComponent(() => import('@/components/contentSettings.vue'))
const PrivacySettings = defineAsyncComponent(() => import('@/components/privacySettings.vue'))
const BoardSettings = defineAsyncComponent(() => import('@/components/boardSettings.vue'))
const OfflineSettings = defineAsyncComponent(() => import('@/components/offlineSettings.vue'))
const ControlsSettings = defineAsyncComponent(() => import('@/components/controlsSettings.vue'))

const route = useRoute()
const compact = useMediaQuery('(max-width: 1024px)')
const sections = [
  { hash: '#interface', label: 'Interface', icon: 'preferences-interface' },
  { hash: '#controls', label: 'Controls', icon: 'preferences-controls' },
  { hash: '#viewer', label: 'Post viewer', icon: 'page-posts' },
  { hash: '#content', label: 'Content & filters', icon: 'preferences-content' },
  { hash: '#boards', label: 'Boards & accounts', icon: 'page-boards' },
  { hash: '#offline', label: 'Data & storage', icon: 'page-storage' },
  { hash: '#privacy', label: 'Privacy & security', icon: 'preferences-privacy' }
]
const selected = computed(() => sections.find(item => item.hash === route.hash.split('/')[0]))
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
    <nav v-if="!compact || !selected" v-thumb:sun-start="'[aria-current]'" aria-label="Preferences" data-spotlight>
      <RouterLink v-for="item in sections" :key="item.hash" class="nav-link" active-class="" exact-active-class=""
        :to="{ name: 'profile/preference', hash: item.hash }"
        :aria-current="!compact && current === item ? 'location' : undefined">
        <Icon :name="item.icon" thickness="1.6" />
        {{ item.label }}
      </RouterLink>
    </nav>
    <div v-if="!compact || selected" class="content">
      <InterfaceSettings v-if="current.hash === '#interface'" />
      <ControlsSettings v-else-if="current.hash === '#controls'" />
      <ViewerSettings v-else-if="current.hash === '#viewer'" />
      <ContentSettings v-else-if="current.hash === '#content'" />
      <PrivacySettings v-else-if="current.hash === '#privacy'" />
      <BoardSettings v-else-if="current.hash === '#boards'" />
      <OfflineSettings v-else />
    </div>
  </article>
</template>

<style scoped>
.preferences {
  display: grid;
  grid-template-columns: 15rem minmax(0, 1fr);
  column-gap: var(--space-6);
  align-items: start;
}
.content > :is(#boards, #offline, .preferences-panel) { max-width: 48rem; }
.page-header { grid-column: 1 / -1; }
nav {
  display: grid;
  gap: var(--space-1);
  position: sticky;
  top: calc(var(--header-height) + 1rem);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  /* Room at the start for the sun of the current section */
  padding-inline: 1.6rem 0.8rem;
  min-height: var(--size-l);
  font-weight: 700;
  border-radius: 999px;
}
.icon { width: 1.4rem; height: 1.4rem; }
/* The sun identifies the section beside the menu. Keep its heading for
   screen readers and leave nested dialog and card headings visible. */
@media (width > 1024px) {
  .content > section :deep(> .section-title),
  .content > section :deep(> .page-title-row > .section-title) {
    position: absolute;
    clip-path: inset(50%);
    margin: 0;
  }
  .content > section :deep(> .page-title-row),
  .content > section :deep(> .section-title + :is(h3, .panel)) {
    margin-top: var(--space-2);
  }
}

@media (max-width: 1024px) {
  .content :deep(section > .section-title:first-child) { margin-top: var(--space-2); }
  .preferences { grid-template-columns: minmax(0, 1fr); }
  nav { position: relative; top: 0; }
  .nav-link { min-height: 3.25rem; font-size: var(--type-heading); }
  .back-link { min-height: 2.75rem; }
}
</style>
