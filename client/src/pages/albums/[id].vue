<route>
name: album
meta:
  title: Album
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, onActivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumDetail, isLocalAlbum } from '@/modules/accountMirror'
import { offlineStatus } from '@/modules/offlineStatus'
import { enqueueAlbumItem } from '@/modules/outbox'
import { albumItemKey, albumsApi, type Album, type AlbumDetail, type AlbumItem } from '@/modules/albums'
import { announce, useShortcuts } from '@/modules/shortcuts'

defineOptions({ name: 'AlbumGallery' })

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const album = ref<AlbumDetail>()
const loading = ref(false)
const pending = ref(false)
const error = ref('')
const copied = ref(false)
// The page stays alive while a post from it is open, so it follows the
// route's id only while the route is its own.
const albumId = ref(String(route.params.id))
watch(() => route.name === 'album' ? String(route.params.id) : undefined, (id) => { if (id !== undefined) albumId.value = id })
const path = computed(() => `${albumsApi}/${encodeURIComponent(albumId.value)}`)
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
    const result = await albumDetail(Number(albumId.value))
    if (current) album.value = result
  } catch (reason) {
    if (current) error.value = (reason as Error).message
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

// The page stays alive between visits; each return reads the album again in
// place, as a post may have left or joined it meanwhile.
let visited = false
onActivated(async () => {
  if (!visited) {
    visited = true
    return
  }
  const address = path.value
  if (!album.value || loading.value) return
  try {
    const result = await albumDetail(Number(albumId.value))
    if (address === path.value && !pending.value) album.value = result
  } catch {
    // Keep what is shown.
  }
})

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

// A share link comes from the server, so it waits for a connection, and for
// an album made offline to reach the account.
const shareBlocked = computed(() => {
  if (!offlineStatus.online || !offlineStatus.apiReachable) return 'Sharing needs a connection.'
  if (isLocalAlbum(Number(albumId.value))) return 'Sharing opens once this album is saved to your account.'
  return ''
})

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

// l copies the share link, creating it first when the album has none.
useShortcuts({
  'album-link': async () => {
    if (!album.value) return
    if (!shareLink.value) await share(true)
    if (!shareLink.value) return announce(error.value || 'Could not create the share link.')
    await copyLink()
    announce(copied.value ? 'Share link copied' : error.value)
  }
}, { when: () => route.name === 'album' })

function remove(item: AlbumItem) {
  return change(async (active, address) => {
    await enqueueAlbumItem(Number(albumId.value), item.board, item.postId, false)
    active.items = active.items.filter((row) => albumItemKey(row) !== albumItemKey(item))
  })
}
</script>

<template>
  <article class="page page-wide">
    <header class="page-header">
      <RouterLink class="back-link" :to="{ name: 'albums' }">Albums</RouterLink>
      <div v-if="album" class="page-title-row">
        <h1 class="page-title grad-type">{{ album.title }}</h1>
        <GalleryOptions />
      </div>
      <p v-if="album" class="page-subtitle">
        {{ album.items.length }} {{ album.items.length === 1 ? 'post' : 'posts' }}{{ shareLink ? ' · shared' : '' }}
      </p>
    </header>
    <p v-if="loading" class="loading-state loading-state-initial" role="status"><Loader /> Loading album…</p>
    <OfflineNotice v-if="error && !album && !offlineStatus.online">{{ error }}</OfflineNotice>
    <p v-else-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-if="album">
      <section class="share card" aria-label="Sharing">
        <template v-if="!shareLink">
          <p>
            Anyone with a read-only link can view this album without signing in.
            <span v-if="shareBlocked" class="share-blocked">{{ shareBlocked }}</span>
          </p>
          <button type="button" class="button button-primary" :disabled="pending || Boolean(shareBlocked)" @click="share(true)">
            Create link
          </button>
        </template>
        <template v-else>
          <input class="share-link" :value="shareLink" readonly aria-label="Shared album link" @focus="($event.target as HTMLInputElement).select()">
          <div class="row">
            <button type="button" class="button button-primary button-m" data-tip="Copy link" data-shortcut="album-link" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
            <a class="button button-m" :href="shareLink">Open</a>
            <button type="button" class="button button-quiet button-m button-danger" :disabled="pending || Boolean(shareBlocked)" :data-tip="shareBlocked || undefined" @click="share(false)">Revoke</button>
          </div>
        </template>
      </section>
      <AlbumItems :items="album.items" :busy="pending" empty="Tanaka brought the album. You bring the pictures!" editable @remove="remove" />
    </template>
  </article>
</template>

<style scoped>
.share {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3) var(--space-4);
  margin-block-end: 1.75rem;
  padding: 1rem 1.1rem;
}

.share p {
  flex: 1 1 14rem;
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
}

.share-blocked {
  display: block;
  margin-block-start: 0.25rem;
  color: hsl(var(--neutral-light));
}

.share-link {
  flex: 1 1 14rem;
  min-height: 2.25rem;
  padding-block: 0.4rem;
  font-size: var(--type-body);
}
</style>
