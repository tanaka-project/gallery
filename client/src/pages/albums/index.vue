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
import { readAlbums } from '@/modules/accountMirror'
import { enqueueAlbumCreate, flushOutbox, resolvedAlbumId } from '@/modules/outbox'
import { albumItemKey, fetchPosts, type Album } from '@/modules/albums'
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
  loading.value = true
  error.value = ''
  try {
    albums.value = await readAlbums()
    const items = albums.value.flatMap((album) => album.covers ?? [])
    void fetchPosts(items).then((result) => { posts.value = result.posts }).catch(() => {})
  } catch (reason) {
    error.value = (reason as Error).message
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

function metaOf(album: Album) {
  if (album.role === 'member') return album.ownerName ? `by ${album.ownerName}` : 'Shared'
  const parts: string[] = []
  if (album.pendingCount) parts.push(`${album.pendingCount} pending`)
  if (album.memberCount > 0) parts.push(`${album.memberCount} ${album.memberCount === 1 ? 'member' : 'members'}`)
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
    <OfflineNotice v-else-if="!albums.length && !error && !offlineStatus.online">
      Your albums will appear when you’re back online. You can still create one now.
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
            <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }">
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
            <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }">
              <PrintStack album :pool-key="'album:' + album.id" :posts="covers(album)" />
              <span class="album-name">{{ album.title }}</span>
              <span v-if="metaOf(album)" class="album-meta">{{ metaOf(album) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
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
