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
  <article class="page page-wide">
    <header class="page-header">
      <RouterLink class="back-link" :to="{ name: 'albums' }">Albums</RouterLink>
      <h1 v-if="album" class="page-title grad-type">{{ album.title }}</h1>
      <p v-if="album" class="page-subtitle">
        {{ album.items.length }} {{ album.items.length === 1 ? 'post' : 'posts' }}{{ shareLink ? ' · shared' : '' }}
      </p>
    </header>
    <p v-if="loading" class="notice" role="status">Loading album…</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-if="album">
      <section class="share card" aria-label="Sharing">
        <template v-if="!shareLink">
          <p>Anyone with a read-only link can view this album without signing in.</p>
          <button type="button" class="button button-primary" :disabled="pending" @click="share(true)">
            Create link
          </button>
        </template>
        <template v-else>
          <input class="share-link" :value="shareLink" readonly aria-label="Shared album link" @focus="($event.target as HTMLInputElement).select()">
          <div class="row">
            <button type="button" class="button button-primary button-small" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
            <a class="button button-small" :href="shareLink">Open</a>
            <button type="button" class="button button-quiet button-small button-danger" :disabled="pending" @click="share(false)">Revoke</button>
          </div>
        </template>
      </section>
      <p v-if="album.items.some((item) => item.board.startsWith('profile-'))" class="notice private-note">
        Posts from your custom boards are visible only in your account, not through the shared link.
      </p>
      <AlbumItems :items="album.items" :busy="pending" editable @remove="remove" />
    </template>
  </article>
</template>

<style scoped>
.share {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin-block-end: 1.75rem;
  padding: 1rem 1.1rem;
}

.share p {
  flex: 1 1 14rem;
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
}

.private-note {
  margin-block: -0.75rem 1.75rem;
  text-align: start;
}

.share-link {
  flex: 1 1 14rem;
  min-height: 2.25rem;
  padding-block: 0.4rem;
  font-size: 0.85rem;
}
</style>
