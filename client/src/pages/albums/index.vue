<route>
name: albums
meta:
  title: Albums
  nav:
    icon: page-albums
    order: 2
    authOnly: true
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { offlineStatus } from '@/modules/offlineStatus'
import { mirror, readAlbums } from '@/modules/accountMirror'
import { enqueueAlbumCreate, flushOutbox, resolvedAlbumId } from '@/modules/outbox'
import { albumItemKey, fetchPosts, type Album } from '@/modules/albums'
import { announce } from '@/modules/shortcuts'
import ContextMenu from '@/components/contextMenu.vue'
import type { Post } from '@/modules/safebooru'

const router = useRouter()
const albums = ref<Album[]>([])
const posts = shallowRef<Record<string, Post>>({})
const title = ref('')
const loading = ref(true)
const creating = ref(false)
const error = ref('')

const ownAlbums = computed(() => albums.value.filter((album) => album.role !== 'member'))
const sharedAlbums = computed(() => albums.value.filter((album) => album.role === 'member'))

async function load() {
  const hadCached = mirror.albums.length > 0 || mirror.at !== undefined
  if (hadCached && !albums.value.length) {
    albums.value = mirror.albums
    const cachedItems = albums.value.flatMap((album) => album.covers ?? [])
    if (cachedItems.length) void fetchPosts(cachedItems).then((result) => { posts.value = result.posts }).catch(() => {})
  }
  loading.value = !albums.value.length
  error.value = ''
  try {
    albums.value = await readAlbums()
    const items = albums.value.flatMap((album) => album.covers ?? [])
    void fetchPosts(items).then((result) => { posts.value = result.posts }).catch(() => {})
  } catch (reason) {
    if (!albums.value.length) error.value = (reason as Error).message
  } finally {
    loading.value = false
  }
}

async function create() {
  creating.value = true
  error.value = ''
  try {
    const local = await enqueueAlbumCreate(title.value)
    // Online, send it now, so the link points at the server id.
    if (offlineStatus.online) await flushOutbox()
    await router.push({ name: 'album', params: { id: resolvedAlbumId(local.id) } })
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    creating.value = false
  }
}

onMounted(load)

// Back online, an empty list from this device is read again from the server.
watch(() => offlineStatus.online, (online) => { if (online && !albums.value.length && !loading.value) void load() })

// Up to three of the newest posts, stacked like a pool collection; the newest is on top.
function covers(album: Album) {
  return (album.covers ?? []).flatMap(item => posts.value[albumItemKey(item)] ?? [])
}

const albumMenu = ref<InstanceType<typeof ContextMenu>>()
const menuAlbum = ref<Album>()
const menuAlbumHref = computed(() => (menuAlbum.value ? router.resolve({ name: 'album', params: { id: menuAlbum.value.id } }).href : ''))

function openAlbumMenu(event: MouseEvent, album: Album) {
  if (!albumMenu.value?.open(event)) return
  menuAlbum.value = album
}

async function copyUrl(path: string, message: string) {
  try {
    await navigator.clipboard.writeText(new URL(path, location.origin).href)
    announce(message)
  } catch {
    announce('Could not copy to clipboard.')
  }
}

function metaOf(album: Album) {
  if (album.role === 'member') return album.ownerName ? `by ${album.ownerName}` : 'Shared'
  const parts: string[] = []
  if (album.pendingCount) parts.push(`${album.pendingCount} pending`)
  if (album.memberCount > 0) parts.push(`${album.memberCount + 1} members`)
  if (album.shareToken) parts.push(parts.length ? 'link' : 'Shared')
  return parts.join(' · ')
}
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <h1 class="page-title grad-type">Albums</h1>
    </header>

    <form class="create-album" @submit.prevent="create">
      <label class="visually-hidden" for="new-album">New album name</label>
      <input id="new-album" v-model="title" required maxlength="100" :disabled="creating" placeholder="New album name">
      <button class="button button-primary" :disabled="creating" type="submit">Create</button>
    </form>

    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <p v-if="loading" class="loading-state loading-state-initial" role="status"><Loader /> Loading albums…</p>
    <OfflineNotice v-else-if="!albums.length && !error && (!offlineStatus.online || !offlineStatus.apiReachable)" :state="offlineStatus.online ? 'unreachable' : 'offline'">
      Your albums will appear when you’re back online. You can still create one now.
      <template v-if="offlineStatus.online" #actions>
        <button type="button" class="button button-m" @click="load">Try again</button>
      </template>
    </OfflineNotice>
    <div v-else-if="!albums.length && !error" class="empty-state">
      <Icon name="page-albums" thickness="1.5" />
      <h2>Every collection starts somewhere!</h2>
    </div>
    <div v-else class="album-sections">
      <section v-if="ownAlbums.length" class="album-section">
        <h2 v-if="sharedAlbums.length" class="section-heading">Your albums</h2>
        <ul class="album-cards">
          <li v-for="album in ownAlbums" :key="album.id">
            <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }" @contextmenu="openAlbumMenu($event, album)">
              <PrintStack album :pool-key="'album:' + album.id" :posts="covers(album)" />
              <span class="album-name">{{ album.title }}</span>
              <span v-if="metaOf(album)" class="album-meta">{{ metaOf(album) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
      <section v-if="sharedAlbums.length" class="album-section">
        <h2 class="section-heading">Shared with you</h2>
        <ul class="album-cards">
          <li v-for="album in sharedAlbums" :key="album.id">
            <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }" @contextmenu="openAlbumMenu($event, album)">
              <PrintStack album :pool-key="'album:' + album.id" :posts="covers(album)" />
              <span class="album-name">{{ album.title }}</span>
              <span v-if="metaOf(album)" class="album-meta">{{ metaOf(album) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>

    <ContextMenu ref="albumMenu" :label="menuAlbum ? menuAlbum.title : 'Album actions'">
      <template v-if="menuAlbum">
        <p class="pop-menu-label list-meta" aria-hidden="true">{{ menuAlbum.title }}</p>
        <a
          :href="menuAlbumHref"
          target="_blank"
          rel="noopener noreferrer"
          class="list-row pop-menu-item"
          role="menuitem"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M10 14 20 4M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
          </svg>
          Open in new tab
        </a>
        <button
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyUrl(menuAlbumHref, 'Link copied')"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.2M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.7-1.7" />
          </svg>
          Copy link
        </button>
        <button
          v-if="menuAlbum.shareToken"
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyUrl(`/a/${menuAlbum.shareToken}`, 'Share link copied')"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          </svg>
          Copy share link
        </button>
      </template>
    </ContextMenu>
  </section>
</template>

<style scoped>
.create-album {
  display: flex;
  gap: var(--space-2);
  max-width: 30rem;
  margin-block-end: 1.75rem;
}

.create-album input {
  flex: 1;
  min-width: 0;
}

.album-sections {
  display: grid;
  gap: var(--space-5);
}

.album-section {
  display: grid;
  gap: var(--space-3);
}

.section-heading {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.album-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr));
  gap: var(--space-5) var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.album-card {
  display: grid;
  /* The cover keeps its own margin; the name and count below are lines of one item */
  color: inherit;
  text-decoration: none;
}

.print-stack { margin-block-end: var(--space-2); }

.album-name {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.album-meta {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}
</style>
