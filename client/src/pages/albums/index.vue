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
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { tanakaRequest } from '@/modules/tanakaApi'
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
    albums.value = await tanakaRequest<Album[]>(albumsApi)
    const items = albums.value.flatMap((album) =>
      album.coverBoard && album.coverPostId ? [{ board: album.coverBoard, postId: album.coverPostId }] : []
    )
    void albumPreviews(items).then((result) => { previews.value = result.previews })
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
    const album = await tanakaRequest<Album>(albumsApi, 'POST', { title: title.value }, auth.csrfToken)
    await router.push({ name: 'album', params: { id: album.id } })
  } catch (reason) {
    error.value = (reason as Error).message
  } finally {
    creating.value = false
  }
}

onMounted(load)

function coverKey(album: Album) {
  return album.coverBoard && album.coverPostId
    ? albumItemKey({ board: album.coverBoard, postId: album.coverPostId } satisfies AlbumItem) : ''
}
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <h1 class="page-title grad-type">Albums</h1>
      <p class="page-subtitle">Collect posts from any board and share them with a read-only link.</p>
    </header>

    <form class="create-album" @submit.prevent="create">
      <label class="visually-hidden" for="new-album">New album name</label>
      <input id="new-album" v-model="title" required maxlength="100" :disabled="creating" placeholder="New album name">
      <button class="button button-primary" :disabled="creating" type="submit">Create</button>
    </form>

    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <p v-if="loading" class="notice" role="status">Loading albums…</p>
    <div v-else-if="!albums.length && !error" class="empty-state">
      <Icon name="page-albums" thickness="1.5" />
      <h2>No albums yet</h2>
      <p>Name your first album above, or use “Add to Album” on any post.</p>
    </div>
    <ul v-else class="album-cards">
      <li v-for="album in albums" :key="album.id">
        <RouterLink class="album-card" :to="{ name: 'album', params: { id: album.id } }">
          <div class="album-cover">
            <Transition name="album-cover">
              <img
                v-if="previews[coverKey(album)]"
                :src="previews[coverKey(album)]"
                alt=""
                loading="lazy"
                referrerpolicy="strict-origin"
                @error="delete previews[coverKey(album)]"
              >
            </Transition>
            <img class="empty-cover" :src="albumIcon" alt="">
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
  gap: 0.6rem;
  max-width: 30rem;
  margin-block-end: 1.75rem;
}

.create-album input {
  flex: 1;
  min-width: 0;
  border-radius: 999px;
  padding-inline: 1.15rem;
}

.album-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr));
  gap: 1.25rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.album-card {
  display: grid;
  gap: 0.2rem;
  color: inherit;
  text-decoration: none;
}

.album-cover {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  margin-block-end: 0.5rem;
  overflow: hidden;
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
  transition: transform 200ms var(--gallery-ease), box-shadow 200ms;
}

.album-card:hover .album-cover {
  transform: translateY(-2px);
  box-shadow: 0 0.6rem 1.5rem hsl(var(--surface-sunken) / 60%);
}

.album-cover img:not(.empty-cover) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 1;
}

.empty-cover {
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
  font-size: 0.8rem;
}

.album-cover-enter-active, .album-cover-leave-active {
  transition: opacity 200ms var(--gallery-ease);
}
.album-cover-enter-from, .album-cover-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .album-cover-enter-active, .album-cover-leave-active, .album-cover { transition: none; }
}
</style>
