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
  <section class="albums">
    <h1>Albums</h1>
    <form @submit.prevent="create">
      <label>
        New album name
        <input v-model="title" required maxlength="100" :disabled="creating">
      </label>
      <button :disabled="creating" type="submit">Create album</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="loading" role="status">Loading albums…</p>
    <p v-else-if="!albums.length && !error">You have no albums yet.</p>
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
                referrerpolicy="no-referrer"
                @error="delete previews[coverKey(album)]"
              >
            </Transition>
            <img class="empty-cover" :src="albumIcon" alt="">
          </div>
          <span>{{ album.title }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.albums {
  padding: 1rem 1rem 7rem;
}

form {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0.75rem;
}

label {
  display: grid;
  gap: 0.25rem;
}

.album-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 9rem), 1fr));
  gap: 1rem;
  padding: 0;
  list-style: none;
}
.album-card {
  display: grid;
  gap: 0.45rem;
  color: inherit;
  text-decoration: none;
}
.album-cover {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 0.8rem;
  background: hsl(var(--compl-dark));
}
.album-cover img:not(.empty-cover) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 1;
}
.album-cover-enter-active, .album-cover-leave-active {
  transition: opacity 200ms var(--gallery-ease);
}
.album-cover-enter-from, .album-cover-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .album-cover-enter-active, .album-cover-leave-active { transition: none; }
}
</style>
