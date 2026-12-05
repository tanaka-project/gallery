<route>
name: album
meta:
  title: Album
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumItemKey, albumsApi, type Album, type AlbumDetail, type AlbumItem } from '@/modules/albums'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const album = ref<AlbumDetail>()
const loading = ref(false)
const pending = ref(false)
const error = ref('')
const copied = ref(false)
const path = computed(() => `${albumsApi}/${encodeURIComponent(String(route.params.id))}`)
const shareLink = computed(() => {
  if (!album.value?.shareToken) return undefined
  return new URL(router.resolve({
    name: 'shared-album', params: { token: album.value.shareToken }
  }).href, window.location.origin).href
})

watch(path, async (address, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  album.value = undefined
  error.value = ''
  copied.value = false
  loading.value = true
  try {
    const result = await tanakaRequest<AlbumDetail>(address)
    if (current) album.value = result
  } catch (reason) {
    if (current) error.value = (reason as Error).message
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

async function change(action: (active: AlbumDetail, address: string) => Promise<void>) {
  const active = album.value
  if (!active || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await action(active, path.value)
  } catch (reason) {
    if (album.value === active) error.value = (reason as Error).message
  } finally {
    pending.value = false
  }
}

function share(enabled: boolean) {
  return change(async (active, address) => {
    const updated = await tanakaRequest<Album>(
      `${address}/share`, enabled ? 'PUT' : 'DELETE', undefined, auth.csrfToken
    )
    active.shareToken = updated.shareToken
    if (album.value === active) copied.value = false
  })
}

async function copyLink() {
  if (!shareLink.value) return
  try {
    await navigator.clipboard.writeText(shareLink.value)
    copied.value = true
  } catch {
    error.value = 'Could not copy the link. You can open or copy it directly.'
  }
}

function remove(item: AlbumItem) {
  return change(async (active, address) => {
    const query = new URLSearchParams({ board: item.board, postId: String(item.postId) })
    await tanakaRequest(`${address}/items?${query}`, 'DELETE', undefined, auth.csrfToken)
    active.items = active.items.filter((row) => albumItemKey(row) !== albumItemKey(item))
  })
}
</script>

<template>
  <article class="album">
    <RouterLink :to="{ name: 'albums' }">Back to albums</RouterLink>
    <p v-if="loading" role="status">Loading album…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="album">
      <h1>{{ album.title }}</h1>
      <p v-if="album.items.some((item) => item.board.startsWith('profile-'))">Posts from custom boards are visible only in your account.</p>
      <button v-if="!shareLink" type="button" :disabled="pending" @click="share(true)">
        Create read-only link
      </button>
      <div v-else class="share-actions">
        <a :href="shareLink">Open shared album</a>
        <button type="button" @click="copyLink">Copy link</button>
        <button type="button" :disabled="pending" @click="share(false)">Revoke link</button>
        <span v-if="copied" role="status">Link copied.</span>
      </div>
      <AlbumItems :items="album.items" :busy="pending" editable @remove="remove" />
    </template>
  </article>
</template>

<style scoped>
.album {
  padding: 1rem 1rem 7rem;
}

.share-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
</style>
