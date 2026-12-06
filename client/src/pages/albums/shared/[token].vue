<route>
name: shared-album
meta:
  title: Shared album
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumsApi, type SharedAlbum } from '@/modules/albums'

const route = useRoute()
const album = ref<SharedAlbum>()
const error = ref('')

watch(() => route.params.token, async (token, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  album.value = undefined
  error.value = ''
  try {
    const result = await tanakaRequest<SharedAlbum>(`${albumsApi}/shared/${encodeURIComponent(String(token))}`)
    if (current) album.value = result
  } catch (reason) {
    if (current) error.value = (reason as Error).message
  }
}, { immediate: true })
</script>

<template>
  <article class="page page-wide">
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-else-if="album">
      <header class="page-header">
        <div class="page-title-row">
          <h1 class="page-title grad-type">{{ album.title }}</h1>
          <GalleryOptions />
        </div>
        <p class="page-subtitle">Shared album · {{ album.items.length }} {{ album.items.length === 1 ? 'post' : 'posts' }}</p>
      </header>
      <AlbumItems :items="album.items" />
    </template>
    <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading album…</p>
  </article>
</template>
