<route>
name: album
meta:
  title: Album
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, inject, onActivated, onDeactivated, ref, watch } from 'vue'
import { isMobileKey } from '@/types/symbols'
import { openAlbum, savedResults } from '@/modules/galleryResults'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
import { albumDetail, isLocalAlbum } from '@/modules/accountMirror'
import { offlineStatus } from '@/modules/offlineStatus'
import { enqueueAlbumItem } from '@/modules/outbox'
import { albumItemKey, albumsApi, type Album, type AlbumDetail, type AlbumItem } from '@/modules/albums'
import { announce, useShortcuts } from '@/modules/shortcuts'
import { storedPosts } from '@/modules/postCache'
import { rememberTagCategory } from '@/modules/tagCategories'
import {
  albumScope, favoriteSearchFrom, favoriteSearchQuery, indexSavedPosts, isFiltered, matchesOnDevice, searchAlbum, tagIndex
} from '@/modules/favoriteSearch'

defineOptions({ name: 'AlbumGallery' })

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const mobile = inject(isMobileKey)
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
    if (found.value) found.value = found.value.filter((row) => albumItemKey(row) !== albumItemKey(item))
  })
}

// The search panel offers the album shown as its scope.
watch(album, (shown) => { if (shown) openAlbum.value = { id: shown.id, title: shown.title } }, { immediate: true })

// Searching the album: the tags, ratings and boards in the address narrow
// it down, as on Favorites. The album keeps its own order.
// Like the id, the search follows the address only while it is the album's.
const query = ref(route.query)
watch(() => route.name === 'album' ? route.query : undefined, (next) => { if (next) query.value = next })
const search = computed(() => ({ ...favoriteSearchFrom(query.value), sort: 'newest' as const }))
const filtered = computed(() => isFiltered(search.value))
const searchKey = computed(() => JSON.stringify(favoriteSearchQuery(search.value)))
const found = ref<AlbumItem[]>()
const foundKey = ref('')
const untagged = ref(0)
const onDevice = ref(false)
const shown = computed(() => filtered.value ? found.value : album.value?.items)
let searchGeneration = 0

async function runSearch() {
  const current = ++searchGeneration
  const active = album.value
  if (!active) return
  const id = Number(albumId.value)
  // An album made offline, or any album while offline, searches the posts
  // this device still has.
  if (isLocalAlbum(id) || !offlineStatus.online) {
    savedResults.value = undefined
    if (!filtered.value) return
    const posts = await storedPosts(active.items)
    if (current !== searchGeneration) return
    found.value = active.items.filter((item) => {
      const post = posts.get(albumItemKey(item))
      return post && matchesOnDevice(item.board, post, search.value)
    })
    foundKey.value = searchKey.value
    onDevice.value = true
    return
  }
  try {
    const result = await searchAlbum(id, search.value)
    if (current !== searchGeneration) return
    onDevice.value = false
    found.value = result.items
    foundKey.value = searchKey.value
    savedResults.value = { scope: albumScope(id), key: searchKey.value, facets: result.facets }
    untagged.value = result.waiting
    for (const category of ['artist', 'copyright', 'character', 'general'] as const) {
      const categoryId = { artist: 1, copyright: 3, character: 4, general: 0 }[category]
      for (const facet of result.facets[category]) rememberTagCategory(facet.tag, categoryId)
    }
    if (result.waiting > 0) void indexSavedPosts()
  } catch (reason) {
    if (current === searchGeneration && filtered.value) error.value = (reason as Error).message
  }
}

let showing = true
onActivated(() => { showing = true })
onDeactivated(() => { showing = false })
// Each album read, and each search, asks again; so does the end of a round
// of reading tags, after which more posts may match.
watch([() => album.value?.items, searchKey], () => { if (showing) void runSearch() })
watch(() => tagIndex.running, (running, was) => { if (was && !running && showing) void runSearch() })
</script>

<template>
  <!-- As the gallery: the search panel, named after the album, in a column
       on the desktop; on the phone the pill opens it. -->
  <article :class="mobile ? 'page page-wide' : 'gallery'">
    <aside v-if="!mobile" id="gallery-settings" class="gallery-column" aria-label="Search">
      <SearchPanel column />
    </aside>
    <div :class="{ 'gallery-results': !mobile, 'album-results': !mobile }">
    <div v-if="!mobile" class="gallery-appearance-float">
      <GalleryOptions />
    </div>
    <header class="page-header">
      <RouterLink class="back-link" :to="{ name: 'albums' }">Albums</RouterLink>
      <div v-if="album" class="page-title-row" :class="{ 'visually-hidden': !mobile }">
        <h1 class="page-title grad-type">{{ album.title }}</h1>
        <GalleryOptions v-if="mobile" />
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
      <UntaggedNotice v-if="untagged > 0 && !onDevice" :count="untagged" kind="post" :filtered="filtered" />
      <p v-if="filtered && onDevice" class="notice saved-search-notice" role="status">Offline, the search covers only posts this device has seen recently.</p>
      <AlbumItems
        v-if="shown"
        :key="filtered ? foundKey : 'all'"
        :items="shown"
        :busy="pending"
        :empty="filtered ? 'Tanaka couldn’t find anything.' : 'Tanaka brought the album. You bring the pictures!'"
        editable
        @remove="remove"
      >
        <template v-if="filtered && search.tags.length > 1" #empty><p>Maybe one fewer tag?</p></template>
      </AlbumItems>
      <p v-else-if="!error" class="loading-state" role="status"><Loader /> Searching the album…</p>
    </template>
    </div>
  </article>
</template>

<style scoped>
.album-results > .page-header { margin-block-end: var(--space-3); }
.saved-search-notice { margin-block-end: var(--space-4); }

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
