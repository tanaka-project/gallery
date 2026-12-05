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
  <article class="shared-album">
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-else-if="album">
      <h1>{{ album.title }}</h1>
      <AlbumItems :items="album.items" />
    </template>
    <p v-else role="status">Loading album…</p>
  </article>
</template>

<style scoped>
.shared-album {
  padding: 1rem 1rem 7rem;
}
</style>
