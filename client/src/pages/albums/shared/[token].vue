<route>
name: shared-album
meta:
  title: Shared album
  requiresAuth: false
</route>

<script setup lang="ts">
import { useAppearanceControl } from '@/modules/galleryLayout'
import { onActivated, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { rememberAlbumBoards } from '@/modules/boards'
import { albumsApi, type SharedAlbum } from '@/modules/albums'

defineOptions({ name: 'SharedAlbumGallery' })

const route = useRoute()
const auth = useAuthStore()
const album = ref<SharedAlbum>()
const error = ref('')

// The page stays alive while a post from it is open, so it follows the
// route's token only while the route is its own.
const token = ref(String(route.params.token))
watch(() => route.name === 'shared-album' ? String(route.params.token) : undefined, (next) => { if (next !== undefined) token.value = next })

watch(token, async (token, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  album.value = undefined
  error.value = ''
  try {
    const result = await tanakaRequest<SharedAlbum>(`${albumsApi}/shared/${encodeURIComponent(String(token))}`)
    rememberAlbumBoards(result.boards)
    if (current) album.value = result
  } catch (reason) {
    if (current) error.value = (reason as Error).message
  }
}, { immediate: true })

// The page stays alive between visits; each return reads the album again in
// place.
let visited = false
onActivated(async () => {
  if (!visited) {
    visited = true
    return
  }
  const current = token.value
  if (!album.value) return
  try {
    const result = await tanakaRequest<SharedAlbum>(`${albumsApi}/shared/${encodeURIComponent(current)}`)
    rememberAlbumBoards(result.boards)
    if (current === token.value) album.value = result
  } catch {
    // Keep what is shown.
  }
})

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl(() => Boolean(album.value))
</script>

<template>
  <article class="page page-wide">
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-else-if="album">
      <header class="page-header">
        <BackButton v-if="auth.user" :to="{ name: 'albums' }" label="Albums" />
        <div class="page-title-row">
          <h1 class="page-title grad-type">{{ album.title }}</h1>
        </div>
        <p class="page-subtitle">Shared album · {{ album.items.length }} {{ album.items.length === 1 ? 'post' : 'posts' }}</p>
      </header>
      <AlbumItems :items="album.items" :share-token="token" />
    </template>
    <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading album…</p>
  </article>
</template>
