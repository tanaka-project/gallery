<route>
name: profile/preference
meta:
  title: Preferences
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const sections = [
  { hash: '#viewer', label: 'Post viewer' },
  { hash: '#gallery', label: 'Gallery' },
  { hash: '#boards', label: 'Boards' },
  { hash: '#offline', label: 'Offline' }
]
const current = computed(() => sections.find(item => item.hash === route.hash) ?? sections[0])
</script>

<template>
  <article class="page preferences">
    <header class="page-header">
      <h1 class="page-title grad-type">Preferences</h1>
      <nav v-thumb="'[aria-current=location]'" class="segmented" aria-label="Preferences">
        <RouterLink v-for="item in sections" :key="item.hash" :to="{ name: 'profile/preference', hash: item.hash }"
          :aria-current="current === item ? 'location' : undefined">{{ item.label }}</RouterLink>
      </nav>
    </header>
    <ViewerSettings v-if="current.hash === '#viewer'" />
    <div v-else class="settings-column">
      <section v-if="current.hash === '#gallery'">
        <h2 class="section-title">Gallery</h2>
        <div class="card"><GalleryAppearance /></div>
        <p class="page-subtitle">Thumbnail size and shape apply to all grids in this tab.</p>
      </section>
      <BoardSettings v-else-if="current.hash === '#boards'" />
      <OfflineSettings v-else />
    </div>
  </article>
</template>

<style scoped>
.preferences { width: min(100%, 66rem); }
.page-header { gap: 1.25rem; justify-items: center; grid-template-columns: minmax(0, 1fr); }
nav { width: min(100%, 36rem); box-sizing: border-box; }
.preferences nav.segmented > a { padding-inline: 0.15rem; font-size: clamp(0.7rem, 3vw, 0.86rem); }
.settings-column { max-width: 40rem; margin-inline: auto; }
.page-subtitle { margin-top: 1rem; }
</style>
