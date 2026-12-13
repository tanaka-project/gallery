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
import { mediaReferrer } from '@/modules/preferences'
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { offlineStatus } from '@/modules/offlineStatus'
import { readAlbums } from '@/modules/accountMirror'
import { enqueueAlbumCreate, flushOutbox, resolvedAlbumId } from '@/modules/outbox'
import { albumItemKey, albumPreviews, albumsApi, type Album, type AlbumItem } from '@/modules/albums'
import albumIcon from '@/assets/gallery/album.svg'

const auth = useAuthStore()
const router = useRouter()
const albums = ref<Album[]>([])
const previews = ref<Record<string, string>>({})
const title = ref('')
const loading = ref(true)
const creating = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    albums.value = await readAlbums()
    const items = albums.value.flatMap((album) => album.covers ?? [])
    void albumPreviews(items, 'small').then((result) => { previews.value = result.previews })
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

// Up to three of the newest posts, stacked like prints; the newest is on top.
function covers(album: Album) {
  return (album.covers ?? []).map((item: AlbumItem) => albumItemKey(item)).filter((key) => previews.value[key]).reverse()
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
      No albums on this device yet. Yours load once you are connected; a new one is saved here until then.
    </OfflineNotice>
    <div v-else-if="!albums.length && !error" class="empty-state">
      <Icon name="page-albums" thickness="1.5" />
      <h2>No albums yet</h2>
    </div>
    <ul v-else class="album-cards">
      <li v-for="album in albums" :key="album.id">
        <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }">
          <div class="album-cover" :data-count="covers(album).length">
            <TransitionGroup name="album-cover">
              <img
                v-for="(key, index) in covers(album)"
                :key="key"
                :src="previews[key]"
                :class="`cover-${covers(album).length - index}`"
                alt=""
                loading="lazy"
                :referrerpolicy="mediaReferrer(previews[key])"
                @error="delete previews[key]"
              >
            </TransitionGroup>
            <span v-if="!covers(album).length" class="empty-cover"><img :src="albumIcon" alt=""></span>
          </div>
          <span class="album-name">{{ album.title }}</span>
          <span v-if="album.shareToken" class="album-meta">Shared</span>
        </RouterLink>
      </li>
    </ul>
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

.album-cover {
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  margin-block-end: var(--space-2);
}

/* Prints stacked like the pools icon: the newest (cover-1) sits on top. */
.album-cover > img,
.empty-cover {
  position: absolute;
  inset: 14%;
  width: 72%;
  height: 72%;
  object-fit: cover;
  border: 3px solid hsl(var(--surface-raised));
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
  box-shadow: 0 0.4rem 1.1rem hsl(var(--surface-sunken) / 70%);
  transition: transform var(--dur-glide) var(--ease-out-soft);
}

.album-cover > .cover-1 { z-index: 3; transform: rotate(7deg) translate(7%, -5%); }
.album-cover > .cover-2 { z-index: 2; transform: rotate(-9deg) translate(-8%, 4%); }
.album-cover > .cover-3 { z-index: 1; transform: rotate(-2deg) translate(-1%, 10%); }
.album-cover[data-count='1'] > .cover-1 { transform: rotate(4deg); }

.album-card:hover .cover-1 { transform: rotate(10deg) translate(10%, -8%); }
.album-card:hover .cover-2 { transform: rotate(-13deg) translate(-12%, 5%); }
.album-card:hover .cover-3 { transform: rotate(-3deg) translate(-1%, 13%); }
.album-card:hover .album-cover[data-count='1'] > .cover-1 { transform: rotate(6deg) scale(1.03); }

.empty-cover {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  transform: rotate(-4deg);
}

.empty-cover img {
  width: 2.5rem;
  opacity: 0.5;
}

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

.album-cover-enter-active, .album-cover-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}
.album-cover-enter-from, .album-cover-leave-to { opacity: 0; }
html.reduce-motion .album-cover-enter-active, html.reduce-motion .album-cover-leave-active, html.reduce-motion .album-cover > img { transition: none; }
</style>
